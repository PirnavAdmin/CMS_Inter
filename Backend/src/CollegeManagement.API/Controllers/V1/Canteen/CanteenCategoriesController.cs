using Asp.Versioning;
using CollegeManagement.API.DTOs.Canteen.Categories;
using CollegeManagement.API.Helpers.Canteen;
using CollegeManagement.API.Services.Interfaces.Canteen;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace CollegeManagement.API.Controllers.V1.Canteen
{
    [ApiController]
    [ApiVersion("1.0")]
    [Authorize]
    [Route("api/v{version:apiVersion}/canteen-categories")]
    public class CanteenCategoriesController : ControllerBase
    {
        private readonly ICanteenCategoryService _categoryService;

        public CanteenCategoriesController(ICanteenCategoryService categoryService)
        {
            _categoryService = categoryService;
        }

        [HttpGet]
        public async Task<IActionResult> GetAll()
        {
            var campusId = User.ResolveCampusId(Request);
            var categories = await _categoryService.GetAllAsync(campusId);
            return Ok(CanteenApiResponse<IEnumerable<CategoryDto>>.SuccessResponse(categories));
        }

        [HttpGet("{id}")]
        public async Task<IActionResult> GetById(int id)
        {
            var campusId = User.ResolveCampusId(Request);
            var category = await _categoryService.GetByIdAsync(id, campusId);
            if (category == null)
            {
                return NotFound(CanteenApiResponse<string>.ErrorResponse($"Category with ID {id} was not found."));
            }
            return Ok(CanteenApiResponse<CategoryDto>.SuccessResponse(category));
        }

        [HttpPost]
        [Authorize(Policy = "RequireCanteenAdmin")]
        public async Task<IActionResult> Create([FromBody] CreateCategoryDto dto)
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
                var created = await _categoryService.CreateAsync(dto, campusId, userName);
                return CreatedAtAction(nameof(GetById), new { id = created.Id }, CanteenApiResponse<CategoryDto>.SuccessResponse(created, "Category created successfully."));
            }
            catch (InvalidOperationException ex)
            {
                return BadRequest(CanteenApiResponse<string>.ErrorResponse(ex.Message));
            }
        }

        [HttpPut("{id}")]
        [Authorize(Policy = "RequireCanteenAdmin")]
        public async Task<IActionResult> Update(int id, [FromBody] UpdateCategoryDto dto)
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
                var updated = await _categoryService.UpdateAsync(id, dto, campusId, userName);
                return Ok(CanteenApiResponse<CategoryDto>.SuccessResponse(updated, "Category updated successfully."));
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
        [Authorize(Policy = "RequireCanteenAdmin")]
        public async Task<IActionResult> ToggleStatus(int id)
        {
            try
            {
                var campusId = User.ResolveCampusId(Request);
                var userName = User.ResolveUserName();
                var toggled = await _categoryService.ToggleStatusAsync(id, campusId, userName);
                return Ok(CanteenApiResponse<CategoryDto>.SuccessResponse(toggled, $"Category status changed to {toggled.Status}."));
            }
            catch (KeyNotFoundException ex)
            {
                return NotFound(CanteenApiResponse<string>.ErrorResponse(ex.Message));
            }
        }

        [HttpDelete("{id}")]
        [Authorize(Policy = "RequireCanteenAdmin")]
        public async Task<IActionResult> Delete(int id)
        {
            var campusId = User.ResolveCampusId(Request);
            var userName = User.ResolveUserName();
            var (success, blockedByPolicy, message) = await _categoryService.DeleteAsync(id, campusId, userName);

            if (blockedByPolicy)
            {
                return StatusCode(StatusCodes.Status409Conflict, CanteenApiResponse<string>.ErrorResponse(message!));
            }

            if (!success)
            {
                return NotFound(CanteenApiResponse<string>.ErrorResponse(message ?? $"Category with ID {id} was not found."));
            }

            return Ok(CanteenApiResponse<bool>.SuccessResponse(true, "Category deleted successfully."));
        }
    }
}


