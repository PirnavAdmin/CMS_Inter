using System.Collections.Generic;
using System.Threading.Tasks;
using CollegeManagement.API.DTOs.Examination;
using CollegeManagement.API.Models.Examinations;

namespace CollegeManagement.API.Repositories.Interfaces
{
    public interface IPreviousYearPaperRepository
    {
        Task<List<PreviousYearPaper>> GetPapersAsync(int collegeId, PreviousYearPaperFilterDto filter);
        Task<PreviousYearPaper?> GetPaperByIdAsync(int paperRecordId, int collegeId);
        Task<PreviousYearPaperFile?> GetFileByIdAsync(int fileId, int collegeId);
        Task<PreviousYearPaperFile?> GetFirstActiveFileByPaperIdAsync(int paperRecordId, int collegeId);

        Task<PreviousYearPaper> CreatePaperAsync(
            PreviousYearPaper paper,
            List<PreviousYearPaperProgram> programs,
            List<PreviousYearPaperAcademicLevel> levels,
            List<PreviousYearPaperFile> files);

        Task<(PreviousYearPaper Updated, List<string> RemovedStoragePaths)> UpdatePaperWithRemovedPathsAsync(
            PreviousYearPaper paper,
            List<PreviousYearPaperProgram> programs,
            List<PreviousYearPaperAcademicLevel> levels,
            List<int>? retainedFileIds,
            List<PreviousYearPaperFile> newFiles);

        Task<PreviousYearPaperFile> ReplaceFileAsync(
            PreviousYearPaperFile fileEntity,
            string newStoredRelativePath,
            string newOriginalName,
            string newMimeType,
            long newFileSizeBytes,
            string newSha256Hash,
            int? userId);

        Task<(bool Deleted, bool ParentDeleted, string? RemovedRelativePath)> SoftDeleteFileAsync(
            int fileId,
            int collegeId,
            int? userId);

        Task<(bool Deleted, List<string> RemovedRelativePaths)> SoftDeletePaperAsync(
            int paperRecordId,
            int collegeId,
            int? userId);

        Task<Dictionary<int, string>> ResolveProgramNamesAsync(int collegeId, IEnumerable<int> programIds);
        Task<Dictionary<int, string>> ResolveAcademicLevelNamesAsync(int collegeId, IEnumerable<int> levelIds);
        Task<(string? Name, string? Code)> ResolveSubjectDetailsAsync(int collegeId, int subjectId);
        Task<string?> ResolveGroupNameAsync(int collegeId, int groupId);
        Task<string?> ResolveAcademicYearNameAsync(int collegeId, int academicYearId);
    }
}
