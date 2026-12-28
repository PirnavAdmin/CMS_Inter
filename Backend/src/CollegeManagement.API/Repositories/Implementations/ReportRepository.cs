using System;
using System.Collections.Generic;
using System.Data;
using System.Threading;
using System.Threading.Tasks;
using CollegeManagement.API.Data;
using CollegeManagement.API.DTOs.Reports;
using CollegeManagement.API.Models.Reports;
using CollegeManagement.API.Repositories.Interfaces;
using Dapper;
using Microsoft.AspNetCore.Http;
using Microsoft.EntityFrameworkCore;

namespace CollegeManagement.API.Repositories.Implementations;

public class ReportRepository : IReportRepository
{
    private readonly AppDbContext _context;
    private readonly IHttpContextAccessor? _httpContextAccessor;

    public ReportRepository(AppDbContext context, IHttpContextAccessor? httpContextAccessor = null)
    {
        _context = context;
        _httpContextAccessor = httpContextAccessor;
    }

    private IDbConnection Connection => _context.Database.GetDbConnection();

    private int? ResolveCollegeId()
    {
        var claim = _httpContextAccessor?.HttpContext?.User?.FindFirst("CollegeId")?.Value
                 ?? _httpContextAccessor?.HttpContext?.User?.FindFirst("collegeId")?.Value;
        return int.TryParse(claim, out var cid) && cid > 0 ? cid : null;
    }

    private async Task<IDbConnection> EnsureOpenConnectionAsync(CancellationToken ct)
    {
        var conn = Connection;
        if (conn.State != ConnectionState.Open)
        {
            if (conn is System.Data.Common.DbConnection dbConn)
            {
                await dbConn.OpenAsync(ct);
            }
            else
            {
                conn.Open();
            }
        }
        return conn;
    }

    private static (DateTime? From, DateTime? To) NormalizeDateRange(DateTime? from, DateTime? to)
    {
        DateTime? nFrom = from.HasValue ? from.Value.Date : null;
        DateTime? nTo = to.HasValue ? to.Value.Date.AddDays(1).AddSeconds(-1) : null;
        return (nFrom, nTo);
    }

    private static DynamicParameters CreateReportParameters(ReportFilterModel f)
    {
        var (fromDate, toDate) = NormalizeDateRange(f.FromDate, f.ToDate);
        var p = new DynamicParameters();
        p.Add("p_CampusId", f.CampusId.HasValue && f.CampusId.Value > 0 ? f.CampusId.Value : null, DbType.Int32);
        p.Add("p_BoardId", f.BoardId.HasValue && f.BoardId.Value > 0 ? f.BoardId.Value : null, DbType.Int32);
        p.Add("p_AcademicYearId", f.AcademicYearId.HasValue && f.AcademicYearId.Value > 0 ? f.AcademicYearId.Value : null, DbType.Int32);
        p.Add("p_AcademicLevelId", f.AcademicLevelId.HasValue && f.AcademicLevelId.Value > 0 ? f.AcademicLevelId.Value : null, DbType.Int32);
        p.Add("p_GroupId", f.GroupId.HasValue && f.GroupId.Value > 0 ? f.GroupId.Value : null, DbType.Int32);
        p.Add("p_SectionId", f.SectionId.HasValue && f.SectionId.Value > 0 ? f.SectionId.Value : null, DbType.Int32);
        p.Add("p_FromDate", fromDate, DbType.DateTime);
        p.Add("p_ToDate", toDate, DbType.DateTime);
        return p;
    }

    private async Task<IReadOnlyList<T>> QuerySpAsync<T>(string procedure, DynamicParameters parameters, CancellationToken ct)
    {
        var conn = await EnsureOpenConnectionAsync(ct);

        var command = new CommandDefinition(
            procedure,
            parameters,
            commandType: CommandType.StoredProcedure,
            cancellationToken: ct);

        var rows = await conn.QueryAsync<T>(command);
        return rows.AsList() ?? (IReadOnlyList<T>)Array.Empty<T>();
    }

