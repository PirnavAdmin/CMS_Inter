using System;
using System.Security.Claims;
using System.Threading.Tasks;
using CollegeManagement.API.DTOs.Enquiry;
using CollegeManagement.API.DTOs.Realtime;
using CollegeManagement.API.Services.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Cors;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Logging;

namespace CollegeManagement.API.Controllers.V1
{
    [ApiController]
    [Route("api/v1/enquiries")]
    [EnableCors("AllowFrontend")]
    [Produces("application/json")]
    public class EnquiryController : ControllerBase
    {
        private readonly IEnquiryService _enquiryService;
        private readonly ILogger<EnquiryController> _logger;
        private readonly IRealtimeEventService? _realtimeEventService;

        public EnquiryController(IEnquiryService enquiryService, ILogger<EnquiryController> logger, IRealtimeEventService? realtimeEventService = null)
        {
            _enquiryService = enquiryService;
            _logger = logger;
            _realtimeEventService = realtimeEventService;
        }

        /// <summary>
        /// Public endpoint for visitors to submit enquiries from the landing page contact screen.
        /// </summary>
        [HttpPost]
        [AllowAnonymous]
        [Microsoft.AspNetCore.RateLimiting.EnableRateLimiting("PublicEnquiryPolicy")]
        public async Task<IActionResult> SubmitEnquiry([FromBody] CreateEnquiryRequest request)
        {
            if (request != null && (!request.CampusId.HasValue || request.CampusId.Value <= 0))
            {
                request.CampusId = 1;
            }

            if (!ModelState.IsValid)
            {
                return BadRequest(new { success = false, message = "Invalid enquiry submission data.", errors = ModelState });
            }

            try
            {
                var created = await _enquiryService.SubmitPublicEnquiryAsync(request);
                if (_realtimeEventService != null)
                {
                    _ = _realtimeEventService.PublishDomainEventAsync(new DomainEventPayload
                    {
                        Module = "Enquiries",
                        Action = "Created",
                        CampusId = created?.CampusId,
                        EntityId = created?.Id.ToString()
                    });
                }
                return StatusCode(201, new { success = true, message = "Your enquiry has been received. Our team will contact you shortly.", data = created });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error creating public enquiry: {Message}", ex.Message);
                return StatusCode(500, new { success = false, message = "Unable to process enquiry at this time. Please try again or call us directly." });
            }
        }

        /// <summary>
        /// Retrieves enquiries with optional filtering for Receptionists, Admins, and Principals.
        /// </summary>
        [HttpGet]
        [Authorize]
        public async Task<IActionResult> ListEnquiries(
            [FromQuery] int? campusId = null,
            [FromQuery] string? status = null,
            [FromQuery] string? search = null,
            [FromQuery] string? enquiryType = null,
            [FromQuery] int page = 1,
            [FromQuery] int pageSize = 20)
        {
            if (campusId == Filters.TenantIsolationActionFilter.NoCampusSentinel)
            {
                return Ok(new
                {
                    success = true,
                    data = Enumerable.Empty<object>(),
                    totalCount = 0,
                    page,
                    pageSize,
                    totalPages = 0
                });
            }

            try
            {
                var userRole = User.FindFirstValue(ClaimTypes.Role) ?? User.FindFirstValue("role") ?? "";
                bool isSuperAdmin = User.IsInRole("Super Admin") || string.Equals(userRole, "Super Admin", StringComparison.OrdinalIgnoreCase) || string.Equals(userRole, "SuperAdmin", StringComparison.OrdinalIgnoreCase);

                if (!isSuperAdmin && (string.Equals(enquiryType, "PlatformLead", StringComparison.OrdinalIgnoreCase) || string.Equals(enquiryType, "Demo Request", StringComparison.OrdinalIgnoreCase)))
                {
                    return StatusCode(403, new { success = false, message = "Access denied: Only Super Admin can view platform sales leads and demo requests." });
                }

                var (items, totalCount) = await _enquiryService.ListEnquiriesAsync(campusId, status, search, page, pageSize, enquiryType, isSuperAdmin);
                return Ok(new
                {
                    success = true,
                    data = items,
                    totalCount,
                    page,
                    pageSize,
                    totalPages = (int)Math.Ceiling((double)totalCount / pageSize)
                });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error listing enquiries: {Message}", ex.Message);
                return StatusCode(500, new { success = false, message = "Failed to load enquiries." });
            }
        }

