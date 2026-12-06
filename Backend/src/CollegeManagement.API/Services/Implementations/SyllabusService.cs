using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text;
using System.Threading.Tasks;
using CollegeManagement.API.DTOs.Board.Responses;
using CollegeManagement.API.DTOs.Syllabus;
using CollegeManagement.API.Exceptions;
using CollegeManagement.API.Models.Syllabus;
using CollegeManagement.API.Repositories.Interfaces;
using CollegeManagement.API.Services.Interfaces;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Logging;

namespace CollegeManagement.API.Services.Implementations
{
    public class SyllabusService : ISyllabusService
    {
        private const long MaxPdfSizeBytes = 10 * 1024 * 1024; // 10 MB
        private static readonly HashSet<string> AllowedStatuses = new(StringComparer.OrdinalIgnoreCase)
        {
            "Draft", "Published", "Inactive"
        };

        private readonly ISyllabusRepository _repo;
        private readonly string _pdfStorageRoot;
        private readonly ILogger<SyllabusService> _logger;

        public SyllabusService(
            ISyllabusRepository repo,
            IWebHostEnvironment env,
            ILogger<SyllabusService> logger)
        {
            _repo = repo;
            _logger = logger;
            _pdfStorageRoot = Path.GetFullPath(Path.Combine(env.ContentRootPath, "App_Data", "PrivateStorage", "SyllabusPdfs"));
            if (!Directory.Exists(_pdfStorageRoot))
            {
                Directory.CreateDirectory(_pdfStorageRoot);
            }
        }

        public Task<SyllabusLookupsResponseDto> GetLookupsAsync(int collegeId, SyllabusLookupFilterDto filter)
            => _repo.GetLookupsAsync(collegeId, filter);

        public Task<SyllabusOverviewResponseDto> GetOverviewAsync(int collegeId, SyllabusOverviewFilterDto filter)
            => _repo.GetOverviewAsync(collegeId, filter);

        public async Task<PagedResult<SyllabusListItemDto>> GetSyllabiAsync(int collegeId, SyllabusFilterDto filter)
        {
            var page = Math.Max(1, filter.PageNumber);
            var pageSize = Math.Clamp(filter.PageSize, 1, 200);
            filter.PageNumber = page;
            filter.PageSize = pageSize;

            var (items, totalCount) = await _repo.GetSyllabiAsync(collegeId, filter);
            return new PagedResult<SyllabusListItemDto>(items, totalCount, page, pageSize);
        }

        public async Task<SyllabusDetailDto> GetSyllabusByIdAsync(int syllabusId, int collegeId)
        {
            await EnsureSyllabusTenantAccessAsync(syllabusId, collegeId);
            var detail = await _repo.GetSyllabusDetailByIdAsync(syllabusId, collegeId);
            if (detail == null)
            {
                throw new NotFoundException($"Syllabus #{syllabusId} not found.");
            }
            return detail;
        }

        public async Task<SyllabusDetailDto> CreateSyllabusAsync(int collegeId, int? userId, SaveSyllabusRequestDto request)
        {
            var status = NormalizeStatus(request.Status);
            ValidateSyllabusRequest(request, status);

            var hierarchyCheck = await _repo.ValidateAcademicHierarchyAsync(
                collegeId, request.CampusId, request.BoardId, request.AcademicYearId,
                request.AcademicLevelId, request.GroupId, request.ProgramId, request.SubjectId);
            if (!hierarchyCheck.IsValid)
            {
                throw new ValidationException(hierarchyCheck.ErrorMessage ?? "Invalid academic hierarchy context.");
            }

            var version = ResolveVersion(request.Version, status);
            if (status == "Published")
            {
                var dup = await _repo.ExistsDuplicatePublishedAsync(
                    collegeId, request.CampusId, request.BoardId, request.AcademicYearId,
                    request.AcademicLevelId, request.GroupId, request.ProgramId, request.SubjectId, version);
                if (dup)
                {
                    throw new ConflictException($"A Published syllabus already exists for this Subject, Academic Level, Group, Program, and Version '{version}'.");
                }
            }

            var syllabus = new Syllabus
            {
                CollegeId = collegeId,
                CampusId = request.CampusId,
                BoardId = request.BoardId,
                AcademicYearId = request.AcademicYearId,
                AcademicLevelId = request.AcademicLevelId,
                GroupId = request.GroupId,
                ProgramId = request.ProgramId,
                SubjectId = request.SubjectId,
                Title = request.Title.Trim(),
                Version = version,
                Description = TrimOrNull(request.Description),
                TextbookReference = TrimOrNull(request.TextbookReference),
                Status = status,
                IsDeleted = false,
                CreatedBy = userId,
                UpdatedBy = userId,
                Chapters = BuildChapterEntities(request.Chapters, 0)
            };

            var created = await _repo.CreateSyllabusAsync(syllabus);
            return await GetSyllabusByIdAsync(created.SyllabusId, collegeId);
        }

