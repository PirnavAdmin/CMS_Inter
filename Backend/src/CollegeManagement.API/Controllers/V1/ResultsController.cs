using Asp.Versioning;
using ClosedXML.Excel;
using CollegeManagement.API.DTOs.Result;
using CollegeManagement.API.Exceptions;
using CollegeManagement.API.Services.Exports;
using CollegeManagement.API.Services.Interfaces;
using CollegeManagement.API.DTOs.Realtime;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Logging;
using QuestPDF.Fluent;
using QuestPDF.Helpers;
using QuestPDF.Infrastructure;
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Threading.Tasks;

using CollegeManagement.API.Filters;

namespace CollegeManagement.API.Controllers.V1
{
    /// <summary>
    /// API controller for Examination Results Management, supporting Section Summaries, Competition Rank Lists, Analytics KPIs, Marks Memos, and Report Exports.
    /// </summary>
    [ApiController]
    [ApiVersion("1.0")]
    [Route("api/v{version:apiVersion}/results")]
    [Produces("application/json")]
    [Authorize]
    [RequirePermission("results")]
    public class ResultController : ControllerBase
    {
        private readonly IResultService _resultService;
        private readonly ILogger<ResultController> _logger;
        private readonly INotificationService? _notificationService;
        private readonly IRealtimeEventService? _realtimeEventService;
        private readonly IPdfBrandingService _pdfBrandingService;

        /// <summary>
        /// Initializes a new instance of the <see cref="ResultController"/> class.
        /// </summary>
        /// <param name="resultService">The result service instance handling calculation and business logic.</param>
        /// <param name="logger">The logger instance.</param>
        /// <param name="pdfBrandingService">Centralized PDF college branding resolver.</param>
        /// <param name="notificationService">The notification service instance.</param>
        /// <param name="realtimeEventService">Optional real-time event publisher service.</param>
        public ResultController(
            IResultService resultService,
            ILogger<ResultController> logger,
            IPdfBrandingService pdfBrandingService,
            INotificationService? notificationService = null,
            IRealtimeEventService? realtimeEventService = null)
        {
            _resultService = resultService;
            _logger = logger;
            _pdfBrandingService = pdfBrandingService;
            _notificationService = notificationService;
            _realtimeEventService = realtimeEventService;
        }

        private int ResolveCampusId(int? explicitlyProvided = null)
        {
            if (explicitlyProvided.HasValue && explicitlyProvided.Value > 0)
                return explicitlyProvided.Value;

            if (Request.Headers.TryGetValue("X-Campus-Id", out var headerVal) &&
                int.TryParse(headerVal, out var campusId) && campusId > 0)
            {
                return campusId;
            }

            return 1;
        }

        // =========================================================================
        // 1. RESULT GENERATION & SECTION SUMMARIES (TAB 1)
        // =========================================================================

        /// <summary>
        /// Retrieves results generation readiness status (checks if exam is COMPLETED and all subject evaluations are APPROVED).
        /// </summary>
        [HttpGet("readiness")]
        [ProducesResponseType(typeof(ResultReadinessDto), StatusCodes.Status200OK)]
        public async Task<IActionResult> GetResultReadiness(
            [FromQuery] int? boardId,
            [FromQuery] int? academicYearId,
            [FromQuery] int? academicLevelId,
            [FromQuery] int? groupId,
            [FromQuery] string? programId,
            [FromQuery] int examId,
            [FromQuery] int? examinationId,
            [FromQuery] int? campusId = null)
        {
            int targetExamId = examId > 0 ? examId : (examinationId ?? 0);
            var readiness = await _resultService.GetResultReadinessAsync(
                boardId, academicYearId, academicLevelId, groupId, programId, targetExamId, campusId);
            return Ok(readiness);
        }

        /// <summary>
        /// Generates and returns section-wise result summaries for an exam after verifying all evaluations are APPROVED.
        /// </summary>
        /// <param name="request">Academic context filters including ExaminationId, BoardId, AcademicYearId, AcademicLevelId, GroupId.</param>
        /// <response code="200">Returns the list of section result summaries with Pass Rates, Averages, and Student counts.</response>
        /// <response code="400">Returned when validation fails or evaluations are not in APPROVED status.</response>
        [HttpPost("generate")]
        [HttpPost("process")]
        [ProducesResponseType(typeof(List<SectionResultSummaryDto>), StatusCodes.Status200OK)]
        [ProducesResponseType(StatusCodes.Status400BadRequest)]
        public async Task<IActionResult> GenerateResults([FromBody] ProcessResultRequestDto request)
        {
            if (request == null || (request.ExamId <= 0 && request.ExaminationId <= 0))
            {
                return BadRequest(new { success = false, message = "Valid Examination ID is required." });
            }
            request.CampusId = ResolveCampusId(request.CampusId);
            _logger.LogInformation("Generating results for Exam: {ExamId}, Group: {GroupId}", request.ExamId, request.GroupId);
            try
            {
                var summaries = await _resultService.GenerateResultsAsync(request);
                if (_realtimeEventService != null)
                {
                    _ = _realtimeEventService.PublishDomainEventAsync(new DomainEventPayload
                    {
                        Module = "Results",
                        Action = "Generated",
                        CampusId = request.CampusId,
                        EntityId = request.ExamId > 0 ? request.ExamId.ToString() : request.ExaminationId.ToString()
                    });
                }
                return Ok(summaries);
            }
            catch (ValidationException ex)
            {
                return BadRequest(new { success = false, message = ex.Message });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error generating results");
                return StatusCode(500, new { success = false, message = ex.Message });
            }
        }

