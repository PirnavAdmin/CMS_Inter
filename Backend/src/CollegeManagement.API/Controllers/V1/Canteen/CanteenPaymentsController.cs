using System.Security.Cryptography;
using System.Text;
using Asp.Versioning;
using CollegeManagement.API.Data;
using CollegeManagement.API.DTOs.Canteen.Payments;
using CollegeManagement.API.DTOs.Canteen.Settings;
using CollegeManagement.API.Helpers.Canteen;
using CollegeManagement.API.Models.Canteen;
using CollegeManagement.API.Repositories.Interfaces.Canteen;
using CollegeManagement.API.Services.Interfaces.Canteen;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Configuration;

namespace CollegeManagement.API.Controllers.V1.Canteen
{
    [ApiController]
    [ApiVersion("1.0")]
    [Route("api/v{version:apiVersion}/canteen-payments")]
    public class CanteenPaymentsController : ControllerBase
    {
        private readonly ICanteenSettingsService _settingsService;
        private readonly ICanteenOrderRepository _orderRepository;
        private readonly ICanteenAuditService _auditService;
        private readonly AppDbContext _dbContext;
        private readonly ILogger<CanteenPaymentsController> _logger;
        private readonly IConfiguration? _configuration;

        public CanteenPaymentsController(
            ICanteenSettingsService settingsService,
            ICanteenOrderRepository orderRepository,
            ICanteenAuditService auditService,
            AppDbContext dbContext,
            ILogger<CanteenPaymentsController> logger,
            IConfiguration? configuration = null)
        {
            _settingsService = settingsService;
            _orderRepository = orderRepository;
            _auditService = auditService;
            _dbContext = dbContext;
            _logger = logger;
            _configuration = configuration;
        }

        /// <summary>
        /// Retrieves the public payment configuration (Allowed modes, Merchant VPA, Legal Name, Gateway Provider).
        /// Safe for unauthenticated customer checkout screens.
        /// </summary>
        [AllowAnonymous]
        [HttpGet("config")]
        public async Task<IActionResult> GetConfig()
        {
            var campusId = User.Identity?.IsAuthenticated == true ? User.ResolveCampusId(Request) : 1;
            var config = await _settingsService.GetPublicPaymentConfigAsync(campusId);
            return Ok(CanteenApiResponse<PublicPaymentConfigDto>.SuccessResponse(config));
        }

        /// <summary>
        /// Creates a payment intent for dynamic UPI QR generation or Gateway checkout.
        /// </summary>
        [Authorize]
        [HttpPost("create-intent")]
        public async Task<IActionResult> CreateIntent([FromBody] CreatePaymentIntentRequestDto dto)
        {
            if (!ModelState.IsValid)
            {
                var errors = ModelState.Values.SelectMany(v => v.Errors).Select(e => e.ErrorMessage).ToList();
                return CanteenControllerResults.BadRequest("Validation failed.", errors);
            }

            if (dto.Amount <= 0)
            {
                return CanteenControllerResults.BadRequest("Payment amount must be greater than zero.");
            }

            var campusId = User.ResolveCampusId(Request);
            if (!string.IsNullOrWhiteSpace(dto.OrderId))
            {
                var existingOrder = await _orderRepository.GetByIdAsync(dto.OrderId, campusId);
                if (existingOrder != null)
                {
                    if (!User.IsCanteenPrivilegedRole())
                    {
                        var currentUserId = User.ResolveUserId();
                        if (currentUserId <= 0 || existingOrder.UserId != currentUserId)
                        {
                            return CanteenControllerResults.Forbidden("You are not authorized to create a payment intent for this order.");
                        }
                    }

                    if (existingOrder.TotalAmount > 0 && Math.Abs(dto.Amount - existingOrder.TotalAmount) > 0.01m)
                    {
                        return CanteenControllerResults.BadRequest($"Payment amount ({dto.Amount:F2}) does not match order total ({existingOrder.TotalAmount:F2}).");
                    }
                }
            }

            var config = await _settingsService.GetPublicPaymentConfigAsync(campusId);

            var txnId = $"TXN-UPI-{Guid.NewGuid().ToString("N")[..8].ToUpper()}";
            var vpa = !string.IsNullOrWhiteSpace(config.UpiVpa) ? config.UpiVpa : "canteen.apex@icici";
            var merchantName = !string.IsNullOrWhiteSpace(config.UpiMerchantName) ? config.UpiMerchantName : "Apex Institute Canteen";

            // Format standard NPCI UPI Intent URI (preserve literal '@' in pa as required by UPI apps)
            var encodedVpa = Uri.EscapeDataString(vpa.Trim()).Replace("%40", "@");
            var upiUri = $"upi://pay?pa={encodedVpa}&pn={Uri.EscapeDataString(merchantName.Trim())}&am={dto.Amount:F2}&cu=INR&tn={Uri.EscapeDataString(dto.OrderId)}&tr={txnId}";

            var response = new PaymentIntentResponseDto
            {
                OrderId = dto.OrderId,
                TransactionId = txnId,
                Status = "Pending",
                Amount = dto.Amount,
                Method = dto.Method,
                UpiIntentUri = upiUri,
                GatewayOrderId = $"GW_ORD_{dto.OrderId}",
                KeyId = config.GatewayKeyId,
                CreatedAt = DateTime.UtcNow
            };

            return Ok(CanteenApiResponse<PaymentIntentResponseDto>.SuccessResponse(response, "Payment intent generated successfully."));
        }

