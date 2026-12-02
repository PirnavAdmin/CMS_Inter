using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using CollegeManagement.API.Dtos.Transport.VehicleAssignment;
using CollegeManagement.API.Helpers;
using CollegeManagement.API.Services.Interfaces;
using System;
using System.Security.Claims;
using System.Threading.Tasks;

namespace CollegeManagement.API.Controllers
{
    [ApiController]
    [Route("api/v1/transport/vehicle-assignments")]
    [Authorize(Roles = "Transport Manager,Admin,Super Admin,Principal")]
    public class TransportVehicleAssignmentController : ControllerBase
    {
        private readonly ITransportVehicleAssignmentService _service;
        private readonly INotificationService? _notificationService;

        public TransportVehicleAssignmentController(
            ITransportVehicleAssignmentService service,
            INotificationService? notificationService = null)
        {
            _service = service;
            _notificationService = notificationService;
        }

        private long? GetCurrentUserId() =>
            User.FindFirst(ClaimTypes.NameIdentifier)?.Value is string s && long.TryParse(s, out var u) ? u : (long?)null;

        [HttpGet]
        public async Task<IActionResult> GetAll([FromQuery] TransportVehicleAssignmentFilterDto filter)
        {
            try
            {
                if (!filter.CampusId.HasValue || filter.CampusId.Value <= 0)
                {
                    filter.CampusId = CampusContextResolver.ResolveCampusId(User, Request, filter.CampusId);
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
                return this.ToActionResult(ex, "Failed to retrieve vehicle assignments.");
            }
        }

        [HttpGet("{id}")]
        public async Task<IActionResult> GetById(string id)
        {
            try
            {
                if (long.TryParse(id, out long assignmentId) && assignmentId > 0)
                {
                    var result = await _service.GetByIdAsync(assignmentId);
                    if (result != null) return Ok(result);
                }

                return NotFound(new { success = false, message = "Vehicle assignment not found." });
            }
            catch (Exception ex)
            {
                return this.ToActionResult(ex, "Failed to retrieve vehicle assignment.");
            }
        }

        [HttpPost]
        public async Task<IActionResult> Create([FromBody] CreateTransportVehicleAssignmentDto dto)
        {
            try
            {
                if (dto == null)
                    return BadRequest(new { success = false, message = "Request body is required." });

                if (!dto.CampusId.HasValue || dto.CampusId.Value <= 0)
                {
                    dto.CampusId = CampusContextResolver.ResolveCampusId(User, Request, dto.CampusId);
                }
                if (!dto.CollegeId.HasValue || dto.CollegeId.Value <= 0)
                {
                    dto.CollegeId = CampusContextResolver.ResolveCollegeId(User, Request);
                }

                var id = await _service.CreateAsync(dto, GetCurrentUserId());
                var result = await _service.GetByIdAsync(id);

                if (_notificationService != null && dto.DriverId > 0)
                {
                    try
                    {
                        var routeName = result?.RouteName ?? $"Route #{dto.RouteId}";
                        var busNum = result?.VehicleNumber ?? $"Vehicle #{dto.VehicleId}";
                        var shift = dto.Shift ?? "Morning";
                        var effDate = (dto.EffectiveFrom != default ? dto.EffectiveFrom : DateTime.UtcNow).ToString("yyyy-MM-dd");

                        await _notificationService.SendToStaffAsync(
                            (int)dto.DriverId,
                            "Route & Vehicle Assignment",
                            $"You have been assigned to Vehicle {busNum} on route {routeName} for {shift} Shift effective {effDate}.",
                            "Transport",
                            (int)id,
                            "/driver/dashboard");

                        await _notificationService.SendToRolesAsync(
                            new[] { "Transport Manager", "Admin" },
                            null,
                            "New Vehicle Assignment",
                            $"Vehicle {busNum} assigned to Driver #{dto.DriverId} on route {routeName} ({shift} Shift).",
                            "Transport",
                            (int)id,
                            "/dashboard/transport/assignments");
                    }
                    catch { }
                }

                return Ok(new
                {
                    success = true,
                    message = "Vehicle assigned successfully.",
                    data = result ?? new TransportVehicleAssignmentDto
                    {
                        AssignmentId = id,
                        RouteId = dto.RouteId,
                        VehicleId = dto.VehicleId,
                        DriverId = (int)dto.DriverId,
                        Shift = dto.Shift ?? "Morning",
                        Status = dto.Status
                    }
                });
            }
            catch (Exception ex)
            {
                return this.ToActionResult(ex, "Failed to create vehicle assignment.");
            }
        }

        [HttpPut("{id}")]
        public async Task<IActionResult> Update(string id, [FromBody] UpdateTransportVehicleAssignmentDto dto)
        {
            try
            {
                if (dto == null)
                    return BadRequest(new { success = false, message = "Request body is required." });

                if (!long.TryParse(id, out long targetId) || targetId <= 0)
                    return BadRequest(new { success = false, message = $"Invalid vehicle assignment ID '{id}'." });

                if (!dto.CampusId.HasValue || dto.CampusId.Value <= 0)
                {
                    dto.CampusId = CampusContextResolver.ResolveCampusId(User, Request, dto.CampusId);
                }
                if (!dto.CollegeId.HasValue || dto.CollegeId.Value <= 0)
                {
                    dto.CollegeId = CampusContextResolver.ResolveCollegeId(User, Request);
                }

                var updated = await _service.UpdateAsync(targetId, dto, GetCurrentUserId());
                if (!updated)
                    return NotFound(new { success = false, message = $"Vehicle assignment {targetId} not found." });

                var updatedDto = await _service.GetByIdAsync(targetId);

                if (_notificationService != null && dto.DriverId > 0)
                {
                    try
                    {
                        var routeName = updatedDto?.RouteName ?? $"Route #{dto.RouteId}";
                        var busNum = updatedDto?.VehicleNumber ?? $"Vehicle #{dto.VehicleId}";
                        var shift = dto.Shift ?? "Shift";

                        await _notificationService.SendToStaffAsync(
                            (int)dto.DriverId,
                            "Route Change / Reassignment",
                            $"Route assignment modified: You are now re-routed to {routeName} ({busNum}, {shift} Shift).",
                            "Transport",
                            (int)targetId,
                            "/driver/dashboard");
                    }
                    catch { }
                }

                return Ok(new { success = true, message = "Assignment updated successfully.", data = updatedDto });
            }
            catch (Exception ex)
            {
                return this.ToActionResult(ex, "Failed to update vehicle assignment.");
            }
        }

        [HttpDelete("{id}")]
        public async Task<IActionResult> Delete(string id)
        {
            try
            {
                if (!long.TryParse(id, out long assignmentId) || assignmentId <= 0)
                    return BadRequest(new { success = false, message = $"Invalid vehicle assignment ID '{id}'." });

                var deleted = await _service.DeleteAsync(assignmentId, GetCurrentUserId());
                if (!deleted)
                    return NotFound(new { success = false, message = $"Vehicle assignment {assignmentId} not found." });

                return Ok(new { success = true, message = "Assignment deleted successfully." });
            }
            catch (Exception ex)
            {
                return this.ToActionResult(ex, "Failed to delete vehicle assignment.");
            }
        }

        [HttpPut("{id}/reassign")]
        public async Task<IActionResult> Reassign(string id, [FromBody] UpdateTransportVehicleAssignmentDto dto)
        {
            return await Update(id, dto);
        }
    }
}
