using System;
using System.Collections.Generic;
using System.Threading;
using System.Threading.Tasks;
using Asp.Versioning;
using CollegeManagement.API.Data;
using CollegeManagement.API.DTOs.Canteen.Wallet;
using CollegeManagement.API.Helpers.Canteen;
using CollegeManagement.API.Services.Interfaces.Canteen;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Cors;
using Microsoft.AspNetCore.Mvc;

namespace CollegeManagement.API.Controllers.V1.Canteen
{
    [ApiController]
    [ApiVersion("1.0")]
    [Route("api/v{version:apiVersion}/canteen-wallets")]
    [EnableCors("AllowFrontend")]
    [Authorize]
    public class CanteenWalletsController : ControllerBase
    {
        private readonly ICanteenWalletService _walletService;
        private readonly ILogger<CanteenWalletsController> _logger;
        private readonly AppDbContext _dbContext;

        public CanteenWalletsController(
            ICanteenWalletService walletService,
            ILogger<CanteenWalletsController> logger,
            AppDbContext dbContext)
        {
            _walletService = walletService;
            _logger = logger;
            _dbContext = dbContext;
        }

        /// <summary>
        /// Gets (or initializes) the signed-in student/staff member's Campus Wallet balance & policy notice.
        /// </summary>
        [HttpGet("me")]
        public async Task<IActionResult> GetMyWallet(CancellationToken ct)
        {
            var userId = User.ResolveUserId();
            if (userId <= 0)
            {
                return Unauthorized(CanteenApiResponse<string>.ErrorResponse("User identity could not be verified."));
            }

            var campusId = User.ResolveCampusId(Request);
            var collegeId = User.ResolveCollegeId(Request);
            var wallet = await _walletService.GetOrCreateMyWalletAsync(userId, campusId, collegeId, ct);
            return Ok(CanteenApiResponse<WalletSummaryDto>.SuccessResponse(wallet));
        }

        /// <summary>
        /// Gets paginated credit & debit transaction ledger for the signed-in user.
        /// </summary>
        [HttpGet("me/transactions")]
        public async Task<IActionResult> GetMyTransactions(
            [FromQuery] string? type,
            [FromQuery] string? category,
            [FromQuery] string? search,
            [FromQuery] int page = 1,
            [FromQuery] int pageSize = 25,
            CancellationToken ct = default)
        {
            var userId = User.ResolveUserId();
            if (userId <= 0)
            {
                return Unauthorized(CanteenApiResponse<string>.ErrorResponse("User identity could not be verified."));
            }

            var campusId = User.ResolveCampusId(Request);
            var result = await _walletService.GetMyTransactionsAsync(userId, campusId, type, category, search, page, pageSize, ct);
            return Ok(CanteenApiResponse<PagedWalletTransactionsDto>.SuccessResponse(result));
        }

        /// <summary>
        /// Lists top-up verification requests submitted by the signed-in user.
        /// </summary>
        [HttpGet("me/topups")]
        public async Task<IActionResult> GetMyTopUpRequests(CancellationToken ct)
        {
            var userId = User.ResolveUserId();
            if (userId <= 0)
            {
                return Unauthorized(CanteenApiResponse<string>.ErrorResponse("User identity could not be verified."));
            }

            var campusId = User.ResolveCampusId(Request);
            var result = await _walletService.GetMyTopUpRequestsAsync(userId, campusId, ct);
            return Ok(CanteenApiResponse<IReadOnlyList<WalletTopUpRequestDto>>.SuccessResponse(result));
        }

