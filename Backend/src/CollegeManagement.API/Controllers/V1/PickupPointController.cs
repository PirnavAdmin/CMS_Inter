using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using CollegeManagement.API.Dtos.Transport.PickupPoint;
using CollegeManagement.API.Helpers;
using CollegeManagement.API.Services.Interfaces;

namespace CollegeManagement.API.Controllers
{
    [ApiController]
    [Route("api/v1/transport/pickup-points")]
    [Authorize]
    public class PickupPointController : ControllerBase
    {
        private readonly IPickupPointService _service;

        public PickupPointController(IPickupPointService service)
        {
            _service = service;
        }

        [HttpGet]
        public async Task<IActionResult> GetAll([FromQuery] PickupPointFilterDto filter)
        {
            try
            {
                if (!filter.CampusId.HasValue || filter.CampusId.Value <= 0)
                {
                    filter.CampusId = CampusContextResolver.ResolveCampusId(User, Request, filter.CampusId.HasValue ? (int)filter.CampusId.Value : null);
                }
                if (!filter.CollegeId.HasValue || filter.CollegeId.Value <= 0)
                {
                    filter.CollegeId = CampusContextResolver.ResolveCollegeId(User, Request);
                }

                var result = await _service.GetAllAsync(filter);
                return Ok(result);
            }
            catch (Exception ex)
            {
                return this.ToActionResult(ex, "Failed to retrieve pickup points.");
            }
        }

        [HttpGet("{id}")]
        public async Task<IActionResult> GetById(string id)
        {
            try
            {
                var result = await _service.GetByIdOrNameAsync(id);
                if (result != null) return Ok(result);

                return NotFound(new { success = false, message = "Pickup point not found." });
            }
            catch (Exception ex)
            {
                return this.ToActionResult(ex, "Failed to retrieve pickup point.");
            }
        }

        [HttpPost]
        [Authorize(Roles = "Transport Manager,Admin,Super Admin,Principal")]
        public async Task<IActionResult> Create([FromBody] CreatePickupPointDto dto)
        {
            try
            {
                if (dto == null)
                    return BadRequest(new { success = false, message = "Request body is required." });

                if ((!dto.CampusId.HasValue || dto.CampusId.Value <= 0))
                {
                    var resolvedCampus = CampusContextResolver.ResolveCampusId(User, Request, null);
                    if (resolvedCampus > 0) dto.CampusId = resolvedCampus;
                }

                var userId = User.FindFirst(System.Security.Claims.ClaimTypes.NameIdentifier)?.Value is string s && long.TryParse(s, out var u) ? u : (long?)null;
                var id = await _service.CreateAsync(dto, userId);
                var result = await _service.GetByIdAsync(id);

                return StatusCode(StatusCodes.Status201Created, new
                {
                    success = true,
                    message = "Pickup Point created successfully.",
                    data = result
                });
            }
            catch (Exception ex)
            {
                return this.ToActionResult(ex, "Failed to create pickup point.");
            }
        }

        [HttpPut("{id}")]
        [Authorize(Roles = "Transport Manager,Admin,Super Admin,Principal")]
        public async Task<IActionResult> Update(string id, [FromBody] UpdatePickupPointDto dto)
        {
            try
            {
                if (dto == null)
                    return BadRequest(new { success = false, message = "Request body is required." });

                var existing = await _service.GetByIdOrNameAsync(id);
                if (existing == null)
                    return NotFound(new { success = false, message = "Pickup point not found." });

                var userId = User.FindFirst(System.Security.Claims.ClaimTypes.NameIdentifier)?.Value is string s && long.TryParse(s, out var u) ? u : (long?)null;
                var updated = await _service.UpdateAsync(existing.PickupPointId, dto, userId);
                if (!updated)
                    return NotFound(new { success = false, message = "Pickup point not found." });

                var updatedDto = await _service.GetByIdAsync(existing.PickupPointId);
                return Ok(new { success = true, message = "Pickup Point updated successfully.", data = updatedDto });
            }
            catch (Exception ex)
            {
                return this.ToActionResult(ex, "Failed to update pickup point.");
            }
        }

        [HttpDelete("{id}")]
        [Authorize(Roles = "Transport Manager,Admin,Super Admin,Principal")]
        public async Task<IActionResult> Delete(string id)
        {
            try
            {
                var existing = await _service.GetByIdOrNameAsync(id);
                if (existing == null)
                    return NotFound(new { success = false, message = "Pickup point not found." });

                var userId = User.FindFirst(System.Security.Claims.ClaimTypes.NameIdentifier)?.Value is string s && long.TryParse(s, out var u) ? u : (long?)null;
                var deleted = await _service.DeleteAsync(existing.PickupPointId, userId);
                if (!deleted)
                    return NotFound(new { success = false, message = "Pickup point not found." });

                return Ok(new { success = true, message = "Pickup Point deleted successfully." });
            }
            catch (Exception ex)
            {
                return this.ToActionResult(ex, "Failed to delete pickup point.");
            }
        }
    }
}
