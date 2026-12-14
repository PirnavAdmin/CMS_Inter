using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using Asp.Versioning;
using CollegeManagement.API.DTOs.Board.Requests;
using CollegeManagement.API.DTOs.Staff;
using CollegeManagement.API.Models.Staff;
using CollegeManagement.API.Filters;
using CollegeManagement.API.Services.Interfaces;
using CollegeManagement.API.DTOs.Realtime;
using CollegeManagement.API.Repositories.Interfaces;
using CollegeManagement.API.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Cors;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;

namespace CollegeManagement.API.Controllers.V1
{
    [ApiController]
    [ApiVersion("1.0")]
    [Route("api/v{version:apiVersion}/staff")]
    [EnableCors("AllowFrontend")]
    [Authorize]
    [RequirePermission("staff-management")]
    [Produces("application/json")]
    public class StaffController : ControllerBase
    {
        private readonly IStaffService _staffService;
        private readonly IStaffRepository _staffRepository;
        private readonly IBoardRepository _boardRepository;
        private readonly IDepartmentRepository _departmentRepository;
        private readonly IDesignationRepository _designationRepository;
        private readonly IRealtimeEventService? _realtimeEventService;

        public StaffController(
            IStaffService staffService,
            IStaffRepository staffRepository,
            IBoardRepository boardRepository,
            IDepartmentRepository departmentRepository,
            IDesignationRepository designationRepository,
            IRealtimeEventService? realtimeEventService = null)
        {
            _staffService = staffService;
            _staffRepository = staffRepository;
            _boardRepository = boardRepository;
            _departmentRepository = departmentRepository;
            _designationRepository = designationRepository;
            _realtimeEventService = realtimeEventService;
        }

        private bool IsAdminOrPrincipal()
        {
            return User.IsInRole("Admin") || User.IsInRole("Super Admin") || User.IsInRole("Principal");
        }

        private (int? CampusId, int? CollegeId) ResolveTenantScope(int? campusId = null, int? collegeId = null)
        {
            if (!campusId.HasValue || campusId <= 0)
            {
                if (Request.Headers.TryGetValue("X-Campus-Id", out var cHeader) && int.TryParse(cHeader, out int cId) && cId > 0)
                {
                    campusId = cId;
                }
                else
                {
                    var campusClaim = User.Claims.FirstOrDefault(c => c.Type == "CampusId" || c.Type == "campus_id" || c.Type == "campusId");
                    if (campusClaim != null && int.TryParse(campusClaim.Value, out int claimCampusId) && claimCampusId > 0)
                    {
                        campusId = claimCampusId;
                    }
                }
            }

            bool isSuperAdmin = User.IsInRole("Super Admin") || User.IsInRole("SuperAdmin");
            if (!isSuperAdmin)
            {
                var collegeClaim = User.Claims.FirstOrDefault(c => c.Type == "CollegeId" || c.Type == "college_id" || c.Type == "collegeId");
                if (collegeClaim != null && int.TryParse(collegeClaim.Value, out int claimCollegeId) && claimCollegeId > 0)
                {
                    collegeId = claimCollegeId;
                }
            }

            if (!collegeId.HasValue || collegeId <= 0)
            {
                if (Request.Headers.TryGetValue("X-College-Id", out var colHeader) && int.TryParse(colHeader, out int colId) && colId > 0)
                {
                    collegeId = colId;
                }
                else
                {
                    var collegeClaim = User.Claims.FirstOrDefault(c => c.Type == "CollegeId" || c.Type == "college_id" || c.Type == "collegeId");
                    if (collegeClaim != null && int.TryParse(collegeClaim.Value, out int claimCollegeId) && claimCollegeId > 0)
                    {
                        collegeId = claimCollegeId;
                    }
                }
            }

            return (campusId, collegeId);
        }

        private int? GetCallerStaffId()
        {
            var staffClaim = User.Claims.FirstOrDefault(c => c.Type == "StaffId" || c.Type == "staff_id" || c.Type == "staffId")?.Value;
            if (int.TryParse(staffClaim, out int sId) && sId > 0) return sId;

            // Fallback 1: Resolve by Email claim
            var emailClaim = User.Claims.FirstOrDefault(c => c.Type == System.Security.Claims.ClaimTypes.Email || c.Type == "email")?.Value;
            if (!string.IsNullOrWhiteSpace(emailClaim))
            {
                var staff = _staffRepository.GetByEmailAsync(emailClaim.Trim()).GetAwaiter().GetResult();
                if (staff != null && staff.Id > 0) return staff.Id;
            }

            // Fallback 2: Resolve by UserId claim
            var userIdClaim = User.Claims.FirstOrDefault(c => c.Type == "UserId" || c.Type == System.Security.Claims.ClaimTypes.NameIdentifier)?.Value;
            if (int.TryParse(userIdClaim, out int uid) && uid > 0)
            {
                var userRepo = HttpContext.RequestServices.GetService<CollegeManagement.API.Repositories.Interfaces.IUserRepository>();
                if (userRepo != null)
                {
                    var u = userRepo.GetByIdAsync(uid).GetAwaiter().GetResult();
                    if (u?.StaffId.HasValue == true && u.StaffId.Value > 0) return u.StaffId.Value;
                }
            }

            return null;
        }

        /// <summary>
        /// 1. GET /api/v1/staff/dashboard-stats
        /// Returns real database aggregated counts for summary cards and completion overview.
        /// </summary>
        [HttpGet("dashboard-stats")]
        [ProducesResponseType(typeof(StaffDashboardStatsDto), StatusCodes.Status200OK)]
        public async Task<IActionResult> GetDashboardStats([FromQuery] int? boardId = null, [FromQuery] int? campusId = null)
        {
            if (!campusId.HasValue || campusId <= 0)
            {
                if (Request.Headers.TryGetValue("X-Campus-Id", out var headerVal) && 
                    int.TryParse(headerVal.FirstOrDefault(), out int cId) && cId > 0)
                {
                    campusId = cId;
                }
                else
                {
                    var campusClaim = User.Claims.FirstOrDefault(c => c.Type == "CampusId" || c.Type == "campus_id" || c.Type == "campusId");
                    if (campusClaim != null && int.TryParse(campusClaim.Value, out int claimCampusId) && claimCampusId > 0)
                    {
                        campusId = claimCampusId;
                    }
                }
            }

            var stats = await _staffService.GetDashboardStatsAsync(boardId, campusId);
            return Ok(stats);
        }

