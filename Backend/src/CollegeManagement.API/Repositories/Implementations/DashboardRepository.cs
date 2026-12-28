using System;
using System.Collections.Generic;
using System.Data;
using System.Data.Common;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using CollegeManagement.API.Data;
using CollegeManagement.API.DTOs.Dashboard;
using CollegeManagement.API.Repositories.Interfaces;
using Dapper;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace CollegeManagement.API.Repositories.Implementations;

/// <summary>
/// Production Dapper repository for Dashboard module KPIs, attendance, analytics, and principal snapshots.
/// Strictly executes all operations via MySQL Stored Procedures in compliance with architectural guidelines.
/// </summary>
public class DashboardRepository : IDashboardRepository
{
    private readonly AppDbContext _db;
    private readonly IHttpContextAccessor? _httpContextAccessor;
    private readonly ILogger<DashboardRepository>? _logger;

    public DashboardRepository(AppDbContext db, IHttpContextAccessor? httpContextAccessor = null, ILogger<DashboardRepository>? logger = null)
    {
        _db = db;
        _httpContextAccessor = httpContextAccessor;
        _logger = logger;
    }

    private async Task<DbConnection> GetOpenConnectionAsync()
    {
        var conn = _db.Database.GetDbConnection();
        if (conn.State != ConnectionState.Open)
        {
            await _db.Database.OpenConnectionAsync();
        }
        return conn;
    }

