using System;
using System.Collections.Generic;
using System.ComponentModel.DataAnnotations;
using System.Threading;
using System.Threading.Tasks;
using CollegeManagement.API.DTOs.Subject;
using CollegeManagement.API.Filters;
using CollegeManagement.API.Helpers;
using CollegeManagement.API.Services;
using CollegeManagement.API.Services.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Cors;
using Microsoft.AspNetCore.Mvc;

namespace CollegeManagement.API.Controllers
{
    /// <summary>
    /// API controller for Subject management, handling creation, retrieval, updates, and deletion of subjects by academic context (Board + Group + Academic Level).
    /// </summary>
    [ApiController]
    [Route("api/v1/[controller]")]
    [EnableCors("AllowFrontend")]
    [Authorize]
    [RequirePermission("subject-management")]
    public class SubjectsController : ControllerBase
    {
        private readonly ISubjectService _service;
        private readonly IJwtTokenHelper _jwtTokenHelper;

        private readonly IRealtimeEventService? _realtimeEventService;

        public SubjectsController(ISubjectService service, IJwtTokenHelper jwtTokenHelper, IRealtimeEventService? realtimeEventService = null)
        {
            _service = service;
            _jwtTokenHelper = jwtTokenHelper;
            _realtimeEventService = realtimeEventService;
        }

        private int? ResolveCollegeId(int? fallbackCollegeId = null)
        {
            if (User?.Identity?.IsAuthenticated != true)
            {
                if (Request.Headers.TryGetValue("X-College-Id", out var anonCol) && int.TryParse(anonCol.FirstOrDefault(), out int aCol) && aCol > 0)
                    return aCol;
                return fallbackCollegeId;
            }

            var role = _jwtTokenHelper.GetRole(User);
            if (User.IsInRole("Super Admin") || string.Equals(role, "Super Admin", StringComparison.OrdinalIgnoreCase))
            {
                if (Request.Headers.TryGetValue("X-College-Id", out var xCol) && int.TryParse(xCol.FirstOrDefault(), out int hCol) && hCol > 0)
                {
                    return hCol;
                }
                return fallbackCollegeId;
            }

            var collegeId = _jwtTokenHelper.GetCollegeId(User);
            if (collegeId.HasValue && collegeId.Value > 0)
            {
                return collegeId.Value;
            }

            if (Request.Headers.TryGetValue("X-College-Id", out var headerCol) && int.TryParse(headerCol.FirstOrDefault(), out int parsedHeaderCol) && parsedHeaderCol > 0)
            {
                return parsedHeaderCol;
            }

            if (fallbackCollegeId.HasValue && fallbackCollegeId.Value > 0)
            {
                return fallbackCollegeId.Value;
            }

            return TenantIsolationActionFilter.NoCampusSentinel;
        }

        private static List<int> ParsePositiveIds(int? singleId, string? csvIds)
        {
            var ids = new HashSet<int>();
            if (singleId.HasValue && singleId.Value > 0)
            {
                ids.Add(singleId.Value);
            }

            if (!string.IsNullOrWhiteSpace(csvIds))
            {
                foreach (var part in csvIds.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries))
                {
                    if (int.TryParse(part, out int parsed) && parsed > 0)
                    {
                        ids.Add(parsed);
                    }
                }
            }

            return new List<int>(ids);
        }

        /// <summary>
        /// Retrieves subjects from Subject Management, strictly scoped by College, Campus(es), Board(s), Academic Year, Group, Academic Level, Active Status, and optional Department.
        /// </summary>
        [HttpGet]
        public async Task<IActionResult> GetAllSubjects(
            [FromQuery] int? collegeId = null,
            [FromQuery] int? campusId = null,
            [FromQuery] string? campusIds = null,
            [FromQuery] int? boardId = null,
            [FromQuery] string? boardIds = null,
            [FromQuery] int? academicYearId = null,
            [FromQuery] int? groupId = null,
            [FromQuery] int? academicLevelId = null,
            [FromQuery] bool? isActive = null,
            [FromQuery] string? search = null,
            [FromQuery] string? department = null,
            [FromQuery] int? departmentId = null,
            CancellationToken cancellationToken = default)
        {
            var scopedCollegeId = ResolveCollegeId(collegeId);
            if (scopedCollegeId == TenantIsolationActionFilter.NoCampusSentinel)
            {
                return Ok(new List<SubjectDto>());
            }

            var parsedCampusIds = ParsePositiveIds(campusId, campusIds);
            var parsedBoardIds = ParsePositiveIds(boardId, boardIds);
            string? deptName = await _service.ResolveDepartmentNameAsync(department, departmentId, cancellationToken);

            var subjects = await _service.GetScopedAsync(
                scopedCollegeId,
                parsedCampusIds,
                parsedBoardIds,
                academicYearId,
                groupId,
                academicLevelId,
                isActive,
                search,
                cancellationToken);

            return Ok(_service.ApplyDepartmentFilter(subjects, deptName));
        }

