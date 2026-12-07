using System;
using System.IO;
using System.Security.Claims;
using System.Threading.Tasks;
using Asp.Versioning;
using CollegeManagement.API.DTOs.Board.Responses;
using CollegeManagement.API.DTOs.Syllabus;
using CollegeManagement.API.Exceptions;
using CollegeManagement.API.Helpers;
using CollegeManagement.API.Services.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Cors;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Logging;

namespace CollegeManagement.API.Controllers.V1
{
    [ApiController]
    [ApiVersion("1.0")]
    [Route("api/v{version:apiVersion}/syllabus")]
    [EnableCors("AllowFrontend")]
    [Authorize]
    [Produces("application/json")]
    [Tags("Syllabus Management")]
    public class SyllabusController : ControllerBase
    {
        private readonly ISyllabusService _service;
        private readonly ISyllabusPdfExtractionService _pdfExtractionService;
        private readonly ITenantSecurityService _tenantSecurity;
        private readonly ILogger<SyllabusController> _logger;

        public SyllabusController(
            ISyllabusService service,
            ISyllabusPdfExtractionService pdfExtractionService,
            ITenantSecurityService tenantSecurity,
            ILogger<SyllabusController> logger)
        {
            _service = service;
            _pdfExtractionService = pdfExtractionService;
            _tenantSecurity = tenantSecurity;
            _logger = logger;
        }

        // =====================================================================
        // 1. GLOBAL CONTEXT & CASCADING LOOKUPS
        // =====================================================================

        [HttpGet("lookups")]
        [ProducesResponseType(StatusCodes.Status200OK)]
        public async Task<IActionResult> GetLookups([FromQuery] SyllabusLookupFilterDto filter)
        {
            try
            {
                var collegeId = RequireCollegeId();
                filter.CampusId = await ResolveValidatedCampusFilterAsync(collegeId, filter.CampusId);
                var data = await _service.GetLookupsAsync(collegeId, filter);
                return Ok(new { success = true, data });
            }
            catch (Exception ex)
            {
                return HandleException(ex, "Failed to retrieve syllabus lookups.");
            }
        }

        // =====================================================================
        // 2. TAB 1 - OVERVIEW
        // =====================================================================

        [HttpGet("overview")]
        [ProducesResponseType(StatusCodes.Status200OK)]
        public async Task<IActionResult> GetOverview([FromQuery] SyllabusOverviewFilterDto filter)
        {
            try
            {
                var collegeId = RequireCollegeId();
                filter.CampusId = await ResolveValidatedCampusFilterAsync(collegeId, filter.CampusId);
                var data = await _service.GetOverviewAsync(collegeId, filter);
                return Ok(new { success = true, data });
            }
            catch (Exception ex)
            {
                return HandleException(ex, "Failed to retrieve syllabus overview.");
            }
        }

        // =====================================================================
        // 3. TAB 2 - SYLLABUS SETUP
        // =====================================================================

        [HttpGet]
        [ProducesResponseType(StatusCodes.Status200OK)]
        public async Task<IActionResult> GetSyllabi([FromQuery] SyllabusFilterDto filter)
        {
            try
            {
                var collegeId = RequireCollegeId();
                filter.CampusId = await ResolveValidatedCampusFilterAsync(collegeId, filter.CampusId);
                PagedResult<SyllabusListItemDto> data = await _service.GetSyllabiAsync(collegeId, filter);
                return Ok(new { success = true, data });
            }
            catch (Exception ex)
            {
                return HandleException(ex, "Failed to retrieve syllabi.");
            }
        }

        [HttpGet("{id:int}")]
        [ProducesResponseType(StatusCodes.Status200OK)]
        [ProducesResponseType(StatusCodes.Status404NotFound)]
        public async Task<IActionResult> GetSyllabusById([FromRoute] int id)
        {
            try
            {
                var collegeId = RequireCollegeId();
                var data = await _service.GetSyllabusByIdAsync(id, collegeId);
                return Ok(new { success = true, data });
            }
            catch (Exception ex)
            {
                return HandleException(ex, "Failed to retrieve syllabus details.");
            }
        }

        [HttpPost]
        [ProducesResponseType(StatusCodes.Status201Created)]
        [ProducesResponseType(StatusCodes.Status400BadRequest)]
        [ProducesResponseType(StatusCodes.Status409Conflict)]
        public async Task<IActionResult> CreateSyllabus([FromBody] SaveSyllabusRequestDto request)
        {
            try
            {
                if (!ModelState.IsValid)
                {
                    return BadRequest(ModelState);
                }

                var collegeId = RequireCollegeId();
                var userId = ResolveUserId();
                var data = await _service.CreateSyllabusAsync(collegeId, userId, request);
                return StatusCode(StatusCodes.Status201Created, new
                {
                    success = true,
                    message = data.Status == "Published" ? "Syllabus published successfully." : "Syllabus saved as draft.",
                    data
                });
            }
            catch (Exception ex)
            {
                return HandleException(ex, "Failed to create syllabus.");
            }
        }