        /// <summary>
        /// Returns the real-time payment status of an order for dynamic QR polling.
        /// </summary>
        [AllowAnonymous]
        [HttpGet("status/{orderId}")]
        public async Task<IActionResult> GetStatus(string orderId)
        {
            var campusId = User.Identity?.IsAuthenticated == true ? User.ResolveCampusId(Request) : 1;
            var order = await _orderRepository.GetByIdAsync(orderId, campusId);

            if (order == null && User.IsInRole("Super Admin"))
            {
                // Super Admin fallback check across campuses
                order = await _orderRepository.GetByIdAsync(orderId, 0);
            }

            if (order == null)
            {
                return CanteenControllerResults.NotFound($"Order '{orderId}' not found.");
            }

            var payment = order.Payments?.FirstOrDefault();
            var response = new PaymentStatusResponseDto
            {
                OrderId = order.OrderId,
                Status = payment?.Status ?? "Pending",
                Method = payment?.Method ?? "UPI",
                TransactionId = payment?.TransactionId,
                PaidAt = payment?.PaidAt,
                Token = order.Token,
                Amount = order.TotalAmount
            };

            return Ok(CanteenApiResponse<PaymentStatusResponseDto>.SuccessResponse(response));
        }

        /// <summary>
        /// Verifies and settles payment for online card/net banking or UPI transactions.
        /// </summary>
        [Authorize(Policy = "RequireCanteenStaffOrAdmin")]
        [HttpPost("verify")]
        public async Task<IActionResult> Verify([FromBody] VerifyPaymentRequestDto dto)
        {
            if (string.IsNullOrWhiteSpace(dto.OrderId))
            {
                return CanteenControllerResults.BadRequest("Order ID is required.");
            }

            var campusId = User.ResolveCampusId(Request);
            var order = await _orderRepository.GetByIdAsync(dto.OrderId, campusId);

            if (order == null)
            {
                return CanteenControllerResults.NotFound($"Order '{dto.OrderId}' not found.");
            }

            var (_, errorResult) = await CanteenClaimsHelper.EnsureRestrictedOutletMatchAsync(
                _dbContext,
                User,
                campusId,
                order.OutletId,
                "You are not authorized to verify payments for this outlet.");
            if (errorResult != null) return errorResult;

            if (string.Equals(order.Status, "Cancelled", StringComparison.OrdinalIgnoreCase) ||
                string.Equals(order.Status, "Refunded", StringComparison.OrdinalIgnoreCase))
            {
                return CanteenControllerResults.BadRequest($"Cannot verify payment for a {order.Status} order.");
            }

            var payment = order.Payments?.FirstOrDefault() ?? new CanteenPaymentTransaction
            {
                OrderId = order.OrderId,
                Method = "UPI",
                Amount = order.TotalAmount
            };

            if (string.Equals(payment.Status, "Paid", StringComparison.OrdinalIgnoreCase))
            {
                return CanteenControllerResults.BadRequest("Payment for this order is already marked as Paid.");
            }

            payment.Status = "Paid";
            payment.PaidAt = DateTime.UtcNow;
            if (!string.IsNullOrWhiteSpace(dto.GatewayPaymentId))
            {
                payment.TransactionId = dto.GatewayPaymentId;
            }
            else if (!string.IsNullOrWhiteSpace(dto.TransactionId))
            {
                payment.TransactionId = dto.TransactionId;
            }

            await _orderRepository.UpdatePaymentTransactionAsync(payment);

            var verifier = User.ResolveUserName();
            var verificationNote = !string.IsNullOrWhiteSpace(dto.Note)
                ? dto.Note
                : $"UPI payment (Ref: {payment.TransactionId}) verified by {verifier}; sent to kitchen.";

            // Also advance status to Accepted if it was Placed
            if (order.Status == "Placed")
            {
                order.Status = "Accepted";
                order.Timeline.Add(new CanteenOrderTimeline
                {
                    OrderId = order.OrderId,
                    Status = "Accepted",
                    Note = verificationNote,
                    Timestamp = DateTime.UtcNow
                });
                await _orderRepository.UpdateAsync(order);
            }

            return Ok(CanteenApiResponse<PaymentStatusResponseDto>.SuccessResponse(new PaymentStatusResponseDto
            {
                OrderId = order.OrderId,
                Status = "Paid",
                Method = payment.Method,
                TransactionId = payment.TransactionId,
                PaidAt = payment.PaidAt,
                Token = order.Token,
                Amount = order.TotalAmount
            }, "Payment verified and order accepted successfully."));
        }