        /// <summary>
        /// Submits a wallet add-money request with UTR number and payment receipt proof for Admin/Canteen Admin/Cashier approval.
        /// </summary>
        [HttpPost("me/topups")]
        [Consumes("multipart/form-data")]
        [RequestSizeLimit(6 * 1024 * 1024)]
        public async Task<IActionResult> SubmitTopUp([FromForm] SubmitWalletTopUpFormDto dto, CancellationToken ct)
        {
            var userId = User.ResolveUserId();
            if (userId <= 0)
            {
                return Unauthorized(CanteenApiResponse<string>.ErrorResponse("User identity could not be verified."));
            }

            if (dto.ReceiptFile == null && Request.HasFormContentType && Request.Form.Files.Count > 0)
            {
                dto.ReceiptFile = Request.Form.Files["receiptFile"]
                                  ?? Request.Form.Files["file"]
                                  ?? Request.Form.Files["screenshot"]
                                  ?? Request.Form.Files[0];
            }

            if (!ModelState.IsValid)
            {
                var errors = ModelState.Values.SelectMany(v => v.Errors).Select(e => e.ErrorMessage).ToList();
                return BadRequest(CanteenApiResponse<string>.ErrorResponse("Validation failed.", errors));
            }

            try
            {
                var campusId = User.ResolveCampusId(Request);
                var collegeId = User.ResolveCollegeId(Request);
                var created = await _walletService.SubmitTopUpRequestAsync(userId, campusId, collegeId, dto, ct);
                return Ok(CanteenApiResponse<WalletTopUpRequestDto>.SuccessResponse(
                    created,
                    "Top-up request submitted. Balance will be credited once verified by Admin, Canteen Admin, or Cashier."));
            }
            catch (ArgumentException ex)
            {
                return BadRequest(CanteenApiResponse<string>.ErrorResponse(ex.Message));
            }
            catch (InvalidOperationException ex)
            {
                return BadRequest(CanteenApiResponse<string>.ErrorResponse(ex.Message));
            }
        }

        /// <summary>
        /// Searches active campus users eligible to receive a wallet balance transfer.
        /// </summary>
        [HttpGet("transfer-recipients")]
        public async Task<IActionResult> SearchTransferRecipients([FromQuery] string query = "", CancellationToken ct = default)
        {
            var userId = User.ResolveUserId();
            if (userId <= 0)
            {
                return Unauthorized(CanteenApiResponse<string>.ErrorResponse("User identity could not be verified."));
            }

            var campusId = User.ResolveCampusId(Request);
            var list = await _walletService.SearchTransferRecipientsAsync(userId, campusId, query, ct);
            return Ok(CanteenApiResponse<IReadOnlyList<WalletTransferRecipientDto>>.SuccessResponse(list));
        }

        /// <summary>
        /// Transfers wallet balance to another active campus user.
        /// </summary>
        [HttpPost("me/transfer")]
        public async Task<IActionResult> TransferBalance([FromBody] WalletTransferDto dto, CancellationToken ct)
        {
            var userId = User.ResolveUserId();
            if (userId <= 0)
            {
                return Unauthorized(CanteenApiResponse<string>.ErrorResponse("User identity could not be verified."));
            }

            if (!ModelState.IsValid)
            {
                var errors = ModelState.Values.SelectMany(v => v.Errors).Select(e => e.ErrorMessage).ToList();
                return BadRequest(CanteenApiResponse<string>.ErrorResponse("Validation failed.", errors));
            }

            try
            {
                var campusId = User.ResolveCampusId(Request);
                var collegeId = User.ResolveCollegeId(Request);
                var txn = await _walletService.TransferBalanceAsync(userId, campusId, collegeId, dto, ct);
                return Ok(CanteenApiResponse<WalletTransactionDto>.SuccessResponse(txn, "Wallet balance transferred successfully."));
            }
            catch (KeyNotFoundException ex)
            {
                return NotFound(CanteenApiResponse<string>.ErrorResponse(ex.Message));
            }
            catch (ArgumentException ex)
            {
                return BadRequest(CanteenApiResponse<string>.ErrorResponse(ex.Message));
            }
            catch (InvalidOperationException ex)
            {
                return BadRequest(CanteenApiResponse<string>.ErrorResponse(ex.Message));
            }
        }

        /// <summary>
        /// Lists all student and staff wallet balances across the campus (Admin, Canteen Admin, Cashier).
        /// </summary>
        [HttpGet]
        [Authorize(Policy = "RequireCanteenCashierOrAdmin")]
        public async Task<IActionResult> GetAllWallets(
            [FromQuery] string? search,
            [FromQuery] string? userCategory,
            CancellationToken ct)
        {
            var campusId = User.ResolveCampusId(Request);
            if (User.IsOutletRestrictedRole())
            {
                var liveOutletId = await CanteenClaimsHelper.ResolveLiveAssignedOutletIdAsync(_dbContext, User, campusId);
                if (!liveOutletId.HasValue)
                    return StatusCode(403, CanteenApiResponse<string>.ErrorResponse("No canteen assigned yet. Please contact an administrator."));
            }
            var list = await _walletService.GetAllWalletsAsync(campusId, search, userCategory, ct);
            return Ok(CanteenApiResponse<IReadOnlyList<WalletAccountItemDto>>.SuccessResponse(list));
        }