        /// <summary>
        /// Searches subjects with filters for search keyword, BoardId, GroupId, AcademicLevelId, Department, and active status.
        /// </summary>
        [HttpGet("search")]
        public async Task<IActionResult> Search(
            [FromQuery] string? search = null,
            [FromQuery] int? boardId = null,
            [FromQuery] int? groupId = null,
            [FromQuery] int? academicLevelId = null,
            [FromQuery] bool? isActive = null,
            [FromQuery] string? department = null,
            [FromQuery] int? departmentId = null,
            CancellationToken cancellationToken = default)
        {
            var scopedCollegeId = ResolveCollegeId();
            if (scopedCollegeId == TenantIsolationActionFilter.NoCampusSentinel)
            {
                return Ok(new List<SubjectDto>());
            }

            string? deptName = await _service.ResolveDepartmentNameAsync(department, departmentId, cancellationToken);
            var results = await _service.SearchAsync(search, boardId, groupId, academicLevelId, isActive, scopedCollegeId, cancellationToken);
            return Ok(_service.ApplyDepartmentFilter(results, deptName));
        }

        /// <summary>
        /// Retrieves subjects for a specific academic context (Board + Group + Academic Level).
        /// </summary>
        [HttpGet("context")]
        [Authorize(Roles = "Admin,Teacher,Faculty,Teaching Staff,Staff,Student,Parent")]
        [BypassPermission]
        public async Task<IActionResult> GetByContext(
            [FromQuery] int boardId,
            [FromQuery] int groupId,
            [FromQuery] int academicLevelId,
            CancellationToken cancellationToken = default)
        {
            if (groupId <= 0 && (boardId <= 0 || academicLevelId <= 0))
                return BadRequest(new { message = "Valid GroupId or BoardId and AcademicLevelId are required." });

            var scopedCollegeId = ResolveCollegeId();
            if (scopedCollegeId == TenantIsolationActionFilter.NoCampusSentinel)
            {
                return Ok(new List<SubjectDto>());
            }

            var subjects = await _service.GetByContextAsync(boardId, groupId, academicLevelId, scopedCollegeId, cancellationToken);
            return Ok(subjects);
        }

        /// <summary>
        /// Checks if a subject code already exists in the given context.
        /// </summary>
        [HttpGet("check-code")]
        public async Task<IActionResult> CheckCode(
            [FromQuery] string subjectCode,
            [FromQuery] int boardId = 0,
            [FromQuery] int groupId = 0,
            [FromQuery] int academicLevelId = 0,
            [FromQuery] int? excludeSubjectId = null,
            CancellationToken cancellationToken = default)
        {
            if (string.IsNullOrWhiteSpace(subjectCode))
                return BadRequest(new { message = "Subject code is required." });

            var scopedCollegeId = ResolveCollegeId();
            if (scopedCollegeId == TenantIsolationActionFilter.NoCampusSentinel)
                return Ok(new { subjectCode, exists = false, isAvailable = true });

            var exists = await _service.SubjectCodeExistsAsync(subjectCode, boardId, groupId, academicLevelId, excludeSubjectId, scopedCollegeId, cancellationToken);
            return Ok(new { subjectCode, exists, isAvailable = !exists });
        }

        /// <summary>
        /// Retrieves all active subjects, optionally filtered by Department.
        /// </summary>
        [HttpGet("active")]
        public async Task<IActionResult> GetActive(
            [FromQuery] string? department = null,
            [FromQuery] int? departmentId = null,
            CancellationToken cancellationToken = default)
        {
            var scopedCollegeId = ResolveCollegeId();
            if (scopedCollegeId == TenantIsolationActionFilter.NoCampusSentinel)
            {
                return Ok(new List<SubjectDto>());
            }

            string? deptName = await _service.ResolveDepartmentNameAsync(department, departmentId, cancellationToken);
            var active = await _service.GetActiveAsync(scopedCollegeId, cancellationToken);
            return Ok(_service.ApplyDepartmentFilter(active, deptName));
        }