        /// <summary>
        /// 2. GET /api/v1/staff
        /// Get paged, searched, filtered list of staff members.
        /// </summary>
        [HttpGet]
        [ProducesResponseType(typeof(PagedResult<StaffResponseDto>), StatusCodes.Status200OK)]
        public async Task<IActionResult> GetStaff([FromQuery] StaffQueryParams queryParams)
        {
            if (!queryParams.CampusId.HasValue || queryParams.CampusId <= 0)
            {
                if (Request.Headers.TryGetValue("X-Campus-Id", out var headerVal) && 
                    int.TryParse(headerVal.FirstOrDefault(), out int cId) && cId > 0)
                {
                    queryParams.CampusId = cId;
                }
                else
                {
                    var campusClaim = User.Claims.FirstOrDefault(c => c.Type == "CampusId" || c.Type == "campus_id" || c.Type == "campusId");
                    if (campusClaim != null && int.TryParse(campusClaim.Value, out int claimCampusId) && claimCampusId > 0)
                    {
                        queryParams.CampusId = claimCampusId;
                    }
                }
            }

            var result = await _staffService.GetPagedStaffAsync(queryParams);
            if (!IsAdminOrPrincipal() && !User.IsInRole("HR"))
            {
                foreach (var item in result.Items)
                {
                    if (!string.IsNullOrWhiteSpace(item.Aadhaar))
                        item.Aadhaar = "XXXXXXXX" + (item.Aadhaar.Length >= 4 ? item.Aadhaar[^4..] : "****");
                    if (!string.IsNullOrWhiteSpace(item.PanNumber))
                        item.PanNumber = "*****" + (item.PanNumber.Length >= 4 ? item.PanNumber[^4..] : "****");
                }
            }
            return Ok(result);
        }

        /// <summary>
        /// GET /api/v1/staff/{id}/payroll-details
        /// Restricted to Super Admin, Admin, Principal, and HR roles. Returns detailed banking and payroll information.
        /// </summary>
        [HttpGet("{id:int}/payroll-details")]
        [Authorize(Roles = "Super Admin,SuperAdmin,Admin,Principal,HR,Faculty,Staff,Teacher")]
        [ProducesResponseType(typeof(StaffPayrollDetailsDto), StatusCodes.Status200OK)]
        public async Task<IActionResult> GetStaffPayrollDetails([FromRoute] int id)
        {
            if (!IsAdminOrPrincipal() && !User.IsInRole("HR"))
            {
                var callerId = GetCallerStaffId();
                if (!callerId.HasValue || callerId.Value != id)
                {
                    return Forbid();
                }
            }

            var details = await _staffService.GetStaffPayrollDetailsAsync(id);
            if (details == null)
                return NotFound(new { message = $"Staff payroll details for ID {id} not found." });
            return Ok(details);
        }

        /// <summary>
        /// 3. GET /api/v1/staff/next-employee-id?staffType=Teaching
        /// Generates the next sequential Employee ID (PCTCH0001 / PCNT0001).
        /// </summary>
        [HttpGet("next-employee-id")]
        [ProducesResponseType(typeof(object), StatusCodes.Status200OK)]
        public async Task<IActionResult> GetNextEmployeeId([FromQuery] string? staffType = "Teaching", [FromQuery] string? facultyType = null, [FromQuery] int? campusId = null)
        {
            if (!campusId.HasValue || campusId <= 0)
            {
                if (Request.Headers.TryGetValue("X-Campus-Id", out var headerVal) && 
                    int.TryParse(headerVal.FirstOrDefault(), out int cId) && cId > 0)
                {
                    campusId = cId;
                }
                else
                {
                    var campusClaim = User.Claims.FirstOrDefault(c => c.Type == "CampusId" || c.Type == "campus_id" || c.Type == "campusId");
                    if (campusClaim != null && int.TryParse(campusClaim.Value, out int claimCampusId) && claimCampusId > 0)
                    {
                        campusId = claimCampusId;
                    }
                }
            }

            var finalCampusId = campusId ?? 0;
            if (finalCampusId <= 0)
            {
                return BadRequest(new { message = "CampusId is required to determine the next employee ID." });
            }

            var type = !string.IsNullOrWhiteSpace(facultyType) ? facultyType : (staffType ?? "Teaching");
            var nextId = await _staffService.GetNextEmployeeIdPreviewAsync(type, finalCampusId);
            return Ok(new { nextEmployeeId = nextId, employeeId = nextId, staffType = type });
        }

        public sealed class CheckStaffEmailsBatchRequest
        {
            public List<string> Emails { get; set; } = new();
            public int? ExcludeStaffId { get; set; }
        }

        /// <summary>
        /// GET /api/v1/staff/check-email
        /// Checks whether an email address is unique across all campuses and colleges.
        /// </summary>
        [HttpGet("check-email")]
        [ProducesResponseType(StatusCodes.Status200OK)]
        public async Task<IActionResult> CheckEmailAvailability([FromQuery] string email, [FromQuery] int? excludeStaffId = null)
        {
            var (available, message) = await _staffService.CheckEmailAvailabilityAsync(email ?? string.Empty, excludeStaffId);
            return Ok(new { available, message });
        }

        /// <summary>
        /// POST /api/v1/staff/check-emails
        /// Batch checks email uniqueness across all campuses and colleges (used for Excel bulk import pre-validation).
        /// </summary>
        [HttpPost("check-emails")]
        [ProducesResponseType(StatusCodes.Status200OK)]
        public async Task<IActionResult> CheckEmailsAvailability([FromBody] CheckStaffEmailsBatchRequest request)
        {
            var conflicts = await _staffService.CheckEmailsAvailabilityAsync(request?.Emails ?? new List<string>(), request?.ExcludeStaffId);
            return Ok(new { conflicts });
        }

