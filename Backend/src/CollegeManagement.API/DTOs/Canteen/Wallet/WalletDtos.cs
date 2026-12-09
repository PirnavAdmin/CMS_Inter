using System;
using System.Collections.Generic;
using System.ComponentModel.DataAnnotations;
using Microsoft.AspNetCore.Http;

namespace CollegeManagement.API.DTOs.Canteen.Wallet
{
    public class WalletSummaryDto
    {
        public int WalletId { get; set; }
        public int UserId { get; set; }
        public int CampusId { get; set; }
        public string UserName { get; set; } = string.Empty;
        public string UserRole { get; set; } = string.Empty;
        public string? Identifier { get; set; }
        public decimal Balance { get; set; }
        public decimal TotalCredited { get; set; }
        public decimal TotalDebited { get; set; }
        public decimal PendingTopUpAmount { get; set; }
        public int PendingTopUpCount { get; set; }
        public string Status { get; set; } = "Active";
        public bool CampusWalletEnabled { get; set; } = true;
        public bool IsTransferable { get; set; } = true;
        public decimal MaxWalletBalance { get; set; } = 10000.00m;
        public decimal MinTopUpAmount { get; set; } = 50.00m;
        public decimal MaxTopUpAmount { get; set; } = 5000.00m;
        public string PolicyNotice { get; set; } = string.Empty;
        public string UpiVpa { get; set; } = string.Empty;
        public string UpiMerchantName { get; set; } = string.Empty;
        public DateTime UpdatedAt { get; set; }
    }

    public class SubmitWalletTopUpFormDto
    {
        [Range(1, 50000, ErrorMessage = "Top-up amount must be greater than zero.")]
        public decimal Amount { get; set; }

        [Required(ErrorMessage = "UTR / UPI Reference Number is required.")]
        [StringLength(30, MinimumLength = 6, ErrorMessage = "Please enter a valid UTR / transaction reference number.")]
        public string UtrNumber { get; set; } = string.Empty;

        [MaxLength(30)]
        public string PaymentMode { get; set; } = "UPI";

        [MaxLength(300)]
        public string? Remarks { get; set; }

        public IFormFile? ReceiptFile { get; set; }
    }

    public class WalletTopUpRequestDto
    {
        public int TopUpRequestId { get; set; }
        public string RequestCode { get; set; } = string.Empty;
        public int WalletId { get; set; }
        public int UserId { get; set; }
        public int CampusId { get; set; }
        public string UserName { get; set; } = string.Empty;
        public string UserEmail { get; set; } = string.Empty;
        public string UserRole { get; set; } = string.Empty;
        public string? Identifier { get; set; }
        public decimal Amount { get; set; }
        public string UtrNumber { get; set; } = string.Empty;
        public string PaymentMode { get; set; } = "UPI";
        public bool HasProof { get; set; }
        public string? ProofFileName { get; set; }
        public string? ProofContentType { get; set; }
        public string? ProofUrl { get; set; }
        public string Status { get; set; } = "Pending";
        public string? Remarks { get; set; }
        public DateTime SubmittedAt { get; set; }
        public int? ReviewedByUserId { get; set; }
        public string? ReviewedByName { get; set; }
        public string? ReviewedByRole { get; set; }
        public DateTime? ReviewedAt { get; set; }
        public string? RejectionReason { get; set; }
    }

    public class ReviewWalletTopUpDto
    {
        public bool Approve { get; set; }

        [MaxLength(300)]
        public string? Reason { get; set; }
    }

    public class AdminAdjustWalletDto
    {
        [Required]
        public string AdjustmentType { get; set; } = "Credit"; // Credit | Debit

        [Range(0.01, 100000, ErrorMessage = "Adjustment amount must be greater than zero.")]
        public decimal Amount { get; set; }

        [Required(ErrorMessage = "Adjustment reason is required.")]
        [StringLength(300, MinimumLength = 3, ErrorMessage = "Please provide a clear reason (minimum 3 characters).")]
        public string Reason { get; set; } = string.Empty;
    }

    public class WalletTransferDto
    {
        [Required(ErrorMessage = "Recipient email, Roll No, or Employee ID is required.")]
        [MaxLength(120)]
        public string RecipientIdentifier { get; set; } = string.Empty;

        [Range(1, 50000, ErrorMessage = "Transfer amount must be at least ₹1.")]
        public decimal Amount { get; set; }

        [MaxLength(200)]
        public string? Note { get; set; }
    }

    public class WalletTransferRecipientDto
    {
        public int UserId { get; set; }
        public string FullName { get; set; } = string.Empty;
        public string Email { get; set; } = string.Empty;
        public string RoleName { get; set; } = string.Empty;
        public string? Identifier { get; set; }
    }

    public class WalletTransactionDto
    {
        public int TransactionId { get; set; }
        public string TransactionCode { get; set; } = string.Empty;
        public int WalletId { get; set; }
        public int UserId { get; set; }
        public string TransactionType { get; set; } = "CREDIT";
        public string Category { get; set; } = "TOPUP";
        public decimal Amount { get; set; }
        public decimal BalanceBefore { get; set; }
        public decimal BalanceAfter { get; set; }
        public string UsedFor { get; set; } = string.Empty;
        public string? ReferenceType { get; set; }
        public string? ReferenceId { get; set; }
        public string? UtrNumber { get; set; }
        public string? PerformedByName { get; set; }
        public string? PerformedByRole { get; set; }
        public DateTime CreatedAt { get; set; }
    }

    public class WalletAccountItemDto
    {
        public int WalletId { get; set; }
        public int UserId { get; set; }
        public int CampusId { get; set; }
        public string FullName { get; set; } = string.Empty;
        public string Email { get; set; } = string.Empty;
        public string RoleName { get; set; } = string.Empty;
        public string UserCategory { get; set; } = "Student"; // Student | Staff
        public string? Identifier { get; set; }
        public decimal Balance { get; set; }
        public decimal TotalCredited { get; set; }
        public decimal TotalDebited { get; set; }
        public string Status { get; set; } = "Active";
        public int PendingTopUpCount { get; set; }
        public DateTime UpdatedAt { get; set; }
    }

    public class PagedWalletTransactionsDto
    {
        public IReadOnlyList<WalletTransactionDto> Items { get; set; } = Array.Empty<WalletTransactionDto>();
        public int TotalCount { get; set; }
        public int Page { get; set; }
        public int PageSize { get; set; }
    }
}
