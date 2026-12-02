using System;
using System.Collections.Generic;
using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;

namespace CollegeManagement.API.Models.Canteen
{
    [Table("CanteenWarehouses")]
    public class CanteenWarehouse
    {
        [Key]
        [DatabaseGenerated(DatabaseGeneratedOption.Identity)]
        public int WarehouseId { get; set; }

        [Required]
        public int CollegeId { get; set; } = 1;

        [Required]
        public int CampusId { get; set; } = 1;

        [Required]
        [MaxLength(30)]
        public string Code { get; set; } = "WH-CENTRAL";

        [Required]
        [MaxLength(100)]
        public string Name { get; set; } = "Central Procurement Warehouse";

        [MaxLength(200)]
        public string? Location { get; set; } = "Campus Central Logistics Block, Ground Floor";

        public bool IsActive { get; set; } = true;

        public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

        public DateTime? UpdatedAt { get; set; }
    }

    [Table("CanteenInventoryItems")]
    public class CanteenInventoryItem
    {
        [Key]
        [DatabaseGenerated(DatabaseGeneratedOption.Identity)]
        public int ItemId { get; set; }

        [Required]
        public int CollegeId { get; set; } = 1;

        [Required]
        public int CampusId { get; set; } = 1;

        public int? OutletId { get; set; }

        public int? WarehouseId { get; set; }

        [MaxLength(30)]
        public string StoreType { get; set; } = "KitchenOutlet";

        [Required]
        [MaxLength(100)]
        public string IngredientName { get; set; } = string.Empty;

        [Required]
        [MaxLength(50)]
        public string Category { get; set; } = "Groceries";

        [Column(TypeName = "decimal(10,2)")]
        public decimal AvailableQuantity { get; set; } = 0;

        [Required]
        [MaxLength(20)]
        public string Unit { get; set; } = "kg";

        [Column(TypeName = "decimal(10,2)")]
        public decimal ReorderLevel { get; set; } = 10;

        [Column(TypeName = "decimal(10,2)")]
        public decimal CostPerUnit { get; set; } = 0;

        [MaxLength(50)]
        public string? BatchNumber { get; set; }

        [Column(TypeName = "date")]
        public DateTime? ExpiryDate { get; set; }

        [Required]
        [MaxLength(30)]
        public string Status { get; set; } = "In Stock";

        public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
        public DateTime? UpdatedAt { get; set; }

        [ForeignKey(nameof(OutletId))]
        public virtual CanteenOutlet? Outlet { get; set; }

        [ForeignKey(nameof(WarehouseId))]
        public virtual CanteenWarehouse? Warehouse { get; set; }

        public virtual ICollection<CanteenStockMovement> Movements { get; set; } = new List<CanteenStockMovement>();
    }

    [Table("CanteenStockMovements")]
    public class CanteenStockMovement
    {
        [Key]
        [DatabaseGenerated(DatabaseGeneratedOption.Identity)]
        public int MovementId { get; set; }

        [Required]
        public int ItemId { get; set; }

        [Required]
        [MaxLength(30)]
        public string MovementType { get; set; } = "Stock In";

        [Column(TypeName = "decimal(10,2)")]
        public decimal Quantity { get; set; }

        [MaxLength(50)]
        public string? BatchNumber { get; set; }

        [Column(TypeName = "date")]
        public DateTime? ExpiryDate { get; set; }

        [MaxLength(50)]
        public string? Reference { get; set; }

        [Required]
        [MaxLength(500)]
        public string Reason { get; set; } = string.Empty;

        [Required]
        [MaxLength(100)]
        public string PerformedBy { get; set; } = "Campus Inventory Incharge";

        public DateTime DateTime { get; set; } = DateTime.UtcNow;

        [ForeignKey(nameof(ItemId))]
        public virtual CanteenInventoryItem? Item { get; set; }
    }

    [Table("CanteenStockRequests")]
    public class CanteenStockRequest
    {
        [Key]
        [MaxLength(50)]
        public string RequestId { get; set; } = string.Empty;

        [Required]
        public int CollegeId { get; set; } = 1;

        [Required]
        public int CampusId { get; set; } = 1;

        [Required]
        public int OutletId { get; set; }