        [HttpPut("{id:int}")]
        [ProducesResponseType(StatusCodes.Status200OK)]
        [ProducesResponseType(StatusCodes.Status400BadRequest)]
        [ProducesResponseType(StatusCodes.Status409Conflict)]
        public async Task<IActionResult> UpdateSyllabus([FromRoute] int id, [FromBody] SaveSyllabusRequestDto request)
        {
            try
            {
                if (!ModelState.IsValid)
                {
                    return BadRequest(ModelState);
                }

                var collegeId = RequireCollegeId();
                var userId = ResolveUserId();
                var data = await _service.UpdateSyllabusAsync(id, collegeId, userId, request);
                return Ok(new
                {
                    success = true,
                    message = "Syllabus updated successfully.",
                    data
                });
            }
            catch (Exception ex)
            {
                return HandleException(ex, "Failed to update syllabus.");
            }
        }

        [HttpPost("{id:int}/publish")]
        [ProducesResponseType(StatusCodes.Status200OK)]
        [ProducesResponseType(StatusCodes.Status400BadRequest)]
        [ProducesResponseType(StatusCodes.Status409Conflict)]
        public async Task<IActionResult> PublishSyllabus([FromRoute] int id)
        {
            try
            {
                var collegeId = RequireCollegeId();
                var userId = ResolveUserId();
                var data = await _service.PublishSyllabusAsync(id, collegeId, userId);
                return Ok(new
                {
                    success = true,
                    message = "Syllabus published successfully.",
                    data
                });
            }
            catch (Exception ex)
            {
                return HandleException(ex, "Failed to publish syllabus.");
            }
        }

        [HttpPatch("{id:int}/status")]
        [ProducesResponseType(StatusCodes.Status200OK)]
        [ProducesResponseType(StatusCodes.Status400BadRequest)]
        [ProducesResponseType(StatusCodes.Status409Conflict)]
        public async Task<IActionResult> UpdateSyllabusStatus([FromRoute] int id, [FromBody] UpdateSyllabusStatusRequestDto request)
        {
            try
            {
                if (!ModelState.IsValid)
                {
                    return BadRequest(ModelState);
                }

                var collegeId = RequireCollegeId();
                var userId = ResolveUserId();
                var data = await _service.UpdateSyllabusStatusAsync(id, collegeId, userId, request);
                return Ok(new
                {
                    success = true,
                    message = $"Syllabus status updated to {data.Status}.",
                    data
                });
            }
            catch (Exception ex)
            {
                return HandleException(ex, "Failed to update syllabus status.");
            }
        }

        [HttpPost("{id:int}/duplicate")]
        [ProducesResponseType(StatusCodes.Status201Created)]
        public async Task<IActionResult> DuplicateSyllabus([FromRoute] int id, [FromBody] DuplicateSyllabusRequestDto? request = null)
        {
            try
            {
                var collegeId = RequireCollegeId();
                var userId = ResolveUserId();
                var data = await _service.DuplicateSyllabusAsync(id, collegeId, userId, request);
                return StatusCode(StatusCodes.Status201Created, new
                {
                    success = true,
                    message = "Syllabus duplicated as Draft.",
                    data
                });
            }
            catch (Exception ex)
            {
                return HandleException(ex, "Failed to duplicate syllabus.");
            }
        }

        [HttpDelete("{id:int}")]
        [ProducesResponseType(StatusCodes.Status200OK)]
        [ProducesResponseType(StatusCodes.Status409Conflict)]
        public async Task<IActionResult> DeleteSyllabus([FromRoute] int id)
        {
            try
            {
                var collegeId = RequireCollegeId();
                var userId = ResolveUserId();
                await _service.DeleteSyllabusAsync(id, collegeId, userId);
                return Ok(new
                {
                    success = true,
                    message = "Syllabus deleted successfully."
                });
            }
            catch (Exception ex)
            {
                return HandleException(ex, "Failed to delete syllabus.");
            }
        }

        // PDF Upload / Download / Delete / Extraction
        [HttpPost("extract-from-pdf")]
        [Consumes("multipart/form-data")]
        [RequestSizeLimit(10 * 1024 * 1024)]
        [ProducesResponseType(StatusCodes.Status200OK)]
        [ProducesResponseType(StatusCodes.Status400BadRequest)]
        public async Task<IActionResult> ExtractChaptersFromPdf(IFormFile file, CancellationToken cancellationToken)
        {
            try
            {
                RequireCollegeId();
                var data = await _pdfExtractionService.ExtractFromPdfAsync(file, cancellationToken);
                return Ok(new
                {
                    success = true,
                    message = "Syllabus structure extracted successfully.",
                    data
                });
            }
            catch (Exception ex)
            {
                return HandleException(ex, "Failed to extract chapters and topics from PDF.");
            }
        }