        /// <summary>
        /// Retrieves enquiry aggregate statistics (New, In Progress, Contacted, Resolved, Today).
        /// </summary>
        [HttpGet("stats")]
        [Authorize]
        public async Task<IActionResult> GetStats([FromQuery] int? campusId = null, [FromQuery] string? enquiryType = null)
        {
            if (campusId == Filters.TenantIsolationActionFilter.NoCampusSentinel)
            {
                return Ok(new { success = true, data = new EnquiryStatsDto() });
            }

            try
            {
                var userRole = User.FindFirstValue(ClaimTypes.Role) ?? User.FindFirstValue("role") ?? "";
                bool isSuperAdmin = User.IsInRole("Super Admin") || string.Equals(userRole, "Super Admin", StringComparison.OrdinalIgnoreCase) || string.Equals(userRole, "SuperAdmin", StringComparison.OrdinalIgnoreCase);
                var stats = await _enquiryService.GetStatsAsync(campusId, isSuperAdmin, enquiryType);
                return Ok(new { success = true, data = stats });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error retrieving enquiry stats: {Message}", ex.Message);
                return StatusCode(500, new { success = false, message = "Failed to load enquiry metrics." });
            }
        }

        /// <summary>
        /// Retrieves a single enquiry by its primary key.
        /// </summary>
        [HttpGet("{id:int}")]
        [Authorize]
        public async Task<IActionResult> GetEnquiryById(int id)
        {
            try
            {
                var enquiry = await _enquiryService.GetEnquiryByIdAsync(id);
                if (enquiry == null) return NotFound(new { success = false, message = "Enquiry not found." });
                return Ok(new { success = true, data = enquiry });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error retrieving enquiry {Id}: {Message}", id, ex.Message);
                return StatusCode(500, new { success = false, message = "Failed to load enquiry details." });
            }
        }

        /// <summary>
        /// Atomically takes exclusive charge of an inquiry. Enforces that only one staff member can hold ownership.
        /// Returns 409 Conflict if another user has already taken charge.
        /// </summary>
        [HttpPost("{id:int}/take-charge")]
        [Authorize]
        public async Task<IActionResult> TakeCharge(int id, [FromBody] TakeChargeRequest? request)
        {
            try
            {
                int? userId = request?.UserId;
                if (!userId.HasValue)
                {
                    var idClaim = User.FindFirstValue(ClaimTypes.NameIdentifier);
                    if (int.TryParse(idClaim, out int uid)) userId = uid;
                }

                string staffName = request?.StaffName 
                    ?? User.FindFirstValue(ClaimTypes.Name) 
                    ?? User.FindFirstValue("fullName") 
                    ?? User.FindFirstValue(ClaimTypes.Email) 
                    ?? "Staff Member";

                string rawRole = request?.Role
                    ?? User.FindFirstValue(ClaimTypes.Role)
                    ?? User.FindFirstValue("role")
                    ?? User.FindFirstValue("roleName")
                    ?? "Staff";

                string role = NormalizeEnquiryRole(rawRole);

                var result = await _enquiryService.TakeChargeAsync(id, userId, request?.StaffId, staffName, role);

                if (result.AlreadyClaimedByOther)
                {
                    return StatusCode(409, new
                    {
                        success = false,
                        conflict = true,
                        message = result.Message,
                        claimedBy = result.ClaimedBy,
                        data = result.Enquiry
                    });
                }

                if (!result.Success)
                {
                    return BadRequest(new { success = false, message = result.Message });
                }

                if (_realtimeEventService != null)
                {
                    _ = _realtimeEventService.PublishDomainEventAsync(new DomainEventPayload
                    {
                        Module = "Enquiries",
                        Action = "Updated",
                        CampusId = result.Enquiry?.CampusId,
                        EntityId = id.ToString()
                    });
                }

                return Ok(new
                {
                    success = true,
                    message = result.Message,
                    data = result.Enquiry
                });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error taking charge of enquiry {Id}: {Message}", id, ex.Message);
                return StatusCode(500, new { success = false, message = "Failed to take charge of enquiry." });
            }
        }

        /// <summary>
        /// Retrieves the complete historical audit trail of an inquiry.
        /// </summary>
        [HttpGet("{id:int}/history")]
        [Authorize]
        public async Task<IActionResult> GetEnquiryHistory(int id)
        {
            try
            {
                var history = await _enquiryService.GetActivitiesAsync(id);
                return Ok(new { success = true, data = history });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error retrieving history for enquiry {Id}: {Message}", id, ex.Message);
                return StatusCode(500, new { success = false, message = "Failed to load enquiry history." });
            }
        }

