using System;
using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;

namespace CollegeManagement.API.Models.Canteen
{
    [Table("CanteenOutlets")]
    public class CanteenOutlet
    {
        [Key]
        [DatabaseGenerated(DatabaseGeneratedOption.Identity)]
        public int OutletId { get; set; }

        [Required]
        public int CollegeId { get; set; } = 1;

        [Required]
        public int CampusId { get; set; } = 1;

        [Required]
        [MaxLength(20)]
        public string Code { get; set; } = string.Empty;

        [Required]
        [MaxLength(100)]
        public string Name { get; set; } = string.Empty;

        [MaxLength(200)]
        public string? Location { get; set; }

        [MaxLength(10)]
        public string OpenTime { get; set; } = "08:00";

        [MaxLength(10)]
        public string CloseTime { get; set; } = "16:30";

        [MaxLength(50)]
        public string? FssaiLicenseNo { get; set; }

        public DateTime? FssaiValidTill { get; set; }

        [MaxLength(20)]
        public string? ContactNumber { get; set; }

        [MaxLength(20)]
        public string Status { get; set; } = "Active";

        public bool IsOrderAcceptanceEnabled { get; set; } = true;

        [Column(TypeName = "TEXT")]
        public string? WorkingDays { get; set; } = "Monday,Tuesday,Wednesday,Thursday,Friday,Saturday";

        [Column(TypeName = "TEXT")]
        public string? AdminContactJson { get; set; }

        public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

        public DateTime? UpdatedAt { get; set; }

        public virtual CanteenOutletSetting? Settings { get; set; }
    }

    [Table("CanteenOutletSettings")]
    public class CanteenOutletSetting
    {
        [Key]
        [DatabaseGenerated(DatabaseGeneratedOption.Identity)]
        public int SettingId { get; set; }

        [Required]
        public int OutletId { get; set; }

        public int AutoExpireUnpaidMinutes { get; set; } = 10;

        public int PickupHoldMinutes { get; set; } = 30;

        [MaxLength(50)]
        public string CancellationPolicy { get; set; } = "UntilAccepted";

        public bool AllowUpi { get; set; } = true;

        public bool AllowCards { get; set; } = true;

        public bool AllowWallet { get; set; } = true;

        public bool AllowCash { get; set; } = true;

        public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;

        [ForeignKey(nameof(OutletId))]
        public virtual CanteenOutlet? Outlet { get; set; }
    }

    [Table("CanteenStaffAssignments")]
    public class CanteenStaffAssignment
    {
        [Key]
        [DatabaseGenerated(DatabaseGeneratedOption.Identity)]
        public int AssignmentId { get; set; }

        [Required]
        public int CollegeId { get; set; } = 1;

        [Required]
        public int CampusId { get; set; } = 1;

        [Required]
        public int UserId { get; set; }

        [Required]
        public int OutletId { get; set; }

        [Required]
        [MaxLength(50)]
        public string Role { get; set; } = "Cashier";

        public bool IsActive { get; set; } = true;

        public DateTime AssignedAt { get; set; } = DateTime.UtcNow;

        public DateTime? UpdatedAt { get; set; }

        [ForeignKey(nameof(OutletId))]
        public virtual CanteenOutlet? Outlet { get; set; }

        [ForeignKey(nameof(UserId))]
        public virtual User? User { get; set; }
    }
}
