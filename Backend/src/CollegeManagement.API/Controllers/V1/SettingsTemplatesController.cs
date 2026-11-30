using System;
using System.ComponentModel.DataAnnotations;
using System.Threading;
using System.Threading.Tasks;
using Asp.Versioning;
using CollegeManagement.API.DTOs.Settings;
using CollegeManagement.API.Filters;
using CollegeManagement.API.Services.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Cors;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;

namespace CollegeManagement.API.Controllers.V1
{
    /// <summary>
    /// API Controller for Settings -> Templates management (Certificate, Document, Bulk-Upload templates).
    /// </summary>
    [ApiController]
    [ApiVersion("1.0")]
    [Route("api/v{version:apiVersion}/settings/templates")]
    [EnableCors("AllowFrontend")]
    [Authorize]
    [Produces("application/json")]
    public class SettingsTemplatesController : ControllerBase
    {
        private readonly ITemplateService _templateService;

        private readonly IRealtimeEventService? _realtimeEventService;

        public SettingsTemplatesController(ITemplateService templateService, IRealtimeEventService? realtimeEventService = null)
        {
            _templateService = templateService;
            _realtimeEventService = realtimeEventService;
        }

        private int? GetCollegeIdFromUser()
        {
            var val = User?.FindFirst("CollegeId")?.Value ?? User?.FindFirst("collegeId")?.Value;
            if (int.TryParse(val, out var cid) && cid > 0)
                return cid;
            return null;
        }

        /// <summary>
        /// 1. GET /api/v1/settings/templates
        /// Fetch all templates with pagination, keyword search, category filter, and active status filter.
        /// </summary>
        [HttpGet]
        [ProducesResponseType(typeof(TemplatePagedResponseDto), StatusCodes.Status200OK)]
        public async Task<IActionResult> GetAll(
            [FromQuery] int pageNumber = 1,
            [FromQuery] int pageSize = 10,
            [FromQuery] string? search = null,
            [FromQuery] string? category = null,
            [FromQuery] bool? isActive = null,
            [FromQuery] int? campusId = null,
            CancellationToken ct = default)
        {
            var collegeId = GetCollegeIdFromUser();
            var result = await _templateService.GetAllTemplatesAsync(pageNumber, pageSize, search, category, isActive, campusId, ct, collegeId);
            return Ok(result);
        }

        /// <summary>
        /// 2. GET /api/v1/settings/templates/categories
        /// Fetch available template categories.
        /// </summary>
        [HttpGet("categories")]
        [AllowAnonymous]
        [ProducesResponseType(typeof(string[]), StatusCodes.Status200OK)]
        public IActionResult GetCategories()
        {
            var categories = new[] { "Certificate", "Document", "BulkUpload", "OfferLetter" };
            return Ok(categories);
        }

        /// <summary>
        /// 3. GET /api/v1/settings/templates/{id}
        /// Fetch a single template by its identifier.
        /// </summary>
        [HttpGet("{id:int}")]
        [AllowAnonymous]
        [ProducesResponseType(typeof(TemplateResponseDto), StatusCodes.Status200OK)]
        [ProducesResponseType(StatusCodes.Status404NotFound)]
        public async Task<IActionResult> GetById(int id, [FromQuery] int? campusId = null, CancellationToken ct = default)
        {
            if (id <= 0) return BadRequest(new { message = "Invalid template ID." });

            var collegeId = GetCollegeIdFromUser();
            var result = await _templateService.GetTemplateByIdAsync(id, campusId, ct, collegeId);
            if (result == null) return NotFound(new { message = $"Template with ID {id} not found." });

            return Ok(result);
        }

        /// <summary>
        /// 4. GET /api/v1/settings/templates/by-code/{templateCode}
        /// Fetch a single template by its unique code (e.g. BONAFIDE_CERT, TRANSFER_CERT).
        /// </summary>
        [HttpGet("by-code/{templateCode}")]
        [AllowAnonymous]
        [ProducesResponseType(typeof(TemplateResponseDto), StatusCodes.Status200OK)]
        [ProducesResponseType(StatusCodes.Status404NotFound)]
        public async Task<IActionResult> GetByCode(string templateCode, [FromQuery] int? campusId = null, CancellationToken ct = default)
        {
            if (string.IsNullOrWhiteSpace(templateCode))
                return BadRequest(new { message = "Template code is required." });

            var collegeId = GetCollegeIdFromUser();
            var result = await _templateService.GetTemplateByCodeAsync(templateCode, campusId, ct, collegeId);
            if (result == null) return NotFound(new { message = $"Template with code '{templateCode}' not found." });

            return Ok(result);
        }

