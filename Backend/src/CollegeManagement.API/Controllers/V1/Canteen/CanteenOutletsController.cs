using Asp.Versioning;
using CollegeManagement.API.DTOs.Canteen.Outlets;
using CollegeManagement.API.Helpers.Canteen;
using CollegeManagement.API.Services.Interfaces.Canteen;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace CollegeManagement.API.Controllers.V1.Canteen
{
    [ApiController]
    [ApiVersion("1.0")]
    [Authorize]
    [Route("api/v{version:apiVersion}/canteen-outlets")]
    [Produces("application/json")]
    [Tags("Canteen Outlets")]
    public class CanteenOutletsController : ControllerBase
    {
        private readonly ICanteenOutletService _service;
        private readonly ILogger<CanteenOutletsController> _logger;

        public CanteenOutletsController(
            ICanteenOutletService service,
            ILogger<CanteenOutletsController> logger)
        {
            _service = service;
            _logger = logger;
        }

        /// <summary>
        /// Retrieves active CMS staff members holding canteen-related roles (Canteen Admin, Canteen Staff/Chef, Cashier)
        /// </summary>
        [HttpGet("staff-options")]
        [Authorize(Policy = "RequireCanteenAdmin")]
        [ProducesResponseType(typeof(CanteenApiResponse<IEnumerable<CanteenStaffOptionDto>>), StatusCodes.Status200OK)]
        public async Task<IActionResult> GetStaffOptions()
        {
            var campusId = User.ResolveCampusId(Request);
            var response = await _service.GetCanteenStaffOptionsAsync(campusId);
            return Ok(response);
        }

        /// <summary>
        /// Retrieves the active canteen outlet assigned to the currently authenticated chef or cashier (or null if unassigned)
        /// </summary>
        [HttpGet("my-assigned")]
        [Authorize]
        [ProducesResponseType(typeof(CanteenApiResponse<CanteenOutletDto?>), StatusCodes.Status200OK)]
        public async Task<IActionResult> GetMyAssigned()
        {
            var userId = User.ResolveUserId();
            if (userId <= 0)
            {
                return Unauthorized(CanteenApiResponse<CanteenOutletDto?>.Fail("User identity could not be verified.", statusCode: 401));
            }
            var campusId = User.ResolveCampusId(Request);
            var userName = User.ResolveUserName();
            var userEmail = User.FindFirst(System.Security.Claims.ClaimTypes.Email)?.Value
                         ?? User.FindFirst("email")?.Value;
            var response = await _service.GetMyAssignedOutletAsync(userId, campusId, userName, userEmail);
            return Ok(response);
        }

        /// <summary>
        /// Retrieves all canteen outlets for the caller's institution, with optional status and search filters
        /// </summary>
        [HttpGet]
        [ProducesResponseType(typeof(CanteenApiResponse<IEnumerable<CanteenOutletDto>>), StatusCodes.Status200OK)]
        public async Task<IActionResult> GetAll([FromQuery] string? status = null, [FromQuery] string? search = null)
        {
            var campusId = User.ResolveCampusId(Request);
            var response = await _service.GetAllAsync(campusId, status, search);
            return Ok(response);
        }

        /// <summary>
        /// Retrieves summary statistics across outlets (Total, Active, Inactive, Revenue)
        /// </summary>
        [HttpGet("stats")]
        [ProducesResponseType(typeof(CanteenApiResponse<CanteenOutletStatsDto>), StatusCodes.Status200OK)]
        public async Task<IActionResult> GetStats()
        {
            var campusId = User.ResolveCampusId(Request);
            var response = await _service.GetStatsAsync(campusId);
            return Ok(response);
        }

        /// <summary>
        /// Retrieves details of a specific canteen outlet by ID
        /// </summary>
        [HttpGet("{id:int}")]
        [ProducesResponseType(typeof(CanteenApiResponse<CanteenOutletDto>), StatusCodes.Status200OK)]
        [ProducesResponseType(typeof(CanteenApiResponse<CanteenOutletDto>), StatusCodes.Status404NotFound)]
        public async Task<IActionResult> GetById([FromRoute] int id)
        {
            var campusId = User.ResolveCampusId(Request);
            var response = await _service.GetByIdAsync(id, campusId);
            if (!response.Success)
            {
                return StatusCode(response.StatusCode, response);
            }

            return Ok(response);
        }

        /// <summary>
        /// Creates a new canteen outlet (Admin / Canteen Manager role required)
        /// </summary>
        [HttpPost]
        [Authorize(Policy = "RequireCanteenAdmin")]
        [ProducesResponseType(typeof(CanteenApiResponse<CanteenOutletDto>), StatusCodes.Status201Created)]
        [ProducesResponseType(typeof(CanteenApiResponse<CanteenOutletDto>), StatusCodes.Status400BadRequest)]
        public async Task<IActionResult> Create([FromBody] CreateCanteenOutletDto dto)
        {
            if (!ModelState.IsValid)
            {
                var errors = ModelState.Values.SelectMany(v => v.Errors).Select(e => e.ErrorMessage).ToList();
                return BadRequest(CanteenApiResponse<CanteenOutletDto>.Fail("Validation failed.", errors));
            }

            var campusId = User.ResolveCampusId(Request);
            var userId = User.ResolveUserId();
            var userName = User.ResolveUserName();

            var response = await _service.CreateAsync(campusId, dto, userId, userName);
            if (!response.Success)
            {
                return StatusCode(response.StatusCode, response);
            }

            return CreatedAtAction(nameof(GetById), new { version = "1.0", id = response.Data?.OutletId }, response);
        }

        /// <summary>
        /// Updates an existing canteen outlet's details (Admin / Canteen Manager role required)
        /// </summary>
        [HttpPut("{id:int}")]
        [Authorize(Policy = "RequireCanteenAdmin")]
        [ProducesResponseType(typeof(CanteenApiResponse<CanteenOutletDto>), StatusCodes.Status200OK)]
        [ProducesResponseType(typeof(CanteenApiResponse<CanteenOutletDto>), StatusCodes.Status400BadRequest)]
        [ProducesResponseType(typeof(CanteenApiResponse<CanteenOutletDto>), StatusCodes.Status404NotFound)]
        public async Task<IActionResult> Update([FromRoute] int id, [FromBody] UpdateCanteenOutletDto dto)
        {
            if (!ModelState.IsValid)
            {
                var errors = ModelState.Values.SelectMany(v => v.Errors).Select(e => e.ErrorMessage).ToList();
                return BadRequest(CanteenApiResponse<CanteenOutletDto>.Fail("Validation failed.", errors));
            }

            var campusId = User.ResolveCampusId(Request);
            var userId = User.ResolveUserId();
            var userName = User.ResolveUserName();

            var response = await _service.UpdateAsync(id, campusId, dto, userId, userName);
            if (!response.Success)
            {
                return StatusCode(response.StatusCode, response);
            }

            return Ok(response);
        }

        /// <summary>
        /// Toggles active/inactive status of an outlet (Admin / Canteen Manager role required)
        /// </summary>
        [HttpPatch("{id:int}/status")]
        [Authorize(Policy = "RequireCanteenAdmin")]
        [ProducesResponseType(typeof(CanteenApiResponse<CanteenOutletDto>), StatusCodes.Status200OK)]
        [ProducesResponseType(typeof(CanteenApiResponse<CanteenOutletDto>), StatusCodes.Status400BadRequest)]
        [ProducesResponseType(typeof(CanteenApiResponse<CanteenOutletDto>), StatusCodes.Status404NotFound)]
        public async Task<IActionResult> ToggleStatus([FromRoute] int id, [FromBody] ToggleOutletStatusDto dto)
        {
            var campusId = User.ResolveCampusId(Request);
            var userId = User.ResolveUserId();
            var userName = User.ResolveUserName();

            var response = await _service.ToggleStatusAsync(id, campusId, dto.Status, userId, userName);
            if (!response.Success)
            {
                return StatusCode(response.StatusCode, response);
            }

            return Ok(response);
        }

        /// <summary>
        /// Deletes an outlet (Admin / Canteen Manager role required)
        /// </summary>
        [HttpDelete("{id:int}")]
        [Authorize(Policy = "RequireCanteenAdmin")]
        [ProducesResponseType(typeof(CanteenApiResponse<bool>), StatusCodes.Status200OK)]
        [ProducesResponseType(typeof(CanteenApiResponse<bool>), StatusCodes.Status404NotFound)]
        public async Task<IActionResult> Delete([FromRoute] int id)
        {
            var campusId = User.ResolveCampusId(Request);
            var userId = User.ResolveUserId();
            var userName = User.ResolveUserName();

            var response = await _service.DeleteAsync(id, campusId, userId, userName);
            if (!response.Success)
            {
                return StatusCode(response.StatusCode, response);
            }

            return Ok(response);
        }

        /// <summary>
        /// Retrieves operational settings for an outlet (auto-expire, hold times, cancellation rule)
        /// </summary>
        [HttpGet("{id:int}/settings")]
        [ProducesResponseType(typeof(CanteenApiResponse<CanteenOutletSettingDto>), StatusCodes.Status200OK)]
        [ProducesResponseType(typeof(CanteenApiResponse<CanteenOutletSettingDto>), StatusCodes.Status404NotFound)]
        public async Task<IActionResult> GetSettings([FromRoute] int id)
        {
            var campusId = User.ResolveCampusId(Request);
            var response = await _service.GetSettingsAsync(id, campusId);
            if (!response.Success)
            {
                return StatusCode(response.StatusCode, response);
            }

            return Ok(response);
        }

        /// <summary>
        /// Updates operational settings for an outlet (Admin / Canteen Manager role required)
        /// </summary>
        [HttpPut("{id:int}/settings")]
        [Authorize(Policy = "RequireCanteenAdmin")]
        [ProducesResponseType(typeof(CanteenApiResponse<CanteenOutletSettingDto>), StatusCodes.Status200OK)]
        [ProducesResponseType(typeof(CanteenApiResponse<CanteenOutletSettingDto>), StatusCodes.Status400BadRequest)]
        [ProducesResponseType(typeof(CanteenApiResponse<CanteenOutletSettingDto>), StatusCodes.Status404NotFound)]
        public async Task<IActionResult> UpdateSettings([FromRoute] int id, [FromBody] UpdateOutletSettingsDto dto)
        {
            if (!ModelState.IsValid)
            {
                var errors = ModelState.Values.SelectMany(v => v.Errors).Select(e => e.ErrorMessage).ToList();
                return BadRequest(CanteenApiResponse<CanteenOutletSettingDto>.Fail("Validation failed.", errors));
            }

            var campusId = User.ResolveCampusId(Request);
            var userId = User.ResolveUserId();
            var userName = User.ResolveUserName();

            var response = await _service.UpdateSettingsAsync(id, campusId, dto, userId, userName);
            if (!response.Success)
            {
                return StatusCode(response.StatusCode, response);
            }

            return Ok(response);
        }
    }
}


