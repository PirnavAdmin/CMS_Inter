using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using Asp.Versioning;
using CollegeManagement.API.DTOs.Staff;
using CollegeManagement.API.Filters;
using CollegeManagement.API.Helpers;
using CollegeManagement.API.Services.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Cors;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;

namespace CollegeManagement.API.Controllers.V1
{
    [ApiController]
    [ApiVersion("1.0")]
    [Route("api/v{version:apiVersion}/departments")]
    [EnableCors("AllowFrontend")]
    [Produces("application/json")]
    [Authorize]
    [RequirePermission("department-designation")]
    public class DepartmentController : ControllerBase
    {
        private readonly IDepartmentService _departmentService;
        private readonly IJwtTokenHelper _jwtTokenHelper;

        private readonly IRealtimeEventService? _realtimeEventService;

        public DepartmentController(IDepartmentService departmentService, IJwtTokenHelper jwtTokenHelper, IRealtimeEventService? realtimeEventService = null)
        {
            _departmentService = departmentService;
            _jwtTokenHelper = jwtTokenHelper;
            _realtimeEventService = realtimeEventService;
        }

        private int? ResolveCollegeId(int? queryCollegeId = null)
        {
            if (User?.Identity?.IsAuthenticated != true) return null;
            var role = _jwtTokenHelper.GetRole(User);
            if (User.IsInRole("Super Admin") || string.Equals(role, "Super Admin", System.StringComparison.OrdinalIgnoreCase))
            {
                return queryCollegeId.HasValue && queryCollegeId.Value > 0 ? queryCollegeId.Value : null;
            }
            var collegeId = _jwtTokenHelper.GetCollegeId(User);
            if (collegeId.HasValue && collegeId.Value > 0)
            {
                return collegeId.Value;
            }
            return queryCollegeId.HasValue && queryCollegeId.Value > 0 ? queryCollegeId.Value : null;
        }

        /// <summary>
        /// 1. GET /api/v1/departments
        /// Get all departments with optional staffType and includeInactive filtering.
        /// </summary>
        [HttpGet]
        [BypassPermission]
        [ProducesResponseType(typeof(IEnumerable<DepartmentResponseDto>), StatusCodes.Status200OK)]
        public async Task<ActionResult<IEnumerable<DepartmentResponseDto>>> GetDepartments(
            [FromQuery] string? staffType = null,
            [FromQuery] string? type = null,
            [FromQuery] string? facultyType = null,
            [FromQuery] bool includeInactive = true,
            [FromQuery] int? campusId = null,
            [FromQuery] int? collegeId = null)
        {
            if (campusId == TenantIsolationActionFilter.NoCampusSentinel)
            {
                return Ok(Enumerable.Empty<DepartmentResponseDto>());
            }

            var effectiveStaffType = !string.IsNullOrWhiteSpace(staffType) 
                ? staffType 
                : (!string.IsNullOrWhiteSpace(type) ? type : facultyType);
            var effectiveCollegeId = ResolveCollegeId(collegeId);
            var departments = await _departmentService.GetDepartmentsAsync(effectiveStaffType, includeInactive, campusId, effectiveCollegeId);
            return Ok(departments);
        }

        /// <summary>
        /// 2. GET /api/v1/departments/{id}
        /// Get department details by ID.
        /// </summary>
        [HttpGet("{id:int}")]
        [BypassPermission]
        [ProducesResponseType(typeof(DepartmentResponseDto), StatusCodes.Status200OK)]
        [ProducesResponseType(StatusCodes.Status404NotFound)]
        public async Task<ActionResult<DepartmentResponseDto>> GetDepartmentById(int id)
        {
            var dept = await _departmentService.GetByIdAsync(id);
            if (dept == null)
            {
                return NotFound(new { message = $"Department with ID {id} not found." });
            }
            return Ok(dept);
        }