        public async Task<SyllabusDetailDto> UpdateSyllabusAsync(int syllabusId, int collegeId, int? userId, SaveSyllabusRequestDto request)
        {
            await EnsureSyllabusTenantAccessAsync(syllabusId, collegeId);
            var existing = await _repo.GetSyllabusEntityForUpdateAsync(syllabusId, collegeId);
            if (existing == null)
            {
                throw new NotFoundException($"Syllabus #{syllabusId} not found.");
            }

            var targetStatus = NormalizeStatus(string.IsNullOrWhiteSpace(request.Status) ? existing.Status : request.Status);
            ValidateSyllabusRequest(request, targetStatus);

            var planCount = await _repo.CountActiveTeachingPlansForSyllabusAsync(syllabusId);
            if (planCount > 0)
            {
                bool contextChanged =
                    existing.CampusId != request.CampusId ||
                    existing.BoardId != request.BoardId ||
                    existing.AcademicYearId != request.AcademicYearId ||
                    existing.AcademicLevelId != request.AcademicLevelId ||
                    existing.GroupId != request.GroupId ||
                    existing.ProgramId != request.ProgramId ||
                    existing.SubjectId != request.SubjectId;

                if (contextChanged)
                {
                    throw new ConflictException("This syllabus has active teaching plans. Use Duplicate to create a new version instead of changing its academic context.");
                }

                if (targetStatus == "Draft")
                {
                    throw new ConflictException("Cannot revert a syllabus with active teaching plans back to Draft.");
                }

                var existingActiveChapters = existing.Chapters.Where(c => !c.IsDeleted).ToList();
                var incomingChapterIds = request.Chapters.Where(c => c.ChapterId.HasValue && c.ChapterId.Value > 0).Select(c => c.ChapterId!.Value).ToHashSet();
                if (existingActiveChapters.Any(c => !incomingChapterIds.Contains(c.ChapterId)))
                {
                    throw new ConflictException("This syllabus has active teaching plans. Locked chapters cannot be removed; use Duplicate to restructure.");
                }

                foreach (var ch in existingActiveChapters)
                {
                    var reqCh = request.Chapters.First(c => c.ChapterId == ch.ChapterId);
                    var existingTopicIds = ch.Topics.Where(t => !t.IsDeleted).Select(t => t.TopicId).ToList();
                    var incomingTopicIds = reqCh.Topics.Where(t => t.TopicId.HasValue && t.TopicId.Value > 0).Select(t => t.TopicId!.Value).ToHashSet();
                    if (existingTopicIds.Any(tid => !incomingTopicIds.Contains(tid)))
                    {
                        throw new ConflictException("This syllabus has active teaching plans. Existing topics cannot be deleted from locked chapters; use Duplicate to restructure.");
                    }
                }
            }
            else
            {
                var hierarchyCheck = await _repo.ValidateAcademicHierarchyAsync(
                    collegeId, request.CampusId, request.BoardId, request.AcademicYearId,
                    request.AcademicLevelId, request.GroupId, request.ProgramId, request.SubjectId);
                if (!hierarchyCheck.IsValid)
                {
                    throw new ValidationException(hierarchyCheck.ErrorMessage ?? "Invalid academic hierarchy context.");
                }
            }

            var version = ResolveVersion(request.Version, targetStatus);
            if (targetStatus == "Published")
            {
                var dup = await _repo.ExistsDuplicatePublishedAsync(
                    collegeId, request.CampusId, request.BoardId, request.AcademicYearId,
                    request.AcademicLevelId, request.GroupId, request.ProgramId, request.SubjectId,
                    version, syllabusId);
                if (dup)
                {
                    throw new ConflictException($"Another Published syllabus already exists for this Subject, Academic Level, Group, Program, and Version '{version}'.");
                }
            }

            existing.CampusId = request.CampusId;
            existing.BoardId = request.BoardId;
            existing.AcademicYearId = request.AcademicYearId;
            existing.AcademicLevelId = request.AcademicLevelId;
            existing.GroupId = request.GroupId;
            existing.ProgramId = request.ProgramId;
            existing.SubjectId = request.SubjectId;
            existing.Title = request.Title.Trim();
            existing.Version = version;
            existing.Description = TrimOrNull(request.Description);
            existing.TextbookReference = TrimOrNull(request.TextbookReference);
            existing.Status = targetStatus;
            existing.UpdatedBy = userId;

            var desiredChapters = BuildChapterEntities(request.Chapters, syllabusId);
            await _repo.UpdateSyllabusAsync(existing, desiredChapters);
            return await GetSyllabusByIdAsync(syllabusId, collegeId);
        }

