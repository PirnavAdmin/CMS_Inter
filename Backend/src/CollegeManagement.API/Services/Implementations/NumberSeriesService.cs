using System;
using System.Collections.Generic;
using System.Threading.Tasks;
using CollegeManagement.API.DTOs.Settings;
using CollegeManagement.API.Helpers;
using CollegeManagement.API.Models.Settings;
using CollegeManagement.API.Repositories.Interfaces;
using CollegeManagement.API.Services.Interfaces;

namespace CollegeManagement.API.Services.Implementations
{
    public class NumberSeriesService : INumberSeriesService
    {
        private readonly INumberSeriesRepository _repository;

        public NumberSeriesService(INumberSeriesRepository repository)
        {
            _repository = repository;
        }

        public static string NormalizeSeriesCode(string codeOrSlug)
        {
            if (string.IsNullOrWhiteSpace(codeOrSlug)) return string.Empty;

            var cleaned = codeOrSlug.Trim().ToLowerInvariant().Replace("_", "-");

            return cleaned switch
            {
                "teaching-staff-id" or "teaching-staff" or "teaching" or "tch" => "TEACHING_STAFF_ID",
                "non-teaching-staff-id" or "non-teaching-staff" or "non-teaching" or "nonteaching" or "nt" => "NON_TEACHING_STAFF_ID",
                "employee-id" or "employee" or "employeeid" or "emp" => "EMPLOYEE_ID",
                "admission-no" or "admission" or "admissionno" or "adm" => "ADMISSION_NO",
                "roll-no" or "rollno" or "roll" => "ROLL_NO",
                "student-id" or "studentid" or "student" or "stu" => "STUDENT_ID",
                "section-name" or "section" or "sectionname" or "sec" => "SECTION_NAME",
                "exam-code" or "exam" or "examcode" => "EXAM_CODE",
                "certificate-number" or "certificate-no" or "certificateno" or "certificate" or "cert" => "CERTIFICATE_NO",
                "receipt-no" or "receipt" or "receiptno" or "fee-receipt" or "fee" => "RECEIPT_NO",
                "offer-letter-no" or "offer-letter" or "offerletter" or "ol" => "OFFER_LETTER_NO",
                "staff-transfer-no" or "transfer-order-no" or "staff-transfer" or "transfer-no" or "trf" => "TRANSFER_ORDER_NO",
                _ => codeOrSlug.Trim().ToUpperInvariant().Replace("-", "_")
            };
        }

        public static string GetSlug(string seriesCode)
        {
            return seriesCode.ToUpperInvariant() switch
            {
                "TEACHING_STAFF_ID" => "teaching-staff-id",
                "NON_TEACHING_STAFF_ID" => "non-teaching-staff-id",
                "EMPLOYEE_ID" => "employee-id",
                "ADMISSION_NO" => "admission-no",
                "ROLL_NO" => "roll-no",
                "STUDENT_ID" => "student-id",
                "SECTION_NAME" => "section-name",
                "EXAM_CODE" => "exam-code",
                "CERTIFICATE_NO" => "certificate-number",
                "RECEIPT_NO" => "receipt-no",
                "OFFER_LETTER_NO" => "offer-letter-no",
                "TRANSFER_ORDER_NO" => "staff-transfer-no",
                _ => seriesCode.ToLowerInvariant().Replace("_", "-")
            };
        }

        public async Task<IEnumerable<NumberSeriesResponseDto>> GetAllSeriesAsync(int? campusId = null, string? board = null, string? academicYear = null, bool includeSubCounters = false, string? campusCode = null)
        {
            var entities = await _repository.GetAllAsync(campusId, includeSubCounters);
            var dtos = new List<NumberSeriesResponseDto>();

            var contextDto = new GenerateNumberSeriesRequestDto { Board = board, AcademicYear = academicYear, CampusCode = campusCode, CampusId = campusId };
            contextDto = await _repository.HydrateContextMetadataAsync(contextDto, campusId);

            foreach (var entity in entities)
            {
                dtos.Add(await MapToDtoAsync(entity, contextDto, campusId));
            }

            return dtos;
        }

        public async Task<NumberSeriesResponseDto?> GetSeriesByCodeAsync(string seriesCodeOrSlug, int? campusId = null, string? board = null, string? academicYear = null, string? campusCode = null)
        {
            var code = NormalizeSeriesCode(seriesCodeOrSlug);
            var entity = await _repository.GetByCodeAsync(code, campusId);
            if (entity == null) return null;

            var context = new GenerateNumberSeriesRequestDto { Board = board, AcademicYear = academicYear, CampusCode = campusCode, CampusId = campusId };
            context = await _repository.HydrateContextMetadataAsync(context, campusId);
            return await MapToDtoAsync(entity, context, campusId);
        }

