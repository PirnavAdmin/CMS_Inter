using System;
using System.Collections.Generic;
using Microsoft.AspNetCore.Http;

namespace CollegeManagement.API.DTOs.Examination
{
    public class PreviousYearPaperFilterDto
    {
        public int? CampusId { get; set; }
        public int? BoardId { get; set; }
        public int? AcademicYearId { get; set; }
        public string? ExamCategory { get; set; }
        public int? ExaminationYear { get; set; }
        public int? GroupId { get; set; }
        public int? ProgramId { get; set; }
        public int? AcademicLevelId { get; set; }
        public int? SubjectId { get; set; }
        public string? Status { get; set; }
        public string? Search { get; set; }
    }

    public class PreviousYearPaperUploadFormDto
    {
        public int? CampusId { get; set; }
        public int? BoardId { get; set; }
        public int? AcademicYearId { get; set; }
        public string? AcademicYearName { get; set; }

        public string ExamCategory { get; set; } = string.Empty;
        public string? ExamCategoryType { get; set; }

        public int ExaminationYear { get; set; }
        public string ExaminationName { get; set; } = string.Empty;
        public string? ExaminationCode { get; set; }

        public int? GroupId { get; set; }
        public string? GroupName { get; set; }

        public List<int>? ProgramIds { get; set; }
        public List<string>? ProgramNames { get; set; }

        public List<int>? AcademicLevelIds { get; set; }
        public List<string>? AcademicLevelNames { get; set; }

        public int? SubjectId { get; set; }
        public string? SubjectName { get; set; }
        public string? SubjectCode { get; set; }

        public string FileName { get; set; } = string.Empty;

        public List<int>? RetainedFileIds { get; set; }
        public List<IFormFile>? Files { get; set; }
    }

    public class PreviousYearPaperFileDto
    {
        public int Id { get; set; }
        public int FileId { get; set; }
        public int PaperRecordId { get; set; }
        public string FileName { get; set; } = string.Empty;
        public string OriginalName { get; set; } = string.Empty;
        public string MimeType { get; set; } = "application/pdf";
        public long FileSize { get; set; }
        public string FileUrl { get; set; } = string.Empty;
        public string DownloadUrl { get; set; } = string.Empty;
        public DateTime UploadedAt { get; set; }
    }

    public class PreviousYearPaperRecordDto
    {
        public int Id { get; set; }
        public int PaperRecordId { get; set; }
        public string BaseFileName { get; set; } = string.Empty;
        public int CollegeId { get; set; }
        public int? CampusId { get; set; }
        public int? BoardId { get; set; }
        public int? AcademicYearId { get; set; }
        public string AcademicYearName { get; set; } = "—";
        public string ExamCategory { get; set; } = "—";
        public string ExamCategoryType { get; set; } = string.Empty;
        public int ExaminationYear { get; set; }
        public string ExaminationName { get; set; } = "—";
        public string ExaminationCode { get; set; } = string.Empty;
        public int? GroupId { get; set; }
        public string GroupName { get; set; } = string.Empty;
        public List<string> ProgramIds { get; set; } = new();
        public List<string> ProgramNames { get; set; } = new();
        public string ProgramName { get; set; } = string.Empty;
        public List<string> AcademicLevelIds { get; set; } = new();
        public List<string> AcademicLevelNames { get; set; } = new();
        public string AcademicLevelName { get; set; } = "—";
        public int? SubjectId { get; set; }
        public string SubjectName { get; set; } = "—";
        public string SubjectCode { get; set; } = string.Empty;
        public List<PreviousYearPaperFileDto> Files { get; set; } = new();
        public string UploadStatus { get; set; } = "Uploaded";
        public DateTime LastUploadedAt { get; set; }
    }

    public class PreviousYearPaperUploadResponseDto
    {
        public PreviousYearPaperRecordDto Record { get; set; } = null!;
        public List<PreviousYearPaperFileDto> UploadedFiles { get; set; } = new();
        public List<string> FailedFiles { get; set; } = new();
        public string Message { get; set; } = string.Empty;
    }
}