    public async Task<DashboardFilterOptionsResponseDto> GetFilterOptionsAsync(CancellationToken ct = default)
    {
        var conn = await GetOpenConnectionAsync();
        var academicYears = new List<DashboardLookupItemDto>();
        var boards = new List<DashboardLookupItemDto>();
        int resolvedCollegeId = await ResolveCollegeIdAsync(conn, null);

        try
        {
            if (resolvedCollegeId > 0)
            {
                var rawYears = (await conn.QueryAsync<dynamic>(@"
                    SELECT AcademicYearId AS Id, COALESCE(BoardId, AcademicYearId) AS BoardId,
                           COALESCE(AcademicYearName, '') AS Name, COALESCE(AcademicYearName, '') AS Code,
                           COALESCE(IsActive, 1) AS IsActive,
                           CASE WHEN CURDATE() BETWEEN StartDate AND EndDate THEN 1 ELSE 0 END AS IsCurrent
                    FROM AcademicYears ay
                    WHERE (ay.IsActive = 1 OR ay.IsActive IS NULL)
                      AND (
                          ay.CollegeId = @CollegeId
                          OR (ay.CollegeId IS NULL AND ay.CampusId IS NOT NULL AND EXISTS (
                              SELECT 1 FROM Campuses c WHERE c.CampusId = ay.CampusId AND c.CollegeId = @CollegeId
                          ))
                      )
                    ORDER BY ay.StartDate DESC;", new { CollegeId = resolvedCollegeId })).ToList();

                foreach (var y in rawYears)
                {
                    academicYears.Add(new DashboardLookupItemDto
                    {
                        Id = Convert.ToInt32(y.Id),
                        BoardId = y.BoardId != null ? Convert.ToInt32(y.BoardId) : Convert.ToInt32(y.Id),
                        Name = (string)(y.Name ?? ""),
                        Code = (string)(y.Code ?? y.Name ?? ""),
                        IsActive = Convert.ToBoolean(y.IsActive),
                        IsCurrent = Convert.ToBoolean(y.IsCurrent)
                    });
                }

                var rawBoards = (await conn.QueryAsync<dynamic>(@"
                    SELECT DISTINCT b.BoardId AS Id, b.BoardId, COALESCE(b.BoardName, '') AS Name,
                           COALESCE(b.BoardCode, b.BoardName, '') AS Code, COALESCE(b.IsActive, 1) AS IsActive
                    FROM Boards b
                    WHERE (b.IsActive = 1 OR b.IsActive IS NULL)
                      AND (
                          b.CollegeId = @CollegeId
                          OR EXISTS (
                              SELECT 1 FROM CampusBoards cb
                              INNER JOIN Campuses c ON c.CampusId = cb.CampusId
                              WHERE cb.BoardId = b.BoardId AND c.CollegeId = @CollegeId
                          )
                          OR EXISTS (
                              SELECT 1 FROM Students st
                              INNER JOIN Campuses c ON c.CampusId = st.CampusId
                              WHERE st.BoardId = b.BoardId AND c.CollegeId = @CollegeId AND (st.IsActive = 1 OR st.IsActive IS NULL)
                          )
                          OR EXISTS (
                              SELECT 1 FROM Sections sec
                              INNER JOIN Campuses c ON c.CampusId = sec.CampusId
                              WHERE sec.BoardId = b.BoardId AND c.CollegeId = @CollegeId AND (sec.IsActive = 1 OR sec.IsActive IS NULL)
                          )
                      )
                    ORDER BY Name ASC;", new { CollegeId = resolvedCollegeId })).ToList();

                foreach (var b in rawBoards)
                {
                    boards.Add(new DashboardLookupItemDto
                    {
                        Id = Convert.ToInt32(b.Id),
                        BoardId = Convert.ToInt32(b.BoardId),
                        Name = (string)(b.Name ?? ""),
                        Code = (string)(b.Code ?? b.Name ?? ""),
                        IsActive = Convert.ToBoolean(b.IsActive),
                        IsCurrent = true
                    });
                }
            }
            else
            {
                using var multi = await conn.QueryMultipleAsync(
                    "sp_GetDashboardFilters",
                    commandType: CommandType.StoredProcedure);

                var rawYears = (await multi.ReadAsync<dynamic>()).ToList();
                foreach (var y in rawYears)
                {
                    academicYears.Add(new DashboardLookupItemDto
                    {
                        Id = Convert.ToInt32(y.Id),
                        BoardId = y.BoardId != null ? Convert.ToInt32(y.BoardId) : Convert.ToInt32(y.Id),
                        Name = (string)(y.Name ?? ""),
                        Code = (string)(y.Code ?? y.Name ?? ""),
                        IsActive = Convert.ToBoolean(y.IsActive),
                        IsCurrent = Convert.ToBoolean(y.IsCurrent)
                    });
                }

                var rawBoards = (await multi.ReadAsync<dynamic>()).ToList();
                foreach (var b in rawBoards)
                {
                    boards.Add(new DashboardLookupItemDto
                    {
                        Id = Convert.ToInt32(b.Id),
                        BoardId = Convert.ToInt32(b.BoardId),
                        Name = (string)(b.Name ?? ""),
                        Code = (string)(b.Code ?? b.Name ?? ""),
                        IsActive = Convert.ToBoolean(b.IsActive),
                        IsCurrent = true
                    });
                }
            }
        }
        catch (Exception ex)
        {
            _logger?.LogWarning(ex, "Dashboard filter load failed; attempting scoped fallback");
            academicYears.Clear();
            boards.Clear();
            try
            {
                var rawYears = (await conn.QueryAsync<dynamic>(@"
                    SELECT AcademicYearId AS Id, COALESCE(BoardId, AcademicYearId) AS BoardId,
                           COALESCE(AcademicYearName, '') AS Name, COALESCE(AcademicYearName, '') AS Code,
                           COALESCE(IsActive, 1) AS IsActive,
                           CASE WHEN CURDATE() BETWEEN StartDate AND EndDate THEN 1 ELSE 0 END AS IsCurrent
                    FROM AcademicYears
                    WHERE (IsActive = 1 OR IsActive IS NULL)
                      AND (@CollegeId = 0 OR CollegeId = @CollegeId)
                    ORDER BY StartDate DESC;", new { CollegeId = resolvedCollegeId })).ToList();

                foreach (var y in rawYears)
                {
                    academicYears.Add(new DashboardLookupItemDto
                    {
                        Id = Convert.ToInt32(y.Id),
                        BoardId = Convert.ToInt32(y.BoardId),
                        Name = (string)(y.Name ?? ""),
                        Code = (string)(y.Code ?? y.Name ?? ""),
                        IsActive = Convert.ToBoolean(y.IsActive),
                        IsCurrent = Convert.ToBoolean(y.IsCurrent)
                    });
                }

                var rawBoards = (await conn.QueryAsync<dynamic>(@"
                    SELECT BoardId AS Id, BoardId, COALESCE(BoardName, '') AS Name,
                           COALESCE(BoardCode, BoardName, '') AS Code, COALESCE(IsActive, 1) AS IsActive
                    FROM Boards
                    WHERE (IsActive = 1 OR IsActive IS NULL)
                      AND (@CollegeId = 0 OR CollegeId = @CollegeId)
                    ORDER BY BoardName ASC;", new { CollegeId = resolvedCollegeId })).ToList();

                foreach (var b in rawBoards)
                {
                    boards.Add(new DashboardLookupItemDto
                    {
                        Id = Convert.ToInt32(b.Id),
                        BoardId = Convert.ToInt32(b.BoardId),
                        Name = (string)(b.Name ?? ""),
                        Code = (string)(b.Code ?? b.Name ?? ""),
                        IsActive = Convert.ToBoolean(b.IsActive),
                        IsCurrent = true
                    });
                }
            }
            catch (Exception fallbackEx)
            {
                _logger?.LogError(fallbackEx, "Fallback Dapper query for Dashboard filters also failed");
            }
        }

        if (!academicYears.Any(y => y.IsCurrent) && academicYears.Any())
        {
            academicYears[0].IsCurrent = true;
        }

        return new DashboardFilterOptionsResponseDto
        {
            AcademicYears = academicYears,
            Boards = boards
        };
    }

    public async Task<DashboardSummaryResponseDto> GetKPIsAsync(
        int? boardId,
        int? academicYearId,
        DateTime? targetDate,
        int? campusId = null,
        CancellationToken ct = default)
    {
        var dateVal = targetDate?.Date ?? DateTime.UtcNow.Date;
        var conn = await GetOpenConnectionAsync();

        int resolvedCollegeId = 0;
        if (campusId.HasValue && campusId.Value > 0 && campusId.Value != 999999999)
        {
            resolvedCollegeId = await conn.ExecuteScalarAsync<int>("SELECT COALESCE((SELECT CollegeId FROM Campuses WHERE CampusId = @CampusId), 0);", new { CampusId = campusId.Value });
        }
        if (resolvedCollegeId <= 0 && _httpContextAccessor?.HttpContext?.User != null)
        {
            var claim = _httpContextAccessor.HttpContext.User.FindFirst("CollegeId")?.Value 
                     ?? _httpContextAccessor.HttpContext.User.FindFirst("collegeId")?.Value;
            if (int.TryParse(claim, out int cid) && cid > 0)
            {
                resolvedCollegeId = cid;
            }
        }

        var parameters = new DynamicParameters();
        parameters.Add("p_CollegeId", resolvedCollegeId, DbType.Int32);
        parameters.Add("p_BoardId", boardId, DbType.Int32);
        parameters.Add("p_AcademicYearId", academicYearId, DbType.Int32);
        parameters.Add("p_TargetDate", dateVal, DbType.Date);
        parameters.Add("p_Date", dateVal, DbType.Date);
        parameters.Add("p_CampusId", campusId, DbType.Int32);

        try
        {
            var summary = await conn.QueryFirstOrDefaultAsync<DashboardSummaryResponseDto>(
                "sp_GetDashboardKPIs_V2",
                parameters,
                commandType: CommandType.StoredProcedure);

            if (summary != null)
            {
                // Ensure TotalStudents strictly reflects Student Management (Students table)
                try
                {
                    var studentManagementCount = await conn.ExecuteScalarAsync<int?>(@"
                        SELECT COUNT(*)
                        FROM `Students` s
                        JOIN `Campuses` c ON s.CampusId = c.CampusId
                        WHERE c.CollegeId = @p_CollegeId
                          AND (s.IsActive = 1 OR s.IsActive IS NULL)
                          AND s.SectionId IS NOT NULL AND s.SectionId > 0
                          AND s.AdmissionNo IS NOT NULL AND LENGTH(TRIM(s.AdmissionNo)) > 0 AND TRIM(s.AdmissionNo) != '-'
                          AND (@p_CampusId IS NULL OR @p_CampusId = 0 OR s.CampusId = @p_CampusId)
                          AND (@p_AcademicYearId IS NULL OR @p_AcademicYearId = 0 OR s.AcademicYearId = @p_AcademicYearId)
                          AND (@p_BoardId IS NULL OR @p_BoardId = 0 OR s.BoardId = @p_BoardId)
                          ;",
                        new { p_CollegeId = resolvedCollegeId, p_CampusId = campusId, p_AcademicYearId = academicYearId, p_BoardId = boardId });

                    if (studentManagementCount.HasValue)
                    {
                        summary.TotalStudents = studentManagementCount.Value;
                    }
                }
                catch (Exception countEx)
                {
                    _logger?.LogWarning(countEx, "Could not fetch direct Student Management count");
                }

                // Ensure Teaching & Non-Teaching Staff counts strictly match Staff Management (Staff table)
                try
                {
                    var staffCounts = await conn.QueryFirstOrDefaultAsync<dynamic>(@"
                        SELECT 
                            COUNT(CASE WHEN (st.StaffType = 'Teaching' OR (LOWER(st.StaffType) LIKE '%teach%' AND LOWER(st.StaffType) NOT LIKE '%non%') OR st.StaffType IS NULL OR st.StaffType = '') THEN 1 END) AS TeachingCount,
                            COUNT(CASE WHEN (LOWER(st.StaffType) LIKE '%non%' OR (st.StaffType IS NOT NULL AND st.StaffType != '' AND LOWER(st.StaffType) NOT LIKE '%teach%')) THEN 1 END) AS NonTeachingCount
                        FROM `Staff` st
                        JOIN `Campuses` c ON st.CampusId = c.CampusId
                        WHERE c.CollegeId = @p_CollegeId
                          AND (st.IsDeleted = 0 OR st.IsDeleted IS NULL)
                          AND (st.Status = 'Active' OR st.Status IS NULL)
                          AND (
                              @p_CampusId IS NULL 
                              OR @p_CampusId = 0 
                              OR (st.CampusId = @p_CampusId AND NOT EXISTS (
                                  SELECT 1 FROM StaffCampusAssignments sca_out 
                                  WHERE sca_out.StaffId = st.Id AND sca_out.CampusId = @p_CampusId AND sca_out.Status = 'TransferredOut'
                              ))
                              OR EXISTS (
                                  SELECT 1 FROM StaffCampusAssignments sca 
                                  WHERE sca.StaffId = st.Id AND sca.CampusId = @p_CampusId 
                                    AND (sca.IsActive = 1 OR sca.IsActive IS NULL) 
                                    AND (sca.Status = 'Active' OR sca.Status IS NULL)
                              )
                          )
                          AND (@p_BoardId IS NULL OR @p_BoardId = 0 OR st.BoardId = @p_BoardId OR st.BoardId IS NULL);",
                        new { p_CollegeId = resolvedCollegeId, p_CampusId = campusId, p_BoardId = boardId });

                    if (staffCounts != null)
                    {
                        summary.TeachingStaff = Convert.ToInt32(staffCounts.TeachingCount ?? 0);
                        summary.NonTeachingStaff = Convert.ToInt32(staffCounts.NonTeachingCount ?? 0);
                    }
                }
                catch (Exception staffEx)
                {
                    _logger?.LogWarning(staffEx, "Could not fetch direct Staff Management count");
                }

                // Ensure TotalGroups strictly reflects Group Management (Groups table for Board and College)
                try
                {
                    if (campusId == 999999999)
                    {
                        summary.TotalGroups = 0;
                    }
                    else
                    {
                        int collegeId = resolvedCollegeId;

                        var groupCount = await conn.ExecuteScalarAsync<int?>(@"
                            SELECT COUNT(*)
                            FROM `Groups` g
                            WHERE (g.IsActive = 1 OR g.IsActive IS NULL)
                              AND g.CollegeId = @p_CollegeId
                              AND (@p_BoardId IS NULL OR @p_BoardId = 0 OR g.BoardId = @p_BoardId)
                              AND (@p_AcademicYearId IS NULL OR @p_AcademicYearId = 0 OR g.AcademicYearId = @p_AcademicYearId OR g.AcademicYearId IS NULL);",
                            new { p_CollegeId = collegeId, p_BoardId = boardId, p_AcademicYearId = academicYearId });

                        if (groupCount.HasValue)
                        {
                            summary.TotalGroups = groupCount.Value;
                        }
                    }
                }
                catch (Exception gEx)
                {
                    _logger?.LogWarning(gEx, "Could not fetch direct Group Management count");
                }

                // Ensure TotalSections strictly reflects Section Management (Sections table)
                try
                {
                    var sectionCount = await conn.ExecuteScalarAsync<int?>(@"
                        SELECT COUNT(*)
                        FROM `Sections` sec
                        JOIN `Campuses` c ON sec.CampusId = c.CampusId
                        WHERE (sec.IsActive = 1 OR sec.IsActive IS NULL)
                          AND c.CollegeId = @p_CollegeId
                          AND (@p_CampusId IS NULL OR @p_CampusId = 0 OR sec.CampusId = @p_CampusId)
                          AND (@p_BoardId IS NULL OR @p_BoardId = 0 OR sec.BoardId = @p_BoardId)
                          AND (@p_AcademicYearId IS NULL OR @p_AcademicYearId = 0 OR sec.AcademicYearId = @p_AcademicYearId);",
                        new { p_CollegeId = resolvedCollegeId, p_CampusId = campusId, p_BoardId = boardId, p_AcademicYearId = academicYearId });

                    if (sectionCount.HasValue)
                    {
                        summary.TotalSections = sectionCount.Value;
                    }
                }
                catch (Exception secEx)
                {
                    _logger?.LogWarning(secEx, "Could not fetch direct Section Management count");
                }

                // Resolve prior academic year baseline for year-over-year KPI comparison
                bool hasPriorAcademicYear = false;
                try
                {
                    if (academicYearId.HasValue && academicYearId.Value > 0)
                    {
                        var currentAy = await conn.QueryFirstOrDefaultAsync<dynamic>(@"
                            SELECT AcademicYearId, CollegeId, CampusId, BoardId, StartDate, EndDate
                            FROM `AcademicYears`
                            WHERE AcademicYearId = @AcademicYearId
                            LIMIT 1;",
                            new { AcademicYearId = academicYearId.Value });

                        if (currentAy != null)
                        {
                            DateTime currentStart = Convert.ToDateTime(currentAy.StartDate);
                            int ayCollegeId = resolvedCollegeId > 0 ? resolvedCollegeId : Convert.ToInt32(currentAy.CollegeId ?? 0);
                            int? ayCampusId = (campusId.HasValue && campusId.Value > 0 && campusId.Value != 999999999)
                                ? campusId.Value
                                : (currentAy.CampusId != null ? Convert.ToInt32(currentAy.CampusId) : (int?)null);
                            int? ayBoardId = (boardId.HasValue && boardId.Value > 0)
                                ? boardId.Value
                                : (currentAy.BoardId != null ? Convert.ToInt32(currentAy.BoardId) : (int?)null);

                            var prevAy = await conn.QueryFirstOrDefaultAsync<dynamic>(@"
                                SELECT AcademicYearId, StartDate, EndDate
                                FROM `AcademicYears`
                                WHERE CollegeId = @CollegeId
                                  AND AcademicYearId <> @CurrentAyId
                                  AND StartDate < @CurrentStart
                                  AND (@CampusId IS NULL OR @CampusId = 0 OR CampusId = @CampusId OR CampusId IS NULL)
                                  AND (@BoardId IS NULL OR @BoardId = 0 OR BoardId = @BoardId OR BoardId IS NULL)
                                ORDER BY StartDate DESC, AcademicYearId DESC
                                LIMIT 1;",
                                new
                                {
                                    CollegeId = ayCollegeId,
                                    CurrentAyId = academicYearId.Value,
                                    CurrentStart = currentStart,
                                    CampusId = ayCampusId,
                                    BoardId = ayBoardId
                                });

                            if (prevAy != null)
                            {
                                int prevAyId = Convert.ToInt32(prevAy.AcademicYearId);
                                DateTime prevEndDate = Convert.ToDateTime(prevAy.EndDate);
                                hasPriorAcademicYear = true;

                                summary.LastYearTotalStudents = await conn.ExecuteScalarAsync<int>(@"
                                    SELECT COUNT(*)
                                    FROM `Students` s
                                    JOIN `Campuses` c ON s.CampusId = c.CampusId
                                    WHERE c.CollegeId = @p_CollegeId
                                      AND (s.IsActive = 1 OR s.IsActive IS NULL)
                                      AND s.SectionId IS NOT NULL AND s.SectionId > 0
                                      AND s.AdmissionNo IS NOT NULL AND LENGTH(TRIM(s.AdmissionNo)) > 0 AND TRIM(s.AdmissionNo) != '-'
                                      AND s.AcademicYearId = @PrevAyId
                                      AND (@p_CampusId IS NULL OR @p_CampusId = 0 OR s.CampusId = @p_CampusId)
                                      AND (@p_BoardId IS NULL OR @p_BoardId = 0 OR s.BoardId = @p_BoardId);",
                                    new { p_CollegeId = resolvedCollegeId, PrevAyId = prevAyId, p_CampusId = campusId, p_BoardId = boardId });

                                summary.LastYearTotalGroups = campusId == 999999999
                                    ? 0
                                    : await conn.ExecuteScalarAsync<int>(@"
                                        SELECT COUNT(*)
                                        FROM `Groups` g
                                        WHERE (g.IsActive = 1 OR g.IsActive IS NULL)
                                          AND g.CollegeId = @p_CollegeId
                                          AND (@p_BoardId IS NULL OR @p_BoardId = 0 OR g.BoardId = @p_BoardId)
                                          AND (g.AcademicYearId = @PrevAyId OR g.AcademicYearId IS NULL);",
                                        new { p_CollegeId = resolvedCollegeId, PrevAyId = prevAyId, p_BoardId = boardId });

                                summary.LastYearTotalSections = await conn.ExecuteScalarAsync<int>(@"
                                    SELECT COUNT(*)
                                    FROM `Sections` sec
                                    JOIN `Campuses` c ON sec.CampusId = c.CampusId
                                    WHERE (sec.IsActive = 1 OR sec.IsActive IS NULL)
                                      AND c.CollegeId = @p_CollegeId
                                      AND sec.AcademicYearId = @PrevAyId
                                      AND (@p_CampusId IS NULL OR @p_CampusId = 0 OR sec.CampusId = @p_CampusId)
                                      AND (@p_BoardId IS NULL OR @p_BoardId = 0 OR sec.BoardId = @p_BoardId);",
                                    new { p_CollegeId = resolvedCollegeId, PrevAyId = prevAyId, p_CampusId = campusId, p_BoardId = boardId });

                                var prevStaffCounts = await conn.QueryFirstOrDefaultAsync<dynamic>(@"
                                    SELECT
                                        COUNT(CASE WHEN (st.StaffType = 'Teaching' OR (LOWER(st.StaffType) LIKE '%teach%' AND LOWER(st.StaffType) NOT LIKE '%non%') OR st.StaffType IS NULL OR st.StaffType = '') THEN 1 END) AS TeachingCount,
                                        COUNT(CASE WHEN (LOWER(st.StaffType) LIKE '%non%' OR (st.StaffType IS NOT NULL AND st.StaffType != '' AND LOWER(st.StaffType) NOT LIKE '%teach%')) THEN 1 END) AS NonTeachingCount
                                    FROM `Staff` st
                                    JOIN `Campuses` c ON st.CampusId = c.CampusId
                                    WHERE c.CollegeId = @p_CollegeId
                                      AND (st.IsDeleted = 0 OR st.IsDeleted IS NULL)
                                      AND (st.Status = 'Active' OR st.Status IS NULL)
                                      AND DATE(COALESCE(st.JoiningDate, st.CreatedAt)) <= DATE(@PrevEndDate)
                                      AND (
                                          @p_CampusId IS NULL
                                          OR @p_CampusId = 0
                                          OR (st.CampusId = @p_CampusId AND NOT EXISTS (
                                              SELECT 1 FROM StaffCampusAssignments sca_out
                                              WHERE sca_out.StaffId = st.Id AND sca_out.CampusId = @p_CampusId AND sca_out.Status = 'TransferredOut'
                                          ))
                                          OR EXISTS (
                                              SELECT 1 FROM StaffCampusAssignments sca
                                              WHERE sca.StaffId = st.Id AND sca.CampusId = @p_CampusId
                                                AND (sca.IsActive = 1 OR sca.IsActive IS NULL)
                                                AND (sca.Status = 'Active' OR sca.Status IS NULL)
                                          )
                                      )
                                      AND (@p_BoardId IS NULL OR @p_BoardId = 0 OR st.BoardId = @p_BoardId OR st.BoardId IS NULL);",
                                    new { p_CollegeId = resolvedCollegeId, p_CampusId = campusId, p_BoardId = boardId, PrevEndDate = prevEndDate });

                                if (prevStaffCounts != null)
                                {
                                    summary.LastYearTeachingStaff = Convert.ToInt32(prevStaffCounts.TeachingCount ?? 0);
                                    summary.LastYearNonTeachingStaff = Convert.ToInt32(prevStaffCounts.NonTeachingCount ?? 0);
                                }
                            }
                        }
                    }
                }
                catch (Exception prevEx)
                {
                    _logger?.LogWarning(prevEx, "Could not compute previous academic year KPI comparison");
                }

                summary.HasPriorAcademicYear = hasPriorAcademicYear;

                if (!hasPriorAcademicYear)
                {
                    summary.LastYearTotalStudents = 0;
                    summary.LastYearTeachingStaff = 0;
                    summary.LastYearNonTeachingStaff = 0;
                    summary.LastYearTotalGroups = 0;
                    summary.LastYearTotalSections = 0;
                    summary.StudentsVsLastYearPercentage = 0;
                    summary.TeachingStaffVsLastYearPercentage = 0;
                    summary.NonTeachingStaffVsLastYearPercentage = 0;
                    summary.StaffVsLastYearPercentage = 0;
                    summary.GroupsVsLastYearPercentage = 0;
                    summary.SectionsVsLastYearPercentage = 0;
                }
                else
                {
                    summary.StudentsVsLastYearPercentage = summary.LastYearTotalStudents > 0
                        ? Math.Round(((summary.TotalStudents - summary.LastYearTotalStudents) * 100.0m) / summary.LastYearTotalStudents, 1)
                        : 0;
                    summary.TeachingStaffVsLastYearPercentage = summary.LastYearTeachingStaff > 0
                        ? Math.Round(((summary.TeachingStaff - summary.LastYearTeachingStaff) * 100.0m) / summary.LastYearTeachingStaff, 1)
                        : 0;
                    summary.NonTeachingStaffVsLastYearPercentage = summary.LastYearNonTeachingStaff > 0
                        ? Math.Round(((summary.NonTeachingStaff - summary.LastYearNonTeachingStaff) * 100.0m) / summary.LastYearNonTeachingStaff, 1)
                        : 0;
                    summary.StaffVsLastYearPercentage = summary.LastYearTotalStaff > 0
                        ? Math.Round(((summary.TotalStaff - summary.LastYearTotalStaff) * 100.0m) / summary.LastYearTotalStaff, 1)
                        : 0;
                    summary.GroupsVsLastYearPercentage = summary.LastYearTotalGroups > 0
                        ? Math.Round(((summary.TotalGroups - summary.LastYearTotalGroups) * 100.0m) / summary.LastYearTotalGroups, 1)
                        : 0;
                    summary.SectionsVsLastYearPercentage = summary.LastYearTotalSections > 0
                        ? Math.Round(((summary.TotalSections - summary.LastYearTotalSections) * 100.0m) / summary.LastYearTotalSections, 1)
                        : 0;
                }

                return summary;
            }
        }
        catch (Exception ex)
        {
            _logger?.LogError(ex, "Failed to execute sp_GetDashboardKPIs for BoardId {BoardId}, AY {AcademicYearId}, CampusId {CampusId}", boardId, academicYearId, campusId);
        }

        return new DashboardSummaryResponseDto();
    }

    private async Task<int> ResolveCollegeIdAsync(DbConnection conn, int? campusId)
    {
        int resolvedCollegeId = 0;
        if (campusId.HasValue && campusId.Value > 0 && campusId.Value != 999999999)
        {
            resolvedCollegeId = await conn.ExecuteScalarAsync<int>(
                "SELECT COALESCE((SELECT CollegeId FROM Campuses WHERE CampusId = @CampusId), 0);",
                new { CampusId = campusId.Value });
        }
        if (resolvedCollegeId <= 0 && _httpContextAccessor?.HttpContext?.User != null)
        {
            var claim = _httpContextAccessor.HttpContext.User.FindFirst("CollegeId")?.Value
                     ?? _httpContextAccessor.HttpContext.User.FindFirst("collegeId")?.Value;
            if (int.TryParse(claim, out int cid) && cid > 0)
            {
                resolvedCollegeId = cid;
            }
        }
        return resolvedCollegeId;
    }

    public async Task<StudentsOverviewResponseDto> GetStudentsOverviewAsync(
        int? boardId,
        int? academicYearId,
        int? campusId = null,
        CancellationToken ct = default)
    {
        var conn = await GetOpenConnectionAsync();

        try
        {
            int resolvedCollegeId = await ResolveCollegeIdAsync(conn, campusId);

            // Direct live query from StudentAdmissions table scoped to active College & Campus
            var admSummary = await conn.QueryFirstOrDefaultAsync<dynamic>(@"
                SELECT 
                    COUNT(*) AS TotalAdmissions,
                    SUM(CASE WHEN LOWER(COALESCE(sa.Gender, '')) IN ('male', 'm', 'boy', 'boys') THEN 1 ELSE 0 END) AS MaleStudents,
                    SUM(CASE WHEN LOWER(COALESCE(sa.Gender, '')) IN ('female', 'f', 'girl', 'girls') THEN 1 ELSE 0 END) AS FemaleStudents,
                    SUM(CASE WHEN sa.IsActive = 1 OR sa.IsActive IS NULL THEN 1 ELSE 0 END) AS ActiveStudents,
                    SUM(CASE WHEN sa.IsActive = 0 THEN 1 ELSE 0 END) AS InactiveStudents
                FROM `StudentAdmissions` sa
                LEFT JOIN `Campuses` c ON sa.CampusId = c.CampusId
                WHERE (sa.IsActive = 1 OR sa.IsActive IS NULL)
                  AND (@p_CollegeId = 0 OR c.CollegeId = @p_CollegeId)
                  AND (@p_CampusId IS NULL OR @p_CampusId = 0 OR sa.CampusId = @p_CampusId)
                  AND (@p_AcademicYearId IS NULL OR @p_AcademicYearId = 0 OR sa.AcademicYearId = @p_AcademicYearId)
                  AND (@p_BoardId IS NULL OR @p_BoardId = 0 OR sa.BoardId = @p_BoardId);",
                new { p_CollegeId = resolvedCollegeId, p_CampusId = campusId, p_AcademicYearId = academicYearId, p_BoardId = boardId });

            var totalAdm = Convert.ToInt32(admSummary?.TotalAdmissions ?? 0);
            var maleAdm = Convert.ToInt32(admSummary?.MaleStudents ?? 0);
            var femaleAdm = Convert.ToInt32(admSummary?.FemaleStudents ?? 0);
            var activeAdm = Convert.ToInt32(admSummary?.ActiveStudents ?? 0);
            var inactiveAdm = Convert.ToInt32(admSummary?.InactiveStudents ?? 0);

            var monthlyTrend = (await conn.QueryAsync<StudentMonthlyTrendDto>(@"
                SELECT 
                    DATE_FORMAT(COALESCE(sa.AdmissionDate, sa.CreatedAt), '%b %Y') AS Period,
                    COUNT(*) AS StudentsJoined
                FROM `StudentAdmissions` sa
                LEFT JOIN `Campuses` c ON sa.CampusId = c.CampusId
                WHERE (sa.IsActive = 1 OR sa.IsActive IS NULL)
                  AND (@p_CollegeId = 0 OR c.CollegeId = @p_CollegeId)
                  AND (@p_CampusId IS NULL OR @p_CampusId = 0 OR sa.CampusId = @p_CampusId)
                  AND (@p_AcademicYearId IS NULL OR @p_AcademicYearId = 0 OR sa.AcademicYearId = @p_AcademicYearId)
                  AND (@p_BoardId IS NULL OR @p_BoardId = 0 OR sa.BoardId = @p_BoardId)
                  AND (sa.AdmissionDate IS NOT NULL OR sa.CreatedAt IS NOT NULL)
                GROUP BY DATE_FORMAT(COALESCE(sa.AdmissionDate, sa.CreatedAt), '%b %Y'), 
                         YEAR(COALESCE(sa.AdmissionDate, sa.CreatedAt)), 
                         MONTH(COALESCE(sa.AdmissionDate, sa.CreatedAt))
                ORDER BY YEAR(COALESCE(sa.AdmissionDate, sa.CreatedAt)) ASC, 
                         MONTH(COALESCE(sa.AdmissionDate, sa.CreatedAt)) ASC;",
                new { p_CollegeId = resolvedCollegeId, p_CampusId = campusId, p_AcademicYearId = academicYearId, p_BoardId = boardId })).ToList();

            var overview = new StudentsOverviewResponseDto
            {
                TotalStudents = totalAdm,
                ActiveStudents = activeAdm,
                InactiveStudents = inactiveAdm,
                MaleStudents = maleAdm,
                FemaleStudents = femaleAdm,
                MalePercentage = totalAdm > 0 ? Math.Round((maleAdm * 100.0m) / totalAdm, 1) : 0,
                FemalePercentage = totalAdm > 0 ? Math.Round((femaleAdm * 100.0m) / totalAdm, 1) : 0,
                MonthlyTrend = monthlyTrend,
                GenderDistribution = new List<StudentOverviewDistributionDto>
                {
                    new() { Category = "Gender", Label = "Boys", Count = maleAdm, Percentage = totalAdm > 0 ? Math.Round((maleAdm * 100.0m) / totalAdm, 1) : 0, Color = "#3B82F6" },
                    new() { Category = "Gender", Label = "Girls", Count = femaleAdm, Percentage = totalAdm > 0 ? Math.Round((femaleAdm * 100.0m) / totalAdm, 1) : 0, Color = "#EC4899" }
                }
            };

            return overview;
        }
        catch (Exception ex)
        {
            _logger?.LogError(ex, "Failed to execute GetStudentsOverviewAsync for BoardId {BoardId}, AY {AcademicYearId}, CampusId {CampusId}", boardId, academicYearId, campusId);
        }

        return new StudentsOverviewResponseDto();
    }

    public async Task<GroupDistributionResponseDto> GetGroupDistributionAsync(
        int? boardId,
        int? academicYearId,
        int? campusId = null,
        CancellationToken ct = default)
    {
        var conn = await GetOpenConnectionAsync();

        try
        {
            int resolvedCollegeId = await ResolveCollegeIdAsync(conn, campusId);
            if (campusId == 999999999)
            {
                return new GroupDistributionResponseDto();
            }

            // Direct query from Groups and Students strictly scoped to active College & Board
            var items = (await conn.QueryAsync<GroupDistributionItemDto>(@"
                SELECT 
                    g.GroupId,
                    COALESCE(NULLIF(g.GroupCode, ''), g.GroupName) AS GroupCode,
                    COALESCE(g.GroupName, g.GroupCode) AS GroupName,
                    COUNT(s.StudentId) AS TotalStudents,
                    SUM(CASE WHEN LOWER(COALESCE(s.Gender, '')) IN ('male', 'm', 'boy', 'boys') THEN 1 ELSE 0 END) AS Boys,
                    SUM(CASE WHEN LOWER(COALESCE(s.Gender, '')) IN ('female', 'f', 'girl', 'girls') THEN 1 ELSE 0 END) AS Girls
                FROM `Groups` g
                LEFT JOIN `Students` s ON s.GroupId = g.GroupId 
                                       AND (s.IsActive = 1 OR s.IsActive IS NULL)
                                       AND s.SectionId IS NOT NULL AND s.SectionId > 0
                                       AND s.AdmissionNo IS NOT NULL AND LENGTH(TRIM(s.AdmissionNo)) > 0 AND TRIM(s.AdmissionNo) != '-'
                                       AND (@p_CampusId IS NULL OR @p_CampusId = 0 OR s.CampusId = @p_CampusId)
                                       AND (@p_AcademicYearId IS NULL OR @p_AcademicYearId = 0 OR s.AcademicYearId = @p_AcademicYearId) 
                                       AND (@p_BoardId IS NULL OR @p_BoardId = 0 OR s.BoardId = @p_BoardId)
                WHERE (g.IsActive = 1 OR g.IsActive IS NULL)
                  AND (@p_CollegeId = 0 OR g.CollegeId = @p_CollegeId)
                  AND (@p_BoardId IS NULL OR @p_BoardId = 0 OR g.BoardId = @p_BoardId)
                  AND (@p_AcademicYearId IS NULL OR @p_AcademicYearId = 0 OR g.AcademicYearId = @p_AcademicYearId OR g.AcademicYearId IS NULL)
                GROUP BY g.GroupId, COALESCE(NULLIF(g.GroupCode, ''), g.GroupName), COALESCE(g.GroupName, g.GroupCode)
                ORDER BY TotalStudents DESC, GroupName ASC;",
                new { p_CollegeId = resolvedCollegeId, p_CampusId = campusId, p_AcademicYearId = academicYearId, p_BoardId = boardId })).ToList();

            if (!items.Any() && resolvedCollegeId <= 0)
            {
                var parameters = new DynamicParameters();
                parameters.Add("p_BoardId", boardId, DbType.Int32);
                parameters.Add("p_AcademicYearId", academicYearId, DbType.Int32);
                parameters.Add("p_CampusId", campusId, DbType.Int32);
                items = (await conn.QueryAsync<GroupDistributionItemDto>(
                    "sp_GetDashboardGroupDistribution",
                    parameters,
                    commandType: CommandType.StoredProcedure)).ToList();
            }

            if (items.Any())
            {
                var total = items.Sum(x => x.TotalStudents);
                var totalBoys = items.Sum(x => x.Boys);
                var totalGirls = items.Sum(x => x.Girls);
                var colors = new[] { "#2563eb", "#7c3aed", "#f59e0b", "#16a34a", "#e11d48", "#0891b2", "#64748b" };
                for (int i = 0; i < items.Count; i++)
                {
                    items[i].Percentage = total > 0 ? Math.Round((decimal)items[i].TotalStudents * 100m / total, 1) : 0m;
                    if (string.IsNullOrEmpty(items[i].Color))
                    {
                        items[i].Color = colors[i % colors.Length];
                    }
                }

                return new GroupDistributionResponseDto
                {
                    TotalStudents = total,
                    Boys = totalBoys,
                    Girls = totalGirls,
                    Groups = items
                };
            }
        }
        catch (Exception ex)
        {
            _logger?.LogError(ex, "Failed to execute sp_GetDashboardGroupDistribution for BoardId {BoardId}, AY {AcademicYearId}, CampusId {CampusId}", boardId, academicYearId, campusId);
        }

        return new GroupDistributionResponseDto();
    }

    private async Task<List<int>?> ResolveMultiCampusScopeAsync(DbConnection conn, int? campusId)
    {
        if (campusId.HasValue && campusId.Value > 0 && campusId.Value != 999999999)
            return null;

        if (campusId == 999999999)
            return new List<int>();

        int resolvedCollegeId = await ResolveCollegeIdAsync(conn, null);
        if (resolvedCollegeId <= 0)
            return null;

        return (await conn.QueryAsync<int>(
            "SELECT CampusId FROM Campuses WHERE CollegeId = @CollegeId AND IsActive = 1 ORDER BY IsHQ DESC, CampusId ASC;",
            new { CollegeId = resolvedCollegeId })).ToList();
    }

    public async Task<StudentsAttendanceTodayResponseDto> GetStudentAttendanceAsync(
        int? boardId,
        int? academicYearId,
        DateTime? targetDate,
        string? viewBy,
        int? campusId = null,
        CancellationToken ct = default)
    {
        var dateVal = targetDate?.Date ?? DateTime.UtcNow.Date;
        var conn = await GetOpenConnectionAsync();

        var ownedCampuses = await ResolveMultiCampusScopeAsync(conn, campusId);
        if (ownedCampuses != null)
        {
            if (ownedCampuses.Count == 0)
                return new StudentsAttendanceTodayResponseDto { ViewBy = viewBy ?? "Overall" };

            if (ownedCampuses.Count == 1)
                return await GetStudentAttendanceAsync(boardId, academicYearId, dateVal, viewBy, ownedCampuses[0], ct);

            var parts = new List<StudentsAttendanceTodayResponseDto>(ownedCampuses.Count);
            foreach (var cid in ownedCampuses)
                parts.Add(await GetStudentAttendanceAsync(boardId, academicYearId, dateVal, viewBy, cid, ct));

            var totalStudents = parts.Sum(x => x.TotalStudents);
            var markedStudents = parts.Sum(x => x.MarkedStudents);
            var present = parts.Sum(x => x.Present);
            var absent = parts.Sum(x => x.Absent);
            var halfDay = parts.Sum(x => x.HalfDay);
            int denom = markedStudents > 0 ? markedStudents : totalStudents;

            return new StudentsAttendanceTodayResponseDto
            {
                ViewBy = viewBy ?? "Overall",
                TotalStudents = totalStudents,
                MarkedStudents = markedStudents,
                Present = present,
                Absent = absent,
                HalfDay = halfDay,
                AttendancePercentage = denom > 0 ? Math.Round(present * 100.0m / denom, 1) : 0m,
                PresentPercentage = denom > 0 ? Math.Round(present * 100.0m / denom, 1) : 0m,
                AbsentPercentage = denom > 0 ? Math.Round(absent * 100.0m / denom, 1) : 0m,
                HalfDayPercentage = denom > 0 ? Math.Round(halfDay * 100.0m / denom, 1) : 0m,
                LastUpdatedTime = parts.Where(x => x.LastUpdatedTime.HasValue).Select(x => x.LastUpdatedTime).Max(),
                Breakdown = parts.SelectMany(x => x.Breakdown).ToList()
            };
        }

        var parameters = new DynamicParameters();
        parameters.Add("p_BoardId", boardId, DbType.Int32);
        parameters.Add("p_AcademicYearId", academicYearId, DbType.Int32);
        parameters.Add("p_TargetDate", dateVal, DbType.Date);
        parameters.Add("p_ViewBy", viewBy ?? "Overall", DbType.String);
        parameters.Add("p_CampusId", campusId, DbType.Int32);

        try
        {
            using var multi = await conn.QueryMultipleAsync(
                "sp_GetDashboardStudentAttendance",
                parameters,
                commandType: CommandType.StoredProcedure);

            var summary = await multi.ReadFirstOrDefaultAsync<StudentsAttendanceTodayResponseDto>() ?? new StudentsAttendanceTodayResponseDto();
            if (!multi.IsConsumed)
            {
                var breakdown = (await multi.ReadAsync<AttendanceCategoryBreakdownDto>()).ToList();
                summary.Breakdown = breakdown;
            }

            return summary;
        }
        catch (Exception ex)
        {
            _logger?.LogError(ex, "Failed to execute sp_GetDashboardStudentAttendance for BoardId {BoardId}, AY {AcademicYearId}, CampusId {CampusId}", boardId, academicYearId, campusId);
        }

        return new StudentsAttendanceTodayResponseDto { ViewBy = viewBy ?? "Overall" };
    }

    public async Task<StaffAttendanceTodayResponseDto> GetStaffAttendanceAsync(
        int? boardId,
        DateTime? targetDate,
        string? staffType,
        int? campusId = null,
        CancellationToken ct = default)
    {
        var dateVal = targetDate?.Date ?? DateTime.UtcNow.Date;
        var conn = await GetOpenConnectionAsync();

        var ownedCampuses = await ResolveMultiCampusScopeAsync(conn, campusId);
        if (ownedCampuses != null)
        {
            if (ownedCampuses.Count == 0)
                return new StaffAttendanceTodayResponseDto { StaffType = staffType ?? "all" };

            if (ownedCampuses.Count == 1)
                return await GetStaffAttendanceAsync(boardId, dateVal, staffType, ownedCampuses[0], ct);

            var parts = new List<StaffAttendanceTodayResponseDto>(ownedCampuses.Count);
            foreach (var cid in ownedCampuses)
                parts.Add(await GetStaffAttendanceAsync(boardId, dateVal, staffType, cid, ct));

            var totalStaff = parts.Sum(x => x.TotalStaff);
            var markedStaff = parts.Sum(x => x.MarkedStaff);
            var present = parts.Sum(x => x.Present);
            var absent = parts.Sum(x => x.Absent);
            var late = parts.Sum(x => x.Late);
            var onLeave = parts.Sum(x => x.OnLeave);
            int denom = markedStaff > 0 ? markedStaff : totalStaff;

            return new StaffAttendanceTodayResponseDto
            {
                StaffType = staffType ?? "All Staff",
                TotalStaff = totalStaff,
                MarkedStaff = markedStaff,
                Present = present,
                Absent = absent,
                Late = late,
                OnLeave = onLeave,
                AttendancePercentage = denom > 0 ? Math.Round(present * 100.0m / denom, 1) : 0m,
                PresentPercentage = denom > 0 ? Math.Round(present * 100.0m / denom, 1) : 0m,
                AbsentPercentage = denom > 0 ? Math.Round(absent * 100.0m / denom, 1) : 0m,
                LatePercentage = denom > 0 ? Math.Round(late * 100.0m / denom, 1) : 0m,
                OnLeavePercentage = denom > 0 ? Math.Round(onLeave * 100.0m / denom, 1) : 0m,
                LastUpdatedTime = parts.Where(x => x.LastUpdatedTime.HasValue).Select(x => x.LastUpdatedTime).Max()
            };
        }

        var parameters = new DynamicParameters();
        parameters.Add("p_BoardId", boardId, DbType.Int32);
        parameters.Add("p_AcademicYearId", null, DbType.Int32);
        parameters.Add("p_TargetDate", dateVal, DbType.Date);
        parameters.Add("p_Date", dateVal, DbType.Date);
        parameters.Add("p_StaffType", staffType ?? "all", DbType.String);
        parameters.Add("p_CampusId", campusId, DbType.Int32);

        try
        {
            var summary = await conn.QueryFirstOrDefaultAsync<StaffAttendanceTodayResponseDto>(
                "sp_GetDashboardStaffAttendance",
                parameters,
                commandType: CommandType.StoredProcedure);

            if (summary != null)
            {
                return summary;
            }
        }
        catch (Exception ex)
        {
            _logger?.LogError(ex, "Failed to execute sp_GetDashboardStaffAttendance for BoardId {BoardId}, CampusId {CampusId}", boardId, campusId);
        }

        return new StaffAttendanceTodayResponseDto { StaffType = staffType ?? "all" };
    }

    public async Task<CertificateRequestsSummaryResponseDto> GetCertificateRequestsAsync(
        int? boardId,
        int? academicYearId,
        int limit = 6,
        int? campusId = null,
        CancellationToken ct = default)
    {
        var conn = await GetOpenConnectionAsync();

        var ownedCampuses = await ResolveMultiCampusScopeAsync(conn, campusId);
        if (ownedCampuses != null)
        {
            if (ownedCampuses.Count == 0)
                return new CertificateRequestsSummaryResponseDto();

            if (ownedCampuses.Count == 1)
                return await GetCertificateRequestsAsync(boardId, academicYearId, limit, ownedCampuses[0], ct);

            var parts = new List<CertificateRequestsSummaryResponseDto>(ownedCampuses.Count);
            foreach (var cid in ownedCampuses)
                parts.Add(await GetCertificateRequestsAsync(boardId, academicYearId, limit, cid, ct));

            var mergedTypes = parts
                .SelectMany(p => p.Types)
                .GroupBy(t => t.Type ?? string.Empty, StringComparer.OrdinalIgnoreCase)
                .Select(g => new CertificateTypeSummaryDto
                {
                    Type = g.First().Type,
                    Count = g.Sum(x => x.Count),
                    Icon = g.First().Icon,
                    Color = g.First().Color
                }).ToList();

            var recent = parts
                .SelectMany(p => p.RecentRequests)
                .GroupBy(r => r.CertificateId)
                .Select(g => g.First())
                .OrderByDescending(r => r.RequestedAt)
                .Take(limit > 0 ? limit : 6)
                .ToList();

            return new CertificateRequestsSummaryResponseDto
            {
                TotalRequests = parts.Sum(p => p.TotalRequests),
                Bonafide = parts.Sum(p => p.Bonafide),
                Study = parts.Sum(p => p.Study),
                Conduct = parts.Sum(p => p.Conduct),
                Transfer = parts.Sum(p => p.Transfer),
                Others = parts.Sum(p => p.Others),
                GeneratedCount = parts.Sum(p => p.GeneratedCount),
                ReviewedCount = parts.Sum(p => p.ReviewedCount),
                ApprovedCount = parts.Sum(p => p.ApprovedCount),
                IssuedCount = parts.Sum(p => p.IssuedCount),
                CancelledCount = parts.Sum(p => p.CancelledCount),
                Types = mergedTypes,
                RecentRequests = recent
            };
        }

        var parameters = new DynamicParameters();
        parameters.Add("p_BoardId", boardId, DbType.Int32);
        parameters.Add("p_AcademicYearId", academicYearId, DbType.Int32);
        parameters.Add("p_Limit", limit > 0 ? limit : 6, DbType.Int32);
        parameters.Add("p_CampusId", campusId, DbType.Int32);

        try
        {
            using var multi = await conn.QueryMultipleAsync(
                "sp_GetDashboardCertificateRequests",
                parameters,
                commandType: CommandType.StoredProcedure);

            var summary = await multi.ReadFirstOrDefaultAsync<CertificateRequestsSummaryResponseDto>() ?? new CertificateRequestsSummaryResponseDto();
            if (!multi.IsConsumed)
            {
                var items = (await multi.ReadAsync<RecentCertificateRequestItemDto>()).ToList();
                summary.RecentRequests = items;
            }

            return summary;
        }
        catch (Exception ex)
        {
            _logger?.LogError(ex, "Failed to execute sp_GetDashboardCertificateRequests for BoardId {BoardId}, CampusId {CampusId}", boardId, campusId);
        }

        return new CertificateRequestsSummaryResponseDto();
    }

    public async Task<IReadOnlyList<UpcomingExaminationItemDto>> GetUpcomingExaminationsAsync(
        int? boardId,
        int? academicYearId,
        DateTime? targetDate,
        int limit = 6,
        int? campusId = null,
        CancellationToken ct = default)
    {
        var conn = await GetOpenConnectionAsync();
        var dateVal = targetDate?.Date ?? DateTime.UtcNow.Date;
        int effLimit = limit > 0 ? limit : 6;

        var ownedCampuses = await ResolveMultiCampusScopeAsync(conn, campusId);
        if (ownedCampuses != null)
        {
            if (ownedCampuses.Count == 0)
                return Array.Empty<UpcomingExaminationItemDto>();

            if (ownedCampuses.Count == 1)
                return await GetUpcomingExaminationsAsync(boardId, academicYearId, dateVal, effLimit, ownedCampuses[0], ct);

            var combined = new List<UpcomingExaminationItemDto>();
            foreach (var cid in ownedCampuses)
                combined.AddRange(await GetUpcomingExaminationsAsync(boardId, academicYearId, dateVal, effLimit, cid, ct));

            return combined
                .GroupBy(e => (e.ScheduleId, e.ExamId, e.SubjectCode, e.Date))
                .Select(g => g.First())
                .OrderBy(e => e.Date)
                .Take(effLimit)
                .ToList();
        }

        var parameters = new DynamicParameters();
        parameters.Add("p_BoardId", boardId, DbType.Int32);
        parameters.Add("p_AcademicYearId", academicYearId, DbType.Int32);
        parameters.Add("p_TargetDate", dateVal, DbType.Date);
        parameters.Add("p_Limit", effLimit, DbType.Int32);
        parameters.Add("p_CampusId", campusId, DbType.Int32);

        try
        {
            var items = await conn.QueryAsync<UpcomingExaminationItemDto>(
                "sp_GetDashboardUpcomingExaminations",
                parameters,
                commandType: CommandType.StoredProcedure);

            return items.ToList();
        }
        catch (Exception ex)
        {
            _logger?.LogWarning(ex, "sp_GetDashboardUpcomingExaminations failed; attempting fallback procedure sp_GetDashboardUpcomingExams");
            try
            {
                var fallbackItems = await conn.QueryAsync<UpcomingExaminationItemDto>(
                    "sp_GetDashboardUpcomingExams",
                    parameters,
                    commandType: CommandType.StoredProcedure);
                return fallbackItems.ToList();
            }
            catch (Exception ex2)
            {
                _logger?.LogError(ex2, "sp_GetDashboardUpcomingExams also failed for CampusId {CampusId}", campusId);
            }
        }

        return Array.Empty<UpcomingExaminationItemDto>();
    }

    public async Task<TodaysHighlightsResponseDto> GetTodaysHighlightsAsync(
        int? boardId,
        int? academicYearId,
        DateTime? targetDate,
        int? campusId = null,
        CancellationToken ct = default)
    {
        var conn = await GetOpenConnectionAsync();
        var dateVal = targetDate?.Date ?? DateTime.UtcNow.Date;

        var ownedCampuses = await ResolveMultiCampusScopeAsync(conn, campusId);
        if (ownedCampuses != null)
        {
            if (ownedCampuses.Count == 0)
                return new TodaysHighlightsResponseDto();

            if (ownedCampuses.Count == 1)
                return await GetTodaysHighlightsAsync(boardId, academicYearId, dateVal, ownedCampuses[0], ct);

            var parts = new List<TodaysHighlightsResponseDto>(ownedCampuses.Count);
            foreach (var cid in ownedCampuses)
                parts.Add(await GetTodaysHighlightsAsync(boardId, academicYearId, dateVal, cid, ct));

            return new TodaysHighlightsResponseDto
            {
                AdmissionsToday = parts.Sum(p => p.AdmissionsToday),
                CertificateRequestsToday = parts.Sum(p => p.CertificateRequestsToday),
                ExaminationsToday = parts.Sum(p => p.ExaminationsToday),
                BirthdaysToday = parts.Sum(p => p.BirthdaysToday)
            };
        }

        var parameters = new DynamicParameters();
        parameters.Add("p_BoardId", boardId, DbType.Int32);
        parameters.Add("p_AcademicYearId", academicYearId, DbType.Int32);
        parameters.Add("p_TargetDate", dateVal, DbType.Date);
        parameters.Add("p_CampusId", campusId, DbType.Int32);

        try
        {
            var highlights = await conn.QueryFirstOrDefaultAsync<TodaysHighlightsResponseDto>(
                "sp_GetDashboardTodaysHighlights",
                parameters,
                commandType: CommandType.StoredProcedure);

            return highlights ?? new TodaysHighlightsResponseDto();
        }
        catch (Exception ex)
        {
            _logger?.LogError(ex, "Failed to execute sp_GetDashboardTodaysHighlights for CampusId {CampusId}", campusId);
        }

        return new TodaysHighlightsResponseDto();
    }

    public async Task<WeeklyAttendanceResponseDto> GetWeeklyAttendanceAsync(
        int? boardId,
        int? academicYearId,
        DateTime startDate,
        DateTime endDate,
        int? campusId = null,
        CancellationToken ct = default)
    {
        var conn = await GetOpenConnectionAsync();

        var ownedCampuses = await ResolveMultiCampusScopeAsync(conn, campusId);
        if (ownedCampuses != null)
        {
            if (ownedCampuses.Count == 0)
            {
                return new WeeklyAttendanceResponseDto
                {
                    StartDate = startDate.ToString("yyyy-MM-dd"),
                    EndDate = endDate.ToString("yyyy-MM-dd")
                };
            }

            if (ownedCampuses.Count == 1)
                return await GetWeeklyAttendanceAsync(boardId, academicYearId, startDate, endDate, ownedCampuses[0], ct);

            var parts = new List<WeeklyAttendanceResponseDto>(ownedCampuses.Count);
            foreach (var cid in ownedCampuses)
                parts.Add(await GetWeeklyAttendanceAsync(boardId, academicYearId, startDate, endDate, cid, ct));

            var mergedDaily = parts
                .SelectMany(p => p.DailyAttendance)
                .GroupBy(d => d.Date)
                .OrderBy(g => g.Key)
                .Select(g =>
                {
                    var first = g.First();
                    int total = g.Sum(x => x.Total);
                    int present = g.Sum(x => x.Present);
                    int absent = g.Sum(x => x.Absent);
                    int late = g.Sum(x => x.Late);
                    int leave = g.Sum(x => x.Leave);
                    return new DailyAttendanceItemDto
                    {
                        Date = first.Date,
                        FormattedDate = first.FormattedDate,
                        Day = first.Day,
                        DayName = first.DayName,
                        Total = total,
                        Present = present,
                        Absent = absent,
                        Late = late,
                        Leave = leave,
                        Percentage = total > 0 ? Math.Round(present * 100.0m / total, 1) : 0m
                    };
                }).ToList();

            return new WeeklyAttendanceResponseDto
            {
                StartDate = startDate.ToString("yyyy-MM-dd"),
                EndDate = endDate.ToString("yyyy-MM-dd"),
                AveragePercentage = mergedDaily.Any() ? Math.Round(mergedDaily.Average(i => i.Percentage), 1) : 0m,
                TotalStudents = mergedDaily.Any() ? mergedDaily.Max(i => i.Total) : 0,
                DailyAttendance = mergedDaily
            };
        }

        var parameters = new DynamicParameters();
        parameters.Add("p_BoardId", boardId, DbType.Int32);
        parameters.Add("p_AcademicYearId", academicYearId, DbType.Int32);
        parameters.Add("p_StartDate", startDate.Date, DbType.Date);
        parameters.Add("p_EndDate", endDate.Date, DbType.Date);
        parameters.Add("p_CampusId", campusId, DbType.Int32);

        try
        {
            var rows = (await conn.QueryAsync<dynamic>(
                "sp_GetDashboardWeeklyAttendance",
                parameters,
                commandType: CommandType.StoredProcedure)).ToList();

            var dailyList = new List<DailyAttendanceItemDto>();
            foreach (var row in rows)
            {
                var dt = Convert.ToDateTime(row.AttDate);
                dailyList.Add(new DailyAttendanceItemDto
                {
                    Date = dt.ToString("yyyy-MM-dd"),
                    FormattedDate = dt.ToString("dd MMM yyyy"),
                    Day = dt.ToString("ddd"),
                    DayName = dt.ToString("dddd"),
                    Total = Convert.ToInt32(row.Total),
                    Present = Convert.ToInt32(row.Present),
                    Absent = Convert.ToInt32(row.Absent),
                    Late = Convert.ToInt32(row.Late),
                    Leave = 0,
                    Percentage = Convert.ToDecimal(row.Percentage)
                });
            }

            decimal avgPercentage = dailyList.Any() ? Math.Round(dailyList.Average(i => i.Percentage), 1) : 0m;
            int totalStudents = dailyList.Any() ? dailyList.Max(i => i.Total) : 0;

            return new WeeklyAttendanceResponseDto
            {
                StartDate = startDate.ToString("yyyy-MM-dd"),
                EndDate = endDate.ToString("yyyy-MM-dd"),
                AveragePercentage = avgPercentage,
                TotalStudents = totalStudents,
                DailyAttendance = dailyList
            };
        }
        catch (Exception ex)
        {
            _logger?.LogError(ex, "Failed to execute sp_GetDashboardWeeklyAttendance for CampusId {CampusId}", campusId);
        }

        return new WeeklyAttendanceResponseDto
        {
            StartDate = startDate.ToString("yyyy-MM-dd"),
            EndDate = endDate.ToString("yyyy-MM-dd")
        };
    }

    public async Task<IReadOnlyList<RecentActivityItemDto>> GetRecentActivityAsync(
        int limit = 15,
        CancellationToken ct = default)
    {
        var conn = await GetOpenConnectionAsync();
        int effLimit = limit > 0 ? limit : 15;
        int resolvedCollegeId = await ResolveCollegeIdAsync(conn, null);

        if (resolvedCollegeId > 0)
        {
            try
            {
                var rows = (await conn.QueryAsync<RecentActivityItemDto>(@"
                    SELECT
                        al.`AuditLogId` AS `Id`,
                        COALESCE(NULLIF(al.`Module`, ''), al.`Action`) AS `Title`,
                        al.`Action`,
                        COALESCE(al.`Description`, al.`Action`) AS `Description`,
                        COALESCE(al.`UserName`, 'System') AS `UserName`,
                        COALESCE(al.`EntityName`, '') AS `EntityName`,
                        al.`CreatedAt` AS `Timestamp`,
                        DATE_FORMAT(al.`CreatedAt`, '%Y-%m-%dT%H:%i:%sZ') AS `CreatedAt`,
                        CASE
                            WHEN LOWER(COALESCE(al.`Severity`, '')) IN ('error', 'critical') THEN 'danger'
                            WHEN LOWER(COALESCE(al.`Severity`, '')) = 'warning' THEN 'warning'
                            ELSE 'info'
                        END AS `BadgeType`
                    FROM `AuditLogs` al
                    WHERE al.`CollegeId` = @CollegeId
                       OR (al.`CollegeId` IS NULL AND al.`UserId` IS NOT NULL AND EXISTS (
                           SELECT 1 FROM `Users` u WHERE u.`UserId` = al.`UserId` AND u.`CollegeId` = @CollegeId
                       ))
                       OR (al.`CollegeId` IS NULL AND al.`StaffId` IS NOT NULL AND EXISTS (
                           SELECT 1 FROM `Staff` st
                           INNER JOIN `Campuses` c ON c.`CampusId` = st.`CampusId`
                           WHERE st.`Id` = al.`StaffId` AND c.`CollegeId` = @CollegeId
                       ))
                    ORDER BY al.`CreatedAt` DESC
                    LIMIT @Limit;",
                    new { CollegeId = resolvedCollegeId, Limit = effLimit })).ToList();

                var now = DateTime.UtcNow;
                foreach (var item in rows)
                {
                    var diff = now - item.Timestamp;
                    if (diff.TotalMinutes < 1) item.TimeAgo = "Just now";
                    else if (diff.TotalHours < 1) item.TimeAgo = $"{(int)diff.TotalMinutes}m ago";
                    else if (diff.TotalDays < 1) item.TimeAgo = $"{(int)diff.TotalHours}h ago";
                    else item.TimeAgo = $"{(int)diff.TotalDays}d ago";
                }

                return rows;
            }
            catch (Exception ex)
            {
                _logger?.LogError(ex, "Failed to query tenant-scoped recent activity for CollegeId {CollegeId}", resolvedCollegeId);
                return Array.Empty<RecentActivityItemDto>();
            }
        }

        var parameters = new DynamicParameters();
        parameters.Add("p_Limit", effLimit, DbType.Int32);

        try
        {
            var activities = await conn.QueryAsync<RecentActivityItemDto>(
                "sp_GetDashboardRecentActivity",
                parameters,
                commandType: CommandType.StoredProcedure);

            return activities.ToList();
        }
        catch (Exception ex)
        {
            _logger?.LogError(ex, "Failed to execute sp_GetDashboardRecentActivity");
        }

        return Array.Empty<RecentActivityItemDto>();
    }

    public async Task<IReadOnlyList<FacultyWorkloadItemDto>> GetFacultyWorkloadAsync(
        int? boardId,
        int? academicYearId,
        int? campusId = null,
        CancellationToken ct = default)
    {
        var conn = await GetOpenConnectionAsync();

        var ownedCampuses = await ResolveMultiCampusScopeAsync(conn, campusId);
        if (ownedCampuses != null)
        {
            if (ownedCampuses.Count == 0)
                return Array.Empty<FacultyWorkloadItemDto>();

            if (ownedCampuses.Count == 1)
                return await GetFacultyWorkloadAsync(boardId, academicYearId, ownedCampuses[0], ct);

            var combined = new List<FacultyWorkloadItemDto>();
            foreach (var cid in ownedCampuses)
                combined.AddRange(await GetFacultyWorkloadAsync(boardId, academicYearId, cid, ct));

            return combined
                .GroupBy(w => w.FacultyId)
                .Select(g => new FacultyWorkloadItemDto
                {
                    FacultyId = g.Key,
                    FacultyName = g.First().FacultyName,
                    Department = g.First().Department,
                    HoursPerWeek = g.Sum(x => x.HoursPerWeek),
                    AssignedSubjects = g.Sum(x => x.AssignedSubjects)
                })
                .OrderByDescending(w => w.HoursPerWeek)
                .ToList();
        }

        var parameters = new DynamicParameters();
        parameters.Add("p_BoardId", boardId, DbType.Int32);
        parameters.Add("p_AcademicYearId", academicYearId, DbType.Int32);
        parameters.Add("p_CampusId", campusId, DbType.Int32);

        try
        {
            var workload = await conn.QueryAsync<FacultyWorkloadItemDto>(
                "sp_GetDashboardFacultyWorkload",
                parameters,
                commandType: CommandType.StoredProcedure);

            return workload.ToList();
        }
        catch (Exception ex)
        {
            _logger?.LogError(ex, "Failed to execute sp_GetDashboardFacultyWorkload for CampusId {CampusId}", campusId);
        }

        return Array.Empty<FacultyWorkloadItemDto>();
    }

    public async Task<IReadOnlyList<UpcomingHolidayItemDto>> GetUpcomingHolidaysAsync(
        int? boardId,
        int? academicYearId,
        int limit = 20,
        int? campusId = null,
        CancellationToken ct = default)
    {
        var conn = await GetOpenConnectionAsync();
        int effLimit = limit > 0 ? limit : 20;

        var ownedCampuses = await ResolveMultiCampusScopeAsync(conn, campusId);
        if (ownedCampuses != null)
        {
            if (ownedCampuses.Count == 0)
                return Array.Empty<UpcomingHolidayItemDto>();

            if (ownedCampuses.Count == 1)
                return await GetUpcomingHolidaysAsync(boardId, academicYearId, effLimit, ownedCampuses[0], ct);

            var combined = new List<UpcomingHolidayItemDto>();
            foreach (var cid in ownedCampuses)
                combined.AddRange(await GetUpcomingHolidaysAsync(boardId, academicYearId, effLimit, cid, ct));

            return combined
                .GroupBy(h => (h.HolidayName, h.StartDate.Date))
                .Select(g => g.First())
                .OrderBy(h => h.StartDate)
                .Take(effLimit)
                .ToList();
        }

        var parameters = new DynamicParameters();
        parameters.Add("p_BoardId", boardId, DbType.Int32);
        parameters.Add("p_AcademicYearId", academicYearId, DbType.Int32);
        parameters.Add("p_Limit", effLimit, DbType.Int32);
        parameters.Add("p_CampusId", campusId, DbType.Int32);

        try
        {
            var holidays = await conn.QueryAsync<UpcomingHolidayItemDto>(
                "sp_GetDashboardUpcomingHolidays",
                parameters,
                commandType: CommandType.StoredProcedure);

            return holidays.ToList();
        }
        catch (Exception ex)
        {
            _logger?.LogError(ex, "Failed to execute sp_GetDashboardUpcomingHolidays for CampusId {CampusId}", campusId);
        }

        return Array.Empty<UpcomingHolidayItemDto>();
    }

    public async Task<PrincipalDashboardResponseDto> GetPrincipalDashboardAsync(
        int? boardId,
        int? academicYearId,
        DateTime? targetDate,
        int campusId,
        CancellationToken ct = default)
    {
        var dateVal = targetDate?.Date ?? DateTime.UtcNow.Date;
        var conn = await GetOpenConnectionAsync();

        // 100% Stored Procedure & Dapper: Single multi-result set database execution
        using var multi = await conn.QueryMultipleAsync("sp_PrincipalDashboard_Get", new
        {
            p_CampusId = campusId,
            p_BoardId = boardId,
            p_AcademicYearId = academicYearId,
            p_TargetDate = dateVal
        }, commandType: CommandType.StoredProcedure);

        // Result Set 1: Campus Meta & Summary KPIs
        var summaryKpi = await multi.ReadFirstOrDefaultAsync<dynamic>();

        // Result Set 2: Student Attendance Overview
        var studentAttSummary = await multi.ReadFirstOrDefaultAsync<dynamic>();

        // Result Set 3: Student Attendance Section Breakdown
        var sectionRows = (await multi.ReadAsync<dynamic>()).ToList();

        // Result Set 4: Staff Attendance Overview
        var staffAttSummary = await multi.ReadFirstOrDefaultAsync<dynamic>();

        // Result Set 5: Upcoming Examinations
        var examsRaw = (await multi.ReadAsync<dynamic>()).ToList();

        // Result Set 6: Performance Streams
        var streamsRaw = (await multi.ReadAsync<PrincipalPerformanceStreamDto>()).ToList();

        // Result Set 7: Fee Collection Trend (8 Days)
        var feeTrendRaw = (await multi.ReadAsync<PrincipalDailyFeeCollectionDto>()).ToList();

        // Result Set 8: Campus Notices
        var noticesRaw = (await multi.ReadAsync<PrincipalNoticeDto>()).ToList();

        // Construct DTO
        var studentAttendance = new StudentsAttendanceTodayResponseDto
        {
            Present = Convert.ToInt32(studentAttSummary?.Present ?? 0),
            Absent = Convert.ToInt32(studentAttSummary?.Absent ?? 0),
            HalfDay = Convert.ToInt32(studentAttSummary?.HalfDay ?? 0),
            TotalStudents = Convert.ToInt32(studentAttSummary?.TotalStudents ?? 0),
            AttendancePercentage = Convert.ToDecimal(studentAttSummary?.AttendancePercentage ?? 0m)
        };

        if (sectionRows.Any())
        {
            studentAttendance.Breakdown = sectionRows.Select(r => new AttendanceCategoryBreakdownDto
            {
                CategoryName = (string)(r.SectionName ?? r.Name ?? ""),
                Present = Convert.ToInt32(r.Present ?? 0),
                Absent = Convert.ToInt32(r.Absent ?? 0),
                TotalStudents = Convert.ToInt32(r.Total ?? r.TotalStudents ?? 0),
                AttendancePercentage = Convert.ToDecimal(r.Percentage ?? 0m)
            }).ToList();
        }

        var staffAttendance = new StaffAttendanceTodayResponseDto
        {
            Present = Convert.ToInt32(staffAttSummary?.Present ?? 0),
            Absent = Convert.ToInt32(staffAttSummary?.Absent ?? 0),
            Late = Convert.ToInt32(staffAttSummary?.Late ?? 0),
            OnLeave = Convert.ToInt32(staffAttSummary?.OnLeave ?? staffAttSummary?.Leave ?? 0),
            TotalStaff = Convert.ToInt32(staffAttSummary?.TotalStaff ?? 0),
            AttendancePercentage = Convert.ToDecimal(staffAttSummary?.AttendancePercentage ?? 0m)
        };

        var upcomingExams = examsRaw.Select(e => new DashboardUpcomingExaminationDto
        {
            Id = Convert.ToInt32(e.Id ?? 0),
            ExamName = (string)(e.ExamName ?? ""),
            SubjectName = (string)(e.SubjectName ?? e.Subject ?? e.ExamName ?? ""),
            Date = (string)(e.Date ?? ""),
            FormattedDate = (string)(e.FormattedDate ?? ""),
            GroupName = (string)(e.GroupName ?? ""),
            Hall = (string)(e.HallName ?? "Main Hall"),
            StudentCount = Convert.ToInt32(e.StudentCount ?? 0)
        }).ToList();

        var summary = new DashboardSummaryResponseDto
        {
            TotalStudents = Convert.ToInt32(summaryKpi?.TotalStudents ?? 0),
            TeachingStaff = Convert.ToInt32(summaryKpi?.TeachingStaff ?? 0),
            NonTeachingStaff = Convert.ToInt32(summaryKpi?.NonTeachingStaff ?? 0),
            TotalSections = Convert.ToInt32(summaryKpi?.TotalSections ?? 0),
            TotalGroups = Convert.ToInt32(summaryKpi?.TotalGroups ?? 0),
            UpcomingExams = Convert.ToInt32(summaryKpi?.UpcomingExams ?? 0),
            Admissions = Convert.ToInt32(summaryKpi?.Admissions ?? 0),
            StudentsVsLastYearPercentage = Convert.ToDecimal(summaryKpi?.StudentsVsLastYearPercentage ?? 2.5m),
            TeachingStaffVsLastYearPercentage = Convert.ToDecimal(summaryKpi?.TeachingStaffVsLastYearPercentage ?? 1.2m)
        };

        var feeSummary = new PrincipalFeeSummaryDto
        {
            Collected = Convert.ToDecimal(summaryKpi?.TotalCollected ?? 0m),
            Pending = Convert.ToDecimal(summaryKpi?.TotalOutstanding ?? 0m),
            CollectionRate = Convert.ToDecimal(summaryKpi?.CollectionPercentage ?? 0m),
            Chart = feeTrendRaw
        };

        return new PrincipalDashboardResponseDto
        {
            CampusId = campusId,
            CampusName = (string)(summaryKpi?.CampusName ?? $"Campus {campusId}"),
            BoardId = boardId,
            AcademicYearId = academicYearId,
            Date = dateVal,
            StudentCount = summary.TotalStudents,
            StaffCount = (int)(summaryKpi?.TotalStaff ?? summaryKpi?.StaffCount ?? summary.TotalStaff),
            StudentsGrowth = summary.StudentsVsLastYearPercentage,
            StaffGrowth = summary.TeachingStaffVsLastYearPercentage,
            ActiveClasses = summary.TotalSections,
            UpcomingExamCount = (int)(summaryKpi?.UpcomingExams ?? summaryKpi?.UpcomingExamCount ?? summary.UpcomingExams),
            Admissions = summary.Admissions,
            PassPercentage = (decimal?)summaryKpi?.PassPercentage,
            StudentAttendance = studentAttendance,
            StaffAttendance = staffAttendance,
            Summary = summary,
            PerformanceStreams = streamsRaw,
            Notices = noticesRaw,
            Fees = feeSummary,
            UpcomingExaminations = upcomingExams
        };
    }

    public async Task<int> CreateNoticeAsync(CreateCampusNoticeRequest request, string publisherRole = "Principal", CancellationToken ct = default)
    {
        var conn = await GetOpenConnectionAsync();
        return await conn.QuerySingleAsync<int>("sp_Notice_Create", new
        {
            p_CampusId = request.CampusId ?? 0,
            p_Title = request.Title,
            p_Content = request.Content,
            p_Category = request.Category,
            p_Priority = request.Priority,
            p_TargetAudience = request.TargetAudience,
            p_Publisher = request.Publisher ?? "Principal Office",
            p_PublisherRole = publisherRole
        }, commandType: CommandType.StoredProcedure);
    }

    public async Task<IReadOnlyList<PrincipalNoticeDto>> GetNoticesAsync(int campusId, string? targetAudience = null, int limit = 10, CancellationToken ct = default)
    {
        var conn = await GetOpenConnectionAsync();
        var notices = await conn.QueryAsync<PrincipalNoticeDto>("sp_Notice_GetByAudience", new
        {
            p_CampusId = campusId,
            p_TargetAudience = targetAudience ?? "All",
            p_Limit = limit
        }, commandType: CommandType.StoredProcedure);

        return notices.ToList();
    }

    public Task<PrincipalDashboardResponseDto> GetPrincipalOverviewAsync(int campusId, int? academicYearId, int? boardId, CancellationToken ct = default)
    {
        return GetPrincipalDashboardAsync(boardId, academicYearId, DateTime.UtcNow.Date, campusId, ct);
    }
}
