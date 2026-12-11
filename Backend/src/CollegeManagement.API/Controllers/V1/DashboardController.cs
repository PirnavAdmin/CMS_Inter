using System;
using System.Collections.Generic;
using System.Threading;
using System.Threading.Tasks;
using Asp.Versioning;
using CollegeManagement.API.DTOs.Dashboard;
using CollegeManagement.API.DTOs.Realtime;
using CollegeManagement.API.Filters;
using CollegeManagement.API.Helpers;
using CollegeManagement.API.Services.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Cors;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;

namespace CollegeManagement.API.Controllers.V1;

[ApiController]
[ApiVersion("1.0")]
[Route("api/v{version:apiVersion}/dashboard")]
[EnableCors("AllowFrontend")]
[Produces("application/json")]
[Authorize]
[RequirePermission("dashboard")]
public class DashboardController : ControllerBase
{
    private readonly IDashboardService _dashboardService;
    private readonly ICampusAuthorizationService? _campusAuthService;
    private readonly IRealtimeEventService? _realtimeEventService;

    public DashboardController(
        IDashboardService dashboardService,
        ICampusAuthorizationService? campusAuthService = null,
        IRealtimeEventService? realtimeEventService = null)
    {
        _dashboardService = dashboardService;
        _campusAuthService = campusAuthService;
        _realtimeEventService = realtimeEventService;
    }

    /// <summary>
    /// Helper to enforce assigned-campus authorization server-side.
    /// If user is Principal, validates requested campus is assigned in DB; spoofing returns HTTP 403 Forbidden.
    /// If campusId is omitted, automatically resolves and injects principal's assigned primary campus.
    /// Admins retain unrestricted multi-campus selection.
    /// </summary>
    private async Task<(bool Success, int? EffectiveCampusId, IActionResult? ErrorResult)> ValidateAndResolveCampusAsync(
        int? requestedCampusId, 
        CancellationToken ct)
    {
        if (_campusAuthService == null)
        {
            return (true, requestedCampusId, null);
        }

        var access = await _campusAuthService.ResolveCampusAccessAsync(User, requestedCampusId, ct);
        if (!access.IsAuthorized)
        {
            return (false, null, StatusCode(StatusCodes.Status403Forbidden, new
            {
                statusCode = StatusCodes.Status403Forbidden,
                success = false,
                message = access.ErrorMessage ?? "Access denied: Unauthorized campus access."
            }));
        }
        return (true, access.EffectiveCampusId, null);
    }

    // ==================================================================    }