        public async Task<NumberSeriesResponseDto?> UpdateSeriesAsync(string seriesCodeOrSlug, UpdateNumberSeriesDto dto, int? campusId = null)
        {
            var code = NormalizeSeriesCode(seriesCodeOrSlug);

            var updated = await _repository.UpdateByCodeAsync(
                code,
                dto.Prefix?.Trim() ?? string.Empty,
                dto.FormatPattern?.Trim() ?? string.Empty,
                dto.NumberLength < 1 ? 4 : dto.NumberLength,
                dto.StartNumber < 1 ? 1 : dto.StartNumber,
                dto.Description?.Trim(),
                campusId,
                dto.IsActive,
                dto.SeriesName?.Trim(),
                dto.CurrentSequence);

            if (updated == null) return null;

            var context = await _repository.HydrateContextMetadataAsync(
                new GenerateNumberSeriesRequestDto { CampusId = campusId },
                campusId);
            return await MapToDtoAsync(updated, context, campusId);
        }

        public async Task<GenerateNumberSeriesResponseDto?> GenerateNextNumberAsync(string seriesCodeOrSlug, GenerateNumberSeriesRequestDto? context = null, int? campusId = null)
        {
            var code = NormalizeSeriesCode(seriesCodeOrSlug);
            var actualCode = code;

            // ── ROLL_NO BRANCH: Campus + Group scoped ──────────────────────────────
            if (code == "ROLL_NO")
            {
                if (!campusId.HasValue || campusId <= 0 || campusId == 999999999)
                    throw new System.ArgumentException("campusId is required for Roll Number generation.");

                // Hydrate context with database metadata (Campus, Board, Group, Program, Year, Level)
                context = await _repository.HydrateContextMetadataAsync(context, campusId);

                var boardId = context?.BoardId ?? 0;
                var academicYearId = context?.AcademicYearId ?? 0;
                var academicLevelId = context?.AcademicLevelId ?? 0;
                var groupId = context?.GroupId ?? 0;
                var programId = context?.ProgramId ?? 0;

                var subCode = $"ROLL_NO|{campusId}|{boardId}|{academicYearId}|{academicLevelId}|{groupId}|{programId}";
                if (academicLevelId > 0)
                {
                    var exact = await _repository.GetByCodeAsync(subCode, campusId);
                    if (exact == null)
                    {
                        var levelZeroCode = $"ROLL_NO|{campusId}|{boardId}|{academicYearId}|0|{groupId}|{programId}";
                        if (await _repository.GetByCodeAsync(levelZeroCode, campusId) != null)
                        {
                            subCode = levelZeroCode;
                        }
                    }
                }

                var rollEntity = await _repository.GenerateNextSequenceAsync(
                    subCode,
                    campusId,
                    baseSeriesCode: "ROLL_NO");

                if (rollEntity == null) return null;

                var effectivePrefix = !string.IsNullOrWhiteSpace(context?.CampusGroupPrefix)
                    ? context.CampusGroupPrefix.Trim().ToUpperInvariant()
                    : (!string.IsNullOrWhiteSpace(rollEntity.Prefix) ? rollEntity.Prefix : (context?.CampusCode ?? ""));

                if (string.IsNullOrWhiteSpace(context?.CampusCode) && !string.IsNullOrWhiteSpace(effectivePrefix))
                {
                    if (context != null) context.CampusCode = effectivePrefix;
                }

                var generatedRollNumber = NumberSeriesPatternEvaluator.Evaluate(
                    pattern: rollEntity.FormatPattern,
                    sequenceNumber: rollEntity.CurrentSequence,
                    numberLength: rollEntity.NumberLength,
                    prefix: effectivePrefix,
                    context: context,
                    referenceDate: DateTime.Now,
                    isPreview: false);

                return new GenerateNumberSeriesResponseDto
                {
                    SeriesCode = rollEntity.SeriesCode,
                    GeneratedNumber = generatedRollNumber,
                    SequenceNumber = rollEntity.CurrentSequence,
                    GeneratedAt = DateTime.UtcNow
                };
            }
            // ──────────────────────────────────────────────────────────────────────

            context = await _repository.HydrateContextMetadataAsync(context, campusId);

            var config = await _repository.GetByCodeAsync(actualCode, campusId) ?? await _repository.GetByCodeAsync(code, campusId);
            if (config != null && !config.IsActive) {
                throw new System.InvalidOperationException($"Generation stopped: The series {code} is currently inactive.");
            }

            var entity = await _repository.GenerateNextSequenceAsync(actualCode, campusId, baseSeriesCode: code);
            if (entity == null) return null;

            var effectiveEntityPrefix = !string.IsNullOrWhiteSpace(entity.Prefix) ? entity.Prefix : (context?.CampusCode ?? "");

            var generatedNumber = NumberSeriesPatternEvaluator.Evaluate(
                pattern: entity.FormatPattern,
                sequenceNumber: entity.CurrentSequence,
                numberLength: entity.NumberLength,
                prefix: effectiveEntityPrefix,
                context: context,
                referenceDate: DateTime.Now,
                isPreview: false);

            return new GenerateNumberSeriesResponseDto
            {
                SeriesCode = entity.SeriesCode,
                GeneratedNumber = generatedNumber,
                SequenceNumber = entity.CurrentSequence,
                GeneratedAt = DateTime.UtcNow
            };
        }

