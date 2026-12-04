using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using CollegeManagement.API.DTOs.Examination;
using CollegeManagement.API.Exceptions;
using CollegeManagement.API.Models.Examinations;
using CollegeManagement.API.Repositories.Interfaces;
using CollegeManagement.API.Services.Interfaces;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Logging;

namespace CollegeManagement.API.Services.Implementations
{
    public class PreviousYearPaperService : IPreviousYearPaperService
    {
        public const long MaxPdfSizeBytes = 20L * 1024 * 1024; // 20 MB per file

        private readonly IPreviousYearPaperRepository _repo;
        private readonly IAuditLoggingService _auditLoggingService;
        private readonly string _storageRoot;
        private readonly ILogger<PreviousYearPaperService> _logger;

        public PreviousYearPaperService(
            IPreviousYearPaperRepository repo,
            IAuditLoggingService auditLoggingService,
            IWebHostEnvironment env,
            ILogger<PreviousYearPaperService> logger)
        {
            _repo = repo;
            _auditLoggingService = auditLoggingService;
            _logger = logger;
            _storageRoot = Path.GetFullPath(Path.Combine(env.ContentRootPath, "App_Data", "PrivateStorage", "PreviousYearPapers"));
            if (!Directory.Exists(_storageRoot))
            {
                Directory.CreateDirectory(_storageRoot);
            }
        }

        public async Task<List<PreviousYearPaperRecordDto>> GetPapersAsync(int collegeId, PreviousYearPaperFilterDto filter)
        {
            var entities = await _repo.GetPapersAsync(collegeId, filter);
            return entities.Select(MapToRecordDto).ToList();
        }

        public async Task<PreviousYearPaperRecordDto> GetPaperByIdAsync(int paperRecordId, int collegeId)
        {
            var entity = await _repo.GetPaperByIdAsync(paperRecordId, collegeId);
            if (entity == null)
            {
                throw new NotFoundException($"Previous year paper record #{paperRecordId} was not found.");
            }
            return MapToRecordDto(entity);
        }

        public async Task<PreviousYearPaperUploadResponseDto> CreatePaperAsync(
            int collegeId,
            int? userId,
            PreviousYearPaperUploadFormDto form,
            IReadOnlyList<IFormFile> files)
        {
            ValidateFormMetadata(form, requireAtLeastOneFile: true, filesCount: files.Count, retainedCount: 0);

            var validatedFiles = await ValidateAndReadPdfFilesAsync(files);
            var writtenPaths = new List<string>();

            try
            {
                var now = DateTime.UtcNow;
                var resolved = await ResolveMetadataAsync(collegeId, form);

                var paper = new PreviousYearPaper
                {
                    CollegeId = collegeId,
                    CampusId = resolved.CampusId,
                    BoardId = resolved.BoardId,
                    AcademicYearId = resolved.AcademicYearId,
                    AcademicYearName = resolved.AcademicYearName,
                    ExamCategory = resolved.ExamCategory,
                    ExamCategoryType = resolved.ExamCategoryType,
                    ExaminationYear = form.ExaminationYear,
                    ExaminationName = resolved.ExaminationName,
                    ExaminationCode = Truncate(form.ExaminationCode, 50),
                    GroupId = resolved.GroupId,
                    GroupName = resolved.GroupName,
                    SubjectId = resolved.SubjectId,
                    SubjectName = resolved.SubjectName,
                    SubjectCode = resolved.SubjectCode,
                    BaseFileName = resolved.BaseFileName,
                    UploadStatus = validatedFiles.Count > 0 ? "Uploaded" : "Not Uploaded",
                    LastUploadedAt = now,
                    CreatedByUserId = userId,
                    UpdatedByUserId = userId,
                    CreatedAt = now,
                    UpdatedAt = now,
                    IsDeleted = false
                };

                var fileEntities = new List<PreviousYearPaperFile>();
                var batchGuid = Guid.NewGuid().ToString("N");
                var tenantDir = Path.Combine(_storageRoot, collegeId.ToString(), batchGuid);
                Directory.CreateDirectory(tenantDir);

                for (int i = 0; i < validatedFiles.Count; i++)
                {
                    var vf = validatedFiles[i];
                    var resolvedFileName = BuildSequentialPaperFilename(resolved.BaseFileName, i, validatedFiles.Count, vf.OriginalName);
                    var relPath = Path.Combine(collegeId.ToString(), batchGuid, $"{Guid.NewGuid():N}.pdf");
                    var fullPath = ResolveSafePath(relPath);
                    await File.WriteAllBytesAsync(fullPath, vf.Bytes);
                    writtenPaths.Add(fullPath);

                    fileEntities.Add(new PreviousYearPaperFile
                    {
                        CollegeId = collegeId,
                        FileName = Truncate(resolvedFileName, 255)!,
                        OriginalName = Truncate(vf.OriginalName, 255)!,
                        StoredRelativePath = relPath,
                        MimeType = vf.MimeType,
                        FileSizeBytes = vf.Bytes.LongLength,
                        Sha256Hash = vf.Sha256,
                        DisplayOrder = i,
                        UploadedByUserId = userId,
                        UploadedAt = now,
                        IsDeleted = false
                    });
                }

                var created = await _repo.CreatePaperAsync(paper, resolved.Programs, resolved.Levels, fileEntities);
                var dto = MapToRecordDto(created);

                await LogAuditSafeAsync(
                    "Upload Previous Year Exam Paper",
                    $"{dto.ExaminationName} ({dto.ExaminationYear})",
                    $"Uploaded {dto.Files.Count} PDF paper(s) under category '{dto.ExamCategory}' for College #{collegeId}.");

                return new PreviousYearPaperUploadResponseDto
                {
                    Record = dto,
                    UploadedFiles = dto.Files,
                    FailedFiles = new List<string>(),
                    Message = $"Uploaded {dto.Files.Count} question paper(s) successfully."
                };
            }
            catch
            {
                CleanupFilesQuietly(writtenPaths);
                throw;
            }
        }

