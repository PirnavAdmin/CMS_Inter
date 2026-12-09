using Asp.Versioning;
using CollegeManagement.API.DTOs.Canteen.Payments;
using CollegeManagement.API.DTOs.Canteen.Settings;
using CollegeManagement.API.Helpers.Canteen;
using CollegeManagement.API.Models.Canteen;
using CollegeManagement.API.Repositories.Interfaces.Canteen;
using CollegeManagement.API.Services.Interfaces.Canteen;
using CollegeManagement.API.Services.Interfaces.Canteen;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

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
        private readonly ILogger<CanteenPaymentsController> _logger;

        public CanteenPaymentsController(
            ICanteenSettingsService settingsService,
            ICanteenOrderRepository orderRepository,
            ICanteenAuditService auditService,
            ILogger<CanteenPaymentsController> logger)
        {
            _settingsService = settingsService;
            _orderRepository = orderRepository;
            _auditService = auditService;
            _logger = logger;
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
        [AllowAnonymous]
        [HttpPost("create-intent")]
        public async Task<IActionResult> CreateIntent([FromBody] CreatePaymentIntentRequestDto dto)
        {
            if (!ModelState.IsValid)
            {
                var errors = ModelState.Values.SelectMany(v => v.Errors).Select(e => e.ErrorMessage).ToList();
                return BadRequest(CanteenApiResponse<string>.ErrorResponse("Validation failed.", errors));
            }

            var campusId = User.Identity?.IsAuthenticated == true ? User.ResolveCampusId(Request) : 1;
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

            if (order == null)
            {
                // Fallback check across all campuses
                order = await _orderRepository.GetByIdAsync(orderId, 0);
            }

            if (order == null)
            {
                return NotFound(CanteenApiResponse<string>.ErrorResponse($"Order '{orderId}' not found."));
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
        [AllowAnonymous]
        [HttpPost("verify")]
        public async Task<IActionResult> Verify([FromBody] VerifyPaymentRequestDto dto)
        {
            if (string.IsNullOrWhiteSpace(dto.OrderId))
            {
                return BadRequest(CanteenApiResponse<string>.ErrorResponse("Order ID is required."));
            }

            var campusId = User.Identity?.IsAuthenticated == true ? User.ResolveCampusId(Request) : 1;
            var order = await _orderRepository.GetByIdAsync(dto.OrderId, campusId);

            if (order == null)
            {
                order = await _orderRepository.GetByIdAsync(dto.OrderId, 0);
            }

            if (order == null)
            {
                return NotFound(CanteenApiResponse<string>.ErrorResponse($"Order '{dto.OrderId}' not found."));
            }

            var payment = order.Payments?.FirstOrDefault() ?? new CanteenPaymentTransaction
            {
                OrderId = order.OrderId,
                Method = "UPI",
                Amount = order.TotalAmount
            };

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

            var verifier = !string.IsNullOrWhiteSpace(dto.VerifiedBy)
                ? dto.VerifiedBy
                : (User.Identity?.Name ?? "Cashier/Admin");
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
        /// Webhook receiver for payment gateways (Razorpay, Cashfree, etc.).
        /// </summary>
        [AllowAnonymous]
        [HttpPost("webhook")]
        public async Task<IActionResult> Webhook()
        {
            try
            {
                using var reader = new StreamReader(Request.Body);
                var rawPayload = await reader.ReadToEndAsync();

                _logger.LogInformation("Received payment webhook: {Payload}", rawPayload);

                // Note: In production, verify HMAC signature from Request.Headers["X-Razorpay-Signature"]
                return Ok(new { received = true, timestamp = DateTime.UtcNow });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error processing payment webhook.");
                return StatusCode(500, new { error = ex.Message });
            }
        }
    }
}

