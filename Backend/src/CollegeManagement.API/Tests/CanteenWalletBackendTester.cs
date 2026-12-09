using System;
using System.IO;
using System.Linq;
using System.Reflection;
using System.Text;
using System.Threading.Tasks;
using CollegeManagement.API.Controllers.V1.Canteen;
using CollegeManagement.API.Data;
using CollegeManagement.API.DTOs.Canteen.Wallet;
using CollegeManagement.API.Models;
using CollegeManagement.API.Services.Interfaces.Canteen;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace CollegeManagement.API.Tests
{
    public static class CanteenWalletBackendTester
    {
        public static async Task<bool> RunAllTestsAsync(IServiceProvider rootServices)
        {
            using var scope = rootServices.CreateScope();
            var sp = scope.ServiceProvider;
            var db = sp.GetRequiredService<AppDbContext>();
            var walletService = sp.GetRequiredService<ICanteenWalletService>();

            int passed = 0;
            int failed = 0;

            void Assert(bool cond, string label, string? detail = null)
            {
                if (cond)
                {
                    passed++;
                    Console.WriteLine($"  [PASS] {label}");
                }
                else
                {
                    failed++;
                    Console.WriteLine($"  [FAIL] {label}" + (string.IsNullOrWhiteSpace(detail) ? "" : $" -> {detail}"));
                }
            }

            Console.WriteLine("=== Canteen Wallet Backend Verification ===");

            // Pick 2 active users without disturbing existing real balances (restore/cleanup at end)
            var activeUsers = await db.Users
                .AsNoTracking()
                .Include(u => u.Role)
                .Where(u => u.IsActive)
                .OrderBy(u => u.UserId)
                .Take(2)
                .ToListAsync();

            if (activeUsers.Count < 2)
            {
                Console.WriteLine("  [SKIP] Need at least 2 active users in Users table.");
                return true;
            }

            var u1 = activeUsers[0];
            var u2 = activeUsers[1];
            const int testCampusId = 1;
            const int testCollegeId = 1;

            var initialW1 = await db.CanteenWallets.AsNoTracking().FirstOrDefaultAsync(w => w.CampusId == testCampusId && w.UserId == u1.UserId);
            var initialW2 = await db.CanteenWallets.AsNoTracking().FirstOrDefaultAsync(w => w.CampusId == testCampusId && w.UserId == u2.UserId);

            var testMarker = DateTime.UtcNow.ToString("yyMMddHHmmss");
            var utr1 = $"99{testMarker}01";
            var utr2 = $"99{testMarker}02";
            var orderId = $"ORD-TEST-{testMarker}";

            try
            {
                // 1. Policy attribute verification on Controller
                var adjustMethod = typeof(CanteenWalletsController).GetMethod(nameof(CanteenWalletsController.AdjustWalletBalance));
                var adjustAuth = adjustMethod?.GetCustomAttribute<AuthorizeAttribute>();
                Assert(adjustAuth?.Policy == "RequireStrictCanteenAdmin", "1. AdjustWalletBalance enforces RequireStrictCanteenAdmin");

                var reviewMethod = typeof(CanteenWalletsController).GetMethod(nameof(CanteenWalletsController.ReviewTopUp));
                var reviewAuth = reviewMethod?.GetCustomAttribute<AuthorizeAttribute>();
                Assert(reviewAuth?.Policy == "RequireCanteenCashierOrAdmin", "2. ReviewTopUp enforces RequireCanteenCashierOrAdmin");

                // 2. Wallet get-or-create + policy notice
                var w1 = await walletService.GetOrCreateMyWalletAsync(u1.UserId, testCampusId, testCollegeId);
                var w2 = await walletService.GetOrCreateMyWalletAsync(u2.UserId, testCampusId, testCollegeId);
                Assert(w1.WalletId > 0 && w1.PolicyNotice.Contains("non-refundable", StringComparison.OrdinalIgnoreCase),
                    "3. Wallet summary returns active non-refundable/transferable notice");

                decimal startBal1 = w1.Balance;
                decimal startBal2 = w2.Balance;

                // 3. Submit Top-Up with valid PNG bytes + unique UTR
                var pngBytes = new byte[]
                {
                    0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A,
                    0x00, 0x00, 0x00, 0x0D, 0x49, 0x48, 0x44, 0x52,
                    0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
                    0x08, 0x06, 0x00, 0x00, 0x00, 0x1F, 0x15, 0xC4, 0x89
                };
                await using var ms = new MemoryStream(pngBytes);
                var formFile = new FormFile(ms, 0, pngBytes.Length, "receiptFile", "receipt.png")
                {
                    Headers = new HeaderDictionary(),
                    ContentType = "image/png"
                };

                var topUp = await walletService.SubmitTopUpRequestAsync(u1.UserId, testCampusId, testCollegeId, new SubmitWalletTopUpFormDto
                {
                    Amount = 250m,
                    UtrNumber = utr1,
                    Remarks = "E2E wallet test",
                    ReceiptFile = formFile
                });
                Assert(topUp.Status == "Pending" && topUp.HasProof, "4. Top-Up submission creates Pending request with receipt");

                // 4. Duplicate UTR rejected
                bool dupBlocked = false;
                try
                {
                    ms.Position = 0;
                    await walletService.SubmitTopUpRequestAsync(u1.UserId, testCampusId, testCollegeId, new SubmitWalletTopUpFormDto
                    {
                        Amount = 100m,
                        UtrNumber = utr1,
                        ReceiptFile = formFile
                    });
                }
                catch (InvalidOperationException)
                {
                    dupBlocked = true;
                }
                Assert(dupBlocked, "5. Duplicate active UTR submission blocked");

                // 5. Approve Top-Up + verify double-approval prevented
                var approved = await walletService.ReviewTopUpRequestAsync(topUp.TopUpRequestId, testCampusId,
                    new ReviewWalletTopUpDto { Approve = true }, u2.UserId, "Test Cashier", "Cashier");
                var afterApprove = await walletService.GetOrCreateMyWalletAsync(u1.UserId, testCampusId, testCollegeId);
                Assert(approved.Status == "Approved" && afterApprove.Balance == startBal1 + 250m,
                    "6. Top-Up approval credits wallet balance accurately");

                bool doubleApproveBlocked = false;
                try
                {
                    await walletService.ReviewTopUpRequestAsync(topUp.TopUpRequestId, testCampusId,
                        new ReviewWalletTopUpDto { Approve = true }, u1.UserId, "Test Admin", "Admin");
                }
                catch (InvalidOperationException)
                {
                    doubleApproveBlocked = true;
                }
                Assert(doubleApproveBlocked, "7. Double-approval of same top-up blocked");

                // 6. Reject UTR allows resubmission
                ms.Position = 0;
                var rejReq = await walletService.SubmitTopUpRequestAsync(u1.UserId, testCampusId, testCollegeId, new SubmitWalletTopUpFormDto
                {
                    Amount = 150m,
                    UtrNumber = utr2,
                    ReceiptFile = formFile
                });
                await walletService.ReviewTopUpRequestAsync(rejReq.TopUpRequestId, testCampusId,
                    new ReviewWalletTopUpDto { Approve = false, Reason = "Blurred screenshot" }, u2.UserId, "Test Cashier", "Cashier");
                ms.Position = 0;
                var resubReq = await walletService.SubmitTopUpRequestAsync(u1.UserId, testCampusId, testCollegeId, new SubmitWalletTopUpFormDto
                {
                    Amount = 150m,
                    UtrNumber = utr2,
                    ReceiptFile = formFile
                });
                Assert(resubReq.Status == "Pending", "8. Rejected UTR can be cleanly resubmitted");

                // 7. Transfer Balance between users
                await walletService.TransferBalanceAsync(u1.UserId, testCampusId, testCollegeId, new WalletTransferDto
                {
                    RecipientIdentifier = u2.Email,
                    Amount = 50m,
                    Note = "Lunch transfer"
                });
                var afterTransfer1 = await walletService.GetOrCreateMyWalletAsync(u1.UserId, testCampusId, testCollegeId);
                var afterTransfer2 = await walletService.GetOrCreateMyWalletAsync(u2.UserId, testCampusId, testCollegeId);
                Assert(afterTransfer1.Balance == startBal1 + 200m && afterTransfer2.Balance == startBal2 + 50m,
                    "9. Peer-to-peer wallet transfer debits sender & credits recipient");

                // 8. Admin Adjust (Credit + Overdraft guard)
                await walletService.AdjustWalletBalanceAsync(w1.WalletId, u1.UserId, testCampusId, testCollegeId,
                    new AdminAdjustWalletDto { AdjustmentType = "Credit", Amount = 25m, Reason = "Bonus credit test" },
                    u1.UserId, "Canteen Admin", "Canteen Admin");
                bool overdraftBlocked = false;
                try
                {
                    await walletService.AdjustWalletBalanceAsync(w2.WalletId, u2.UserId, testCampusId, testCollegeId,
                        new AdminAdjustWalletDto { AdjustmentType = "Debit", Amount = startBal2 + 99999m, Reason = "Too big" },
                        u1.UserId, "Canteen Admin", "Canteen Admin");
                }
                catch (InvalidOperationException)
                {
                    overdraftBlocked = true;
                }
                Assert(overdraftBlocked, "10. Canteen Admin adjustment enforces overdraft protection");

                // 9. Order Debit + Order Refund reversal
                await walletService.DebitForOrderAsync(u1.UserId, testCampusId, testCollegeId, orderId, 75m, "Order test meal", u1.FullName);
                await walletService.RefundOrderToWalletAsync(u1.UserId, testCampusId, testCollegeId, orderId, 75m, "Cancelled test", "System");
                var afterOrderCycle = await walletService.GetOrCreateMyWalletAsync(u1.UserId, testCampusId, testCollegeId);
                Assert(afterOrderCycle.Balance == startBal1 + 225m,
                    "11. Order debit and cancellation refund reconcile back to wallet");

                // 10. Ledger filtering check
                var txns = await walletService.GetMyTransactionsAsync(u1.UserId, testCampusId, "DEBIT");
                Assert(txns.Items.Any(t => t.Category == "ORDER_PAYMENT" && t.ReferenceId == orderId),
                    "12. Transaction ledger records credit/debit purpose details");
            }
            catch (Exception ex)
            {
                failed++;
                Console.WriteLine($"  [ERROR] Test exception: {ex}");
            }
            finally
            {
                // Restore original DB state cleanly
                var proofPaths = await db.CanteenWalletTopUpRequests
                    .Where(r => r.UtrNumber == utr1 || r.UtrNumber == utr2)
                    .Select(r => r.ProofStoragePath)
                    .ToListAsync();

                var testReqs = await db.CanteenWalletTopUpRequests
                    .Where(r => r.UtrNumber == utr1 || r.UtrNumber == utr2)
                    .ToListAsync();
                db.CanteenWalletTopUpRequests.RemoveRange(testReqs);

                var testTxns = await db.CanteenWalletTransactions
                    .Where(t => (t.UtrNumber == utr1 || t.UtrNumber == utr2 || t.ReferenceId == orderId ||
                                 t.UsedFor.Contains("Lunch transfer") || t.UsedFor.Contains("Bonus credit test")))
                    .ToListAsync();
                db.CanteenWalletTransactions.RemoveRange(testTxns);

                if (initialW1 == null)
                {
                    var w = await db.CanteenWallets.FirstOrDefaultAsync(x => x.CampusId == testCampusId && x.UserId == u1.UserId);
                    if (w != null) db.CanteenWallets.Remove(w);
                }
                else
                {
                    var w = await db.CanteenWallets.FirstOrDefaultAsync(x => x.WalletId == initialW1.WalletId);
                    if (w != null)
                    {
                        w.Balance = initialW1.Balance;
                        w.TotalCredited = initialW1.TotalCredited;
                        w.TotalDebited = initialW1.TotalDebited;
                    }
                }

                if (initialW2 == null)
                {
                    var w = await db.CanteenWallets.FirstOrDefaultAsync(x => x.CampusId == testCampusId && x.UserId == u2.UserId);
                    if (w != null) db.CanteenWallets.Remove(w);
                }
                else
                {
                    var w = await db.CanteenWallets.FirstOrDefaultAsync(x => x.WalletId == initialW2.WalletId);
                    if (w != null)
                    {
                        w.Balance = initialW2.Balance;
                        w.TotalCredited = initialW2.TotalCredited;
                        w.TotalDebited = initialW2.TotalDebited;
                    }
                }

                await db.SaveChangesAsync();

                var proofSvc = sp.GetRequiredService<CollegeManagement.API.Services.Interfaces.IPaymentProofStorageService>();
                foreach (var p in proofPaths) proofSvc.DeleteStoredFileQuietly(p);
            }

            Console.WriteLine($"=== Summary: {passed} Passed, {failed} Failed ===");
            return failed == 0;
        }
    }
}
