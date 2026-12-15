using Asp.Versioning;
using CollegeManagement.API.DTOs.Marks;
using CollegeManagement.API.Services.Interfaces;
using CollegeManagement.API.DTOs.Realtime;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using System.Collections.Generic;
using System.Threading.Tasks;

using CollegeManagement.API.Filters;

namespace CollegeManagement.API.Controllers.V1
{
    [ApiController]
    [ApiVersion("1.0")]
    [Route("api/v{version:apiVersion}/marks")]
    [Produces("application/json")]
    [Authorize]
    [RequirePermission("marks-evaluation")]
    public class MarksController : ControllerBase
    {
        private readonly IMarksService _marksService;
        private readonly INotificationService _notificationService;
        private readonly IRealtimeEventService? _realtimeEventService;

        public MarksController(IMarksService marksService, INotificationService notificationService, IRealtimeEventService? realtimeEventService = null)
        {
            _marksService = marksService;
            _notificationService = notificationService;
            _realtimeEventService = realtimeEventService;
        }

        [HttpGet]
        public async Task<IActionResult> GetAllMarks() => Ok(await _marksService.GetAllMarksAsync());

        [HttpGet("{id:int}")]
        public async Task<IActionResult> GetMarkById(int id) => Ok(await _marksService.GetMarkByIdAsync(id));

        [HttpPost]
        public async Task<IActionResult> SaveMark([FromBody] SaveMarkDto dto)
        {
            // Guard Clause: Prevent empty binding / wrong payload binding
            if (dto == null || dto.StudentId <= 0 || string.IsNullOrWhiteSpace(dto.RollNo))
            {
                return BadRequest(new
                {
                    StatusCode = 400,
                    Message = "Invalid single mark entry payload. Please provide valid student details or use /marks/bulk for array upload."
                });
            }

            if (!IsAdmin())
            {
                var staffId = GetCallerStaffId();
                if (staffId.HasValue && staffId.Value > 0)
                {
                    dto.FacultyId = staffId.Value;
                }
            }

            var result = await _marksService.SaveMarkAsync(dto);
            if (_realtimeEventService != null)
            {
                _ = _realtimeEventService.PublishDomainEventAsync(new DomainEventPayload
                {
                    Module = "Examinations",
                    Action = "MarkSaved",
                    EntityId = result.MarkId.ToString()
                });
            }
            return CreatedAtAction(nameof(GetMarkById), new { id = result.MarkId }, result);
        }

