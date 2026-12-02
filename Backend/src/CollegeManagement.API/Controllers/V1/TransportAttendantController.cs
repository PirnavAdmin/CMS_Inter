using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using System.Security.Claims;
using CollegeManagement.API.Dtos.Transport.Attendant;
using CollegeManagement.API.Helpers;
using CollegeManagement.API.Services.Interfaces;

namespace CollegeManagement.API.Controllers
{
    [ApiController]
    [Route("api/v1/transport/attendants")]
    [Authorize(Roles = "Transport Manager,Admin,Super Admin,Principal")]
    public class TransportAttendantController : ControllerBase
    {
        private readonly ITransportAttendantService _service;

        public TransportAttendantController(ITransportAttendantService service)
        {
            _service = service;
        }

        [HttpGet]
        public async Task<IActionResult> GetAll([FromQuery] TransportAttendantFilterDto filter)
        {
            try
            {
                var resolvedCampusId = CampusContextResolver.ResolveAndValidateCampusId(User, filter.CampusId);
                if (filter.CampusId.HasValue && filter.CampusId.Value > 0)
                {
                    filter.CampusId = resolvedCampusId;
                }
                else if (resolvedCampusId > 0)
                {
                    filter.CampusId = resolvedCampusId;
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
                return this.ToActionResult(ex, "Failed to retrieve bus attendants.");
            }
        }

        [HttpGet("{id}")]
        public async Task<IActionResult> GetById(string id)
        {
            try
            {
                var result = await _service.GetByIdOrNameAsync(id);
                if (result != null) return Ok(result);

                return NotFound(new { success = false, message = "Bus attendant not found." });
            }
            catch (Exception ex)
            {
                return this.ToActionResult(ex, "Failed to retrieve bus attendant.");
            }
        }

        [HttpPost]
        public async Task<IActionResult> Create([FromBody] CreateTransportAttendantDto dto)
        {
            try
            {
                var id = await _service.CreateAsync(dto, GetCurrentUserId());
                var result = await _service.GetByIdAsync(id);

                return StatusCode(StatusCodes.Status201Created, new
                {
                    success = true,
                    message = "Bus attendant created successfully.",
                    data = result
                });
            }
            catch (Exception ex)
            {
                return this.ToActionResult(ex, "Failed to create bus attendant.");
            }
        }

        [HttpPut("{id}")]
        public async Task<IActionResult> Update(string id, [FromBody] UpdateTransportAttendantDto dto)
        {
            try
            {
                var existing = await _service.GetByIdOrNameAsync(id);
                if (existing == null)
                {
                    return NotFound(new { success = false, message = "Bus attendant not found." });
                }

                var updated = await _service.UpdateAsync(existing.AttendantId, dto, GetCurrentUserId());
                if (updated)
                {
                    var updatedDto = await _service.GetByIdAsync(existing.AttendantId);
                    return Ok(new { success = true, message = "Bus attendant updated successfully.", data = updatedDto });
                }

                return BadRequest(new { success = false, message = "Failed to update bus attendant." });
            }
            catch (Exception ex)
            {
                return this.ToActionResult(ex, "Failed to update bus attendant.");
            }
        }

        [HttpDelete("{id}")]
        public async Task<IActionResult> Delete(string id)
        {
            try
            {
                var existing = await _service.GetByIdOrNameAsync(id);
                if (existing == null)
                {
                    return NotFound(new { success = false, message = "Bus attendant not found." });
                }

                var deleted = await _service.DeleteAsync(existing.AttendantId, GetCurrentUserId());
                if (!deleted)
                {
                    return NotFound(new { success = false, message = "Bus attendant not found." });
                }

                return Ok(new { success = true, message = "Bus attendant deleted successfully." });
            }
            catch (Exception ex)
            {
                return this.ToActionResult(ex, "Failed to delete bus attendant.");
            }
        }

        private long? GetCurrentUserId()
        {
            var claim = User.FindFirst("UserId")
                     ?? User.FindFirst(ClaimTypes.NameIdentifier)
                     ?? User.FindFirst("sub");

            if (claim != null && long.TryParse(claim.Value, out var id) && id > 0)
                return id;

            return null;
        }
    }
}
