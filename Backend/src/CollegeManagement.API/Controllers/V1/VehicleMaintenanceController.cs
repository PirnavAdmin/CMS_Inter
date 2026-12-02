using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using System.Security.Claims;
using CollegeManagement.API.Dtos.Transport.VehicleMaintenance;
using CollegeManagement.API.Helpers;
using CollegeManagement.API.Services.Interfaces;

namespace CollegeManagement.API.Controllers.V1
{
    [ApiController]
    [Route("api/v1/transport/maintenance")]
    [Authorize(Roles = "Transport Manager,Admin,Super Admin,Principal")]
    [Tags("Vehicle Maintenance")]
    public class VehicleMaintenanceController : ControllerBase
    {
        private readonly IVehicleMaintenanceService _service;

        public VehicleMaintenanceController(IVehicleMaintenanceService service)
        {
            _service = service;
        }

        [HttpGet]
        public async Task<IActionResult> GetAll([FromQuery] VehicleMaintenanceFilterDto filter)
        {
            try
            {
                if (!filter.CampusId.HasValue || filter.CampusId.Value <= 0)
                    filter.CampusId = CampusContextResolver.ResolveCampusId(User, Request, filter.CampusId);
                if (!filter.CollegeId.HasValue || filter.CollegeId.Value <= 0)
                    filter.CollegeId = CampusContextResolver.ResolveCollegeId(User, Request);

                var result = await _service.GetAllAsync(filter);
                return Ok(new { success = true, totalCount = result.TotalCount, data = result.Items });
            }
            catch (Exception ex)
            {
                return this.ToActionResult(ex, "Failed to retrieve maintenance records.");
            }
        }

        [HttpGet("{id}")]
        public async Task<IActionResult> GetById(string id)
        {
            try
            {
                if (long.TryParse(id, out long maintenanceId))
                {
                    var result = await _service.GetByIdAsync(maintenanceId);
                    if (result != null) return Ok(new { success = true, data = result });
                }

                return NotFound(new { success = false, message = "Vehicle maintenance record not found." });
            }
            catch (Exception ex)
            {
                return this.ToActionResult(ex, "Failed to retrieve maintenance record.");
            }
        }

        [HttpPost]
        public async Task<IActionResult> Create([FromBody] CreateVehicleMaintenanceDto dto)
        {
            try
            {
                if (dto == null)
                    return BadRequest(new { success = false, message = "Request body is required." });

                if (!dto.CampusId.HasValue || dto.CampusId.Value <= 0)
                    dto.CampusId = CampusContextResolver.ResolveCampusId(User, Request, dto.CampusId);
                if (!dto.CollegeId.HasValue || dto.CollegeId.Value <= 0)
                    dto.CollegeId = CampusContextResolver.ResolveCollegeId(User, Request);

                var userId = GetUserId();
                var id = await _service.CreateAsync(dto, userId);

                return Ok(new
                {
                    success = true,
                    message = "Vehicle maintenance created successfully.",
                    maintenanceId = id
                });
            }
            catch (Exception ex)
            {
                return this.ToActionResult(ex, "Failed to create vehicle maintenance record.");
            }
        }

        [HttpPut("{id}")]
        public async Task<IActionResult> Update(string id, [FromBody] UpdateVehicleMaintenanceDto dto)
        {
            try
            {
                if (dto == null)
                    return BadRequest(new { success = false, message = "Request body is required." });

                if (!dto.CampusId.HasValue || dto.CampusId.Value <= 0)
                    dto.CampusId = CampusContextResolver.ResolveCampusId(User, Request, dto.CampusId);
                if (!dto.CollegeId.HasValue || dto.CollegeId.Value <= 0)
                    dto.CollegeId = CampusContextResolver.ResolveCollegeId(User, Request);

                if (!long.TryParse(id, out long targetId) || targetId <= 0)
                    return BadRequest(new { success = false, message = $"Invalid maintenance ID '{id}'." });

                var updated = await _service.UpdateAsync(targetId, dto, GetUserId());
                if (!updated)
                    return NotFound(new { success = false, message = "Vehicle maintenance record not found." });

                return Ok(new { success = true, message = "Vehicle maintenance updated successfully." });
            }
            catch (Exception ex)
            {
                return this.ToActionResult(ex, "Failed to update vehicle maintenance record.");
            }
        }

        [HttpDelete("{id}")]
        public async Task<IActionResult> Delete(string id)
        {
            try
            {
                if (!long.TryParse(id, out long maintenanceId) || maintenanceId <= 0)
                    return BadRequest(new { success = false, message = $"Invalid maintenance ID '{id}'." });

                var deleted = await _service.DeleteAsync(maintenanceId, GetUserId());
                if (!deleted)
                    return NotFound(new { success = false, message = "Vehicle maintenance record not found." });

                return Ok(new { success = true, message = "Vehicle maintenance deleted successfully." });
            }
            catch (Exception ex)
            {
                return this.ToActionResult(ex, "Failed to delete vehicle maintenance record.");
            }
        }

        [HttpGet("lookup")]
        public async Task<IActionResult> Lookup()
        {
            try
            {
                var data = await _service.GetLookupAsync();
                return Ok(new { success = true, data });
            }
            catch (Exception ex)
            {
                return this.ToActionResult(ex, "Failed to retrieve maintenance lookup.");
            }
        }

        private long GetUserId()
        {
            var claim = User.FindFirst("UserId") ?? User.FindFirst(ClaimTypes.NameIdentifier);
            if (claim != null && long.TryParse(claim.Value, out var uid) && uid > 0)
                return uid;

            return 1;
        }
    }
}
