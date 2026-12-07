using System;
using System.Collections.Generic;
using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;

namespace CollegeManagement.API.Models.Canteen
{
    [Table("CanteenWallets")]
    public class CanteenWallet
    {
        [Key]
        [DatabaseGenerated(DatabaseGeneratedOption.Identity)]
        public int WalletId { get; set; }

        [Required]
        public int CollegeId { get; set; } = 1;

        [Required]
        public int CampusId { get; set; } = 1;

        [Required]
        public int UserId { get; set; }

        [Column(TypeName = "decimal(12,2)")]
        public decimal Balance { get; set; } = 0.00m;

        [Column(TypeName = "decimal(12,2)")]
        public decimal TotalCredited { get; set; } = 0.00m;

        [Column(TypeName = "decimal(12,2)")]
        public decimal TotalDebited { get; set; } = 0.00m;

        [Required]
        [MaxLength(20)]
        public string Status { get; set; } = "Active"; // Active, Frozen

        public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

        public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;

        public int? UpdatedByUserId { get; set; }

        [ForeignKey(nameof(UserId))]
        public User? User { get; set; }

        public ICollection<CanteenWalletTopUpRequest> TopUpRequests { get; set; } = new List<CanteenWalletTopUpRequest>();
        public ICollection<CanteenWalletTransaction> Transactions { get; set; } = new List<CanteenWalletTransaction>();
    }

    [Table("CanteenWalletTopUpRequests")]
    public class CanteenWalletTopUpRequest
    {
        [Key]
        [DatabaseGenerated(DatabaseGeneratedOption.Identity)]
        public int TopUpRequestId { get; set; }

        [Required]
        [MaxLength(40)]
        public string RequestCode { get; set; } = string.Empty;

        [Required]
        public int CollegeId { get; set; } = 1;

        [Required]
        public int CampusId { get; set; } = 1;

        [Required]
        public int WalletId { get; set; }

        [Required]
        public int UserId { get; set; }

        [Required]
        [Column(TypeName = "decimal(12,2)")]
        public decimal Amount { get; set; }

        [Required]
        [MaxLength(30)]
        public string UtrNumber { get; set; } = string.Empty;

        [MaxLength(30)]
        public string? ActiveUtrLock { get; private set; }

        [Required]
        [MaxLength(30)]
        public string PaymentMode { get; set; } = "UPI";

        [MaxLength(255)]
        public string? ProofFileName { get; set; }

        [MaxLength(500)]
        public string? ProofStoragePath { get; set; }

        [MaxLength(100)]
        public string? ProofContentType { get; set; }

        [Required]
        [MaxLength(30)]
        public string Status { get; set; } = "Pending"; // Pending, Approved, Rejected

        [MaxLength(300)]
        public string? Remarks { get; set; }

        public DateTime SubmittedAt { get; set; } = DateTime.UtcNow;

        public int? ReviewedByUserId { get; set; }

        [MaxLength(150)]
        public string? ReviewedByName { get; set; }

        [MaxLength(60)]
        public string? ReviewedByRole { get; set; }

        public DateTime? ReviewedAt { get; set; }

        [MaxLength(300)]
        public string? RejectionReason { get; set; }

        [ForeignKey(nameof(WalletId))]
        public CanteenWallet? Wallet { get; set; }

        [ForeignKey(nameof(UserId))]
        public User? User { get; set; }
    }

    [Table("CanteenWalletTransactions")]
    public class CanteenWalletTransaction
    {
        [Key]
        [DatabaseGenerated(DatabaseGeneratedOption.Identity)]
        public int TransactionId { get; set; }

        [Required]
        [MaxLength(45)]
        public string TransactionCode { get; set; } = string.Empty;

        [Required]
        public int CollegeId { get; set; } = 1;

        [Required]
        public int CampusId { get; set; } = 1;

        [Required]
        public int WalletId { get; set; }

        [Required]
        public int UserId { get; set; }

        [Required]
        [MaxLength(10)]
        public string TransactionType { get; set; } = "CREDIT"; // CREDIT, DEBIT

        [Required]
        [MaxLength(30)]
        public string Category { get; set; } = "TOPUP"; // TOPUP, ORDER_PAYMENT, ORDER_REFUND, ADMIN_ADJUSTMENT, TRANSFER_IN, TRANSFER_OUT

        [Required]
        [Column(TypeName = "decimal(12,2)")]
        public decimal Amount { get; set; }

        [Required]
        [Column(TypeName = "decimal(12,2)")]
        public decimal BalanceBefore { get; set; }

        [Required]
        [Column(TypeName = "decimal(12,2)")]
        public decimal BalanceAfter { get; set; }

        [Required]
        [MaxLength(300)]
        public string UsedFor { get; set; } = string.Empty;

        [MaxLength(40)]
        public string? ReferenceType { get; set; }

        [MaxLength(64)]
        public string? ReferenceId { get; set; }

        [MaxLength(30)]
        public string? UtrNumber { get; set; }

        public int? PerformedByUserId { get; set; }

        [MaxLength(150)]
        public string? PerformedByName { get; set; }

        [MaxLength(60)]
        public string? PerformedByRole { get; set; }

        public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

        [ForeignKey(nameof(WalletId))]
        public CanteenWallet? Wallet { get; set; }

        [ForeignKey(nameof(UserId))]
        public User? User { get; set; }
    }
}
