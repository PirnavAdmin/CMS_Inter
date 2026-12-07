using System;
using System.Collections.Generic;
using System.ComponentModel.DataAnnotations;
using CollegeManagement.API.DTOs.Board.Responses;

namespace CollegeManagement.API.DTOs.Syllabus
{
    // =========================================================================
    // 1. GLOBAL CONTEXT & CASCADING LOOKUPS
    // =========================================================================

    public class SyllabusLookupFilterDto
    {
        public int? CampusId { get; set; }
        public int? BoardId { get; set; }
        public int? AcademicYearId { get; set; }
        public int? AcademicLevelId { get; set; }
        public int? GroupId { get; set; }
        public int? ProgramId { get; set; }
        public int? SubjectId { get; set; }
        public int? SectionId { get; set; }
    }

    public class SyllabusLookupOptionDto
    {
        public int Id { get; set; }
        public string Name { get; set; } = string.Empty;
        public string? Code { get; set; }
    }

    public class SyllabusSubjectLookupDto : SyllabusLookupOptionDto
    {
        public int BoardId { get; set; }
        public int AcademicLevelId { get; set; }
        public int GroupId { get; set; }
        public int? AcademicYearId { get; set; }
        public int? CampusId { get; set; }
    }

    public class SyllabusSectionLookupDto : SyllabusLookupOptionDto
    {
        public int CampusId { get; set; }
        public int BoardId { get; set; }
        public int AcademicYearId { get; set; }
        public int AcademicLevelId { get; set; }
        public int GroupId { get; set; }
        public int ProgramId { get; set; }
    }

    public class SyllabusFacultyLookupDto
    {
        public int StaffId { get; set; }
        public string FullName { get; set; } = string.Empty;
        public string? EmployeeId { get; set; }
        public string? Designation { get; set; }
        public int? CampusId { get; set; }
        public bool IsAllocatedToSubject { get; set; }
        public bool IsAssignedToSectionTimetable { get; set; }
    }

    public class PublishedSyllabusChapterOptionDto
    {
        public int ChapterId { get; set; }
        public string ChapterName { get; set; } = string.Empty;
        public int EstimatedPeriods { get; set; }
        public int SequenceNo { get; set; }
        public int TopicCount { get; set; }
    }

    public class PublishedSyllabusLookupDto
    {
        public int SyllabusId { get; set; }
        public string Title { get; set; } = string.Empty;
        public string Version { get; set; } = string.Empty;
        public int SubjectId { get; set; }
        public string SubjectName { get; set; } = string.Empty;
        public int AcademicLevelId { get; set; }
        public string AcademicLevelName { get; set; } = string.Empty;
        public int GroupId { get; set; }
        public string GroupName { get; set; } = string.Empty;
        public int ProgramId { get; set; }
        public string ProgramName { get; set; } = string.Empty;
        public List<PublishedSyllabusChapterOptionDto> Chapters { get; set; } = new();
    }

    public class SyllabusLookupsResponseDto
    {
        public List<SyllabusLookupOptionDto> Campuses { get; set; } = new();
        public List<SyllabusLookupOptionDto> Boards { get; set; } = new();
        public List<SyllabusLookupOptionDto> AcademicYears { get; set; } = new();
        public List<SyllabusLookupOptionDto> AcademicLevels { get; set; } = new();
        public List<SyllabusLookupOptionDto> Groups { get; set; } = new();
        public List<SyllabusLookupOptionDto> Programs { get; set; } = new();
        public List<SyllabusSubjectLookupDto> Subjects { get; set; } = new();
        public List<SyllabusSectionLookupDto> Sections { get; set; } = new();
        public List<SyllabusFacultyLookupDto> Faculty { get; set; } = new();
        public List<PublishedSyllabusLookupDto> PublishedSyllabi { get; set; } = new();
    }

    // =========================================================================
    // 2. TAB 1 - OVERVIEW
    // =========================================================================

    public class SyllabusOverviewFilterDto
    {
        public int? CampusId { get; set; }
        public int? BoardId { get; set; }
        public int? AcademicYearId { get; set; }
        public int SectionPage { get; set; } = 1;
        public int SectionPageSize { get; set; } = 5;
        public int DelayedPage { get; set; } = 1;
        public int DelayedPageSize { get; set; } = 5;
    }

    public class SyllabusOverviewKpisDto
    {
        public int TotalSubjects { get; set; }
        public int TotalChapters { get; set; }
        public int CompletedPlannedChapters { get; set; }
        public int PendingPlannedChapters { get; set; }
        public int OverallSyllabusCompletionPercentage { get; set; }
        public int DelayedTeachingPlans { get; set; }
    }

    public class SubjectCompletionSummaryDto
    {
        public int SubjectId { get; set; }
        public string SubjectName { get; set; } = string.Empty;
        public int CompletedChapters { get; set; }
        public int TotalPlannedChapters { get; set; }
        public int CompletionPercentage { get; set; }
    }