        /// <summary>
        /// Retrieves section detailed student-wise result table and dynamic subject definitions for the selected section.
        /// </summary>
        /// <param name="sectionId">The Section ID to retrieve results for.</param>
        /// <param name="examId">The Examination ID.</param>
        /// <param name="examinationId">Optional alternate Examination ID query parameter.</param>
        /// <param name="campusId">Optional Campus ID query parameter.</param>
        /// <response code="200">Returns student marks, total marks, percentages, grades, PASS/FAIL results, and section ranks.</response>
        /// <response code="400">Returned when sectionId or examId is invalid.</response>
        /// <response code="404">Returned when no results are found for the section.</response>
        [HttpGet("sections/{sectionId:int}")]
        [ProducesResponseType(typeof(SectionResultDetailDto), StatusCodes.Status200OK)]
        [ProducesResponseType(StatusCodes.Status400BadRequest)]
        [ProducesResponseType(StatusCodes.Status404NotFound)]
        public async Task<IActionResult> GetSectionResultDetail(
            [FromRoute] int sectionId,
            [FromQuery] int examId = 0,
            [FromQuery] int? examinationId = null,
            [FromQuery] int? campusId = null)
        {
            int targetExamId = examId > 0 ? examId : (examinationId ?? 0);
            if (sectionId <= 0 || targetExamId <= 0)
            {
                return BadRequest(new { success = false, message = "Valid Section ID and Exam ID are required." });
            }
            int? targetCampusId = (campusId.HasValue && campusId.Value > 0)
                ? campusId.Value
                : (Request.Headers.TryGetValue("X-Campus-Id", out var hVal) && int.TryParse(hVal, out var hCid) && hCid > 0 ? hCid : null);
            _logger.LogInformation("Retrieving section result detail for Section: {SectionId}, Exam: {ExamId}, Campus: {CampusId}", sectionId, targetExamId, targetCampusId);
            var detail = await _resultService.GetSectionResultDetailAsync(sectionId, targetExamId, targetCampusId);
            if (detail == null)
            {
                return NotFound(new { success = false, message = "Section result detail not found." });
            }
            return Ok(detail);
        }

        // =========================================================================
        // 2. PUBLISHING ACTIONS (SECTION & GROUP)
        // =========================================================================

        /// <summary>
        /// Publishes examination results for a specific section.
        /// </summary>
        /// <param name="sectionId">Optional section ID from route.</param>
        /// <param name="examId">Optional examination ID from query.</param>
        /// <param name="examinationId">Optional alternate examination ID from query.</param>
        /// <param name="request">Optional request payload with sectionId, examId, and publishDate.</param>
        /// <response code="200">Section results successfully published.</response>
        /// <response code="400">Failed to publish section results.</response>
        [HttpPost("sections/{sectionId:int}/publish")]
        [ProducesResponseType(StatusCodes.Status200OK)]
        [ProducesResponseType(StatusCodes.Status400BadRequest)]
        public async Task<IActionResult> PublishSectionResults(
            [FromRoute] int? sectionId,
            [FromQuery] int? examId,
            [FromQuery] int? examinationId = null,
            [FromBody] ProcessResultRequestDto? request = null)
        {
            var effectiveSectionId = sectionId ?? request?.SectionId ?? 0;
            var effectiveExamId = (examId > 0 ? examId : (examinationId > 0 ? examinationId : (request?.ExamId > 0 ? request.ExamId : (request?.ExaminationId > 0 ? request.ExaminationId : 0)))) ?? 0;

            if (effectiveSectionId <= 0 || effectiveExamId <= 0)
            {
                return BadRequest(new { success = false, message = "Section ID and Exam ID are required." });
            }

            _logger.LogInformation("Publishing section results for Section: {SectionId}, Exam: {ExamId}", effectiveSectionId, effectiveExamId);
            var published = await _resultService.PublishSectionResultsAsync(effectiveSectionId, effectiveExamId, request?.PublishDate);
            if (published)
            {
                if (_realtimeEventService != null)
                {
                    _ = _realtimeEventService.PublishDomainEventAsync(new DomainEventPayload
                    {
                        Module = "Results",
                        Action = "GroupPublished",
                        CampusId = request?.CampusId,
                        EntityId = effectiveExamId.ToString()
                    });
                }

                if (_notificationService != null)
                {
                    try
                    {
                        await _notificationService.SendToRolesAsync(
                            new[] { "Student", "Parent" },
                            null,
                            "Examination Results Published",
                            $"Results for Examination #{effectiveExamId} (Section #{effectiveSectionId}) have been published. Check your grades in student portal.",
                            "Results",
                            effectiveExamId,
                            "/student/results");
                    }
                    catch { }
                }

                if (_realtimeEventService != null)
                {
                    _ = _realtimeEventService.PublishDomainEventAsync(new DomainEventPayload
                    {
                        Module = "Results",
                        Action = "SectionPublished",
                        EntityId = effectiveExamId.ToString()
                    });
                }

                return Ok(new { success = true, message = "Section results published successfully." });
            }
            return BadRequest(new { success = false, message = "Failed to publish section results." });
        }

