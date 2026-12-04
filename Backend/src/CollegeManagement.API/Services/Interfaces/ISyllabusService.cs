using System.Threading.Tasks;
using CollegeManagement.API.DTOs.Board.Responses;
using CollegeManagement.API.DTOs.Syllabus;
using Microsoft.AspNetCore.Http;

namespace CollegeManagement.API.Services.Interfaces
{
    public interface ISyllabusService
    {
        Task<SyllabusLookupsResponseDto> GetLookupsAsync(int collegeId, SyllabusLookupFilterDto filter);
        Task<SyllabusOverviewResponseDto> GetOverviewAsync(int collegeId, SyllabusOverviewFilterDto filter);

        Task<PagedResult<SyllabusListItemDto>> GetSyllabiAsync(int collegeId, SyllabusFilterDto filter);
        Task<SyllabusDetailDto> GetSyllabusByIdAsync(int syllabusId, int collegeId);
        Task<SyllabusDetailDto> CreateSyllabusAsync(int collegeId, int? userId, SaveSyllabusRequestDto request);
        Task<SyllabusDetailDto> UpdateSyllabusAsync(int syllabusId, int collegeId, int? userId, SaveSyllabusRequestDto request);
        Task<SyllabusDetailDto> PublishSyllabusAsync(int syllabusId, int collegeId, int? userId);
        Task<SyllabusDetailDto> UpdateSyllabusStatusAsync(int syllabusId, int collegeId, int? userId, UpdateSyllabusStatusRequestDto request);
        Task<SyllabusDetailDto> DuplicateSyllabusAsync(int syllabusId, int collegeId, int? userId, DuplicateSyllabusRequestDto? request);
        Task DeleteSyllabusAsync(int syllabusId, int collegeId, int? userId);

        Task<SyllabusPdfUploadResponseDto> UploadSyllabusPdfAsync(int syllabusId, int collegeId, int? userId, IFormFile file);
        Task<(byte[] Content, string FileName)> DownloadSyllabusPdfAsync(int syllabusId, int collegeId);
        Task DeleteSyllabusPdfAsync(int syllabusId, int collegeId, int? userId);

        Task<TeachingPlanPagedResponseDto> GetTeachingPlansAsync(int collegeId, TeachingPlanFilterDto filter);
        Task<TeachingPlanItemDto> GetTeachingPlanByIdAsync(int teachingPlanId, int collegeId);
        Task<TeachingPlanItemDto> CreateTeachingPlanAsync(int collegeId, int? userId, SaveTeachingPlanRequestDto request);
        Task<TeachingPlanItemDto> UpdateTeachingPlanAsync(int teachingPlanId, int collegeId, int? userId, SaveTeachingPlanRequestDto request);
        Task DeleteTeachingPlanAsync(int teachingPlanId, int collegeId, int? userId);

        Task<ProgressTrackingPagedResponseDto> GetProgressTrackingAsync(int collegeId, TeachingPlanFilterDto filter);
        Task<TeachingPlanItemDto> UpdateTeachingProgressAsync(int teachingPlanId, int collegeId, int? userId, UpdateTeachingProgressRequestDto request);
    }
}
