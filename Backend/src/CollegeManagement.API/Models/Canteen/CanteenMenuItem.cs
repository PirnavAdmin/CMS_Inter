using System;
using System.Collections.Generic;
using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;

namespace CollegeManagement.API.Models.Canteen
{
    [Table("CanteenMenuItems")]
    public class CanteenMenuItem
    {
        [Key]
        [DatabaseGenerated(DatabaseGeneratedOption.Identity)]
        public int MenuItemId { get; set; }

        [Required]
        public int CollegeId { get; set; } = 1;

        [Required]
        public int CampusId { get; set; } = 1;

        [Required]
        public int OutletId { get; set; }

        [Required]
        public int CategoryId { get; set; }

        [Required]
        [MaxLength(30)]
        public string Code { get; set; } = string.Empty;

        [Required]
        [MaxLength(150)]
        public string Name { get; set; } = string.Empty;

        [MaxLength(1000)]
        public string? Description { get; set; }

        [Required]
        [MaxLength(20)]
        public string FoodType { get; set; } = "Veg";

        [Column(TypeName = "decimal(10,2)")]
        public decimal Price { get; set; }

        [Column(TypeName = "decimal(5,2)")]
        public decimal DiscountPercent { get; set; } = 0.00m;

        public int DailyCapacity { get; set; } = 100;

        public int RemainingCapacity { get; set; } = 100;

        public int ExtraCapacityToday { get; set; } = 0;

        [Column(TypeName = "date")]
        public DateTime? LastResetDate { get; set; }

        [Required]
        [MaxLength(20)]
        public string Availability { get; set; } = "Available";

        [Required]
        [MaxLength(20)]
        public string Status { get; set; } = "Active";

        [Required]
        [MaxLength(20)]
        public string PublicationStatus { get; set; } = "Published";

        [MaxLength(50)]
        public string? ServingSize { get; set; }

        [MaxLength(50)]
        public string? Calories { get; set; }

        public string? ImageUrl { get; set; }

        public string? AllergensJson { get; set; }

        public string? WorkingDaysJson { get; set; }

        [MaxLength(10)]
        public string? StartTime { get; set; }

        [MaxLength(10)]
        public string? EndTime { get; set; }

        public int HistoricalOrderCount { get; set; } = 0;

        public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

        public DateTime? UpdatedAt { get; set; }

        [ForeignKey(nameof(OutletId))]
        public virtual CanteenOutlet? Outlet { get; set; }

        [ForeignKey(nameof(CategoryId))]
        public virtual CanteenCategory? Category { get; set; }

        public virtual ICollection<CanteenMenuItemVariant> Variants { get; set; } = new List<CanteenMenuItemVariant>();
        public virtual ICollection<CanteenMenuItemAddon> AddOns { get; set; } = new List<CanteenMenuItemAddon>();
    }

    [Table("CanteenMenuItemVariants")]
    public class CanteenMenuItemVariant
    {
        [Key]
        [DatabaseGenerated(DatabaseGeneratedOption.Identity)]
        public int VariantId { get; set; }

        [Required]
        public int MenuItemId { get; set; }

        [Required]
        [MaxLength(100)]
        public string Name { get; set; } = string.Empty;

        [Column(TypeName = "decimal(10,2)")]
        public decimal Price { get; set; }

        [ForeignKey(nameof(MenuItemId))]
        public virtual CanteenMenuItem? MenuItem { get; set; }
    }

    [Table("CanteenMenuItemAddons")]
    public class CanteenMenuItemAddon
    {
        [Key]
        [DatabaseGenerated(DatabaseGeneratedOption.Identity)]
        public int AddonId { get; set; }

        [Required]
        public int MenuItemId { get; set; }

        [Required]
        [MaxLength(100)]
        public string Name { get; set; } = string.Empty;

        [Column(TypeName = "decimal(10,2)")]
        public decimal Price { get; set; }

        [ForeignKey(nameof(MenuItemId))]
        public virtual CanteenMenuItem? MenuItem { get; set; }
    }
}
