using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using CollegeManagement.API.DTOs.Reports;
using CollegeManagement.API.Models.Reports;
using CollegeManagement.API.Repositories.Interfaces;
using CollegeManagement.API.Services.Exports;
using CollegeManagement.API.Services.Interfaces;
using ClosedXML.Excel;
using Microsoft.Extensions.Logging;
using QuestPDF.Fluent;
using QuestPDF.Helpers;
using QuestPDF.Infrastructure;

namespace CollegeManagement.API.Services.Implementations;

public class ReportService : IReportService
{
    private readonly IReportRepository _repo;
    private readonly ITenantSecurityService? _tenantSecurityService;
    private readonly IPdfBrandingService? _pdfBrandingService;
    private readonly ILogger<ReportService> _logger;

    public ReportService(
        IReportRepository repo,
        ITenantSecurityService? tenantSecurityService = null,
        ILogger<ReportService>? logger = null,
        IPdfBrandingService? pdfBrandingService = null)
    {
        _repo = repo;
        _tenantSecurityService = tenantSecurityService;
        _logger = logger ?? Microsoft.Extensions.Logging.Abstractions.NullLogger<ReportService>.Instance;
        _pdfBrandingService = pdfBrandingService;
    }

    private static ReportFilterModel M(ReportFilterDto f, int? overrideCampusId = null) => new()
    {
        CampusId = overrideCampusId ?? f.CampusId,
        BoardId = f.BoardId,
        AcademicYearId = f.AcademicYearId,
        AcademicLevelId = f.AcademicLevelId,
        GroupId = f.GroupId,
        SectionId = f.SectionId,
        FromDate = f.FromDate,
        ToDate = f.ToDate
    };

    private async Task<List<int>?> ResolveAggregateCampusesAsync(ReportFilterDto f)
    {
        if (f.CampusId is > 0 || !f.CollegeId.HasValue || _tenantSecurityService == null)
            return null;
        return await _tenantSecurityService.GetCampusesForCollegeAsync(f.CollegeId.Value);
    }

    private async Task<IReadOnlyList<T>> ForEachCampusAsync<T>(
        string opName,
        ReportFilterDto f,
        Func<ReportFilterModel, Task<IReadOnlyList<T>>> fetch)
    {
        return await SafeListAsync(opName, async () =>
        {
            var campuses = await ResolveAggregateCampusesAsync(f);
            if (campuses == null)
                return await fetch(M(f));

            var combined = new List<T>();
            foreach (var cid in campuses)
            {
                var rows = await fetch(M(f, cid));
                if (rows.Count > 0) combined.AddRange(rows);
            }
            return combined;
        });
    }