    // =========================================================================
    // 1. DASHBOARD OVERVIEW METRICS (100% Stored Procedure)
    // =========================================================================
    public async Task<DashboardReportDto> GetDashboardAsync(ReportFilterModel filter, CancellationToken ct = default)
    {
        var conn = await EnsureOpenConnectionAsync(ct);

        var parameters = CreateReportParameters(filter);
        var command = new CommandDefinition(
            "sp_Report_Dashboard",
            parameters,
            commandType: CommandType.StoredProcedure,
            cancellationToken: ct);

        var result = await conn.QueryFirstOrDefaultAsync<DashboardReportDto>(command);
        return result ?? new DashboardReportDto();
    }

    // =========================================================================
    // 2. DETAILED REPORT QUERIES (MySQL Stored Procedures & Tenant-Safe Queries)
    // =========================================================================
    public Task<IReadOnlyList<AdmissionReportDto>> GetAdmissionsAsync(ReportFilterModel filter, CancellationToken ct = default)
        => QuerySpAsync<AdmissionReportDto>("sp_Report_Admissions", CreateReportParameters(filter), ct);

    public Task<IReadOnlyList<StudentStrengthReportDto>> GetStudentStrengthAsync(ReportFilterModel filter, CancellationToken ct = default)
        => QuerySpAsync<StudentStrengthReportDto>("sp_Report_StudentStrength", CreateReportParameters(filter), ct);

    public Task<IReadOnlyList<AttendanceReportDto>> GetAttendanceAsync(ReportFilterModel filter, CancellationToken ct = default)
        => QuerySpAsync<AttendanceReportDto>("sp_Report_Attendance", CreateReportParameters(filter), ct);

    public Task<IReadOnlyList<FacultyAttendanceReportDto>> GetFacultyAttendanceAsync(ReportFilterModel filter, CancellationToken ct = default)
        => QuerySpAsync<FacultyAttendanceReportDto>("sp_Report_FacultyAttendance", CreateReportParameters(filter), ct);

    public Task<IReadOnlyList<FeeCollectionReportDto>> GetFeeCollectionAsync(ReportFilterModel filter, CancellationToken ct = default)
        => QuerySpAsync<FeeCollectionReportDto>("sp_Report_FeeCollection", CreateReportParameters(filter), ct);

    public Task<IReadOnlyList<OutstandingFeeReportDto>> GetOutstandingFeesAsync(ReportFilterModel filter, CancellationToken ct = default)
        => QuerySpAsync<OutstandingFeeReportDto>("sp_Report_DueFees", CreateReportParameters(filter), ct);

    public Task<IReadOnlyList<ExaminationReportDto>> GetExaminationsAsync(ReportFilterModel filter, CancellationToken ct = default)
        => QuerySpAsync<ExaminationReportDto>("sp_Report_Examinations", CreateReportParameters(filter), ct);

    public Task<IReadOnlyList<ResultAnalysisReportDto>> GetResultsAsync(ReportFilterModel filter, CancellationToken ct = default)
        => QuerySpAsync<ResultAnalysisReportDto>("sp_Report_Results", CreateReportParameters(filter), ct);

    public Task<IReadOnlyList<PassPercentageReportDto>> GetPassPercentageAsync(ReportFilterModel filter, CancellationToken ct = default)
        => QuerySpAsync<PassPercentageReportDto>("sp_Report_PassPercentage", CreateReportParameters(filter), ct);

    public Task<IReadOnlyList<TopperReportDto>> GetToppersAsync(ReportFilterModel filter, CancellationToken ct = default)
        => QuerySpAsync<TopperReportDto>("sp_Report_Toppers", CreateReportParameters(filter), ct);

    public Task<IReadOnlyList<FacultyWorkloadReportDto>> GetFacultyWorkloadAsync(ReportFilterModel filter, CancellationToken ct = default)
        => QuerySpAsync<FacultyWorkloadReportDto>("sp_Report_FacultyWorkload", CreateReportParameters(filter), ct);