        /// <summary>
        /// 5. POST /api/v1/settings/templates
        /// Create a new template with dynamic placeholders and HTML content.
        /// </summary>
        [HttpPost]
        [RequirePermission("settings")]
        [ProducesResponseType(typeof(TemplateResponseDto), StatusCodes.Status201Created)]
        [ProducesResponseType(StatusCodes.Status400BadRequest)]
        [ProducesResponseType(StatusCodes.Status409Conflict)]
        public async Task<IActionResult> Create([FromBody] CreateTemplateDto dto, [FromQuery] int? campusId = null, CancellationToken ct = default)
        {
            if (!ModelState.IsValid) return ValidationProblem(ModelState);

            try
            {
                var collegeId = GetCollegeIdFromUser();
                if (collegeId.HasValue && (!dto.CollegeId.HasValue || dto.CollegeId.Value <= 0)) dto.CollegeId = collegeId.Value;
            var result = await _templateService.CreateTemplateAsync(dto, campusId, ct, collegeId);
                if (_realtimeEventService != null)
                {
                    await _realtimeEventService.PublishDomainChangeAsync("Templates", "Created", campusId, result.Id.ToString());
                }
                return CreatedAtAction(nameof(GetById), new { id = result.Id }, result);
            }
            catch (ValidationException ex)
            {
                return BadRequest(new { status = false, message = ex.Message });
            }
            catch (Exception ex)
            {
                return StatusCode(StatusCodes.Status500InternalServerError, new { status = false, message = ex.Message });
            }
        }

        /// <summary>
        /// 6. PUT /api/v1/settings/templates/{id}
        /// Update an existing template (auto-increments Version and updates UpdatedAt).
        /// </summary>
        [HttpPut("{id:int}")]
        [RequirePermission("settings")]
        [ProducesResponseType(typeof(TemplateResponseDto), StatusCodes.Status200OK)]
        [ProducesResponseType(StatusCodes.Status400BadRequest)]
        [ProducesResponseType(StatusCodes.Status404NotFound)]
        public async Task<IActionResult> Update(int id, [FromBody] UpdateTemplateDto dto, [FromQuery] int? campusId = null, CancellationToken ct = default)
        {
            if (id <= 0) return BadRequest(new { message = "Invalid template ID." });
            if (!ModelState.IsValid) return ValidationProblem(ModelState);

            try
            {
                var collegeId = GetCollegeIdFromUser();
                var existing = await _templateService.GetTemplateByIdAsync(id, campusId, ct, collegeId);
                if (existing == null) return NotFound(new { message = $"Template with ID {id} not found." });

                var result = await _templateService.UpdateTemplateAsync(id, dto, campusId, ct, collegeId);
                if (result == null) return NotFound(new { message = $"Template with ID {id} not found." });

                if (_realtimeEventService != null)
                {
                    await _realtimeEventService.PublishDomainChangeAsync("Templates", "Updated", campusId, id.ToString());
                }

                return Ok(result);
            }
            catch (ValidationException ex)
            {
                return BadRequest(new { status = false, message = ex.Message });
            }
            catch (Exception ex)
            {
                return StatusCode(StatusCodes.Status500InternalServerError, new { status = false, message = ex.Message });
            }
        }

        /// <summary>
        /// 7. DELETE /api/v1/settings/templates/{id}
        /// Soft-delete / deactivate a template.
        /// </summary>
        [HttpDelete("{id:int}")]
        [RequirePermission("settings")]
        [ProducesResponseType(StatusCodes.Status204NoContent)]
        [ProducesResponseType(StatusCodes.Status404NotFound)]
        public async Task<IActionResult> Delete(int id, [FromQuery] int? campusId = null, CancellationToken ct = default)
        {
            if (id <= 0) return BadRequest(new { message = "Invalid template ID." });

            var collegeId = GetCollegeIdFromUser();
            var existing = await _templateService.GetTemplateByIdAsync(id, campusId, ct, collegeId);
            if (existing == null) return NotFound(new { message = $"Template with ID {id} not found." });

            var success = await _templateService.DeleteTemplateAsync(id, campusId, ct, collegeId);
            if (!success) return NotFound(new { message = $"Template with ID {id} not found." });

            if (_realtimeEventService != null)
            {
                await _realtimeEventService.PublishDomainChangeAsync("Templates", "Deleted", campusId, id.ToString());
            }

            return NoContent();
        }

        /// <summary>
        /// 8. PATCH /api/v1/settings/templates/{id}/toggle-active
        /// Toggle the active status of a template.
        /// </summary>
        [HttpPatch("{id:int}/toggle-active")]
        [RequirePermission("settings")]
        [ProducesResponseType(StatusCodes.Status200OK)]
        [ProducesResponseType(StatusCodes.Status404NotFound)]
        public async Task<IActionResult> ToggleActive(int id, [FromQuery] int? campusId = null, CancellationToken ct = default)
        {
            if (id <= 0) return BadRequest(new { message = "Invalid template ID." });

            var collegeId = GetCollegeIdFromUser();
            var existing = await _templateService.GetTemplateByIdAsync(id, campusId, ct, collegeId);
            if (existing == null) return NotFound(new { message = $"Template with ID {id} not found." });

            var success = await _templateService.ToggleTemplateActiveAsync(id, campusId, ct, collegeId);
            if (!success) return NotFound(new { message = $"Template with ID {id} not found." });

            if (_realtimeEventService != null)
            {
                await _realtimeEventService.PublishDomainChangeAsync("Templates", "StatusToggled", campusId, id.ToString());
            }

            return Ok(new { success = true, message = "Template active status toggled successfully." });
        }