        public async Task<bool> RollbackSequenceIfMatchesAsync(string seriesCodeOrSlug, int expectedSequence, int? campusId = null)
        {
            var code = NormalizeSeriesCode(seriesCodeOrSlug);
            return await _repository.RollbackSequenceIfMatchesAsync(code, expectedSequence, campusId);
        }

        public async Task<string> GetLivePreviewAsync(
            string seriesCodeOrSlug,
            string? pattern = null,
            int? numberLength = null,
            string? prefix = null,
            int? campusId = null,
            string? board = null,
            string? academicYear = null,
            string? campusCode = null,
            GenerateNumberSeriesRequestDto? context = null,
            int? startNumber = null,
            int? currentSequence = null)
        {
            var code = NormalizeSeriesCode(seriesCodeOrSlug);
            var actualCode = code;

            var contextDto = context ?? new GenerateNumberSeriesRequestDto();
            if (!string.IsNullOrWhiteSpace(board) && string.IsNullOrWhiteSpace(contextDto.Board)) contextDto.Board = board;
            if (!string.IsNullOrWhiteSpace(academicYear) && string.IsNullOrWhiteSpace(contextDto.AcademicYear)) contextDto.AcademicYear = academicYear;
            if (!string.IsNullOrWhiteSpace(campusCode) && string.IsNullOrWhiteSpace(contextDto.CampusCode)) contextDto.CampusCode = campusCode;
            if (campusId.HasValue && (!contextDto.CampusId.HasValue || contextDto.CampusId.Value <= 0)) contextDto.CampusId = campusId;

            // Hydrate all database metadata (Campuses, Boards, Groups, Programs, Levels)
            contextDto = await _repository.HydrateContextMetadataAsync(contextDto, campusId);

            NumberSeriesConfiguration? scopedRollEntity = null;
            bool hasRollScope = code == "ROLL_NO"
                && campusId.HasValue && campusId.Value > 0 && campusId.Value != 999999999
                && (contextDto.BoardId ?? 0) > 0
                && (contextDto.AcademicYearId ?? 0) > 0
                && (contextDto.GroupId ?? 0) > 0
                && (contextDto.ProgramId ?? 0) > 0;

            if (hasRollScope)
            {
                var lvlId = contextDto.AcademicLevelId ?? 0;
                actualCode = $"ROLL_NO|{campusId}|{contextDto.BoardId}|{contextDto.AcademicYearId}|{lvlId}|{contextDto.GroupId}|{contextDto.ProgramId}";
                scopedRollEntity = await _repository.GetByCodeAsync(actualCode, campusId);
                if (scopedRollEntity == null && lvlId > 0)
                {
                    var levelZeroCode = $"ROLL_NO|{campusId}|{contextDto.BoardId}|{contextDto.AcademicYearId}|0|{contextDto.GroupId}|{contextDto.ProgramId}";
                    var levelZeroEntity = await _repository.GetByCodeAsync(levelZeroCode, campusId);
                    if (levelZeroEntity != null)
                    {
                        actualCode = levelZeroCode;
                        scopedRollEntity = levelZeroEntity;
                    }
                }
            }

            var baseEntity = await _repository.GetByCodeAsync(code, campusId);
            var specificEntity = hasRollScope ? scopedRollEntity : baseEntity;
            var activeEntity = specificEntity ?? baseEntity;

            var activePattern = pattern ?? activeEntity?.FormatPattern ?? "{PREFIX}{SEQ}";
            var activeLength = numberLength ?? activeEntity?.NumberLength ?? 4;
            var activePrefix = prefix ?? activeEntity?.Prefix ?? "";

            var curSeq = currentSequence.HasValue
                ? Math.Max(0, currentSequence.Value)
                : (specificEntity?.CurrentSequence ?? 0);

            if (!currentSequence.HasValue)
            {
                if (specificEntity != null && campusId.HasValue && specificEntity.CampusId != campusId)
                {
                    curSeq = specificEntity.StartNumber > 0 ? specificEntity.StartNumber - 1 : 0;
                }

                if (!hasRollScope && actualCode == code)
                {
                    var maxSeq = await _repository.GetMaxSequenceForBaseSeriesAsync(code, campusId, board ?? contextDto.Board, academicYear ?? contextDto.AcademicYear);
                    curSeq = Math.Max(curSeq, maxSeq);
                }
            }

            var startNum = startNumber.HasValue && startNumber.Value > 0
                ? startNumber.Value
                : (activeEntity?.StartNumber ?? baseEntity?.StartNumber ?? 1);
            var nextSeq = curSeq < startNum ? startNum : curSeq + 1;

            if (string.IsNullOrWhiteSpace(contextDto.CampusCode) && !string.IsNullOrWhiteSpace(activePrefix))
            {
                contextDto.CampusCode = activePrefix;
            }

            return NumberSeriesPatternEvaluator.Evaluate(
                pattern: activePattern,
                sequenceNumber: nextSeq,
                numberLength: activeLength,
                prefix: activePrefix,
                context: contextDto,
                referenceDate: DateTime.Now,
                isPreview: true);
        }