        /// <summary>
        /// Publishes examination results for all sections across a group or a specific section.
        /// </summary>
        /// <param name="request">Payload containing ExamId, GroupId, optional SectionId, and optional PublishDate.</param>
        /// <param name="examId">Optional examination ID from query.</param>
        /// <param name="examinationId">Optional alternate examination ID from query.</param>
        /// <response code="200">Results successfully published.</response>
        /// <response code="400">Failed to publish results.</response>
        [HttpPost("publish")]
        [ProducesResponseType(StatusCodes.Status200OK)]
        [ProducesResponseType(StatusCodes.Status400BadRequest)]
        public async Task<IActionResult> PublishGroupResults([FromBody] ProcessResultRequestDto request, [FromQuery] int? examId = null, [FromQuery] int? examinationId = null)
        {
            if (request != null)
            {
                request.CampusId = ResolveCampusId(request.CampusId);
            }
            var effectiveExamId = (request?.ExamId > 0 ? request.ExamId : (request?.ExaminationId > 0 ? request.ExaminationId : (examId ?? examinationId ?? 0)));
            var effectiveGroupId = request?.GroupId ?? 0;
            var effectiveSectionId = request?.SectionId ?? 0;

            if (effectiveExamId <= 0)
            {
                return BadRequest(new { success = false, message = "Exam ID is required." });
            }

            bool published;
            if (effectiveSectionId > 0)
            {
                _logger.LogInformation("Publishing section results for Section: {SectionId}, Exam: {ExamId}", effectiveSectionId, effectiveExamId);
                published = await _resultService.PublishSectionResultsAsync(effectiveSectionId, effectiveExamId, request?.PublishDate);
            }
            else
            {
                _logger.LogInformation("Publishing group results for Exam: {ExamId}, Group: {GroupId}", effectiveExamId, effectiveGroupId);
                published = await _resultService.PublishGroupResultsAsync(effectiveGroupId, effectiveExamId, request?.PublishDate);
            }

            if (published)
            {
                if (_notificationService != null)
                {
                    try
                    {
                        var targetExamId = effectiveExamId;
                        var targetCampusId = request?.CampusId > 0 ? request.CampusId : (int?)null;
                        await _notificationService.SendToRolesAsync(
                            new[] { "Student", "Parent" },
                            targetCampusId,
                            "Examination Results Published",
                            $"Results for Examination #{targetExamId} have been published. Check your grades in student portal.",
                            "Results",
                            targetExamId,
                            "/student/results");
                    }
                    catch { }
                }

                return Ok(new { success = true, message = "Results published successfully." });
            }
            return BadRequest(new { success = false, message = "Failed to publish results." });
        }

        /// <summary>
        /// Retrieves all previously published examination results grouped by exam and group with section breakdown.
        /// </summary>
        /// <param name="boardId">Optional Board ID filter.</param>
        /// <param name="academicYearId">Optional Academic Year ID filter.</param>
        /// <param name="groupId">Optional Group ID filter.</param>
        /// <param name="campusId">Optional Campus ID filter.</param>
        /// <response code="200">Returns the list of published examination result groups.</response>
        [HttpGet("published")]
        [ProducesResponseType(typeof(IEnumerable<PublishedExamResultGroupDto>), StatusCodes.Status200OK)]
        public async Task<IActionResult> GetPublishedResults(
            [FromQuery] int? boardId = null,
            [FromQuery] int? academicYearId = null,
            [FromQuery] int? groupId = null,
            [FromQuery] int? campusId = null)
        {
            var targetCampusId = ResolveCampusId(campusId);
            _logger.LogInformation("Retrieving published results. BoardId: {BoardId}, AcademicYearId: {AcademicYearId}, GroupId: {GroupId}, CampusId: {CampusId}", boardId, academicYearId, groupId, targetCampusId);
            var results = await _resultService.GetPublishedResultsAsync(boardId, academicYearId, groupId, targetCampusId);
            return Ok(results);
        }

        // =========================================================================
        // 3. STUDENT MARKS MEMO (INDIVIDUAL VIEW)
        // =========================================================================

        /// <summary>
        /// Retrieves the individual Marks Memo for a student including subject scores, grades, ranks, and publication status.
        /// </summary>
        /// <param name="studentId">The Student ID.</param>
        /// <param name="examId">The Examination ID.</param>
        /// <response code="200">Returns student marks memo with breakdown.</response>
        /// <response code="404">Returned when marks memo is not found.</response>
        [HttpGet("student/{studentId:int}/memo")]
        [HttpGet("memo/{studentId:int}")]
        [ProducesResponseType(typeof(StudentResultDto), StatusCodes.Status200OK)]
        [ProducesResponseType(StatusCodes.Status404NotFound)]
        public async Task<IActionResult> GetStudentMemo(
            [FromRoute] int studentId,
            [FromQuery] int? examId = null)
        {
            if (studentId <= 0)
            {
                return BadRequest(new { success = false, message = "Valid Student ID is required." });
            }
            _logger.LogInformation("Retrieving student marks memo for StudentId: {StudentId}, ExamId: {ExamId}", studentId, examId);
            try
            {
                var memo = await _resultService.GetStudentMemoAsync(studentId, examId);
                if (memo == null)
                {
                    return NotFound(new { success = false, message = "Student result memo not found." });
                }
                return Ok(memo);
            }
            catch (KeyNotFoundException)
            {
                return NotFound(new { success = false, message = "Student result memo not found." });
            }
            catch (NotFoundException)
            {
                return NotFound(new { success = false, message = "Student result memo not found." });
            }
        }

