using System;
using System.Collections.Generic;
using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;

namespace CollegeManagement.API.Models.Examinations
{
    [Table("PreviousYearPapers")]
    public class PreviousYearPaper
    {
        [Key]
        public int PaperRecordId { get; set; }

        [Required]
        public int CollegeId { get; set; }

        public int? CampusId { get; set; }

        public int? BoardId { get; set; }

        public int? AcademicYearId { get; set; }

        [StringLength(100)]
        public string? AcademicYearName { get; set; }

        [Required]
        [StringLength(100)]
        public string ExamCategory { get; set; } = string.Empty;

        [Required]
        [StringLength(50)]
        public string ExamCategoryType { get; set; } = string.Empty;

        [Required]
        public int ExaminationYear { get; set; }

        [Required]
        [StringLength(200)]
        public string ExaminationName { get; set; } = string.Empty;

        [StringLength(50)]
        public string? ExaminationCode { get; set; }

        public int? GroupId { get; set; }

        [StringLength(150)]
        public string? GroupName { get; set; }

        public int? SubjectId { get; set; }

        [StringLength(200)]
        public string? SubjectName { get; set; }

        [StringLength(50)]
        public string? SubjectCode { get; set; }

        [Required]
        [StringLength(200)]
        public string BaseFileName { get; set; } = string.Empty;

        [Required]
        [StringLength(30)]
        public string UploadStatus { get; set; } = "Uploaded";

        public DateTime LastUploadedAt { get; set; } = DateTime.UtcNow;

        public int? CreatedByUserId { get; set; }

        public int? UpdatedByUserId { get; set; }

        public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

        public DateTime? UpdatedAt { get; set; }

        public bool IsDeleted { get; set; } = false;

        public virtual ICollection<PreviousYearPaperProgram> Programs { get; set; } = new List<PreviousYearPaperProgram>();

        public virtual ICollection<PreviousYearPaperAcademicLevel> AcademicLevels { get; set; } = new List<PreviousYearPaperAcademicLevel>();

        public virtual ICollection<PreviousYearPaperFile> Files { get; set; } = new List<PreviousYearPaperFile>();
    }

    [Table("PreviousYearPaperPrograms")]
    public class PreviousYearPaperProgram
    {
        [Key]
        public int Id { get; set; }

        [Required]
        public int PaperRecordId { get; set; }

        [Required]
        public int ProgramId { get; set; }

        [StringLength(150)]
        public string ProgramName { get; set; } = string.Empty;

        [ForeignKey(nameof(PaperRecordId))]
        public virtual PreviousYearPaper PaperRecord { get; set; } = null!;
    }

    [Table("PreviousYearPaperAcademicLevels")]
    public class PreviousYearPaperAcademicLevel
    {
        [Key]
        public int Id { get; set; }

        [Required]
        public int PaperRecordId { get; set; }

        [Required]
        public int AcademicLevelId { get; set; }

        [StringLength(150)]
        public string AcademicLevelName { get; set; } = string.Empty;

        [ForeignKey(nameof(PaperRecordId))]
        public virtual PreviousYearPaper PaperRecord { get; set; } = null!;
    }

    [Table("PreviousYearPaperFiles")]
    public class PreviousYearPaperFile
    {
        [Key]
        public int FileId { get; set; }

        [Required]
        public int PaperRecordId { get; set; }

        [Required]
        public int CollegeId { get; set; }

        [Required]
        [StringLength(255)]
        public string FileName { get; set; } = string.Empty;

        [Required]
        [StringLength(255)]
        public string OriginalName { get; set; } = string.Empty;

        [Required]
        [StringLength(500)]
        public string StoredRelativePath { get; set; } = string.Empty;

        [Required]
        [StringLength(100)]
        public string MimeType { get; set; } = "application/pdf";

        public long FileSizeBytes { get; set; }

        [StringLength(64)]
        public string? Sha256Hash { get; set; }

        public int DisplayOrder { get; set; }

        public int? UploadedByUserId { get; set; }

        public DateTime UploadedAt { get; set; } = DateTime.UtcNow;

        public bool IsDeleted { get; set; } = false;

        [ForeignKey(nameof(PaperRecordId))]
        public virtual PreviousYearPaper PaperRecord { get; set; } = null!;
    }
}