        /// <summary>
        /// Retrieves subjects associated with a specific board.
        /// </summary>
        [HttpGet("board/{boardId:int}")]
        public async Task<IActionResult> GetByBoard(int boardId, CancellationToken cancellationToken = default)
        {
            if (boardId <= 0) return BadRequest(new { message = "Valid BoardId is required." });
            return Ok(await _service.GetByBoardIdAsync(boardId, cancellationToken));
        }

        /// <summary>
        /// Retrieves a specific subject by its identifier.
        /// </summary>
        [HttpGet("{id:int}")]
        public async Task<IActionResult> GetSubjectById(int id, CancellationToken cancellationToken = default)
        {
            var subject = await _service.GetByIdAsync(id, cancellationToken);
            if (subject == null)
                return NotFound(new { message = "Subject not found." });

            return Ok(subject);
        }

        /// <summary>
        /// Retrieves subjects associated with a specific academic group identifier.
        /// </summary>
        [HttpGet("group/{groupId:int}")]
        [Authorize(Roles = "Admin,Teacher,Faculty,Teaching Staff,Staff,Student,Parent")]
        [BypassPermission]
        public async Task<IActionResult> GetSubjectsByGroupId(int groupId, CancellationToken cancellationToken = default)
        {
            if (groupId <= 0)
                return BadRequest(new { message = "Valid GroupId is required." });

            return Ok(await _service.GetByGroupIdAsync(groupId, cancellationToken));
        }

        /// <summary>
        /// Creates a new subject in the specified academic context (Board + Group + Academic Level).
        /// </summary>
        [HttpPost]
        public async Task<IActionResult> CreateSubject([FromBody] CreateSubjectDto dto, CancellationToken cancellationToken = default)
        {
            if (!ModelState.IsValid) return ValidationProblem(ModelState);

            try
            {
                var scopedCollegeId = ResolveCollegeId(dto.CollegeId);
                if (scopedCollegeId == TenantIsolationActionFilter.NoCampusSentinel) return BadRequest(new { status = false, message = "Valid college context is required." });
                dto.CollegeId = scopedCollegeId;
                var subject = await _service.CreateAsync(dto, scopedCollegeId, cancellationToken);
                if (_realtimeEventService != null)
                {
                    await _realtimeEventService.PublishDomainChangeAsync("Subjects", "Created", scopedCollegeId, subject.SubjectId.ToString());
                }
                return CreatedAtAction(
                    nameof(GetSubjectById),
                    new { id = subject.SubjectId },
                    new { status = true, message = "Subject created successfully.", data = subject });
            }
            catch (ValidationException ex)
            {
                return BadRequest(new { status = false, message = ex.Message });
            }
            catch (Exception ex)
            {
                var msg = ex.Message;
                if (msg.Contains("Duplicate", StringComparison.OrdinalIgnoreCase) || msg.Contains("1062"))
                {
                    return Conflict(new { status = false, message = $"Subject code '{dto.SubjectCode}' already exists in this academic context." });
                }
                return StatusCode(500, new { status = false, message = msg });
            }
        }

        /// <summary>
        /// Bulk creates multiple subjects in an atomic database transaction.
        /// </summary>
        [HttpPost("bulk")]
        public async Task<IActionResult> BulkCreateSubjects([FromBody] List<CreateSubjectDto> dtos, CancellationToken cancellationToken = default)
        {
            if (dtos == null || !dtos.Any())
                return BadRequest(new { status = false, message = "At least one subject is required for bulk creation." });

            if (!ModelState.IsValid) return ValidationProblem(ModelState);

            try
            {
                var fallbackCol = dtos.FirstOrDefault(d => d.CollegeId.HasValue && d.CollegeId.Value > 0)?.CollegeId;
                var scopedCollegeId = ResolveCollegeId(fallbackCol);
                if (scopedCollegeId == TenantIsolationActionFilter.NoCampusSentinel) return BadRequest(new { status = false, message = "Valid college context is required." });
                foreach (var d in dtos) d.CollegeId = scopedCollegeId;
                var created = await _service.BulkCreateAsync(dtos, scopedCollegeId, cancellationToken);
                if (_realtimeEventService != null)
                {
                    await _realtimeEventService.PublishDomainChangeAsync("Subjects", "BulkCreated", scopedCollegeId);
                }
                return Ok(new { status = true, message = $"{created.Count} subjects created successfully.", data = created });
            }
            catch (ValidationException ex)
            {
                return BadRequest(new { status = false, message = ex.Message });
            }
            catch (Exception ex)
            {
                var msg = ex.Message;
                if (msg.Contains("Duplicate", StringComparison.OrdinalIgnoreCase) || msg.Contains("1062"))
                {
                    return Conflict(new { status = false, message = "One or more subject codes already exist in the selected context." });
                }
                return StatusCode(500, new { status = false, message = msg });
            }
        }