        /// <summary>
        /// Views credit & debit transactions for a specific wallet (Admin, Canteen Admin, Cashier).
        /// </summary>
        [HttpGet("{walletId:int}/transactions")]
        [Authorize(Policy = "RequireCanteenCashierOrAdmin")]
        public async Task<IActionResult> GetWalletTransactions(
            int walletId,
            [FromQuery] string? type,
            [FromQuery] string? category,
            [FromQuery] int page = 1,
            [FromQuery] int pageSize = 25,
            CancellationToken ct = default)
        {
            var campusId = User.ResolveCampusId(Request);
            if (User.IsOutletRestrictedRole())
            {
                var liveOutletId = await CanteenClaimsHelper.ResolveLiveAssignedOutletIdAsync(_dbContext, User, campusId);
                if (!liveOutletId.HasValue)
                    return StatusCode(403, CanteenApiResponse<string>.ErrorResponse("No canteen assigned yet. Please contact an administrator."));
            }
            var result = await _walletService.GetWalletTransactionsByWalletIdAsync(walletId, campusId, type, category, page, pageSize, ct);
            return Ok(CanteenApiResponse<PagedWalletTransactionsDto>.SuccessResponse(result));
        }

        /// <summary>
        /// Lists wallet top-up verification queue (Admin, Canteen Admin, Cashier).
        /// </summary>
        [HttpGet("topups")]
        [Authorize(Policy = "RequireCanteenCashierOrAdmin")]
        public async Task<IActionResult> GetTopUpRequests(
            [FromQuery] string? status,
            [FromQuery] string? search,
            CancellationToken ct)
        {
            var campusId = User.ResolveCampusId(Request);
            if (User.IsOutletRestrictedRole())
            {
                var liveOutletId = await CanteenClaimsHelper.ResolveLiveAssignedOutletIdAsync(_dbContext, User, campusId);
                if (!liveOutletId.HasValue)
                    return StatusCode(403, CanteenApiResponse<string>.ErrorResponse("No canteen assigned yet. Please contact an administrator."));
            }
            var list = await _walletService.GetTopUpRequestsAsync(campusId, status, search, ct);
            return Ok(CanteenApiResponse<IReadOnlyList<WalletTopUpRequestDto>>.SuccessResponse(list));
        }

        /// <summary>
        /// Streams the uploaded payment receipt proof for an authorized verifier or the request owner.
        /// </summary>
        [HttpGet("topups/{id:int}/proof")]
        public async Task<IActionResult> GetTopUpProof(int id, CancellationToken ct)
        {
            var requesterId = User.ResolveUserId();
            if (requesterId <= 0)
            {
                return Unauthorized(CanteenApiResponse<string>.ErrorResponse("User identity could not be verified."));
            }
            var campusId = User.ResolveCampusId(Request);
            if (User.IsOutletRestrictedRole())
            {
                var liveOutletId = await CanteenClaimsHelper.ResolveLiveAssignedOutletIdAsync(_dbContext, User, campusId);
                if (!liveOutletId.HasValue)
                    return StatusCode(403, CanteenApiResponse<string>.ErrorResponse("No canteen assigned yet. Please contact an administrator."));
            }
            var role = User.ResolveUserRole();
            var isPrivileged =
                User.IsInRole("Super Admin") ||
                User.IsInRole("Admin") ||
                User.IsInRole("Principal") ||
                User.IsInRole("Canteen Manager") ||
                User.IsInRole("Canteen Admin") ||
                User.IsInRole("Cashier") ||
                role.Equals("Canteen Manager", StringComparison.OrdinalIgnoreCase) ||
                role.Equals("Canteen Admin", StringComparison.OrdinalIgnoreCase) ||
                role.Equals("Cashier", StringComparison.OrdinalIgnoreCase) ||
                role.Equals("Admin", StringComparison.OrdinalIgnoreCase);

            try
            {
                var result = await _walletService.OpenProofStreamAsync(id, campusId, requesterId, isPrivileged, ct);
                if (result == null)
                {
                    return NotFound(CanteenApiResponse<string>.ErrorResponse("Payment proof attachment not found."));
                }

                return File(result.Value.Stream, result.Value.ContentType, result.Value.FileName);
            }
            catch (UnauthorizedAccessException ex)
            {
                return StatusCode(403, CanteenApiResponse<string>.ErrorResponse(ex.Message));
            }
        }

