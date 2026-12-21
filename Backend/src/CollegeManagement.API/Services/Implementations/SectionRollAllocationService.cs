using System;
using System.Threading;
using System.Threading.Tasks;
using CollegeManagement.API.DTOs;
using CollegeManagement.API.Repositories.Interfaces;
using CollegeManagement.API.Services.Interfaces;

namespace CollegeManagement.API.Services.Implementations
{
    public class SectionRollAllocationService : ISectionRollAllocationService
    {
        private readonly ISectionRollAllocationRepository _repository;
        private readonly CollegeManagement.API.Services.IGroupService _groupService;
        private readonly INumberSeriesService _numberSeriesService;
        private readonly ICampusService _campusService;

        public SectionRollAllocationService(
            ISectionRollAllocationRepository repository,
            CollegeManagement.API.Services.IGroupService groupService,
            INumberSeriesService numberSeriesService,
            ICampusService campusService)
        {
            _repository = repository;
            _groupService = groupService;
            _numberSeriesService = numberSeriesService;
            _campusService = campusService;
        }

        // =========================================================
        // SECTION PREVIEW
        // =========================================================

        public async Task<SectionAllocationPreviewResponse> PreviewSectionAllocationAsync(
            SectionRollAllocationFilterRequest request,
            CancellationToken cancellationToken = default)
        {
            ValidateRequest(request);

            return await _repository.PreviewSectionAllocationAsync(request, cancellationToken);
        }

        // =========================================================
        // SECTION CONFIRM
        // =========================================================

        public async Task<int> ConfirmSectionAllocationAsync(
            ConfirmSectionAllocationRequest request,
            CancellationToken cancellationToken = default)
        {
            if (request == null)
                throw new ArgumentNullException(nameof(request));

            ValidateValues(
                request.AcademicYearId,
                request.BoardId,
                request.AcademicLevelId,
                request.GroupId,
                request.ProgramId);

            return await _repository.ConfirmSectionAllocationAsync(request, cancellationToken);
        }

        // =========================================================
        // ROLL PREVIEW
        // =========================================================

        public async Task<RollNumberAllocationPreviewResponse> PreviewRollNumberAllocationAsync(
            SectionRollAllocationFilterRequest request,
            CancellationToken cancellationToken = default)
        {
            ValidateRequest(request);

            var preview = await _repository.PreviewRollNumberAllocationAsync(request, cancellationToken);
            if (preview == null || preview.Students.Count == 0)
                return preview ?? new RollNumberAllocationPreviewResponse();

            var subCode = $"ROLL_NO|{request.CampusId}|{request.BoardId}|{request.AcademicYearId}|{request.AcademicLevelId}|{request.GroupId}|{request.ProgramId}";
            var levelZeroCode = $"ROLL_NO|{request.CampusId}|{request.BoardId}|{request.AcademicYearId}|0|{request.GroupId}|{request.ProgramId}";
            var seriesDto = await _numberSeriesService.GetSeriesByCodeAsync(subCode, request.CampusId)
                            ?? (request.AcademicLevelId > 0 ? await _numberSeriesService.GetSeriesByCodeAsync(levelZeroCode, request.CampusId) : null)
                            ?? await _numberSeriesService.GetSeriesByCodeAsync("ROLL_NO", request.CampusId);

            if (seriesDto == null || string.IsNullOrWhiteSpace(seriesDto.FormatPattern))
            {
                throw new InvalidOperationException("Number series configuration 'ROLL_NO' was not found. Please configure it in settings.");
            }

            var group = await _groupService.GetByIdAsync(request.GroupId);
            var groupCode = group?.GroupCode ?? "";

            var campusCode = "";
            string? campusName = null;
            if (request.CampusId.HasValue && request.CampusId.Value > 0)
            {
                var campus = await _campusService.GetCampusByIdAsync(request.CampusId.Value);
                campusCode = campus?.CampusCode ?? "";
                campusName = campus?.CampusName;
            }
            if (string.IsNullOrWhiteSpace(campusCode) && !string.IsNullOrWhiteSpace(seriesDto.Prefix))
            {
                campusCode = seriesDto.Prefix;
            }

            var meta = await _repository.GetContextMetadataAsync(
                request.AcademicYearId, request.BoardId, request.AcademicLevelId, request.GroupId, request.ProgramId, cancellationToken);

            var contextDto = new CollegeManagement.API.DTOs.Settings.GenerateNumberSeriesRequestDto
            {
                CampusId = request.CampusId,
                CampusCode = campusCode,
                Campus = campusName,
                GroupCode = meta.GroupCode ?? groupCode,
                BoardId = request.BoardId,
                AcademicYearId = request.AcademicYearId,
                GroupId = request.GroupId,
                ProgramId = request.ProgramId,
                AcademicLevelId = request.AcademicLevelId,
                BoardCode = meta.BoardCode,
                LevelCode = meta.LevelCode,
                AcademicYear = meta.Year,
                Board = meta.Board,
                Level = meta.Level,
                Group = meta.Group,
                Program = meta.Program
            };

            var curSeq = seriesDto.CurrentSequence;
            var startNum = seriesDto.StartNumber > 0 ? seriesDto.StartNumber : 1;
            var nextSeq = curSeq < startNum ? startNum : curSeq + 1;

            foreach (var student in preview.Students)
            {
                var rollPreview = CollegeManagement.API.Helpers.NumberSeriesPatternEvaluator.Evaluate(
                    pattern: seriesDto.FormatPattern,
                    sequenceNumber: nextSeq,
                    numberLength: seriesDto.NumberLength,
                    prefix: seriesDto.Prefix,
                    context: contextDto,
                    referenceDate: DateTime.Now,
                    isPreview: true);

                student.RollNo = rollPreview;
                nextSeq++;
            }

            return preview;
        }