        public async Task<SyllabusDetailDto> PublishSyllabusAsync(int syllabusId, int collegeId, int? userId)
        {
            return await UpdateSyllabusStatusAsync(syllabusId, collegeId, userId, new UpdateSyllabusStatusRequestDto { Status = "Published" });
        }

        public async Task<SyllabusDetailDto> UpdateSyllabusStatusAsync(int syllabusId, int collegeId, int? userId, UpdateSyllabusStatusRequestDto request)
        {
            await EnsureSyllabusTenantAccessAsync(syllabusId, collegeId);
            var existing = await _repo.GetSyllabusEntityForUpdateAsync(syllabusId, collegeId);
            if (existing == null)
            {
                throw new NotFoundException($"Syllabus #{syllabusId} not found.");
            }

            var targetStatus = NormalizeStatus(request.Status);
            if (targetStatus == "Draft")
            {
                var planCount = await _repo.CountActiveTeachingPlansForSyllabusAsync(syllabusId);
                if (planCount > 0)
                {
                    throw new ConflictException("Cannot change status to Draft because active teaching plans reference this syllabus.");
                }
            }

            if (targetStatus == "Published")
            {
                var activeChapters = existing.Chapters.Where(c => !c.IsDeleted).ToList();
                if (activeChapters.Count == 0)
                {
                    throw new ValidationException("Add at least one chapter before publishing the syllabus.");
                }
                if (string.IsNullOrWhiteSpace(existing.Version))
                {
                    throw new ValidationException("Version / Board Reference is required before publishing the syllabus.");
                }

                var dup = await _repo.ExistsDuplicatePublishedAsync(
                    collegeId, existing.CampusId, existing.BoardId, existing.AcademicYearId,
                    existing.AcademicLevelId, existing.GroupId, existing.ProgramId, existing.SubjectId,
                    existing.Version, syllabusId);
                if (dup)
                {
                    throw new ConflictException($"Another Published syllabus already exists for this Subject, Academic Level, Group, Program, and Version '{existing.Version}'.");
                }
            }

            existing.Status = targetStatus;
            existing.UpdatedBy = userId;
            await _repo.UpdateSyllabusEntityAsync(existing);
            return await GetSyllabusByIdAsync(syllabusId, collegeId);
        }