    public Task<IReadOnlyList<StudentPerformanceReportDto>> GetStudentPerformanceAsync(ReportFilterModel filter, CancellationToken ct = default)
        => QuerySpAsync<StudentPerformanceReportDto>("sp_Report_StudentPerformance", CreateReportParameters(filter), ct);

    public Task<IReadOnlyList<SubjectWiseReportDto>> GetSubjectsAsync(ReportFilterModel filter, CancellationToken ct = default)
        => QuerySpAsync<SubjectWiseReportDto>("sp_Report_Subjects", CreateReportParameters(filter), ct);

    public async Task<IReadOnlyList<GroupWiseReportDto>> GetGroupsAsync(ReportFilterModel filter, CancellationToken ct = default)
    {
        var conn = await EnsureOpenConnectionAsync(ct);
        var (fromDate, toDate) = NormalizeDateRange(filter.FromDate, filter.ToDate);
        var collegeId = ResolveCollegeId();

        const string sql = @"
            SELECT
                g.`GroupId`,
                g.`GroupName`,
                COUNT(DISTINCT s.`StudentId`) AS `StudentCount`,
                ROUND(COALESCE(SUM(res.`TotalMarks`) * 100.0 / NULLIF(SUM(res.`MaxMarks`), 0), 0.0), 2) AS `AveragePercentage`,
                ROUND(COALESCE(SUM(CASE WHEN res.`FailedSubjects` = 0 THEN 1 ELSE 0 END) * 100.0 / NULLIF(COUNT(DISTINCT CASE WHEN res.`ExamId` IS NOT NULL THEN CONCAT(s.`StudentId`, '_', res.`ExamId`) END), 0), 0.0), 2) AS `PassPercentage`
            FROM `Groups` g
            LEFT JOIN `Students` s ON s.`GroupId` = g.`GroupId`
                AND s.`IsActive` = 1
                AND (@campusId IS NULL OR s.`CampusId` = @campusId)
                AND (@boardId IS NULL OR s.`BoardId` = @boardId)
                AND (@academicYearId IS NULL OR s.`AcademicYearId` = @academicYearId)
                AND (@academicLevelId IS NULL OR s.`AcademicLevelId` = @academicLevelId)
                AND (@sectionId IS NULL OR s.`SectionId` = @sectionId)
            LEFT JOIN (
                SELECT
                    r.`StudentId`,
                    r.`ExamId`,
                    SUM(r.`TotalMarks`) AS `TotalMarks`,
                    SUM(COALESCE(sc.`MaxMarks`, sub.`TotalMarks`, 100.0)) AS `MaxMarks`,
                    SUM(CASE WHEN UPPER(COALESCE(r.`ResultStatus`, '')) NOT IN ('PASS', 'PASSED', 'PROMOTED') THEN 1 ELSE 0 END) AS `FailedSubjects`
                FROM `Results` r
                LEFT JOIN `Subjects` sub ON sub.`SubjectId` = r.`SubjectId`
                LEFT JOIN (
                    SELECT `ExamId`, `SubjectId`, MAX(`MaxMarks`) AS `MaxMarks`
                    FROM `ExamSchedules`
                    WHERE `IsActive` = 1 AND `SubjectId` IS NOT NULL
                    GROUP BY `ExamId`, `SubjectId`
                ) sc ON sc.`ExamId` = r.`ExamId` AND sc.`SubjectId` = r.`SubjectId`
                WHERE r.`IsPublished` = 1
                  AND (@fromDate IS NULL OR r.`PublishedDate` >= @fromDate)
                  AND (@toDate IS NULL OR r.`PublishedDate` <= @toDate)
                GROUP BY r.`StudentId`, r.`ExamId`
            ) res ON res.`StudentId` = s.`StudentId`
            WHERE g.`IsActive` = 1
              AND (@collegeId IS NULL OR g.`CollegeId` = 0 OR g.`CollegeId` = @collegeId)
              AND (@boardId IS NULL OR g.`BoardId` = @boardId)
              AND (@academicLevelId IS NULL OR g.`AcademicLevelId` = @academicLevelId OR g.`AcademicLevelId` IS NULL)
              AND (@groupId IS NULL OR g.`GroupId` = @groupId)
            GROUP BY g.`GroupId`, g.`GroupName`, g.`AcademicYearId`
            HAVING `StudentCount` > 0 OR @academicYearId IS NULL OR g.`AcademicYearId` = @academicYearId
            ORDER BY g.`GroupName`;";

        var rows = await conn.QueryAsync<GroupWiseReportDto>(new CommandDefinition(sql, new
        {
            collegeId,
            campusId = filter.CampusId is > 0 ? filter.CampusId : null,
            boardId = filter.BoardId is > 0 ? filter.BoardId : null,
            academicYearId = filter.AcademicYearId is > 0 ? filter.AcademicYearId : null,
            academicLevelId = filter.AcademicLevelId is > 0 ? filter.AcademicLevelId : null,
            groupId = filter.GroupId is > 0 ? filter.GroupId : null,
            sectionId = filter.SectionId is > 0 ? filter.SectionId : null,
            fromDate,
            toDate
        }, cancellationToken: ct));

        return rows.AsList();
    }

