using System;
using System.Collections.Generic;
using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;

namespace CollegeManagement.API.Models.Syllabus
{
    [Table("Syllabi")]
    public class Syllabus
    {
        [Key]
        public int SyllabusId { get; set; }

        public int CollegeId { get; set; }
        public int CampusId { get; set; }
        public int BoardId { get; set; }
        public int AcademicYearId { get; set; }
        public int AcademicLevelId { get; set; }
        public int GroupId { get; set; }
        public int ProgramId { get; set; }
        public int SubjectId { get; set; }

        [Required]
        [MaxLength(200)]
        public string Title { get; set; } = string.Empty;

        [Required]
        [MaxLength(60)]
        public string Version { get; set; } = string.Empty;

        [MaxLength(2000)]
        public string? Description { get; set; }

        [MaxLength(500)]
        public string? TextbookReference { get; set; }

        [MaxLength(255)]
        public string? PdfFileName { get; set; }

        [MaxLength(500)]
        public string? PdfFilePath { get; set; }

        public long? PdfFileSizeBytes { get; set; }

        [Required]
        [MaxLength(20)]
        public string Status { get; set; } = "Draft";

        public bool IsDeleted { get; set; }
        public int? CreatedBy { get; set; }
        public int? UpdatedBy { get; set; }
        public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
        public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;

        public virtual ICollection<SyllabusChapter> Chapters { get; set; } = new List<SyllabusChapter>();
        public virtual ICollection<SyllabusTeachingPlan> TeachingPlans { get; set; } = new List<SyllabusTeachingPlan>();
    }

    [Table("SyllabusChapters")]
    public class SyllabusChapter
    {
        [Key]
        public int ChapterId { get; set; }

        public int SyllabusId { get; set; }

        [Required]
        [MaxLength(200)]
        public string ChapterName { get; set; } = string.Empty;

        [MaxLength(1000)]
        public string? Description { get; set; }

        public int EstimatedPeriods { get; set; }
        public int SequenceNo { get; set; } = 1;
        public bool IsDeleted { get; set; }
        public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
        public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;

        [ForeignKey(nameof(SyllabusId))]
        public virtual Syllabus? Syllabus { get; set; }

        public virtual ICollection<SyllabusTopic> Topics { get; set; } = new List<SyllabusTopic>();
    }

    [Table("SyllabusTopics")]
    public class SyllabusTopic
    {
        [Key]
        public int TopicId { get; set; }

        public int ChapterId { get; set; }
        public int SyllabusId { get; set; }

        [Required]
        [MaxLength(200)]
        public string TopicName { get; set; } = string.Empty;

        [MaxLength(1000)]
        public string? Description { get; set; }

        public int SequenceNo { get; set; } = 1;
        public bool IsDeleted { get; set; }
        public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
        public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;

        [ForeignKey(nameof(ChapterId))]
        public virtual SyllabusChapter? Chapter { get; set; }
    }

    [Table("SyllabusTeachingPlans")]
    public class SyllabusTeachingPlan
    {
        [Key]
        public int TeachingPlanId { get; set; }

        public int CollegeId { get; set; }
        public int CampusId { get; set; }
        public int SyllabusId { get; set; }
        public int ChapterId { get; set; }
        public int SectionId { get; set; }
        public int FacultyStaffId { get; set; }

        [Column(TypeName = "date")]
        public DateTime PlannedStartDate { get; set; }

        [Column(TypeName = "date")]
        public DateTime PlannedCompletionDate { get; set; }

        public int EstimatedPeriods { get; set; }

        [MaxLength(1000)]
        public string? Remarks { get; set; }

        public bool ChapterCompleted { get; set; }
        public int? ActualPeriods { get; set; }

        [Column(TypeName = "date")]
        public DateTime? ActualCompletionDate { get; set; }

        [MaxLength(1000)]
        public string? TeachingRemarks { get; set; }

        public int ProgressPercentage { get; set; }

        [Required]
        [MaxLength(20)]
        public string Status { get; set; } = "Not Started";

        public bool IsDeleted { get; set; }
        public int? CreatedBy { get; set; }
        public int? UpdatedBy { get; set; }
        public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
        public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;

        [ForeignKey(nameof(SyllabusId))]
        public virtual Syllabus? Syllabus { get; set; }

        [ForeignKey(nameof(ChapterId))]
        public virtual SyllabusChapter? Chapter { get; set; }

        public virtual ICollection<SyllabusTeachingPlanTopicProgress> TopicProgressItems { get; set; } = new List<SyllabusTeachingPlanTopicProgress>();
    }

    [Table("SyllabusTeachingPlanTopicProgress")]
    public class SyllabusTeachingPlanTopicProgress
    {
        [Key]
        public int ProgressId { get; set; }

        public int TeachingPlanId { get; set; }
        public int TopicId { get; set; }
        public bool IsCompleted { get; set; }
        public DateTime? CompletedAt { get; set; }
        public int? UpdatedBy { get; set; }
        public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;

        [ForeignKey(nameof(TeachingPlanId))]
        public virtual SyllabusTeachingPlan? TeachingPlan { get; set; }

        [ForeignKey(nameof(TopicId))]
        public virtual SyllabusTopic? Topic { get; set; }
    }
}