        public async Task<SyllabusDetailDto> DuplicateSyllabusAsync(int syllabusId, int collegeId, int? userId, DuplicateSyllabusRequestDto? request)
        {
            await EnsureSyllabusTenantAccessAsync(syllabusId, collegeId);
            var source = await _repo.GetSyllabusEntityForUpdateAsync(syllabusId, collegeId);
            if (source == null)
            {
                throw new NotFoundException($"Syllabus #{syllabusId} not found.");
            }

            var newTitle = !string.IsNullOrWhiteSpace(request?.Title)
                ? request.Title.Trim()
                : Truncate($"{source.Title} (Copy)", 200);
            var newVersion = !string.IsNullOrWhiteSpace(request?.Version)
                ? request.Version.Trim()
                : Truncate($"{source.Version}-copy", 60);

            var clone = new Syllabus
            {
                CollegeId = source.CollegeId,
                CampusId = source.CampusId,
                BoardId = source.BoardId,
                AcademicYearId = source.AcademicYearId,
                AcademicLevelId = source.AcademicLevelId,
                GroupId = source.GroupId,
                ProgramId = source.ProgramId,
                SubjectId = source.SubjectId,
                Title = newTitle,
                Version = newVersion,
                Description = source.Description,
                TextbookReference = source.TextbookReference,
                Status = "Draft",
                IsDeleted = false,
                CreatedBy = userId,
                UpdatedBy = userId
            };

            // Safely copy attached PDF bytes on disk if one exists
            if (!string.IsNullOrWhiteSpace(source.PdfFilePath))
            {
                var srcFull = ResolveSafePdfPath(source.PdfFilePath);
                if (File.Exists(srcFull))
                {
                    var tenantDir = Path.Combine(_pdfStorageRoot, collegeId.ToString());
                    Directory.CreateDirectory(tenantDir);
                    var destRel = Path.Combine(collegeId.ToString(), $"{Guid.NewGuid():N}.pdf");
                    var destFull = ResolveSafePdfPath(destRel);
                    File.Copy(srcFull, destFull, true);
                    clone.PdfFileName = source.PdfFileName;
                    clone.PdfFilePath = destRel;
                    clone.PdfFileSizeBytes = source.PdfFileSizeBytes;
                }
            }

            foreach (var srcCh in source.Chapters.Where(c => !c.IsDeleted).OrderBy(c => c.SequenceNo).ThenBy(c => c.ChapterId))
            {
                var clonedCh = new SyllabusChapter
                {
                    ChapterName = srcCh.ChapterName,
                    Description = srcCh.Description,
                    EstimatedPeriods = srcCh.EstimatedPeriods,
                    SequenceNo = srcCh.SequenceNo,
                    IsDeleted = false
                };

                foreach (var srcTopic in srcCh.Topics.Where(t => !t.IsDeleted).OrderBy(t => t.SequenceNo).ThenBy(t => t.TopicId))
                {
                    clonedCh.Topics.Add(new SyllabusTopic
                    {
                        TopicName = srcTopic.TopicName,
                        Description = srcTopic.Description,
                        SequenceNo = srcTopic.SequenceNo,
                        IsDeleted = false
                    });
                }

                clone.Chapters.Add(clonedCh);
            }

            var created = await _repo.CreateSyllabusAsync(clone);
            return await GetSyllabusByIdAsync(created.SyllabusId, collegeId);
        }

        public async Task DeleteSyllabusAsync(int syllabusId, int collegeId, int? userId)
        {
            await EnsureSyllabusTenantAccessAsync(syllabusId, collegeId);
            var existing = await _repo.GetSyllabusEntityForUpdateAsync(syllabusId, collegeId);
            if (existing == null)
            {
                throw new NotFoundException($"Syllabus #{syllabusId} not found.");
            }

            var planCount = await _repo.CountActiveTeachingPlansForSyllabusAsync(syllabusId);
            if (planCount > 0)
            {
                throw new ConflictException($"Cannot delete syllabus because {planCount} teaching plan(s) reference it.");
            }

            var pdfRelPath = existing.PdfFilePath;
            var deleted = await _repo.SoftDeleteSyllabusAsync(syllabusId, collegeId, userId);
            if (!deleted)
            {
                throw new NotFoundException($"Syllabus #{syllabusId} not found.");
            }

            DeletePhysicalPdfQuietly(pdfRelPath);
        }