        public async Task<PreviousYearPaperUploadResponseDto> UpdatePaperAsync(
            int paperRecordId,
            int collegeId,
            int? userId,
            PreviousYearPaperUploadFormDto form,
            IReadOnlyList<IFormFile> files)
        {
            var existing = await _repo.GetPaperByIdAsync(paperRecordId, collegeId);
            if (existing == null)
            {
                throw new NotFoundException($"Previous year paper record #{paperRecordId} was not found.");
            }

            var existingActiveIds = existing.Files.Where(f => !f.IsDeleted).Select(f => f.FileId).ToList();
            List<int>? retainedIds = form.RetainedFileIds;
            int retainedCount = retainedIds == null
                ? existingActiveIds.Count
                : existingActiveIds.Count(id => retainedIds.Contains(id));

            ValidateFormMetadata(form, requireAtLeastOneFile: true, filesCount: files.Count, retainedCount: retainedCount);

            var validatedNewFiles = files.Count > 0
                ? await ValidateAndReadPdfFilesAsync(files)
                : new List<ValidatedPdfFile>();

            var writtenPaths = new List<string>();
            try
            {
                var now = DateTime.UtcNow;
                var resolved = await ResolveMetadataAsync(collegeId, form);

                existing.CampusId = resolved.CampusId;
                existing.BoardId = resolved.BoardId;
                existing.AcademicYearId = resolved.AcademicYearId;
                existing.AcademicYearName = resolved.AcademicYearName;
                existing.ExamCategory = resolved.ExamCategory;
                existing.ExamCategoryType = resolved.ExamCategoryType;
                existing.ExaminationYear = form.ExaminationYear;
                existing.ExaminationName = resolved.ExaminationName;
                existing.ExaminationCode = Truncate(form.ExaminationCode, 50) ?? existing.ExaminationCode;
                existing.GroupId = resolved.GroupId;
                existing.GroupName = resolved.GroupName;
                existing.SubjectId = resolved.SubjectId;
                existing.SubjectName = resolved.SubjectName;
                existing.SubjectCode = resolved.SubjectCode;
                existing.BaseFileName = resolved.BaseFileName;
                existing.UpdatedByUserId = userId;
                existing.UpdatedAt = now;
                if (validatedNewFiles.Count > 0)
                {
                    existing.LastUploadedAt = now;
                }

                var newFileEntities = new List<PreviousYearPaperFile>();
                if (validatedNewFiles.Count > 0)
                {
                    var batchGuid = Guid.NewGuid().ToString("N");
                    var tenantDir = Path.Combine(_storageRoot, collegeId.ToString(), batchGuid);
                    Directory.CreateDirectory(tenantDir);

                    var existingNames = new HashSet<string>(
                        existing.Files
                            .Where(f => !f.IsDeleted && (retainedIds == null || retainedIds.Contains(f.FileId)))
                            .Select(f => f.FileName),
                        StringComparer.OrdinalIgnoreCase);

                    int totalEffective = retainedCount + validatedNewFiles.Count;
                    for (int i = 0; i < validatedNewFiles.Count; i++)
                    {
                        var vf = validatedNewFiles[i];
                        var candidateName = BuildSequentialPaperFilename(
                            resolved.BaseFileName,
                            retainedCount + i,
                            totalEffective,
                            vf.OriginalName);

                        int collisionSuffix = retainedCount + i + 1;
                        while (existingNames.Contains(candidateName))
                        {
                            candidateName = BuildSequentialPaperFilename(
                                resolved.BaseFileName,
                                collisionSuffix++,
                                Math.Max(2, totalEffective),
                                vf.OriginalName);
                        }
                        existingNames.Add(candidateName);

                        var relPath = Path.Combine(collegeId.ToString(), batchGuid, $"{Guid.NewGuid():N}.pdf");
                        var fullPath = ResolveSafePath(relPath);
                        await File.WriteAllBytesAsync(fullPath, vf.Bytes);
                        writtenPaths.Add(fullPath);

                        newFileEntities.Add(new PreviousYearPaperFile
                        {
                            CollegeId = collegeId,
                            FileName = Truncate(candidateName, 255)!,
                            OriginalName = Truncate(vf.OriginalName, 255)!,
                            StoredRelativePath = relPath,
                            MimeType = vf.MimeType,
                            FileSizeBytes = vf.Bytes.LongLength,
                            Sha256Hash = vf.Sha256,
                            UploadedByUserId = userId,
                            UploadedAt = now,
                            IsDeleted = false
                        });
                    }
                }

                var (updated, removedRelPaths) = await _repo.UpdatePaperWithRemovedPathsAsync(
                    existing,
                    resolved.Programs,
                    resolved.Levels,
                    retainedIds,
                    newFileEntities);

                foreach (var rel in removedRelPaths)
                {
                    DeleteRelativeFileQuietly(rel);
                }

                var dto = MapToRecordDto(updated);

                await LogAuditSafeAsync(
                    "Update Previous Year Exam Paper",
                    $"{dto.ExaminationName} ({dto.ExaminationYear})",
                    $"Updated paper record #{dto.PaperRecordId}. Total active files: {dto.Files.Count}.");

                return new PreviousYearPaperUploadResponseDto
                {
                    Record = dto,
                    UploadedFiles = dto.Files,
                    FailedFiles = new List<string>(),
                    Message = "Question paper details updated successfully."
                };
            }
            catch
            {
                CleanupFilesQuietly(writtenPaths);
                throw;
            }
        }

