using System.Collections.Generic;
using System.Threading;
using System.Threading.Tasks;
using CollegeManagement.API.DTOs.Subject;

namespace CollegeManagement.API.Repositories
{
    public interface ISubjectRepository
    {
        Task<List<SubjectDto>> GetAllAsync(
            string? search = null,
            int? boardId = null,
            int? groupId = null,
            int? academicLevelId = null,
            bool? isActive = null,
            int? collegeId = null,
            CancellationToken cancellationToken = default);
        Task<List<SubjectDto>> GetScopedAsync(
            int? collegeId = null,
            IReadOnlyCollection<int>? campusIds = null,
            IReadOnlyCollection<int>? boardIds = null,
            int? academicYearId = null,
            int? groupId = null,
            int? academicLevelId = null,
            bool? isActive = null,
            string? search = null,
            CancellationToken cancellationToken = default);

        Task<SubjectDto?> GetByIdAsync(int subjectId, CancellationToken cancellationToken = default);

        Task<SubjectDto> CreateAsync(CreateSubjectDto dto, int? collegeId = null, CancellationToken cancellationToken = default);

        Task<SubjectDto?> UpdateAsync(int subjectId, UpdateSubjectDto dto, int? collegeId = null, CancellationToken cancellationToken = default);

        Task<(bool Success, string Message)> DeleteAsync(int subjectId, CancellationToken cancellationToken = default);

        Task<SubjectDto?> ChangeStatusAsync(int subjectId, bool isActive, CancellationToken cancellationToken = default);

        Task<List<SubjectDto>> GetByGroupIdAsync(int groupId, CancellationToken cancellationToken = default);

        Task<List<SubjectDto>> GetByContextAsync(int boardId, int groupId, int academicLevelId, int? collegeId = null, CancellationToken cancellationToken = default);

        Task<List<SubjectDto>> SearchAsync(string? search, int? boardId, int? groupId, int? academicLevelId, bool? isActive, int? collegeId = null, CancellationToken cancellationToken = default);

        Task<List<SubjectDto>> GetActiveAsync(int? collegeId = null, CancellationToken cancellationToken = default);

        Task<List<SubjectDto>> GetByBoardIdAsync(int boardId, CancellationToken cancellationToken = default);

        Task<bool> SubjectCodeExistsAsync(string subjectCode, int boardId, int groupId, int academicLevelId, int? excludeSubjectId = null, int? collegeId = null, CancellationToken cancellationToken = default);

        Task<dynamic?> CheckDependenciesAsync(int subjectId, CancellationToken cancellationToken = default);

        Task<List<SubjectDto>> BulkCreateAsync(IEnumerable<CreateSubjectDto> dtos, int? collegeId = null, CancellationToken cancellationToken = default);
    }
}
