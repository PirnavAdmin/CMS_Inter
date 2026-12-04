using System.Collections.Generic;
using System.Threading.Tasks;
using CollegeManagement.API.DTOs.Syllabus;
using CollegeManagement.API.Models.Syllabus;

namespace CollegeManagement.API.Repositories.Interfaces
{
    public interface ISyllabusRepository
    {
        // Lookups & Hierarchy Validation
        Task<SyllabusLookupsResponseDto> GetLookupsAsync(int collegeId, SyllabusLookupFilterDto filter);
        Task<(bool IsValid, string? ErrorMessage)> ValidateAcademicHierarchyAsync(
            int collegeId,
            int campusId,
            int boardId,
            int academicYearId,
            int academicLevelId,
            int groupId,
            int programId,
            int subjectId);
        Task<(bool IsValid, string? ErrorMessage)> ValidateTeachingPlanContextAsync(
            int collegeId,
            int syllabusId,
            int chapterId,
            int sectionId,
            int facultyStaffId);
        Task<int?> GetSyllabusCollegeIdAsync(int syllabusId);
        Task<int?> GetTeachingPlanCollegeIdAsync(int teachingPlanId);

        // Overview (Tab 1)
        Task<SyllabusOverviewResponseDto> GetOverviewAsync(int collegeId, SyllabusOverviewFilterDto filter);

        // Syllabus Setup (Tab 2)
        Task<(List<SyllabusListItemDto> Items, int TotalCount)> GetSyllabiAsync(int collegeId, SyllabusFilterDto filter);
        Task<SyllabusDetailDto?> GetSyllabusDetailByIdAsync(int syllabusId, int collegeId);
        Task<Syllabus?> GetSyllabusEntityForUpdateAsync(int syllabusId, int collegeId);
        Task<bool> ExistsDuplicatePublishedAsync(
            int collegeId,
            int campusId,
            int boardId,
            int academicYearId,
            int academicLevelId,
            int groupId,
            int programId,
            int subjectId,
            string version,
            int? excludeSyllabusId = null);
        Task<int> CountActiveTeachingPlansForSyllabusAsync(int syllabusId);
        Task<Syllabus> CreateSyllabusAsync(Syllabus syllabus);
        Task UpdateSyllabusAsync(Syllabus syllabus, List<SyllabusChapter> desiredChapters);
        Task UpdateSyllabusEntityAsync(Syllabus syllabus);
        Task<bool> SoftDeleteSyllabusAsync(int syllabusId, int collegeId, int? updatedBy);

        // Teaching Plan (Tab 3) & Progress Tracking (Tab 4)
        Task<TeachingPlanPagedResponseDto> GetTeachingPlansAsync(int collegeId, TeachingPlanFilterDto filter);
        Task<ProgressTrackingPagedResponseDto> GetProgressTrackingAsync(int collegeId, TeachingPlanFilterDto filter);
        Task<TeachingPlanItemDto?> GetTeachingPlanDetailByIdAsync(int teachingPlanId, int collegeId);
        Task<SyllabusTeachingPlan?> GetTeachingPlanEntityAsync(int teachingPlanId, int collegeId);
        Task<bool> ExistsDuplicateTeachingPlanAsync(int syllabusId, int chapterId, int sectionId, int? excludeTeachingPlanId = null);
        Task<SyllabusTeachingPlan> CreateTeachingPlanAsync(SyllabusTeachingPlan plan);
        Task UpdateTeachingPlanAsync(SyllabusTeachingPlan plan);
        Task<bool> SoftDeleteTeachingPlanAsync(int teachingPlanId, int collegeId, int? updatedBy);
        Task SaveTopicProgressAsync(SyllabusTeachingPlan plan, List<int> completedTopicIds, int? updatedBy);
    }
}
