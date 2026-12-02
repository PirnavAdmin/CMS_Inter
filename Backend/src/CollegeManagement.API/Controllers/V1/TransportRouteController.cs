using Asp.Versioning;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using CollegeManagement.API.Dtos.Transport;
using CollegeManagement.API.Helpers;
using CollegeManagement.API.Services.Interfaces;
using System;
using System.Threading.Tasks;

namespace CollegeManagement.API.Controllers
{
    [ApiController]
    [ApiVersion("1.0")]
    [Route("api/v{version:apiVersion}/transport/routes")]
    [Authorize]
    public class TransportRoutesController : ControllerBase
    {
        private readonly ITransportRouteService _service;
        private readonly IRealtimeEventService? _realtimeEventService;

        public TransportRoutesController(
            ITransportRouteService service,
            IRealtimeEventService? realtimeEventService = null)
        {
            _service = service;
            _realtimeEventService = realtimeEventService;
        }

        [HttpGet]
        [Authorize(Roles = "Transport Manager,Admin,Super Admin,Principal,Driver,Bus Driver")]
        [ProducesResponseType(typeof(CollegeManagement.API.Common.PagedResult<TransportRouteDto>), StatusCodes.Status200OK)]
        public async Task<IActionResult> GetAll(
            [FromQuery] TransportRouteFilterDto filter)
        {
            try
            {
                if (!filter.CampusId.HasValue || filter.CampusId.Value <= 0)
                {
                    filter.CampusId = CollegeManagement.API.Helpers.CampusContextResolver.ResolveCampusId(User, Request, filter.CampusId);
                }
                if (!filter.CollegeId.HasValue || filter.CollegeId.Value <= 0)
                {
                    filter.CollegeId = CollegeManagement.API.Helpers.CampusContextResolver.ResolveCollegeId(User, Request);
                }

                var result = await _service.GetAllAsync(filter);
                return Ok(result);
            }
            catch (Exception ex)
            {
                return this.ToActionResult(ex, "Failed to retrieve transport routes.");
            }
        }

        [HttpGet("calculate-distance")]
        [Authorize(Roles = "Transport Manager,Admin,Super Admin,Principal")]
        [ProducesResponseType(typeof(DistanceCalculationResultDto), StatusCodes.Status200OK)]
        public async Task<IActionResult> CalculateDistance(
            [FromQuery] string? origin,
            [FromQuery] string? destination,
            [FromQuery] string? startLocation = null,
            [FromQuery] string? endLocation = null,
            CancellationToken ct = default)
        {
            var orig = !string.IsNullOrWhiteSpace(origin) ? origin : startLocation;
            var dest = !string.IsNullOrWhiteSpace(destination) ? destination : endLocation;

            if (string.IsNullOrWhiteSpace(orig) || string.IsNullOrWhiteSpace(dest))
            {
                return BadRequest(new { success = false, message = "Both origin and destination are required." });
            }

            var result = await _service.CalculateDistanceAsync(orig, dest, ct);
            return Ok(result);
        }

        [HttpGet("route-preview")]
        [Authorize(Roles = "Transport Manager,Admin,Super Admin,Principal")]
        [ProducesResponseType(typeof(RoutePreviewResultDto), StatusCodes.Status200OK)]
        public async Task<IActionResult> RoutePreviewGet(
            [FromQuery] double originLat,
            [FromQuery] double originLng,
            [FromQuery] double destLat,
            [FromQuery] double destLng,
            CancellationToken ct = default)
        {
            if (originLat < -90 || originLat > 90 || originLng < -180 || originLng > 180 ||
                destLat < -90 || destLat > 90 || destLng < -180 || destLng > 180)
            {
                return BadRequest(new { success = false, message = "Invalid latitude or longitude coordinates provided." });
            }

            var result = await _service.PreviewRouteAsync(originLat, originLng, destLat, destLng, ct);
            return Ok(result);
        }

        [HttpPost("route-preview")]
        [Authorize(Roles = "Transport Manager,Admin,Super Admin,Principal")]
        [ProducesResponseType(typeof(RoutePreviewResultDto), StatusCodes.Status200OK)]
        public async Task<IActionResult> RoutePreviewPost(
            [FromBody] RoutePreviewRequestDto dto,
            CancellationToken ct = default)
        {
            if (dto == null)
            {
                return BadRequest(new { success = false, message = "Request body is required." });
            }

            return await RoutePreviewGet(dto.OriginLat, dto.OriginLng, dto.DestLat, dto.DestLng, ct);
        }

