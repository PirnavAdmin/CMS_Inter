using System.Threading.Tasks;
using Asp.Versioning;
using CollegeManagement.API.DTOs.StaffAttendance.Requests;
using CollegeManagement.API.Filters;
using CollegeManagement.API.Helpers;
using CollegeManagement.API.Services.Interfaces;
using CollegeManagement.API.DTOs.Realtime;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Cors;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;

namespace CollegeManagement.API.Controllers.V1
{
    [ApiController]
    [ApiVersion("1.0")]
    [Route("api/v{version:apiVersion}/staff-attendance")]
    [Route("api/v1/staff-attendance")]
    [Authorize]
    [EnableCors("AllowFrontend")]
    [Produces("application/json")]
    public class LeaveManagementController : ControllerBase
    {
        private readonly ILeaveManagementService _service;
        private readonly IJwtTokenHelper _jwtTokenHelper;
        private readonly IStaffAttendanceService? _staffAttendanceService;
        private readonly INotificationService? _notificationService;
        private readonly IRealtimeEventService? _realtimeEventService;

        public LeaveManagementController(
            ILeaveManagementService service,
            IJwtTokenHelper jwtTokenHelper,
            INotificationService? notificationService = null,
            IStaffAttendanceService? staffAttendanceService = null,
            IRealtimeEventService? realtimeEventService = null)
        {
            _service = service;
            _jwtTokenHelper = jwtTokenHelper;
            _notificationService = notificationService;
            _staffAttendanceService = staffAttendanceService;
            _realtimeEventService = realtimeEventService;
        }

        private int GetCurrentUserId()
        {
            var userId = _jwtTokenHelper.GetUserId(User);
            if (!userId.HasValue || userId.Value <= 0)
            {
                throw new CollegeManagement.API.Exceptions.UnauthorizedException("User is not authenticated or user identifier claim is missing/invalid.");
            }
            return userId.Value;
        }

        private int? GetCurrentCampusId()
        {
            if (Request.Headers.TryGetValue("X-Campus-Id", out var headerVal) &&
                int.TryParse(headerVal.FirstOrDefault(), out int headerCampusId) && headerCampusId > 0)
            {
                return headerCampusId;
            }

            var campusClaim = User?.FindFirst("CampusId")?.Value ?? User?.FindFirst("campus_id")?.Value ?? User?.FindFirst("campusId")?.Value;
            if (!string.IsNullOrEmpty(campusClaim) && int.TryParse(campusClaim, out int cId) && cId > 0)
            {
                return cId;
            }
            return null;
        }

        private async Task<int?> TryResolveStaffIdAsync()
        {
            var staffId = _jwtTokenHelper.GetStaffId(User);
            if (staffId.HasValue && staffId.Value > 0)
            {
                return staffId.Value;
            }

            var userId = _jwtTokenHelper.GetUserId(User);
            if (userId.HasValue && userId.Value > 0 && _staffAttendanceService != null)
            {
                try
                {
                    var resolved = await _staffAttendanceService.ResolveStaffIdByUserIdAsync(userId.Value);
                    if (resolved > 0) return resolved;
                }
                catch
                {
                    return null;
                }
            }

            return null;
        }

        private async Task<int> ResolveStaffIdAsync()
        {
            var staffId = await TryResolveStaffIdAsync();
            if (staffId.HasValue && staffId.Value > 0)
            {
                return staffId.Value;
            }

            throw new CollegeManagement.API.Exceptions.UnauthorizedException("Logged in user is not associated with an active staff or faculty record.");
        }

        /// <summary>
        /// Retrieves personal leave history and balances for the logged-in staff member or admin.
        /// </summary>
        [HttpGet("leave/my-history")]
        [BypassPermission]
        [ProducesResponseType(StatusCodes.Status200OK)]
        [ProducesResponseType(StatusCodes.Status401Unauthorized)]
        public async Task<IActionResult> GetMyStaffLeaveHistory()
        {
            var staffId = await TryResolveStaffIdAsync();
            if (staffId.HasValue && staffId.Value > 0)
            {
                try
                {
                    var result = await _service.GetStaffLeaveHistoryAsync(staffId.Value);
                    return Ok(new { Status = true, Message = "Personal staff leave history retrieved successfully.", Data = result });
                }
                catch (CollegeManagement.API.Exceptions.NotFoundException) when (IsCurrentUserAdmin())
                {
                    // Fall through to empty admin history when linked staff record is absent
                }
            }

            if (IsCurrentUserAdmin())
            {
                return Ok(new
                {
                    Status = true,
                    Message = "No personal staff leave history found for this admin account.",
                    Data = new CollegeManagement.API.DTOs.StaffAttendance.Responses.StaffLeaveHistoryDto
                    {
                        StaffId = 0,
                        StaffName = User.Identity?.Name ?? "Admin",
                        StaffType = "Admin",
                        Balance = new CollegeManagement.API.DTOs.StaffAttendance.Responses.LeaveBalanceDto(),
                        History = new System.Collections.Generic.List<CollegeManagement.API.DTOs.StaffAttendance.Responses.StaffLeaveResponse>()
                    }
                });
            }

            throw new CollegeManagement.API.Exceptions.UnauthorizedException("Logged in user is not associated with an active staff or faculty record.");
        }

