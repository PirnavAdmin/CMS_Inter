using Asp.Versioning;
using CollegeManagement.API.Data;
using CollegeManagement.API.DTOs.Canteen.Menu;
using CollegeManagement.API.Helpers.Canteen;
using CollegeManagement.API.Services.Interfaces.Canteen;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace CollegeManagement.API.Controllers.V1.Canteen
{
    [ApiController]
    [ApiVersion("1.0")]
    [Route("api/v{version:apiVersion}/canteen-menu")]
    public class CanteenMenuController : ControllerBase
    {
        private readonly ICanteenMenuService _menuService;
        private readonly ICanteenMediaStorageService _mediaStorageService;
        private readonly AppDbContext _dbContext;

        public CanteenMenuController(ICanteenMenuService menuService, ICanteenMediaStorageService mediaStorageService, AppDbContext dbContext)
        {
            _menuService = menuService;
            _mediaStorageService = mediaStorageService;
            _dbContext = dbContext;
        }

        private async Task<(int? OutletId, IActionResult? ForbiddenResult)> ResolveRestrictedMenuOutletAsync(int campusId, string forbiddenActionMessage)
        {
            if (!User.IsOutletRestrictedRole())
            {
                return (null, null);
            }

            var liveOutletId = await CanteenClaimsHelper.ResolveLiveAssignedOutletIdAsync(_dbContext, User, campusId);
            if (!liveOutletId.HasValue || liveOutletId.Value <= 0)
            {
                return (null, StatusCode(StatusCodes.Status403Forbidden,
                    CanteenApiResponse<string>.ErrorResponse(forbiddenActionMessage)));
            }

            return (liveOutletId.Value, null);
        }

        [HttpGet]
        [Authorize]
        public async Task<IActionResult> GetAll([FromQuery] MenuItemFilterDto filter)
        {
            var campusId = User.ResolveCampusId(Request);
            if (User.IsOutletRestrictedRole())
            {
                var liveOutletId = await CanteenClaimsHelper.ResolveLiveAssignedOutletIdAsync(_dbContext, User, campusId);
                if (!liveOutletId.HasValue)
                {
                    return Ok(CanteenApiResponse<IEnumerable<MenuItemDto>>.SuccessResponse(Array.Empty<MenuItemDto>()));
                }
                filter ??= new MenuItemFilterDto();
                filter.OutletId = liveOutletId.Value;
            }
            var items = await _menuService.GetAllAsync(campusId, filter);
            return Ok(CanteenApiResponse<IEnumerable<MenuItemDto>>.SuccessResponse(items));
        }

        [HttpGet("{id}")]
        [Authorize]
        public async Task<IActionResult> GetById(int id)
        {
            var campusId = User.ResolveCampusId(Request);
            var item = await _menuService.GetByIdAsync(id, campusId);
            if (item == null)
            {
                return NotFound(CanteenApiResponse<string>.ErrorResponse($"Menu item with ID {id} was not found."));
            }

            var (restrictedOutletId, forbidResult) = await ResolveRestrictedMenuOutletAsync(
                campusId,
                "You do not have permission to view menu items for this outlet.");
            if (forbidResult != null) return forbidResult;
            if (restrictedOutletId.HasValue && item.OutletId != restrictedOutletId.Value)
            {
                return StatusCode(StatusCodes.Status403Forbidden,
                    CanteenApiResponse<string>.ErrorResponse("You do not have permission to view menu items for this outlet."));
            }

            return Ok(CanteenApiResponse<MenuItemDto>.SuccessResponse(item));
        }

        [HttpPost]
        [Authorize(Policy = "RequireCanteenMenuAccess")]
        public async Task<IActionResult> Create([FromBody] CreateMenuItemDto dto)
        {
            if (!ModelState.IsValid)
            {
                var errors = ModelState.Values.SelectMany(v => v.Errors).Select(e => e.ErrorMessage).ToList();
                return BadRequest(CanteenApiResponse<string>.ErrorResponse("Validation failed.", errors));
            }

            try
            {
                var campusId = User.ResolveCampusId(Request);
                var (restrictedOutletId, forbidResult) = await ResolveRestrictedMenuOutletAsync(
                    campusId,
                    "You do not have permission to create menu items without an assigned canteen outlet.");
                if (forbidResult != null) return forbidResult;

                if (restrictedOutletId.HasValue)
                {
                    if (dto.OutletId > 0 && dto.OutletId != restrictedOutletId.Value)
                    {
                        return StatusCode(StatusCodes.Status403Forbidden,
                            CanteenApiResponse<string>.ErrorResponse("You do not have permission to create menu items for this outlet."));
                    }
                    dto.OutletId = restrictedOutletId.Value;
                }

                var userName = User.ResolveUserName();
                var created = await _menuService.CreateAsync(dto, campusId, userName);
                return CreatedAtAction(nameof(GetById), new { id = created.Id }, CanteenApiResponse<MenuItemDto>.SuccessResponse(created, "Menu item created successfully."));
            }
            catch (InvalidOperationException ex)
            {
                return BadRequest(CanteenApiResponse<string>.ErrorResponse(ex.Message));
            }
        }

        [HttpPut("{id}")]
        [Authorize(Policy = "RequireCanteenMenuAccess")]
        public async Task<IActionResult> Update(int id, [FromBody] UpdateMenuItemDto dto)
        {
            if (!ModelState.IsValid)
            {
                var errors = ModelState.Values.SelectMany(v => v.Errors).Select(e => e.ErrorMessage).ToList();
                return BadRequest(CanteenApiResponse<string>.ErrorResponse("Validation failed.", errors));
            }

            try
            {
                var campusId = User.ResolveCampusId(Request);
                var (restrictedOutletId, forbidResult) = await ResolveRestrictedMenuOutletAsync(
                    campusId,
                    "You do not have permission to update menu items without an assigned canteen outlet.");
                if (forbidResult != null) return forbidResult;

                if (restrictedOutletId.HasValue)
                {
                    var existing = await _menuService.GetByIdAsync(id, campusId);
                    if (existing == null)
                    {
                        return NotFound(CanteenApiResponse<string>.ErrorResponse($"Menu item with ID {id} was not found."));
                    }
                    if (existing.OutletId != restrictedOutletId.Value || (dto.OutletId > 0 && dto.OutletId != restrictedOutletId.Value))
                    {
                        return StatusCode(StatusCodes.Status403Forbidden,
                            CanteenApiResponse<string>.ErrorResponse("You do not have permission to update menu items for this outlet."));
                    }
                    dto.OutletId = restrictedOutletId.Value;
                }

                var userName = User.ResolveUserName();
                var updated = await _menuService.UpdateAsync(id, dto, campusId, userName);
                return Ok(CanteenApiResponse<MenuItemDto>.SuccessResponse(updated, "Menu item updated successfully."));
            }
            catch (KeyNotFoundException ex)
            {
                return NotFound(CanteenApiResponse<string>.ErrorResponse(ex.Message));
            }
            catch (InvalidOperationException ex)
            {
                return BadRequest(CanteenApiResponse<string>.ErrorResponse(ex.Message));
            }
        }

        [HttpPatch("{id}/status")]
        [Authorize(Policy = "RequireCanteenMenuAccess")]
        public async Task<IActionResult> ToggleStatus(int id)
        {
            try
            {
                var campusId = User.ResolveCampusId(Request);
                var (restrictedOutletId, forbidResult) = await ResolveRestrictedMenuOutletAsync(
                    campusId,
                    "You do not have permission to update menu items without an assigned canteen outlet.");
                if (forbidResult != null) return forbidResult;

                if (restrictedOutletId.HasValue)
                {
                    var existing = await _menuService.GetByIdAsync(id, campusId);
                    if (existing == null)
                    {
                        return NotFound(CanteenApiResponse<string>.ErrorResponse($"Menu item with ID {id} was not found."));
                    }
                    if (existing.OutletId != restrictedOutletId.Value)
                    {
                        return StatusCode(StatusCodes.Status403Forbidden,
                            CanteenApiResponse<string>.ErrorResponse("You do not have permission to update menu items for this outlet."));
                    }
                }

                var userName = User.ResolveUserName();
                var toggled = await _menuService.ToggleStatusAsync(id, campusId, userName);
                return Ok(CanteenApiResponse<MenuItemDto>.SuccessResponse(toggled, $"Menu item status changed to {toggled.Status}."));
            }
            catch (KeyNotFoundException ex)
            {
                return NotFound(CanteenApiResponse<string>.ErrorResponse(ex.Message));
            }
        }

        [HttpPatch("{id}/publish")]
        [Authorize(Policy = "RequireCanteenMenuAccess")]
        public async Task<IActionResult> TogglePublish(int id)
        {
            try
            {
                var campusId = User.ResolveCampusId(Request);
                var (restrictedOutletId, forbidResult) = await ResolveRestrictedMenuOutletAsync(
                    campusId,
                    "You do not have permission to publish menu items without an assigned canteen outlet.");
                if (forbidResult != null) return forbidResult;

                if (restrictedOutletId.HasValue)
                {
                    var existing = await _menuService.GetByIdAsync(id, campusId);
                    if (existing == null)
                    {
                        return NotFound(CanteenApiResponse<string>.ErrorResponse($"Menu item with ID {id} was not found."));
                    }
                    if (existing.OutletId != restrictedOutletId.Value)
                    {
                        return StatusCode(StatusCodes.Status403Forbidden,
                            CanteenApiResponse<string>.ErrorResponse("You do not have permission to publish menu items for this outlet."));
                    }
                }

                var userName = User.ResolveUserName();
                var toggled = await _menuService.TogglePublishAsync(id, campusId, userName);
                return Ok(CanteenApiResponse<MenuItemDto>.SuccessResponse(toggled, $"Menu item publication status changed to {toggled.PublicationStatus}."));
            }
            catch (KeyNotFoundException ex)
            {
                return NotFound(CanteenApiResponse<string>.ErrorResponse(ex.Message));
            }
        }

        [HttpDelete("{id}")]
        [Authorize(Policy = "RequireCanteenMenuAccess")]
        public async Task<IActionResult> Delete(int id)
        {
            var campusId = User.ResolveCampusId(Request);
            var (restrictedOutletId, forbidResult) = await ResolveRestrictedMenuOutletAsync(
                campusId,
                "You do not have permission to delete menu items without an assigned canteen outlet.");
            if (forbidResult != null) return forbidResult;

            if (restrictedOutletId.HasValue)
            {
                var existing = await _menuService.GetByIdAsync(id, campusId);
                if (existing == null)
                {
                    return NotFound(CanteenApiResponse<string>.ErrorResponse($"Menu item with ID {id} was not found."));
                }
                if (existing.OutletId != restrictedOutletId.Value)
                {
                    return StatusCode(StatusCodes.Status403Forbidden,
                        CanteenApiResponse<string>.ErrorResponse("You do not have permission to delete menu items for this outlet."));
                }
            }

            var userName = User.ResolveUserName();
            var (success, blockedByPolicy, message) = await _menuService.DeleteAsync(id, campusId, userName);

            if (blockedByPolicy)
            {
                return StatusCode(StatusCodes.Status409Conflict, CanteenApiResponse<string>.ErrorResponse(message!));
            }

            if (!success)
            {
                return NotFound(CanteenApiResponse<string>.ErrorResponse(message ?? $"Menu item with ID {id} was not found."));
            }

            return Ok(CanteenApiResponse<bool>.SuccessResponse(true, "Menu item deleted successfully."));
        }

        [HttpPost("{id}/restock")]
        [Authorize(Policy = "RequireCanteenAdmin")]
        public async Task<IActionResult> RestockToday(int id, [FromBody] RestockMenuItemDto dto)
        {
            if (!ModelState.IsValid)
            {
                var errors = ModelState.Values.SelectMany(v => v.Errors).Select(e => e.ErrorMessage).ToList();
                return BadRequest(CanteenApiResponse<string>.ErrorResponse("Validation failed.", errors));
            }

            try
            {
                var campusId = User.ResolveCampusId(Request);
                var userName = User.ResolveUserName();
                var updated = await _menuService.RestockTodayAsync(id, dto.AddPortions, campusId, userName);
                return Ok(CanteenApiResponse<MenuItemDto>.SuccessResponse(updated, $"Added {dto.AddPortions} portions for today. Resets to {updated.DailyCapacity} tomorrow morning."));
            }
            catch (KeyNotFoundException ex)
            {
                return NotFound(CanteenApiResponse<string>.ErrorResponse(ex.Message));
            }
            catch (InvalidOperationException ex)
            {
                return BadRequest(CanteenApiResponse<string>.ErrorResponse(ex.Message));
            }
        }

        [HttpPost("reset-capacity")]
        [Authorize(Policy = "RequireCanteenMenuAccess")]
        public async Task<IActionResult> ResetDailyCapacity([FromQuery] bool force = false)
        {
            var campusId = User.ResolveCampusId(Request);
            var (restrictedOutletId, forbidResult) = await ResolveRestrictedMenuOutletAsync(
                campusId,
                "You do not have permission to reset daily capacity without an assigned canteen outlet.");
            if (forbidResult != null) return forbidResult;

            var userName = User.ResolveUserName();
            var count = await _menuService.ResetDailyCapacityAsync(campusId, userName, force, restrictedOutletId);
            return Ok(CanteenApiResponse<int>.SuccessResponse(count, $"Daily capacity reset successfully. {count} items restored to full daily capacity."));
        }

        [HttpPost("upload-image")]
        [Authorize(Policy = "RequireCanteenMenuAccess")]
        [Consumes("multipart/form-data")]
        [RequestSizeLimit(10 * 1024 * 1024)]
        public async Task<IActionResult> UploadImage(IFormFile? file)
        {
            var uploadedFile = file;
            if (uploadedFile == null && Request.HasFormContentType && Request.Form.Files.Count > 0)
            {
                uploadedFile = Request.Form.Files["file"]
                            ?? Request.Form.Files["image"]
                            ?? Request.Form.Files["photo"]
                            ?? Request.Form.Files[0];
            }

            if (uploadedFile == null || uploadedFile.Length == 0)
            {
                return BadRequest(CanteenApiResponse<string>.ErrorResponse("No file was uploaded."));
            }

            try
            {
                var relativePath = await _mediaStorageService.SaveImageAsync(uploadedFile, "menu");
                var result = new
                {
                    fileUrl = relativePath,
                    fileName = Path.GetFileName(relativePath),
                    fileSizeBytes = uploadedFile.Length
                };
                return Ok(CanteenApiResponse<object>.SuccessResponse(result, "Image uploaded successfully."));
            }
            catch (ArgumentException ex)
            {
                return BadRequest(CanteenApiResponse<string>.ErrorResponse(ex.Message));
            }
        }
    }
}