        public async Task<PreviousYearPaperFileDto> ReplaceFileAsync(
            int fileId,
            int collegeId,
            int? userId,
            IFormFile newFile)
        {
            if (newFile == null)
            {
                throw new ValidationException("Please select a valid PDF file to replace the existing paper.");
            }

            var existingFile = await _repo.GetFileByIdAsync(fileId, collegeId);
            if (existingFile == null)
            {
                throw new NotFoundException($"Question paper file #{fileId} was not found.");
            }

            var validatedList = await ValidateAndReadPdfFilesAsync(new[] { newFile });
            var vf = validatedList[0];

            var batchGuid = Guid.NewGuid().ToString("N");
            var tenantDir = Path.Combine(_storageRoot, collegeId.ToString(), batchGuid);
            Directory.CreateDirectory(tenantDir);

            var relPath = Path.Combine(collegeId.ToString(), batchGuid, $"{Guid.NewGuid():N}.pdf");
            var fullPath = ResolveSafePath(relPath);
            var oldRelPath = existingFile.StoredRelativePath;

            await File.WriteAllBytesAsync(fullPath, vf.Bytes);

            try
            {
                var updated = await _repo.ReplaceFileAsync(
                    existingFile,
                    relPath,
                    Truncate(vf.OriginalName, 255)!,
                    vf.MimeType,
                    vf.Bytes.LongLength,
                    vf.Sha256,
                    userId);

                DeleteRelativeFileQuietly(oldRelPath);

                await LogAuditSafeAsync(
                    "Replace Previous Year Exam Paper File",
                    updated.FileName,
                    $"Replaced PDF content for File #{updated.FileId} (Record #{updated.PaperRecordId}).");

                return MapToFileDto(updated);
            }
            catch
            {
                CleanupFilesQuietly(new[] { fullPath });
                throw;
            }
        }