        /// <summary>
        /// Retrieves the complete result/memo details for a selected student by academic filters.
        /// </summary>
        /// <param name="studentId">The Student ID.</param>
        /// <param name="boardId">Optional Board ID.</param>
        /// <param name="academicYearId">Optional Academic Year ID.</param>
        /// <param name="academicLevelId">Optional Academic Level ID.</param>
        /// <param name="groupId">Optional Group ID.</param>
        /// <param name="examId">Optional Examination ID.</param>
        /// <response code="200">Returns the student result data.</response>
        /// <response code="404">Returned when result is not found.</response>
        [HttpGet("student-result")]
        [ProducesResponseType(typeof(StudentResultDto), StatusCodes.Status200OK)]
        [ProducesResponseType(StatusCodes.Status404NotFound)]
        public async Task<IActionResult> GetStudentResult(
            [FromQuery] int studentId,
            [FromQuery] int? boardId = null,
            [FromQuery] int? academicYearId = null,
            [FromQuery] int? academicLevelId = null,
            [FromQuery] int? groupId = null,
            [FromQuery] int? examId = null)
        {
            if (studentId <= 0)
            {
                return BadRequest(new { success = false, message = "Valid Student ID is required." });
            }
            _logger.LogInformation("Retrieving student result. StudentId: {StudentId}, ExamId: {ExamId}", studentId, examId);

            try
            {
                var result = await _resultService.GetStudentMemoAsync(studentId, examId);
                if (result != null) return Ok(result);

                if (boardId.HasValue && academicYearId.HasValue && academicLevelId.HasValue && groupId.HasValue && examId.HasValue)
                {
                    var repoResult = await _resultService.GetStudentResultAsync(
                        studentId, boardId.Value, academicYearId.Value, academicLevelId.Value, groupId.Value, examId.Value);
                    if (repoResult != null) return Ok(repoResult);
                }

                return NotFound(new { success = false, message = "Student result not found." });
            }
            catch (KeyNotFoundException)
            {
                return NotFound(new { success = false, message = "Student result not found." });
            }
            catch (NotFoundException)
            {
                return NotFound(new { success = false, message = "Student result not found." });
            }
        }

        // =========================================================================
        // 4. RANK LIST (TAB 2)
        // =========================================================================

        /// <summary>
        /// Retrieves the competition rank list across group / program / section with dense and standard ranking.
        /// </summary>
        /// <param name="boardId">Optional Board ID filter.</param>
        /// <param name="academicYearId">Optional Academic Year ID filter.</param>
        /// <param name="academicLevelId">Optional Academic Level ID filter.</param>
        /// <param name="groupId">Optional Group ID filter.</param>
        /// <param name="programId">Optional Program ID filter.</param>
        /// <param name="sectionId">Optional Section ID filter.</param>
        /// <param name="examId">Optional Examination ID filter.</param>
        /// <param name="search">Optional student name or roll number search string.</param>
        /// <param name="campusId">Optional Campus ID filter.</param>
        /// <response code="200">Returns list of ranked students ordered by total score descending.</response>
        [HttpGet("rank-list")]
        [ProducesResponseType(typeof(List<RankListDto>), StatusCodes.Status200OK)]
        public async Task<IActionResult> GetRankList(
            [FromQuery] int? boardId = null,
            [FromQuery] int? academicYearId = null,
            [FromQuery] int? academicLevelId = null,
            [FromQuery] int? groupId = null,
            [FromQuery] string? programId = null,
            [FromQuery] int? sectionId = null,
            [FromQuery] int? examId = null,
            [FromQuery] string? search = null,
            [FromQuery] int? campusId = null)
        {
            _logger.LogInformation("Retrieving competition rank list for Exam: {ExamId}, Group: {GroupId}, Section: {SectionId}, CampusId: {CampusId}", examId, groupId, sectionId, campusId);
            var ranks = await _resultService.GetCompetitionRankListAsync(
                boardId, academicYearId, academicLevelId, groupId, programId, sectionId, examId, search, campusId);

            return Ok(ranks);
        }

        // =========================================================================
        // 5. ANALYTICS & KPI METRICS (TAB 3)
        // =========================================================================

        /// <summary>
        /// Retrieves examination results analytics (5 KPI cards, failed students modal data, and subject performance analysis).
        /// </summary>
        /// <param name="boardId">Optional Board ID filter.</param>
        /// <param name="academicYearId">Optional Academic Year ID filter.</param>
        /// <param name="academicLevelId">Optional Academic Level ID filter.</param>
        /// <param name="groupId">Optional Group ID filter.</param>
        /// <param name="programId">Optional Program ID filter.</param>
        /// <param name="examId">Optional Examination ID filter.</param>
        /// <param name="examinationId">Optional alternate Examination ID filter.</param>
        /// <param name="campusId">Optional Campus ID filter.</param>
        /// <response code="200">Returns KPI metrics, failed student details, and subject statistics.</response>
        [HttpGet("analytics")]
        [ProducesResponseType(typeof(ResultAnalyticsDto), StatusCodes.Status200OK)]
        public async Task<IActionResult> GetAnalytics(
            [FromQuery] int? boardId = null,
            [FromQuery] int? academicYearId = null,
            [FromQuery] int? academicLevelId = null,
            [FromQuery] int? groupId = null,
            [FromQuery] string? programId = null,
            [FromQuery] int? examId = null,
            [FromQuery] int? examinationId = null,
            [FromQuery] int? campusId = null)
        {
            var effectiveExamId = examId ?? examinationId;
            _logger.LogInformation("Retrieving results analytics for Exam: {ExamId}, Group: {GroupId}, CampusId: {CampusId}", effectiveExamId, groupId, campusId);
            var analytics = await _resultService.GetResultAnalyticsAsync(
                boardId, academicYearId, academicLevelId, groupId, programId, effectiveExamId, campusId);

            return Ok(analytics);
        }

