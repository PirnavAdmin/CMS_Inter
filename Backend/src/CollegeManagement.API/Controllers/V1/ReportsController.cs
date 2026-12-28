using CollegeManagement.API.Helpers;
using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using Asp.Versioning;
using CollegeManagement.API.DTOs.Reports;
using CollegeManagement.API.Filters;
using CollegeManagement.API.Services.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Cors;
using Microsoft.AspNetCore.Mvc;

namespace CollegeManagement.API.Controllers.V1;

[ApiController]
[ApiVersion("1.0")]
[Route("api/v{version:apiVersion}/reports")]
[EnableCors("AllowFrontend")]
[Authorize]
[RequirePermission("reports-analytics")]
[Produces("application/json")]
public class ReportsController : ControllerBase
{
    private readonly IReportService _reportService;

    public ReportsController(IReportService reportService)
    {
        _reportService = reportService;
    }

    

    private int? GetCampusIdFromRequest(int? queryCampusId)
    {
        if ((!queryCampusId.HasValue || queryCampusId.Value <= 0) && User != null)
        {
            bool isGlobalAdmin = User.IsInRole("Super Admin") || User.IsInRole("SuperAdmin")
                || User.IsInRole("Admin") || User.IsInRole("Administrator")
                || User.Claims.Any(c => (c.Type == System.Security.Claims.ClaimTypes.Role || c.Type == "role")
                    && (c.Value == "Super Admin" || c.Value == "SuperAdmin" || c.Value == "Admin" || c.Value == "Administrator"));
            if (isGlobalAdmin)
                return null; // Honor explicit "All Campuses" selection for system/college admins
        }
        var resolvedCampusId = CampusContextResolver.ResolveAndValidateCampusId(User!, queryCampusId);
        return resolvedCampusId > 0 ? resolvedCampusId : null;
    }

    private int? GetCollegeIdFromUser()
    {
        var val = User?.FindFirst("CollegeId")?.Value ?? User?.FindFirst("collegeId")?.Value;
        if (int.TryParse(val, out var cid) && cid > 0)
            return cid;
        return null;
    }

    private ReportFilterDto PrepareFilter(ReportFilterDto? filter)
    {
        filter ??= new ReportFilterDto();
        filter.CollegeId ??= GetCollegeIdFromUser();
        if (filter.AllCampuses)
        {
            filter.CampusId = null;
            return filter;
        }
        filter.CampusId = GetCampusIdFromRequest(filter.CampusId);
        return filter;
    }

    // =========================================================================
    // 1. FILTER DROPDOWNS (100% Stored Procedures via Service & Repository)
    // =========================================================================

    [HttpGet("filters/boards")]
    public async Task<IActionResult> GetBoards([FromQuery] int? campusId = null, [FromQuery] bool allCampuses = false, CancellationToken ct = default)
    {
        campusId = allCampuses ? null : GetCampusIdFromRequest(campusId);
        var collegeId = GetCollegeIdFromUser();
        var result = await _reportService.GetFilterBoardsAsync(campusId, collegeId, ct);
        return Ok(result);
    }

    [HttpGet("filters/academic-years")]
    public async Task<IActionResult> GetAcademicYears([FromQuery] int? boardId = null, [FromQuery] int? campusId = null, [FromQuery] bool allCampuses = false, CancellationToken ct = default)
    {
        campusId = allCampuses ? null : GetCampusIdFromRequest(campusId);
        var collegeId = GetCollegeIdFromUser();
        var result = await _reportService.GetFilterAcademicYearsAsync(boardId, campusId, collegeId, ct);
        return Ok(result);
    }

    [HttpGet("filters/academic-levels")]
    public async Task<IActionResult> GetAcademicLevels([FromQuery] int? boardId = null, CancellationToken ct = default)
    {
        var result = await _reportService.GetFilterAcademicLevelsAsync(boardId, ct);
        return Ok(result);
    }

    [HttpGet("filters/groups")]
    public async Task<IActionResult> GetGroups(
        [FromQuery] int? boardId = null,
        [FromQuery] int? academicYearId = null,
        [FromQuery] int? academicLevelId = null,
        CancellationToken ct = default)
    {
        var result = await _reportService.GetFilterGroupsAsync(boardId, academicYearId, academicLevelId, ct);
        return Ok(result);
    }

    [HttpGet("filters/sections")]
    public async Task<IActionResult> GetSections(
        [FromQuery] int? campusId = null,
        [FromQuery] int? groupId = null,
        [FromQuery] int? boardId = null,
        [FromQuery] int? academicYearId = null,
        [FromQuery] int? academicLevelId = null,
        [FromQuery] bool allCampuses = false,
        CancellationToken ct = default)
    {
        campusId = allCampuses ? null : GetCampusIdFromRequest(campusId);
        var collegeId = GetCollegeIdFromUser();
        var result = await _reportService.GetFilterSectionsAsync(campusId, groupId, boardId, academicYearId, academicLevelId, collegeId, ct);
        return Ok(result);
    }