        public async Task<(byte[] Content, string FileName, string MimeType)> GetFileStreamAsync(int fileId, int collegeId)
        {
            var file = await _repo.GetFileByIdAsync(fileId, collegeId);
            if (file == null)
            {
                // Fallback if caller passed PaperRecordId instead of FileId
                file = await _repo.GetFirstActiveFileByPaperIdAsync(fileId, collegeId);
            }

            if (file == null)
            {
                throw new NotFoundException($"Question paper file #{fileId} was not found.");
            }

            var fullPath = ResolveSafePath(file.StoredRelativePath);
            if (!File.Exists(fullPath))
            {
                throw new NotFoundException("The question paper PDF file could not be located on server storage.");
            }

            var bytes = await File.ReadAllBytesAsync(fullPath);
            var safeFileName = string.IsNullOrWhiteSpace(file.FileName) ? $"paper-{file.FileId}.pdf" : file.FileName;
            var mime = string.IsNullOrWhiteSpace(file.MimeType) ? "application/pdf" : file.MimeType;
            return (bytes, safeFileName, mime);
        }

        public async Task DeleteFileAsync(int fileId, int collegeId, int? userId)
        {
            var (deleted, parentDeleted, removedPath) = await _repo.SoftDeleteFileAsync(fileId, collegeId, userId);
            if (!deleted)
            {
                throw new NotFoundException($"Question paper file #{fileId} was not found.");
            }

            if (!string.IsNullOrWhiteSpace(removedPath))
            {
                DeleteRelativeFileQuietly(removedPath);
            }

            await LogAuditSafeAsync(
                "Delete Previous Year Exam Paper File",
                $"File #{fileId}",
                parentDeleted
                    ? $"Deleted File #{fileId} and archived empty parent paper record."
                    : $"Deleted File #{fileId}.");
        }

        public async Task DeletePaperAsync(int paperRecordId, int collegeId, int? userId)
        {
            var (deleted, removedPaths) = await _repo.SoftDeletePaperAsync(paperRecordId, collegeId, userId);
            if (!deleted)
            {
                throw new NotFoundException($"Previous year paper record #{paperRecordId} was not found.");
            }

            foreach (var rel in removedPaths)
            {
                DeleteRelativeFileQuietly(rel);
            }

            await LogAuditSafeAsync(
                "Delete Previous Year Exam Paper Record",
                $"Paper #{paperRecordId}",
                $"Deleted previous year paper record #{paperRecordId} and {removedPaths.Count} associated file(s).");
        }

        private sealed class ValidatedPdfFile
        {
            public string OriginalName { get; init; } = string.Empty;
            public string MimeType { get; init; } = "application/pdf";
            public byte[] Bytes { get; init; } = Array.Empty<byte>();
            public string Sha256 { get; init; } = string.Empty;
        }