    public Task<IReadOnlyList<SectionWiseReportDto>> GetSectionsAsync(ReportFilterModel filter, CancellationToken ct = default)
        => QuerySpAsync<SectionWiseReportDto>("sp_Report_Sections", CreateReportParameters(filter), ct);

    public async Task<IReadOnlyList<AuditLogDto>> GetAuditLogsAsync(ReportFilterModel filter, int? collegeId = null, CancellationToken ct = default)
    {
        var conn = await EnsureOpenConnectionAsync(ct);
        var resolvedCollegeId = collegeId.HasValue && collegeId.Value > 0 ? collegeId : ResolveCollegeId();
        var campusId = filter.CampusId is > 0 ? filter.CampusId : null;
        var (fromDate, toDate) = NormalizeDateRange(filter.FromDate, filter.ToDate);

        const string sql = @"
            SELECT
                al.`AuditLogId`,
                al.`EventId`,
                al.`CorrelationId`,
                al.`RequestId`,
                al.`UserName` AS `Actor`,
                al.`ActorRole` AS `Role`,
                COALESCE(al.`ActorType`, 'User') AS `ActorType`,
                al.`UserId`,
                al.`StaffId`,
                al.`Action`,
                al.`Module`,
                al.`EntityName` AS `Target`,
                COALESCE(al.`Severity`, 'Info') AS `Severity`,
                COALESCE(al.`Status`, 'Success') AS `Status`,
                al.`IpAddress` AS `Ip`,
                al.`RemoteIpAddress`,
                al.`ForwardedClientIp`,
                COALESCE(al.`IpSource`, 'Unknown') AS `IpSource`,
                COALESCE(al.`IpConfidence`, 'Unknown') AS `IpConfidence`,
                al.`UserAgent` AS `Device`,
                al.`DeviceId`,
                al.`SessionId`,
                al.`RequestMethod`,
                al.`RouteTemplate`,
                al.`HttpStatusCode`,
                al.`DurationMs`,
                al.`Description` AS `Details`,
                al.`CreatedAt`
            FROM `AuditLogs` al
            WHERE (@fromDate IS NULL OR al.`CreatedAt` >= @fromDate)
              AND (@toDate IS NULL OR al.`CreatedAt` <= @toDate)
              AND (
                  @collegeId IS NULL
                  OR al.`CollegeId` = @collegeId
                  OR (al.`CollegeId` IS NULL AND al.`UserId` IS NOT NULL AND EXISTS (
                      SELECT 1 FROM `Users` u WHERE u.`UserId` = al.`UserId` AND u.`CollegeId` = @collegeId
                  ))
                  OR (al.`CollegeId` IS NULL AND al.`StaffId` IS NOT NULL AND EXISTS (
                      SELECT 1 FROM `Staff` st
                      INNER JOIN `Campuses` c ON c.`CampusId` = st.`CampusId`
                      WHERE st.`Id` = al.`StaffId` AND c.`CollegeId` = @collegeId
                  ))
              )
              AND (
                  @campusId IS NULL
                  OR (al.`StaffId` IS NOT NULL AND EXISTS (
                      SELECT 1 FROM `Staff` st WHERE st.`Id` = al.`StaffId` AND st.`CampusId` = @campusId
                  ))
                  OR (al.`UserId` IS NOT NULL AND EXISTS (
                      SELECT 1 FROM `Users` u
                      INNER JOIN `Staff` st ON st.`Id` = u.`StaffId`
                      WHERE u.`UserId` = al.`UserId` AND st.`CampusId` = @campusId
                  ))
                  OR (al.`UserId` IS NOT NULL AND EXISTS (
                      SELECT 1 FROM `Users` u
                      INNER JOIN `Students` stu ON stu.`StudentId` = u.`StudentId`
                      WHERE u.`UserId` = al.`UserId` AND stu.`CampusId` = @campusId
                  ))
                  OR (
                      al.`StaffId` IS NULL
                      AND (@collegeId IS NULL OR al.`CollegeId` = @collegeId)
                      AND (al.`UserId` IS NULL OR NOT EXISTS (
                          SELECT 1 FROM `Users` u WHERE u.`UserId` = al.`UserId` AND (u.`StaffId` IS NOT NULL OR u.`StudentId` IS NOT NULL)
                      ))
                  )
              )
            ORDER BY al.`CreatedAt` DESC
            LIMIT 500;";

        var rows = await conn.QueryAsync<AuditLogDto>(new CommandDefinition(sql, new
        {
            collegeId = resolvedCollegeId,
            campusId,
            fromDate,
            toDate
        }, cancellationToken: ct));

        return rows.AsList();
    }