        /// <summary>
        /// Approves or rejects a pending wallet top-up request (Admin, Canteen Admin, Cashier).
        /// </summary>
        [HttpPost("topups/{id:int}/review")]
        [Authorize(Policy = "RequireCanteenCashierOrAdmin")]
        public async Task<IActionResult> ReviewTopUp(int id, [FromBody] ReviewWalletTopUpDto dto, CancellationToken ct)
        {
            try
            {
                var campusId = User.ResolveCampusId(Request);
                if (User.IsOutletRestrictedRole())
                {
                    var liveOutletId = await CanteenClaimsHelper.ResolveLiveAssignedOutletIdAsync(_dbContext, User, campusId);
                    if (!liveOutletId.HasValue)
                        return StatusCode(403, CanteenApiResponse<string>.ErrorResponse("No canteen assigned yet. Please contact an administrator."));
                }
                var reviewerId = User.ResolveUserId();
                var reviewerName = User.ResolveUserName();
                var reviewerRole = User.ResolveUserRole();

                var updated = await _walletService.ReviewTopUpRequestAsync(id, campusId, dto, reviewerId, reviewerName, reviewerRole, ct);
                return Ok(CanteenApiResponse<WalletTopUpRequestDto>.SuccessResponse(
                    updated,
                    dto.Approve ? "Wallet top-up approved and balance credited." : "Wallet top-up request rejected."));
            }
            catch (KeyNotFoundException ex)
            {
                return NotFound(CanteenApiResponse<string>.ErrorResponse(ex.Message));
            }
            catch (ArgumentException ex)
            {
                return BadRequest(CanteenApiResponse<string>.ErrorResponse(ex.Message));
            }
            catch (InvalidOperationException ex)
            {
                return Conflict(CanteenApiResponse<string>.ErrorResponse(ex.Message));
            }
        }

        /// <summary>
        /// Manually edits a user's wallet balance (strictly restricted to Canteen Admin ONLY).
        /// </summary>
        [HttpPost("{walletId:int}/adjust")]
        [Authorize(Policy = "RequireStrictCanteenAdmin")]
        public async Task<IActionResult> AdjustWalletBalance(
            int walletId,
            [FromBody] AdminAdjustWalletDto dto,
            [FromQuery] int? userId = null,
            CancellationToken ct = default)
        {
            if (!ModelState.IsValid)
            {
                var errors = ModelState.Values.SelectMany(v => v.Errors).Select(e => e.ErrorMessage).ToList();
                return BadRequest(CanteenApiResponse<string>.ErrorResponse("Validation failed.", errors));
            }

            try
            {
                var campusId = User.ResolveCampusId(Request);
                var collegeId = User.ResolveCollegeId(Request);
                var adminUserId = User.ResolveUserId();
                var adminName = User.ResolveUserName();
                var adminRole = User.ResolveUserRole();

                var txn = await _walletService.AdjustWalletBalanceAsync(
                    walletId, userId, campusId, collegeId, dto, adminUserId, adminName, adminRole, ct);
                return Ok(CanteenApiResponse<WalletTransactionDto>.SuccessResponse(txn, "Wallet balance updated successfully."));
            }
            catch (KeyNotFoundException ex)
            {
                return NotFound(CanteenApiResponse<string>.ErrorResponse(ex.Message));
            }
            catch (ArgumentException ex)
            {
                return BadRequest(CanteenApiResponse<string>.ErrorResponse(ex.Message));
            }
            catch (InvalidOperationException ex)
            {
                return BadRequest(CanteenApiResponse<string>.ErrorResponse(ex.Message));
            }
        }
    }
}