        public async Task<SyllabusPdfUploadResponseDto> UploadSyllabusPdfAsync(int syllabusId, int collegeId, int? userId, IFormFile file)
        {
            await EnsureSyllabusTenantAccessAsync(syllabusId, collegeId);
            var existing = await _repo.GetSyllabusEntityForUpdateAsync(syllabusId, collegeId);
            if (existing == null)
            {
                throw new NotFoundException($"Syllabus #{syllabusId} not found.");
            }

            if (file == null || file.Length <= 0)
            {
                throw new ValidationException("Please select a valid PDF file to upload.");
            }

            if (file.Length > MaxPdfSizeBytes)
            {
                throw new ValidationException("Syllabus PDF size must not exceed 10 MB.");
            }

            var safeName = Path.GetFileName(file.FileName ?? string.Empty);
            if (!string.Equals(Path.GetExtension(safeName), ".pdf", StringComparison.OrdinalIgnoreCase))
            {
                throw new ValidationException("Only .pdf files are allowed for official syllabus upload.");
            }

            if (!string.IsNullOrWhiteSpace(file.ContentType) &&
                !file.ContentType.Contains("pdf", StringComparison.OrdinalIgnoreCase))
            {
                throw new ValidationException("Uploaded file must have a valid PDF content type (application/pdf).");
            }

            using var ms = new MemoryStream();
            await file.CopyToAsync(ms);
            var bytes = ms.ToArray();

            // Verify %PDF- file magic signature
            if (bytes.Length < 5 || Encoding.ASCII.GetString(bytes, 0, 5) != "%PDF-")
            {
                throw new ValidationException("The uploaded file is not a valid PDF document.");
            }

            var tenantDir = Path.Combine(_pdfStorageRoot, collegeId.ToString());
            Directory.CreateDirectory(tenantDir);

            var relPath = Path.Combine(collegeId.ToString(), $"{Guid.NewGuid():N}.pdf");
            var fullPath = ResolveSafePdfPath(relPath);
            await File.WriteAllBytesAsync(fullPath, bytes);

            var oldPath = existing.PdfFilePath;
            existing.PdfFileName = Truncate(safeName, 255);
            existing.PdfFilePath = relPath;
            existing.PdfFileSizeBytes = bytes.LongLength;
            existing.UpdatedBy = userId;

            await _repo.UpdateSyllabusEntityAsync(existing);
            DeletePhysicalPdfQuietly(oldPath);

            return new SyllabusPdfUploadResponseDto
            {
                SyllabusId = existing.SyllabusId,
                PdfFileName = existing.PdfFileName,
                PdfFileSizeBytes = existing.PdfFileSizeBytes ?? bytes.LongLength,
                PdfDownloadUrl = $"/api/v1/syllabus/{existing.SyllabusId}/pdf"
            };
        }

        public async Task<(byte[] Content, string FileName)> DownloadSyllabusPdfAsync(int syllabusId, int collegeId)
        {
            await EnsureSyllabusTenantAccessAsync(syllabusId, collegeId);
            var existing = await _repo.GetSyllabusEntityForUpdateAsync(syllabusId, collegeId);
            if (existing == null)
            {
                throw new NotFoundException($"Syllabus #{syllabusId} not found.");
            }

            if (string.IsNullOrWhiteSpace(existing.PdfFilePath))
            {
                throw new NotFoundException("No official PDF has been uploaded for this syllabus.");
            }

            var fullPath = ResolveSafePdfPath(existing.PdfFilePath);
            if (!File.Exists(fullPath))
            {
                throw new NotFoundException("The syllabus PDF file could not be located on the server.");
            }

            var bytes = await File.ReadAllBytesAsync(fullPath);
            var fileName = string.IsNullOrWhiteSpace(existing.PdfFileName) ? $"syllabus-{syllabusId}.pdf" : existing.PdfFileName;
            return (bytes, fileName);
        }

        public async Task DeleteSyllabusPdfAsync(int syllabusId, int collegeId, int? userId)
        {
            await EnsureSyllabusTenantAccessAsync(syllabusId, collegeId);
            var existing = await _repo.GetSyllabusEntityForUpdateAsync(syllabusId, collegeId);
            if (existing == null)
            {
                throw new NotFoundException($"Syllabus #{syllabusId} not found.");
            }

            var oldPath = existing.PdfFilePath;
            existing.PdfFileName = null;
            existing.PdfFilePath = null;
            existing.PdfFileSizeBytes = null;
            existing.UpdatedBy = userId;

            await _repo.UpdateSyllabusEntityAsync(existing);
            DeletePhysicalPdfQuietly(oldPath);
        }

        public Task<TeachingPlanPagedResponseDto> GetTeachingPlansAsync(int collegeId, TeachingPlanFilterDto filter)
            => _repo.GetTeachingPlansAsync(collegeId, filter);

        public async Task<TeachingPlanItemDto> GetTeachingPlanByIdAsync(int teachingPlanId, int collegeId)
        {
            await EnsureTeachingPlanTenantAccessAsync(teachingPlanId, collegeId);
            var detail = await _repo.GetTeachingPlanDetailByIdAsync(teachingPlanId, collegeId);
            if (detail == null)
            {
                throw new NotFoundException($"Teaching plan #{teachingPlanId} not found.");
            }
            return detail;
        }