        // =========================================================
        // ROLL CONFIRM
        // =========================================================

        public async Task<int> ConfirmRollNumberAllocationAsync(
            ConfirmRollNumberAllocationRequest request,
            CancellationToken cancellationToken = default)
        {
            if (request == null)
                throw new ArgumentNullException(nameof(request));

            ValidateValues(
                request.AcademicYearId,
                request.BoardId,
                request.AcademicLevelId,
                request.GroupId,
                request.ProgramId);

            var filter = new SectionRollAllocationFilterRequest
            {
                AcademicYearId = request.AcademicYearId,
                BoardId = request.BoardId,
                AcademicLevelId = request.AcademicLevelId,
                GroupId = request.GroupId,
                ProgramId = request.ProgramId,
                CampusId = request.CampusId
            };

            var preview = await _repository.PreviewRollNumberAllocationAsync(filter, cancellationToken);
            if (preview == null || preview.Students.Count == 0) return 0;

            var rollSeriesDto = await _numberSeriesService.GetSeriesByCodeAsync("ROLL_NO", request.CampusId);
            var contextDto = await BuildRollNumberContextAsync(
                request.CampusId,
                request.BoardId,
                request.AcademicYearId,
                request.AcademicLevelId,
                request.GroupId,
                request.ProgramId,
                rollSeriesDto?.Prefix,
                cancellationToken);

            foreach (var student in preview.Students)
            {
                var rollResult = await _numberSeriesService.GenerateNextNumberAsync(
                    "ROLL_NO",
                    contextDto,
                    request.CampusId);

                if (rollResult == null || string.IsNullOrEmpty(rollResult.GeneratedNumber))
                {
                    throw new InvalidOperationException("Failed to generate Roll Number. Configuration might be missing.");
                }

                student.RollNo = rollResult.GeneratedNumber;
            }

            return await _repository.SaveRollNumberAllocationsAsync(preview.Students, cancellationToken);
        }

        // =========================================================
        // UPDATE STUDENT ALLOCATION
        // =========================================================