        /// <summary>
        /// Retrieves the list of all students who failed one or more subjects in the examination.
        /// </summary>
        /// <response code="200">Returns list of failed students with marks and section details.</response>
        [HttpGet("failed-students")]
        [ProducesResponseType(typeof(IEnumerable<StudentResultDto>), StatusCodes.Status200OK)]
        public async Task<ActionResult<IEnumerable<StudentResultDto>>> GetFailedStudents(
            [FromQuery] int? boardId = null,
            [FromQuery] int? academicYearId = null,
            [FromQuery] int? academicLevelId = null,
            [FromQuery] int? groupId = null,
            [FromQuery] string? programId = null,
            [FromQuery] int? examId = null,
            [FromQuery] int? examinationId = null,
            [FromQuery] int? campusId = null)
        {
            _logger.LogInformation("Retrieving failed students. BoardId: {BoardId}, ExamId: {ExamId}, CampusId: {CampusId}", boardId, examId ?? examinationId, campusId);
            var result = await _resultService.GetFailedStudentsAsync(
                boardId,
                academicYearId,
                academicLevelId,
                groupId,
                programId,
                examId ?? examinationId,
                campusId);
            return Ok(result);
        }

        /// <summary>
        /// Retrieves overall high-level statistical metrics for the result management system.
        /// </summary>
        /// <response code="200">Returns system-level result statistics.</response>
        [HttpGet("statistics")]
        [ProducesResponseType(typeof(ResultStatisticsDto), StatusCodes.Status200OK)]
        public async Task<ActionResult<ResultStatisticsDto>> GetResultStatistics(
            [FromQuery] int? boardId = null,
            [FromQuery] int? academicYearId = null,
            [FromQuery] int? academicLevelId = null,
            [FromQuery] int? groupId = null,
            [FromQuery] int? examId = null,
            [FromQuery] int? examinationId = null,
            [FromQuery] int? campusId = null)
        {
            _logger.LogInformation("Retrieving result statistics. BoardId: {BoardId}, AcademicYearId: {AcademicYearId}, CampusId: {CampusId}", boardId, academicYearId, campusId);
            var statistics = await _resultService.GetResultStatisticsAsync(
                boardId,
                academicYearId,
                academicLevelId,
                groupId,
                examId ?? examinationId,
                campusId);
            return Ok(statistics);
        }

        /// <summary>
        /// Retrieves in-depth subject and section comparative result analysis.
        /// </summary>
        /// <param name="boardId">Board ID.</param>
        /// <param name="academicYearId">Academic Year ID.</param>
        /// <param name="academicLevelId">Academic Level ID.</param>
        /// <param name="groupId">Group ID.</param>
        /// <param name="examId">Examination ID.</param>
        /// <param name="campusId">Campus ID.</param>
        /// <response code="200">Returns detailed result analysis.</response>
        [HttpGet("analysis")]
        [ProducesResponseType(typeof(ResultAnalysisDto), StatusCodes.Status200OK)]
        public async Task<IActionResult> GetResultAnalysis(
            [FromQuery] int boardId,
            [FromQuery] int academicYearId,
            [FromQuery] int academicLevelId,
            [FromQuery] int groupId,
            [FromQuery] int examId,
            [FromQuery] int? campusId = null)
        {
            var targetCampusId = ResolveCampusId(campusId);
            _logger.LogInformation("Retrieving result analysis for ExamId: {ExamId}, CampusId: {CampusId}", examId, targetCampusId);
            var analysis = await _resultService.GetResultAnalysisAsync(
                boardId, academicYearId, academicLevelId, groupId, examId, targetCampusId);
            return Ok(analysis);
        }

        /// <summary>
        /// Retrieves consolidated result dashboard overview metrics and publication charts.
        /// </summary>
        /// <response code="200">Returns result dashboard overview.</response>
        [HttpGet("dashboard")]
        [ProducesResponseType(typeof(ResultDashboardDto), StatusCodes.Status200OK)]
        public async Task<IActionResult> GetResultDashboard(
            [FromQuery] int? boardId = null,
            [FromQuery] int? academicYearId = null,
            [FromQuery] int? academicLevelId = null,
            [FromQuery] int? groupId = null,
            [FromQuery] int? examId = null,
            [FromQuery] int? examinationId = null,
            [FromQuery] int? campusId = null)
        {
            var dashboard = await _resultService.GetResultDashboardAsync(
                boardId,
                academicYearId,
                academicLevelId,
                groupId,
                examId ?? examinationId,
                campusId);
            return Ok(dashboard);
        }

        // =========================================================================
        // 6. EXPORTS & DOWNLOADS (EXCEL & PDF)
        // =========================================================================

