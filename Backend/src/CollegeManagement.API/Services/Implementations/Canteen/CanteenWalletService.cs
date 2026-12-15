using System;
using System.Collections.Generic;
using System.Data;
using System.IO;
using System.Linq;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using CollegeManagement.API.Data;
using CollegeManagement.API.DTOs.Canteen.Wallet;
using CollegeManagement.API.Hubs;
using CollegeManagement.API.Models;
using CollegeManagement.API.Models.Canteen;
using CollegeManagement.API.Services.Interfaces;
using CollegeManagement.API.Services.Interfaces.Canteen;
using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace CollegeManagement.API.Services.Implementations.Canteen
{
    public class CanteenWalletService : ICanteenWalletService
    {
        private static readonly Regex UtrRegex = new(@"^[A-Za-z0-9]{8,30}$", RegexOptions.Compiled);

        private readonly AppDbContext _dbContext;
        private readonly ICanteenSettingsService _settingsService;
        private readonly IPaymentProofStorageService _proofStorageService;
        private readonly ICanteenNotificationService _notificationService;
        private readonly ICanteenAuditService _auditService;
        private readonly IHubContext<NotificationHub> _hubContext;
        private readonly ILogger<CanteenWalletService> _logger;

        public CanteenWalletService(
            AppDbContext dbContext,
            ICanteenSettingsService settingsService,
            IPaymentProofStorageService proofStorageService,
            ICanteenNotificationService notificationService,
            ICanteenAuditService auditService,
            IHubContext<NotificationHub> hubContext,
            ILogger<CanteenWalletService> logger)
        {
            _dbContext = dbContext;
            _settingsService = settingsService;
            _proofStorageService = proofStorageService;
            _notificationService = notificationService;
            _auditService = auditService;
            _hubContext = hubContext;
            _logger = logger;
        }

        public async Task<WalletSummaryDto> GetOrCreateMyWalletAsync(int userId, int campusId, int collegeId, CancellationToken ct = default)
        {
            if (userId <= 0) throw new UnauthorizedAccessException("Valid user identity is required.");

            var wallet = await EnsureWalletExistsAsync(userId, campusId, collegeId, ct);
            var user = await LoadUserWithDetailsAsync(userId, ct);
            var config = await _settingsService.GetPublicPaymentConfigAsync(campusId);

            var pendingTopUps = await _dbContext.CanteenWalletTopUpRequests
                .AsNoTracking()
                .Where(r => r.WalletId == wallet.WalletId && r.Status == "Pending")
                .Select(r => r.Amount)
                .ToListAsync(ct);

            return new WalletSummaryDto
            {
                WalletId = wallet.WalletId,
                UserId = wallet.UserId,
                CampusId = wallet.CampusId,
                UserName = user?.FullName ?? "Campus User",
                UserRole = user?.Role?.RoleName ?? "Student",
                Identifier = ResolveUserIdentifier(user),
                Balance = wallet.Balance,
                TotalCredited = wallet.TotalCredited,
                TotalDebited = wallet.TotalDebited,
                PendingTopUpAmount = pendingTopUps.Sum(),
                PendingTopUpCount = pendingTopUps.Count,
                Status = wallet.Status,
                CampusWalletEnabled = config.CampusWalletEnabled,
                IsTransferable = config.WalletIsTransferable,
                MaxWalletBalance = config.CampusWalletMaxBalance,
                MinTopUpAmount = config.WalletMinTopUpAmount,
                MaxTopUpAmount = config.WalletMaxTopUpAmount,
                PolicyNotice = config.WalletNonRefundableNotice,
                UpiVpa = config.UpiVpa,
                UpiMerchantName = config.UpiMerchantName,
                UpdatedAt = wallet.UpdatedAt
            };
        }

        public async Task<PagedWalletTransactionsDto> GetMyTransactionsAsync(
            int userId,
            int campusId,
            string? type = null,
            string? category = null,
            string? search = null,
            int page = 1,
            int pageSize = 25,
            CancellationToken ct = default)
        {
            var wallet = await _dbContext.CanteenWallets
                .AsNoTracking()
                .FirstOrDefaultAsync(w => w.CampusId == campusId && w.UserId == userId, ct);

            if (wallet == null)
            {
                return new PagedWalletTransactionsDto { Page = page, PageSize = pageSize };
            }

            return await QueryWalletTransactionsAsync(wallet.WalletId, type, category, search, page, pageSize, ct);
        }

        public async Task<IReadOnlyList<WalletTopUpRequestDto>> GetMyTopUpRequestsAsync(int userId, int campusId, CancellationToken ct = default)
        {
            var rows = await _dbContext.CanteenWalletTopUpRequests
                .AsNoTracking()
                .Include(r => r.User)!.ThenInclude(u => u!.Role)
                .Include(r => r.User)!.ThenInclude(u => u!.Student)
                .Include(r => r.User)!.ThenInclude(u => u!.Staff)
                .Where(r => r.CampusId == campusId && r.UserId == userId)
                .OrderByDescending(r => r.SubmittedAt)
                .Take(50)
                .ToListAsync(ct);

            return rows.Select(MapTopUpDto).ToList();
        }

        public async Task<WalletTopUpRequestDto> SubmitTopUpRequestAsync(
            int userId,
            int campusId,
            int collegeId,
            SubmitWalletTopUpFormDto dto,
            CancellationToken ct = default)
        {
            if (userId <= 0) throw new UnauthorizedAccessException("Valid user identity is required.");

            var config = await _settingsService.GetPublicPaymentConfigAsync(campusId);
            if (!config.CampusWalletEnabled)
            {
                throw new InvalidOperationException("Campus Wallet is currently disabled by Canteen Administration.");
            }

            if (dto.Amount < config.WalletMinTopUpAmount || dto.Amount > config.WalletMaxTopUpAmount)
            {
                throw new InvalidOperationException(
                    $"Top-up amount must be between ₹{config.WalletMinTopUpAmount:F0} and ₹{config.WalletMaxTopUpAmount:F0}.");
            }

            var cleanUtr = (dto.UtrNumber ?? string.Empty).Trim().ToUpperInvariant();
            if (!UtrRegex.IsMatch(cleanUtr))
            {
                throw new ArgumentException("Please enter a valid UTR / transaction reference (8-30 alphanumeric characters, e.g., 12-digit UPI UTR).");
            }

            if (dto.ReceiptFile == null || dto.ReceiptFile.Length == 0)
            {
                throw new ArgumentException("Please upload the payment screenshot or receipt image/PDF for verification.");
            }

            var validatedProof = await _proofStorageService.ValidateAndBufferAsync(dto.ReceiptFile, ct);
            if (!validatedProof.IsValid)
            {
                throw new ArgumentException(validatedProof.ErrorMessage ?? "Invalid receipt attachment. Allowed formats: JPG, PNG, PDF (max 5 MB).");
            }

            var wallet = await EnsureWalletExistsAsync(userId, campusId, collegeId, ct);
            if (!string.Equals(wallet.Status, "Active", StringComparison.OrdinalIgnoreCase))
            {
                throw new InvalidOperationException("Your wallet is currently frozen. Please contact the Canteen Manager.");
            }

            var projectedBalance = wallet.Balance + dto.Amount;
            if (config.CampusWalletMaxBalance > 0 && projectedBalance > config.CampusWalletMaxBalance)
            {
                throw new InvalidOperationException(
                    $"Adding ₹{dto.Amount:F2} would exceed the maximum allowed wallet balance of ₹{config.CampusWalletMaxBalance:F2}.");
            }

            var duplicateOrderUtr = await _dbContext.CanteenPaymentTransactions
                .AsNoTracking()
                .AnyAsync(p => p.TransactionId == cleanUtr || p.TransactionId == $"UTR-{cleanUtr}", ct);
            if (duplicateOrderUtr)
            {
                throw new InvalidOperationException($"UTR '{cleanUtr}' has already been used for a canteen order payment.");
            }

            var duplicateWalletUtr = await _dbContext.CanteenWalletTopUpRequests
                .AsNoTracking()
                .AnyAsync(r => r.CampusId == campusId && r.UtrNumber == cleanUtr && r.Status != "Rejected", ct);
            if (duplicateWalletUtr)
            {
                throw new InvalidOperationException($"UTR '{cleanUtr}' is already pending verification or approved.");
            }

            StoredPaymentProofFile? storedProof = null;
            var now = DateTime.UtcNow;
            var requestCode = $"WLT-REQ-{now:yyyyMMdd}-{Guid.NewGuid().ToString("N")[..6].ToUpperInvariant()}";

            try
            {
                storedProof = await _proofStorageService.SaveValidatedFileAsync(validatedProof, userId, now, ct);

                var entity = new CanteenWalletTopUpRequest
                {
                    RequestCode = requestCode,
                    CollegeId = collegeId > 0 ? collegeId : wallet.CollegeId,
                    CampusId = campusId,
                    WalletId = wallet.WalletId,
                    UserId = userId,
                    Amount = Math.Round(dto.Amount, 2),
                    UtrNumber = cleanUtr,
                    PaymentMode = string.IsNullOrWhiteSpace(dto.PaymentMode) ? "UPI" : dto.PaymentMode.Trim(),
                    ProofFileName = validatedProof.SanitizedOriginalFileName,
                    ProofStoragePath = storedProof.StorageRelativePath,
                    ProofContentType = validatedProof.CanonicalContentType,
                    Status = "Pending",
                    Remarks = string.IsNullOrWhiteSpace(dto.Remarks) ? null : dto.Remarks.Trim(),
                    SubmittedAt = now
                };

                _dbContext.CanteenWalletTopUpRequests.Add(entity);
                await _dbContext.SaveChangesAsync(ct);
                _dbContext.Entry(entity).State = EntityState.Detached;

                var user = await LoadUserWithDetailsAsync(userId, ct);
                var userLabel = user?.FullName ?? $"User #{userId}";

                await _auditService.LogActionAsync(
                    campusId,
                    userId,
                    userLabel,
                    "WALLET_TOPUP_SUBMITTED",
                    "CanteenWalletTopUpRequest",
                    entity.RequestCode,
                    $"Submitted wallet top-up request {entity.RequestCode} for ₹{entity.Amount:F2} with UTR {cleanUtr}."
                );

                // Notify Admin, Canteen Manager, and Cashier for verification
                await _notificationService.NotifyOutletAsync(
                    outletId: 0,
                    targetRole: "Cashier",
                    title: "Wallet Top-Up Pending Verification",
                    message: $"{userLabel} submitted a ₹{entity.Amount:F2} wallet top-up (UTR: {cleanUtr}). Please verify receipt and approve.",
                    category: "Wallet",
                    type: "Info",
                    actionUrl: "/admin-dashboard/canteen/wallets?tab=pending",
                    entityId: entity.TopUpRequestId.ToString(),
                    entityType: "WalletTopUp",
                    campusId: campusId);

                await BroadcastWalletSignalRAsync(campusId, userId, "TopUpSubmitted", entity.TopUpRequestId, wallet.Balance);

                return MapTopUpDto(entity, user);
            }
            catch
            {
                _proofStorageService.DeleteStoredFileQuietly(storedProof?.StorageRelativePath);
                throw;
            }
        }

        public async Task<IReadOnlyList<WalletAccountItemDto>> GetAllWalletsAsync(
            int campusId,
            string? search = null,
            string? userCategory = null,
            CancellationToken ct = default)
        {
            var walletsByUserId = await _dbContext.CanteenWallets
                .AsNoTracking()
                .Where(w => w.CampusId == campusId)
                .ToDictionaryAsync(w => w.UserId, ct);

            var pendingCountsByUser = await _dbContext.CanteenWalletTopUpRequests
                .AsNoTracking()
                .Where(r => r.CampusId == campusId && r.Status == "Pending")
                .GroupBy(r => r.UserId)
                .Select(g => new { UserId = g.Key, Count = g.Count() })
                .ToDictionaryAsync(x => x.UserId, x => x.Count, ct);

            var campusUsers = await _dbContext.Users
                .AsNoTracking()
                .Include(u => u.Role)
                .Include(u => u.Student)
                .Include(u => u.Staff)
                .Where(u => u.IsActive &&
                    ((u.Student != null && (u.Student.CampusId == campusId || u.Student.CampusId == null)) ||
                     (u.Staff != null && (u.Staff.CampusId == campusId || u.Staff.CampusId == null)) ||
                     walletsByUserId.Keys.Contains(u.UserId)))
                .ToListAsync(ct);

            var items = campusUsers.Select(u =>
            {
                walletsByUserId.TryGetValue(u.UserId, out var w);
                pendingCountsByUser.TryGetValue(u.UserId, out var pendingCount);
                var roleName = u.Role?.RoleName ?? (u.Student != null ? "Student" : "Staff");
                var category = u.Student != null || roleName.Equals("Student", StringComparison.OrdinalIgnoreCase)
                    ? "Student"
                    : "Staff";

                return new WalletAccountItemDto
                {
                    WalletId = w?.WalletId ?? 0,
                    UserId = u.UserId,
                    CampusId = campusId,
                    FullName = u.FullName,
                    Email = u.Email,
                    RoleName = roleName,
                    UserCategory = category,
                    Identifier = ResolveUserIdentifier(u),
                    Balance = w?.Balance ?? 0.00m,
                    TotalCredited = w?.TotalCredited ?? 0.00m,
                    TotalDebited = w?.TotalDebited ?? 0.00m,
                    Status = w?.Status ?? "Active",
                    PendingTopUpCount = pendingCount,
                    UpdatedAt = w?.UpdatedAt ?? u.CreatedAt
                };
            });

            if (!string.IsNullOrWhiteSpace(userCategory) && !userCategory.Equals("ALL", StringComparison.OrdinalIgnoreCase))
            {
                items = items.Where(i => i.UserCategory.Equals(userCategory, StringComparison.OrdinalIgnoreCase));
            }

            if (!string.IsNullOrWhiteSpace(search))
            {
                var q = search.Trim().ToLowerInvariant();
                items = items.Where(i =>
                    i.FullName.ToLowerInvariant().Contains(q) ||
                    i.Email.ToLowerInvariant().Contains(q) ||
                    i.RoleName.ToLowerInvariant().Contains(q) ||
                    (!string.IsNullOrWhiteSpace(i.Identifier) && i.Identifier.ToLowerInvariant().Contains(q)));
            }

            return items
                .OrderByDescending(i => i.PendingTopUpCount > 0)
                .ThenByDescending(i => i.Balance)
                .ThenBy(i => i.FullName)
                .ToList();
        }

        public async Task<PagedWalletTransactionsDto> GetWalletTransactionsByWalletIdAsync(
            int walletId,
            int campusId,
            string? type = null,
            string? category = null,
            int page = 1,
            int pageSize = 25,
            CancellationToken ct = default)
        {
            var wallet = await _dbContext.CanteenWallets
                .AsNoTracking()
                .FirstOrDefaultAsync(w => w.WalletId == walletId && w.CampusId == campusId, ct);

            if (wallet == null)
            {
                return new PagedWalletTransactionsDto { Page = page, PageSize = pageSize };
            }

            return await QueryWalletTransactionsAsync(wallet.WalletId, type, category, null, page, pageSize, ct);
        }

        public async Task<IReadOnlyList<WalletTopUpRequestDto>> GetTopUpRequestsAsync(
            int campusId,
            string? status = null,
            string? search = null,
            CancellationToken ct = default)
        {
            var query = _dbContext.CanteenWalletTopUpRequests
                .AsNoTracking()
                .Include(r => r.User)!.ThenInclude(u => u!.Role)
                .Include(r => r.User)!.ThenInclude(u => u!.Student)
                .Include(r => r.User)!.ThenInclude(u => u!.Staff)
                .Where(r => r.CampusId == campusId);

            if (!string.IsNullOrWhiteSpace(status) && !status.Equals("ALL", StringComparison.OrdinalIgnoreCase))
            {
                query = query.Where(r => r.Status == status);
            }

            var list = await query
                .OrderBy(r => r.Status == "Pending" ? 0 : 1)
                .ThenByDescending(r => r.SubmittedAt)
                .Take(200)
                .ToListAsync(ct);

            var dtos = list.Select(MapTopUpDto);

            if (!string.IsNullOrWhiteSpace(search))
            {
                var q = search.Trim().ToLowerInvariant();
                dtos = dtos.Where(d =>
                    d.RequestCode.ToLowerInvariant().Contains(q) ||
                    d.UtrNumber.ToLowerInvariant().Contains(q) ||
                    d.UserName.ToLowerInvariant().Contains(q) ||
                    d.UserEmail.ToLowerInvariant().Contains(q) ||
                    (!string.IsNullOrWhiteSpace(d.Identifier) && d.Identifier.ToLowerInvariant().Contains(q)));
            }

            return dtos.ToList();
        }

        public async Task<WalletTopUpRequestDto> ReviewTopUpRequestAsync(
            int topUpRequestId,
            int campusId,
            ReviewWalletTopUpDto dto,
            int reviewerUserId,
            string reviewerName,
            string reviewerRole,
            CancellationToken ct = default)
        {
            if (!dto.Approve && string.IsNullOrWhiteSpace(dto.Reason))
            {
                throw new ArgumentException("A rejection reason is required when rejecting a wallet top-up request.");
            }

            var strategy = _dbContext.Database.CreateExecutionStrategy();
            CanteenWalletTopUpRequest? reviewedEntity = null;
            decimal updatedBalance = 0m;

            await strategy.ExecuteAsync(async () =>
            {
                await using var txn = await _dbContext.Database.BeginTransactionAsync(IsolationLevel.ReadCommitted, ct);
                _dbContext.ChangeTracker.Clear();
                try
                {
                    // Lock top-up request row so Admin / Canteen Manager / Cashier cannot double-approve concurrently
                    var request = await _dbContext.CanteenWalletTopUpRequests
                        .FromSqlInterpolated(
                            $@"SELECT * FROM `CanteenWalletTopUpRequests`
                               WHERE `TopUpRequestId` = {topUpRequestId} AND `CampusId` = {campusId}
                               LIMIT 1
                               FOR UPDATE")
                        .FirstOrDefaultAsync(ct);

                    if (request == null)
                    {
                        throw new KeyNotFoundException($"Wallet top-up request #{topUpRequestId} was not found.");
                    }

                    if (!string.Equals(request.Status, "Pending", StringComparison.OrdinalIgnoreCase))
                    {
                        throw new InvalidOperationException(
                            $"This top-up request has already been {request.Status} by {request.ReviewedByName ?? "another verifier"}.");
                    }

                    var now = DateTime.UtcNow;
                    request.ReviewedByUserId = reviewerUserId > 0 ? reviewerUserId : null;
                    request.ReviewedByName = reviewerName;
                    request.ReviewedByRole = reviewerRole;
                    request.ReviewedAt = now;

                    if (dto.Approve)
                    {
                        var wallet = await LockWalletByIdAsync(request.WalletId, ct);
                        var config = await _settingsService.GetPublicPaymentConfigAsync(campusId);
                        var maxBalance = config?.CampusWalletMaxBalance > 0 ? config.CampusWalletMaxBalance : 5000m;
                        var balanceBefore = wallet.Balance;
                        var balanceAfter = balanceBefore + request.Amount;
                        if (balanceAfter > maxBalance)
                        {
                            throw new InvalidOperationException($"Approving this top-up would exceed the maximum wallet balance limit of ₹{maxBalance:F2}.");
                        }

                        wallet.Balance = balanceAfter;
                        wallet.TotalCredited += request.Amount;
                        wallet.UpdatedAt = now;
                        wallet.UpdatedByUserId = reviewerUserId > 0 ? reviewerUserId : null;

                        request.Status = "Approved";
                        request.RejectionReason = null;

                        var txnEntry = BuildLedgerEntry(
                            wallet: wallet,
                            type: "CREDIT",
                            category: "TOPUP",
                            amount: request.Amount,
                            balanceBefore: balanceBefore,
                            balanceAfter: balanceAfter,
                            usedFor: $"Wallet Top-Up Approved (UTR: {request.UtrNumber}) — Verified by {reviewerName} ({reviewerRole})",
                            referenceType: "WalletTopUp",
                            referenceId: request.RequestCode,
                            utrNumber: request.UtrNumber,
                            performedByUserId: reviewerUserId > 0 ? reviewerUserId : null,
                            performedByName: reviewerName,
                            performedByRole: reviewerRole,
                            createdAt: now);

                        _dbContext.CanteenWalletTransactions.Add(txnEntry);
                        updatedBalance = balanceAfter;
                    }
                    else
                    {
                        request.Status = "Rejected";
                        request.RejectionReason = dto.Reason!.Trim();
                        var w = await _dbContext.CanteenWallets.AsNoTracking().FirstOrDefaultAsync(x => x.WalletId == request.WalletId, ct);
                        updatedBalance = w?.Balance ?? 0m;
                    }

                    await _dbContext.SaveChangesAsync(ct);
                    await txn.CommitAsync(ct);
                    reviewedEntity = request;
                }
                catch
                {
                    await txn.RollbackAsync(ct);
                    throw;
                }
            });

            var user = await LoadUserWithDetailsAsync(reviewedEntity!.UserId, ct);

            await _auditService.LogActionAsync(
                campusId,
                reviewerUserId > 0 ? reviewerUserId : null,
                reviewerName,
                dto.Approve ? "WALLET_TOPUP_APPROVED" : "WALLET_TOPUP_REJECTED",
                "CanteenWalletTopUpRequest",
                reviewedEntity.RequestCode,
                dto.Approve
                    ? $"Approved ₹{reviewedEntity.Amount:F2} top-up (UTR: {reviewedEntity.UtrNumber}) for {user?.FullName ?? $"User #{reviewedEntity.UserId}"}. New Balance: ₹{updatedBalance:F2}."
                    : $"Rejected ₹{reviewedEntity.Amount:F2} top-up (UTR: {reviewedEntity.UtrNumber}). Reason: {reviewedEntity.RejectionReason}."
            );

            var userActionUrl = ResolveUserWalletRoute(user);
            await _notificationService.NotifyUserAsync(
                reviewedEntity.UserId,
                dto.Approve ? "Wallet Top-Up Approved" : "Wallet Top-Up Rejected",
                dto.Approve
                    ? $"₹{reviewedEntity.Amount:F2} (UTR: {reviewedEntity.UtrNumber}) has been credited to your Campus Wallet. Available balance: ₹{updatedBalance:F2}."
                    : $"Your ₹{reviewedEntity.Amount:F2} top-up request (UTR: {reviewedEntity.UtrNumber}) was rejected. Reason: {reviewedEntity.RejectionReason}",
                category: "Wallet",
                type: dto.Approve ? "Success" : "Danger",
                actionUrl: userActionUrl,
                entityId: reviewedEntity.TopUpRequestId.ToString(),
                entityType: "Wallet",
                campusId: campusId);

            await BroadcastWalletSignalRAsync(campusId, reviewedEntity.UserId, dto.Approve ? "TopUpApproved" : "TopUpRejected", reviewedEntity.TopUpRequestId, updatedBalance);

            return MapTopUpDto(reviewedEntity, user);
        }

        public async Task<WalletTransactionDto> AdjustWalletBalanceAsync(
            int walletId,
            int? targetUserId,
            int campusId,
            int collegeId,
            AdminAdjustWalletDto dto,
            int adminUserId,
            string adminName,
            string adminRole,
            CancellationToken ct = default)
        {
            var isCredit = !dto.AdjustmentType.Equals("Debit", StringComparison.OrdinalIgnoreCase);
            var cleanReason = dto.Reason.Trim();
            var amount = Math.Round(dto.Amount, 2);
            if (amount <= 0) throw new ArgumentException("Adjustment amount must be greater than zero.");

            if (walletId <= 0)
            {
                if (!targetUserId.HasValue || targetUserId.Value <= 0)
                    throw new ArgumentException("Valid walletId or userId is required.");
                var ensured = await EnsureWalletExistsAsync(targetUserId.Value, campusId, collegeId, ct);
                walletId = ensured.WalletId;
            }

            var strategy = _dbContext.Database.CreateExecutionStrategy();
            CanteenWalletTransaction? createdTxn = null;
            int ownerUserId = 0;
            decimal newBalance = 0m;

            await strategy.ExecuteAsync(async () =>
            {
                await using var txn = await _dbContext.Database.BeginTransactionAsync(IsolationLevel.ReadCommitted, ct);
                _dbContext.ChangeTracker.Clear();
                try
                {
                    var wallet = await LockWalletByIdAsync(walletId, ct);
                    if (wallet.CampusId != campusId)
                    {
                        throw new KeyNotFoundException($"Wallet #{walletId} was not found in this campus.");
                    }

                    var before = wallet.Balance;
                    decimal after;
                    if (isCredit)
                    {
                        after = before + amount;
                        wallet.TotalCredited += amount;
                    }
                    else
                    {
                        if (before < amount)
                        {
                            throw new InvalidOperationException(
                                $"Cannot debit ₹{amount:F2}; current wallet balance is only ₹{before:F2}.");
                        }
                        after = before - amount;
                        wallet.TotalDebited += amount;
                    }

                    var now = DateTime.UtcNow;
                    wallet.Balance = after;
                    wallet.UpdatedAt = now;
                    wallet.UpdatedByUserId = adminUserId > 0 ? adminUserId : null;
                    ownerUserId = wallet.UserId;
                    newBalance = after;

                    createdTxn = BuildLedgerEntry(
                        wallet: wallet,
                        type: isCredit ? "CREDIT" : "DEBIT",
                        category: "ADMIN_ADJUSTMENT",
                        amount: amount,
                        balanceBefore: before,
                        balanceAfter: after,
                        usedFor: $"Canteen Manager {(isCredit ? "Credit" : "Debit")} Adjustment: {cleanReason}",
                        referenceType: "AdminAdjustment",
                        referenceId: $"ADJ-{Guid.NewGuid().ToString("N")[..12].ToUpperInvariant()}",
                        utrNumber: null,
                        performedByUserId: adminUserId > 0 ? adminUserId : null,
                        performedByName: adminName,
                        performedByRole: adminRole,
                        createdAt: now);

                    _dbContext.CanteenWalletTransactions.Add(createdTxn);
                    await _dbContext.SaveChangesAsync(ct);
                    await txn.CommitAsync(ct);
                }
                catch
                {
                    await txn.RollbackAsync(ct);
                    throw;
                }
            });

            var owner = await LoadUserWithDetailsAsync(ownerUserId, ct);
            await _auditService.LogActionAsync(
                campusId,
                adminUserId > 0 ? adminUserId : null,
                adminName,
                "WALLET_BALANCE_ADJUSTED",
                "CanteenWallet",
                walletId.ToString(),
                $"Canteen Manager {adminName} {(isCredit ? "credited" : "debited")} ₹{amount:F2} on Wallet #{walletId} ({owner?.FullName ?? $"User #{ownerUserId}"}). Balance: ₹{createdTxn!.BalanceBefore:F2} -> ₹{newBalance:F2}. Reason: {cleanReason}"
            );

            await _notificationService.NotifyUserAsync(
                ownerUserId,
                isCredit ? "Wallet Balance Credited by Canteen Manager" : "Wallet Balance Adjusted by Canteen Manager",
                $"₹{amount:F2} was {(isCredit ? "added to" : "deducted from")} your Campus Wallet by {adminName}. Reason: {cleanReason}. Current balance: ₹{newBalance:F2}.",
                category: "Wallet",
                type: isCredit ? "Success" : "Warning",
                actionUrl: ResolveUserWalletRoute(owner),
                entityId: createdTxn.TransactionId.ToString(),
                entityType: "Wallet",
                campusId: campusId);

            await BroadcastWalletSignalRAsync(campusId, ownerUserId, "BalanceAdjusted", walletId, newBalance);

            return MapTxnDto(createdTxn);
        }

        public async Task<IReadOnlyList<WalletTransferRecipientDto>> SearchTransferRecipientsAsync(
            int currentUserId,
            int campusId,
            string query,
            CancellationToken ct = default)
        {
            var q = (query ?? string.Empty).Trim().ToLowerInvariant();
            if (q.Length < 2) return Array.Empty<WalletTransferRecipientDto>();

            var candidates = await _dbContext.Users
                .AsNoTracking()
                .Include(u => u.Role)
                .Include(u => u.Student)
                .Include(u => u.Staff)
                .Where(u => u.IsActive && u.UserId != currentUserId &&
                    ((u.Student != null && (u.Student.CampusId == campusId || u.Student.CampusId == null)) ||
                     (u.Staff != null && (u.Staff.CampusId == campusId || u.Staff.CampusId == null))))
                .ToListAsync(ct);

            return candidates
                .Where(u =>
                    u.FullName.ToLowerInvariant().Contains(q) ||
                    u.Email.ToLowerInvariant().Contains(q) ||
                    (u.Student?.RollNo != null && u.Student.RollNo.ToLowerInvariant().Contains(q)) ||
                    (u.Student?.AdmissionNo != null && u.Student.AdmissionNo.ToLowerInvariant().Contains(q)) ||
                    (u.Staff?.EmployeeId != null && u.Staff.EmployeeId.ToLowerInvariant().Contains(q)))
                .Take(10)
                .Select(u => new WalletTransferRecipientDto
                {
                    UserId = u.UserId,
                    FullName = u.FullName,
                    Email = u.Email,
                    RoleName = u.Role?.RoleName ?? (u.Student != null ? "Student" : "Staff"),
                    Identifier = ResolveUserIdentifier(u)
                })
                .ToList();
        }

        public async Task<WalletTransactionDto> TransferBalanceAsync(
            int senderUserId,
            int campusId,
            int collegeId,
            WalletTransferDto dto,
            CancellationToken ct = default)
        {
            var config = await _settingsService.GetPublicPaymentConfigAsync(campusId);
            if (!config.CampusWalletEnabled)
            {
                throw new InvalidOperationException("Campus Wallet is currently disabled.");
            }
            if (!config.WalletIsTransferable)
            {
                throw new InvalidOperationException("Wallet balance transfers are currently disabled by Canteen Administration.");
            }

            var lookup = dto.RecipientIdentifier.Trim().ToLowerInvariant();
            var recipient = await _dbContext.Users
                .AsNoTracking()
                .Include(u => u.Role)
                .Include(u => u.Student)
                .Include(u => u.Staff)
                .Where(u => u.IsActive &&
                    ((u.Student != null && (u.Student.CampusId == campusId || u.Student.CampusId == null)) ||
                     (u.Staff != null && (u.Staff.CampusId == campusId || u.Staff.CampusId == null))) &&
                    (u.Email.ToLower() == lookup ||
                     (u.Student != null && (u.Student.RollNo != null && u.Student.RollNo.ToLower() == lookup || u.Student.AdmissionNo.ToLower() == lookup)) ||
                     (u.Staff != null && u.Staff.EmployeeId.ToLower() == lookup)))
                .FirstOrDefaultAsync(ct);

            if (recipient == null)
            {
                throw new KeyNotFoundException($"No active campus user found matching '{dto.RecipientIdentifier}'.");
            }
            if (recipient.UserId == senderUserId)
            {
                throw new ArgumentException("You cannot transfer wallet balance to your own account.");
            }

            var amount = Math.Round(dto.Amount, 2);
            if (amount <= 0) throw new ArgumentException("Transfer amount must be positive.");

            var senderWallet = await EnsureWalletExistsAsync(senderUserId, campusId, collegeId, ct);
            var recipientWallet = await EnsureWalletExistsAsync(recipient.UserId, campusId, collegeId, ct);
            var senderUser = await LoadUserWithDetailsAsync(senderUserId, ct);

            var strategy = _dbContext.Database.CreateExecutionStrategy();
            CanteenWalletTransaction? senderTxn = null;
            decimal senderAfter = 0m;
            decimal recipientAfter = 0m;
            var transferRef = $"WTR-{DateTime.UtcNow:yyyyMMdd}-{Guid.NewGuid().ToString("N")[..6].ToUpperInvariant()}";

            await strategy.ExecuteAsync(async () =>
            {
                await using var txn = await _dbContext.Database.BeginTransactionAsync(IsolationLevel.ReadCommitted, ct);
                _dbContext.ChangeTracker.Clear();
                try
                {
                    // Lock lower WalletId first to avoid deadlocks on simultaneous reciprocal transfers
                    var firstId = Math.Min(senderWallet.WalletId, recipientWallet.WalletId);
                    var secondId = Math.Max(senderWallet.WalletId, recipientWallet.WalletId);
                    var firstLocked = await LockWalletByIdAsync(firstId, ct);
                    var secondLocked = await LockWalletByIdAsync(secondId, ct);

                    var lockedSender = firstLocked.WalletId == senderWallet.WalletId ? firstLocked : secondLocked;
                    var lockedRecipient = firstLocked.WalletId == recipientWallet.WalletId ? firstLocked : secondLocked;

                    if (!string.Equals(lockedSender.Status, "Active", StringComparison.OrdinalIgnoreCase))
                        throw new InvalidOperationException("Your wallet is currently frozen.");
                    if (!string.Equals(lockedRecipient.Status, "Active", StringComparison.OrdinalIgnoreCase))
                        throw new InvalidOperationException("Recipient wallet is currently frozen.");
                    if (lockedSender.Balance < amount)
                        throw new InvalidOperationException($"Insufficient wallet balance. Available: ₹{lockedSender.Balance:F2}.");
                    if (config.CampusWalletMaxBalance > 0 && lockedRecipient.Balance + amount > config.CampusWalletMaxBalance)
                        throw new InvalidOperationException($"Recipient wallet would exceed maximum balance limit of ₹{config.CampusWalletMaxBalance:F2}.");

                    var now = DateTime.UtcNow;
                    var senderBefore = lockedSender.Balance;
                    senderAfter = senderBefore - amount;
                    lockedSender.Balance = senderAfter;
                    lockedSender.TotalDebited += amount;
                    lockedSender.UpdatedAt = now;

                    var recBefore = lockedRecipient.Balance;
                    recipientAfter = recBefore + amount;
                    lockedRecipient.Balance = recipientAfter;
                    lockedRecipient.TotalCredited += amount;
                    lockedRecipient.UpdatedAt = now;

                    var noteSuffix = string.IsNullOrWhiteSpace(dto.Note) ? string.Empty : $" ({dto.Note.Trim()})";
                    senderTxn = BuildLedgerEntry(
                        wallet: lockedSender,
                        type: "DEBIT",
                        category: "TRANSFER_OUT",
                        amount: amount,
                        balanceBefore: senderBefore,
                        balanceAfter: senderAfter,
                        usedFor: $"Wallet Transfer to {recipient.FullName} ({ResolveUserIdentifier(recipient) ?? recipient.Email}){noteSuffix}",
                        referenceType: "WalletTransfer",
                        referenceId: transferRef,
                        utrNumber: null,
                        performedByUserId: senderUserId,
                        performedByName: senderUser?.FullName ?? $"User #{senderUserId}",
                        performedByRole: senderUser?.Role?.RoleName ?? "User",
                        createdAt: now);

                    var recTxn = BuildLedgerEntry(
                        wallet: lockedRecipient,
                        type: "CREDIT",
                        category: "TRANSFER_IN",
                        amount: amount,
                        balanceBefore: recBefore,
                        balanceAfter: recipientAfter,
                        usedFor: $"Wallet Transfer received from {senderUser?.FullName ?? $"User #{senderUserId}"}{noteSuffix}",
                        referenceType: "WalletTransfer",
                        referenceId: transferRef,
                        utrNumber: null,
                        performedByUserId: senderUserId,
                        performedByName: senderUser?.FullName ?? $"User #{senderUserId}",
                        performedByRole: senderUser?.Role?.RoleName ?? "User",
                        createdAt: now);

                    _dbContext.CanteenWalletTransactions.AddRange(senderTxn, recTxn);
                    await _dbContext.SaveChangesAsync(ct);
                    await txn.CommitAsync(ct);
                }
                catch
                {
                    await txn.RollbackAsync(ct);
                    throw;
                }
            });

            await _notificationService.NotifyUserAsync(
                recipient.UserId,
                "Campus Wallet Transfer Received",
                $"{senderUser?.FullName ?? "A campus user"} transferred ₹{amount:F2} to your Campus Wallet. New balance: ₹{recipientAfter:F2}.",
                category: "Wallet",
                type: "Success",
                actionUrl: ResolveUserWalletRoute(recipient),
                entityId: senderTxn!.TransactionId.ToString(),
                entityType: "Wallet",
                campusId: campusId);

            await BroadcastWalletSignalRAsync(campusId, senderUserId, "TransferSent", senderWallet.WalletId, senderAfter);
            await BroadcastWalletSignalRAsync(campusId, recipient.UserId, "TransferReceived", recipientWallet.WalletId, recipientAfter);

            return MapTxnDto(senderTxn);
        }

        public async Task EnsureSufficientBalanceForOrderAsync(
            int userId,
            int campusId,
            int collegeId,
            decimal amount,
            CancellationToken ct = default)
        {
            if (userId <= 0)
            {
                throw new InvalidOperationException("Authenticated user identity is required to pay with Campus Wallet.");
            }

            var config = await _settingsService.GetPublicPaymentConfigAsync(campusId);
            if (!config.CampusWalletEnabled)
            {
                throw new InvalidOperationException("Campus Wallet payments are currently disabled.");
            }

            var wallet = await EnsureWalletExistsAsync(userId, campusId, collegeId, ct);
            if (!string.Equals(wallet.Status, "Active", StringComparison.OrdinalIgnoreCase))
            {
                throw new InvalidOperationException("Your Campus Wallet is frozen. Please contact Canteen Administration.");
            }

            if (wallet.Balance < amount)
            {
                throw new InvalidOperationException(
                    $"Insufficient Campus Wallet balance. Available: ₹{wallet.Balance:F2}, Order Total: ₹{amount:F2}. Please add money to your wallet.");
            }
        }

        public async Task<WalletTransactionDto> DebitForOrderAsync(
            int userId,
            int campusId,
            int collegeId,
            string orderId,
            decimal amount,
            string usedFor,
            string performedByName,
            CancellationToken ct = default)
        {
            if (userId <= 0)
            {
                throw new InvalidOperationException("Authenticated user identity is required for Campus Wallet checkout.");
            }

            var ensured = await EnsureWalletExistsAsync(userId, campusId, collegeId, ct);
            var strategy = _dbContext.Database.CreateExecutionStrategy();
            CanteenWalletTransaction? createdTxn = null;
            decimal afterBalance = 0m;

            await strategy.ExecuteAsync(async () =>
            {
                await using var txn = await _dbContext.Database.BeginTransactionAsync(IsolationLevel.ReadCommitted, ct);
                _dbContext.ChangeTracker.Clear();
                try
                {
                    var existing = await _dbContext.CanteenWalletTransactions
                        .AsNoTracking()
                        .FirstOrDefaultAsync(t => t.ReferenceType == "CanteenOrder" && t.ReferenceId == orderId && t.Category == "ORDER_PAYMENT", ct);
                    if (existing != null)
                    {
                        createdTxn = existing;
                        afterBalance = existing.BalanceAfter;
                        await txn.CommitAsync(ct);
                        return;
                    }

                    var wallet = await LockWalletByIdAsync(ensured.WalletId, ct);
                    if (!string.Equals(wallet.Status, "Active", StringComparison.OrdinalIgnoreCase))
                    {
                        throw new InvalidOperationException("Your Campus Wallet is frozen.");
                    }

                    if (wallet.Balance < amount)
                    {
                        throw new InvalidOperationException(
                            $"Insufficient Campus Wallet balance. Available: ₹{wallet.Balance:F2}, Order Total: ₹{amount:F2}.");
                    }

                    var now = DateTime.UtcNow;
                    var before = wallet.Balance;
                    afterBalance = before - amount;
                    wallet.Balance = afterBalance;
                    wallet.TotalDebited += amount;
                    wallet.UpdatedAt = now;

                    createdTxn = BuildLedgerEntry(
                        wallet: wallet,
                        type: "DEBIT",
                        category: "ORDER_PAYMENT",
                        amount: amount,
                        balanceBefore: before,
                        balanceAfter: afterBalance,
                        usedFor: usedFor,
                        referenceType: "CanteenOrder",
                        referenceId: orderId,
                        utrNumber: null,
                        performedByUserId: userId,
                        performedByName: performedByName,
                        performedByRole: "Customer",
                        createdAt: now);

                    _dbContext.CanteenWalletTransactions.Add(createdTxn);
                    await _dbContext.SaveChangesAsync(ct);
                    await txn.CommitAsync(ct);
                }
                catch
                {
                    await txn.RollbackAsync(ct);
                    throw;
                }
            });

            await BroadcastWalletSignalRAsync(campusId, userId, "OrderDebited", ensured.WalletId, afterBalance);
            return MapTxnDto(createdTxn!);
        }

        public async Task<WalletTransactionDto?> RefundOrderToWalletAsync(
            int userId,
            int campusId,
            int collegeId,
            string orderId,
            decimal amount,
            string reason,
            string performedByName,
            CancellationToken ct = default)
        {
            if (userId <= 0 || amount <= 0) return null;

            var ensured = await EnsureWalletExistsAsync(userId, campusId, collegeId, ct);
            var strategy = _dbContext.Database.CreateExecutionStrategy();
            CanteenWalletTransaction? createdTxn = null;
            decimal afterBalance = 0m;

            await strategy.ExecuteAsync(async () =>
            {
                await using var txn = await _dbContext.Database.BeginTransactionAsync(IsolationLevel.ReadCommitted, ct);
                _dbContext.ChangeTracker.Clear();
                try
                {
                    var alreadyRefunded = await _dbContext.CanteenWalletTransactions
                        .AsNoTracking()
                        .FirstOrDefaultAsync(t => t.ReferenceType == "CanteenOrder" && t.ReferenceId == orderId && t.Category == "ORDER_REFUND", ct);
                    if (alreadyRefunded != null)
                    {
                        createdTxn = alreadyRefunded;
                        afterBalance = alreadyRefunded.BalanceAfter;
                        await txn.CommitAsync(ct);
                        return;
                    }

                    var wallet = await LockWalletByIdAsync(ensured.WalletId, ct);
                    var now = DateTime.UtcNow;
                    var before = wallet.Balance;
                    afterBalance = before + amount;
                    wallet.Balance = afterBalance;
                    wallet.TotalCredited += amount;
                    wallet.UpdatedAt = now;

                    createdTxn = BuildLedgerEntry(
                        wallet: wallet,
                        type: "CREDIT",
                        category: "ORDER_REFUND",
                        amount: amount,
                        balanceBefore: before,
                        balanceAfter: afterBalance,
                        usedFor: $"Order Cancelled Wallet Reversal #{orderId}: {reason}",
                        referenceType: "CanteenOrder",
                        referenceId: orderId,
                        utrNumber: null,
                        performedByUserId: null,
                        performedByName: performedByName,
                        performedByRole: "System",
                        createdAt: now);

                    _dbContext.CanteenWalletTransactions.Add(createdTxn);
                    await _dbContext.SaveChangesAsync(ct);
                    await txn.CommitAsync(ct);
                }
                catch
                {
                    await txn.RollbackAsync(ct);
                    throw;
                }
            });

            var owner = await LoadUserWithDetailsAsync(userId, ct);
            await _notificationService.NotifyUserAsync(
                userId,
                "Order Amount Credited Back to Wallet",
                $"₹{amount:F2} from cancelled order #{orderId} has been credited back to your Campus Wallet. New balance: ₹{afterBalance:F2}.",
                category: "Wallet",
                type: "Info",
                actionUrl: ResolveUserWalletRoute(owner),
                entityId: orderId,
                entityType: "Wallet",
                campusId: campusId);

            await BroadcastWalletSignalRAsync(campusId, userId, "OrderRefunded", ensured.WalletId, afterBalance);
            return createdTxn == null ? null : MapTxnDto(createdTxn);
        }

        public async Task<(Stream Stream, string ContentType, string FileName)?> OpenProofStreamAsync(
            int topUpRequestId,
            int campusId,
            int requesterUserId,
            bool isPrivilegedReviewer,
            CancellationToken ct = default)
        {
            var req = await _dbContext.CanteenWalletTopUpRequests
                .AsNoTracking()
                .FirstOrDefaultAsync(r => r.TopUpRequestId == topUpRequestId && r.CampusId == campusId, ct);

            if (req == null || string.IsNullOrWhiteSpace(req.ProofStoragePath))
            {
                return null;
            }

            if (!isPrivilegedReviewer && req.UserId != requesterUserId)
            {
                throw new UnauthorizedAccessException("You are not authorized to view this payment proof.");
            }

            var stream = _proofStorageService.OpenReadStreamIfValid(req.ProofStoragePath, out _);
            if (stream == null)
            {
                return null;
            }

            return (
                stream,
                string.IsNullOrWhiteSpace(req.ProofContentType) ? "application/octet-stream" : req.ProofContentType,
                string.IsNullOrWhiteSpace(req.ProofFileName) ? $"receipt_{req.RequestCode}" : req.ProofFileName
            );
        }

        // ---- Private Helpers ----

        private async Task<CanteenWallet> EnsureWalletExistsAsync(int userId, int campusId, int collegeId, CancellationToken ct)
        {
            var existing = await _dbContext.CanteenWallets
                .AsNoTracking()
                .FirstOrDefaultAsync(w => w.CampusId == campusId && w.UserId == userId, ct);
            if (existing != null) return existing;

            var now = DateTime.UtcNow;
            var created = new CanteenWallet
            {
                CollegeId = collegeId > 0 ? collegeId : 1,
                CampusId = campusId > 0 ? campusId : 1,
                UserId = userId,
                Balance = 0.00m,
                TotalCredited = 0.00m,
                TotalDebited = 0.00m,
                Status = "Active",
                CreatedAt = now,
                UpdatedAt = now
            };

            try
            {
                _dbContext.CanteenWallets.Add(created);
                await _dbContext.SaveChangesAsync(ct);
                _dbContext.Entry(created).State = EntityState.Detached;
                return created;
            }
            catch (DbUpdateException)
            {
                _dbContext.Entry(created).State = EntityState.Detached;
                var concurrent = await _dbContext.CanteenWallets
                    .AsNoTracking()
                    .FirstOrDefaultAsync(w => w.CampusId == campusId && w.UserId == userId, ct);
                if (concurrent != null) return concurrent;
                throw;
            }
        }

        private async Task<CanteenWallet> LockWalletByIdAsync(int walletId, CancellationToken ct)
        {
            var wallet = await _dbContext.CanteenWallets
                .FromSqlInterpolated($"SELECT * FROM `CanteenWallets` WHERE `WalletId` = {walletId} LIMIT 1 FOR UPDATE")
                .FirstOrDefaultAsync(ct);
            return wallet ?? throw new KeyNotFoundException($"Wallet #{walletId} not found.");
        }

        private async Task<PagedWalletTransactionsDto> QueryWalletTransactionsAsync(
            int walletId,
            string? type,
            string? category,
            string? search,
            int page,
            int pageSize,
            CancellationToken ct)
        {
            var safePage = Math.Max(1, page);
            var safeSize = Math.Clamp(pageSize, 1, 100);

            var query = _dbContext.CanteenWalletTransactions
                .AsNoTracking()
                .Where(t => t.WalletId == walletId);

            if (!string.IsNullOrWhiteSpace(type) && !type.Equals("ALL", StringComparison.OrdinalIgnoreCase))
            {
                var upperType = type.Trim().ToUpperInvariant();
                query = query.Where(t => t.TransactionType == upperType);
            }

            if (!string.IsNullOrWhiteSpace(category) && !category.Equals("ALL", StringComparison.OrdinalIgnoreCase))
            {
                var upperCat = category.Trim().ToUpperInvariant();
                query = query.Where(t => t.Category == upperCat);
            }

            if (!string.IsNullOrWhiteSpace(search))
            {
                var q = search.Trim().ToLowerInvariant();
                query = query.Where(t =>
                    t.UsedFor.ToLower().Contains(q) ||
                    t.TransactionCode.ToLower().Contains(q) ||
                    (t.ReferenceId != null && t.ReferenceId.ToLower().Contains(q)) ||
                    (t.UtrNumber != null && t.UtrNumber.ToLower().Contains(q)));
            }

            var totalCount = await query.CountAsync(ct);
            var rows = await query
                .OrderByDescending(t => t.CreatedAt)
                .ThenByDescending(t => t.TransactionId)
                .Skip((safePage - 1) * safeSize)
                .Take(safeSize)
                .ToListAsync(ct);

            return new PagedWalletTransactionsDto
            {
                Items = rows.Select(MapTxnDto).ToList(),
                TotalCount = totalCount,
                Page = safePage,
                PageSize = safeSize
            };
        }

        private static CanteenWalletTransaction BuildLedgerEntry(
            CanteenWallet wallet,
            string type,
            string category,
            decimal amount,
            decimal balanceBefore,
            decimal balanceAfter,
            string usedFor,
            string? referenceType,
            string? referenceId,
            string? utrNumber,
            int? performedByUserId,
            string? performedByName,
            string? performedByRole,
            DateTime createdAt)
        {
            return new CanteenWalletTransaction
            {
                TransactionCode = $"WTX-{createdAt:yyyyMMdd}-{Guid.NewGuid().ToString("N")[..8].ToUpperInvariant()}",
                CollegeId = wallet.CollegeId,
                CampusId = wallet.CampusId,
                WalletId = wallet.WalletId,
                UserId = wallet.UserId,
                TransactionType = type,
                Category = category,
                Amount = Math.Round(amount, 2),
                BalanceBefore = Math.Round(balanceBefore, 2),
                BalanceAfter = Math.Round(balanceAfter, 2),
                UsedFor = usedFor.Length > 300 ? usedFor[..300] : usedFor,
                ReferenceType = referenceType,
                ReferenceId = referenceId,
                UtrNumber = utrNumber,
                PerformedByUserId = performedByUserId,
                PerformedByName = performedByName,
                PerformedByRole = performedByRole,
                CreatedAt = createdAt
            };
        }

        private async Task<User?> LoadUserWithDetailsAsync(int userId, CancellationToken ct)
        {
            return await _dbContext.Users
                .AsNoTracking()
                .Include(u => u.Role)
                .Include(u => u.Student)
                .Include(u => u.Staff)
                .FirstOrDefaultAsync(u => u.UserId == userId, ct);
        }

        private static string? ResolveUserIdentifier(User? user)
        {
            if (user == null) return null;
            if (!string.IsNullOrWhiteSpace(user.Student?.RollNo)) return user.Student.RollNo;
            if (!string.IsNullOrWhiteSpace(user.Student?.AdmissionNo)) return user.Student.AdmissionNo;
            if (!string.IsNullOrWhiteSpace(user.Staff?.EmployeeId)) return user.Staff.EmployeeId;
            return null;
        }

        private static string ResolveUserWalletRoute(User? user)
        {
            var role = (user?.Role?.RoleName ?? string.Empty).Trim().ToLowerInvariant();
            if (role == "student") return "/student-dashboard/canteen/wallet";
            if (role.Contains("non-teaching") || role.Contains("nonteaching") || role.Contains("reception"))
                return "/non-teaching-dashboard/canteen/wallet";
            return "/faculty-dashboard/canteen/wallet";
        }

        private static WalletTopUpRequestDto MapTopUpDto(CanteenWalletTopUpRequest r)
            => MapTopUpDto(r, r.User);

        private static WalletTopUpRequestDto MapTopUpDto(CanteenWalletTopUpRequest r, User? userOverride)
        {
            var resolvedUser = userOverride ?? r.User;
            return new WalletTopUpRequestDto
            {
                TopUpRequestId = r.TopUpRequestId,
                RequestCode = r.RequestCode,
                WalletId = r.WalletId,
                UserId = r.UserId,
                CampusId = r.CampusId,
                UserName = resolvedUser?.FullName ?? $"User #{r.UserId}",
                UserEmail = resolvedUser?.Email ?? string.Empty,
                UserRole = resolvedUser?.Role?.RoleName ?? (resolvedUser?.Student != null ? "Student" : "Staff"),
                Identifier = ResolveUserIdentifier(resolvedUser),
                Amount = r.Amount,
                UtrNumber = r.UtrNumber,
                PaymentMode = r.PaymentMode,
                HasProof = !string.IsNullOrWhiteSpace(r.ProofStoragePath),
                ProofFileName = r.ProofFileName,
                ProofContentType = r.ProofContentType,
                ProofUrl = !string.IsNullOrWhiteSpace(r.ProofStoragePath)
                    ? $"/api/v1/canteen-wallets/topups/{r.TopUpRequestId}/proof"
                    : null,
                Status = r.Status,
                Remarks = r.Remarks,
                SubmittedAt = r.SubmittedAt,
                ReviewedByUserId = r.ReviewedByUserId,
                ReviewedByName = r.ReviewedByName,
                ReviewedByRole = r.ReviewedByRole,
                ReviewedAt = r.ReviewedAt,
                RejectionReason = r.RejectionReason
            };
        }

        private static WalletTransactionDto MapTxnDto(CanteenWalletTransaction t)
        {
            return new WalletTransactionDto
            {
                TransactionId = t.TransactionId,
                TransactionCode = t.TransactionCode,
                WalletId = t.WalletId,
                UserId = t.UserId,
                TransactionType = t.TransactionType,
                Category = t.Category,
                Amount = t.Amount,
                BalanceBefore = t.BalanceBefore,
                BalanceAfter = t.BalanceAfter,
                UsedFor = t.UsedFor,
                ReferenceType = t.ReferenceType,
                ReferenceId = t.ReferenceId,
                UtrNumber = t.UtrNumber,
                PerformedByName = t.PerformedByName,
                PerformedByRole = t.PerformedByRole,
                CreatedAt = t.CreatedAt
            };
        }

        private async Task BroadcastWalletSignalRAsync(int campusId, int userId, string action, int entityId, decimal balance)
        {
            try
            {
                var payload = new { action, entityId, userId, balance, campusId };
                if (userId > 0)
                {
                    await _hubContext.Clients.Group($"User_{userId}").SendAsync("ReceiveCanteenWalletUpdate", payload);
                }
                if (campusId > 0)
                {
                    await _hubContext.Clients.Group($"Campus_{campusId}").SendAsync("ReceiveCanteenWalletUpdate", payload);
                }
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "SignalR wallet broadcast failed for User {UserId}, Campus {CampusId}", userId, campusId);
            }
        }
    }
}