    public class SectionWiseProgressDto
    {
        public int AcademicLevelId { get; set; }
        public string AcademicLevelName { get; set; } = string.Empty;
        public int GroupId { get; set; }
        public string GroupName { get; set; } = string.Empty;
        public int ProgramId { get; set; }
        public string ProgramName { get; set; } = string.Empty;
        public int SectionId { get; set; }
        public string SectionName { get; set; } = string.Empty;
        public int SubjectId { get; set; }
        public string SubjectName { get; set; } = string.Empty;
        public int FacultyStaffId { get; set; }
        public string FacultyName { get; set; } = string.Empty;
        public int TotalChapters { get; set; }
        public int CompletedChapters { get; set; }
        public int ProgressPercentage { get; set; }
        public string Status { get; set; } = "Not Started";
    }

    public class DelayedTeachingPlanDto
    {
        public int TeachingPlanId { get; set; }
        public int SyllabusId { get; set; }
        public int ChapterId { get; set; }
        public int SubjectId { get; set; }
        public string SubjectName { get; set; } = string.Empty;
        public string ChapterName { get; set; } = string.Empty;
        public int SectionId { get; set; }
        public string SectionName { get; set; } = string.Empty;
        public int FacultyStaffId { get; set; }
        public string FacultyName { get; set; } = string.Empty;
        public DateTime PlannedCompletionDate { get; set; }
        public int ProgressPercentage { get; set; }
        public string Status { get; set; } = string.Empty;
        public int DaysOverdue { get; set; }
    }

    public class SyllabusOverviewResponseDto
    {
        public SyllabusOverviewKpisDto Kpis { get; set; } = new();
        public List<SubjectCompletionSummaryDto> SubjectCompletion { get; set; } = new();
        public PagedResult<SectionWiseProgressDto> SectionProgress { get; set; } = new();
        public PagedResult<DelayedTeachingPlanDto> DelayedPlans { get; set; } = new();
    }

    // =========================================================================
    // 3. TAB 2 - SYLLABUS SETUP
    // =========================================================================

    public class SyllabusFilterDto
    {
        public int? CampusId { get; set; }
        public int? BoardId { get; set; }
        public int? AcademicYearId { get; set; }
        public int? AcademicLevelId { get; set; }
        public int? GroupId { get; set; }
        public int? ProgramId { get; set; }
        public int? SubjectId { get; set; }
        public string? Status { get; set; }
        public string? Search { get; set; }
        public int PageNumber { get; set; } = 1;
        public int PageSize { get; set; } = 20;
    }

    public class SyllabusTopicDto
    {
        public int TopicId { get; set; }
        public int ChapterId { get; set; }
        public string TopicName { get; set; } = string.Empty;
        public string? Description { get; set; }
        public int SequenceNo { get; set; }
    }

    public class SyllabusChapterDto
    {
        public int ChapterId { get; set; }
        public int SyllabusId { get; set; }
        public string ChapterName { get; set; } = string.Empty;
        public string? Description { get; set; }
        public int EstimatedPeriods { get; set; }
        public int SequenceNo { get; set; }
        public List<SyllabusTopicDto> Topics { get; set; } = new();
    }

    public class SyllabusListItemDto
    {
        public int SyllabusId { get; set; }
        public int CollegeId { get; set; }
        public int CampusId { get; set; }
        public int BoardId { get; set; }
        public int AcademicYearId { get; set; }
        public int AcademicLevelId { get; set; }
        public string AcademicLevelName { get; set; } = string.Empty;
        public int GroupId { get; set; }
        public string GroupName { get; set; } = string.Empty;
        public int ProgramId { get; set; }
        public string ProgramName { get; set; } = string.Empty;
        public int SubjectId { get; set; }
        public string SubjectName { get; set; } = string.Empty;
        public string? SubjectCode { get; set; }
        public string Title { get; set; } = string.Empty;
        public string Version { get; set; } = string.Empty;
        public string? Description { get; set; }
        public string? TextbookReference { get; set; }
        public int ChapterCount { get; set; }
        public int TopicCount { get; set; }
        public int TotalEstimatedPeriods { get; set; }
        public DateTime LastUpdated { get; set; }
        public string Status { get; set; } = "Draft";
        public bool HasPdf { get; set; }
        public string? PdfFileName { get; set; }
        public long? PdfFileSizeBytes { get; set; }
        public int TeachingPlanCount { get; set; }
        public bool IsStructureLocked { get; set; }
    }

    public class SyllabusDetailDto : SyllabusListItemDto
    {
        public string CampusName { get; set; } = string.Empty;
        public string BoardName { get; set; } = string.Empty;
        public string AcademicYearName { get; set; } = string.Empty;
        public string? PdfDownloadUrl { get; set; }
        public List<SyllabusChapterDto> Chapters { get; set; } = new();
    }