    // ---------- Generic Safe Helpers with Structured Error Logging ----------
    private async Task<T> SafeAsync<T>(string opName, Func<Task<T>> action, Func<T> fallback)
    {
        try
        {
            return await action();
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "ReportService error executing {OperationName}", opName);
            throw; // Surface real DB/SP errors instead of returning synthetic zero fallback
        }
    }

    private async Task<IReadOnlyList<T>> SafeListAsync<T>(string opName, Func<Task<IReadOnlyList<T>>> action)
    {
        try
        {
            return await action();
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "ReportService error executing {OperationName}", opName);
            throw; // Surface real DB/SP errors instead of returning synthetic empty fallback
        }
    }

    // ---------- Cascading Filter Dropdowns ----------
    public Task<IReadOnlyList<ReportFilterBoardDto>> GetFilterBoardsAsync(int? campusId, int? collegeId = null, CancellationToken ct = default)
        => SafeListAsync("GetFilterBoardsAsync", () => _repo.GetFilterBoardsAsync(campusId, collegeId, ct));

    public Task<IReadOnlyList<ReportFilterAcademicYearDto>> GetFilterAcademicYearsAsync(int? boardId, int? campusId = null, int? collegeId = null, CancellationToken ct = default)
        => SafeListAsync("GetFilterAcademicYearsAsync", () => _repo.GetFilterAcademicYearsAsync(boardId, campusId, collegeId, ct));

    public Task<IReadOnlyList<ReportFilterAcademicLevelDto>> GetFilterAcademicLevelsAsync(int? boardId, CancellationToken ct = default)
        => SafeListAsync("GetFilterAcademicLevelsAsync", () => _repo.GetFilterAcademicLevelsAsync(boardId, ct));

    public Task<IReadOnlyList<ReportFilterGroupDto>> GetFilterGroupsAsync(int? boardId, int? academicYearId, int? academicLevelId, CancellationToken ct = default)
        => SafeListAsync("GetFilterGroupsAsync", () => _repo.GetFilterGroupsAsync(boardId, academicYearId, academicLevelId, ct));

    public Task<IReadOnlyList<ReportFilterSectionDto>> GetFilterSectionsAsync(int? campusId, int? groupId, int? boardId, int? academicYearId, int? academicLevelId, int? collegeId = null, CancellationToken ct = default)
        => SafeListAsync("GetFilterSectionsAsync", () => _repo.GetFilterSectionsAsync(campusId, groupId, boardId, academicYearId, academicLevelId, collegeId, ct));

    // ---------- Dashboard ----------
    public Task<DashboardReportDto> DashboardAsync(ReportFilterDto f, CancellationToken ct = default)
        => SafeAsync("DashboardAsync", async () =>
        {
            var campuses = await ResolveAggregateCampusesAsync(f);
            if (campuses == null)
                return await _repo.GetDashboardAsync(M(f), ct);
            if (campuses.Count == 0)
                return new DashboardReportDto();

            var parts = new List<DashboardReportDto>(campuses.Count);
            foreach (var cid in campuses)
            {
                parts.Add(await _repo.GetDashboardAsync(M(f, cid), ct));
            }

            if (parts.Count == 1) return parts[0];

            var attParts = parts.Where(p => p.Attendance > 0).ToList();
            var attWeightSum = attParts.Sum(p => p.StudentStrength);
            var weightedAttendance = attWeightSum > 0
                ? Math.Round(attParts.Sum(p => p.Attendance * p.StudentStrength) / attWeightSum, 2)
                : (attParts.Count > 0 ? Math.Round(attParts.Average(p => p.Attendance), 2) : 0m);

            var staffAttNonZero = parts.Where(p => p.StaffAttendance > 0).ToList();

            var passParts = parts.Where(p => p.ResultsPublished > 0).ToList();
            var passWeightSum = passParts.Sum(p => p.ResultsPublished);
            var weightedPass = passWeightSum > 0
                ? Math.Round(passParts.Sum(p => p.PassPercentage * p.ResultsPublished) / passWeightSum, 2)
                : 0m;

            return new DashboardReportDto
            {
                Admissions = parts.Sum(p => p.Admissions),
                Attendance = weightedAttendance,
                StaffAttendance = staffAttNonZero.Count > 0 ? Math.Round(staffAttNonZero.Average(p => p.StaffAttendance), 2) : 0m,
                FeeCollection = parts.Sum(p => p.FeeCollection),
                DueFees = parts.Sum(p => p.DueFees),
                Examinations = parts.Sum(p => p.Examinations),
                ResultsPublished = parts.Sum(p => p.ResultsPublished),
                FacultyWorkload = parts.Sum(p => p.FacultyWorkload),
                StudentStrength = parts.Sum(p => p.StudentStrength),
                PassPercentage = weightedPass,
                ToppersIdentified = parts.Sum(p => p.ToppersIdentified),
                AttendanceEligibleCount = parts.Sum(p => p.AttendanceEligibleCount),
                AttendanceCondonationCount = parts.Sum(p => p.AttendanceCondonationCount),
                AttendanceDetainedCount = parts.Sum(p => p.AttendanceDetainedCount),
                StudentsWithDuesCount = parts.Sum(p => p.StudentsWithDuesCount),
                StudentsClearedCount = parts.Sum(p => p.StudentsClearedCount),
            };
        }, () => new DashboardReportDto());

    // ---------- Admissions ----------
    public Task<IReadOnlyList<AdmissionReportDto>> AdmissionsAsync(ReportFilterDto f, CancellationToken ct = default)
        => ForEachCampusAsync("AdmissionsAsync", f, m => _repo.GetAdmissionsAsync(m, ct));

    // ---------- Student Strength ----------
    public Task<IReadOnlyList<StudentStrengthReportDto>> StudentStrengthAsync(ReportFilterDto f, CancellationToken ct = default)
        => ForEachCampusAsync("StudentStrengthAsync", f, m => _repo.GetStudentStrengthAsync(m, ct));

    // ---------- Attendance ----------
    public Task<IReadOnlyList<AttendanceReportDto>> AttendanceAsync(ReportFilterDto f, CancellationToken ct = default)
        => ForEachCampusAsync("AttendanceAsync", f, m => _repo.GetAttendanceAsync(m, ct));

    // ---------- Faculty Attendance ----------
    public Task<IReadOnlyList<FacultyAttendanceReportDto>> FacultyAttendanceAsync(ReportFilterDto f, CancellationToken ct = default)
        => ForEachCampusAsync("FacultyAttendanceAsync", f, m => _repo.GetFacultyAttendanceAsync(m, ct));

    // ---------- Fee Collection ----------
    public Task<IReadOnlyList<FeeCollectionReportDto>> FeeCollectionAsync(ReportFilterDto f, CancellationToken ct = default)
        => ForEachCampusAsync("FeeCollectionAsync", f, m => _repo.GetFeeCollectionAsync(m, ct));

    // ---------- Outstanding Fees ----------
    public Task<IReadOnlyList<OutstandingFeeReportDto>> OutstandingFeesAsync(ReportFilterDto f, CancellationToken ct = default)
        => ForEachCampusAsync("OutstandingFeesAsync", f, m => _repo.GetOutstandingFeesAsync(m, ct));

    // ---------- Examinations ----------
    public Task<IReadOnlyList<ExaminationReportDto>> ExaminationsAsync(ReportFilterDto f, CancellationToken ct = default)
        => ForEachCampusAsync("ExaminationsAsync", f, m => _repo.GetExaminationsAsync(m, ct));

    // ---------- Results ----------
    public Task<IReadOnlyList<ResultAnalysisReportDto>> ResultsAsync(ReportFilterDto f, CancellationToken ct = default)
        => ForEachCampusAsync("ResultsAsync", f, m => _repo.GetResultsAsync(m, ct));

    // ---------- Pass Percentage ----------
    public Task<IReadOnlyList<PassPercentageReportDto>> PassPercentageAsync(ReportFilterDto f, CancellationToken ct = default)
        => ForEachCampusAsync("PassPercentageAsync", f, m => _repo.GetPassPercentageAsync(m, ct));

    // ---------- Toppers ----------
    public Task<IReadOnlyList<TopperReportDto>> ToppersAsync(ReportFilterDto f, CancellationToken ct = default)
        => ForEachCampusAsync("ToppersAsync", f, m => _repo.GetToppersAsync(m, ct));

    // ---------- Subjects ----------
    public Task<IReadOnlyList<SubjectWiseReportDto>> SubjectsAsync(ReportFilterDto f, CancellationToken ct = default)
        => ForEachCampusAsync("SubjectsAsync", f, m => _repo.GetSubjectsAsync(m, ct));

    // ---------- Groups ----------
    public async Task<IReadOnlyList<GroupWiseReportDto>> GroupsAsync(ReportFilterDto f, CancellationToken ct = default)
    {
        var raw = await ForEachCampusAsync("GroupsAsync", f, m => _repo.GetGroupsAsync(m, ct));
        if (!f.AllCampuses || f.CampusId is > 0 || raw.Count <= 1) return raw;
        return raw.GroupBy(g => g.GroupId).Select(g =>
        {
            var totalStudents = g.Sum(x => x.StudentCount);
            var avgWeight = g.Where(x => x.AveragePercentage > 0).Sum(x => x.StudentCount);
            var passWeight = g.Where(x => x.PassPercentage > 0).Sum(x => x.StudentCount);
            return new GroupWiseReportDto
            {
                GroupId = g.Key,
                GroupName = g.First().GroupName,
                StudentCount = totalStudents,
                AveragePercentage = avgWeight > 0
                    ? Math.Round(g.Where(x => x.AveragePercentage > 0).Sum(x => x.AveragePercentage * x.StudentCount) / avgWeight, 2)
                    : (g.Any(x => x.AveragePercentage > 0) ? Math.Round(g.Where(x => x.AveragePercentage > 0).Average(x => x.AveragePercentage), 2) : 0m),
                PassPercentage = passWeight > 0
                    ? Math.Round(g.Where(x => x.PassPercentage > 0).Sum(x => x.PassPercentage * x.StudentCount) / passWeight, 2)
                    : (g.Any(x => x.PassPercentage > 0) ? Math.Round(g.Where(x => x.PassPercentage > 0).Average(x => x.PassPercentage), 2) : 0m),
            };
        }).OrderBy(x => x.GroupName).ToList();
    }

    // ---------- Sections ----------
    public Task<IReadOnlyList<SectionWiseReportDto>> SectionsAsync(ReportFilterDto f, CancellationToken ct = default)
        => ForEachCampusAsync("SectionsAsync", f, m => _repo.GetSectionsAsync(m, ct));

    // ---------- Faculty Workload ----------
    public Task<IReadOnlyList<FacultyWorkloadReportDto>> FacultyWorkloadAsync(ReportFilterDto f, CancellationToken ct = default)
        => ForEachCampusAsync("FacultyWorkloadAsync", f, m => _repo.GetFacultyWorkloadAsync(m, ct));

    // ---------- Student Performance ----------
    public Task<IReadOnlyList<StudentPerformanceReportDto>> StudentPerformanceAsync(ReportFilterDto f, CancellationToken ct = default)
        => ForEachCampusAsync("StudentPerformanceAsync", f, m => _repo.GetStudentPerformanceAsync(m, ct));

    // ---------- Audit Logs ----------
    public Task<IReadOnlyList<AuditLogDto>> AuditLogsAsync(ReportFilterDto f, CancellationToken ct = default)
        => SafeListAsync("AuditLogsAsync", () => _repo.GetAuditLogsAsync(M(f), f.CollegeId, ct));

    // ---------- Custom Report ----------
    public async Task<object> CustomAsync(
    CustomReportRequestDto request,
    CancellationToken ct = default)
    {
        return request.ReportType.Trim().ToLowerInvariant() switch
        {
            "dashboard" or "summary" => await DashboardAsync(request, ct),
            "admissions" or "admission" => await AdmissionsAsync(request, ct),
            "student-strength" or "studentstrength" => await StudentStrengthAsync(request, ct),
            "attendance" => await AttendanceAsync(request, ct),
            "faculty-attendance" or "staff-attendance" => await FacultyAttendanceAsync(request, ct),
            "fees" or "fee-collection" => await FeeCollectionAsync(request, ct),
            "outstanding" or "outstanding-fees" or "due-fees" => await OutstandingFeesAsync(request, ct),
            "examinations" or "exams" => await ExaminationsAsync(request, ct),
            "results" => await ResultsAsync(request, ct),
            "pass-percentage" or "pass" => await PassPercentageAsync(request, ct),
            "toppers" => await ToppersAsync(request, ct),
            "subjects" or "subject-wise" => await SubjectsAsync(request, ct),
            "groups" or "group-wise" => await GroupsAsync(request, ct),
            "sections" or "section-wise" => await SectionsAsync(request, ct),
            "faculty-workload" or "staff-workload" => await FacultyWorkloadAsync(request, ct),
            "student-performance" => await StudentPerformanceAsync(request, ct),
            "audit-logs" or "audit" => await AuditLogsAsync(request, ct),
            _ => new { Message = "Unsupported report type" }
        };
    }

    // ---------- Export PDF / Excel ----------
    public async Task<(byte[] Content, string ContentType, string FileName)> ExportAsync(
     string reportType,
     ReportFilterDto filter,
     bool pdf,
     CancellationToken ct = default)
    {
        if (string.IsNullOrWhiteSpace(reportType))
            throw new ArgumentException("Report type is required.");

        var request = new CustomReportRequestDto
        {
            ReportType = reportType,
            CampusId = filter.CampusId,
            AllCampuses = filter.AllCampuses,
            CollegeId = filter.CollegeId,
            BoardId = filter.BoardId,
            AcademicYearId = filter.AcademicYearId,
            AcademicLevelId = filter.AcademicLevelId,
            GroupId = filter.GroupId,
            SectionId = filter.SectionId,
            FromDate = filter.FromDate,
            ToDate = filter.ToDate
        };

        // Fetch REAL database data through repository
        var data = await CustomAsync(request, ct);

        // Convert structured DTOs to Tabular Grid
        var tableData = MapToTableData(reportType, data);

        // 1. EXCEL EXPORT (Tabular Spreadsheet via ClosedXML)
        if (!pdf)
        {
            using var workbook = new XLWorkbook();

            var sheetName = string.IsNullOrWhiteSpace(reportType)
                ? "Report"
                : reportType.Trim();

            if (sheetName.Length > 31)
                sheetName = sheetName.Substring(0, 31);

            var worksheet = workbook.Worksheets.Add(sheetName);

            // Title Block
            worksheet.Cell(1, 1).Value = tableData.Title.ToUpperInvariant();
            worksheet.Cell(1, 1).Style.Font.Bold = true;
            worksheet.Cell(1, 1).Style.Font.FontSize = 14;
            worksheet.Cell(1, 1).Style.Font.FontColor = XLColor.FromHtml("#1E3A8A");

            worksheet.Cell(2, 1).Value = $"Generated on: {DateTime.Now:dd-MM-yyyy HH:mm:ss} | College Management System";
            worksheet.Cell(2, 1).Style.Font.Italic = true;
            worksheet.Cell(2, 1).Style.Font.FontColor = XLColor.FromHtml("#64748B");

            int currentRow = 4;

            // KPI Cards Block if present
            if (tableData.Kpis.Count > 0)
            {
                int kpiCol = 1;
                foreach (var kpi in tableData.Kpis)
                {
                    worksheet.Cell(currentRow, kpiCol).Value = kpi.Key;
                    worksheet.Cell(currentRow, kpiCol).Style.Font.Bold = true;
                    worksheet.Cell(currentRow, kpiCol).Style.Font.FontSize = 9;
                    worksheet.Cell(currentRow, kpiCol).Style.Fill.BackgroundColor = XLColor.FromHtml("#F1F5F9");

                    worksheet.Cell(currentRow + 1, kpiCol).Value = kpi.Value;
                    worksheet.Cell(currentRow + 1, kpiCol).Style.Font.Bold = true;
                    worksheet.Cell(currentRow + 1, kpiCol).Style.Font.FontSize = 11;
                    worksheet.Cell(currentRow + 1, kpiCol).Style.Font.FontColor = XLColor.FromHtml("#0F172A");
                    kpiCol++;
                }
                currentRow += 3;
            }

            // Table Headers
            int headerCol = 1;
            foreach (var h in tableData.Headers)
            {
                var cell = worksheet.Cell(currentRow, headerCol);
                cell.Value = h;
                cell.Style.Font.Bold = true;
                cell.Style.Font.FontColor = XLColor.White;
                cell.Style.Fill.BackgroundColor = XLColor.FromHtml("#1E40AF");
                cell.Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
                headerCol++;
            }
            currentRow++;

            // Data Rows
            bool alternate = false;
            foreach (var r in tableData.Rows)
            {
                for (int col = 0; col < r.Length; col++)
                {
                    var cell = worksheet.Cell(currentRow, col + 1);
                    cell.Value = r[col];
                    if (alternate)
                    {
                        cell.Style.Fill.BackgroundColor = XLColor.FromHtml("#F8FAFC");
                    }
                    cell.Style.Border.OutsideBorder = XLBorderStyleValues.Thin;
                    cell.Style.Border.OutsideBorderColor = XLColor.FromHtml("#E2E8F0");
                }
                alternate = !alternate;
                currentRow++;
            }

            try
            {
                worksheet.Columns().AdjustToContents(1, 100);
            }
            catch
            {
                worksheet.Columns().Width = 18;
            }

            using var stream = new MemoryStream();
            workbook.SaveAs(stream);

            return (
                stream.ToArray(),
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                $"{reportType}-report.xlsx"
            );
        }

        // 2. PDF EXPORT (Tabular Document via QuestPDF)
        if (_pdfBrandingService == null)
        {
            throw new InvalidOperationException("PDF branding service is not configured.");
        }

        var branding = await _pdfBrandingService.ResolveAsync(
            collegeId: filter.CollegeId,
            campusId: filter.CampusId,
            cancellationToken: ct);

        QuestPDF.Settings.License = LicenseType.Community;

        var pdfBytes = Document.Create(document =>
        {
            document.Page(page =>
            {
                page.Size(PageSizes.A4.Landscape());
                page.Margin(25);

                page.Header().Element(h =>
                    PdfBrandingHeaderHelper.ComposeHeader(h, branding, new PdfBrandingHeaderOptions
                    {
                        LogoMaxSize = 34f,
                        FontSize = 14.5f,
                        PrimaryColorHex = "#1E3A8A",
                        BorderColorHex = "#CBD5E1",
                        AccentColorHex = "#1E3A8A",
                        RightBadgeTitle = tableData.Title,
                        RightBadgeSubtitle = $"Date: {DateTime.Now:dd MMM yyyy, HH:mm}"
                    }));

                page.Content().PaddingTop(12).Column(column =>
                {
                    if (tableData.Kpis.Count > 0)
                    {
                        column.Item().PaddingBottom(10).Row(kpiRow =>
                        {
                            foreach (var k in tableData.Kpis)
                            {
                                kpiRow.RelativeItem().Border(1).BorderColor("#E2E8F0").Background("#F8FAFC").Padding(6).Column(c =>
                                {
                                    c.Item().Text(k.Key).FontSize(7).FontColor("#64748B").Bold();
                                    c.Item().Text(k.Value).FontSize(11).FontColor("#0F172A").Bold();
                                });
                            }
                        });
                    }

                    column.Item().Table(table =>
                    {
                        table.ColumnsDefinition(cols =>
                        {
                            cols.ConstantColumn(30); // S.No / Rank
                            for (int i = 1; i < tableData.Headers.Length; i++)
                            {
                                cols.RelativeColumn();
                            }
                        });

                        table.Header(header =>
                        {
                            foreach (var h in tableData.Headers)
                            {
                                header.Cell().Background("#1E40AF").Padding(5).AlignCenter().Text(h).FontSize(8).Bold().FontColor("#FFFFFF");
                            }
                        });

                        int rowIdx = 0;
                        foreach (var r in tableData.Rows)
                        {
                            var bg = rowIdx % 2 == 1 ? "#F8FAFC" : "#FFFFFF";
                            for (int col = 0; col < r.Length; col++)
                            {
                                var cell = table.Cell().Background(bg).BorderBottom(1).BorderColor("#E2E8F0").Padding(4);
                                if (col == 0)
                                    cell.AlignCenter().Text(r[col]).FontSize(8);
                                else
                                    cell.AlignLeft().Text(r[col]).FontSize(8);
                            }
                            rowIdx++;
                        }
                    });
                });

                page.Footer().AlignCenter().Text(text =>
                {
                    text.Span("Page ");
                    text.CurrentPageNumber();
                    text.Span(" of ");
                    text.TotalPages();
                    text.Span($" | {branding.CollegeName}");
                });
            });
        }).GeneratePdf();

        return (
            pdfBytes,
            "application/pdf",
            $"{reportType}-report.pdf"
        );
    }

    private static (string Title, string[] Headers, List<string[]> Rows, List<(string Key, string Value)> Kpis) MapToTableData(string reportType, object data)
    {
        var rows = new List<string[]>();
        var kpis = new List<(string Key, string Value)>();
        string title = "Report";
        string[] headers = Array.Empty<string>();

        switch (data)
        {
            case DashboardReportDto d:
                title = "Dashboard Overview & KPI Summary";
                headers = new[] { "S.No", "Metric Name", "Metric Value", "Category" };
                kpis.Add(("Total Admissions", $"{d.Admissions}"));
                kpis.Add(("Attendance Rate", $"{d.Attendance:F2}%"));
                kpis.Add(("Fee Collections", $"₹{d.FeeCollection:N2}"));
                kpis.Add(("Outstanding Dues", $"₹{d.DueFees:N2}"));
                kpis.Add(("Student Strength", $"{d.StudentStrength}"));
                kpis.Add(("Pass Percentage", $"{d.PassPercentage:F1}%"));
                rows.Add(new[] { "1", "Total Admissions", $"{d.Admissions}", "Academics" });
                rows.Add(new[] { "2", "Average Student Attendance", $"{d.Attendance:F2}%", "Attendance" });
                rows.Add(new[] { "3", "Total Fee Collection", $"₹{d.FeeCollection:N2}", "Finance" });
                rows.Add(new[] { "4", "Total Outstanding Due Fees", $"₹{d.DueFees:N2}", "Finance" });
                rows.Add(new[] { "5", "Total Examinations Conducted", $"{d.Examinations}", "Examinations" });
                rows.Add(new[] { "6", "Published Exam Results", $"{d.ResultsPublished}", "Examinations" });
                rows.Add(new[] { "7", "Total Faculty Workload", $"{d.FacultyWorkload:F1} hrs/wk", "Staff" });
                rows.Add(new[] { "8", "Total Student Strength", $"{d.StudentStrength}", "Students" });
                rows.Add(new[] { "9", "Overall Pass Percentage", $"{d.PassPercentage:F1}%", "Academics" });
                rows.Add(new[] { "10", "Toppers Identified", $"{d.ToppersIdentified}", "Academics" });
                rows.Add(new[] { "11", "Staff Attendance Rate", $"{d.StaffAttendance:F2}%", "Staff" });
                rows.Add(new[] { "12", "Attendance Eligible (>=75%)", $"{d.AttendanceEligibleCount}", "Compliance" });
                rows.Add(new[] { "13", "Attendance Condonation (65-74.9%)", $"{d.AttendanceCondonationCount}", "Compliance" });
                rows.Add(new[] { "14", "Attendance Detained (<65%)", $"{d.AttendanceDetainedCount}", "Compliance" });
                rows.Add(new[] { "15", "Students With Fee Dues", $"{d.StudentsWithDuesCount}", "Finance Compliance" });
                rows.Add(new[] { "16", "Students Fee Cleared", $"{d.StudentsClearedCount}", "Finance Compliance" });
                break;

            case IReadOnlyList<AdmissionReportDto> adm:
                title = "Student Admissions Detailed Report";
                headers = new[] { "S.No", "Admission No", "Student Name", "Board", "Group", "Section", "Admission Date", "Status" };
                kpis.Add(("Total Admissions", $"{adm.Count}"));
                kpis.Add(("Approved", $"{adm.Count(x => x.IsApproved || x.Status == "Approved")}"));
                kpis.Add(("Pending", $"{adm.Count(x => (!x.IsApproved && !x.IsRejected) || x.Status == "Pending")}"));
                kpis.Add(("Rejected", $"{adm.Count(x => x.IsRejected || x.Status == "Rejected")}"));
                int aIdx = 1;
                foreach (var a in adm)
                {
                    rows.Add(new[]
                    {
                        $"{aIdx++}",
                        a.AdmissionNo ?? $"ADM-{a.AdmissionId}",
                        a.StudentName ?? "—",
                        a.BoardName ?? a.Board ?? "—",
                        a.GroupName ?? a.Group ?? "—",
                        a.SectionName ?? a.Section ?? "—",
                        a.AdmissionDate?.ToString("dd-MM-yyyy") ?? a.Period ?? "—",
                        a.Status ?? (a.IsApproved ? "Approved" : "Pending")
                    });
                }
                break;

            case IReadOnlyList<StudentStrengthReportDto> ssList:
                title = "Student Strength Detailed Report";
                var allStudents = ssList.SelectMany(x => x.Students ?? Enumerable.Empty<StudentStrengthStudentDto>()).ToList();
                var totS = ssList.Sum(x => x.TotalStudents);
                var totM = ssList.Sum(x => x.MaleStudents);
                var totF = ssList.Sum(x => x.FemaleStudents);
                kpis.Add(("Total Students", $"{totS}"));
                kpis.Add(("Male Students", $"{totM}"));
                kpis.Add(("Female Students", $"{totF}"));

                if (allStudents.Count > 0)
                {
                    headers = new[] { "S.No", "Admission No", "Roll No", "Student Name", "Gender", "Group", "Section", "Board", "Mobile" };
                    int stuIdx = 1;
                    foreach (var s in allStudents)
                    {
                        rows.Add(new[]
                        {
                            $"{stuIdx++}",
                            s.AdmissionNo ?? $"STU-{s.StudentId}",
                            s.RollNo ?? "—",
                            s.StudentName ?? "—",
                            s.Gender ?? "—",
                            s.GroupName ?? "—",
                            s.SectionName ?? "—",
                            s.BoardName ?? "—",
                            s.MobileNumber ?? "—"
                        });
                    }
                }
                else
                {
                    headers = new[] { "S.No", "Group", "Section", "Capacity", "Utilization %", "Male Students", "Female Students", "Total Strength" };
                    int ssIdx = 1;
                    foreach (var s in ssList)
                    {
                        rows.Add(new[]
                        {
                            $"{ssIdx++}",
                            s.GroupName ?? "—",
                            s.SectionName ?? "—",
                            $"{s.MaximumStrength}",
                            $"{s.UtilizationPercentage:F1}%",
                            $"{s.MaleStudents}",
                            $"{s.FemaleStudents}",
                            $"{s.TotalStudents}"
                        });
                    }
                }
                break;

            case IReadOnlyList<AttendanceReportDto> att:
                title = "Student Attendance Detailed Report";
                headers = new[] { "S.No", "Date", "Present", "Absent", "Late", "Leave", "Total Students", "Attendance %" };
                var avgAtt = att.Any() ? Math.Round(att.Average(x => x.AttendancePercentage), 2) : 0;
                kpis.Add(("Total Log Days", $"{att.Count}"));
                kpis.Add(("Average Attendance", $"{avgAtt}%"));
                int attIdx = 1;
                foreach (var a in att)
                {
                    rows.Add(new[]
                    {
                        $"{attIdx++}",
                        a.AttendanceDate?.ToString("dd-MM-yyyy") ?? a.Period ?? "—",
                        $"{a.Present}",
                        $"{a.Absent}",
                        $"{a.Late}",
                        $"{a.Leave}",
                        $"{a.TotalStudents}",
                        $"{a.AttendancePercentage:F1}%"
                    });
                }
                break;

            case IReadOnlyList<FacultyAttendanceReportDto> fa:
                title = "Faculty & Staff Attendance Report";
                headers = new[] { "S.No", "Faculty Name", "Department", "Designation", "Total Days", "Present", "Late", "Absent", "Leave", "Attendance %" };
                kpis.Add(("Total Staff", $"{fa.Count}"));
                kpis.Add(("Avg Attendance", fa.Count > 0 ? $"{Math.Round(fa.Average(x => x.AttendancePercentage), 1)}%" : "0%"));
                int faIdx = 1;
                foreach (var f in fa)
                {
                    rows.Add(new[]
                    {
                        $"{faIdx++}",
                        f.FacultyName ?? "—",
                        f.DepartmentName ?? "Academics",
                        f.Designation ?? "Staff",
                        $"{f.TotalDays}",
                        $"{f.Present}",
                        $"{f.Late}",
                        $"{f.Absent}",
                        $"{f.Leave}",
                        $"{f.AttendancePercentage:F1}%"
                    });
                }
                break;

            case IReadOnlyList<FeeCollectionReportDto> fees:
                title = "Fee Collection & Transactions Detailed Report";
                headers = new[] { "S.No", "Receipt / ID", "Admission No", "Student Name", "Group", "Section", "Paid Amount", "Date", "Payment Mode", "Status" };
                var sumCollected = fees.Sum(x => x.PaidAmount > 0 ? x.PaidAmount : x.Collected);
                kpis.Add(("Total Collected", $"₹{sumCollected:N2}"));
                kpis.Add(("Transactions", $"{fees.Count}"));
                int feeIdx = 1;
                foreach (var f in fees)
                {
                    rows.Add(new[]
                    {
                        $"{feeIdx++}",
                        f.ReceiptNo ?? $"REC-{f.PaymentId}",
                        f.AdmissionNo ?? "—",
                        f.StudentName ?? "—",
                        f.GroupName ?? "—",
                        f.SectionName ?? "—",
                        $"₹{(f.PaidAmount > 0 ? f.PaidAmount : f.Collected):N2}",
                        f.PaymentDate?.ToString("dd-MM-yyyy") ?? f.Period ?? "—",
                        f.PaymentMode ?? "Online",
                        f.Status ?? "Paid"
                    });
                }
                break;

            case IReadOnlyList<OutstandingFeeReportDto> dues:
                title = "Outstanding Due Fees & Defaulters Report";
                headers = new[] { "S.No", "Admission No", "Roll No", "Student Name", "Group", "Section", "Total Fee", "Paid Fee", "Due Amount", "Status" };
                var sumDue = dues.Sum(x => x.DueAmount);
                var sumPaid = dues.Sum(x => x.PaidAmount);
                var sumTotal = dues.Sum(x => x.TotalAmount);
                kpis.Add(("Students With Dues", $"{dues.Count}"));
                kpis.Add(("Total Fee Amount", $"₹{sumTotal:N2}"));
                kpis.Add(("Total Paid Amount", $"₹{sumPaid:N2}"));
                kpis.Add(("Total Due Amount", $"₹{sumDue:N2}"));
                int dueIdx = 1;
                foreach (var d in dues)
                {
                    rows.Add(new[]
                    {
                        $"{dueIdx++}",
                        d.AdmissionNo ?? "—",
                        d.RollNo ?? "—",
                        d.StudentName ?? "—",
                        d.GroupName ?? "—",
                        d.SectionName ?? "—",
                        $"₹{d.TotalAmount:N2}",
                        $"₹{d.PaidAmount:N2}",
                        $"₹{d.DueAmount:N2}",
                        d.FeeStatus ?? "Due"
                    });
                }
                break;

            case IReadOnlyList<ExaminationReportDto> exams:
                title = "Examinations Master & Schedules Report";
                headers = new[] { "S.No", "Exam Code", "Exam Name", "Academic Year", "Group", "Type", "Start Date", "End Date", "Status", "Eligible", "Pass %" };
                kpis.Add(("Total Examinations", $"{exams.Count}"));
                int exIdx = 1;
                foreach (var e in exams)
                {
                    rows.Add(new[]
                    {
                        $"{exIdx++}",
                        e.ExamCode ?? "—",
                        e.ExamName ?? "—",
                        e.AcademicYear ?? "—",
                        e.GroupName ?? "—",
                        e.ExamType ?? "—",
                        e.StartDate ?? "—",
                        e.EndDate ?? "—",
                        e.Status ?? "—",
                        $"{e.TotalEligibleStudents}",
                        $"{e.PassPercentage:F1}%"
                    });
                }
                break;

            case IReadOnlyList<ResultAnalysisReportDto> results:
                title = "Examination Results Detailed Analysis Report";
                headers = new[] { "S.No", "Roll No", "Student Name", "Exam Name", "Subject", "Marks Obtained", "Max Marks", "Percentage", "Grade", "Result", "Date" };
                var passCount = results.Count(x => string.Equals(x.ResultStatus, "Pass", StringComparison.OrdinalIgnoreCase) || string.Equals(x.ResultStatus, "Passed", StringComparison.OrdinalIgnoreCase) || string.Equals(x.ResultStatus, "PROMOTED", StringComparison.OrdinalIgnoreCase));
                var failCount = results.Count - passCount;
                kpis.Add(("Total Results", $"{results.Count}"));
                kpis.Add(("Passed", $"{passCount}"));
                kpis.Add(("Failed", $"{failCount}"));
                kpis.Add(("Pass %", results.Count > 0 ? $"{Math.Round((decimal)passCount * 100m / results.Count, 1)}%" : "0%"));
                int resIdx = 1;
                foreach (var r in results)
                {
                    rows.Add(new[]
                    {
                        $"{resIdx++}",
                        r.RollNo ?? "—",
                        r.StudentName ?? "—",
                        r.ExamName ?? "—",
                        r.SubjectName ?? "—",
                        $"{(r.MarksObtained > 0 || r.TotalMarks == 0 ? r.MarksObtained : r.TotalMarks):F1}",
                        $"{(r.MaxMarks > 0 ? r.MaxMarks : 100m):F0}",
                        $"{r.AveragePercentage:F1}%",
                        r.Grade ?? "—",
                        r.ResultStatus ?? "Pass",
                        r.PublishedDate?.ToString("dd-MM-yyyy") ?? "—"
                    });
                }
                break;

            case IReadOnlyList<PassPercentageReportDto> pp:
                title = "Academic Pass Percentage Report";
                headers = new[] { "S.No", "Exam Name", "Group", "Appeared", "Passed", "Failed", "Pass Percentage %" };
                var totApp = pp.Sum(x => x.TotalAppeared);
                var totPass = pp.Sum(x => x.Passed);
                kpis.Add(("Total Appeared", $"{totApp}"));
                kpis.Add(("Total Passed", $"{totPass}"));
                kpis.Add(("Overall Pass %", totApp > 0 ? $"{Math.Round((decimal)totPass * 100m / totApp, 1)}%" : "0%"));
                int ppIdx = 1;
                foreach (var p in pp)
                {
                    rows.Add(new[]
                    {
                        $"{ppIdx++}",
                        p.ExamName ?? "—",
                        p.GroupName ?? "—",
                        $"{p.TotalAppeared}",
                        $"{p.Passed}",
                        $"{p.Failed}",
                        $"{p.PassPercentage:F1}%"
                    });
                }
                break;

            case IReadOnlyList<TopperReportDto> tops:
                title = "Student Toppers & Rankers Leaderboard";
                headers = new[] { "Rank", "Student Name", "Roll No", "Group", "Section", "Total Marks", "Percentage %", "Passed Subjects" };
                kpis.Add(("Toppers Identified", $"{tops.Count}"));
                int tIdx = 1;
                foreach (var t in tops)
                {
                    rows.Add(new[]
                    {
                        t.Rank > 0 ? $"#{t.Rank}" : $"{tIdx++}",
                        t.StudentName ?? "—",
                        t.RollNo ?? "—",
                        t.GroupName ?? "—",
                        t.SectionName ?? "—",
                        $"{t.TotalMarks:F0}",
                        $"{t.Percentage:F1}%",
                        $"{t.PassedSubjects}"
                    });
                }
                break;

            case IReadOnlyList<FacultyWorkloadReportDto> fw:
                title = "Faculty Workload & Allocation Report";
                headers = new[] { "S.No", "Employee ID", "Faculty Name", "Department", "Assigned Periods", "Weekly Hours" };
                var sumHours = Math.Round(fw.Sum(x => x.HoursPerWeek), 1);
                kpis.Add(("Total Faculty", $"{fw.Count}"));
                kpis.Add(("Total Teaching Hours", $"{sumHours:F1} hrs"));
                int fwIdx = 1;
                foreach (var f in fw)
                {
                    rows.Add(new[]
                    {
                        $"{fwIdx++}",
                        f.FacultyEmployeeId ?? $"EMP-{f.FacultyId}",
                        f.FacultyName ?? "—",
                        f.DepartmentName ?? "Academics",
                        $"{f.PeriodCount}",
                        $"{f.HoursPerWeek:F1} hrs"
                    });
                }
                break;

            case IReadOnlyList<StudentPerformanceReportDto> sp:
                title = "Student Academic Performance Report";
                headers = new[] { "S.No", "Admission No", "Roll No", "Student Name", "Average %", "Passed", "Failed", "Attendance %", "Grade" };
                kpis.Add(("Students Evaluated", $"{sp.Count}"));
                if (sp.Count > 0)
                {
                    kpis.Add(("Avg Academic %", $"{Math.Round(sp.Average(x => x.AveragePercentage), 1)}%"));
                    kpis.Add(("Avg Attendance %", $"{Math.Round(sp.Average(x => x.AttendancePercentage), 1)}%"));
                }
                int spIdx = 1;
                foreach (var s in sp)
                {
                    rows.Add(new[]
                    {
                        $"{spIdx++}",
                        s.AdmissionNo ?? "—",
                        s.RollNo ?? "—",
                        s.StudentName ?? "—",
                        $"{s.AveragePercentage:F1}%",
                        $"{s.PassedSubjects}",
                        $"{s.FailedSubjects}",
                        $"{s.AttendancePercentage:F1}%",
                        s.Grade ?? "—"
                    });
                }
                break;

            case IReadOnlyList<SubjectWiseReportDto> subs:
                title = "Subject-Wise Performance Analysis Report";
                headers = new[] { "S.No", "Subject", "Evaluated Students", "Average Marks", "Pass Percentage %" };
                kpis.Add(("Subjects Evaluated", $"{subs.Count}"));
                if (subs.Count > 0)
                    kpis.Add(("Avg Pass %", $"{Math.Round(subs.Average(x => x.PassPercentage), 1)}%"));
                int subIdx = 1;
                foreach (var sub in subs)
                {
                    rows.Add(new[]
                    {
                        $"{subIdx++}",
                        sub.SubjectName ?? "—",
                        $"{sub.Students}",
                        $"{sub.AverageMarks:F2}",
                        $"{sub.PassPercentage:F1}%"
                    });
                }
                break;

            case IReadOnlyList<GroupWiseReportDto> grps:
                title = "Group-Wise Academic Analysis Report";
                headers = new[] { "S.No", "Group", "Enrolled Students", "Average Percentage %", "Pass Percentage %" };
                kpis.Add(("Active Groups", $"{grps.Count}"));
                kpis.Add(("Total Students", $"{grps.Sum(x => x.StudentCount)}"));
                int grpIdx = 1;
                foreach (var g in grps)
                {
                    rows.Add(new[]
                    {
                        $"{grpIdx++}",
                        g.GroupName ?? "—",
                        $"{g.StudentCount}",
                        $"{g.AveragePercentage:F1}%",
                        $"{g.PassPercentage:F1}%"
                    });
                }
                break;

            case IReadOnlyList<SectionWiseReportDto> secs:
                title = "Section-Wise Academic Analysis Report";
                headers = new[] { "S.No", "Section", "Group", "Enrolled Students", "Average Percentage %", "Pass Percentage %" };
                kpis.Add(("Active Sections", $"{secs.Count}"));
                kpis.Add(("Total Students", $"{secs.Sum(x => x.StudentCount)}"));
                int secIdx = 1;
                foreach (var sc in secs)
                {
                    rows.Add(new[]
                    {
                        $"{secIdx++}",
                        sc.SectionName ?? "—",
                        sc.GroupName ?? "—",
                        $"{sc.StudentCount}",
                        $"{sc.AveragePercentage:F1}%",
                        $"{sc.PassPercentage:F1}%"
                    });
                }
                break;

            case IReadOnlyList<AuditLogDto> logs:
                title = "System Security & User Activity Audit Logs";
                headers = new[] { "S.No", "User", "Action", "Entity", "Description", "Timestamp" };
                kpis.Add(("Total Audit Logs", $"{logs.Count}"));
                int logIdx = 1;
                foreach (var l in logs)
                {
                    rows.Add(new[]
                    {
                        $"{logIdx++}",
                        l.Actor ?? "System",
                        l.Action ?? "—",
                        l.Target ?? "—",
                        l.Details ?? "—",
                        l.CreatedAt.ToString("dd-MM-yyyy HH:mm")
                    });
                }
                break;

            default:
                title = $"{char.ToUpper(reportType[0])}{reportType.Substring(1)} Report";
                headers = new[] { "S.No", "Information", "Value" };
                rows.Add(new[] { "1", "Report Status", "Completed" });
                break;
        }

        if (headers.Length == 0)
        {
            headers = new[] { "S.No", "Item", "Status" };
            rows.Add(new[] { "1", "No records found for the selected filter criteria.", "—" });
        }
        else if (rows.Count == 0)
        {
            var emptyRow = new string[headers.Length];
            emptyRow[0] = "1";
            emptyRow[1] = "No records found for the selected filters.";
            for (int i = 2; i < headers.Length; i++) emptyRow[i] = "—";
            rows.Add(emptyRow);
        }

        return (title, headers, rows, kpis);
    }
}