        /// <summary>
        /// Exports examination results and rank list to an Excel (.xlsx) spreadsheet.
        /// </summary>
        /// <param name="boardId">Optional Board ID.</param>
        /// <param name="academicYearId">Optional Academic Year ID.</param>
        /// <param name="academicLevelId">Optional Academic Level ID.</param>
        /// <param name="groupId">Optional Group ID.</param>
        /// <param name="programId">Optional Program ID.</param>
        /// <param name="sectionId">Optional Section ID.</param>
        /// <param name="examId">Optional Examination ID.</param>
        /// <param name="campusId">Optional Campus ID filter.</param>
        /// <response code="200">Returns the generated Excel file byte stream.</response>
        [HttpGet("export-excel")]
        [Produces("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")]
        [ProducesResponseType(typeof(FileContentResult), StatusCodes.Status200OK)]
        public async Task<IActionResult> ExportExcel(
            [FromQuery] int? boardId = null,
            [FromQuery] int? academicYearId = null,
            [FromQuery] int? academicLevelId = null,
            [FromQuery] int? groupId = null,
            [FromQuery] string? programId = null,
            [FromQuery] int? sectionId = null,
            [FromQuery] int? examId = null,
            [FromQuery] int? campusId = null)
        {
            _logger.LogInformation("Exporting results to Excel. ExamId: {ExamId}, GroupId: {GroupId}, CampusId: {CampusId}", examId, groupId, campusId);
            var ranks = await _resultService.GetCompetitionRankListAsync(
                boardId, academicYearId, academicLevelId, groupId, programId, sectionId, examId, null, campusId);

            using var workbook = new XLWorkbook();
            var worksheet = workbook.Worksheets.Add("Results");

            worksheet.Cell(1, 1).Value = "Examination Results";
            worksheet.Range(1, 1, 1, 10).Merge();
            worksheet.Cell(1, 1).Style.Font.Bold = true;
            worksheet.Cell(1, 1).Style.Font.FontSize = 16;

            var headers = new[] { "Rank", "Roll No", "Student Name", "Group", "Program", "Section", "Total Marks", "Percentage", "Grade", "Result" };
            for (int i = 0; i < headers.Length; i++)
            {
                worksheet.Cell(3, i + 1).Value = headers[i];
            }

            int row = 4;
            foreach (var item in ranks)
            {
                worksheet.Cell(row, 1).Value = $"#{item.Rank}";
                worksheet.Cell(row, 2).Value = item.RollNumber;
                worksheet.Cell(row, 3).Value = item.StudentName;
                worksheet.Cell(row, 4).Value = item.GroupName;
                worksheet.Cell(row, 5).Value = item.ProgramName;
                worksheet.Cell(row, 6).Value = item.SectionName;
                worksheet.Cell(row, 7).Value = item.TotalMarks;
                worksheet.Cell(row, 8).Value = $"{item.Percentage:F2}%";
                worksheet.Cell(row, 9).Value = item.Grade;
                worksheet.Cell(row, 10).Value = item.Result;
                row++;
            }

            var headerRange = worksheet.Range(3, 1, 3, headers.Length);
            headerRange.Style.Font.Bold = true;
            worksheet.Columns().AdjustToContents();

            using var stream = new MemoryStream();
            workbook.SaveAs(stream);
            var fileBytes = stream.ToArray();

            return File(fileBytes, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", $"Results_{DateTime.Now:yyyyMMddHHmmss}.xlsx");
        }

        /// <summary>
        /// Generates and downloads the consolidated examination results table as a PDF document.
        /// </summary>
        /// <param name="boardId">Optional Board ID.</param>
        /// <param name="academicYearId">Optional Academic Year ID.</param>
        /// <param name="academicLevelId">Optional Academic Level ID.</param>
        /// <param name="groupId">Optional Group ID.</param>
        /// <param name="programId">Optional Program ID.</param>
        /// <param name="sectionId">Optional Section ID.</param>
        /// <param name="examId">Optional Examination ID.</param>
        /// <param name="campusId">Optional Campus ID filter.</param>
        /// <response code="200">Returns the generated PDF file stream.</response>
        [HttpGet("download-pdf")]
        [Produces("application/pdf")]
        [ProducesResponseType(typeof(FileContentResult), StatusCodes.Status200OK)]
        public async Task<IActionResult> DownloadPdf(
            [FromQuery] int? boardId = null,
            [FromQuery] int? academicYearId = null,
            [FromQuery] int? academicLevelId = null,
            [FromQuery] int? groupId = null,
            [FromQuery] string? programId = null,
            [FromQuery] int? sectionId = null,
            [FromQuery] int? examId = null,
            [FromQuery] int? campusId = null)
        {
            _logger.LogInformation("Downloading results PDF for ExamId: {ExamId}, CampusId: {CampusId}", examId, campusId);
            var branding = await _pdfBrandingService.ResolveAsync(campusId: campusId);
            var ranks = await _resultService.GetCompetitionRankListAsync(
                boardId, academicYearId, academicLevelId, groupId, programId, sectionId, examId, null, campusId);

            var document = Document.Create(container =>
            {
                container.Page(page =>
                {
                    page.Size(PageSizes.A4.Landscape());
                    page.Margin(20);

                    page.Header().Element(h =>
                        PdfBrandingHeaderHelper.ComposeHeader(h, branding, new PdfBrandingHeaderOptions
                        {
                            LogoMaxSize = 34f,
                            FontSize = 14f,
                            PrimaryColorHex = "#1E3A8A",
                            RightBadgeTitle = "EXAMINATION RESULTS",
                            RightBadgeSubtitle = $"Generated: {DateTime.Now:dd-MM-yyyy HH:mm}"
                        }));

                    page.Content().Table(table =>
                    {
                        table.ColumnsDefinition(columns =>
                        {
                            columns.ConstantColumn(40);
                            columns.RelativeColumn(2);
                            columns.RelativeColumn(3);
                            columns.RelativeColumn(2);
                            columns.RelativeColumn(2);
                            columns.RelativeColumn(2);
                            columns.RelativeColumn(2);
                            columns.RelativeColumn(2);
                            columns.RelativeColumn(1);
                            columns.RelativeColumn(2);
                        });

                        table.Header(header =>
                        {
                            string[] titles = { "Rank", "Roll", "Student", "Group", "Program", "Section", "Total", "Pct", "Grade", "Result" };
                            foreach (var title in titles)
                            {
                                header.Cell().Background(Colors.Grey.Lighten2).Padding(4).Text(title).Bold();
                            }
                        });

                        foreach (var item in ranks)
                        {
                            table.Cell().Padding(4).Text($"#{item.Rank}");
                            table.Cell().Padding(4).Text(item.RollNumber);
                            table.Cell().Padding(4).Text(item.StudentName);
                            table.Cell().Padding(4).Text(item.GroupName);
                            table.Cell().Padding(4).Text(item.ProgramName);
                            table.Cell().Padding(4).Text(item.SectionName);
                            table.Cell().Padding(4).Text(item.TotalMarks.ToString());
                            table.Cell().Padding(4).Text($"{item.Percentage:F2}%");
                            table.Cell().Padding(4).Text(item.Grade);
                            table.Cell().Padding(4).Text(item.Result);
                        }
                    });

                    page.Footer().AlignCenter().Text($"Generated on {DateTime.Now:dd-MM-yyyy HH:mm}");
                });
            });

            var pdfBytes = document.GeneratePdf();
            return File(pdfBytes, "application/pdf", $"Results_{DateTime.Now:yyyyMMddHHmmss}.pdf");
        }

        /// <summary>
        /// Generates and downloads the printable individual Student Marks Memo in PDF format.
        /// </summary>
        /// <param name="studentId">The Student ID.</param>
        /// <param name="examId">Optional Examination ID.</param>
        /// <param name="boardId">Board ID (default 1).</param>
        /// <param name="academicYearId">Academic Year ID (default 1).</param>
        /// <param name="academicLevelId">Academic Level ID (default 1).</param>
        /// <param name="groupId">Group ID (default 1).</param>
        /// <response code="200">Returns the printable Student Marks Memo PDF.</response>
        [HttpGet("students/memo")]
        [Produces("application/pdf")]
        [ProducesResponseType(typeof(FileContentResult), StatusCodes.Status200OK)]
        public async Task<IActionResult> DownloadMemo(
            [FromQuery] int studentId,
            [FromQuery] int? examId = null,
            [FromQuery] int boardId = 1,
            [FromQuery] int academicYearId = 1,
            [FromQuery] int academicLevelId = 1,
            [FromQuery] int groupId = 1)
        {
            var branding = await _pdfBrandingService.ResolveAsync();
            var memo = await _resultService.GetStudentMemoAsync(studentId, examId);
            if (memo != null)
            {
                var doc = Document.Create(container =>
                {
                    container.Page(page =>
                    {
                        page.Size(PageSizes.A4);
                        page.Margin(25);

                        page.Header().Element(h =>
                            PdfBrandingHeaderHelper.ComposeHeader(h, branding, new PdfBrandingHeaderOptions
                            {
                                LogoMaxSize = 36f,
                                FontSize = 15f,
                                PrimaryColorHex = "#1E3A8A",
                                RightBadgeTitle = "STUDENT MARKS MEMO",
                                RightBadgeSubtitle = $"Printed on {DateTime.Now:dd-MM-yyyy HH:mm}"
                            }));

                        page.Content().Column(col =>
                        {
                            col.Spacing(10);
                            col.Item().Text($"Student Name: {memo.StudentName}   |   Roll No: {memo.RollNumber}   |   Group: {memo.GroupName}").Bold();
                            col.Item().Text($"Exam: {memo.ExamName}   |   Program: {memo.ProgramName}   |   Section: {memo.SectionName}");

                            col.Item().Table(table =>
                            {
                                table.ColumnsDefinition(columns =>
                                {
                                    columns.RelativeColumn(3);
                                    columns.RelativeColumn(1);
                                    columns.RelativeColumn(1);
                                    columns.RelativeColumn(1);
                                    columns.RelativeColumn(1);
                                    columns.RelativeColumn(1);
                                });

                                table.Header(h =>
                                {
                                    h.Cell().Background(Colors.Grey.Lighten2).Padding(4).Text("Subject").Bold();
                                    h.Cell().Background(Colors.Grey.Lighten2).Padding(4).Text("Internal").Bold();
                                    h.Cell().Background(Colors.Grey.Lighten2).Padding(4).Text("Practical").Bold();
                                    h.Cell().Background(Colors.Grey.Lighten2).Padding(4).Text("Theory").Bold();
                                    h.Cell().Background(Colors.Grey.Lighten2).Padding(4).Text("Total").Bold();
                                    h.Cell().Background(Colors.Grey.Lighten2).Padding(4).Text("Grade").Bold();
                                });

                                foreach (var sub in memo.Subjects)
                                {
                                    table.Cell().Padding(4).Text(sub.SubjectName);
                                    table.Cell().Padding(4).Text(sub.Internal.ToString());
                                    table.Cell().Padding(4).Text(sub.Practical > 0 ? sub.Practical.ToString() : "-");
                                    table.Cell().Padding(4).Text(sub.Theory.ToString());
                                    table.Cell().Padding(4).Text(sub.TotalMarks.ToString());
                                    table.Cell().Padding(4).Text(sub.Grade);
                                }
                            });

                            col.Item().PaddingTop(10).Text($"Grand Total: {memo.GrandTotal} / {memo.MaximumMarks}   |   Percentage: {memo.Percentage:F2}%   |   Grade: {memo.OverallGrade}   |   Result: {memo.FinalResult}").Bold();
                            col.Item().Text($"Section Rank: #{memo.SectionRank}   |   Group Rank: #{memo.GroupRank}   |   Status: {memo.ResultStatus}");
                        });

                        page.Footer().AlignCenter().Text($"Printed on {DateTime.Now:dd-MM-yyyy HH:mm}");
                    });
                });

                return File(doc.GeneratePdf(), "application/pdf", $"MarksMemo_{memo.RollNumber}.pdf");
            }

            var pdf = await _resultService.DownloadMemoAsync(studentId, boardId, academicYearId, academicLevelId, groupId, examId ?? 1);
            return File(pdf, "application/pdf", $"ResultMemo_{studentId}.pdf");
        }

        // =========================================================================
        // 7. REVALUATION & RESULT CRUD
        // =========================================================================

        /// <summary>
        /// Submits a student revaluation request with reason and fee information.
        /// </summary>
        /// <param name="request">Revaluation request details.</param>
        /// <response code="200">Revaluation request submitted successfully.</response>
        /// <response code="400">Invalid revaluation request.</response>
        [HttpPost("revaluation")]
        [ProducesResponseType(StatusCodes.Status200OK)]
        [ProducesResponseType(StatusCodes.Status400BadRequest)]
        public async Task<IActionResult> RequestRevaluation([FromBody] RevaluationRequestDto request)
        {
            _logger.LogInformation("Creating revaluation request for Result ID: {ResultId}", request.ResultId);
            var created = await _resultService.RequestRevaluationAsync(request);
            if (!created) return BadRequest(new { success = false, message = "Failed to submit revaluation request." });
            return Ok(new { success = true, message = "Revaluation request submitted successfully." });
        }

        /// <summary>
        /// Retrieves the current status and workflow tracking of a revaluation request.
        /// </summary>
        /// <param name="revaluationId">The Revaluation Request ID.</param>
        /// <response code="200">Returns revaluation status information.</response>
        /// <response code="404">Revaluation request not found.</response>
        [HttpGet("revaluation/{revaluationId:int}")]
        [ProducesResponseType(typeof(RevaluationStatusDto), StatusCodes.Status200OK)]
        [ProducesResponseType(StatusCodes.Status404NotFound)]
        public async Task<ActionResult<RevaluationStatusDto>> GetRevaluationStatus(int revaluationId)
        {
            _logger.LogInformation("Retrieving revaluation status for ID: {RevaluationId}", revaluationId);
            var status = await _resultService.GetRevaluationStatusAsync(revaluationId);
            if (status == null) return NotFound();
            return Ok(status);
        }

        /// <summary>
        /// Retrieves paginated results with comprehensive academic filtering.
        /// </summary>
        /// <param name="request">Pagination and academic context filter parameters.</param>
        /// <response code="200">Returns paginated results list.</response>
        [HttpGet]
        [ProducesResponseType(typeof(GetResultsResponseDto), StatusCodes.Status200OK)]
        public async Task<IActionResult> GetResults([FromQuery] GetResultsRequestDto request)
        {
            request.CampusId = ResolveCampusId(request.CampusId);
            var result = await _resultService.GetResultsAsync(request);
            return Ok(result);
        }

        /// <summary>
        /// Updates student examination result marks and grade upon revaluation or administrative adjustment.
        /// </summary>
        /// <param name="resultId">The Result ID to update.</param>
        /// <param name="request">Updated result marks payload.</param>
        /// <response code="200">Result updated successfully.</response>
        /// <response code="400">Failed to update result.</response>
        [HttpPut("{resultId:int}")]
        [ProducesResponseType(StatusCodes.Status200OK)]
        [ProducesResponseType(StatusCodes.Status400BadRequest)]
        public async Task<IActionResult> UpdateResult(int resultId, [FromBody] UpdateResultRequestDto request)
        {
            _logger.LogInformation("Updating Result ID: {ResultId}", resultId);
            var updated = await _resultService.UpdateResultAsync(resultId, request);
            if (!updated) return BadRequest(new { success = false, message = "Result cannot be updated." });

            if (_notificationService != null)
            {
                try
                {
                    await _notificationService.SendToRolesAsync(
                        new[] { "Student", "Parent" },
                        null,
                        "Examination Result Updated / Republished",
                        $"Examination Result #{resultId} has been updated/recalculated. Please check the updated memo in your portal.",
                        "Results",
                        resultId,
                        "/student/results");
                }
                catch { }
            }

            return Ok(new { success = true, message = "Result updated successfully." });
        }

        /// <summary>
        /// Dispatches student pass/fail outcome alert to student and parents.
        /// </summary>
        [HttpPost("notify-pass-fail/{studentId:int}")]
        [Authorize(Roles = "Super Admin,Admin,Principal,Exam Cell,Examination Cell")]
        [ProducesResponseType(StatusCodes.Status200OK)]
        public async Task<IActionResult> NotifyStudentPassFail(
            int studentId,
            [FromQuery] int examinationId,
            [FromQuery] string status,
            [FromQuery] decimal? gpa = null)
        {
            if (studentId <= 0 || examinationId <= 0 || string.IsNullOrWhiteSpace(status))
                return BadRequest(new { success = false, message = "Student ID, Exam ID, and Status are required." });

            if (_notificationService != null)
            {
                try
                {
                    var isPass = status.Equals("Pass", StringComparison.OrdinalIgnoreCase);
                    var gpaText = gpa.HasValue ? $" (GPA: {gpa.Value:F2})" : "";
                    var title = isPass ? "Examination Result: PASS" : "Examination Result: Supplementary / Improvement Required";
                    var studentMsg = isPass
                        ? $"Congratulations! You have PASSED examination #{examinationId}{gpaText}. Check your marks memo in the portal."
                        : $"Your result for examination #{examinationId} has been published: Status: {status}{gpaText}. Please consult your academic advisor.";
                    var parentMsg = isPass
                        ? $"Result Announcement: Your ward has PASSED examination #{examinationId}{gpaText}."
                        : $"Result Alert: Your ward's examination #{examinationId} status is {status}{gpaText}.";

                    await _notificationService.SendToStudentAsync(
                        studentId,
                        title,
                        studentMsg,
                        "Results",
                        examinationId,
                        "/student/results");

                    await _notificationService.SendToStudentParentsAsync(
                        studentId,
                        title,
                        parentMsg,
                        "Results",
                        examinationId,
                        "/parent-dashboard/academics?tab=results");

                    return Ok(new { success = true, message = "Pass/Fail notification sent to student and parent." });
                }
                catch (Exception ex)
                {
                    return StatusCode(500, new { success = false, message = ex.Message });
                }
            }

            return Ok(new { success = true, message = "Notification service unavailable." });
        }
    }
}