        [HttpPost("{id:int}/pdf")]
        [Consumes("multipart/form-data")]
        [RequestSizeLimit(10 * 1024 * 1024)]
        [ProducesResponseType(StatusCodes.Status200OK)]
        [ProducesResponseType(StatusCodes.Status400BadRequest)]
        public async Task<IActionResult> UploadPdf([FromRoute] int id, IFormFile file)
        {
            try
            {
                var collegeId = RequireCollegeId();
                var userId = ResolveUserId();
                var data = await _service.UploadSyllabusPdfAsync(id, collegeId, userId, file);
                return Ok(new
                {
                    success = true,
                    message = "Official syllabus PDF uploaded successfully.",
                    data
                });
            }
            catch (Exception ex)
            {
                return HandleException(ex, "Failed to upload syllabus PDF.");
            }
        }

        [HttpGet("{id:int}/pdf")]
        [ProducesResponseType(StatusCodes.Status200OK)]
        [ProducesResponseType(StatusCodes.Status404NotFound)]
        public async Task<IActionResult> DownloadPdf([FromRoute] int id)
        {
            try
            {
                var collegeId = RequireCollegeId();
                var (content, fileName) = await _service.DownloadSyllabusPdfAsync(id, collegeId);
                Response.Headers["Content-Disposition"] = $"inline; filename=\"{Path.GetFileName(fileName)}\"";
                return File(content, "application/pdf");
            }
            catch (Exception ex)
            {
                return HandleException(ex, "Failed to download syllabus PDF.");
            }
        }

        [HttpDelete("{id:int}/pdf")]
        [ProducesResponseType(StatusCodes.Status200OK)]
        public async Task<IActionResult> DeletePdf([FromRoute] int id)
        {
            try
            {
                var collegeId = RequireCollegeId();
                var userId = ResolveUserId();
                await _service.DeleteSyllabusPdfAsync(id, collegeId, userId);
                return Ok(new
                {
                    success = true,
                    message = "Official syllabus PDF removed."
                });
            }
            catch (Exception ex)
            {
                return HandleException(ex, "Failed to remove syllabus PDF.");
            }
        }

        // =====================================================================
        // 4. TAB 3 - TEACHING PLAN
        // =====================================================================

        [HttpGet("teaching-plans")]
        [ProducesResponseType(StatusCodes.Status200OK)]
        public async Task<IActionResult> GetTeachingPlans([FromQuery] TeachingPlanFilterDto filter)
        {
            try
            {
                var collegeId = RequireCollegeId();
                filter.CampusId = await ResolveValidatedCampusFilterAsync(collegeId, filter.CampusId);
                var data = await _service.GetTeachingPlansAsync(collegeId, filter);
                return Ok(new { success = true, data });
            }
            catch (Exception ex)
            {
                return HandleException(ex, "Failed to retrieve teaching plans.");
            }
        }

        [HttpGet("teaching-plans/{id:int}")]
        [ProducesResponseType(StatusCodes.Status200OK)]
        [ProducesResponseType(StatusCodes.Status404NotFound)]
        public async Task<IActionResult> GetTeachingPlanById([FromRoute] int id)
        {
            try
            {
                var collegeId = RequireCollegeId();
                var data = await _service.GetTeachingPlanByIdAsync(id, collegeId);
                return Ok(new { success = true, data });
            }
            catch (Exception ex)
            {
                return HandleException(ex, "Failed to retrieve teaching plan.");
            }
        }

        [HttpPost("teaching-plans")]
        [ProducesResponseType(StatusCodes.Status201Created)]
        [ProducesResponseType(StatusCodes.Status400BadRequest)]
        [ProducesResponseType(StatusCodes.Status409Conflict)]
        public async Task<IActionResult> CreateTeachingPlan([FromBody] SaveTeachingPlanRequestDto request)
        {
            try
            {
                if (!ModelState.IsValid)
                {
                    return BadRequest(ModelState);
                }

                var collegeId = RequireCollegeId();
                var userId = ResolveUserId();
                var data = await _service.CreateTeachingPlanAsync(collegeId, userId, request);
                return StatusCode(StatusCodes.Status201Created, new
                {
                    success = true,
                    message = "Teaching plan created successfully.",
                    data
                });
            }
            catch (Exception ex)
            {
                return HandleException(ex, "Failed to create teaching plan.");
            }
        }