        [HttpPost("bulk")]
        public async Task<IActionResult> BulkSaveMarks([FromBody] System.Text.Json.JsonElement payload)
        {
            var jsonOptions = new System.Text.Json.JsonSerializerOptions
            {
                PropertyNameCaseInsensitive = true
            };

            BulkUploadMarksDto dto;
            if (payload.ValueKind == System.Text.Json.JsonValueKind.Array)
            {
                var marksList = System.Text.Json.JsonSerializer.Deserialize<List<SaveMarkDto>>(payload.GetRawText(), jsonOptions) ?? new List<SaveMarkDto>();
                dto = new BulkUploadMarksDto { Marks = marksList };
            }
            else
            {
                dto = System.Text.Json.JsonSerializer.Deserialize<BulkUploadMarksDto>(payload.GetRawText(), jsonOptions) ?? new BulkUploadMarksDto();
                if (dto.Marks == null || dto.Marks.Count == 0)
                {
                    if (payload.TryGetProperty("marks", out var marksProp) && marksProp.ValueKind == System.Text.Json.JsonValueKind.Array)
                    {
                        dto.Marks = System.Text.Json.JsonSerializer.Deserialize<List<SaveMarkDto>>(marksProp.GetRawText(), jsonOptions) ?? new List<SaveMarkDto>();
                    }
                }
            }

            var callerStaffId = GetCallerStaffId();
            var callerCampusClaim = User.Claims.FirstOrDefault(c => c.Type == "CampusId" || c.Type == "campus_id" || c.Type == "campusId")?.Value;
            int? jwtCampusId = int.TryParse(callerCampusClaim, out int cid) && cid > 0 ? cid : null;
            int? headerCampusId = Request.Headers.TryGetValue("X-Campus-Id", out var campusHeader)
                && int.TryParse(campusHeader.FirstOrDefault(), out int headerCid) && headerCid > 0
                ? headerCid
                : null;

            int? bodyCampusId = (dto.CampusId.HasValue && dto.CampusId.Value > 0)
                ? dto.CampusId.Value
                : dto.Marks?.Where(m => m.CampusId.HasValue && m.CampusId.Value > 0).Select(m => m.CampusId).FirstOrDefault();

            int? resolvedCampusId = (!IsAdmin() && jwtCampusId.HasValue)
                ? jwtCampusId
                : (bodyCampusId ?? headerCampusId ?? jwtCampusId);

            if (!resolvedCampusId.HasValue || resolvedCampusId.Value <= 0)
            {
                return BadRequest(new { success = false, message = "CampusId is required to record marks." });
            }

            dto.CampusId = resolvedCampusId;

            if (dto?.Marks != null)
            {
                foreach (var m in dto.Marks)
                {
                    if (!IsAdmin() && callerStaffId.HasValue && callerStaffId.Value > 0)
                    {
                        m.FacultyId = callerStaffId.Value;
                    }
                    if (!IsAdmin() && jwtCampusId.HasValue)
                    {
                        m.CampusId = jwtCampusId.Value;
                    }
                    else if (!m.CampusId.HasValue || m.CampusId.Value <= 0)
                    {
                        m.CampusId = resolvedCampusId.Value;
                    }
                    if (string.IsNullOrWhiteSpace(m.Board))
                    {
                        m.Board = "BIEAP";
                    }
                    if (string.IsNullOrWhiteSpace(m.AcademicLevel))
                    {
                        m.AcademicLevel = "Intermediate";
                    }
                    if (m.AcademicYearId <= 0)
                    {
                        m.AcademicYearId = 1;
                    }
                    if (m.GroupId <= 0)
                    {
                        m.GroupId = 1;
                    }
                }
            }

            var saveResult = await _marksService.BulkSaveMarksAsync(dto);
            try
            {
                var staffName = User.Identity?.Name ?? "Faculty";
                var examId = dto?.Marks?.FirstOrDefault()?.ExaminationId;
                await _notificationService.SendToRoleAsync("Admin", null, "Marks Submitted", $"{staffName} submitted marks for examination {(examId.HasValue ? $"#{examId.Value}" : "")}.", "Marks", examId, examId.HasValue ? $"/dashboard/results?examinationId={examId.Value}" : "/dashboard/results");
                await _notificationService.SendToRoleAsync("Principal", null, "Marks Submitted", $"{staffName} submitted marks for examination {(examId.HasValue ? $"#{examId.Value}" : "")}.", "Marks", examId, examId.HasValue ? $"/dashboard/results?examinationId={examId.Value}" : "/dashboard/results");
                // Check for student absent during examination
                var absentMarks = dto?.Marks?.Where(m => m.IsAbsent && m.StudentId > 0).ToList();
                if (absentMarks != null && absentMarks.Any())
                {
                    foreach (var absent in absentMarks)
                    {
                        var studentName = !string.IsNullOrWhiteSpace(absent.StudentName) ? absent.StudentName : $"Student #{absent.StudentId}";
                        await _notificationService.SendToStudentAsync(
                            absent.StudentId,
                            "Examination Absence Notice",
                            $"You were marked ABSENT for examination #{absent.ExaminationId} (Subject #{absent.SubjectId}).",
                            "Examination",
                            absent.ExaminationId,
                            $"/student-dashboard/examinations?examinationId={absent.ExaminationId}");

                        await _notificationService.SendToStudentParentsAsync(
                            absent.StudentId,
                            "Exam Absence Alert",
                            $"Alert: Your ward {studentName} was marked ABSENT for Examination #{absent.ExaminationId} (Subject #{absent.SubjectId}).",
                            "Examination",
                            absent.ExaminationId,
                            $"/parent-dashboard/examinations?examId={absent.ExaminationId}");
                    }
                }
            }
            catch { }
            if (_realtimeEventService != null)
            {
                _ = _realtimeEventService.PublishDomainEventAsync(new DomainEventPayload
                {
                    Module = "Examinations",
                    Action = "BulkMarksSaved"
                });
            }
            return Ok(saveResult);
        }

        [HttpPut("{id:int}")]
        public async Task<IActionResult> UpdateMark(int id, [FromBody] UpdateMarkDto dto)
        {
            var res = await _marksService.UpdateMarkAsync(id, dto);
            if (_realtimeEventService != null)
            {
                _ = _realtimeEventService.PublishDomainEventAsync(new DomainEventPayload
                {
                    Module = "Examinations",
                    Action = "MarkUpdated",
                    EntityId = id.ToString()
                });
            }
            return Ok(res);
        }

        [HttpDelete("{id:int}")]
        [Authorize(Roles = "Admin,Super Admin,Principal")]
        public async Task<IActionResult> DeleteMark(int id)
        {
            await _marksService.DeleteMarkAsync(id);
            return NoContent();
        }

        [HttpPatch("{id:int}/restore")]
        [Authorize(Roles = "Admin,Super Admin,Principal")]
        public async Task<IActionResult> RestoreMark(int id)
        {
            var restored = await _marksService.RestoreMarkAsync(id);
            if (!restored)
            {
                return NotFound(new
                {
                    StatusCode = 404,
                    Message = $"Mark record with ID {id} not found or unable to restore."
                });
            }

            return Ok(new
            {
                StatusCode = 200,
                Message = $"Mark record with ID {id} successfully restored!"
            });
        }

        [HttpGet("student/{studentId:int}")]
        [Authorize(Roles = "Admin,Teacher,Faculty,Teaching Staff,Staff,Student,Parent,Principal")]
        [CollegeManagement.API.Filters.ParentStudentAuthorization]
        [BypassPermission]
        public async Task<IActionResult> GetMarksByStudent(int studentId) => Ok(await _marksService.GetMarksByStudentAsync(studentId));

        [HttpGet("subject/{subjectId:int}")]
        public async Task<IActionResult> GetMarksBySubject(int subjectId) => Ok(await _marksService.GetMarksBySubjectAsync(subjectId));

        [HttpGet("exam/{examinationId:int}")]
        public async Task<IActionResult> GetMarksByExam(int examinationId) => Ok(await _marksService.GetMarksByExamAsync(examinationId));

        [HttpPost("verify")]
        [Authorize(Roles = "Admin,Super Admin,Principal")]
        public async Task<IActionResult> VerifyMarks([FromBody] VerifyMarksDto dto)
        {
            var count = await _marksService.VerifyMarksAsync(dto);
            try
            {
                await _notificationService.SendToRoleAsync("Faculty", null, "Marks Approved", $"Examination #{dto.ExaminationId} marks have been verified & approved by Admin.", "Marks", dto.ExaminationId, $"/faculty-dashboard/marks?examinationId={dto.ExaminationId}");
            }
            catch { }
            if (_realtimeEventService != null)
            {
                _ = _realtimeEventService.PublishDomainEventAsync(new DomainEventPayload
                {
                    Module = "Examinations",
                    Action = "MarksVerified",
                    EntityId = dto.ExaminationId.ToString()
                });
            }
            return Ok(new { Count = count });
        }

        [HttpPatch("publish")]
        [Authorize(Roles = "Admin,Super Admin,Principal")]
        public async Task<IActionResult> PublishMarks([FromBody] PublishMarksDto dto)
        {
            var count = await _marksService.PublishMarksAsync(dto);
            try
            {
                await _notificationService.SendToRoleAsync("Student", null, "Examination Results Published", $"Results for Examination #{dto.ExaminationId} have been published. Check your grades in student portal.", "Marks", dto.ExaminationId, $"/student-dashboard/results?examinationId={dto.ExaminationId}");
                await _notificationService.SendToRoleAsync("Parent", null, "Examination Results Published", $"Results for Examination #{dto.ExaminationId} have been published.", "Marks", dto.ExaminationId, $"/parent-dashboard/academics?tab=results&examinationId={dto.ExaminationId}");
            }
            catch { }
            if (_realtimeEventService != null)
            {
                _ = _realtimeEventService.PublishDomainEventAsync(new DomainEventPayload
                {
                    Module = "Examinations",
                    Action = "MarksPublished",
                    EntityId = dto.ExaminationId.ToString()
                });
            }
            return Ok(new { Count = count });
        }

        /// <summary>
        /// Sends pending marks submission reminder to Faculty.
        /// </summary>
        [HttpPost("send-submission-reminder")]
        [Authorize(Roles = "Super Admin,Admin,Principal,Exam Cell,Examination Cell")]
        public async Task<IActionResult> SendMarksSubmissionReminder(
            [FromQuery] int examinationId,
            [FromQuery] string? subjectName = null,
            [FromQuery] int? staffId = null)
        {
            if (examinationId <= 0) return BadRequest(new { success = false, message = "Examination ID is required." });

            try
            {
                var subjectText = !string.IsNullOrWhiteSpace(subjectName) ? $" for subject '{subjectName}'" : "";
                var message = $"Reminder: Marks entry submission{subjectText} is PENDING for Examination #{examinationId}. Please enter and submit marks promptly.";

                if (staffId.HasValue && staffId.Value > 0)
                {
                    await _notificationService.SendToStaffAsync(
                        staffId.Value,
                        "Marks Submission Pending",
                        message,
                        "Marks",
                        examinationId,
                        $"/faculty-dashboard/marks?examinationId={examinationId}");
                }
                else
                {
                    await _notificationService.SendToRolesAsync(
                        new[] { "Faculty", "Teacher", "Staff" },
                        null,
                        "Marks Submission Pending",
                        message,
                        "Marks",
                        examinationId,
                        $"/faculty-dashboard/marks?examinationId={examinationId}");
                }

                return Ok(new { success = true, message = "Marks submission pending reminder sent successfully." });
            }
            catch (Exception ex)
            {
                return StatusCode(500, new { success = false, message = ex.Message });
            }
        }

        [HttpGet("summary/{examinationId:int}")]
        public async Task<IActionResult> GetSummary(int examinationId) => Ok(await _marksService.GetSummaryAsync(examinationId));

        [HttpGet("export/csv")]
        public async Task<IActionResult> ExportCsv([FromQuery] int examinationId, [FromQuery] int subjectId)
        {
            var bytes = await _marksService.ExportCsvAsync(examinationId, subjectId);
            return File(bytes, "text/csv", $"Marks_{examinationId}_{subjectId}.csv");
        }

        private bool IsAdmin() => User.IsInRole("Admin") || User.IsInRole("Super Admin") || User.IsInRole("Principal");

        private int? GetCallerStaffId()
        {
            var claim = User.Claims.FirstOrDefault(c => c.Type == "StaffId" || c.Type == "staff_id" || c.Type == "staffId")?.Value;
            return int.TryParse(claim, out int id) ? id : null;
        }
    }
}