        /// <summary>
        /// 9. POST /api/v1/settings/templates/{id}/duplicate
        /// Clones an existing template into a new editable draft.
        /// </summary>
        [HttpPost("{id:int}/duplicate")]
        [RequirePermission("settings")]
        [ProducesResponseType(typeof(TemplateResponseDto), StatusCodes.Status200OK)]
        [ProducesResponseType(StatusCodes.Status404NotFound)]
        public async Task<IActionResult> Duplicate(int id, [FromQuery] int? campusId = null, CancellationToken ct = default)
        {
            if (id <= 0) return BadRequest(new { message = "Invalid template ID." });

            var collegeId = GetCollegeIdFromUser();
            var existing = await _templateService.GetTemplateByIdAsync(id, campusId, ct, collegeId);
            if (existing == null) return NotFound(new { message = $"Template with ID {id} not found." });

            var result = await _templateService.DuplicateTemplateAsync(id, campusId, ct, collegeId);
            if (result == null) return NotFound(new { message = $"Template with ID {id} not found." });

            if (_realtimeEventService != null)
            {
                await _realtimeEventService.PublishDomainChangeAsync("Templates", "Duplicated", campusId, result.Id.ToString());
            }

            return Ok(result);
        }

        /// <summary>
        /// 10. PATCH /api/v1/settings/templates/{id}/set-default
        /// Sets the specified template as the default for its category/type.
        /// </summary>
        [HttpPatch("{id:int}/set-default")]
        [HttpPost("{id:int}/set-default")]
        [RequirePermission("settings")]
        [ProducesResponseType(StatusCodes.Status200OK)]
        [ProducesResponseType(StatusCodes.Status404NotFound)]
        public async Task<IActionResult> SetDefault(int id, [FromQuery] int? campusId = null, CancellationToken ct = default)
        {
            if (id <= 0) return BadRequest(new { message = "Invalid template ID." });

            var collegeId = GetCollegeIdFromUser();
            var existing = await _templateService.GetTemplateByIdAsync(id, campusId, ct, collegeId);
            if (existing == null) return NotFound(new { message = $"Template with ID {id} not found." });

            var success = await _templateService.SetDefaultTemplateAsync(id, campusId, ct, collegeId);
            if (!success) return NotFound(new { message = $"Template with ID {id} not found." });

            if (_realtimeEventService != null)
            {
                await _realtimeEventService.PublishDomainChangeAsync("Templates", "DefaultSet", campusId, id.ToString());
            }

            return Ok(new { success = true, message = "Template set as default successfully." });
        }

        /// <summary>
        /// 11. POST /api/v1/settings/templates/upload-logo
        /// Uploads an institutional logo to permanent server-side storage.
        /// </summary>
        [HttpPost("upload-logo")]
        [RequirePermission("settings")]
        [Consumes("multipart/form-data")]
        [ProducesResponseType(StatusCodes.Status200OK)]
        [ProducesResponseType(StatusCodes.Status400BadRequest)]
        public async Task<IActionResult> UploadLogo(IFormFile file, CancellationToken ct = default)
        {
            if (file == null || file.Length == 0)
                return BadRequest(new { message = "No image file provided." });

            try
            {
                var (url, relativePath) = await _templateService.SaveTemplateLogoAsync(file, ct);
                return Ok(new { url, path = relativePath, message = "Logo uploaded and persisted successfully." });
            }
            catch (ValidationException ex)
            {
                return BadRequest(new { message = ex.Message });
            }
            catch (Exception ex)
            {
                return StatusCode(StatusCodes.Status500InternalServerError, new { message = ex.Message });
            }
        }

        /// <summary>
        /// 12. POST /api/v1/settings/templates/preview
        /// Dynamically render a template with real or sample placeholders.
        /// </summary>
        [HttpPost("preview")]
        [ProducesResponseType(typeof(RenderedTemplateResponseDto), StatusCodes.Status200OK)]
        [ProducesResponseType(StatusCodes.Status400BadRequest)]
        public async Task<IActionResult> Preview([FromBody] RenderCertificateTemplateRequestDto request, [FromQuery] int? campusId = null, CancellationToken ct = default)
        {
            try
            {
                var collegeId = GetCollegeIdFromUser();
            var result = await _templateService.RenderTemplateAsync(request, campusId, ct, collegeId);
                return Ok(result);
            }
            catch (ValidationException ex)
            {
                return BadRequest(new { status = false, message = ex.Message });
            }
            catch (Exception ex)
            {
                return StatusCode(StatusCodes.Status500InternalServerError, new { status = false, message = ex.Message });
            }
        }
    }
}