    public class SaveSyllabusTopicDto
    {
        public int? TopicId { get; set; }

        [Required(ErrorMessage = "Topic name is required.")]
        [MaxLength(200)]
        public string TopicName { get; set; } = string.Empty;

        [MaxLength(1000)]
        public string? Description { get; set; }

        public int? SequenceNo { get; set; }
    }

    public class SaveSyllabusChapterDto
    {
        public int? ChapterId { get; set; }

        [Required(ErrorMessage = "Chapter name is required.")]
        [MaxLength(200)]
        public string ChapterName { get; set; } = string.Empty;

        [MaxLength(1000)]
        public string? Description { get; set; }

        [Range(0, 10000, ErrorMessage = "Estimated periods must be a non-negative integer.")]
        public int EstimatedPeriods { get; set; }

        public int? SequenceNo { get; set; }

        public List<SaveSyllabusTopicDto> Topics { get; set; } = new();
    }

    public class SaveSyllabusRequestDto
    {
        [Range(1, int.MaxValue, ErrorMessage = "Campus is required.")]
        public int CampusId { get; set; }

        [Range(1, int.MaxValue, ErrorMessage = "Board is required.")]
        public int BoardId { get; set; }

        [Range(1, int.MaxValue, ErrorMessage = "Academic Year is required.")]
        public int AcademicYearId { get; set; }

        [Range(1, int.MaxValue, ErrorMessage = "Academic Level is required.")]
        public int AcademicLevelId { get; set; }

        [Range(1, int.MaxValue, ErrorMessage = "Group is required.")]
        public int GroupId { get; set; }

        [Range(1, int.MaxValue, ErrorMessage = "Program is required.")]
        public int ProgramId { get; set; }

        [Range(1, int.MaxValue, ErrorMessage = "Subject is required.")]
        public int SubjectId { get; set; }

        [Required(ErrorMessage = "Syllabus title is required.")]
        [MaxLength(200)]
        public string Title { get; set; } = string.Empty;

        [MaxLength(60)]
        public string Version { get; set; } = string.Empty;

        [MaxLength(2000)]
        public string? Description { get; set; }

        [MaxLength(500)]
        public string? TextbookReference { get; set; }

        [MaxLength(20)]
        public string Status { get; set; } = "Draft";

        public List<SaveSyllabusChapterDto> Chapters { get; set; } = new();
    }

    public class UpdateSyllabusStatusRequestDto
    {
        [Required(ErrorMessage = "Status is required.")]
        [MaxLength(20)]
        public string Status { get; set; } = string.Empty;
    }

    public class DuplicateSyllabusRequestDto
    {
        [MaxLength(200)]
        public string? Title { get; set; }

        [MaxLength(60)]
        public string? Version { get; set; }
    }

    public class SyllabusPdfUploadResponseDto
    {
        public int SyllabusId { get; set; }
        public string PdfFileName { get; set; } = string.Empty;
        public long PdfFileSizeBytes { get; set; }
        public string PdfDownloadUrl { get; set; } = string.Empty;
    }

    // =========================================================================
    // 4. TAB 3 - TEACHING PLAN
    // =========================================================================

    public class TeachingPlanFilterDto
    {
        public int? CampusId { get; set; }
        public int? BoardId { get; set; }
        public int? AcademicYearId { get; set; }
        public int? AcademicLevelId { get; set; }
        public int? GroupId { get; set; }
        public int? ProgramId { get; set; }
        public int? SubjectId { get; set; }
        public int? SectionId { get; set; }
        public int? FacultyStaffId { get; set; }
        public string? Status { get; set; }
        public int PageNumber { get; set; } = 1;
        public int PageSize { get; set; } = 20;
    }

    public class TeachingPlanKpisDto
    {
        public int TotalTeachingPlans { get; set; }
        public int NotStartedCount { get; set; }
        public int InProgressCount { get; set; }
        public int CompletedCount { get; set; }
        public int DelayedCount { get; set; }
    }

    public class TeachingPlanTopicProgressDto
    {
        public int TopicId { get; set; }
        public string TopicName { get; set; } = string.Empty;
        public string? Description { get; set; }
        public int SequenceNo { get; set; }
        public bool IsCompleted { get; set; }
        public DateTime? CompletedAt { get; set; }
    }