    // =========================================================================
    // 3. CASCADING FILTER DROPDOWNS
    // =========================================================================
    public async Task<IReadOnlyList<ReportFilterBoardDto>> GetFilterBoardsAsync(int? campusId, int? collegeId = null, CancellationToken ct = default)
    {
        var conn = await EnsureOpenConnectionAsync(ct);
        var resolvedCollegeId = collegeId.HasValue && collegeId.Value > 0 ? collegeId : ResolveCollegeId();

        const string sql = @"
            SELECT DISTINCT
                b.`BoardId` AS `Id`,
                b.`BoardId`,
                b.`BoardName` AS `Name`,
                b.`BoardName`,
                b.`BoardCode` AS `Code`
            FROM `Boards` b
            WHERE b.`IsActive` = 1
              AND (
                  @collegeId IS NULL
                  OR b.`CollegeId` = @collegeId
                  OR EXISTS (
                      SELECT 1 FROM `CampusBoards` cb
                      INNER JOIN `Campuses` c ON c.`CampusId` = cb.`CampusId`
                      WHERE cb.`BoardId` = b.`BoardId` AND c.`CollegeId` = @collegeId
                  )
                  OR EXISTS (
                      SELECT 1 FROM `Students` st
                      INNER JOIN `Campuses` c ON c.`CampusId` = st.`CampusId`
                      WHERE st.`BoardId` = b.`BoardId` AND c.`CollegeId` = @collegeId AND st.`IsActive` = 1
                  )
                  OR EXISTS (
                      SELECT 1 FROM `Sections` sec
                      INNER JOIN `Campuses` c ON c.`CampusId` = sec.`CampusId`
                      WHERE sec.`BoardId` = b.`BoardId` AND c.`CollegeId` = @collegeId AND sec.`IsActive` = 1
                  )
              )
              AND (
                  @campusId IS NULL
                  OR EXISTS (SELECT 1 FROM `CampusBoards` cb WHERE cb.`BoardId` = b.`BoardId` AND cb.`CampusId` = @campusId)
                  OR EXISTS (SELECT 1 FROM `Students` st WHERE st.`BoardId` = b.`BoardId` AND st.`CampusId` = @campusId AND st.`IsActive` = 1)
                  OR EXISTS (SELECT 1 FROM `Sections` sec WHERE sec.`BoardId` = b.`BoardId` AND sec.`CampusId` = @campusId AND sec.`IsActive` = 1)
              )
            ORDER BY b.`BoardName`;";

        var rows = await conn.QueryAsync<ReportFilterBoardDto>(new CommandDefinition(sql, new
        {
            campusId = campusId is > 0 ? campusId : null,
            collegeId = resolvedCollegeId
        }, cancellationToken: ct));

        return rows.AsList();
    }