    // =========================================================================
    // 2. OVERVIEW / DASHBOARD METRICS (10 CARDS)
    // =========================================================================

    [HttpGet("dashboard")]
    public async Task<IActionResult> Dashboard([FromQuery] ReportFilterDto filter, CancellationToken ct = default)
    {
        filter = PrepareFilter(filter);
        var data = await _reportService.DashboardAsync(filter, ct);
        return Ok(data);
    }

    // =========================================================================
    // 3. 10+ DETAILED REPORT QUERIES (FULL RECORDS + COUNTS)
    // =========================================================================

    // 1. Admissions Details
    [HttpGet("details/admissions")]
    public async Task<IActionResult> AdmissionsDetails([FromQuery] ReportFilterDto filter, CancellationToken ct = default)
    {
        filter = PrepareFilter(filter);
        var data = await _reportService.AdmissionsAsync(filter, ct);
        var rejected = data.Count(x => x.IsRejected || string.Equals(x.Status, "Rejected", StringComparison.OrdinalIgnoreCase));
        var approved = data.Count(x => !(x.IsRejected || string.Equals(x.Status, "Rejected", StringComparison.OrdinalIgnoreCase))
            && (x.IsApproved || string.Equals(x.Status, "Approved", StringComparison.OrdinalIgnoreCase)));
        var pending = data.Count - approved - rejected;

        return Ok(new
        {
            total = data.Count,
            approved,
            rejected,
            pending,
            details = data
        });
    }

    // 2. Attendance Details
    [HttpGet("details/attendance")]
    public async Task<IActionResult> AttendanceDetails([FromQuery] ReportFilterDto filter, CancellationToken ct = default)
    {
        filter = PrepareFilter(filter);
        var data = await _reportService.AttendanceAsync(filter, ct);
        var totalPresent = data.Sum(x => x.Present);
        var totalAbsent = data.Sum(x => x.Absent);
        var totalLate = data.Sum(x => x.Late);
        var totalLeave = data.Sum(x => x.Leave);
        var totalRecorded = totalPresent + totalAbsent + totalLate + totalLeave;
        var overallPercentage = totalRecorded > 0 ? Math.Round((double)(totalPresent + totalLate) * 100.0 / totalRecorded, 2) : 0;
        return Ok(new
        {
            totalDays = data.Count,
            totalRecords = data.Count,
            totalPresent,
            totalAbsent,
            totalLate,
            totalLeave,
            overallPercentage,
            details = data
        });
    }

    // 3. Staff Attendance Details
    [HttpGet("details/staff-attendance")]
    [HttpGet("details/faculty-attendance")]
    public async Task<IActionResult> FacultyAttendanceDetails([FromQuery] ReportFilterDto filter, CancellationToken ct = default)
    {
        filter = PrepareFilter(filter);
        var data = await _reportService.FacultyAttendanceAsync(filter, ct);
        var totalDays = data.Sum(x => x.TotalDays);
        var totalPresentOrLate = data.Sum(x => x.Present + x.Late);
        var avgPct = totalDays > 0 ? Math.Round((double)totalPresentOrLate * 100.0 / totalDays, 2) : 0;
        return Ok(new
        {
            totalFaculty = data.Count,
            averageAttendancePercentage = avgPct,
            details = data
        });
    }

    // 4. Fee Collection Details
    [HttpGet("details/fee-collection")]
    public async Task<IActionResult> FeeCollectionDetails([FromQuery] ReportFilterDto filter, CancellationToken ct = default)
    {
        filter = PrepareFilter(filter);
        var data = await _reportService.FeeCollectionAsync(filter, ct);
        var totalCollected = data.Sum(x => x.PaidAmount > 0 ? x.PaidAmount : x.Collected);
        var totalDiscount = data.Sum(x => x.Discount);
        var totalFine = data.Sum(x => x.Fine);
        return Ok(new
        {
            totalCollected,
            totalDiscount,
            totalFine,
            transactions = data.Count,
            totalTransactions = data.Count,
            details = data
        });
    }

    // 5. Due Fees Details
    [HttpGet("details/due-fees")]
    [HttpGet("details/outstanding-fees")]
    public async Task<IActionResult> DueFeesDetails([FromQuery] ReportFilterDto filter, CancellationToken ct = default)
    {
        filter = PrepareFilter(filter);
        var data = await _reportService.OutstandingFeesAsync(filter, ct);
        var totalDue = data.Sum(x => x.DueAmount);
        var totalFee = data.Sum(x => x.TotalAmount);
        var totalPaid = data.Sum(x => x.PaidAmount);
        return Ok(new
        {
            totalDue,
            totalFeeAmount = totalFee,
            totalPaidAmount = totalPaid,
            studentsWithDue = data.Count,
            totalStudentsWithDue = data.Count,
            details = data
        });
    }