        /// <summary>
        /// 4. GET /api/v1/staff/dropdown
        /// Get list of staff for dropdown selection with optional staffType filter.
        /// </summary>
        [HttpGet("dropdown")]
        [ProducesResponseType(typeof(IEnumerable<StaffDropdownDto>), StatusCodes.Status200OK)]
        public async Task<IActionResult> GetStaffDropdown([FromQuery] string? staffType = null, [FromQuery] string? facultyType = null, [FromQuery] int? campusId = null)
        {
            if (!campusId.HasValue || campusId <= 0)
            {
                if (Request.Headers.TryGetValue("X-Campus-Id", out var headerVal) && 
                    int.TryParse(headerVal.FirstOrDefault(), out int cId) && cId > 0)
                {
                    campusId = cId;
                }
                else
                {
                    var campusClaim = User.Claims.FirstOrDefault(c => c.Type == "CampusId" || c.Type == "campus_id" || c.Type == "campusId");
                    if (campusClaim != null && int.TryParse(campusClaim.Value, out int claimCampusId) && claimCampusId > 0)
                    {
                        campusId = claimCampusId;
                    }
                }
            }

            var type = !string.IsNullOrWhiteSpace(facultyType) ? facultyType : staffType;
            var result = await _staffService.GetStaffDropdownAsync(type, campusId);
            return Ok(result);
        }

        /// <summary>
        /// 4b. GET /api/v1/staff/me
        /// Get complete staff profile details for current authenticated staff member.
        /// </summary>
        [HttpGet("me")]
        [BypassPermission]
        [ProducesResponseType(typeof(StaffProfileFullDto), StatusCodes.Status200OK)]
        [ProducesResponseType(StatusCodes.Status404NotFound)]
        public async Task<IActionResult> GetCurrentStaffProfile()
        {
            var staffIdClaim = User.Claims.FirstOrDefault(c => c.Type == "StaffId" || c.Type == "staff_id" || c.Type == "staffId")?.Value;
            if (int.TryParse(staffIdClaim, out int staffId) && staffId > 0)
            {
                var profile = await _staffService.GetStaffProfileFullAsync(staffId);
                return Ok(profile);
            }

            var empIdClaim = User.Claims.FirstOrDefault(c => c.Type == "EmployeeId" || c.Type == "empId" || c.Type == "employee_id")?.Value;
            if (!string.IsNullOrWhiteSpace(empIdClaim))
            {
                var profile = await _staffService.GetStaffProfileByEmployeeIdAsync(empIdClaim);
                if (profile != null) return Ok(profile);
            }

            var emailClaim = User.Claims.FirstOrDefault(c => c.Type == System.Security.Claims.ClaimTypes.Email || c.Type == "email")?.Value;
            if (!string.IsNullOrWhiteSpace(emailClaim))
            {
                var staff = await _staffRepository.GetByEmailAsync(emailClaim);
                if (staff != null)
                {
                    var profile = await _staffService.GetStaffProfileFullAsync(staff.Id);
                    return Ok(profile);
                }
            }

            return NotFound(new { message = "Staff profile not linked to current authenticated user." });
        }

        /// <summary>
        /// 4c. PUT /api/v1/staff/me/contact
        /// Update contact details for current authenticated staff member.
        /// </summary>
        [HttpPut("me/contact")]
        [BypassPermission]
        public async Task<IActionResult> UpdateCurrentStaffContact([FromBody] UpdateStaffContactDto dto)
        {
            var success = await _staffService.UpdateCurrentStaffContactAsync(User, dto);
            if (!success)
            {
                return NotFound(new { message = "Staff profile not linked to current authenticated user." });
            }
            return Ok(new { success = true, message = "Contact information updated successfully." });
        }

        /// <summary>
        /// 5. GET /api/v1/staff/{id}
        /// Get complete staff profile details by ID.
        /// </summary>
        [HttpGet("{id:int}")]
        [BypassPermission]
        [ProducesResponseType(typeof(StaffProfileFullDto), StatusCodes.Status200OK)]
        [ProducesResponseType(StatusCodes.Status404NotFound)]
        public async Task<IActionResult> GetStaffById(int id)
        {
            if (!IsAdminOrPrincipal())
            {
                var callerId = GetCallerStaffId();
                if (!callerId.HasValue || callerId.Value != id)
                {
                    var userIdClaim = User.FindFirst("UserId")?.Value ?? User.FindFirst(System.Security.Claims.ClaimTypes.NameIdentifier)?.Value;
                    bool hasPerm = false;
                    if (int.TryParse(userIdClaim, out int uid))
                    {
                        var permRepo = HttpContext.RequestServices.GetService<IPermissionRepository>();
                        if (permRepo != null)
                        {
                            hasPerm = await permRepo.HasModulePermissionAsync(uid, "staff-management", "view");
                        }
                    }

                    if (!hasPerm)
                    {
                        return Forbid();
                    }
                }
            }

            var result = await _staffService.GetStaffProfileFullAsync(id);
            return Ok(result);
        }

        /// <summary>
        /// 5b. GET /api/v1/staff/by-employee-id/{employeeId}
        /// Get complete staff profile details by Employee ID string (e.g. PCTCH0001, PCNT0001).
        /// </summary>
        [HttpGet("by-employee-id/{employeeId}")]
        [BypassPermission]
        [ProducesResponseType(typeof(StaffProfileFullDto), StatusCodes.Status200OK)]
        [ProducesResponseType(StatusCodes.Status404NotFound)]
        public async Task<IActionResult> GetStaffByEmployeeId(string employeeId)
        {
            if (!IsAdminOrPrincipal())
            {
                var callerEmp = User.Claims.FirstOrDefault(c => c.Type == "EmployeeId" || c.Type == "empId" || c.Type == "employee_id")?.Value;
                if (string.IsNullOrWhiteSpace(callerEmp) || !string.Equals(callerEmp, employeeId, StringComparison.OrdinalIgnoreCase))
                {
                    return Forbid();
                }
            }

            var result = await _staffService.GetStaffProfileByEmployeeIdAsync(employeeId);
            return Ok(result);
        }

        /// <summary>
        /// 5c. GET /api/v1/staff/profile/{identifier}
        /// Universal lookup accepting either integer database ID or string Employee ID.
        /// </summary>
        [HttpGet("profile/{identifier}")]
        [BypassPermission]
        [ProducesResponseType(typeof(StaffProfileFullDto), StatusCodes.Status200OK)]
        [ProducesResponseType(StatusCodes.Status404NotFound)]
        public async Task<IActionResult> GetStaffProfileByIdentifier(string identifier)
        {
            if (!IsAdminOrPrincipal())
            {
                var callerId = GetCallerStaffId();
                var callerEmp = User.Claims.FirstOrDefault(c => c.Type == "EmployeeId" || c.Type == "empId" || c.Type == "employee_id")?.Value;
                bool matches = false;
                if (int.TryParse(identifier, out int pId) && callerId.HasValue && callerId.Value == pId) matches = true;
                if (!string.IsNullOrWhiteSpace(callerEmp) && string.Equals(callerEmp, identifier, StringComparison.OrdinalIgnoreCase)) matches = true;
                if (!matches) return Forbid();
            }

            if (int.TryParse(identifier, out int id) && id > 0)
            {
                var res = await _staffService.GetStaffProfileFullAsync(id);
                return Ok(res);
            }
            else
            {
                var res = await _staffService.GetStaffProfileByEmployeeIdAsync(identifier);
                return Ok(res);
            }
        }