    public async Task<IReadOnlyList<ReportFilterAcademicYearDto>> GetFilterAcademicYearsAsync(int? boardId, int? campusId = null, int? collegeId = null, CancellationToken ct = default)
    {
        var conn = await EnsureOpenConnectionAsync(ct);
        var resolvedCollegeId = collegeId.HasValue && collegeId.Value > 0 ? collegeId : ResolveCollegeId();

        const string sql = @"
            SELECT
                ay.`AcademicYearId` AS `Id`,
                ay.`AcademicYearId`,
                ay.`AcademicYearName` AS `Name`,
                ay.`AcademicYearName`,
                COALESCE(ay.`BoardId`, 0) AS `BoardId`,
                CAST(ay.`StartDate` AS DATETIME) AS `StartDate`,
                CAST(ay.`EndDate` AS DATETIME) AS `EndDate`
            FROM `AcademicYears` ay
            WHERE ay.`IsActive` = 1
              AND (@boardId IS NULL OR ay.`BoardId` = @boardId OR ay.`BoardId` IS NULL)
              AND (@campusId IS NULL OR ay.`CampusId` = @campusId OR ay.`CampusId` IS NULL)
              AND (@collegeId IS NULL OR ay.`CollegeId` = @collegeId OR ay.`CollegeId` IS NULL OR EXISTS (
                  SELECT 1 FROM `Campuses` c WHERE c.`CampusId` = ay.`CampusId` AND c.`CollegeId` = @collegeId
              ))
            ORDER BY (CASE WHEN @campusId IS NOT NULL AND ay.`CampusId` = @campusId THEN 0 ELSE 1 END), ay.`StartDate` DESC;";

        var rows = await conn.QueryAsync<ReportFilterAcademicYearDto>(new CommandDefinition(sql, new
        {
            boardId = boardId is > 0 ? boardId : null,
            campusId = campusId is > 0 ? campusId : null,
            collegeId = resolvedCollegeId
        }, cancellationToken: ct));

        return rows.AsList();
    }

    public Task<IReadOnlyList<ReportFilterAcademicLevelDto>> GetFilterAcademicLevelsAsync(int? boardId, CancellationToken ct = default)
    {
        var p = new DynamicParameters();
        p.Add("p_BoardId", boardId.HasValue && boardId.Value > 0 ? boardId.Value : null, DbType.Int32);
        return QuerySpAsync<ReportFilterAcademicLevelDto>("sp_Report_Filter_AcademicLevels", p, ct);
    }