        public async Task<TeachingPlanItemDto> CreateTeachingPlanAsync(int collegeId, int? userId, SaveTeachingPlanRequestDto request)
        {
            ValidateTeachingPlanDates(request.PlannedStartDate, request.PlannedCompletionDate, request.EstimatedPeriods);

            await EnsureSyllabusTenantAccessAsync(request.SyllabusId, collegeId);
            var ctx = await _repo.ValidateTeachingPlanContextAsync(
                collegeId, request.SyllabusId, request.ChapterId, request.SectionId, request.FacultyStaffId);
            if (!ctx.IsValid)
            {
                throw new ValidationException(ctx.ErrorMessage ?? "Invalid teaching plan context.");
            }

            var dup = await _repo.ExistsDuplicateTeachingPlanAsync(request.SyllabusId, request.ChapterId, request.SectionId);
            if (dup)
            {
                throw new ConflictException("A teaching plan already exists for this Syllabus, Chapter, and Section.");
            }

            var syllabus = await _repo.GetSyllabusDetailByIdAsync(request.SyllabusId, collegeId)
                ?? throw new NotFoundException($"Syllabus #{request.SyllabusId} not found.");

            var plan = new SyllabusTeachingPlan
            {
                CollegeId = collegeId,
                CampusId = syllabus.CampusId,
                SyllabusId = request.SyllabusId,
                ChapterId = request.ChapterId,
                SectionId = request.SectionId,
                FacultyStaffId = request.FacultyStaffId,
                PlannedStartDate = request.PlannedStartDate.Date,
                PlannedCompletionDate = request.PlannedCompletionDate.Date,
                EstimatedPeriods = request.EstimatedPeriods,
                Remarks = TrimOrNull(request.Remarks),
                ProgressPercentage = 0,
                Status = "Not Started",
                ChapterCompleted = false,
                IsDeleted = false,
                CreatedBy = userId,
                UpdatedBy = userId
            };

            var created = await _repo.CreateTeachingPlanAsync(plan);
            return await GetTeachingPlanByIdAsync(created.TeachingPlanId, collegeId);
        }

        public async Task<TeachingPlanItemDto> UpdateTeachingPlanAsync(int teachingPlanId, int collegeId, int? userId, SaveTeachingPlanRequestDto request)
        {
            await EnsureTeachingPlanTenantAccessAsync(teachingPlanId, collegeId);
            var existing = await _repo.GetTeachingPlanEntityAsync(teachingPlanId, collegeId);
            if (existing == null)
            {
                throw new NotFoundException($"Teaching plan #{teachingPlanId} not found.");
            }

            ValidateTeachingPlanDates(request.PlannedStartDate, request.PlannedCompletionDate, request.EstimatedPeriods);
            await EnsureSyllabusTenantAccessAsync(request.SyllabusId, collegeId);

            bool chapterChanged = existing.SyllabusId != request.SyllabusId || existing.ChapterId != request.ChapterId;
            if (chapterChanged && (existing.ProgressPercentage > 0 || existing.TopicProgressItems.Any(t => t.IsCompleted)))
            {
                throw new ConflictException("Cannot change Syllabus or Chapter once teaching progress has been recorded.");
            }

            var ctx = await _repo.ValidateTeachingPlanContextAsync(
                collegeId, request.SyllabusId, request.ChapterId, request.SectionId, request.FacultyStaffId);
            if (!ctx.IsValid)
            {
                throw new ValidationException(ctx.ErrorMessage ?? "Invalid teaching plan context.");
            }

            var dup = await _repo.ExistsDuplicateTeachingPlanAsync(
                request.SyllabusId, request.ChapterId, request.SectionId, teachingPlanId);
            if (dup)
            {
                throw new ConflictException("Another teaching plan already exists for this Syllabus, Chapter, and Section.");
            }

            var syllabus = await _repo.GetSyllabusDetailByIdAsync(request.SyllabusId, collegeId)
                ?? throw new NotFoundException($"Syllabus #{request.SyllabusId} not found.");

            existing.CampusId = syllabus.CampusId;
            existing.SyllabusId = request.SyllabusId;
            existing.ChapterId = request.ChapterId;
            existing.SectionId = request.SectionId;
            existing.FacultyStaffId = request.FacultyStaffId;
            existing.PlannedStartDate = request.PlannedStartDate.Date;
            existing.PlannedCompletionDate = request.PlannedCompletionDate.Date;
            existing.EstimatedPeriods = request.EstimatedPeriods;
            existing.Remarks = TrimOrNull(request.Remarks);
            existing.UpdatedBy = userId;

            await _repo.UpdateTeachingPlanAsync(existing);
            return await GetTeachingPlanByIdAsync(teachingPlanId, collegeId);
        }