        /// <summary>
        /// Updates an existing subject in the specified academic context.
        /// </summary>
        [HttpPut("{id:int}")]
        public async Task<IActionResult> UpdateSubject(int id, [FromBody] UpdateSubjectDto dto, CancellationToken cancellationToken = default)
        {
            if (!ModelState.IsValid) return ValidationProblem(ModelState);

            try
            {
                var scopedCollegeId = ResolveCollegeId(dto.CollegeId);
                if (scopedCollegeId == TenantIsolationActionFilter.NoCampusSentinel) return BadRequest(new { status = false, message = "Valid college context is required." });
                dto.CollegeId = scopedCollegeId;
                var subject = await _service.UpdateAsync(id, dto, scopedCollegeId, cancellationToken);
                if (subject == null)
                    return NotFound(new { status = false, message = "Subject not found." });

                if (_realtimeEventService != null)
                {
                    await _realtimeEventService.PublishDomainChangeAsync("Subjects", "Updated", scopedCollegeId, id.ToString());
                }
                return Ok(new { status = true, message = "Subject updated successfully.", data = subject });
            }
            catch (ValidationException ex)
            {
                return BadRequest(new { status = false, message = ex.Message });
            }
            catch (Exception ex)
            {
                var msg = ex.Message;
                if (msg.Contains("Duplicate", StringComparison.OrdinalIgnoreCase) || msg.Contains("1062"))
                {
                    return Conflict(new { status = false, message = $"Subject code '{dto.SubjectCode}' already exists in this academic context." });
                }
                return StatusCode(500, new { status = false, message = msg });
            }
        }

        /// <summary>
        /// Updates active status of a subject (Soft Delete / Reactivation).
        /// </summary>
        [HttpPatch("{id:int}/status")]
        public async Task<IActionResult> ChangeStatus(int id, [FromQuery] bool isActive, CancellationToken cancellationToken = default)
        {
            try
            {
                var updated = await _service.ChangeStatusAsync(id, isActive, cancellationToken);
                if (updated == null)
                    return NotFound(new { status = false, message = "Subject not found." });

                if (_realtimeEventService != null)
                {
                    await _realtimeEventService.PublishDomainChangeAsync("Subjects", isActive ? "Activated" : "Deactivated", ResolveCollegeId(), id.ToString());
                }
                return Ok(new { status = true, message = $"Subject {(isActive ? "activated" : "deactivated")} successfully.", data = updated });
            }
            catch (Exception ex)
            {
                return BadRequest(new { status = false, message = ex.Message });
            }
        }

        /// <summary>
        /// Deletes a specific subject by its identifier, checking for foreign key dependencies first.
        /// </summary>
        [HttpDelete("{id:int}")]
        public async Task<IActionResult> DeleteSubject(int id, CancellationToken cancellationToken = default)
        {
            try
            {
                var (success, message) = await _service.DeleteAsync(id, cancellationToken);
                if (!success)
                {
                    if (message.Contains("referenced by", StringComparison.OrdinalIgnoreCase))
                    {
                        return Conflict(new { status = false, message });
                    }
                    return NotFound(new { status = false, message });
                }

                if (_realtimeEventService != null)
                {
                    await _realtimeEventService.PublishDomainChangeAsync("Subjects", "Deleted", ResolveCollegeId(), id.ToString());
                }
                return Ok(new { status = true, message });
            }
            catch (Exception ex)
            {
                return StatusCode(500, new { status = false, message = ex.Message });
            }
        }
    }
}