        /// <summary>
        /// 6. GET /api/v1/staff/token/{token}
        /// Retrieve staff profile securely by unique link token.
        /// </summary>
        [HttpGet("token/{token}")]
        [AllowAnonymous]
        [ProducesResponseType(typeof(StaffProfileFullDto), StatusCodes.Status200OK)]
        [ProducesResponseType(StatusCodes.Status404NotFound)]
        public async Task<IActionResult> GetStaffByToken(string token)
        {
            var result = await _staffService.GetStaffProfileByTokenAsync(token);
            return Ok(result);
        }

        /// <summary>
        /// 7. POST /api/v1/staff
        /// Create a new staff member (Teaching or Non-Teaching).
        /// </summary>
        [HttpPost]
        [ProducesResponseType(typeof(StaffResponseDto), StatusCodes.Status201Created)]
        [ProducesResponseType(StatusCodes.Status400BadRequest)]
        [ProducesResponseType(StatusCodes.Status409Conflict)]
        public async Task<IActionResult> CreateStaff([FromBody] CreateStaffDto dto)
        {
            if (!dto.CampusId.HasValue || dto.CampusId <= 0)
            {
                if (Request.Headers.TryGetValue("X-Campus-Id", out var headerVal) && 
                    int.TryParse(headerVal.FirstOrDefault(), out int cId) && cId > 0)
                {
                    dto.CampusId = cId;
                }
                else
                {
                    var campusClaim = User.Claims.FirstOrDefault(c => c.Type == "CampusId" || c.Type == "campus_id" || c.Type == "campusId");
                    if (campusClaim != null && int.TryParse(campusClaim.Value, out int claimCampusId) && claimCampusId > 0)
                    {
                        dto.CampusId = claimCampusId;
                    }
                }
            }

            var result = await _staffService.CreateStaffAsync(dto);
            if (_realtimeEventService != null)
            {
                _ = _realtimeEventService.PublishDomainEventAsync(new DomainEventPayload
                {
                    Module = "Staff",
                    Action = "Created",
                    CampusId = result?.CampusId ?? dto.CampusId,
                    EntityId = result?.StaffId.ToString()
                });
            }
            return StatusCode(StatusCodes.Status201Created, result);
        }

        /// <summary>
        /// 8. PUT /api/v1/staff/{id}
        /// Update an existing staff member.
        /// </summary>
        [HttpPut("{id:int}")]
        [BypassPermission]
        [ProducesResponseType(typeof(StaffResponseDto), StatusCodes.Status200OK)]
        [ProducesResponseType(StatusCodes.Status400BadRequest)]
        [ProducesResponseType(StatusCodes.Status404NotFound)]
        [ProducesResponseType(StatusCodes.Status409Conflict)]
        public async Task<IActionResult> UpdateStaff(int id, [FromBody] UpdateStaffDto dto)
        {
            if (!IsAdminOrPrincipal())
            {
                var callerId = GetCallerStaffId();
                if (!callerId.HasValue || callerId.Value != id)
                {
                    return Forbid();
                }

                // Protect institutional & financial fields from unverified employee tampering
                var existing = await _staffRepository.GetByIdAsync(id);
                if (existing != null)
                {
                    dto.DesignationId = existing.DesignationId;
                    dto.DepartmentId = existing.DepartmentId;
                    dto.StaffType = existing.StaffType;
                    dto.Status = existing.Status;
                    dto.PanNumber = existing.PanNumber;
                    dto.Aadhaar = existing.Aadhaar;
                }
            }

            var result = await _staffService.UpdateStaffAsync(id, dto);
            if (_realtimeEventService != null)
            {
                _ = _realtimeEventService.PublishDomainEventAsync(new DomainEventPayload
                {
                    Module = "Staff",
                    Action = "Updated",
                    CampusId = result?.CampusId,
                    EntityId = id.ToString()
                });
            }
            return Ok(result);
        }

        /// <summary>
        /// 9. DELETE /api/v1/staff/{id}
        /// Soft delete a staff member record.
        /// </summary>
        [HttpDelete("{id:int}")]
        [ProducesResponseType(StatusCodes.Status204NoContent)]
        [ProducesResponseType(StatusCodes.Status404NotFound)]
        public async Task<IActionResult> DeleteStaff(int id)
        {
            if (!IsAdminOrPrincipal()) return Forbid();
            await _staffService.DeleteStaffAsync(id);
            if (_realtimeEventService != null)
            {
                _ = _realtimeEventService.PublishDomainEventAsync(new DomainEventPayload
                {
                    Module = "Staff",
                    Action = "Deleted",
                    EntityId = id.ToString()
                });
            }
            return NoContent();
        }

        /// <summary>
        /// 10. POST /api/v1/staff/{id}/send-link
        /// Generates token, dispatches profile completion link via email/SMS.
        /// </summary>
        [HttpPost("{id}/send-link")]
        [ProducesResponseType(typeof(SendProfileLinkResponseDto), StatusCodes.Status200OK)]
        [ProducesResponseType(StatusCodes.Status404NotFound)]
        public async Task<IActionResult> SendProfileLink([FromRoute] string id, [FromBody] SendProfileLinkRequestDto? dto = null)
        {
            dto ??= new SendProfileLinkRequestDto();

            int targetStaffId = 0;
            if (int.TryParse(id, out int parsedId) && parsedId > 0)
            {
                var exists = await _staffRepository.GetByIdAsync(parsedId);
                if (exists != null && !exists.IsDeleted) targetStaffId = parsedId;
            }

            if (targetStaffId == 0 && !string.IsNullOrWhiteSpace(dto.Email))
            {
                var matched = await _staffRepository.GetByEmailAsync(dto.Email.Trim());
                if (matched != null && !matched.IsDeleted) targetStaffId = matched.Id;
            }

            if (targetStaffId == 0 && !string.IsNullOrWhiteSpace(dto.Mobile))
            {
                var cleanMobile = dto.Mobile.Trim().TrimStart('0');
                var matched = await _staffRepository.GetByMobileAsync(dto.Mobile.Trim());
                if (matched == null && cleanMobile != dto.Mobile.Trim())
                {
                    matched = await _staffRepository.GetByMobileAsync(cleanMobile);
                }
                if (matched != null && !matched.IsDeleted) targetStaffId = matched.Id;
            }

            if (targetStaffId == 0)
            {
                return NotFound(new { message = $"Staff record with ID '{id}' was not found. Please ensure the staff basic details were saved successfully first." });
            }

            var result = await _staffService.SendProfileLinkAsync(targetStaffId, dto);
            return Ok(result);
        }

