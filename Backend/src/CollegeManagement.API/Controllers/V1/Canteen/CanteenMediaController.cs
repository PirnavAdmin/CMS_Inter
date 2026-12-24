using Asp.Versioning;
using CollegeManagement.API.Helpers.Canteen;
using CollegeManagement.API.Services.Interfaces.Canteen;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Cors;
using Microsoft.AspNetCore.Mvc;

namespace CollegeManagement.API.Controllers.V1.Canteen
{
    public class CanteenMediaUploadRequest
    {
        public IFormFile? File { get; set; }
        public string Folder { get; set; } = "menu";
    }

    [ApiController]
    [ApiVersion("1.0")]
    [Route("api/v{version:apiVersion}/canteen-media")]
    [EnableCors("AllowFrontend")]
    [Authorize]
    public class CanteenMediaController : ControllerBase
    {
        private readonly ICanteenMediaStorageService _mediaStorageService;
        private readonly ILogger<CanteenMediaController> _logger;

        public CanteenMediaController(ICanteenMediaStorageService mediaStorageService, ILogger<CanteenMediaController> logger)
        {
            _mediaStorageService = mediaStorageService;
            _logger = logger;
        }

        [HttpPost("upload")]
        [Consumes("multipart/form-data")]
        [RequestSizeLimit(10 * 1024 * 1024)]
        public async Task<IActionResult> Upload([FromForm] CanteenMediaUploadRequest request)
        {
            var uploadedFile = request?.File;
            if (uploadedFile == null && Request.HasFormContentType && Request.Form.Files.Count > 0)
            {
                uploadedFile = Request.Form.Files["file"]
                            ?? Request.Form.Files["image"]
                            ?? Request.Form.Files["photo"]
                            ?? Request.Form.Files[0];
            }

            if (uploadedFile == null || uploadedFile.Length == 0)
            {
                return BadRequest(CanteenApiResponse<string>.ErrorResponse("No file was uploaded. Please provide an image file under the 'file' field."));
            }

            try
            {
                var folder = request?.Folder;
                var rawFolder = (string.IsNullOrWhiteSpace(folder) ? (Request.Query["folder"].ToString() ?? "menu") : folder).Trim().ToLowerInvariant();
                var allowedFolders = new HashSet<string>(StringComparer.OrdinalIgnoreCase) { "menu", "payments", "outlets", "general" };
                var targetFolder = allowedFolders.Contains(rawFolder) ? rawFolder : "general";
                var relativePath = await _mediaStorageService.SaveImageAsync(uploadedFile, targetFolder);
                var result = new
                {
                    fileUrl = relativePath,
                    fileName = Path.GetFileName(relativePath),
                    fileSizeBytes = uploadedFile.Length,
                    contentType = uploadedFile.ContentType
                };

                return Ok(CanteenApiResponse<object>.SuccessResponse(result, "Image uploaded successfully."));
            }
            catch (ArgumentException ex)
            {
                return BadRequest(CanteenApiResponse<string>.ErrorResponse(ex.Message));
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Unexpected error occurred while uploading media file.");
                return StatusCode(500, CanteenApiResponse<string>.ErrorResponse("An error occurred while uploading the file."));
            }
        }
    }
}