        public async Task<bool> DeleteSeriesAsync(string seriesCodeOrSlug, int? campusId = null)
        {
            var code = NormalizeSeriesCode(seriesCodeOrSlug);
            return await _repository.DeleteByCodeAsync(code, campusId);
        }

        private async Task<NumberSeriesResponseDto> MapToDtoAsync(NumberSeriesConfiguration entity, GenerateNumberSeriesRequestDto? context = null, int? campusId = null)
        {
            var curSeq = entity.CurrentSequence;
            
            if (campusId.HasValue && entity.CampusId != campusId)
            {
                curSeq = entity.StartNumber > 0 ? entity.StartNumber - 1 : 0;
            }
            
            if (entity.SeriesCode != "ROLL_NO") { var maxSeq = await _repository.GetMaxSequenceForBaseSeriesAsync(entity.SeriesCode, campusId, context?.Board, context?.AcademicYear); curSeq = Math.Max(curSeq, maxSeq); }

            var nextSeq = curSeq < entity.StartNumber
                ? entity.StartNumber
                : curSeq + 1;

            var effectivePrefix = !string.IsNullOrWhiteSpace(entity.Prefix) ? entity.Prefix : (context?.CampusCode ?? "");

            var livePreview = NumberSeriesPatternEvaluator.Evaluate(
                pattern: entity.FormatPattern,
                sequenceNumber: nextSeq,
                numberLength: entity.NumberLength,
                prefix: effectivePrefix,
                context: context,
                referenceDate: DateTime.Now,
                isPreview: true);

            var curSeqToUse = curSeq > 0 ? curSeq : entity.StartNumber;
            var currentExample = NumberSeriesPatternEvaluator.Evaluate(
                pattern: entity.FormatPattern,
                sequenceNumber: curSeqToUse,
                numberLength: entity.NumberLength,
                prefix: effectivePrefix,
                context: context,
                referenceDate: DateTime.Now,
                isPreview: true);

            return new NumberSeriesResponseDto
            {
                Id = entity.Id,
                SeriesCode = entity.SeriesCode,
                Slug = GetSlug(entity.SeriesCode),
                SeriesName = entity.SeriesName,
                Prefix = entity.Prefix,
                FormatPattern = entity.FormatPattern,
                NumberLength = entity.NumberLength,
                StartNumber = entity.StartNumber,
                CurrentSequence = curSeq,
                Description = entity.Description,
                IsActive = entity.IsActive,
                LivePreview = livePreview,
                CurrentExample = currentExample,
                AvailablePlaceholders = NumberSeriesPatternEvaluator.GetAvailablePlaceholders(entity.SeriesCode),
                SampleFormats = NumberSeriesPatternEvaluator.GetSampleFormats(entity.SeriesCode),
                UpdatedAt = entity.UpdatedAt
            };
        }
    }
}