    // 6. Examinations Details
    [HttpGet("details/examinations")]
    public async Task<IActionResult> ExaminationsDetails([FromQuery] ReportFilterDto filter, CancellationToken ct = default)
    {
        filter = PrepareFilter(filter);
        var data = await _reportService.ExaminationsAsync(filter, ct);
        var completed = data.Count(x => string.Equals(x.Status, "Completed", StringComparison.OrdinalIgnoreCase) || string.Equals(x.Status, "Published", StringComparison.OrdinalIgnoreCase));
        var upcoming = data.Count(x => string.Equals(x.Status, "Upcoming", StringComparison.OrdinalIgnoreCase) || string.Equals(x.Status, "Scheduled", StringComparison.OrdinalIgnoreCase));
        var pendingEvaluation = data.Count(x => string.Equals(x.Status, "Pending Evaluation", StringComparison.OrdinalIgnoreCase) || string.Equals(x.Status, "Ongoing", StringComparison.OrdinalIgnoreCase));
        return Ok(new
        {
            totalExams = data.Count,
            total = data.Count,
            completed,
            upcoming,
            pendingEvaluation,
            details = data,
            items = data
        });
    }

    // 7. Results Published Details
    [HttpGet("details/results")]
    public async Task<IActionResult> ResultsDetails([FromQuery] ReportFilterDto filter, CancellationToken ct = default)
    {
        filter = PrepareFilter(filter);
        var data = await _reportService.ResultsAsync(filter, ct);
        var passed = data.Count(x => string.Equals(x.ResultStatus, "Pass", StringComparison.OrdinalIgnoreCase) || string.Equals(x.ResultStatus, "Passed", StringComparison.OrdinalIgnoreCase) || string.Equals(x.ResultStatus, "PROMOTED", StringComparison.OrdinalIgnoreCase));
        var failed = data.Count - passed;
        var pct = data.Count > 0 ? Math.Round((double)passed * 100 / data.Count, 2) : 0;
        return Ok(new
        {
            total = data.Count,
            totalResults = data.Count,
            passed,
            failed,
            passPercentage = pct,
            results = data,
            details = data
        });
    }

    // 8. Staff Workload Details
    [HttpGet("details/staff-workload")]
    [HttpGet("details/faculty-workload")]
    public async Task<IActionResult> FacultyWorkloadDetails([FromQuery] ReportFilterDto filter, CancellationToken ct = default)
    {
        filter = PrepareFilter(filter);
        var data = await _reportService.FacultyWorkloadAsync(filter, ct);
        var totalStaff = data.Select(x => x.FacultyId).Distinct().Count();
        var totalHours = Math.Round(data.Sum(x => x.HoursPerWeek), 1);
        var totalPeriods = data.Sum(x => x.PeriodCount);
        return Ok(new
        {
            faculty = totalStaff,
            totalFaculty = totalStaff,
            totalHours,
            totalPeriods,
            averageHoursPerFaculty = totalStaff > 0 ? Math.Round((double)totalHours / totalStaff, 2) : 0,
            details = data
        });
    }

    // 9. Student Strength Details
    [HttpGet("details/student-strength")]
    public async Task<IActionResult> StudentStrengthDetails([FromQuery] ReportFilterDto filter, CancellationToken ct = default)
    {
        filter = PrepareFilter(filter);
        var data = await _reportService.StudentStrengthAsync(filter, ct);
        var total = data.Sum(x => x.TotalStudents);
        var male = data.Sum(x => x.MaleStudents);
        var female = data.Sum(x => x.FemaleStudents);
        var other = data.Sum(x => x.OtherStudents);
        return Ok(new
        {
            totalStudents = total,
            maleStudents = male,
            femaleStudents = female,
            otherStudents = other,
            totalSections = data.Count,
            details = data
        });
    }

    // 10. Pass Percentage Details
    [HttpGet("details/pass-percentage")]
    public async Task<IActionResult> PassPercentageDetails([FromQuery] ReportFilterDto filter, CancellationToken ct = default)
    {
        filter = PrepareFilter(filter);
        var data = await _reportService.PassPercentageAsync(filter, ct);
        var totalPassed = data.Sum(x => x.Passed);
        var totalFailed = data.Sum(x => x.Failed);
        var totalAppeared = totalPassed + totalFailed;
        var overallPct = totalAppeared > 0 ? Math.Round((double)totalPassed * 100 / totalAppeared, 2) : 0;
        return Ok(new
        {
            totalPassed,
            totalFailed,
            totalAppeared,
            overallPassPercentage = overallPct,
            details = data
        });
    }

