using System;
using System.Collections.Generic;
using System.IO;
using System.Threading;
using System.Threading.Tasks;
using CollegeManagement.API.DTOs.Canteen.Wallet;

namespace CollegeManagement.API.Services.Interfaces.Canteen
{
    public interface ICanteenWalletService
    {
        Task<WalletSummaryDto> GetOrCreateMyWalletAsync(int userId, int campusId, int collegeId, CancellationToken ct = default);

        Task<PagedWalletTransactionsDto> GetMyTransactionsAsync(
            int userId,
            int campusId,
            string? type = null,
            string? category = null,
            string? search = null,
            int page = 1,
            int pageSize = 25,
            CancellationToken ct = default);

        Task<IReadOnlyList<WalletTopUpRequestDto>> GetMyTopUpRequestsAsync(int userId, int campusId, CancellationToken ct = default);

        Task<WalletTopUpRequestDto> SubmitTopUpRequestAsync(
            int userId,
            int campusId,
            int collegeId,
            SubmitWalletTopUpFormDto dto,
            CancellationToken ct = default);

        Task<IReadOnlyList<WalletAccountItemDto>> GetAllWalletsAsync(
            int campusId,
            string? search = null,
            string? userCategory = null,
            CancellationToken ct = default);

        Task<PagedWalletTransactionsDto> GetWalletTransactionsByWalletIdAsync(
            int walletId,
            int campusId,
            string? type = null,
            string? category = null,
            int page = 1,
            int pageSize = 25,
            CancellationToken ct = default);

        Task<IReadOnlyList<WalletTopUpRequestDto>> GetTopUpRequestsAsync(
            int campusId,
            string? status = null,
            string? search = null,
            CancellationToken ct = default);

        Task<WalletTopUpRequestDto> ReviewTopUpRequestAsync(
            int topUpRequestId,
            int campusId,
            ReviewWalletTopUpDto dto,
            int reviewerUserId,
            string reviewerName,
            string reviewerRole,
            CancellationToken ct = default);

        Task<WalletTransactionDto> AdjustWalletBalanceAsync(
            int walletId,
            int? targetUserId,
            int campusId,
            int collegeId,
            AdminAdjustWalletDto dto,
            int adminUserId,
            string adminName,
            string adminRole,
            CancellationToken ct = default);

        Task<IReadOnlyList<WalletTransferRecipientDto>> SearchTransferRecipientsAsync(
            int currentUserId,
            int campusId,
            string query,
            CancellationToken ct = default);

        Task<WalletTransactionDto> TransferBalanceAsync(
            int senderUserId,
            int campusId,
            int collegeId,
            WalletTransferDto dto,
            CancellationToken ct = default);

        Task<WalletTransactionDto> DebitForOrderAsync(
            int userId,
            int campusId,
            int collegeId,
            string orderId,
            decimal amount,
            string usedFor,
            string performedByName,
            CancellationToken ct = default);

        Task<WalletTransactionDto?> RefundOrderToWalletAsync(
            int userId,
            int campusId,
            int collegeId,
            string orderId,
            decimal amount,
            string reason,
            string performedByName,
            CancellationToken ct = default);

        Task EnsureSufficientBalanceForOrderAsync(
            int userId,
            int campusId,
            int collegeId,
            decimal amount,
            CancellationToken ct = default);

        Task<(Stream Stream, string ContentType, string FileName)?> OpenProofStreamAsync(
            int topUpRequestId,
            int campusId,
            int requesterUserId,
            bool isPrivilegedReviewer,
            CancellationToken ct = default);
    }
}
