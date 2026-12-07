using System;
using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;

namespace CollegeManagement.API.Models.Tenancy
{
    [Table("UserTenantDirectory")]
    public class UserTenantDirectoryEntry
    {
        [Key]
        [DatabaseGenerated(DatabaseGeneratedOption.Identity)]
        public long Id { get; set; }

        [Required]
        [MaxLength(255)]
        public string NormalizedIdentifier { get; set; } = string.Empty;

        [Required]
        [MaxLength(30)]
        public string IdentifierType { get; set; } = "Email";

        public int CollegeId { get; set; }

        public int? UserId { get; set; }

        [MaxLength(255)]
        public string? CanonicalEmail { get; set; }

        [MaxLength(100)]
        public string? RoleName { get; set; }

        public bool IsSuperAdmin { get; set; }

        public bool IsActive { get; set; } = true;

        public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
    }
}