    public class TeachingPlanItemDto
    {
        public int TeachingPlanId { get; set; }
        public int CollegeId { get; set; }
        public int CampusId { get; set; }
        public int SyllabusId { get; set; }
        public string SyllabusTitle { get; set; } = string.Empty;
        public string SyllabusVersion { get; set; } = string.Empty;
        public int ChapterId { get; set; }
        public string ChapterName { get; set; } = string.Empty;
        public int ChapterSequenceNo { get; set; }
        public int SubjectId { get; set; }
        public string SubjectName { get; set; } = string.Empty;
        public int AcademicLevelId { get; set; }
        public string AcademicLevelName { get; set; } = string.Empty;
        public int GroupId { get; set; }
        public string GroupName { get; set; } = string.Empty;
        public int ProgramId { get; set; }
        public string ProgramName { get; set; } = string.Empty;
        public int SectionId { get; set; }
        public string SectionName { get; set; } = string.Empty;
        public int FacultyStaffId { get; set; }
        public string FacultyName { get; set; } = string.Empty;
        public DateTime PlannedStartDate { get; set; }
        public DateTime PlannedCompletionDate { get; set; }
        public int EstimatedPeriods { get; set; }
        public string? Remarks { get; set; }
        public int TopicCount { get; set; }
        public int CompletedTopicCount { get; set; }
        public bool ChapterCompleted { get; set; }
        public int? ActualPeriods { get; set; }
        public DateTime? ActualCompletionDate { get; set; }
        public string? TeachingRemarks { get; set; }
        public int ProgressPercentage { get; set; }
        public string Status { get; set; } = "Not Started";
        public bool IsDelayed { get; set; }
        public int DaysOverdue { get; set; }
        public string DisplayStatus { get; set; } = "Not Started";
        public DateTime UpdatedAt { get; set; }
        public List<TeachingPlanTopicProgressDto> Topics { get; set; } = new();
    }

    public class TeachingPlanPagedResponseDto
    {
        public TeachingPlanKpisDto Kpis { get; set; } = new();
        public PagedResult<TeachingPlanItemDto> Plans { get; set; } = new();
    }

    public class SaveTeachingPlanRequestDto
    {
        [Range(1, int.MaxValue, ErrorMessage = "Published syllabus is required.")]
        public int SyllabusId { get; set; }

        [Range(1, int.MaxValue, ErrorMessage = "Chapter is required.")]
        public int ChapterId { get; set; }

        [Range(1, int.MaxValue, ErrorMessage = "Section is required.")]
        public int SectionId { get; set; }

        [Range(1, int.MaxValue, ErrorMessage = "Assigned faculty is required.")]
        public int FacultyStaffId { get; set; }

        [Required(ErrorMessage = "Planned start date is required.")]
        public DateTime PlannedStartDate { get; set; }

        [Required(ErrorMessage = "Planned completion date is required.")]
        public DateTime PlannedCompletionDate { get; set; }

        [Range(0, 10000, ErrorMessage = "Estimated periods must be a non-negative integer.")]
        public int EstimatedPeriods { get; set; }

        [MaxLength(1000)]
        public string? Remarks { get; set; }
    }

    // =========================================================================
    // 5. TAB 4 - PROGRESS TRACKING
    // =========================================================================

    public class ProgressTrackingKpisDto
    {
        public int TotalPlannedChapters { get; set; }
        public int CompletedCount { get; set; }
        public int InProgressCount { get; set; }
        public int NotStartedCount { get; set; }
        public int OverallCompletionPercentage { get; set; }
    }

    public class ProgressTrackingPagedResponseDto
    {
        public ProgressTrackingKpisDto Kpis { get; set; } = new();
        public PagedResult<TeachingPlanItemDto> Items { get; set; } = new();
    }

    public class UpdateTeachingProgressRequestDto
    {
        public List<int> CompletedTopicIds { get; set; } = new();
        public bool ChapterCompleted { get; set; }

        [Range(0, 10000, ErrorMessage = "Actual teaching periods must be a non-negative integer.")]
        public int? ActualPeriods { get; set; }

        public DateTime? ActualCompletionDate { get; set; }

        [MaxLength(1000)]
        public string? TeachingRemarks { get; set; }
    }

    // =========================================================================
    // 6. PDF CHAPTER & TOPIC EXTRACTION (PREVIEW BEFORE SAVE)
    // =========================================================================

    public class ExtractedSyllabusTopicDto
    {
        public string TopicName { get; set; } = string.Empty;
        public string? Description { get; set; }
        public int SequenceNo { get; set; }
    }

    public class ExtractedSyllabusChapterDto
    {
        public string ChapterName { get; set; } = string.Empty;
        public string? Description { get; set; }
        public int EstimatedPeriods { get; set; }
        public int SequenceNo { get; set; }
        public List<ExtractedSyllabusTopicDto> Topics { get; set; } = new();
    }

    public class SyllabusPdfExtractionResponseDto
    {
        public string ExtractionMode { get; set; } = "Text";
        public string FileName { get; set; } = string.Empty;
        public long FileSizeBytes { get; set; }
        public int PageCount { get; set; }
        public List<string> Warnings { get; set; } = new();
        public List<ExtractedSyllabusChapterDto> Chapters { get; set; } = new();
    }
}