        /// <summary>
        /// 11. POST /api/v1/staff/bulk-send-links
        /// Bulk sends profile completion links to multiple staff members.
        /// </summary>
        [HttpPost("bulk-send-links")]
        [ProducesResponseType(typeof(StaffBulkSendResultDto), StatusCodes.Status200OK)]
        public async Task<IActionResult> BulkSendProfileLinks([FromBody] StaffBulkSendLinksDto dto)
        {
            var result = await _staffService.BulkSendProfileLinksAsync(dto);
            return Ok(result);
        }

        /// <summary>
        /// 12. POST /api/v1/staff/{id}/save-profile-draft
        /// Saves profile section draft by staff ID.
        /// </summary>
        [HttpPost("{id:int}/save-profile-draft")]
        [BypassPermission]
        [ProducesResponseType(typeof(StaffProfileFullDto), StatusCodes.Status200OK)]
        public async Task<IActionResult> SaveProfileDraft(int id, [FromBody] UpdateStaffProfileSectionDto dto)
        {
            if (!IsAdminOrPrincipal())
            {
                var callerId = GetCallerStaffId();
                if (id <= 0 && callerId.HasValue) id = callerId.Value;
                if (!callerId.HasValue || callerId.Value != id) return Forbid();
            }

            var result = await _staffService.SaveProfileDraftAsync(id, dto);
            return Ok(result);
        }

        /// <summary>
        /// 13. POST /api/v1/staff/token/{token}/save-profile-draft
        /// Saves profile section draft by secure token.
        /// </summary>
        [HttpPost("token/{token}/save-profile-draft")]
        [AllowAnonymous]
        [ProducesResponseType(typeof(StaffProfileFullDto), StatusCodes.Status200OK)]
        public async Task<IActionResult> SaveProfileDraftByToken(string token, [FromBody] UpdateStaffProfileSectionDto dto)
        {
            var result = await _staffService.SaveProfileDraftByTokenAsync(token, dto);
            return Ok(result);
        }

        /// <summary>
        /// 14. POST /api/v1/staff/{id}/submit-profile
        /// Final submission of staff profile.
        /// </summary>
        [HttpPost("{id:int}/submit-profile")]
        [BypassPermission]
        [ProducesResponseType(typeof(StaffProfileFullDto), StatusCodes.Status200OK)]
        public async Task<IActionResult> SubmitProfile(int id)
        {
            if (!IsAdminOrPrincipal())
            {
                var callerId = GetCallerStaffId();
                if (id <= 0 && callerId.HasValue) id = callerId.Value;
                if (!callerId.HasValue || callerId.Value != id) return Forbid();
            }

            var result = await _staffService.SubmitProfileAsync(id);
            return Ok(result);
        }

        /// <summary>
        /// 15. POST /api/v1/staff/token/{token}/submit-profile
        /// Final submission of staff profile via secure token.
        /// </summary>
        [HttpPost("token/{token}/submit-profile")]
        [AllowAnonymous]
        [ProducesResponseType(typeof(StaffProfileFullDto), StatusCodes.Status200OK)]
        public async Task<IActionResult> SubmitProfileByToken(string token)
        {
            var result = await _staffService.SubmitProfileByTokenAsync(token);
            return Ok(result);
        }

        /// <summary>
        /// 16. POST /api/v1/staff/{id}/admin-review
        /// Admin review action: Approve or Request Correction.
        /// </summary>
        [HttpPost("{id:int}/admin-review")]
        [ProducesResponseType(typeof(StaffResponseDto), StatusCodes.Status200OK)]
        public async Task<IActionResult> AdminReviewProfile(int id, [FromBody] AdminReviewStaffDto dto)
        {
            var result = await _staffService.AdminReviewProfileAsync(id, dto);
            return Ok(result);
        }

        /// <summary>
        /// 17. POST /api/v1/staff/import-excel
        /// Import Staff from Excel workbook (.xlsx) with auto-segregation and row-level validation.
        /// </summary>
        [HttpPost("import-excel")]
        [Consumes("multipart/form-data")]
        [ProducesResponseType(typeof(StaffImportResultDto), StatusCodes.Status200OK)]
        public async Task<IActionResult> ImportExcel([FromForm] StaffImportExcelRequestDto dto)
        {
            if (!dto.CampusId.HasValue || dto.CampusId <= 0)
            {
                if (Request.Headers.TryGetValue("X-Campus-Id", out var headerVal) && 
                    int.TryParse(headerVal.FirstOrDefault(), out int cId) && cId > 0)
                {
                    dto.CampusId = cId;
                }
                else
                {
                    var campusClaim = User.Claims.FirstOrDefault(c => c.Type == "CampusId" || c.Type == "campus_id" || c.Type == "campusId");
                    if (campusClaim != null && int.TryParse(campusClaim.Value, out int claimCampusId) && claimCampusId > 0)
                    {
                        dto.CampusId = claimCampusId;
                    }
                }
            }

            var result = await _staffService.ImportStaffFromExcelAsync(dto.File, dto.DefaultStaffType, dto.CampusId);
            return Ok(result);
        }

        /// <summary>
        /// 18. GET /api/v1/staff/export-excel
        /// Exports filtered or all staff members to Excel (.xlsx).
        /// </summary>
        [HttpGet("export-excel")]
        public async Task<IActionResult> ExportExcel([FromQuery] StaffQueryParams queryParams)
        {
            var (bytes, contentType, fileName) = await _staffService.ExportStaffExcelAsync(queryParams);
            return File(bytes, contentType, fileName);
        }