    public async Task<IReadOnlyList<ReportFilterGroupDto>> GetFilterGroupsAsync(int? boardId, int? academicYearId, int? academicLevelId, CancellationToken ct = default)
    {
        var conn = await EnsureOpenConnectionAsync(ct);
        var collegeId = ResolveCollegeId();

        const string sql = @"
            SELECT
                g.`GroupId` AS `Id`,
                g.`GroupId`,
                g.`GroupName` AS `Name`,
                g.`GroupName`,
                g.`GroupCode` AS `Code`,
                g.`GroupCode`,
                g.`AcademicYearId`,
                g.`AcademicLevelId`,
                g.`BoardId`,
                COALESCE(al.`LevelName`, '') AS `AcademicLevel`,
                COALESCE(b.`BoardName`, '') AS `Board`
            FROM `Groups` g
            LEFT JOIN `AcademicLevels` al ON al.`AcademicLevelId` = g.`AcademicLevelId`
            LEFT JOIN `Boards` b ON b.`BoardId` = g.`BoardId`
            WHERE g.`IsActive` = 1
              AND (@collegeId IS NULL OR g.`CollegeId` = 0 OR g.`CollegeId` = @collegeId)
              AND (@boardId IS NULL OR g.`BoardId` = @boardId)
              AND (@academicLevelId IS NULL OR g.`AcademicLevelId` = @academicLevelId OR g.`AcademicLevelId` IS NULL)
              AND (
                  @academicYearId IS NULL
                  OR g.`AcademicYearId` = @academicYearId
                  OR g.`AcademicYearId` IS NULL
                  OR EXISTS (
                      SELECT 1 FROM `Sections` sec
                      WHERE sec.`GroupId` = g.`GroupId` AND sec.`IsActive` = 1
                        AND (@boardId IS NULL OR sec.`BoardId` = @boardId)
                        AND sec.`AcademicYearId` = @academicYearId
                  )
                  OR EXISTS (
                      SELECT 1 FROM `Students` st
                      WHERE st.`GroupId` = g.`GroupId` AND st.`IsActive` = 1
                        AND (@boardId IS NULL OR st.`BoardId` = @boardId)
                        AND st.`AcademicYearId` = @academicYearId
                  )
              )
            ORDER BY g.`GroupName`;";

        var rows = await conn.QueryAsync<ReportFilterGroupDto>(new CommandDefinition(sql, new
        {
            collegeId,
            boardId = boardId is > 0 ? boardId : null,
            academicYearId = academicYearId is > 0 ? academicYearId : null,
            academicLevelId = academicLevelId is > 0 ? academicLevelId : null
        }, cancellationToken: ct));

        return rows.AsList();
    }

    public async Task<IReadOnlyList<ReportFilterSectionDto>> GetFilterSectionsAsync(int? campusId, int? groupId, int? boardId, int? academicYearId, int? academicLevelId, int? collegeId = null, CancellationToken ct = default)
    {
        var conn = await EnsureOpenConnectionAsync(ct);
        var resolvedCollegeId = collegeId.HasValue && collegeId.Value > 0 ? collegeId : ResolveCollegeId();

        const string sql = @"
            SELECT
                sec.`SectionId` AS `Id`,
                sec.`SectionId`,
                sec.`SectionName` AS `Name`,
                sec.`SectionName`,
                sec.`GroupId`,
                COALESCE(g.`GroupName`, '') AS `GroupName`,
                COALESCE(sec.`BoardId`, 0) AS `BoardId`,
                COALESCE(b.`BoardName`, '') AS `Board`,
                sec.`AcademicYearId`,
                sec.`AcademicLevelId`,
                COALESCE(al.`LevelName`, '') AS `AcademicLevel`,
                sec.`MaximumStrength`
            FROM `Sections` sec
            INNER JOIN `Campuses` c ON c.`CampusId` = sec.`CampusId`
            LEFT JOIN `Groups` g ON g.`GroupId` = sec.`GroupId`
            LEFT JOIN `Boards` b ON b.`BoardId` = sec.`BoardId`
            LEFT JOIN `AcademicLevels` al ON al.`AcademicLevelId` = sec.`AcademicLevelId`
            WHERE sec.`IsActive` = 1
              AND (@collegeId IS NULL OR c.`CollegeId` = @collegeId)
              AND (@campusId IS NULL OR sec.`CampusId` = @campusId)
              AND (@groupId IS NULL OR sec.`GroupId` = @groupId)
              AND (@boardId IS NULL OR sec.`BoardId` = @boardId)
              AND (@academicYearId IS NULL OR sec.`AcademicYearId` = @academicYearId)
              AND (@academicLevelId IS NULL OR sec.`AcademicLevelId` = @academicLevelId)
            ORDER BY sec.`SectionName`;";

        var rows = await conn.QueryAsync<ReportFilterSectionDto>(new CommandDefinition(sql, new
        {
            collegeId = resolvedCollegeId,
            campusId = campusId is > 0 ? campusId : null,
            groupId = groupId is > 0 ? groupId : null,
            boardId = boardId is > 0 ? boardId : null,
            academicYearId = academicYearId is > 0 ? academicYearId : null,
            academicLevelId = academicLevelId is > 0 ? academicLevelId : null
        }, cancellationToken: ct));

        return rows.AsList();
    }
}