        private sealed class ResolvedPaperMetadata
        {
            public int? CampusId { get; init; }
            public int? BoardId { get; init; }
            public int? AcademicYearId { get; init; }
            public string AcademicYearName { get; init; } = "—";
            public string ExamCategory { get; init; } = string.Empty;
            public string ExamCategoryType { get; init; } = string.Empty;
            public string ExaminationName { get; init; } = string.Empty;
            public int? GroupId { get; init; }
            public string GroupName { get; init; } = string.Empty;
            public int? SubjectId { get; init; }
            public string SubjectName { get; init; } = "—";
            public string SubjectCode { get; init; } = string.Empty;
            public string BaseFileName { get; init; } = string.Empty;
            public List<PreviousYearPaperProgram> Programs { get; init; } = new();
            public List<PreviousYearPaperAcademicLevel> Levels { get; init; } = new();
        }

        private static void ValidateFormMetadata(
            PreviousYearPaperUploadFormDto form,
            bool requireAtLeastOneFile,
            int filesCount,
            int retainedCount)
        {
            if (string.IsNullOrWhiteSpace(form.ExamCategory))
            {
                throw new ValidationException("Exam Category is required.");
            }

            int maxYear = DateTime.UtcNow.Year;
            if (form.ExaminationYear < 1950 || form.ExaminationYear > maxYear)
            {
                throw new ValidationException($"Examination Year must be between 1950 and {maxYear}.");
            }

            if (string.IsNullOrWhiteSpace(form.ExaminationName))
            {
                throw new ValidationException("Examination name is required.");
            }

            bool isCompetitive = string.Equals(form.ExamCategory.Trim(), "Competitive", StringComparison.OrdinalIgnoreCase)
                || string.Equals((form.ExamCategoryType ?? string.Empty).Trim(), "Competitive", StringComparison.OrdinalIgnoreCase);

            if (!isCompetitive && (!form.SubjectId.HasValue || form.SubjectId.Value <= 0))
            {
                throw new ValidationException("Subject is required for non-competitive examinations.");
            }

            if (string.IsNullOrWhiteSpace(form.FileName))
            {
                throw new ValidationException("File Name is required.");
            }

            if (requireAtLeastOneFile && filesCount + retainedCount <= 0)
            {
                throw new ValidationException("Select at least one PDF question paper file.");
            }
        }

        private async Task<List<ValidatedPdfFile>> ValidateAndReadPdfFilesAsync(IReadOnlyList<IFormFile> files)
        {
            if (files == null || files.Count == 0)
            {
                throw new ValidationException("Select at least one PDF question paper file.");
            }

            var results = new List<ValidatedPdfFile>(files.Count);
            foreach (var file in files)
            {
                if (file == null || file.Length <= 0)
                {
                    throw new ValidationException("Uploaded question paper file cannot be empty.");
                }

                if (file.Length > MaxPdfSizeBytes)
                {
                    throw new ValidationException($"\"{file.FileName}\" exceeds the 20 MB maximum file size.");
                }

                var safeOriginalName = Path.GetFileName(file.FileName ?? string.Empty);
                if (!string.Equals(Path.GetExtension(safeOriginalName), ".pdf", StringComparison.OrdinalIgnoreCase))
                {
                    throw new ValidationException($"\"{safeOriginalName}\" is not a valid PDF file. Only PDF format is allowed.");
                }

                if (!string.IsNullOrWhiteSpace(file.ContentType) &&
                    !file.ContentType.Contains("pdf", StringComparison.OrdinalIgnoreCase))
                {
                    throw new ValidationException($"\"{safeOriginalName}\" must have a valid PDF content type (application/pdf).");
                }

                using var ms = new MemoryStream();
                await file.CopyToAsync(ms);
                var bytes = ms.ToArray();

                // Verify %PDF- header signature
                if (bytes.Length < 5 || Encoding.ASCII.GetString(bytes, 0, 5) != "%PDF-")
                {
                    throw new ValidationException($"\"{safeOriginalName}\" is not a valid PDF document.");
                }

                var hash = Convert.ToHexString(SHA256.HashData(bytes)).ToLowerInvariant();
                results.Add(new ValidatedPdfFile
                {
                    OriginalName = safeOriginalName,
                    MimeType = "application/pdf",
                    Bytes = bytes,
                    Sha256 = hash
                });
            }

            return results;
        }