        /// <summary>
        /// Submits a staff leave application.
        /// </summary>
        [HttpPost("leave")]
        [BypassPermission]
        [ProducesResponseType(StatusCodes.Status200OK)]
        [ProducesResponseType(StatusCodes.Status401Unauthorized)]
        [ProducesResponseType(StatusCodes.Status400BadRequest)]
        public async Task<IActionResult> CreateStaffLeave([FromBody] CreateStaffLeaveRequest request)
        {
            var userId = GetCurrentUserId();
            if (!IsCurrentUserAdmin())
            {
                request.StaffId = await ResolveStaffIdAsync();
            }
            else if (request.StaffId <= 0)
            {
                try
                {
                    request.StaffId = await ResolveStaffIdAsync();
                }
                catch { }
            }
            var result = await _service.CreateStaffLeaveRequestAsync(request, userId);
            try
            {
                var staffName = User.Identity?.Name ?? $"Staff #{request.StaffId}";
                var campusId = GetCurrentCampusId();
                if (_notificationService != null) await _notificationService.SendToRolesAsync(new[] { "Admin", "Principal" }, campusId, "New Leave Request", $"{staffName} submitted a leave application from {request.StartDate:dd-MMM-yyyy} to {request.EndDate:dd-MMM-yyyy}.", "Leave", result?.StaffLeaveRequestId, $"/admin-dashboard/leave-management?tab=requests&view={result?.StaffLeaveRequestId}");

            }
            catch { }

            if (_realtimeEventService != null)
            {
                _ = _realtimeEventService.PublishDomainEventAsync(new DomainEventPayload
                {
                    Module = "Leave",
                    Action = "LeaveRequested",
                    CampusId = GetCurrentCampusId(),
                    EntityId = result?.StaffLeaveRequestId.ToString()
                });
            }

            return Ok(new { Status = true, Message = "Staff leave requested successfully.", Data = result });
        }

        /// <summary>
        /// Approves or rejects a staff leave request.
        /// </summary>
        [HttpPost("leave/{leaveRequestId}/action")]
        [Authorize]
        [ProducesResponseType(StatusCodes.Status200OK)]
        [ProducesResponseType(StatusCodes.Status401Unauthorized)]
        [ProducesResponseType(StatusCodes.Status403Forbidden)]
        [ProducesResponseType(StatusCodes.Status409Conflict)]
        [ProducesResponseType(StatusCodes.Status404NotFound)]
        public async Task<IActionResult> ActionStaffLeave(int leaveRequestId, [FromBody] StaffLeaveActionRequest request)
        {
            var userId = GetCurrentUserId();
            var isPrivileged = IsCurrentUserAdmin() || User.IsInRole("HOD");

            if (!isPrivileged)
            {
                var callerStaffId = _jwtTokenHelper.GetStaffId(User) ?? await ResolveStaffIdAsync();
                var leaveDetails = await _service.GetStaffLeaveDetailsAsync(leaveRequestId);
                if (leaveDetails == null)
                {
                    return NotFound(new { Status = false, Message = $"Staff leave request with ID {leaveRequestId} not found." });
                }

                if (leaveDetails.StaffId != callerStaffId)
                {
                    return StatusCode(StatusCodes.Status403Forbidden, new { Status = false, Message = "You are not authorized to modify another staff member's leave request." });
                }

                if (request.Status != CollegeManagement.API.Enums.LeaveStatus.Cancelled && request.Status != CollegeManagement.API.Enums.LeaveStatus.Rejected)
                {
                    return StatusCode(StatusCodes.Status403Forbidden, new { Status = false, Message = "Staff members can only cancel their own pending leave requests." });
                }
            }

            var result = await _service.ActionStaffLeaveRequestAsync(leaveRequestId, request, userId);
            try
            {
                var approverName = User.Identity?.Name ?? (isPrivileged ? "Admin" : "Staff");
                if (result != null && result.StaffId > 0)
                {
                    if (_notificationService != null) await _notificationService.SendToStaffAsync(result.StaffId, $"Leave Application {request.Status}", $"Your leave request has been {request.Status.ToString().ToUpper()} by {approverName}. {(string.IsNullOrWhiteSpace(request.RejectionReason) ? "" : $"Reason: {request.RejectionReason}")}", "Leave", leaveRequestId, $"/faculty-dashboard/leave?leaveId={leaveRequestId}");
                }
            }
            catch { }

            if (_realtimeEventService != null)
            {
                _ = _realtimeEventService.PublishDomainEventAsync(new DomainEventPayload
                {
                    Module = "Leave",
                    Action = $"Leave{request.Status}",
                    CampusId = GetCurrentCampusId(),
                    EntityId = leaveRequestId.ToString()
                });
            }

            return Ok(new { Status = true, Message = $"Staff leave {request.Status} successfully.", Data = result });
        }

