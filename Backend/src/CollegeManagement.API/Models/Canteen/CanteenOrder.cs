using System;
using System.Collections.Generic;
using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;

namespace CollegeManagement.API.Models.Canteen
{
    [Table("CanteenOrders")]
    public class CanteenOrder
    {
        [Key]
        [MaxLength(50)]
        public string OrderId { get; set; } = string.Empty;

        [Required]
        public int CollegeId { get; set; } = 1;

        [Required]
        public int CampusId { get; set; } = 1;

        [Required]
        public int OutletId { get; set; }

        public int? UserId { get; set; }

        public int? SlotId { get; set; }

        [Required]
        [MaxLength(20)]
        public string Token { get; set; } = string.Empty;

        [Required]
        [MaxLength(100)]
        public string CustomerName { get; set; } = string.Empty;

        [Required]
        [MaxLength(30)]
        public string CustomerRole { get; set; } = "Student";

        [MaxLength(50)]
        public string? RollNo { get; set; }

        [MaxLength(100)]
        public string? Department { get; set; }

        [MaxLength(20)]
        public string? CustomerPhone { get; set; }

        [MaxLength(100)]
        public string? CustomerEmail { get; set; }

        [Column(TypeName = "decimal(10,2)")]
        public decimal Subtotal { get; set; }

        [Column(TypeName = "decimal(10,2)")]
        public decimal TaxAmount { get; set; }

        [Column(TypeName = "decimal(10,2)")]
        public decimal PackagingFee { get; set; }

        [Column(TypeName = "decimal(10,2)")]
        public decimal TotalAmount { get; set; }

        [Required]
        [MaxLength(30)]
        public string Status { get; set; } = "Placed";

        public string? CancellationReason { get; set; }

        [MaxLength(500)]
        public string? Notes { get; set; }

        public DateTime OrderDate { get; set; } = DateTime.UtcNow;

        public DateTime? UpdatedAt { get; set; }

        [ForeignKey(nameof(OutletId))]
        public virtual CanteenOutlet? Outlet { get; set; }

        [ForeignKey(nameof(UserId))]
        public virtual User? User { get; set; }

        public virtual ICollection<CanteenOrderItem> Items { get; set; } = new List<CanteenOrderItem>();
        public virtual ICollection<CanteenOrderTimeline> Timeline { get; set; } = new List<CanteenOrderTimeline>();
        public virtual ICollection<CanteenPaymentTransaction> Payments { get; set; } = new List<CanteenPaymentTransaction>();
    }

    [Table("CanteenOrderItems")]
    public class CanteenOrderItem
    {
        [Key]
        [DatabaseGenerated(DatabaseGeneratedOption.Identity)]
        public int OrderItemId { get; set; }

        [Required]
        [MaxLength(50)]
        public string OrderId { get; set; } = string.Empty;

        [Required]
        public int MenuItemId { get; set; }

        [Required]
        [MaxLength(150)]
        public string ItemName { get; set; } = string.Empty;

        [MaxLength(100)]
        public string? VariantName { get; set; }

        [Column(TypeName = "decimal(10,2)")]
        public decimal UnitPrice { get; set; }

        public int Quantity { get; set; } = 1;

        [Column(TypeName = "decimal(10,2)")]
        public decimal TotalPrice { get; set; }

        [ForeignKey(nameof(OrderId))]
        public virtual CanteenOrder? Order { get; set; }
    }

    [Table("CanteenOrderTimelines")]
    public class CanteenOrderTimeline
    {
        [Key]
        [DatabaseGenerated(DatabaseGeneratedOption.Identity)]
        public int TimelineId { get; set; }

        [Required]
        [MaxLength(50)]
        public string OrderId { get; set; } = string.Empty;

        [Required]
        [MaxLength(30)]
        public string Status { get; set; } = string.Empty;

        [MaxLength(500)]
        public string? Note { get; set; }

        public DateTime Timestamp { get; set; } = DateTime.UtcNow;

        [ForeignKey(nameof(OrderId))]
        public virtual CanteenOrder? Order { get; set; }
    }

    [Table("CanteenPaymentTransactions")]
    public class CanteenPaymentTransaction
    {
        [Key]
        [MaxLength(60)]
        public string TransactionId { get; set; } = string.Empty;

        [Required]
        [MaxLength(50)]
        public string OrderId { get; set; } = string.Empty;

        [Required]
        [MaxLength(30)]
        public string Method { get; set; } = "UPI";

        [Required]
        [MaxLength(20)]
        public string Status { get; set; } = "Paid";

        [Column(TypeName = "decimal(10,2)")]
        public decimal Amount { get; set; }

        public DateTime? PaidAt { get; set; } = DateTime.UtcNow;

        [ForeignKey(nameof(OrderId))]
        public virtual CanteenOrder? Order { get; set; }
    }
}