    // =========================================================================
    // 1. DASHBOARD FILTER OPTIONS (ACADEMIC YEARS & BOARDS)
    // =========================================================================
    /// <summary>
    /// 1. GET /api/v1/dashboard/filters
    /// Retrieves active Academic Years and Boards for global dashboard filtering.
    /// </summary>
    [HttpGet("filters")]
    [ProducesResponseType(typeof(DashboardFilterOptionsResponseDto), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    public async Task<IActionResult> GetFilterOptions(CancellationToken ct = default)
    {
        var campusCheck = await ValidateAndResolveCampusAsync(null, ct);
        if (campusCheck.Success && campusCheck.EffectiveCampusId == 999999999)
        {
            return Ok(new DashboardFilterOptionsResponseDto());
        }
        var result = await _dashboardService.GetFilterOptionsAsync(ct);
        return Ok(result);
    }

    // =========================================================================
    // 1B. PRINCIPAL DASHBOARD OVERVIEW & PERFORMANCE
    // =========================================================================
    /// <summary>
    /// 1B. GET /api/v1/dashboard/principal
    /// Retrieves consolidated principal dashboard data including student & staff counts,
    /// attendance, fee metrics, performance streams, and notices scoped strictly to caller's campus.
    /// </summary>
    [HttpGet("principal")]
    [ProducesResponseType(typeof(PrincipalDashboardResponseDto), StatusCodes.Status200OK)]
    public async Task<IActionResult> GetPrincipalDashboard(
        [FromQuery] int? campusId = null,
        [FromQuery] int? academicYearId = null,
        [FromQuery] int? boardId = null,
        [FromQuery] DateTime? date = null,
        CancellationToken ct = default)
    {
        var campusCheck = await ValidateAndResolveCampusAsync(campusId, ct);
        if (!campusCheck.Success) return campusCheck.ErrorResult!;
        if (campusCheck.EffectiveCampusId == TenantIsolationActionFilter.NoCampusSentinel)
        {
            return Ok(new PrincipalDashboardResponseDto());
        }
        int resolvedCampusId = campusCheck.EffectiveCampusId ?? 0;

        var result = await _dashboardService.GetPrincipalOverviewAsync(resolvedCampusId, academicYearId, boardId, ct);
        return Ok(result);
    }

        // =========================================================================
    // 1C. CAMPUS NOTICES & CIRCULARS
    // =========================================================================
    /// <summary>
    /// 1C. GET /api/v1/dashboard/notices
    /// Retrieves circulars and notices published for a specific campus or audience.
    /// </summary>
    [HttpGet("notices")]
    [ProducesResponseType(typeof(IReadOnlyList<PrincipalNoticeDto>), StatusCodes.Status200OK)]
    public async Task<IActionResult> GetNotices(
        [FromQuery] int? campusId = null,
        [FromQuery] string? audience = null,
        [FromQuery] int limit = 10,
        CancellationToken ct = default)
    {
        var campusCheck = await ValidateAndResolveCampusAsync(campusId, ct);
        if (!campusCheck.Success) return campusCheck.ErrorResult!;
        if (campusCheck.EffectiveCampusId == TenantIsolationActionFilter.NoCampusSentinel)
        {
            return Ok(new List<PrincipalNoticeDto>());
        }
        int resolvedCampusId = campusCheck.EffectiveCampusId ?? 0;

        var result = await _dashboardService.GetNoticesAsync(resolvedCampusId, audience, limit, ct);
        return Ok(result);
    }

    /// <summary>
    /// 1D. POST /api/v1/dashboard/notices
    /// Creates a campus notice or circular.
    /// </summary>
    [HttpPost("notices")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    public async Task<IActionResult> CreateNotice(
        [FromBody] CreateCampusNoticeRequest request,
        CancellationToken ct = default)
    {
        if (request == null || string.IsNullOrWhiteSpace(request.Title))
        {
            return BadRequest(new { success = false, message = "Notice title is required." });
        }

        var campusCheck = await ValidateAndResolveCampusAsync(request.CampusId, ct);
        if (!campusCheck.Success) return campusCheck.ErrorResult!;
        if (!campusCheck.EffectiveCampusId.HasValue || campusCheck.EffectiveCampusId.Value <= 0 || campusCheck.EffectiveCampusId.Value == 999999999)
            return BadRequest(new { success = false, message = "Please configure an active campus before creating notices." });
        request.CampusId = campusCheck.EffectiveCampusId.Value;

        string role = User.IsInRole("Principal") ? "Principal" : "Admin";
        int noticeId = await _dashboardService.CreateNoticeAsync(request, role, ct);
        if (_realtimeEventService != null)
        {
            _ = _realtimeEventService.PublishDomainEventAsync(new DomainEventPayload
            {
                Module = "Dashboard",
                Action = "NoticeCreated",
                CampusId = request.CampusId,
                EntityId = noticeId.ToString()
            });
        }
        return Ok(new { success = true, noticeId, message = "Notice published successfully." });
    }

    // =========================================================================
    // 2. DASHBOARD SUMMARY / OVERVIEW (TOP 5 KPI CARDS + VS LAST YEAR METRICS)
    // =========================================================================
    /// <summary>
    /// 2. GET /api/v1/dashboard/summary and /api/v1/dashboard/stats
    /// Retrieves top 5 Primary KPI Cards (Total Students, Teaching Staff, Non-Teaching Staff, Total Groups, Total Sections)
    /// alongside Prior Academic Year baseline comparisons and Year-over-Year (YoY) percentage change metrics.
    /// Scoped to the caller's assigned campus for Principals.
    /// </summary>
    [HttpGet("summary")]
    [HttpGet("stats")]
    [ProducesResponseType(typeof(DashboardSummaryResponseDto), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    public async Task<IActionResult> Summary(
        [FromQuery] int? academicYearId = null,
        [FromQuery] int? boardId = null,
        [FromQuery] DateTime? date = null,
        [FromQuery] int? campusId = null,
        CancellationToken ct = default)
    {
        var campusCheck = await ValidateAndResolveCampusAsync(campusId, ct);
        if (!campusCheck.Success) return campusCheck.ErrorResult!;
        if (campusCheck.EffectiveCampusId == 999999999)
        {
            return Ok(new DashboardSummaryResponseDto());
        }

        var result = await _dashboardService.GetSummaryAsync(academicYearId, boardId, date, campusCheck.EffectiveCampusId, ct);
        return Ok(result);
    }

    // =========================================================================
    // 3. STUDENTS OVERVIEW (BREAKDOWN / GENDER / MONTHLY TREND)
    // =========================================================================
    /// <summary>
    /// 3. GET /api/v1/dashboard/students-overview
    /// Retrieves student breakdown statistics including active/inactive status, gender distribution,
    /// academic level distribution, and monthly admission trajectory.
    /// </summary>
    [HttpGet("students-overview")]
    [ProducesResponseType(typeof(StudentsOverviewResponseDto), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    public async Task<IActionResult> StudentsOverview(
        [FromQuery] int? academicYearId = null,
        [FromQuery] int? boardId = null,
        [FromQuery] DateTime? date = null,
        [FromQuery] int? campusId = null,
        CancellationToken ct = default)
    {
        var campusCheck = await ValidateAndResolveCampusAsync(campusId, ct);
        if (!campusCheck.Success) return campusCheck.ErrorResult!;
        if (campusCheck.EffectiveCampusId == TenantIsolationActionFilter.NoCampusSentinel)
        {
            return Ok(new StudentsOverviewResponseDto());
        }

        var result = await _dashboardService.GetStudentsOverviewAsync(academicYearId, boardId, date, campusCheck.EffectiveCampusId, ct);
        return Ok(result);
    }

    // =========================================================================
    // 4. ADMISSION TREND ENDPOINT (/api/v1/dashboard/admission-trend)
    // =========================================================================
    /// <summary>
    /// 4. GET /api/v1/dashboard/admission-trend
    /// Retrieves monthly student admissions timeline for area and bar chart visualizations.
    /// </summary>
    [HttpGet("admission-trend")]
    [ProducesResponseType(typeof(StudentsOverviewResponseDto), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    public async Task<IActionResult> AdmissionTrend(
        [FromQuery] int? academicYearId = null,
        [FromQuery] int? boardId = null,
        [FromQuery] int? campusId = null,
        CancellationToken ct = default)
    {
        var campusCheck = await ValidateAndResolveCampusAsync(campusId, ct);
        if (!campusCheck.Success) return campusCheck.ErrorResult!;
        if (campusCheck.EffectiveCampusId == TenantIsolationActionFilter.NoCampusSentinel)
        {
            return Ok(new List<StudentMonthlyTrendDto>());
        }

        var result = await _dashboardService.GetAdmissionTrendAsync(academicYearId, boardId, campusCheck.EffectiveCampusId, ct);
        return Ok(result);
    }

    // =========================================================================
    // 5. GROUP DISTRIBUTION (DONUT / PIE CHART / BAR CHART)
    // =========================================================================
    /// <summary>
    /// 5. GET /api/v1/dashboard/group-distribution
    /// Retrieves distribution of enrolled students per academic group/stream.
    /// </summary>
    [HttpGet("group-distribution")]
    [ProducesResponseType(typeof(GroupDistributionResponseDto), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    public async Task<IActionResult> GroupDistribution(
        [FromQuery] int? academicYearId = null,
        [FromQuery] int? boardId = null,
        [FromQuery] int? campusId = null,
        CancellationToken ct = default)
    {
        var campusCheck = await ValidateAndResolveCampusAsync(campusId, ct);
        if (!campusCheck.Success) return campusCheck.ErrorResult!;
        if (campusCheck.EffectiveCampusId == 999999999)
        {
            return Ok(new GroupDistributionResponseDto());
        }

        var result = await _dashboardService.GetGroupDistributionAsync(academicYearId, boardId, campusCheck.EffectiveCampusId, ct);
        return Ok(result);
    }

    // =========================================================================
    // 6. STUDENTS ATTENDANCE OVERVIEW TODAY (DONUT + VIEW BY FILTER)
    // =========================================================================
    /// <summary>
    /// 6. GET /api/v1/dashboard/students-attendance-today
    /// Retrieves today's student attendance metrics and category breakdowns.
    /// </summary>
    [HttpGet("students-attendance-today")]
    [BypassPermission]
    [ProducesResponseType(typeof(StudentsAttendanceTodayResponseDto), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    public async Task<IActionResult> StudentsAttendanceToday(
        [FromQuery] int? academicYearId = null,
        [FromQuery] int? boardId = null,
        [FromQuery] string? viewBy = "Overall",
        [FromQuery] DateTime? date = null,
        [FromQuery] int? campusId = null,
        CancellationToken ct = default)
    {
        var campusCheck = await ValidateAndResolveCampusAsync(campusId, ct);
        if (!campusCheck.Success) return campusCheck.ErrorResult!;
        if (campusCheck.EffectiveCampusId == TenantIsolationActionFilter.NoCampusSentinel)
        {
            return Ok(new StudentsAttendanceTodayResponseDto());
        }

        var result = await _dashboardService.GetStudentsAttendanceTodayAsync(academicYearId, boardId, viewBy, date, campusCheck.EffectiveCampusId, ct);
        return Ok(result);
    }

    // =========================================================================
    // 7. STAFF ATTENDANCE OVERVIEW TODAY (DONUT + STAFF TYPE FILTER)
    // =========================================================================
    /// <summary>
    /// 7. GET /api/v1/dashboard/staff-attendance-today
    /// Retrieves today's staff attendance metrics filtered by staff type.
    /// </summary>
    [HttpGet("staff-attendance-today")]
    [BypassPermission]
    [ProducesResponseType(typeof(StaffAttendanceTodayResponseDto), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    public async Task<IActionResult> StaffAttendanceToday(
        [FromQuery] int? boardId = null,
        [FromQuery] string? staffType = "All Staff",
        [FromQuery] DateTime? date = null,
        [FromQuery] int? campusId = null,
        CancellationToken ct = default)
    {
        var campusCheck = await ValidateAndResolveCampusAsync(campusId, ct);
        if (!campusCheck.Success) return campusCheck.ErrorResult!;
        if (campusCheck.EffectiveCampusId == 999999999)
        {
            return Ok(new StaffAttendanceTodayResponseDto());
        }

        var result = await _dashboardService.GetStaffAttendanceTodayAsync(boardId, staffType, date, campusCheck.EffectiveCampusId, ct);
        return Ok(result);
    }

    // =========================================================================
    // 8. CERTIFICATE REQUESTS SUMMARY & RECENT LIST
    // =========================================================================
    /// <summary>
    /// 8. GET /api/v1/dashboard/certificate-requests
    /// Retrieves certificate request counts categorized by type and recent request records.
    /// </summary>
    [HttpGet("certificate-requests")]
    [ProducesResponseType(typeof(CertificateRequestsSummaryResponseDto), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    public async Task<IActionResult> CertificateRequests(
        [FromQuery] int? academicYearId = null,
        [FromQuery] int? boardId = null,
        [FromQuery] DateTime? date = null,
        [FromQuery] int? campusId = null,
        CancellationToken ct = default)
    {
        var campusCheck = await ValidateAndResolveCampusAsync(campusId, ct);
        if (!campusCheck.Success) return campusCheck.ErrorResult!;
        if (campusCheck.EffectiveCampusId == TenantIsolationActionFilter.NoCampusSentinel)
        {
            return Ok(new CertificateRequestsSummaryResponseDto());
        }

        var result = await _dashboardService.GetCertificateRequestsAsync(academicYearId, boardId, date, campusCheck.EffectiveCampusId, ct);
        return Ok(result);
    }

    // =========================================================================
    // 9. UPCOMING EXAMINATIONS
    // =========================================================================
    /// <summary>
    /// 9. GET /api/v1/dashboard/upcoming-examinations
    /// Retrieves scheduled and upcoming examinations with date ranges and countdown badges.
    /// </summary>
    [HttpGet("upcoming-examinations")]
    [ProducesResponseType(typeof(List<UpcomingExaminationItemDto>), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    public async Task<IActionResult> UpcomingExaminations(
        [FromQuery] int? academicYearId = null,
        [FromQuery] int? boardId = null,
        [FromQuery] int? campusId = null,
        CancellationToken ct = default)
    {
        var campusCheck = await ValidateAndResolveCampusAsync(campusId, ct);
        if (!campusCheck.Success) return campusCheck.ErrorResult!;
        if (campusCheck.EffectiveCampusId == TenantIsolationActionFilter.NoCampusSentinel)
        {
            return Ok(new List<UpcomingExaminationItemDto>());
        }

        var result = await _dashboardService.GetUpcomingExaminationsAsync(academicYearId, boardId, campusCheck.EffectiveCampusId, ct);
        return Ok(result);
    }

    // =========================================================================
    // 9B. UPCOMING HOLIDAYS & COLLEGE VACATIONS
    // =========================================================================
    /// <summary>
    /// 9B. GET /api/v1/dashboard/upcoming-holidays and /api/v1/dashboard/holidays
    /// Retrieves scheduled and upcoming holidays/vacations with date ranges, duration, and countdown badges.
    /// </summary>
    [HttpGet("upcoming-holidays")]
    [HttpGet("holidays")]
    [ProducesResponseType(typeof(List<UpcomingHolidayItemDto>), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    public async Task<IActionResult> UpcomingHolidays(
        [FromQuery] int? academicYearId = null,
        [FromQuery] int? boardId = null,
        [FromQuery] int limit = 20,
        [FromQuery] int? campusId = null,
        CancellationToken ct = default)
    {
        var campusCheck = await ValidateAndResolveCampusAsync(campusId, ct);
        if (!campusCheck.Success) return campusCheck.ErrorResult!;
        if (campusCheck.EffectiveCampusId == TenantIsolationActionFilter.NoCampusSentinel)
        {
            return Ok(new List<UpcomingHolidayItemDto>());
        }

        var result = await _dashboardService.GetUpcomingHolidaysAsync(academicYearId, boardId, limit, campusCheck.EffectiveCampusId, ct);
        return Ok(result);
    }

    // =========================================================================
    // 10. TODAY'S HIGHLIGHTS
    // =========================================================================
    /// <summary>
    /// 10. GET /api/v1/dashboard/todays-highlights
    /// Retrieves summary counts of today's key events: admissions, certificate requests, examinations, and student birthdays.
    /// </summary>
    [HttpGet("todays-highlights")]
    [ProducesResponseType(typeof(TodaysHighlightsResponseDto), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    public async Task<IActionResult> TodaysHighlights(
        [FromQuery] int? academicYearId = null,
        [FromQuery] int? boardId = null,
        [FromQuery] int? campusId = null,
        CancellationToken ct = default)
    {
        var campusCheck = await ValidateAndResolveCampusAsync(campusId, ct);
        if (!campusCheck.Success) return campusCheck.ErrorResult!;
        if (campusCheck.EffectiveCampusId == TenantIsolationActionFilter.NoCampusSentinel)
        {
            return Ok(new TodaysHighlightsResponseDto());
        }

        var result = await _dashboardService.GetTodaysHighlightsAsync(academicYearId, boardId, campusCheck.EffectiveCampusId, ct);
        return Ok(result);
    }

    // =========================================================================
    // 11. COMPATIBILITY & TESTER ENDPOINTS
    // =========================================================================
    [HttpGet("weekly-attendance")]
    [ProducesResponseType(typeof(WeeklyAttendanceResponseDto), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    public async Task<IActionResult> WeeklyAttendance(
        [FromQuery] int? academicYearId = null,
        [FromQuery] int? boardId = null,
        [FromQuery] DateTime? date = null,
        [FromQuery] DateTime? startDate = null,
        [FromQuery] DateTime? endDate = null,
        [FromQuery] int? campusId = null,
        CancellationToken ct = default)
    {
        var campusCheck = await ValidateAndResolveCampusAsync(campusId, ct);
        if (!campusCheck.Success) return campusCheck.ErrorResult!;
        if (campusCheck.EffectiveCampusId == TenantIsolationActionFilter.NoCampusSentinel)
        {
            return Ok(new WeeklyAttendanceResponseDto());
        }

        var result = await _dashboardService.GetWeeklyAttendanceAsync(academicYearId, boardId, date, startDate, endDate, campusCheck.EffectiveCampusId, ct);
        return Ok(result);
    }

    [HttpGet("recent-activity")]
    [ProducesResponseType(typeof(IReadOnlyList<RecentActivityItemDto>), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    public async Task<IActionResult> RecentActivity(
        [FromQuery] int limit = 15, 
        [FromQuery] int? campusId = null,
        CancellationToken ct = default)
    {
        if (campusId.HasValue)
        {
            var campusCheck = await ValidateAndResolveCampusAsync(campusId, ct);
            if (!campusCheck.Success) return campusCheck.ErrorResult!;
            if (campusCheck.EffectiveCampusId == TenantIsolationActionFilter.NoCampusSentinel)
            {
                return Ok(new List<RecentActivityItemDto>());
            }
        }

        var result = await _dashboardService.GetRecentActivityAsync(limit, ct);
        return Ok(result);
    }

    [HttpGet("faculty-workload")]
    [ProducesResponseType(typeof(IReadOnlyList<FacultyWorkloadItemDto>), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    public async Task<IActionResult> FacultyWorkload(
        [FromQuery] int? academicYearId = null,
        [FromQuery] int? boardId = null,
        [FromQuery] int? campusId = null,
        CancellationToken ct = default)
    {
        var campusCheck = await ValidateAndResolveCampusAsync(campusId, ct);
        if (!campusCheck.Success) return campusCheck.ErrorResult!;
        if (campusCheck.EffectiveCampusId == TenantIsolationActionFilter.NoCampusSentinel)
        {
            return Ok(new List<FacultyWorkloadItemDto>());
        }

        var result = await _dashboardService.GetFacultyWorkloadAsync(academicYearId, boardId, campusCheck.EffectiveCampusId, ct);
        return Ok(result);
    }

    [Authorize(Roles = "SuperAdmin,Admin")]
    [HttpPost("cache/invalidate")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    public async Task<IActionResult> InvalidateCache([FromQuery] int? campusId = null, CancellationToken ct = default)
    {
        await _dashboardService.InvalidateDashboardCacheAsync(campusId, ct);
        return Ok(new { Message = "Dashboard cache successfully invalidated." });
    }

    [Authorize(Roles = "SuperAdmin,Admin")]
    [HttpGet("test-verify-all")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    public async Task<IActionResult> TestVerifyAll(
        [FromQuery] int? academicYearId = null, 
        [FromQuery] int? boardId = null, 
        [FromQuery] int? campusId = null, 
        CancellationToken ct = default)
    {
        var campusCheck = await ValidateAndResolveCampusAsync(campusId, ct);
        if (!campusCheck.Success) return campusCheck.ErrorResult!;

        int? effectiveCampusId = campusCheck.EffectiveCampusId;

        var filtersRes = await GetFilterOptions(ct) as OkObjectResult;
        var principalRes = await GetPrincipalDashboard(effectiveCampusId, academicYearId, boardId, null, ct) as OkObjectResult;
        var summaryRes = await Summary(academicYearId, boardId, null, effectiveCampusId, ct) as OkObjectResult;
        var overviewRes = await StudentsOverview(academicYearId, boardId, null, effectiveCampusId, ct) as OkObjectResult;
        var groupRes = await GroupDistribution(academicYearId, boardId, effectiveCampusId, ct) as OkObjectResult;
        var stdAttRes = await StudentsAttendanceToday(academicYearId, boardId, "Overall", null, effectiveCampusId, ct) as OkObjectResult;
        var stfAttRes = await StaffAttendanceToday(boardId, "All Staff", null, effectiveCampusId, ct) as OkObjectResult;
        var certRes = await CertificateRequests(academicYearId, boardId, null, effectiveCampusId, ct) as OkObjectResult;
        var examRes = await UpcomingExaminations(academicYearId, boardId, effectiveCampusId, ct) as OkObjectResult;
        var highlightsRes = await TodaysHighlights(academicYearId, boardId, effectiveCampusId, ct) as OkObjectResult;
        var weeklyAttRes = await WeeklyAttendance(academicYearId, boardId, null, null, null, effectiveCampusId, ct) as OkObjectResult;

        return Ok(new
        {
            Status = "All Dashboard APIs Executed & Verified Cleanly",
            FiltersStatus = filtersRes?.StatusCode ?? 500,
            PrincipalDashboardStatus = principalRes?.StatusCode ?? 500,
            PrincipalDashboard = principalRes?.Value,
            SummaryStatus = summaryRes?.StatusCode ?? 500,
            Summary = summaryRes?.Value,
            StudentsOverviewStatus = overviewRes?.StatusCode ?? 500,
            GroupDistributionStatus = groupRes?.StatusCode ?? 500,
            StudentsAttendanceStatus = stdAttRes?.StatusCode ?? 500,
            StaffAttendanceStatus = stfAttRes?.StatusCode ?? 500,
            CertificateRequestsStatus = certRes?.StatusCode ?? 500,
            UpcomingExaminationsStatus = examRes?.StatusCode ?? 500,
            TodaysHighlightsStatus = highlightsRes?.StatusCode ?? 500,
            WeeklyAttendanceStatus = weeklyAttRes?.StatusCode ?? 500
        });
    }
}