        private async Task<ResolvedPaperMetadata> ResolveMetadataAsync(int collegeId, PreviousYearPaperUploadFormDto form)
        {
            string examCategory = Truncate(form.ExamCategory.Trim(), 100)!;
            string examCategoryType = !string.IsNullOrWhiteSpace(form.ExamCategoryType)
                ? Truncate(form.ExamCategoryType.Trim(), 50)!
                : examCategory;

            bool isCompetitive = string.Equals(examCategory, "Competitive", StringComparison.OrdinalIgnoreCase)
                || string.Equals(examCategoryType, "Competitive", StringComparison.OrdinalIgnoreCase);

            int? academicYearId = form.AcademicYearId.HasValue && form.AcademicYearId.Value > 0 ? form.AcademicYearId.Value : null;
            string academicYearName = !string.IsNullOrWhiteSpace(form.AcademicYearName) && form.AcademicYearName.Trim() != "—"
                ? Truncate(form.AcademicYearName.Trim(), 100)!
                : (academicYearId.HasValue ? (await _repo.ResolveAcademicYearNameAsync(collegeId, academicYearId.Value) ?? "—") : "—");

            int? groupId = form.GroupId.HasValue && form.GroupId.Value > 0 ? form.GroupId.Value : null;
            string groupName = !string.IsNullOrWhiteSpace(form.GroupName)
                ? Truncate(form.GroupName.Trim(), 150)!
                : (groupId.HasValue ? (await _repo.ResolveGroupNameAsync(collegeId, groupId.Value) ?? string.Empty) : string.Empty);

            int? subjectId = !isCompetitive && form.SubjectId.HasValue && form.SubjectId.Value > 0
                ? form.SubjectId.Value
                : null;
            string subjectName = "—";
            string subjectCode = string.Empty;

            if (subjectId.HasValue)
            {
                subjectName = !string.IsNullOrWhiteSpace(form.SubjectName) && form.SubjectName.Trim() != "—"
                    ? Truncate(form.SubjectName.Trim(), 200)!
                    : "—";
                subjectCode = Truncate(form.SubjectCode?.Trim(), 50) ?? string.Empty;

                if (subjectName == "—" || string.IsNullOrWhiteSpace(subjectCode))
                {
                    var (dbName, dbCode) = await _repo.ResolveSubjectDetailsAsync(collegeId, subjectId.Value);
                    if (subjectName == "—" && !string.IsNullOrWhiteSpace(dbName)) subjectName = Truncate(dbName, 200)!;
                    if (string.IsNullOrWhiteSpace(subjectCode) && !string.IsNullOrWhiteSpace(dbCode)) subjectCode = Truncate(dbCode, 50)!;
                }
            }

            var programIds = (form.ProgramIds ?? new List<int>()).Where(id => id > 0).Distinct().ToList();
            var dbProgramNames = await _repo.ResolveProgramNamesAsync(collegeId, programIds);
            var programEntities = new List<PreviousYearPaperProgram>(programIds.Count);
            for (int i = 0; i < programIds.Count; i++)
            {
                int pid = programIds[i];
                string? providedName = form.ProgramNames != null && i < form.ProgramNames.Count ? form.ProgramNames[i] : null;
                string resolvedName = !string.IsNullOrWhiteSpace(providedName)
                    ? providedName.Trim()
                    : (dbProgramNames.TryGetValue(pid, out var dbName) ? dbName : $"Program {pid}");
                programEntities.Add(new PreviousYearPaperProgram
                {
                    ProgramId = pid,
                    ProgramName = Truncate(resolvedName, 150)!
                });
            }

            var levelIds = (form.AcademicLevelIds ?? new List<int>()).Where(id => id > 0).Distinct().ToList();
            var dbLevelNames = await _repo.ResolveAcademicLevelNamesAsync(collegeId, levelIds);
            var levelEntities = new List<PreviousYearPaperAcademicLevel>(levelIds.Count);
            for (int i = 0; i < levelIds.Count; i++)
            {
                int lid = levelIds[i];
                string? providedName = form.AcademicLevelNames != null && i < form.AcademicLevelNames.Count ? form.AcademicLevelNames[i] : null;
                string resolvedName = !string.IsNullOrWhiteSpace(providedName)
                    ? providedName.Trim()
                    : (dbLevelNames.TryGetValue(lid, out var dbName) ? dbName : $"Level {lid}");
                levelEntities.Add(new PreviousYearPaperAcademicLevel
                {
                    AcademicLevelId = lid,
                    AcademicLevelName = Truncate(resolvedName, 150)!
                });
            }

            return new ResolvedPaperMetadata
            {
                CampusId = form.CampusId.HasValue && form.CampusId.Value > 0 ? form.CampusId.Value : null,
                BoardId = form.BoardId.HasValue && form.BoardId.Value > 0 ? form.BoardId.Value : null,
                AcademicYearId = academicYearId,
                AcademicYearName = academicYearName,
                ExamCategory = examCategory,
                ExamCategoryType = examCategoryType,
                ExaminationName = Truncate(form.ExaminationName.Trim(), 200)!,
                GroupId = groupId,
                GroupName = groupName,
                SubjectId = subjectId,
                SubjectName = subjectName,
                SubjectCode = subjectCode,
                BaseFileName = Truncate(form.FileName.Trim(), 200)!,
                Programs = programEntities,
                Levels = levelEntities
            };
        }

