using System;
using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;

namespace CollegeManagement.API.Models.Tenancy
{
    [Table("TenantMigrationHistory")]
    public class TenantMigrationHistoryEntry
    {
        [Key]
        [DatabaseGenerated(DatabaseGeneratedOption.Identity)]
        public long Id { get; set; }

        public int CollegeId { get; set; }

        [Required]
        [MaxLength(200)]
        public string MigrationKey { get; set; } = string.Empty;

        public DateTime AppliedAt { get; set; } = DateTime.UtcNow;

        public bool Success { get; set; }

        public string? Details { get; set; }
    }
}
