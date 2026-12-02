using System;
using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;

namespace CollegeManagement.API.Models.Canteen
{
    [Table("CanteenSettings")]
    public class CanteenSetting
    {
        [Key]
        [DatabaseGenerated(DatabaseGeneratedOption.Identity)]
        public int SettingId { get; set; }

        [Required]
        public int CollegeId { get; set; } = 1;

        [Required]
        public int CampusId { get; set; } = 1;

        [Required]
        [MaxLength(50)]
        public string Category { get; set; } = "General";

        [Required]
        [MaxLength(100)]
        public string SettingKey { get; set; } = string.Empty;

        [Required]
        public string SettingValueJson { get; set; } = "{}";

        public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
    }
}
