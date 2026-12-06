using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using CollegeManagement.API.Data;
using CollegeManagement.API.DTOs.Examination;
using CollegeManagement.API.Models.Examinations;
using CollegeManagement.API.Repositories.Interfaces;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace CollegeManagement.API.Repositories.Implementations
{
    public class PreviousYearPaperRepository : IPreviousYearPaperRepository
    {
        private readonly AppDbContext _db;
        private readonly ILogger<PreviousYearPaperRepository> _logger;
        private static readonly SemaphoreSlim _ddlLock = new(1, 1);
        private static volatile bool _tablesEnsured = false;

        public PreviousYearPaperRepository(AppDbContext db, ILogger<PreviousYearPaperRepository> logger)
        {
            _db = db;
            _logger = logger;
        }

        private async Task EnsureTablesAsync()
        {
            if (_tablesEnsured) return;

            await _ddlLock.WaitAsync();
            try
            {
                if (_tablesEnsured) return;

                await _db.Database.ExecuteSqlRawAsync(@"
                    CREATE TABLE IF NOT EXISTS `PreviousYearPapers` (
                        `PaperRecordId` INT NOT NULL AUTO_INCREMENT,
                        `CollegeId` INT NOT NULL,
                        `CampusId` INT NULL,
                        `BoardId` INT NULL,
                        `AcademicYearId` INT NULL,
                        `AcademicYearName` VARCHAR(100) NULL,
                        `ExamCategory` VARCHAR(100) NOT NULL,
                        `ExamCategoryType` VARCHAR(50) NOT NULL,
                        `ExaminationYear` INT NOT NULL,
                        `ExaminationName` VARCHAR(200) NOT NULL,
                        `ExaminationCode` VARCHAR(50) NULL,
                        `GroupId` INT NULL,
                        `GroupName` VARCHAR(150) NULL,
                        `SubjectId` INT NULL,
                        `SubjectName` VARCHAR(200) NULL,
                        `SubjectCode` VARCHAR(50) NULL,
                        `BaseFileName` VARCHAR(200) NOT NULL,
                        `UploadStatus` VARCHAR(30) NOT NULL DEFAULT 'Uploaded',
                        `LastUploadedAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
                        `CreatedByUserId` INT NULL,
                        `UpdatedByUserId` INT NULL,
                        `CreatedAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
                        `UpdatedAt` DATETIME(6) NULL,
                        `IsDeleted` TINYINT(1) NOT NULL DEFAULT 0,
                        PRIMARY KEY (`PaperRecordId`),
                        KEY `IX_PYP_College_Deleted_Uploaded` (`CollegeId`, `IsDeleted`, `LastUploadedAt`),
                        KEY `IX_PYP_College_Board_Year` (`CollegeId`, `BoardId`, `AcademicYearId`, `ExaminationYear`),
                        KEY `IX_PYP_College_Group_Subject` (`CollegeId`, `GroupId`, `SubjectId`)
                    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

                    CREATE TABLE IF NOT EXISTS `PreviousYearPaperPrograms` (
                        `Id` INT NOT NULL AUTO_INCREMENT,
                        `PaperRecordId` INT NOT NULL,
                        `ProgramId` INT NOT NULL,
                        `ProgramName` VARCHAR(150) NOT NULL DEFAULT '',
                        PRIMARY KEY (`Id`),
                        KEY `IX_PYPPrograms_Record_Program` (`PaperRecordId`, `ProgramId`),
                        CONSTRAINT `FK_PYPPrograms_PaperRecord` FOREIGN KEY (`PaperRecordId`) REFERENCES `PreviousYearPapers` (`PaperRecordId`) ON DELETE CASCADE
                    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

                    CREATE TABLE IF NOT EXISTS `PreviousYearPaperAcademicLevels` (
                        `Id` INT NOT NULL AUTO_INCREMENT,
                        `PaperRecordId` INT NOT NULL,
                        `AcademicLevelId` INT NOT NULL,
                        `AcademicLevelName` VARCHAR(150) NOT NULL DEFAULT '',
                        PRIMARY KEY (`Id`),
                        KEY `IX_PYPLevels_Record_Level` (`PaperRecordId`, `AcademicLevelId`),
                        CONSTRAINT `FK_PYPLevels_PaperRecord` FOREIGN KEY (`PaperRecordId`) REFERENCES `PreviousYearPapers` (`PaperRecordId`) ON DELETE CASCADE
                    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

                    CREATE TABLE IF NOT EXISTS `PreviousYearPaperFiles` (
                        `FileId` INT NOT NULL AUTO_INCREMENT,
                        `PaperRecordId` INT NOT NULL,
                        `CollegeId` INT NOT NULL,
                        `FileName` VARCHAR(255) NOT NULL,
                        `OriginalName` VARCHAR(255) NOT NULL,
                        `StoredRelativePath` VARCHAR(500) NOT NULL,
                        `MimeType` VARCHAR(100) NOT NULL DEFAULT 'application/pdf',
                        `FileSizeBytes` BIGINT NOT NULL DEFAULT 0,
                        `Sha256Hash` VARCHAR(64) NULL,
                        `DisplayOrder` INT NOT NULL DEFAULT 0,
                        `UploadedByUserId` INT NULL,
                        `UploadedAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
                        `IsDeleted` TINYINT(1) NOT NULL DEFAULT 0,
                        PRIMARY KEY (`FileId`),
                        KEY `IX_PYPFiles_Record_Deleted` (`PaperRecordId`, `IsDeleted`),
                        KEY `IX_PYPFiles_College_File` (`CollegeId`, `FileId`),
                        CONSTRAINT `FK_PYPFiles_PaperRecord` FOREIGN KEY (`PaperRecordId`) REFERENCES `PreviousYearPapers` (`PaperRecordId`) ON DELETE CASCADE
                    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
                ");

                _tablesEnsured = true;
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "Unable to verify/create PreviousYearPapers tables automatically.");
                throw;
            }
            finally
            {
                _ddlLock.Release();
            }
        }

        public async Task<List<PreviousYearPaper>> GetPapersAsync(int collegeId, PreviousYearPaperFilterDto filter)
        {
            await EnsureTablesAsync();

            var query = _db.PreviousYearPapers
                .AsNoTracking()
                .Include(p => p.Programs)
                .Include(p => p.AcademicLevels)
                .Include(p => p.Files.Where(f => !f.IsDeleted))
                .Where(p => p.CollegeId == collegeId && !p.IsDeleted);

            if (filter.CampusId.HasValue && filter.CampusId.Value > 0)
            {
                int cid = filter.CampusId.Value;
                query = query.Where(p => p.CampusId == null || p.CampusId == cid);
            }

            if (filter.BoardId.HasValue && filter.BoardId.Value > 0)
            {
                int bid = filter.BoardId.Value;
                query = query.Where(p => p.BoardId == null || p.BoardId == bid);
            }

            if (filter.AcademicYearId.HasValue && filter.AcademicYearId.Value > 0)
            {
                int ayId = filter.AcademicYearId.Value;
                query = query.Where(p => p.AcademicYearId == null || p.AcademicYearId == ayId);
            }

            if (!string.IsNullOrWhiteSpace(filter.ExamCategory))
            {
                var cat = filter.ExamCategory.Trim();
                query = query.Where(p => p.ExamCategory == cat || p.ExamCategoryType == cat);
            }

            if (filter.ExaminationYear.HasValue && filter.ExaminationYear.Value > 0)
            {
                int ey = filter.ExaminationYear.Value;
                query = query.Where(p => p.ExaminationYear == ey);
            }

            if (filter.GroupId.HasValue && filter.GroupId.Value > 0)
            {
                int gid = filter.GroupId.Value;
                query = query.Where(p => p.GroupId == gid);
            }

            if (filter.ProgramId.HasValue && filter.ProgramId.Value > 0)
            {
                int pid = filter.ProgramId.Value;
                query = query.Where(p => p.Programs.Any(pr => pr.ProgramId == pid));
            }

            if (filter.AcademicLevelId.HasValue && filter.AcademicLevelId.Value > 0)
            {
                int lid = filter.AcademicLevelId.Value;
                query = query.Where(p => p.AcademicLevels.Any(al => al.AcademicLevelId == lid));
            }

            if (filter.SubjectId.HasValue && filter.SubjectId.Value > 0)
            {
                int sid = filter.SubjectId.Value;
                query = query.Where(p => p.SubjectId == sid);
            }

            if (!string.IsNullOrWhiteSpace(filter.Status))
            {
                var st = filter.Status.Trim();
                query = query.Where(p => p.UploadStatus == st);
            }

            if (!string.IsNullOrWhiteSpace(filter.Search))
            {
                var s = filter.Search.Trim();
                query = query.Where(p =>
                    p.ExaminationName.Contains(s) ||
                    (p.ExaminationCode != null && p.ExaminationCode.Contains(s)) ||
                    p.ExamCategory.Contains(s) ||
                    (p.SubjectName != null && p.SubjectName.Contains(s)) ||
                    (p.SubjectCode != null && p.SubjectCode.Contains(s)) ||
                    p.BaseFileName.Contains(s) ||
                    p.Files.Any(f => !f.IsDeleted && f.FileName.Contains(s)));
            }

            return await query
                .OrderByDescending(p => p.LastUploadedAt)
                .ThenByDescending(p => p.PaperRecordId)
                .ToListAsync();
        }

        public async Task<PreviousYearPaper?> GetPaperByIdAsync(int paperRecordId, int collegeId)
        {
            await EnsureTablesAsync();

            return await _db.PreviousYearPapers
                .Include(p => p.Programs)
                .Include(p => p.AcademicLevels)
                .Include(p => p.Files.Where(f => !f.IsDeleted))
                .FirstOrDefaultAsync(p => p.PaperRecordId == paperRecordId && p.CollegeId == collegeId && !p.IsDeleted);
        }

        public async Task<PreviousYearPaperFile?> GetFileByIdAsync(int fileId, int collegeId)
        {
            await EnsureTablesAsync();

            return await _db.PreviousYearPaperFiles
                .Include(f => f.PaperRecord)
                .FirstOrDefaultAsync(f =>
                    f.FileId == fileId &&
                    f.CollegeId == collegeId &&
                    !f.IsDeleted &&
                    f.PaperRecord != null &&
                    !f.PaperRecord.IsDeleted);
        }

        public async Task<PreviousYearPaperFile?> GetFirstActiveFileByPaperIdAsync(int paperRecordId, int collegeId)
        {
            await EnsureTablesAsync();

            return await _db.PreviousYearPaperFiles
                .Include(f => f.PaperRecord)
                .Where(f =>
                    f.PaperRecordId == paperRecordId &&
                    f.CollegeId == collegeId &&
                    !f.IsDeleted &&
                    f.PaperRecord != null &&
                    !f.PaperRecord.IsDeleted)
                .OrderBy(f => f.DisplayOrder)
                .ThenBy(f => f.FileId)
                .FirstOrDefaultAsync();
        }

        public async Task<PreviousYearPaper> CreatePaperAsync(
            PreviousYearPaper paper,
            List<PreviousYearPaperProgram> programs,
            List<PreviousYearPaperAcademicLevel> levels,
            List<PreviousYearPaperFile> files)
        {
            await EnsureTablesAsync();

            var strategy = _db.Database.CreateExecutionStrategy();
            return await strategy.ExecuteAsync(async () =>
            {
                await using var tx = await _db.Database.BeginTransactionAsync();
                try
                {
                    paper.PaperRecordId = 0;
                    _db.PreviousYearPapers.Add(paper);
                    await _db.SaveChangesAsync();

                    foreach (var p in programs)
                    {
                        p.Id = 0;
                        p.PaperRecordId = paper.PaperRecordId;
                        _db.PreviousYearPaperPrograms.Add(p);
                    }

                    foreach (var l in levels)
                    {
                        l.Id = 0;
                        l.PaperRecordId = paper.PaperRecordId;
                        _db.PreviousYearPaperAcademicLevels.Add(l);
                    }

                    foreach (var f in files)
                    {
                        f.FileId = 0;
                        f.PaperRecordId = paper.PaperRecordId;
                        _db.PreviousYearPaperFiles.Add(f);
                    }

                    await _db.SaveChangesAsync();
                    await tx.CommitAsync();

                    return (await GetPaperByIdAsync(paper.PaperRecordId, paper.CollegeId))!;
                }
                catch
                {
                    await tx.RollbackAsync();
                    _db.ChangeTracker.Clear();
                    throw;
                }
            });
        }

        public async Task<(PreviousYearPaper Updated, List<string> RemovedStoragePaths)> UpdatePaperWithRemovedPathsAsync(
            PreviousYearPaper paper,
            List<PreviousYearPaperProgram> programs,
            List<PreviousYearPaperAcademicLevel> levels,
            List<int>? retainedFileIds,
            List<PreviousYearPaperFile> newFiles)
        {
            await EnsureTablesAsync();

            var strategy = _db.Database.CreateExecutionStrategy();
            return await strategy.ExecuteAsync(async () =>
            {
                var removedPaths = new List<string>();
                await using var tx = await _db.Database.BeginTransactionAsync();
                try
                {
                    // Replace program mappings
                    var existingPrograms = await _db.PreviousYearPaperPrograms
                        .Where(x => x.PaperRecordId == paper.PaperRecordId)
                        .ToListAsync();
                    _db.PreviousYearPaperPrograms.RemoveRange(existingPrograms);

                    foreach (var p in programs)
                    {
                        p.Id = 0;
                        p.PaperRecordId = paper.PaperRecordId;
                        _db.PreviousYearPaperPrograms.Add(p);
                    }

                    // Replace academic level mappings
                    var existingLevels = await _db.PreviousYearPaperAcademicLevels
                        .Where(x => x.PaperRecordId == paper.PaperRecordId)
                        .ToListAsync();
                    _db.PreviousYearPaperAcademicLevels.RemoveRange(existingLevels);

                    foreach (var l in levels)
                    {
                        l.Id = 0;
                        l.PaperRecordId = paper.PaperRecordId;
                        _db.PreviousYearPaperAcademicLevels.Add(l);
                    }

                    // Soft-delete files explicitly removed during edit (only when retainedFileIds is provided)
                    var activeFiles = await _db.PreviousYearPaperFiles
                        .Where(f => f.PaperRecordId == paper.PaperRecordId && !f.IsDeleted)
                        .OrderBy(f => f.DisplayOrder)
                        .ThenBy(f => f.FileId)
                        .ToListAsync();

                    if (retainedFileIds != null)
                    {
                        var keepSet = new HashSet<int>(retainedFileIds);
                        foreach (var existingFile in activeFiles)
                        {
                            if (!keepSet.Contains(existingFile.FileId))
                            {
                                existingFile.IsDeleted = true;
                                if (!string.IsNullOrWhiteSpace(existingFile.StoredRelativePath))
                                {
                                    removedPaths.Add(existingFile.StoredRelativePath);
                                }
                            }
                        }
                    }

                    int nextOrder = activeFiles.Count > 0 ? activeFiles.Max(f => f.DisplayOrder) + 1 : 0;
                    foreach (var nf in newFiles)
                    {
                        nf.FileId = 0;
                        nf.PaperRecordId = paper.PaperRecordId;
                        nf.DisplayOrder = nextOrder++;
                        _db.PreviousYearPaperFiles.Add(nf);
                    }

                    await _db.SaveChangesAsync();

                    var remainingCount = await _db.PreviousYearPaperFiles
                        .CountAsync(f => f.PaperRecordId == paper.PaperRecordId && !f.IsDeleted);
                    paper.UploadStatus = remainingCount > 0 ? "Uploaded" : "Not Uploaded";

                    await _db.SaveChangesAsync();
                    await tx.CommitAsync();

                    var updated = (await GetPaperByIdAsync(paper.PaperRecordId, paper.CollegeId))!;
                    return (updated, removedPaths);
                }
                catch
                {
                    await tx.RollbackAsync();
                    throw;
                }
            });
        }

        public async Task<PreviousYearPaperFile> ReplaceFileAsync(
            PreviousYearPaperFile fileEntity,
            string newStoredRelativePath,
            string newOriginalName,
            string newMimeType,
            long newFileSizeBytes,
            string newSha256Hash,
            int? userId)
        {
            await EnsureTablesAsync();

            var now = DateTime.UtcNow;
            fileEntity.StoredRelativePath = newStoredRelativePath;
            fileEntity.OriginalName = newOriginalName;
            fileEntity.MimeType = newMimeType;
            fileEntity.FileSizeBytes = newFileSizeBytes;
            fileEntity.Sha256Hash = newSha256Hash;
            fileEntity.UploadedByUserId = userId;
            fileEntity.UploadedAt = now;

            if (fileEntity.PaperRecord != null)
            {
                fileEntity.PaperRecord.LastUploadedAt = now;
                fileEntity.PaperRecord.UpdatedAt = now;
                fileEntity.PaperRecord.UpdatedByUserId = userId;
                fileEntity.PaperRecord.UploadStatus = "Uploaded";
            }

            await _db.SaveChangesAsync();
            return fileEntity;
        }

        public async Task<(bool Deleted, bool ParentDeleted, string? RemovedRelativePath)> SoftDeleteFileAsync(
            int fileId,
            int collegeId,
            int? userId)
        {
            await EnsureTablesAsync();

            var file = await _db.PreviousYearPaperFiles
                .Include(f => f.PaperRecord)
                .FirstOrDefaultAsync(f =>
                    f.FileId == fileId &&
                    f.CollegeId == collegeId &&
                    !f.IsDeleted &&
                    f.PaperRecord != null &&
                    !f.PaperRecord.IsDeleted);

            if (file == null)
            {
                return (false, false, null);
            }

            var removedPath = file.StoredRelativePath;
            var now = DateTime.UtcNow;

            file.IsDeleted = true;
            await _db.SaveChangesAsync();

            var remainingFiles = await _db.PreviousYearPaperFiles
                .CountAsync(f => f.PaperRecordId == file.PaperRecordId && !f.IsDeleted);

            bool parentDeleted = false;
            if (file.PaperRecord != null)
            {
                file.PaperRecord.UpdatedAt = now;
                file.PaperRecord.UpdatedByUserId = userId;
                if (remainingFiles == 0)
                {
                    file.PaperRecord.IsDeleted = true;
                    file.PaperRecord.UploadStatus = "Not Uploaded";
                    parentDeleted = true;
                }
                await _db.SaveChangesAsync();
            }

            return (true, parentDeleted, removedPath);
        }

        public async Task<(bool Deleted, List<string> RemovedRelativePaths)> SoftDeletePaperAsync(
            int paperRecordId,
            int collegeId,
            int? userId)
        {
            await EnsureTablesAsync();

            var paper = await _db.PreviousYearPapers
                .Include(p => p.Files.Where(f => !f.IsDeleted))
                .FirstOrDefaultAsync(p => p.PaperRecordId == paperRecordId && p.CollegeId == collegeId && !p.IsDeleted);

            if (paper == null)
            {
                return (false, new List<string>());
            }

            var removedPaths = paper.Files
                .Select(f => f.StoredRelativePath)
                .Where(p => !string.IsNullOrWhiteSpace(p))
                .ToList();

            var now = DateTime.UtcNow;
            foreach (var f in paper.Files)
            {
                f.IsDeleted = true;
            }
            paper.IsDeleted = true;
            paper.UploadStatus = "Not Uploaded";
            paper.UpdatedAt = now;
            paper.UpdatedByUserId = userId;

            await _db.SaveChangesAsync();
            return (true, removedPaths);
        }

        public async Task<Dictionary<int, string>> ResolveProgramNamesAsync(int collegeId, IEnumerable<int> programIds)
        {
            var ids = programIds.Where(id => id > 0).Distinct().ToList();
            if (ids.Count == 0) return new Dictionary<int, string>();

            return await _db.Programs
                .AsNoTracking()
                .Where(p => ids.Contains(p.ProgramId))
                .ToDictionaryAsync(p => p.ProgramId, p => p.ProgramName);
        }

        public async Task<Dictionary<int, string>> ResolveAcademicLevelNamesAsync(int collegeId, IEnumerable<int> levelIds)
        {
            var ids = levelIds.Where(id => id > 0).Distinct().ToList();
            if (ids.Count == 0) return new Dictionary<int, string>();

            return await _db.AcademicLevels
                .AsNoTracking()
                .Where(l => ids.Contains(l.AcademicLevelId))
                .ToDictionaryAsync(l => l.AcademicLevelId, l => l.LevelName);
        }

        public async Task<(string? Name, string? Code)> ResolveSubjectDetailsAsync(int collegeId, int subjectId)
        {
            if (subjectId <= 0) return (null, null);

            var s = await _db.Subjects
                .AsNoTracking()
                .Include(x => x.GroupNavigation)
                .Where(x => x.SubjectId == subjectId && (x.GroupNavigation == null || x.GroupNavigation.CollegeId == collegeId || x.GroupNavigation.CollegeId == 0))
                .Select(x => new { x.SubjectName, x.SubjectCode })
                .FirstOrDefaultAsync();

            return s == null ? (null, null) : (s.SubjectName, s.SubjectCode);
        }

        public async Task<string?> ResolveGroupNameAsync(int collegeId, int groupId)
        {
            if (groupId <= 0) return null;

            return await _db.Groups
                .AsNoTracking()
                .Where(g => g.GroupId == groupId && (g.CollegeId == collegeId || g.CollegeId == 0))
                .Select(g => g.GroupName)
                .FirstOrDefaultAsync();
        }

        public async Task<string?> ResolveAcademicYearNameAsync(int collegeId, int academicYearId)
        {
            if (academicYearId <= 0) return null;

            return await _db.AcademicYears
                .AsNoTracking()
                .Where(y => y.AcademicYearId == academicYearId && (y.CollegeId == null || y.CollegeId == collegeId))
                .Select(y => y.AcademicYearName)
                .FirstOrDefaultAsync();
        }
    }
}
