using Asp.Versioning;
using CollegeManagement.API.Data;
using CollegeManagement.API.DTOs.Canteen.Feedback;
using CollegeManagement.API.Helpers.Canteen;
using CollegeManagement.API.Services.Interfaces.Canteen;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace CollegeManagement.API.Controllers.V1.Canteen
{
    [ApiController]
    [ApiVersion("1.0")]
    [Authorize]
    [Route("api/v{version:apiVersion}/canteen-feedback")]
    public class CanteenFeedbackController : ControllerBase
    {
        private readonly ICanteenFeedbackService _feedbackService;
        private readonly AppDbContext _dbContext;

        public CanteenFeedbackController(ICanteenFeedbackService feedbackService, AppDbContext dbContext)
        {
            _feedbackService = feedbackService;
            _dbContext = dbContext;
        }

        [HttpGet]
        public async Task<IActionResult> GetAll([FromQuery] int? outletId, [FromQuery] string? status, [FromQuery] int? rating)
        {
            var campusId = User.ResolveCampusId(Request);
            if (User.IsOutletRestrictedRole())
            {
                var liveOutletId = await CanteenClaimsHelper.ResolveLiveAssignedOutletIdAsync(_dbContext, User, campusId);
                if (!liveOutletId.HasValue)
                {
                    return Ok(CanteenApiResponse<IEnumerable<FeedbackDto>>.SuccessResponse(Array.Empty<FeedbackDto>()));
                }
                outletId = liveOutletId.Value;
            }
            var tickets = await _feedbackService.GetAllAsync(campusId, outletId, status, rating);
            return Ok(CanteenApiResponse<IEnumerable<FeedbackDto>>.SuccessResponse(tickets));
        }

        [HttpGet("{id}")]
        public async Task<IActionResult> GetById(string id)
        {
            var campusId = User.ResolveCampusId(Request);
            var ticket = await _feedbackService.GetByIdAsync(id, campusId);
            if (ticket == null)
            {
                return NotFound(CanteenApiResponse<string>.ErrorResponse($"Ticket with ID {id} was not found."));
            }
            if (User.IsOutletRestrictedRole())
            {
                var liveOutletId = await CanteenClaimsHelper.ResolveLiveAssignedOutletIdAsync(_dbContext, User, campusId);
                if (!liveOutletId.HasValue || ticket.OutletId != liveOutletId.Value)
                {
                    return StatusCode(403, CanteenApiResponse<string>.ErrorResponse("You are not authorized to view this feedback ticket."));
                }
            }
            else
            {
                var role = User.ResolveUserRole();
                bool isAdmin = role.Contains("Admin", StringComparison.OrdinalIgnoreCase) ||
                               role.Contains("Manager", StringComparison.OrdinalIgnoreCase) ||
                               role.Contains("Principal", StringComparison.OrdinalIgnoreCase);
                if (!isAdmin)
                {
                    var callerEmail = User.FindFirst(System.Security.Claims.ClaimTypes.Email)?.Value ?? User.FindFirst("email")?.Value;
                    if (!string.IsNullOrWhiteSpace(ticket.CustomerEmail) && !string.Equals(ticket.CustomerEmail, callerEmail, StringComparison.OrdinalIgnoreCase))
                    {
                        return StatusCode(403, CanteenApiResponse<string>.ErrorResponse("You are not authorized to view this feedback ticket."));
                    }
                }
            }
            return Ok(CanteenApiResponse<FeedbackDto>.SuccessResponse(ticket));
        }

        [HttpPost]
        public async Task<IActionResult> Create([FromBody] CreateFeedbackDto dto)
        {
            if (!ModelState.IsValid)
            {
                var errors = ModelState.Values.SelectMany(v => v.Errors).Select(e => e.ErrorMessage).ToList();
                return BadRequest(CanteenApiResponse<string>.ErrorResponse("Validation failed.", errors));
            }

            var campusId = User.ResolveCampusId(Request);
            var userName = User.ResolveUserName();
            var created = await _feedbackService.CreateAsync(dto, campusId, userName);
            return CreatedAtAction(nameof(GetById), new { id = created.Id }, CanteenApiResponse<FeedbackDto>.SuccessResponse(created, "Feedback submitted successfully."));
        }

        [HttpPost("{id}/resolve")]
        [Authorize(Policy = "RequireCanteenStaffOrAdmin")]
        public async Task<IActionResult> Resolve(string id, [FromBody] ResolveFeedbackDto dto)
        {
            if (!ModelState.IsValid)
            {
                var errors = ModelState.Values.SelectMany(v => v.Errors).Select(e => e.ErrorMessage).ToList();
                return BadRequest(CanteenApiResponse<string>.ErrorResponse("Validation failed.", errors));
            }

            try
            {
                var campusId = User.ResolveCampusId(Request);
                if (User.IsOutletRestrictedRole())
                {
                    var liveOutletId = await CanteenClaimsHelper.ResolveLiveAssignedOutletIdAsync(_dbContext, User, campusId);
                    var existing = await _feedbackService.GetByIdAsync(id, campusId);
                    if (!liveOutletId.HasValue || (existing != null && existing.OutletId != liveOutletId.Value))
                    {
                        return StatusCode(403, CanteenApiResponse<string>.ErrorResponse("You are not authorized to resolve feedback for this outlet."));
                    }
                }
                var userName = User.ResolveUserName();
                var updated = await _feedbackService.ResolveTicketAsync(id, dto, campusId, userName);
                return Ok(CanteenApiResponse<FeedbackDto>.SuccessResponse(updated, $"Ticket resolved with status {updated.Status}."));
            }
            catch (KeyNotFoundException ex)
            {
                return NotFound(CanteenApiResponse<string>.ErrorResponse(ex.Message));
            }
        }
    }
}