        private static string SanitizeFilenamePart(string value)
        {
            if (string.IsNullOrWhiteSpace(value)) return string.Empty;
            var cleaned = Regex.Replace(value.Trim(), @"[<>:""/\\|?*\x00-\x1F]+", "_");
            cleaned = Regex.Replace(cleaned, @"\s+", " ").Trim();
            return cleaned;
        }

        private static string StripPdfExtension(string name)
            => Regex.Replace(name, @"\.pdf$", string.Empty, RegexOptions.IgnoreCase);

        private static string BuildSequentialPaperFilename(string baseName, int index, int totalCount, string fallbackName)
        {
            var cleanBase = StripPdfExtension(SanitizeFilenamePart(baseName));
            if (string.IsNullOrWhiteSpace(cleanBase))
            {
                var cleanFallback = StripPdfExtension(SanitizeFilenamePart(fallbackName));
                return string.IsNullOrWhiteSpace(cleanFallback) ? $"paper_{index + 1}.pdf" : $"{cleanFallback}.pdf";
            }

            return totalCount > 1 ? $"{cleanBase}_{index + 1}.pdf" : $"{cleanBase}.pdf";
        }

        private string ResolveSafePath(string relativePath)
        {
            var combined = Path.GetFullPath(Path.Combine(_storageRoot, relativePath));
            var rootWithSep = _storageRoot.EndsWith(Path.DirectorySeparatorChar)
                ? _storageRoot
                : _storageRoot + Path.DirectorySeparatorChar;
            if (!combined.StartsWith(rootWithSep, StringComparison.OrdinalIgnoreCase))
            {
                throw new ForbiddenException("Invalid file storage path.");
            }
            return combined;
        }

        private void DeleteRelativeFileQuietly(string? relativePath)
        {
            if (string.IsNullOrWhiteSpace(relativePath)) return;
            try
            {
                var fullPath = ResolveSafePath(relativePath);
                if (File.Exists(fullPath))
                {
                    File.Delete(fullPath);
                }
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "Failed to clean up previous year paper file at {RelPath}", relativePath);
            }
        }

        private void CleanupFilesQuietly(IEnumerable<string> fullPaths)
        {
            foreach (var p in fullPaths)
            {
                try
                {
                    if (!string.IsNullOrWhiteSpace(p) && File.Exists(p))
                    {
                        File.Delete(p);
                    }
                }
                catch
                {
                    // Best-effort cleanup
                }
            }
        }