    // 11. Toppers Leaderboard Details
    [HttpGet("details/toppers")]
    public async Task<IActionResult> TopperDetails([FromQuery] ReportFilterDto filter, CancellationToken ct = default)
    {
        filter = PrepareFilter(filter);
        var data = await _reportService.ToppersAsync(filter, ct);
        var highestMarks = data.Any() ? data.Max(x => x.TotalMarks) : 0;
        var avgMarks = data.Any() ? Math.Round(data.Average(x => (double)x.TotalMarks), 2) : 0;
        return Ok(new
        {
            totalToppers = data.Count,
            identified = data.Count,
            highestMarks,
            averageMarks = avgMarks,
            toppers = data,
            details = data
        });
    }

    // =========================================================================
    // 12. Student Performance Details
    [HttpGet("details/student-performance")]
    public async Task<IActionResult> StudentPerformanceDetails([FromQuery] ReportFilterDto filter, CancellationToken ct = default)
    {
        filter = PrepareFilter(filter);
        var data = await _reportService.StudentPerformanceAsync(filter, ct);
        var avgPct = data.Any() ? Math.Round(data.Average(x => (double)x.AveragePercentage), 2) : 0;
        var avgAtt = data.Any() ? Math.Round(data.Average(x => (double)x.AttendancePercentage), 2) : 0;
        return Ok(new
        {
            totalStudents = data.Count,
            averagePercentage = avgPct,
            averageAttendance = avgAtt,
            details = data
        });
    }

    // 13. Subject-Wise Analytics Details
    [HttpGet("details/subjects")]
    public async Task<IActionResult> SubjectsDetails([FromQuery] ReportFilterDto filter, CancellationToken ct = default)
    {
        filter = PrepareFilter(filter);
        var data = await _reportService.SubjectsAsync(filter, ct);
        return Ok(new
        {
            totalSubjects = data.Count,
            details = data
        });
    }

    // 14. Group-Wise Analytics Details
    [HttpGet("details/groups")]
    public async Task<IActionResult> GroupsDetails([FromQuery] ReportFilterDto filter, CancellationToken ct = default)
    {
        filter = PrepareFilter(filter);
        var data = await _reportService.GroupsAsync(filter, ct);
        return Ok(new
        {
            totalGroups = data.Count,
            details = data
        });
    }

    // 15. Section-Wise Analytics Details
    [HttpGet("details/sections")]
    public async Task<IActionResult> SectionsDetails([FromQuery] ReportFilterDto filter, CancellationToken ct = default)
    {
        filter = PrepareFilter(filter);
        var data = await _reportService.SectionsAsync(filter, ct);
        return Ok(new
        {
            totalSections = data.Count,
            details = data
        });
    }

    // 4. AUDIT LOGS
    // =========================================================================

    [HttpGet("details/audit-logs")]
    public async Task<IActionResult> AuditLogs([FromQuery] ReportFilterDto filter, CancellationToken ct = default)
    {
        filter = PrepareFilter(filter);
        var data = await _reportService.AuditLogsAsync(filter, ct);
        return Ok(new
        {
            total = data.Count,
            records = data,
            details = data
        });
    }

    // =========================================================================
    // 5. EXPORT (PDF & EXCEL)
    // =========================================================================

    [HttpGet("export")]
    public async Task<IActionResult> ExportUnified(
        [FromQuery] string reportType = "dashboard",
        [FromQuery] string format = "pdf",
        [FromQuery] ReportFilterDto? filter = null,
        CancellationToken ct = default)
    {
        filter = PrepareFilter(filter);
        bool isPdf = !string.Equals(format, "excel", StringComparison.OrdinalIgnoreCase) 
                  && !string.Equals(format, "xlsx", StringComparison.OrdinalIgnoreCase);
        var result = await _reportService.ExportAsync(reportType, filter, isPdf, ct);
        return File(result.Content, result.ContentType, result.FileName);
    }

    [HttpGet("export/pdf")]
    public async Task<IActionResult> ExportPdf(
        [FromQuery] string reportType = "dashboard",
        [FromQuery] ReportFilterDto? filter = null,
        CancellationToken ct = default)
    {
        filter = PrepareFilter(filter);
        var result = await _reportService.ExportAsync(reportType, filter, true, ct);
        return File(result.Content, result.ContentType, result.FileName);
    }

    [HttpGet("export/excel")]
    public async Task<IActionResult> ExportExcel(
        [FromQuery] string reportType = "dashboard",
        [FromQuery] ReportFilterDto? filter = null,
        CancellationToken ct = default)
    {
        filter = PrepareFilter(filter);
        var result = await _reportService.ExportAsync(reportType, filter, false, ct);
        return File(result.Content, result.ContentType, result.FileName);
    }
}