        [HttpGet("{routeIdOrCode}")]
        [Authorize(Roles = "Transport Manager,Admin,Super Admin,Principal,Driver,Bus Driver")]
        [ProducesResponseType(typeof(TransportRouteDto), StatusCodes.Status200OK)]
        public async Task<IActionResult> GetByIdOrCode(
            string routeIdOrCode)
        {
            try
            {
                var result = await _service.GetByIdOrCodeAsync(routeIdOrCode);

                if (result is null)
                {
                    return NotFound(new { success = false, message = "Transport route not found." });
                }

                return Ok(result);
            }
            catch (Exception ex)
            {
                return this.ToActionResult(ex, "Failed to retrieve transport route.");
            }
        }

        [HttpPost]
        [Authorize(Roles = "Transport Manager,Admin,Super Admin,Principal")]
        public async Task<IActionResult> Create(
            [FromBody] CreateTransportRouteDto dto)
        {
            try
            {
                if (!dto.CampusId.HasValue || dto.CampusId.Value <= 0)
                {
                    dto.CampusId = CollegeManagement.API.Helpers.CampusContextResolver.ResolveCampusId(User, Request, dto.CampusId);
                }

                var userId = User.FindFirst(System.Security.Claims.ClaimTypes.NameIdentifier)?.Value is string s && long.TryParse(s, out var u) ? u : (long?)null;
                long routeId = await _service.CreateAsync(dto, userId);
                _ = _realtimeEventService?.PublishDomainChangeAsync("Transport", "create", dto.CampusId, routeId.ToString());
                TransportRouteDto? result = await _service.GetByIdAsync(routeId);

                return Ok(new
                {
                    success = true,
                    message = "Transport route created successfully.",
                    data = result ?? new TransportRouteDto
                    {
                        RouteId = routeId,
                        RouteCode = dto.RouteCode,
                        RouteName = dto.RouteName,
                        StartLocation = dto.StartLocation,
                        EndLocation = dto.EndLocation,
                        Status = dto.Status ? "Active" : "Inactive"
                    }
                });
            }
            catch (Exception ex)
            {
                return this.ToActionResult(ex, "Failed to create transport route.");
            }
        }

        [HttpPut("{routeIdOrCode}")]
        [Authorize(Roles = "Transport Manager,Admin,Super Admin,Principal")]
        public async Task<IActionResult> Update(
            string routeIdOrCode,
            [FromBody] UpdateTransportRouteDto dto)
        {
            try
            {
                var existing = await _service.GetByIdOrCodeAsync(routeIdOrCode);
                if (existing != null)
                {
                    if (dto.CampusId.HasValue && dto.CampusId.Value > 0)
                        CampusContextResolver.ResolveAndValidateCampusId(User, dto.CampusId.Value);

                    var userId = User.FindFirst(System.Security.Claims.ClaimTypes.NameIdentifier)?.Value is string s && long.TryParse(s, out var u) ? u : (long?)null;
                    bool updated = await _service.UpdateAsync(existing.RouteId, dto, userId);
                    if (updated)
                    {
                        _ = _realtimeEventService?.PublishDomainChangeAsync("Transport", "update", dto.CampusId, existing.RouteId.ToString());
                        var updatedDto = await _service.GetByIdAsync(existing.RouteId);
                        return Ok(new
                        {
                            success = true,
                            message = "Transport route updated successfully.",
                            data = updatedDto
                        });
                    }
                }

                return NotFound(new { success = false, message = "Transport route not found." });
            }
            catch (Exception ex)
            {
                return this.ToActionResult(ex, "Failed to update transport route.");
            }
        }

        [HttpDelete("{routeIdOrCode}")]
        [Authorize(Roles = "Transport Manager,Admin,Super Admin,Principal")]
        public async Task<IActionResult> Delete(
            string routeIdOrCode)
        {
            try
            {
                var existing = await _service.GetByIdOrCodeAsync(routeIdOrCode);
                if (existing == null)
                    return NotFound(new { success = false, message = "Transport route not found." });

                var userId = User.FindFirst(System.Security.Claims.ClaimTypes.NameIdentifier)?.Value is string s && long.TryParse(s, out var u) ? u : (long?)null;
                var deleted = await _service.DeleteAsync(existing.RouteId, userId);
                if (!deleted)
                    return NotFound(new { success = false, message = "Transport route not found." });

                _ = _realtimeEventService?.PublishDomainChangeAsync("Transport", "delete", existing.CampusId, existing.RouteId.ToString());
                return Ok(new
                {
                    success = true,
                    message = "Transport route deleted successfully."
                });
            }
            catch (Exception ex)
            {
                return this.ToActionResult(ex, "Failed to delete transport route.");
            }
        }
    }
}