        /// <summary>
        /// 19. GET /api/v1/staff/export-template
        /// Download sample Excel template for staff import.
        /// </summary>
        [HttpGet("export-template")]
        public async Task<IActionResult> DownloadTemplate([FromQuery] string? staffType = null)
        {
            var (bytes, contentType, fileName) = await _staffService.GenerateTemplateExcelAsync(staffType);
            return File(bytes, contentType, fileName);
        }

        /// <summary>
        /// 20. GET /api/v1/staff/{id}/print-pdf
        /// Generates and streams QuestPDF printable staff profile document.
        /// </summary>
        [HttpGet("{id:int}/print-pdf")]
        [HttpGet("{id:int}/pdf")]
        [HttpGet("{id:int}/profile-pdf")]
        [HttpGet("{id:int}/print")]
        [BypassPermission]
        public async Task<IActionResult> PrintProfilePdf(int id)
        {
            if (!IsAdminOrPrincipal())
            {
                var callerId = GetCallerStaffId();
                if (!callerId.HasValue || callerId.Value != id) return Forbid();
            }

            var (bytes, contentType, fileName) = await _staffService.GenerateProfilePdfAsync(id);
            return File(bytes, contentType, fileName);
        }

        /// <summary>
        [HttpGet("{id:int}/offer-letter-pdf")]
        [BypassPermission]
        public async Task<IActionResult> DownloadOfferLetterPdf(int id)
        {
            if (!IsAdminOrPrincipal())
            {
                var callerId = GetCallerStaffId();
                if (!callerId.HasValue || callerId.Value != id) return Forbid();
            }

            var (bytes, contentType, fileName) = await _staffService.GenerateOfferLetterPdfAsync(id);
            return File(bytes, contentType, fileName);
        }

        [HttpGet("{id:int}/experience-summary")]
        [BypassPermission]
        public async Task<IActionResult> GetStaffExperienceSummary(int id)
        {
            var summary = await _staffService.GetStaffExperienceSummaryAsync(id);
            return Ok(summary);
        }

        /// 21. POST /api/v1/staff/{id}/documents/upload
        /// Uploads an individual document for a staff member.
        /// </summary>
        [HttpPost("{id:int}/documents/upload")]
        [BypassPermission]
        [Consumes("multipart/form-data")]
        [ProducesResponseType(typeof(StaffProfileFullDto), StatusCodes.Status200OK)]
        public async Task<IActionResult> UploadDocument(int id, [FromForm] UploadStaffDocumentDto dto)
        {
            if (!IsAdminOrPrincipal())
            {
                var callerId = GetCallerStaffId();
                if (!callerId.HasValue || callerId.Value != id) return Forbid();
            }

            var result = await _staffService.UploadDocumentAsync(id, dto.DocumentType, dto.File);
            return Ok(result);
        }

        /// <summary>
        /// 22. POST /api/v1/staff/token/{token}/documents/upload
        /// Uploads an individual document via secure token.
        /// </summary>
        [HttpPost("token/{token}/documents/upload")]
        [AllowAnonymous]
        [Consumes("multipart/form-data")]
        [ProducesResponseType(typeof(StaffProfileFullDto), StatusCodes.Status200OK)]
        public async Task<IActionResult> UploadDocumentByToken(string token, [FromForm] UploadStaffDocumentDto dto)
        {
            var result = await _staffService.UploadDocumentByTokenAsync(token, dto.DocumentType, dto.File);
            return Ok(result);
        }

        /// <summary>
        /// 23. DELETE /api/v1/staff/{id}/documents/{documentType}
        /// Removes an individual uploaded document.
        /// </summary>
        [HttpDelete("{id:int}/documents/{documentType}")]
        [BypassPermission]
        [ProducesResponseType(typeof(StaffProfileFullDto), StatusCodes.Status200OK)]
        public async Task<IActionResult> DeleteDocument(int id, string documentType)
        {
            if (!IsAdminOrPrincipal())
            {
                var callerId = GetCallerStaffId();
                if (!callerId.HasValue || callerId.Value != id) return Forbid();
            }

            var result = await _staffService.DeleteDocumentAsync(id, documentType);
            return Ok(result);
        }

        /// <summary>
        /// 24. DELETE /api/v1/staff/token/{token}/documents/{documentType}
        /// Removes an individual uploaded document via secure token.
        /// </summary>
        [HttpDelete("token/{token}/documents/{documentType}")]
        [AllowAnonymous]
        [ProducesResponseType(typeof(StaffProfileFullDto), StatusCodes.Status200OK)]
        public async Task<IActionResult> DeleteDocumentByToken(string token, string documentType)
        {
            var result = await _staffService.DeleteDocumentByTokenAsync(token, documentType);
            return Ok(result);
        }

        /// <summary>
        /// 25. POST /api/v1/staff/upload-photo
        /// Upload or replace staff member photo.
        /// </summary>
        [HttpPost("upload-photo")]
        [BypassPermission]
        [Consumes("multipart/form-data")]
        [ProducesResponseType(typeof(StaffResponseDto), StatusCodes.Status200OK)]
        public async Task<IActionResult> UploadPhoto([FromForm] UploadStaffPhotoDto dto)
        {
            if (!IsAdminOrPrincipal())
            {
                var callerId = GetCallerStaffId();
                if (callerId.HasValue)
                {
                    dto.StaffId = callerId.Value;
                }
            }
            else if (dto.StaffId <= 0)
            {
                var staffClaim = User.Claims.FirstOrDefault(c => c.Type == "StaffId" || c.Type == "staff_id" || c.Type == "staffId");
                if (staffClaim != null && int.TryParse(staffClaim.Value, out int claimStaffId) && claimStaffId > 0)
                {
                    dto.StaffId = claimStaffId;
                }
            }

            var result = await _staffService.UploadPhotoAsync(dto);
            return Ok(result);
        }

        /// <summary>
        /// 26. GET /api/v1/staff/photo/{id}
        /// Stream staff member profile photo.
        /// </summary>
        [HttpGet("photo/{id:int}")]
        [HttpGet("{id:int}/photo")]
        [HttpGet("{id:int}/profile-photo")]
        [AllowAnonymous]
        public async Task<IActionResult> GetStaffPhoto(int id)
        {
            var (physicalPath, contentType) = await _staffService.GetPhotoAsync(id);
            return PhysicalFile(physicalPath, contentType);
        }


        // =========================================================================
        // LOOKUP ENDPOINTS (Blood Groups, Boards, Departments, Designations)
        // =========================================================================

