using System;
using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;

namespace CollegeManagement.API.Models.Tenancy
{
    [Table("Tenants")]
    public class TenantRecord
    {
        [Key]
        [DatabaseGenerated(DatabaseGeneratedOption.None)]
        public int CollegeId { get; set; }

        [Required]
        [MaxLength(50)]
        public string CollegeCode { get; set; } = string.Empty;

        [Required]
        [MaxLength(200)]
        public string CollegeName { get; set; } = string.Empty;

        [Required]
        [MaxLength(100)]
        public string DatabaseName { get; set; } = string.Empty;

        [Required]
        [MaxLength(1000)]
        public string ConnectionString { get; set; } = string.Empty;

        [Required]
        [MaxLength(30)]
        public string Status { get; set; } = "Active";

        public bool IsActive { get; set; } = true;

        public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

        public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
    }
}