        /// <summary>
        /// 3. GET /api/v1/departments/summary
        /// Get department master overview statistics (Total, Active, Inactive, Designations, Staff).
        /// </summary>
        [HttpGet("summary")]
        [BypassPermission]
        [ProducesResponseType(typeof(DepartmentSummaryDto), StatusCodes.Status200OK)]
        public async Task<ActionResult<DepartmentSummaryDto>> GetSummary([FromQuery] int? campusId = null, [FromQuery] int? collegeId = null)
        {
            if (campusId == TenantIsolationActionFilter.NoCampusSentinel)
            {
                return Ok(new DepartmentSummaryDto());
            }

            var effectiveCollegeId = ResolveCollegeId(collegeId);
            var summary = await _departmentService.GetSummaryAsync(campusId, effectiveCollegeId);
            return Ok(summary);
        }

        /// <summary>
        /// 4. POST /api/v1/departments
        /// Create a new department with uniqueness validation.
        /// </summary>
        [HttpPost]
        [ProducesResponseType(typeof(DepartmentResponseDto), StatusCodes.Status201Created)]
        [ProducesResponseType(StatusCodes.Status400BadRequest)]
        [ProducesResponseType(StatusCodes.Status409Conflict)]
        public async Task<ActionResult<DepartmentResponseDto>> CreateDepartment([FromBody] CreateDepartmentDto dto, [FromQuery] int? campusId = null, [FromQuery] int? collegeId = null)
        {
            if (string.IsNullOrWhiteSpace(dto.DepartmentName))
            {
                return BadRequest(new { message = "Department name is required." });
            }

            var effectiveCampusId = campusId ?? dto.CampusId;
            var effectiveCollegeId = ResolveCollegeId(collegeId ?? dto.CollegeId);
            var isNameValid = await _departmentService.ValidateNameAsync(dto.DepartmentName, null, effectiveCampusId, effectiveCollegeId);
            if (!isNameValid)
            {
                return Conflict(new { message = $"Department with name '{dto.DepartmentName}' already exists." });
            }

            if (!string.IsNullOrWhiteSpace(dto.DepartmentCode))
            {
                var isCodeValid = await _departmentService.ValidateCodeAsync(dto.DepartmentCode, null, effectiveCampusId, effectiveCollegeId);
                if (!isCodeValid)
                {
                    return Conflict(new { message = $"Department with code '{dto.DepartmentCode}' already exists." });
                }
            }

            var created = await _departmentService.CreateDepartmentAsync(dto, effectiveCampusId, effectiveCollegeId);
            if (_realtimeEventService != null)
            {
                await _realtimeEventService.PublishDomainChangeAsync("Departments", "Created", campusId, created.DepartmentId.ToString());
            }
            return CreatedAtAction(nameof(GetDepartmentById), new { id = created.DepartmentId }, created);
        }

        /// <summary>
        /// 5. PUT /api/v1/departments/{id}
        /// Update an existing department.
        /// </summary>
        [HttpPut("{id:int}")]
        [ProducesResponseType(typeof(DepartmentResponseDto), StatusCodes.Status200OK)]
        [ProducesResponseType(StatusCodes.Status400BadRequest)]
        [ProducesResponseType(StatusCodes.Status404NotFound)]
        [ProducesResponseType(StatusCodes.Status409Conflict)]
        public async Task<ActionResult<DepartmentResponseDto>> UpdateDepartment(int id, [FromBody] UpdateDepartmentDto dto, [FromQuery] int? campusId = null, [FromQuery] int? collegeId = null)
        {
            if (string.IsNullOrWhiteSpace(dto.DepartmentName))
            {
                return BadRequest(new { message = "Department name is required." });
            }

            var effectiveCampusId = campusId ?? dto.CampusId;
            var effectiveCollegeId = ResolveCollegeId(collegeId ?? dto.CollegeId);
            var isNameValid = await _departmentService.ValidateNameAsync(dto.DepartmentName, excludeId: id, campusId: effectiveCampusId, collegeId: effectiveCollegeId);
            if (!isNameValid)
            {
                return Conflict(new { message = $"Department with name '{dto.DepartmentName}' already exists." });
            }

            if (!string.IsNullOrWhiteSpace(dto.DepartmentCode))
            {
                var isCodeValid = await _departmentService.ValidateCodeAsync(dto.DepartmentCode, excludeId: id, campusId: effectiveCampusId, collegeId: effectiveCollegeId);
                if (!isCodeValid)
                {
                    return Conflict(new { message = $"Department with code '{dto.DepartmentCode}' already exists." });
                }
            }

            var updated = await _departmentService.UpdateDepartmentAsync(id, dto, effectiveCampusId, effectiveCollegeId);
            if (updated == null)
            {
                return NotFound(new { message = $"Department with ID {id} not found." });
            }

            if (_realtimeEventService != null)
            {
                await _realtimeEventService.PublishDomainChangeAsync("Departments", "Updated", campusId, id.ToString());
            }

            return Ok(updated);
        }