        public async Task DeleteTeachingPlanAsync(int teachingPlanId, int collegeId, int? userId)
        {
            await EnsureTeachingPlanTenantAccessAsync(teachingPlanId, collegeId);
            var ok = await _repo.SoftDeleteTeachingPlanAsync(teachingPlanId, collegeId, userId);
            if (!ok)
            {
                throw new NotFoundException($"Teaching plan #{teachingPlanId} not found.");
            }
        }

        public Task<ProgressTrackingPagedResponseDto> GetProgressTrackingAsync(int collegeId, TeachingPlanFilterDto filter)
            => _repo.GetProgressTrackingAsync(collegeId, filter);

        public async Task<TeachingPlanItemDto> UpdateTeachingProgressAsync(
            int teachingPlanId, int collegeId, int? userId, UpdateTeachingProgressRequestDto request)
        {
            await EnsureTeachingPlanTenantAccessAsync(teachingPlanId, collegeId);
            var existing = await _repo.GetTeachingPlanEntityAsync(teachingPlanId, collegeId);
            if (existing == null)
            {
                throw new NotFoundException($"Teaching plan #{teachingPlanId} not found.");
            }

            if (request.ActualPeriods.HasValue && request.ActualPeriods.Value < 0)
            {
                throw new ValidationException("Actual teaching periods cannot be negative.");
            }

            existing.ChapterCompleted = request.ChapterCompleted;
            existing.ActualPeriods = request.ActualPeriods;
            existing.ActualCompletionDate = request.ActualCompletionDate?.Date;
            existing.TeachingRemarks = TrimOrNull(request.TeachingRemarks);

            var topicIds = request.CompletedTopicIds?.Distinct().ToList() ?? new List<int>();
            await _repo.SaveTopicProgressAsync(existing, topicIds, userId);
            return await GetTeachingPlanByIdAsync(teachingPlanId, collegeId);
        }

        private async Task EnsureSyllabusTenantAccessAsync(int syllabusId, int collegeId)
        {
            var ownerCollegeId = await _repo.GetSyllabusCollegeIdAsync(syllabusId);
            if (!ownerCollegeId.HasValue)
            {
                throw new NotFoundException($"Syllabus #{syllabusId} not found.");
            }
            if (ownerCollegeId.Value != collegeId)
            {
                _logger.LogWarning("IDOR blocked: CollegeId {CollegeId} attempted to access Syllabus #{SyllabusId} owned by CollegeId {OwnerCollegeId}",
                    collegeId, syllabusId, ownerCollegeId.Value);
                throw new ForbiddenException("Access denied: You do not have permission to view or modify syllabi of another college.");
            }
        }

        private async Task EnsureTeachingPlanTenantAccessAsync(int teachingPlanId, int collegeId)
        {
            var ownerCollegeId = await _repo.GetTeachingPlanCollegeIdAsync(teachingPlanId);
            if (!ownerCollegeId.HasValue)
            {
                throw new NotFoundException($"Teaching plan #{teachingPlanId} not found.");
            }
            if (ownerCollegeId.Value != collegeId)
            {
                _logger.LogWarning("IDOR blocked: CollegeId {CollegeId} attempted to access TeachingPlan #{PlanId} owned by CollegeId {OwnerCollegeId}",
                    collegeId, teachingPlanId, ownerCollegeId.Value);
                throw new ForbiddenException("Access denied: You do not have permission to view or modify teaching plans of another college.");
            }
        }

        private static string NormalizeStatus(string? status)
        {
            var normalized = string.IsNullOrWhiteSpace(status) ? "Draft" : status.Trim();
            if (!AllowedStatuses.Contains(normalized))
            {
                throw new ValidationException("Status must be Draft, Published, or Inactive.");
            }
            return char.ToUpperInvariant(normalized[0]) + normalized[1..].ToLowerInvariant();
        }