        /// <summary>
        /// Retrieves staff leave requests with filters for status, department, and staff.
        /// </summary>
        [HttpGet("leave")]
        [BypassPermission]
        [ProducesResponseType(StatusCodes.Status200OK)]
        [ProducesResponseType(StatusCodes.Status401Unauthorized)]
        public async Task<IActionResult> GetStaffLeaves(
            [FromQuery] int? campusId,
            [FromQuery] int? staffId,
            [FromQuery] int? departmentId,
            [FromQuery] CollegeManagement.API.Enums.LeaveStatus? status)
        {
            if (!IsCurrentUserAdmin() && !User.IsInRole("HOD"))
            {
                var callerStaffId = _jwtTokenHelper.GetStaffId(User) ?? await ResolveStaffIdAsync();
                staffId = callerStaffId;
            }

            var effectiveCampusId = campusId ?? GetCurrentCampusId();
            var result = await _service.GetStaffLeaveRequestsAsync(effectiveCampusId, staffId, departmentId, status);
            return Ok(new { Status = true, Message = "Staff leaves retrieved successfully.", Data = result });
        }

        /// <summary>
        /// Retrieves single staff leave request details and current balance.
        /// </summary>
        [HttpGet("leave/{leaveRequestId}")]
        [RequirePermission("staff-leave-management")]
        [ProducesResponseType(StatusCodes.Status200OK)]
        [ProducesResponseType(StatusCodes.Status401Unauthorized)]
        [ProducesResponseType(StatusCodes.Status404NotFound)]
        public async Task<IActionResult> GetStaffLeaveDetails(int leaveRequestId)
        {
            var result = await _service.GetStaffLeaveDetailsAsync(leaveRequestId);
            if (result == null)
            {
                return NotFound(new { Status = false, Message = "Staff leave details not found." });
            }

            if (!IsCurrentUserAdmin() && !User.IsInRole("HOD"))
            {
                var callerStaffId = await ResolveStaffIdAsync();
                if (result.StaffId != callerStaffId)
                {
                    return StatusCode(StatusCodes.Status403Forbidden, new { Status = false, Message = "You are not authorized to view leave details for other staff members." });
                }
            }

            return Ok(new { Status = true, Message = "Staff leave details retrieved successfully.", Data = result });
        }

        /// <summary>
        /// Retrieves leave history summary table for all staff for active academic year.
        /// </summary>
        [HttpGet("leave/history")]
        [Authorize(Roles = "Admin,Super Admin,Principal,HOD")]
        [ProducesResponseType(StatusCodes.Status200OK)]
        [ProducesResponseType(StatusCodes.Status401Unauthorized)]
        public async Task<IActionResult> GetStaffLeaveHistorySummary(
            [FromQuery] int? campusId,
            [FromQuery] int? departmentId,
            [FromQuery] string? staffType)
        {
            var effectiveCampusId = campusId ?? GetCurrentCampusId();
            var result = await _service.GetStaffLeaveHistorySummaryAsync(effectiveCampusId, departmentId, staffType);
            return Ok(new { Status = true, Message = "Staff leave history summary retrieved successfully.", Data = result });
        }

        /// <summary>
        /// Retrieves individual staff member leave history.
        /// </summary>
        [HttpGet("leave/history/staff/{staffId}")]
        [BypassPermission]
        [ProducesResponseType(StatusCodes.Status200OK)]
        [ProducesResponseType(StatusCodes.Status401Unauthorized)]
        [ProducesResponseType(StatusCodes.Status404NotFound)]
        public async Task<IActionResult> GetStaffLeaveHistory(int staffId)
        {
            if (!IsCurrentUserAdmin() && !User.IsInRole("HOD"))
            {
                var callerStaffId = _jwtTokenHelper.GetStaffId(User) ?? await ResolveStaffIdAsync();
                if (staffId != callerStaffId)
                {
                    return StatusCode(StatusCodes.Status403Forbidden, new { Status = false, Message = "You are not authorized to view leave history for other staff members." });
                }
            }

            var result = await _service.GetStaffLeaveHistoryAsync(staffId);
            return Ok(new { Status = true, Message = "Staff leave history retrieved successfully.", Data = result });
        }

        private bool IsCurrentUserAdmin() => User.IsInRole("Admin") || User.IsInRole("College Admin") || User.IsInRole("Super Admin") || User.IsInRole("Principal");
    }
}
