using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Security.Claims;
using System.Threading.Tasks;
using Asp.Versioning;
using CollegeManagement.API.DTOs.Examination;
using CollegeManagement.API.Exceptions;
using CollegeManagement.API.Filters;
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
    [Route("api/v{version:apiVersion}/examinations/previous-year-papers")]
    [EnableCors("AllowFrontend")]
    [Authorize]
    [RequirePermission("examination")]
    [Produces("application/json")]
    [Tags("Examinations - Previous Year Papers")]
    public class PreviousYearPapersController : ControllerBase
    {
        private readonly IPreviousYearPaperService _service;
        private readonly ITenantSecurityService _tenantSecurity;
        private readonly ILogger<PreviousYearPapersController> _logger;

        public PreviousYearPapersController(
            IPreviousYearPaperService service,
            ITenantSecurityService tenantSecurity,
            ILogger<PreviousYearPapersController> logger)
        {
            _service = service;
            _tenantSecurity = tenantSecurity;
            _logger = logger;
        }

        [HttpGet]
        [ProducesResponseType(StatusCodes.Status200OK)]
        public async Task<IActionResult> GetPapers([FromQuery] PreviousYearPaperFilterDto filter)
        {
            try
            {
                var collegeId = RequireCollegeId();
                filter.CampusId = await ResolveValidatedCampusFilterAsync(collegeId, filter.CampusId);
                var records = await _service.GetPapersAsync(collegeId, filter);
                return Ok(new { success = true, data = records });
            }
            catch (Exception ex)
            {
                return HandleException(ex, "Failed to retrieve previous year question papers.");
            }
        }

        [HttpGet("{id:int}")]
        [ProducesResponseType(StatusCodes.Status200OK)]
        [ProducesResponseType(StatusCodes.Status404NotFound)]
        public async Task<IActionResult> GetPaperById([FromRoute] int id)
        {
            try
            {
                var collegeId = RequireCollegeId();
                var record = await _service.GetPaperByIdAsync(id, collegeId);
                return Ok(new { success = true, data = record });
            }
            catch (Exception ex)
            {
                return HandleException(ex, "Failed to retrieve previous year question paper.");
            }
        }

        [HttpPost]
        [Consumes("multipart/form-data")]
        [RequestSizeLimit(104_857_600)]
        [RequestFormLimits(MultipartBodyLengthLimit = 104_857_600)]
        [ProducesResponseType(StatusCodes.Status201Created)]
        [ProducesResponseType(StatusCodes.Status400BadRequest)]
        public async Task<IActionResult> UploadPapers([FromForm] PreviousYearPaperUploadFormDto form)
        {
            try
            {
                var collegeId = RequireCollegeId();
                var userId = ResolveUserId();
                NormalizeFormCollections(form);
                form.CampusId = await ResolveValidatedCampusFilterAsync(collegeId, form.CampusId);

                var files = ExtractUploadedFiles(form);
                var result = await _service.CreatePaperAsync(collegeId, userId, form, files);

                return StatusCode(StatusCodes.Status201Created, new
                {
                    success = true,
                    message = result.Message,
                    data = result
                });
            }
            catch (Exception ex)
            {
                return HandleException(ex, "Failed to upload previous year question papers.");
            }
        }

        [HttpPut("{id:int}")]
        [Consumes("multipart/form-data")]
        [RequestSizeLimit(104_857_600)]
        [RequestFormLimits(MultipartBodyLengthLimit = 104_857_600)]
        [ProducesResponseType(StatusCodes.Status200OK)]
        [ProducesResponseType(StatusCodes.Status400BadRequest)]
        [ProducesResponseType(StatusCodes.Status404NotFound)]
        public async Task<IActionResult> UpdatePaper([FromRoute] int id, [FromForm] PreviousYearPaperUploadFormDto form)
        {
            try
            {
                var collegeId = RequireCollegeId();
                var userId = ResolveUserId();
                NormalizeFormCollections(form);
                form.CampusId = await ResolveValidatedCampusFilterAsync(collegeId, form.CampusId);

                var files = ExtractUploadedFiles(form);
                var result = await _service.UpdatePaperAsync(id, collegeId, userId, form, files);

                return Ok(new
                {
                    success = true,
                    message = result.Message,
                    data = result
                });
            }
            catch (Exception ex)
            {
                return HandleException(ex, "Failed to update previous year question paper.");
            }
        }

        [HttpPut("{fileId:int}/replace")]
        [HttpPut("files/{fileId:int}/replace")]
        [HttpPost("files/{fileId:int}/replace")]
        [Consumes("multipart/form-data")]
        [RequestSizeLimit(26_214_400)]
        [RequestFormLimits(MultipartBodyLengthLimit = 26_214_400)]
        [ProducesResponseType(StatusCodes.Status200OK)]
        [ProducesResponseType(StatusCodes.Status400BadRequest)]
        [ProducesResponseType(StatusCodes.Status404NotFound)]
        public async Task<IActionResult> ReplaceFile([FromRoute] int fileId, IFormFile? file = null)
        {
            try
            {
                var collegeId = RequireCollegeId();
                var userId = ResolveUserId();
                var effectiveFile = file ?? (Request.HasFormContentType ? Request.Form.Files.FirstOrDefault() : null);

                var updatedFile = await _service.ReplaceFileAsync(fileId, collegeId, userId, effectiveFile!);
                return Ok(new
                {
                    success = true,
                    message = $"Replaced \"{updatedFile.FileName}\" successfully.",
                    data = updatedFile
                });
            }
            catch (Exception ex)
            {
                return HandleException(ex, "Failed to replace question paper file.");
            }
        }

        [HttpGet("{fileId:int}/file")]
        [HttpGet("files/{fileId:int}/file")]
        [ProducesResponseType(StatusCodes.Status200OK)]
        [ProducesResponseType(StatusCodes.Status404NotFound)]
        public async Task<IActionResult> PreviewFile([FromRoute] int fileId)
        {
            try
            {
                var collegeId = RequireCollegeId();
                var (content, fileName, mimeType) = await _service.GetFileStreamAsync(fileId, collegeId);
                var safeName = Path.GetFileName(fileName).Replace("\"", string.Empty);
                Response.Headers["Content-Disposition"] = $"inline; filename=\"{safeName}\"";
                return File(content, mimeType);
            }
            catch (Exception ex)
            {
                return HandleException(ex, "Failed to preview question paper file.");
            }
        }

        [HttpGet("{fileId:int}/download")]
        [HttpGet("files/{fileId:int}/download")]
        [ProducesResponseType(StatusCodes.Status200OK)]
        [ProducesResponseType(StatusCodes.Status404NotFound)]
        public async Task<IActionResult> DownloadFile([FromRoute] int fileId)
        {
            try
            {
                var collegeId = RequireCollegeId();
                var (content, fileName, mimeType) = await _service.GetFileStreamAsync(fileId, collegeId);
                return File(content, mimeType, Path.GetFileName(fileName));
            }
            catch (Exception ex)
            {
                return HandleException(ex, "Failed to download question paper file.");
            }
        }

        [HttpDelete("files/{fileId:int}")]
        [ProducesResponseType(StatusCodes.Status200OK)]
        [ProducesResponseType(StatusCodes.Status404NotFound)]
        public async Task<IActionResult> DeleteFile([FromRoute] int fileId)
        {
            try
            {
                var collegeId = RequireCollegeId();
                var userId = ResolveUserId();
                await _service.DeleteFileAsync(fileId, collegeId, userId);
                return Ok(new
                {
                    success = true,
                    message = "Question paper file deleted successfully."
                });
            }
            catch (Exception ex)
            {
                return HandleException(ex, "Failed to delete question paper file.");
            }
        }

        [HttpDelete("{id:int}")]
        [ProducesResponseType(StatusCodes.Status200OK)]
        [ProducesResponseType(StatusCodes.Status404NotFound)]
        public async Task<IActionResult> DeletePaper([FromRoute] int id)
        {
            try
            {
                var collegeId = RequireCollegeId();
                var userId = ResolveUserId();
                await _service.DeletePaperAsync(id, collegeId, userId);
                return Ok(new
                {
                    success = true,
                    message = "Previous year question paper record deleted successfully."
                });
            }
            catch (Exception ex)
            {
                return HandleException(ex, "Failed to delete previous year question paper record.");
            }
        }

        private IReadOnlyList<IFormFile> ExtractUploadedFiles(PreviousYearPaperUploadFormDto form)
        {
            if (Request != null && Request.HasFormContentType && Request.Form.Files.Count > 0)
            {
                return Request.Form.Files.ToList();
            }
            return form.Files ?? new List<IFormFile>();
        }

        private void NormalizeFormCollections(PreviousYearPaperUploadFormDto form)
        {
            if (Request == null || !Request.HasFormContentType) return;

            if ((form.ProgramIds == null || form.ProgramIds.Count == 0) && Request.Form.TryGetValue("programIds[]", out var pIdsBracket))
            {
                form.ProgramIds = ParseIntList(pIdsBracket);
            }
            if ((form.ProgramNames == null || form.ProgramNames.Count == 0) && Request.Form.TryGetValue("programNames[]", out var pNamesBracket))
            {
                form.ProgramNames = pNamesBracket.Select(v => v ?? string.Empty).ToList();
            }
            if ((form.AcademicLevelIds == null || form.AcademicLevelIds.Count == 0) && Request.Form.TryGetValue("academicLevelIds[]", out var lIdsBracket))
            {
                form.AcademicLevelIds = ParseIntList(lIdsBracket);
            }
            if ((form.AcademicLevelNames == null || form.AcademicLevelNames.Count == 0) && Request.Form.TryGetValue("academicLevelNames[]", out var lNamesBracket))
            {
                form.AcademicLevelNames = lNamesBracket.Select(v => v ?? string.Empty).ToList();
            }
            if (form.RetainedFileIds == null && Request.Form.TryGetValue("retainedFileIds[]", out var rIdsBracket))
            {
                form.RetainedFileIds = ParseIntList(rIdsBracket);
            }
            else if (form.RetainedFileIds == null && Request.Form.ContainsKey("hasRetainedFileIds"))
            {
                form.RetainedFileIds = new List<int>();
            }
        }

        private static List<int> ParseIntList(Microsoft.Extensions.Primitives.StringValues values)
        {
            var list = new List<int>();
            foreach (var raw in values)
            {
                if (int.TryParse(raw, out int parsed) && parsed > 0)
                {
                    list.Add(parsed);
                }
            }
            return list;
        }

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
            if (queryCampusId == TenantIsolationActionFilter.NoCampusSentinel)
            {
                queryCampusId = null;
            }

            var campusId = CampusContextResolver.ResolveCampusId(User, Request, queryCampusId);
            if (campusId == TenantIsolationActionFilter.NoCampusSentinel)
            {
                return null;
            }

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