        /// <summary>
        /// 6. DELETE /api/v1/departments/{id}
        /// Delete department after verifying no designation or staff dependencies exist.
        /// </summary>
        [HttpDelete("{id:int}")]
        [ProducesResponseType(StatusCodes.Status204NoContent)]
        [ProducesResponseType(StatusCodes.Status400BadRequest)]
        [ProducesResponseType(StatusCodes.Status404NotFound)]
        public async Task<IActionResult> DeleteDepartment(int id)
        {
            var (success, message) = await _departmentService.DeleteDepartmentAsync(id);
            if (!success)
            {
                if (message.Contains("not found")) return NotFound(new { message });
                return BadRequest(new { message });
            }

            if (_realtimeEventService != null)
            {
                await _realtimeEventService.PublishDomainChangeAsync("Departments", "Deleted", null, id.ToString());
            }
            return NoContent();
        }

        /// <summary>
        /// 7. GET /api/v1/departments/validate-code
        /// Validate department code uniqueness.
        /// </summary>
        [HttpGet("validate-code")]
        [BypassPermission]
        public async Task<IActionResult> ValidateCode([FromQuery] string code, [FromQuery] int? excludeId = null, [FromQuery] int? campusId = null, [FromQuery] int? collegeId = null)
{
    var isValid = await _departmentService.ValidateCodeAsync(code, excludeId, campusId, ResolveCollegeId(collegeId));
            return Ok(new { isValid, message = isValid ? "Code is available." : "Code is already in use." });
        }

        /// <summary>
        /// 8. GET /api/v1/departments/validate-name
        /// Validate department name uniqueness.
        /// </summary>
        [HttpGet("validate-name")]
        [BypassPermission]
        public async Task<IActionResult> ValidateName([FromQuery] string name, [FromQuery] int? excludeId = null, [FromQuery] int? campusId = null, [FromQuery] int? collegeId = null)
{
    var isValid = await _departmentService.ValidateNameAsync(name, excludeId, campusId, ResolveCollegeId(collegeId));
            return Ok(new { isValid, message = isValid ? "Name is available." : "Name is already in use." });
        }

        /// <summary>
        /// 9. POST /api/v1/departments/import-excel
        /// Import Departments and Designations from Excel workbook (.xlsx / .xls) with row-level validation and auto-mapping.
        /// </summary>
        [HttpPost("import-excel")]
        [HttpPost("/api/v1/departments-designations/import-excel")]
        [HttpPost("/api/v1/departments-designations/import")]
        [Consumes("multipart/form-data")]
        [ProducesResponseType(typeof(MasterImportResultDto), StatusCodes.Status200OK)]
        public async Task<IActionResult> ImportExcel([FromForm] DepartmentImportExcelRequestDto dto, [FromQuery] int? campusId = null, [FromQuery] int? collegeId = null)
        {
            if (dto.File == null || dto.File.Length == 0)
            {
                return BadRequest(new { message = "Please provide a valid Excel file (.xlsx or .xls)." });
            }
            var result = await _departmentService.ImportDepartmentsAndDesignationsFromExcelAsync(dto.File, dto.DefaultStaffType, campusId, ResolveCollegeId(collegeId));
            return Ok(result);
        }