        public int? SourceOutletId { get; set; }

        public int? WarehouseId { get; set; }

        public int? ItemId { get; set; }

        [MaxLength(50)]
        public string? ItemCode { get; set; }

        [Required]
        [MaxLength(100)]
        public string ItemName { get; set; } = string.Empty;

        [Required]
        [MaxLength(50)]
        public string Category { get; set; } = "Groceries";

        [Column(TypeName = "decimal(10,2)")]
        public decimal RequestedQuantity { get; set; }

        [Column(TypeName = "decimal(10,2)")]
        public decimal? IssuedQuantity { get; set; }

        [Required]
        [MaxLength(20)]
        public string Unit { get; set; } = "kg";

        [Required]
        [MaxLength(20)]
        public string Urgency { get; set; } = "Normal";

        [Required]
        [MaxLength(30)]
        public string Status { get; set; } = "Pending Review";

        public string? Notes { get; set; }

        public string? AdminNotes { get; set; }

        public string? RejectionReason { get; set; }

        [Column(TypeName = "date")]
        public DateTime? RequiredByDate { get; set; }

        [Required]
        [MaxLength(100)]
        public string RequestedBy { get; set; } = string.Empty;

        [MaxLength(100)]
        public string? DispatchedBy { get; set; }

        [MaxLength(100)]
        public string? ReceivedBy { get; set; }

        public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

        public DateTime? DispatchedAt { get; set; }

        public DateTime? ReceivedAt { get; set; }

        public DateTime? UpdatedAt { get; set; }

        [ForeignKey(nameof(OutletId))]
        public virtual CanteenOutlet? Outlet { get; set; }

        [ForeignKey(nameof(ItemId))]
        public virtual CanteenInventoryItem? Item { get; set; }
    }

    [Table("CanteenSuppliers")]
    public class CanteenSupplier
    {
        [Key]
        [DatabaseGenerated(DatabaseGeneratedOption.Identity)]
        public int SupplierId { get; set; }

        [Required]
        public int CollegeId { get; set; } = 1;

        [Required]
        public int CampusId { get; set; } = 1;

        [Required]
        [MaxLength(100)]
        public string Name { get; set; } = string.Empty;

        [MaxLength(100)]
        public string? ContactPerson { get; set; }

        [MaxLength(20)]
        public string? Phone { get; set; }

        [MaxLength(100)]
        public string? Email { get; set; }

        [MaxLength(255)]
        public string? Address { get; set; }

        [MaxLength(255)]
        public string? SuppliedCategories { get; set; }

        [MaxLength(50)]
        public string? Gstin { get; set; }

        [MaxLength(50)]
        public string? FssaiNumber { get; set; }

        [Required]
        [MaxLength(20)]
        public string Status { get; set; } = "Active";

        public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    }

    [Table("CanteenPurchaseOrders")]
    public class CanteenPurchaseOrder
    {
        [Key]
        [DatabaseGenerated(DatabaseGeneratedOption.Identity)]
        public int PurchaseOrderId { get; set; }

        [Required]
        public int CollegeId { get; set; } = 1;

        [Required]
        public int CampusId { get; set; } = 1;

        public int? OutletId { get; set; }

        public int? WarehouseId { get; set; }

        [ForeignKey(nameof(WarehouseId))]
        public virtual CanteenWarehouse? Warehouse { get; set; }

        [Required]
        [MaxLength(50)]
        public string PoNumber { get; set; } = string.Empty;

        public int? SupplierId { get; set; }

        [MaxLength(100)]
        public string? SupplierName { get; set; }

        [Column(TypeName = "date")]
        public DateTime OrderDate { get; set; } = DateTime.UtcNow;

        [Column(TypeName = "date")]
        public DateTime? ExpectedDelivery { get; set; }

        [Column(TypeName = "decimal(10,2)")]
        public decimal TotalAmount { get; set; }

        [Required]
        [MaxLength(30)]
        public string Status { get; set; } = "Submitted";

        public string? ItemsJson { get; set; }

        public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
        public DateTime? UpdatedAt { get; set; }

        [ForeignKey(nameof(SupplierId))]
        public virtual CanteenSupplier? Supplier { get; set; }
    }
}