        private async Task LogAuditSafeAsync(string action, string target, string details)
        {
            try
            {
                await _auditLoggingService.LogAsync(
                    action: action,
                    module: "Examination Management",
                    target: target,
                    severity: "Info",
                    status: "Success",
                    details: details);
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "Audit log skipped for {Action}", action);
            }
        }

        private static string? Truncate(string? value, int maxLen)
        {
            if (value == null) return null;
            return value.Length <= maxLen ? value : value[..maxLen];
        }

        private static PreviousYearPaperRecordDto MapToRecordDto(PreviousYearPaper p)
        {
            var programIds = p.Programs.Select(x => x.ProgramId.ToString()).ToList();
            var programNames = p.Programs.Select(x => x.ProgramName).Where(n => !string.IsNullOrWhiteSpace(n)).ToList();
            var levelIds = p.AcademicLevels.Select(x => x.AcademicLevelId.ToString()).ToList();
            var levelNames = p.AcademicLevels.Select(x => x.AcademicLevelName).Where(n => !string.IsNullOrWhiteSpace(n)).ToList();

            var files = p.Files
                .Where(f => !f.IsDeleted)
                .OrderBy(f => f.DisplayOrder)
                .ThenBy(f => f.FileId)
                .Select(MapToFileDto)
                .ToList();

            return new PreviousYearPaperRecordDto
            {
                Id = p.PaperRecordId,
                PaperRecordId = p.PaperRecordId,
                BaseFileName = p.BaseFileName,
                CollegeId = p.CollegeId,
                CampusId = p.CampusId,
                BoardId = p.BoardId,
                AcademicYearId = p.AcademicYearId,
                AcademicYearName = string.IsNullOrWhiteSpace(p.AcademicYearName) ? "—" : p.AcademicYearName,
                ExamCategory = string.IsNullOrWhiteSpace(p.ExamCategory) ? "—" : p.ExamCategory,
                ExamCategoryType = string.IsNullOrWhiteSpace(p.ExamCategoryType) ? p.ExamCategory : p.ExamCategoryType,
                ExaminationYear = p.ExaminationYear,
                ExaminationName = string.IsNullOrWhiteSpace(p.ExaminationName) ? "—" : p.ExaminationName,
                ExaminationCode = p.ExaminationCode ?? string.Empty,
                GroupId = p.GroupId,
                GroupName = p.GroupName ?? string.Empty,
                ProgramIds = programIds,
                ProgramNames = programNames,
                ProgramName = string.Join(", ", programNames),
                AcademicLevelIds = levelIds,
                AcademicLevelNames = levelNames,
                AcademicLevelName = levelNames.Count > 0 ? string.Join(", ", levelNames) : "—",
                SubjectId = p.SubjectId,
                SubjectName = string.IsNullOrWhiteSpace(p.SubjectName) ? "—" : p.SubjectName,
                SubjectCode = p.SubjectCode ?? string.Empty,
                Files = files,
                UploadStatus = files.Count > 0 ? "Uploaded" : (string.IsNullOrWhiteSpace(p.UploadStatus) ? "Not Uploaded" : p.UploadStatus),
                LastUploadedAt = DateTime.SpecifyKind(p.LastUploadedAt, DateTimeKind.Utc)
            };
        }

        private static PreviousYearPaperFileDto MapToFileDto(PreviousYearPaperFile f)
        {
            return new PreviousYearPaperFileDto
            {
                Id = f.FileId,
                FileId = f.FileId,
                PaperRecordId = f.PaperRecordId,
                FileName = f.FileName,
                OriginalName = f.OriginalName,
                MimeType = f.MimeType,
                FileSize = f.FileSizeBytes,
                FileUrl = $"/api/v1/examinations/previous-year-papers/{f.FileId}/file",
                DownloadUrl = $"/api/v1/examinations/previous-year-papers/{f.FileId}/download",
                UploadedAt = DateTime.SpecifyKind(f.UploadedAt, DateTimeKind.Utc)
            };
        }
    }
}