        /// <summary>
        /// 10. POST /api/v1/departments/import
        /// Flexible Department and Designation import supporting multipart Excel file or JSON payload.
        /// </summary>
        [HttpPost("import")]
        [ProducesResponseType(typeof(MasterImportResultDto), StatusCodes.Status200OK)]
        public async Task<IActionResult> ImportDepartments([FromForm] DepartmentImportExcelRequestDto? formDto, [FromBody] DepartmentBulkImportRequestDto? jsonDto, [FromQuery] int? campusId = null, [FromQuery] int? collegeId = null)
        {
            if (Request.HasFormContentType && Request.Form.Files.Count > 0)
            {
                var file = Request.Form.Files[0];
                var staffType = Request.Form["defaultStaffType"].FirstOrDefault() ?? Request.Form["staffType"].FirstOrDefault();
                var result = await _departmentService.ImportDepartmentsAndDesignationsFromExcelAsync(file, staffType, campusId, ResolveCollegeId(collegeId));
                return Ok(result);
            }

            if (jsonDto != null && jsonDto.Departments != null && jsonDto.Departments.Any())
            {
                var result = await _departmentService.BulkImportDepartmentsAsync(jsonDto.Departments, jsonDto.DefaultStaffType, campusId, ResolveCollegeId(collegeId));
                return Ok(result);
            }

            return BadRequest(new { message = "Please provide an Excel file or JSON list of departments to import." });
        }

        /// <summary>
        /// 11. POST /api/v1/departments/bulk and /api/v1/departments/bulk-import
        /// Bulk create or update departments from JSON array.
        /// </summary>
        [HttpPost("bulk")]
        [HttpPost("bulk-import")]
        [ProducesResponseType(typeof(MasterImportResultDto), StatusCodes.Status200OK)]
        public async Task<IActionResult> BulkImport([FromBody] List<CreateDepartmentDto> dtos, [FromQuery] string? staffType = null, [FromQuery] int? campusId = null, [FromQuery] int? collegeId = null)
        {
            if (dtos == null || !dtos.Any())
            {
                return BadRequest(new { message = "Department list cannot be empty." });
            }
            var result = await _departmentService.BulkImportDepartmentsAsync(dtos, staffType, campusId, ResolveCollegeId(collegeId));
            return Ok(result);
        }

        /// <summary>
        /// 12. GET /api/v1/departments/export-template, /api/v1/departments/template
        /// Download sample Excel template for Department bulk import (3 columns: Department Name, Staff Type, Status).
        /// </summary>
        [HttpGet("export-template")]
        [HttpGet("template")]
        [BypassPermission]
        public async Task<IActionResult> DownloadDepartmentTemplate([FromQuery] string? staffType = null, [FromQuery] string? type = null, [FromQuery] int? campusId = null, [FromQuery] int? collegeId = null)
        {
            var effectiveStaffType = staffType ?? type;
            var (bytes, contentType, fileName) = await _departmentService.GenerateDepartmentTemplateExcelAsync(effectiveStaffType, campusId, ResolveCollegeId(collegeId));
            return File(bytes, contentType, fileName);
        }

        /// <summary>
        /// 12b. GET /api/v1/departments-designations/template and /api/v1/departments-designations/export-template
        /// Download 2-sheet unified Excel template for both Departments and Designations.
        /// </summary>
        [HttpGet("/api/v1/departments-designations/template")]
        [HttpGet("/api/v1/departments-designations/export-template")]
        [BypassPermission]
        public async Task<IActionResult> DownloadUnifiedTemplate([FromQuery] string? staffType = null, [FromQuery] string? type = null, [FromQuery] int? campusId = null, [FromQuery] int? collegeId = null)
        {
            var effectiveStaffType = staffType ?? type;
            var (bytes, contentType, fileName) = await _departmentService.GenerateDepartmentDesignationTemplateExcelAsync(effectiveStaffType, campusId, ResolveCollegeId(collegeId));
            return File(bytes, contentType, fileName);
        }

        /// <summary>
        /// 13. GET /api/v1/departments/export-excel and /api/v1/departments/export
        /// Export all or filtered departments to Excel workbook (.xlsx).
        /// </summary>
        [HttpGet("export-excel")]
        [HttpGet("export")]
        [BypassPermission]
        public async Task<IActionResult> ExportExcel([FromQuery] string? staffType = null, [FromQuery] string? type = null, [FromQuery] int? campusId = null, [FromQuery] int? collegeId = null)
        {
            var effectiveStaffType = staffType ?? type;
            var (bytes, contentType, fileName) = await _departmentService.ExportDepartmentsExcelAsync(effectiveStaffType, campusId, ResolveCollegeId(collegeId));
            return File(bytes, contentType, fileName);
        }
    }
}