        /// <summary>
        /// Updates the enquiry status, logs notes, and records contact action.
        /// </summary>
        [HttpPut("{id:int}/status")]
        [Authorize]
        public async Task<IActionResult> UpdateStatus(int id, [FromBody] UpdateEnquiryStatusRequest request)
        {
            if (!ModelState.IsValid)
            {
                return BadRequest(new { success = false, message = "Invalid status update payload.", errors = ModelState });
            }

            try
            {
                int? userId = request.HandledByUserId;
                if (!userId.HasValue)
                {
                    var idClaim = User.FindFirstValue(ClaimTypes.NameIdentifier);
                    if (int.TryParse(idClaim, out int uid)) userId = uid;
                }

                // Auto-fill staff name and role from claims if not provided
                if (string.IsNullOrWhiteSpace(request.HandledByStaffName))
                {
                    request.HandledByStaffName = User.FindFirstValue(ClaimTypes.Name) 
                        ?? User.FindFirstValue("fullName") 
                        ?? User.FindFirstValue(ClaimTypes.Email) 
                        ?? "Staff";
                }

                if (string.IsNullOrWhiteSpace(request.HandledByRole))
                {
                    var rawRole = User.FindFirstValue(ClaimTypes.Role)
                        ?? User.FindFirstValue("role")
                        ?? User.FindFirstValue("roleName")
                        ?? "Staff";

                    request.HandledByRole = NormalizeEnquiryRole(rawRole);
                }
                else
                {
                    request.HandledByRole = NormalizeEnquiryRole(request.HandledByRole);
                }

                bool updated = await _enquiryService.UpdateStatusAsync(id, request, userId, request.HandledByStaffName, request.HandledByRole);
                if (!updated) return NotFound(new { success = false, message = "Enquiry not found or could not be updated." });

                var refreshed = await _enquiryService.GetEnquiryByIdAsync(id);
                if (_realtimeEventService != null)
                {
                    _ = _realtimeEventService.PublishDomainEventAsync(new DomainEventPayload
                    {
                        Module = "Enquiries",
                        Action = "Updated",
                        CampusId = refreshed?.CampusId,
                        EntityId = id.ToString()
                    });
                }
                return Ok(new { success = true, message = "Enquiry status updated successfully.", data = refreshed });
            }
            catch (UnauthorizedAccessException ex)
            {
                return StatusCode(403, new { success = false, message = ex.Message });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error updating enquiry status {Id}: {Message}", id, ex.Message);
                return StatusCode(500, new { success = false, message = "Failed to update enquiry status." });
            }
        }

        private static string NormalizeEnquiryRole(string? rawRole)
        {
            var cleaned = (rawRole ?? string.Empty).Trim();
            var norm = cleaned.ToLowerInvariant().Replace("_", " ").Replace("-", " ");
            if (norm == "superadmin" || norm.Contains("super admin")) return "Super Admin";
            if (norm.Contains("admin")) return "Admin";
            if (norm.Contains("principal")) return "Principal";
            if (norm.Contains("reception")) return "Receptionist";
            return string.IsNullOrWhiteSpace(cleaned) ? "Staff" : cleaned;
        }

        /// <summary>
        /// Public endpoint to fetch active contact details for the landing page.
        /// </summary>
        [HttpGet("contact-config")]
        [AllowAnonymous]
        public async Task<IActionResult> GetLandingContactConfig([FromQuery] int? campusId = null)
        {
            try
            {
                var config = await _enquiryService.GetLandingContactConfigAsync(campusId);
                return Ok(new { success = true, data = config });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error fetching landing contact config: {Message}", ex.Message);
                return StatusCode(500, new { success = false, message = "Failed to load contact information." });
            }
        }

        /// <summary>
        /// Admin & Principal endpoint to update active public contact details.
        /// </summary>
        [HttpPut("contact-config")]
        [Authorize]
        public async Task<IActionResult> SaveLandingContactConfig([FromBody] SaveLandingContactConfigRequest request)
        {
            if (!ModelState.IsValid)
            {
                return BadRequest(new { success = false, message = "Invalid contact configuration data.", errors = ModelState });
            }

            try
            {
                int? userId = null;
                var userIdClaim = User.FindFirstValue(ClaimTypes.NameIdentifier);
                if (int.TryParse(userIdClaim, out int parsedId)) userId = parsedId;

                bool saved = await _enquiryService.SaveLandingContactConfigAsync(request, userId);
                if (!saved) return BadRequest(new { success = false, message = "Could not save contact configuration." });

                var refreshed = await _enquiryService.GetLandingContactConfigAsync(request.CampusId);
                return Ok(new { success = true, message = "Landing contact configuration saved successfully.", data = refreshed });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error saving landing contact config: {Message}", ex.Message);
                return StatusCode(500, new { success = false, message = "Failed to save contact configuration." });
            }
        }
    }
}