        private static void ValidateSyllabusRequest(SaveSyllabusRequestDto request, string targetStatus)
        {
            if (string.IsNullOrWhiteSpace(request.Title))
            {
                throw new ValidationException("Syllabus title is required.");
            }

            if (targetStatus == "Published")
            {
                if (string.IsNullOrWhiteSpace(request.Version))
                {
                    throw new ValidationException("Version / Board Reference is required to publish a syllabus.");
                }
                if (request.Chapters == null || request.Chapters.Count == 0)
                {
                    throw new ValidationException("Add at least one chapter before publishing the syllabus.");
                }
            }

            if (request.Chapters != null)
            {
                foreach (var ch in request.Chapters)
                {
                    if (string.IsNullOrWhiteSpace(ch.ChapterName))
                    {
                        throw new ValidationException("Every chapter must have a Chapter / Unit Name.");
                    }
                    if (ch.EstimatedPeriods < 0)
                    {
                        throw new ValidationException($"Estimated periods for chapter '{ch.ChapterName}' must be zero or greater.");
                    }
                    if (ch.Topics != null)
                    {
                        foreach (var topic in ch.Topics)
                        {
                            if (string.IsNullOrWhiteSpace(topic.TopicName))
                            {
                                throw new ValidationException($"Every topic in chapter '{ch.ChapterName}' must have a Topic Name.");
                            }
                        }
                    }
                }
            }
        }

        private static void ValidateTeachingPlanDates(DateTime start, DateTime completion, int estimatedPeriods)
        {
            if (completion.Date < start.Date)
            {
                throw new ValidationException("Planned Completion Date cannot be earlier than Planned Start Date.");
            }
            if (estimatedPeriods < 0)
            {
                throw new ValidationException("Estimated periods must be zero or greater.");
            }
        }

        private static List<SyllabusChapter> BuildChapterEntities(List<SaveSyllabusChapterDto>? chapters, int syllabusId)
        {
            var result = new List<SyllabusChapter>();
            if (chapters == null) return result;

            int chSeq = 1;
            foreach (var dto in chapters)
            {
                var ch = new SyllabusChapter
                {
                    ChapterId = dto.ChapterId ?? 0,
                    SyllabusId = syllabusId,
                    ChapterName = dto.ChapterName.Trim(),
                    Description = TrimOrNull(dto.Description),
                    EstimatedPeriods = dto.EstimatedPeriods,
                    SequenceNo = dto.SequenceNo.HasValue && dto.SequenceNo.Value > 0 ? dto.SequenceNo.Value : chSeq,
                    IsDeleted = false
                };

                int tSeq = 1;
                if (dto.Topics != null)
                {
                    foreach (var tDto in dto.Topics)
                    {
                        ch.Topics.Add(new SyllabusTopic
                        {
                            TopicId = tDto.TopicId ?? 0,
                            ChapterId = ch.ChapterId,
                            SyllabusId = syllabusId,
                            TopicName = tDto.TopicName.Trim(),
                            Description = TrimOrNull(tDto.Description),
                            SequenceNo = tDto.SequenceNo.HasValue && tDto.SequenceNo.Value > 0 ? tDto.SequenceNo.Value : tSeq,
                            IsDeleted = false
                        });
                        tSeq++;
                    }
                }

                result.Add(ch);
                chSeq++;
            }
            return result;
        }

        private static string ResolveVersion(string? version, string status)
        {
            if (!string.IsNullOrWhiteSpace(version))
            {
                return version.Trim();
            }
            return status == "Published" ? string.Empty : "Draft";
        }

        private static string? TrimOrNull(string? value)
            => string.IsNullOrWhiteSpace(value) ? null : value.Trim();

        private static string Truncate(string value, int maxLen)
            => value.Length <= maxLen ? value : value[..maxLen];

        private string ResolveSafePdfPath(string relativePath)
        {
            var full = Path.GetFullPath(Path.Combine(_pdfStorageRoot, relativePath));
            if (!full.StartsWith(_pdfStorageRoot, StringComparison.OrdinalIgnoreCase))
            {
                throw new ForbiddenException("Invalid file storage path.");
            }
            return full;
        }

        private void DeletePhysicalPdfQuietly(string? relativePath)
        {
            if (string.IsNullOrWhiteSpace(relativePath)) return;
            try
            {
                var full = ResolveSafePdfPath(relativePath);
                if (File.Exists(full))
                {
                    File.Delete(full);
                }
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "Could not delete syllabus PDF at {Path}", relativePath);
            }
        }
    }
}
