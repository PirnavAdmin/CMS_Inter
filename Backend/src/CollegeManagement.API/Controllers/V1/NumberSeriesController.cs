using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using Asp.Versioning;
using CollegeManagement.API.DTOs.Settings;
using CollegeManagement.API.Services.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Cors;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;

namespace CollegeManagement.API.Controllers.V1
{
    [ApiController]
    [ApiVersion("1.0")]
    [Route("api/v{version:apiVersion}/settings/number-series")]
    [EnableCors("AllowFrontend")]
    [Produces("application/json")]
    [Authorize]
    [CollegeManagement.API.Filters.RequirePermission("number-series")]
    public class NumberSeriesController : ControllerBase
    {
        private readonly INumberSeriesService _numberSeriesService;

        private readonly IRealtimeEventService? _realtimeEventService;

        public NumberSeriesController(INumberSeriesService numberSeriesService, IRealtimeEventService? realtimeEventService = null)
        {
            _numberSeriesService = numberSeriesService;
            _realtimeEventService = realtimeEventService;
        }

        /// <summary>
        /// 1. GET /api/v1/settings/number-series
        /// Returns list of configurations for all supported number series.
        /// </summary>
        [HttpGet]
        [AllowAnonymous]
        [ProducesResponseType(typeof(IEnumerable<NumberSeriesResponseDto>), StatusCodes.Status200OK)]
        public async Task<IActionResult> GetAll(
            [FromQuery] int? campusId = null,
            [FromQuery] string? board = null,
            [FromQuery] string? academicYear = null,
            [FromQuery] bool includeSubCounters = false,
            [FromQuery] string? campusCode = null)
        {
            campusId = GetCampusIdFromRequest(campusId);
            var result = await _numberSeriesService.GetAllSeriesAsync(campusId, board, academicYear, includeSubCounters, campusCode);
            return Ok(result);
        }

        /// <summary>
        /// 2. GET /api/v1/settings/number-series/{seriesCode}
        /// Returns configuration object + dynamically parsed livePreview string for a specific series.
        /// Supports code (e.g., EMPLOYEE_ID) or slug (e.g., employee-id, admission-no, certificate-number, receipt-no).
        /// </summary>
        [HttpGet("{seriesCode}")]
        [AllowAnonymous]
        [ProducesResponseType(typeof(NumberSeriesResponseDto), StatusCodes.Status200OK)]
        [ProducesResponseType(StatusCodes.Status404NotFound)]
        public async Task<IActionResult> GetByCode(
            string seriesCode,
            [FromQuery] int? campusId = null,
            [FromQuery] string? board = null,
            [FromQuery] string? academicYear = null,
            [FromQuery] string? campusCode = null)
        {
            campusId = GetCampusIdFromRequest(campusId);
            var result = await _numberSeriesService.GetSeriesByCodeAsync(seriesCode, campusId, board, academicYear, campusCode);
            if (result == null)
            {
                return NotFound(new { message = $"Number series configuration '{seriesCode}' was not found." });
            }
            return Ok(result);
        }

        /// <summary>
        /// 3. PUT /api/v1/settings/number-series/{seriesCode}
        /// Updates configuration: prefix, formatPattern, numberLength, startNumber, description.
        /// </summary>
        [HttpPut("{seriesCode}")]
        [Authorize(Roles = "Super Admin,Admin,Principal")]
        [ProducesResponseType(typeof(NumberSeriesResponseDto), StatusCodes.Status200OK)]
        [ProducesResponseType(StatusCodes.Status400BadRequest)]
        [ProducesResponseType(StatusCodes.Status404NotFound)]
        public async Task<IActionResult> Update(
            string seriesCode,
            [FromBody] UpdateNumberSeriesDto dto,
            [FromQuery] int? campusId = null)
        {
            if (!ModelState.IsValid)
            {
                return BadRequest(ModelState);
            }

            campusId = GetCampusIdFromRequest(campusId);
            var result = await _numberSeriesService.UpdateSeriesAsync(seriesCode, dto, campusId);
            if (result == null)
            {
                return NotFound(new { message = $"Number series configuration '{seriesCode}' was not found." });
            }

            if (_realtimeEventService != null)
            {
                await _realtimeEventService.PublishDomainChangeAsync("NumberSeries", "Updated", campusId, seriesCode);
            }

            return Ok(result);
        }