        /// <summary>
        /// Webhook receiver for payment gateways (Razorpay).
        /// Secured via fail-closed HMAC-SHA256 signature verification.
        /// </summary>
        [AllowAnonymous]
        [HttpPost("webhook")]
        public async Task<IActionResult> Webhook()
        {
            try
            {
                using var reader = new StreamReader(Request.Body);
                var rawPayload = await reader.ReadToEndAsync();
                var signature = Request.Headers["X-Razorpay-Signature"].FirstOrDefault() ?? string.Empty;

                if (string.IsNullOrWhiteSpace(rawPayload) || string.IsNullOrWhiteSpace(signature))
                {
                    _logger.LogWarning("Canteen payment webhook rejected: missing payload or signature header.");
                    return Unauthorized(new { received = false, message = "Missing webhook signature." });
                }

                var webhookSecret = _configuration?["Razorpay:WebhookSecret"]
                                 ?? _configuration?["PaymentGateway:WebhookSecret"];
                if (string.IsNullOrWhiteSpace(webhookSecret))
                {
                    _logger.LogWarning("Canteen payment webhook rejected: webhook secret is not configured.");
                    return Unauthorized(new { received = false, message = "Webhook verification is not configured." });
                }

                using var hmac = new HMACSHA256(Encoding.UTF8.GetBytes(webhookSecret));
                var computedHash = hmac.ComputeHash(Encoding.UTF8.GetBytes(rawPayload));
                var expectedHex = Convert.ToHexString(computedHash).ToLowerInvariant();
                var providedBytes = Encoding.UTF8.GetBytes(signature.Trim().ToLowerInvariant());
                var expectedBytes = Encoding.UTF8.GetBytes(expectedHex);

                if (providedBytes.Length != expectedBytes.Length ||
                    !CryptographicOperations.FixedTimeEquals(providedBytes, expectedBytes))
                {
                    _logger.LogWarning("Canteen payment webhook rejected: invalid HMAC signature.");
                    return Unauthorized(new { received = false, message = "Invalid webhook signature." });
                }

                _logger.LogInformation("Verified canteen payment webhook received.");
                return Ok(new { received = true, timestamp = DateTime.UtcNow });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error processing canteen payment webhook.");
                return CanteenControllerResults.ServerError("Error processing payment webhook.");
            }
        }
    }
}