        [HttpGet("lookup/blood-groups")]
        [HttpGet("blood-groups")]
        [AllowAnonymous]
        public IActionResult GetBloodGroups()
        {
            var groups = new[] { "A+", "A-", "B+", "B-", "O+", "O-", "AB+", "AB-" };
            return Ok(groups);
        }

        [HttpGet("lookup/boards")]
        [HttpGet("boards")]
        [AllowAnonymous]
        public async Task<IActionResult> GetBoards(CancellationToken ct = default)
        {
            var (boards, _) = await _boardRepository.GetBoardsAsync(new BoardSearchRequest { Status = true, PageSize = 100 });
            var result = boards
                .OrderBy(b => b.BoardName)
                .Select(b => new { id = b.BoardId, name = b.BoardName, code = b.BoardCode, boardName = b.BoardName, boardCode = b.BoardCode });

            return Ok(result);
        }

        [HttpGet("lookup/departments")]
        [HttpGet("departments")]
        [AllowAnonymous]
        public async Task<IActionResult> GetDepartments(
            [FromQuery] string? staffType = null,
            [FromQuery] string? type = null,
            [FromQuery] string? facultyType = null,
            [FromQuery] string? staff_type = null,
            [FromQuery] int? campusId = null,
            [FromQuery] int? collegeId = null,
            CancellationToken ct = default)
        {
            var (effectiveCampusId, effectiveCollegeId) = ResolveTenantScope(campusId, collegeId);
            var effectiveStaffType = !string.IsNullOrWhiteSpace(staffType)
                ? staffType
                : (!string.IsNullOrWhiteSpace(type) ? type : (!string.IsNullOrWhiteSpace(facultyType) ? facultyType : staff_type));

            string? queryStaffType = null;
            if (!string.IsNullOrWhiteSpace(effectiveStaffType) && !effectiveStaffType.Equals("All", StringComparison.OrdinalIgnoreCase))
            {
                var cleanType = effectiveStaffType.Replace("-", "").Replace("_", "").Trim().ToLower();
                if (cleanType == "teaching" || cleanType == "teachingstaff" || cleanType == "faculty")
                {
                    queryStaffType = "Teaching";
                }
                else if (cleanType == "nonteaching" || cleanType == "nonteachingstaff")
                {
                    queryStaffType = "Non-Teaching";
                }
                else
                {
                    queryStaffType = effectiveStaffType;
                }
            }

            var depts = await _departmentRepository.GetDepartmentDtosAsync(queryStaffType, includeInactive: false, campusId: effectiveCampusId, collegeId: effectiveCollegeId);
            var list = depts
                .OrderBy(d => d.DepartmentName)
                .Select(d => new { id = d.DepartmentId, name = d.DepartmentName, departmentName = d.DepartmentName, code = d.DepartmentCode, departmentCode = d.DepartmentCode, staffType = d.StaffType })
                .ToList();

            if (!list.Any())
            {
                var isNonTeaching = string.Equals(effectiveStaffType?.Replace("-", "").Replace("_", ""), "NonTeaching", StringComparison.OrdinalIgnoreCase);
                var fallback = isNonTeaching
                    ? new[] { "Administration", "Accounts & Finance", "Admissions", "Examinations", "Library", "Transport", "Hostel", "Security", "Maintenance", "IT & Technical Support", "Human Resources (HR)", "Housekeeping & Sanitation", "Stores & Inventory", "Student Affairs & Welfare", "Campus Operations", "Laboratory Support" }
                    : new[] { "Accountancy", "Biology", "Botany", "Business Studies", "Chemistry", "Civics", "Commerce", "Computer Applications", "Computer Science", "Data Science", "Economics", "English", "Environmental Studies", "Hindi", "History", "Languages", "Mathematics", "Physical Education", "Physics", "Political Science", "Sanskrit", "Science", "Statistics", "Telugu", "Urdu", "Zoology" };

                var fallbackStaffType = isNonTeaching ? "Non-Teaching" : "Teaching";
                return Ok(fallback.Select((name, i) => new { id = i + 1, name, departmentName = name, code = name.ToUpperInvariant(), departmentCode = name.ToUpperInvariant(), staffType = fallbackStaffType }));
            }

            return Ok(list);
        }