        public async Task<object> UpdateAllocationAsync(
            int studentId,
            UpdateStudentAllocationRequest request,
            CancellationToken cancellationToken = default)
        {
            if (studentId <= 0)
                throw new ArgumentException("Invalid StudentId.");

            if (request == null)
                throw new ArgumentNullException(nameof(request));

            if (request.ProgramId <= 0)
                throw new ArgumentException("Invalid ProgramId.");

            if (request.SectionId <= 0)
                throw new ArgumentException("Invalid SectionId.");

            var studentCtx = await _repository.GetStudentAllocationContextAsync(studentId, cancellationToken);
            if (studentCtx.HasValue)
            {
                var ctx = studentCtx.Value;
                var targetGroupId = request.GroupId ?? ctx.GroupId;
                var programOrGroupChanged = ctx.ProgramId != request.ProgramId || ctx.GroupId != targetGroupId;

                if (programOrGroupChanged && string.IsNullOrWhiteSpace(request.RollNo))
                {
                    int? campusId = ctx.CampusId > 0 ? ctx.CampusId : null;
                    var subCode = $"ROLL_NO|{campusId}|{ctx.BoardId}|{ctx.AcademicYearId}|{ctx.AcademicLevelId}|{targetGroupId}|{request.ProgramId}";
                    var levelZeroCode = $"ROLL_NO|{campusId}|{ctx.BoardId}|{ctx.AcademicYearId}|0|{targetGroupId}|{request.ProgramId}";

                    var seriesDto = await _numberSeriesService.GetSeriesByCodeAsync(subCode, campusId)
                                    ?? (ctx.AcademicLevelId > 0 ? await _numberSeriesService.GetSeriesByCodeAsync(levelZeroCode, campusId) : null)
                                    ?? await _numberSeriesService.GetSeriesByCodeAsync("ROLL_NO", campusId);

                    if (seriesDto != null && !string.IsNullOrWhiteSpace(seriesDto.FormatPattern))
                    {
                        var numberCtx = await BuildRollNumberContextAsync(
                            campusId,
                            ctx.BoardId,
                            ctx.AcademicYearId,
                            ctx.AcademicLevelId,
                            targetGroupId,
                            request.ProgramId,
                            seriesDto.Prefix,
                            cancellationToken);

                        var rollResult = await _numberSeriesService.GenerateNextNumberAsync("ROLL_NO", numberCtx, campusId);
                        if (rollResult != null && !string.IsNullOrWhiteSpace(rollResult.GeneratedNumber))
                        {
                            request.RollNo = rollResult.GeneratedNumber;
                        }
                    }
                }
            }

            return await _repository.UpdateAllocationAsync(studentId, request, cancellationToken);
        }

        private async Task<CollegeManagement.API.DTOs.Settings.GenerateNumberSeriesRequestDto> BuildRollNumberContextAsync(
            int? campusId,
            int boardId,
            int academicYearId,
            int academicLevelId,
            int groupId,
            int programId,
            string? fallbackPrefix,
            CancellationToken cancellationToken)
        {
            var group = await _groupService.GetByIdAsync(groupId);
            var groupCode = group?.GroupCode ?? "";

            var campusCode = "";
            string? campusName = null;
            if (campusId.HasValue && campusId.Value > 0)
            {
                var campus = await _campusService.GetCampusByIdAsync(campusId.Value);
                campusCode = campus?.CampusCode ?? "";
                campusName = campus?.CampusName;
            }
            if (string.IsNullOrWhiteSpace(campusCode) && !string.IsNullOrWhiteSpace(fallbackPrefix))
            {
                campusCode = fallbackPrefix;
            }

            var meta = await _repository.GetContextMetadataAsync(
                academicYearId, boardId, academicLevelId, groupId, programId, cancellationToken);

            return new CollegeManagement.API.DTOs.Settings.GenerateNumberSeriesRequestDto
            {
                CampusId = campusId,
                CampusCode = campusCode,
                Campus = campusName,
                GroupCode = meta.GroupCode ?? groupCode,
                BoardId = boardId,
                AcademicYearId = academicYearId,
                GroupId = groupId,
                ProgramId = programId,
                AcademicLevelId = academicLevelId,
                BoardCode = meta.BoardCode,
                LevelCode = meta.LevelCode,
                AcademicYear = meta.Year,
                Board = meta.Board,
                Level = meta.Level,
                Group = meta.Group,
                Program = meta.Program
            };
        }

        // =========================================================
        // VALIDATION HELPERS
        // =========================================================

        private static void ValidateRequest(SectionRollAllocationFilterRequest request)
        {
            if (request == null)
                throw new ArgumentNullException(nameof(request));

            ValidateValues(
                request.AcademicYearId,
                request.BoardId,
                request.AcademicLevelId,
                request.GroupId,
                request.ProgramId);
        }

        private static void ValidateValues(
            int academicYearId,
            int boardId,
            int academicLevelId,
            int groupId,
            int programId)
        {
            if (academicYearId <= 0)
                throw new ArgumentException("Invalid AcademicYearId.");

            if (boardId <= 0)
                throw new ArgumentException("Invalid BoardId.");

            if (academicLevelId <= 0)
                throw new ArgumentException("Invalid AcademicLevelId.");

            if (groupId <= 0)
                throw new ArgumentException("Invalid GroupId.");

            if (programId <= 0)
                throw new ArgumentException("Invalid ProgramId.");
        }
    }
}