        /// <summary>
        /// 4. POST /api/v1/settings/number-series/{seriesCode}/generate-next
        /// Executes thread-safe atomic sequence increment and returns the newly generated sequence ID.
        /// </summary>
        [HttpPost("{seriesCode}/generate-next")]
        [Authorize]
        [ProducesResponseType(typeof(GenerateNumberSeriesResponseDto), StatusCodes.Status200OK)]
        [ProducesResponseType(StatusCodes.Status404NotFound)]
        public async Task<IActionResult> GenerateNext(
            string seriesCode,
            [FromBody(EmptyBodyBehavior = Microsoft.AspNetCore.Mvc.ModelBinding.EmptyBodyBehavior.Allow)] GenerateNumberSeriesRequestDto? context = null,
            [FromQuery] int? campusId = null,
            [FromQuery] string? campusCode = null)
        {
            campusId = GetCampusIdFromRequest(campusId ?? context?.CampusId);
            if (context != null && !string.IsNullOrWhiteSpace(campusCode) && string.IsNullOrWhiteSpace(context.CampusCode))
            {
                context.CampusCode = campusCode;
            }
            var result = await _numberSeriesService.GenerateNextNumberAsync(seriesCode, context, campusId);
            if (result == null)
            {
                return NotFound(new { message = $"Number series configuration '{seriesCode}' was not found." });
            }

            return Ok(result);
        }

        /// <summary>
        /// 5. GET /api/v1/settings/number-series/{seriesCode}/preview
        /// Dynamic on-the-fly preview calculation for UI typing without persisting changes.
        /// </summary>
        [HttpGet("{seriesCode}/preview")]
        [AllowAnonymous]
        [ProducesResponseType(typeof(string), StatusCodes.Status200OK)]
        public async Task<IActionResult> GetPreview(
            string seriesCode,
            [FromQuery] string? pattern = null,
            [FromQuery] int? numberLength = null,
            [FromQuery] string? prefix = null,
            [FromQuery] int? campusId = null,
            [FromQuery] string? campusCode = null,
            [FromQuery] string? board = null,
            [FromQuery] int? boardId = null,
            [FromQuery] string? academicYear = null,
            [FromQuery] int? academicYearId = null,
            [FromQuery] int? groupId = null,
            [FromQuery] string? group = null,
            [FromQuery] string? groupCode = null,
            [FromQuery] int? programId = null,
            [FromQuery] string? program = null,
            [FromQuery] int? academicLevelId = null,
            [FromQuery] string? level = null,
            [FromQuery] string? section = null,
            [FromQuery] int? startNumber = null,
            [FromQuery] int? currentSequence = null)
        {
            campusId = GetCampusIdFromRequest(campusId);
            var context = new GenerateNumberSeriesRequestDto
            {
                CampusId = campusId,
                CampusCode = campusCode,
                Board = board,
                BoardId = boardId,
                AcademicYear = academicYear,
                AcademicYearId = academicYearId,
                GroupId = groupId,
                Group = group,
                GroupCode = groupCode,
                ProgramId = programId,
                Program = program,
                AcademicLevelId = academicLevelId,
                Level = level,
                Section = section
            };

            var preview = await _numberSeriesService.GetLivePreviewAsync(
                seriesCode, pattern, numberLength, prefix, campusId, board, academicYear, campusCode, context, startNumber, currentSequence);
            return Ok(preview);
        }

        /// <summary>
        /// 6. DELETE /api/v1/settings/number-series/{seriesCode}
        /// Deletes or deactivates the specified series configuration.
        /// </summary>
        [HttpDelete("{seriesCode}")]
        [Authorize(Roles = "Super Admin,Admin,Principal")]
        [ProducesResponseType(StatusCodes.Status200OK)]
        [ProducesResponseType(StatusCodes.Status404NotFound)]
        public async Task<IActionResult> Delete(string seriesCode, [FromQuery] int? campusId = null)
        {
            campusId = GetCampusIdFromRequest(campusId);
            var deleted = await _numberSeriesService.DeleteSeriesAsync(seriesCode, campusId);
            if (!deleted)
            {
                return NotFound(new { message = $"Number series configuration '{seriesCode}' was not found." });
            }

            if (_realtimeEventService != null)
            {
                await _realtimeEventService.PublishDomainChangeAsync("NumberSeries", "Deleted", campusId, seriesCode);
            }

            return Ok(new { message = $"Number series configuration '{seriesCode}' deleted successfully." });
        }

        private int? GetCampusIdFromRequest(int? queryCampusId)
        {
            if (queryCampusId.HasValue && queryCampusId.Value > 0 && queryCampusId.Value != 999999999)
                return queryCampusId;

            if (Request.Headers.TryGetValue("X-Campus-Id", out var headerVal) && 
                int.TryParse(headerVal.FirstOrDefault(), out int cId) && cId > 0 && cId != 999999999)
            {
                return cId;
            }

            var campusClaim = User.Claims.FirstOrDefault(c => c.Type == "CampusId" || c.Type == "campus_id" || c.Type == "campusId");
            if (campusClaim != null && int.TryParse(campusClaim.Value, out int claimCampusId) && claimCampusId > 0)
            {
                return claimCampusId;
            }

            return null;
        }
    }
}