        [HttpGet("lookup/designations")]
        [HttpGet("designations")]
        [AllowAnonymous]
        public async Task<IActionResult> GetDesignations(
            [FromQuery] string? staffType = null,
            [FromQuery] string? type = null,
            [FromQuery] string? facultyType = null,
            [FromQuery] string? staff_type = null,
            [FromQuery] int? departmentId = null,
            [FromQuery] string? department = null,
            [FromQuery] int? campusId = null,
            [FromQuery] int? collegeId = null,
            CancellationToken ct = default)
        {
            var (effectiveCampusId, effectiveCollegeId) = ResolveTenantScope(campusId, collegeId);
            var effectiveStaffType = !string.IsNullOrWhiteSpace(staffType)
                ? staffType
                : (!string.IsNullOrWhiteSpace(type) ? type : (!string.IsNullOrWhiteSpace(facultyType) ? facultyType : staff_type));

            try
            {
                int? deptIdToQuery = departmentId;
                if ((!deptIdToQuery.HasValue || deptIdToQuery <= 0) && !string.IsNullOrWhiteSpace(department))
                {
                    var deptName = department.Trim().ToLower();
                    var allDepts = await _departmentRepository.GetDepartmentDtosAsync(null, includeInactive: false, campusId: effectiveCampusId, collegeId: effectiveCollegeId);
                    var matchedDept = allDepts.FirstOrDefault(dep => dep.DepartmentName.Equals(deptName, StringComparison.OrdinalIgnoreCase));
                    if (matchedDept != null)
                    {
                        deptIdToQuery = matchedDept.DepartmentId;
                    }
                }

                string? queryStaffType = null;
                if (!string.IsNullOrWhiteSpace(effectiveStaffType) && !effectiveStaffType.Equals("All", StringComparison.OrdinalIgnoreCase))
                {
                    var cleanType = effectiveStaffType.Replace("-", "").Replace("_", "").Trim().ToLower();
                    if (cleanType == "teaching" || cleanType == "teachingstaff" || cleanType == "faculty")
                    {
                        queryStaffType = "Teaching";
                    }
                    else if (cleanType == "nonteaching" || cleanType == "nonteachingstaff")
                    {
                        queryStaffType = "Non-Teaching";
                    }
                    else
                    {
                        queryStaffType = effectiveStaffType;
                    }
                }

                var dtos = await _designationRepository.GetAllDtosAsync(includeInactive: false, staffType: queryStaffType, departmentId: deptIdToQuery, campusId: effectiveCampusId, collegeId: effectiveCollegeId);
                var list = dtos
                    .OrderBy(d => d.Name)
                    .Select(d => new { id = d.Id, name = d.Name, designationName = d.Name, code = d.Name.ToUpper(), designationCode = d.Name.ToUpper(), staffType = d.StaffType, departmentId = d.DepartmentId })
                    .ToList();

                if (list.Any())
                {
                    return Ok(list);
                }
            }
            catch { }

            var isNonTeachingFallback = string.Equals(effectiveStaffType?.Replace("-", "").Replace("_", ""), "NonTeaching", StringComparison.OrdinalIgnoreCase);
            var fallback = isNonTeachingFallback
                ? new[] { "Administrative Officer", "Office Assistant", "Clerk", "Receptionist", "Senior Accountant", "Accountant", "Cashier", "Fee Collection Executive", "Librarian", "Assistant Librarian", "Library Assistant", "Bus Driver", "Van Driver", "Driver", "Bus Attendant", "Transport In-charge", "Chief Warden", "Hostel Warden", "Assistant Warden", "Cook", "Mess Manager", "Security Officer", "Security Supervisor", "Security Guard", "CCTV Operator", "Electrician", "Plumber", "AC Technician", "Maintenance Supervisor", "System Administrator", "IT Support Specialist", "Network Engineer", "HR Manager", "HR Executive", "Housekeeping Supervisor", "Store Keeper", "Inventory Executive", "Lab Assistant", "Attender / Peon" }
                : new[] { "Junior Lecturer", "Senior Lecturer", "Head of Department (HOD)", "Lecturer", "Lab Demonstrator", "Physical Director (PD)", "Academic Coordinator", "Vice Principal", "Subject Teacher", "Professor", "Associate Professor", "Assistant Professor" };

            var desigStaffType = isNonTeachingFallback ? "Non-Teaching" : "Teaching";
            return Ok(fallback.Select((name, i) => new { id = i + 1, name, designationName = name, code = name.ToUpperInvariant(), designationCode = name.ToUpperInvariant(), staffType = desigStaffType }));
        }

        private int GetCurrentUserId()
        {
            var claim = User.FindFirst(System.Security.Claims.ClaimTypes.NameIdentifier)?.Value
                        ?? User.FindFirst("UserId")?.Value
                        ?? User.FindFirst("sub")?.Value;
            return int.TryParse(claim, out var id) ? id : 0;
        }

        /// <summary>
        /// GET /api/v1/staff/offer-letter-workflow/config
        /// Retrieves the current offer letter workflow configuration and email settings.
        /// </summary>
        [HttpGet("offer-letter-workflow/config")]
        [Authorize]
        [BypassPermission]
        public async Task<IActionResult> GetOfferLetterWorkflowConfig()
        {
            var config = await _staffService.GetOfferLetterWorkflowConfigAsync();
            return Ok(config);
        }

        /// <summary>
        /// POST /api/v1/staff/offer-letter-workflow/config
        /// Updates the offer letter workflow preferences (Automatic vs Admin Approval).
        /// </summary>
        [HttpPost("offer-letter-workflow/config")]
        [Authorize]
        public async Task<IActionResult> SaveOfferLetterWorkflowConfig([FromBody] OfferLetterWorkflowConfigDto dto)
        {
            if (!IsAdminOrPrincipal() && !User.IsInRole("HR"))
                return Forbid();

            var saved = await _staffService.SaveOfferLetterWorkflowConfigAsync(dto);
            return Ok(saved);
        }

        /// <summary>
        /// GET /api/v1/staff/offer-letter-workflow/requests
        /// Returns staff onboarding requests awaiting verification, approval, or in correction.
        /// </summary>
        [HttpGet("offer-letter-workflow/requests")]
        [Authorize]
        public async Task<IActionResult> GetOfferLetterOnboardingRequests([FromQuery] string? status = null, [FromQuery] int? campusId = null)
        {
            if (!IsAdminOrPrincipal() && !User.IsInRole("HR"))
                return Forbid();

            var list = await _staffService.GetOfferLetterOnboardingRequestsAsync(status, campusId);
            return Ok(list);
        }

        /// <summary>
        /// POST /api/v1/staff/{id:int}/offer-letter-workflow/verify
        /// Marks a staff member's submitted onboarding details as verified.
        /// </summary>
        [HttpPost("{id:int}/offer-letter-workflow/verify")]
        [Authorize]
        public async Task<IActionResult> VerifyStaffOnboarding(int id, [FromBody] VerifyStaffOnboardingDto dto)
        {
            if (!IsAdminOrPrincipal() && !User.IsInRole("HR"))
                return Forbid();

            var result = await _staffService.VerifyStaffOnboardingAsync(id, dto, GetCurrentUserId());
            return Ok(result);
        }

        /// <summary>
        /// POST /api/v1/staff/{id:int}/offer-letter-workflow/approve
        /// Approves the onboarding request, generates the offer letter QuestPDF, and emails the employee.
        /// </summary>
        [HttpPost("{id:int}/offer-letter-workflow/approve")]
        [Authorize]
        public async Task<IActionResult> ApproveStaffOfferLetter(int id, [FromBody] ApproveStaffOfferLetterDto dto)
        {
            if (!IsAdminOrPrincipal() && !User.IsInRole("HR"))
                return Forbid();

            var result = await _staffService.ApproveStaffOfferLetterAsync(id, dto, GetCurrentUserId());
            return Ok(result);
        }

        /// <summary>
        /// POST /api/v1/staff/{id:int}/offer-letter-workflow/reject
        /// Rejects onboarding request (Scenario: DateChange, Correction, or Discontinue).
        /// </summary>
        [HttpPost("{id:int}/offer-letter-workflow/reject")]
        [Authorize]
        public async Task<IActionResult> RejectStaffOfferLetter(int id, [FromBody] RejectStaffOfferLetterDto dto)
        {
            if (!IsAdminOrPrincipal() && !User.IsInRole("HR"))
                return Forbid();

            var result = await _staffService.RejectStaffOfferLetterAsync(id, dto, GetCurrentUserId());
            return Ok(result);
        }
    }
}