        [HttpPut("teaching-plans/{id:int}")]
        [ProducesResponseType(StatusCodes.Status200OK)]
        [ProducesResponseType(StatusCodes.Status400BadRequest)]
        [ProducesResponseType(StatusCodes.Status409Conflict)]
        public async Task<IActionResult> UpdateTeachingPlan([FromRoute] int id, [FromBody] SaveTeachingPlanRequestDto request)
        {
            try
            {
                if (!ModelState.IsValid)
                {
                    return BadRequest(ModelState);
                }

                var collegeId = RequireCollegeId();
                var userId = ResolveUserId();
                var data = await _service.UpdateTeachingPlanAsync(id, collegeId, userId, request);
                return Ok(new
                {
                    success = true,
                    message = "Teaching plan updated successfully.",
                    data
                });
            }
            catch (Exception ex)
            {
                return HandleException(ex, "Failed to update teaching plan.");
            }
        }

        [HttpDelete("teaching-plans/{id:int}")]
        [ProducesResponseType(StatusCodes.Status200OK)]
        public async Task<IActionResult> DeleteTeachingPlan([FromRoute] int id)
        {
            try
            {
                var collegeId = RequireCollegeId();
                var userId = ResolveUserId();
                await _service.DeleteTeachingPlanAsync(id, collegeId, userId);
                return Ok(new
                {
                    success = true,
                    message = "Teaching plan deleted successfully."
                });
            }
            catch (Exception ex)
            {
                return HandleException(ex, "Failed to delete teaching plan.");
            }
        }

        // =====================================================================
        // 5. TAB 4 - PROGRESS TRACKING
        // =====================================================================

        [HttpGet("progress")]
        [ProducesResponseType(StatusCodes.Status200OK)]
        public async Task<IActionResult> GetProgressTracking([FromQuery] TeachingPlanFilterDto filter)
        {
            try
            {
                var collegeId = RequireCollegeId();
                filter.CampusId = await ResolveValidatedCampusFilterAsync(collegeId, filter.CampusId);
                var data = await _service.GetProgressTrackingAsync(collegeId, filter);
                return Ok(new { success = true, data });
            }
            catch (Exception ex)
            {
                return HandleException(ex, "Failed to retrieve progress tracking data.");
            }
        }

        [HttpPut("progress/{teachingPlanId:int}")]
        [HttpPut("teaching-plans/{teachingPlanId:int}/progress")]
        [ProducesResponseType(StatusCodes.Status200OK)]
        [ProducesResponseType(StatusCodes.Status400BadRequest)]
        public async Task<IActionResult> UpdateTeachingProgress(
            [FromRoute] int teachingPlanId,
            [FromBody] UpdateTeachingProgressRequestDto request)
        {
            try
            {
                if (!ModelState.IsValid)
                {
                    return BadRequest(ModelState);
                }

                var collegeId = RequireCollegeId();
                var userId = ResolveUserId();
                var data = await _service.UpdateTeachingProgressAsync(teachingPlanId, collegeId, userId, request);
                return Ok(new
                {
                    success = true,
                    message = "Teaching progress updated successfully.",
                    data
                });
            }
            catch (Exception ex)
            {
                return HandleException(ex, "Failed to update teaching progress.");
            }
        }

        // =====================================================================
        // HELPERS
        // =====================================================================

        private int RequireCollegeId()
        {
            var collegeId = CampusContextResolver.ResolveCollegeId(User, Request);
            if (!collegeId.HasValue || collegeId.Value <= 0)
            {
                throw new ForbiddenException("College tenant context is required.");
            }
            return collegeId.Value;
        }

        private async Task<int?> ResolveValidatedCampusFilterAsync(int collegeId, int? queryCampusId)
        {
            var campusId = CampusContextResolver.ResolveCampusId(User, Request, queryCampusId);
            if (campusId.HasValue && campusId.Value > 0)
            {
                var belongs = await _tenantSecurity.ValidateCampusOwnershipAsync(campusId.Value, collegeId);
                if (!belongs)
                {
                    throw new ForbiddenException("Access denied: Selected campus does not belong to your college.");
                }
                return campusId.Value;
            }
            return null;
        }

        private int? ResolveUserId()
        {
            var claim = User.FindFirst(ClaimTypes.NameIdentifier)?.Value
                     ?? User.FindFirst("UserId")?.Value
                     ?? User.FindFirst("userId")?.Value
                     ?? User.FindFirst("sub")?.Value;
            return int.TryParse(claim, out int uid) && uid > 0 ? uid : null;
        }

        private IActionResult HandleException(Exception ex, string fallbackMessage)
        {
            if (ex is not ValidationException && ex is not ConflictException && ex is not NotFoundException && ex is not ForbiddenException)
            {
                _logger.LogError(ex, "{Message}", fallbackMessage);
            }
            return this.ToActionResult(ex, fallbackMessage);
        }
    }
}
