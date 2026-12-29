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

        private const long MaxUploadSizeBytes = 10 * 1024 * 1024;
        private static readonly HashSet<string> AllowedFolders = new(StringComparer.OrdinalIgnoreCase)
        {
            "menu", "payments", "outlets", "general"
        };

        [HttpPost("upload")]
        [Consumes("multipart/form-data")]
        [RequestSizeLimit(MaxUploadSizeBytes)]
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
                return CanteenControllerResults.BadRequest("No file was uploaded. Please provide an image file under the 'file' field.");
            }

            if (uploadedFile.Length > MaxUploadSizeBytes)
            {
                return CanteenControllerResults.BadRequest("File size exceeds maximum allowed limit of 10MB.");
            }

            try
            {
                var explicitFolder = !string.IsNullOrWhiteSpace(request?.Folder)
                    ? request!.Folder
                    : Request.Query["folder"].ToString();
                var targetFolder = string.IsNullOrWhiteSpace(explicitFolder)
                    ? "menu"
                    : explicitFolder.Trim().ToLowerInvariant();
                if (!AllowedFolders.Contains(targetFolder))
                {
                    return CanteenControllerResults.BadRequest($"Invalid upload folder '{explicitFolder}'. Allowed folders: {string.Join(", ", AllowedFolders)}.");
                }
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
                return CanteenControllerResults.BadRequest(ex.Message);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Unexpected error occurred while uploading media file.");
                return CanteenControllerResults.ServerError("An error occurred while uploading the file.");
            }
        }
    }
}


