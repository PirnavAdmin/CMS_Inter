using System.Text.Json;
using CollegeManagement.API.DTOs.Canteen.Settings;
using CollegeManagement.API.Models.Canteen;
using CollegeManagement.API.Repositories.Interfaces.Canteen;
using CollegeManagement.API.Services.Interfaces.Canteen;
using CollegeManagement.API.Services.Interfaces.Canteen;

namespace CollegeManagement.API.Services.Implementations.Canteen
{
    public class CanteenSettingsService : ICanteenSettingsService
    {
        private readonly ICanteenSettingsRepository _repository;
        private readonly ICanteenAuditService _auditService;

        public CanteenSettingsService(ICanteenSettingsRepository repository, ICanteenAuditService auditService)
        {
            _repository = repository;
            _auditService = auditService;
        }

        public async Task<SystemSettingsResponseDto> GetSettingsAsync(int campusId)
        {
            var paymentJson = await _repository.GetSettingAsync(campusId, "Payment", "General");
            var rulesJson = await _repository.GetSettingAsync(campusId, "OrderRules", "General");

            var payment = paymentJson != null ? JsonSerializer.Deserialize<PaymentSettingsDto>(paymentJson.SettingValueJson) : new();
            var rules = rulesJson != null ? JsonSerializer.Deserialize<OrderRulesDto>(rulesJson.SettingValueJson) : new();

            if (payment != null)
            {
                // Never expose gateway secret keys via GET settings (endpoint is also used by customer cart/checkout).
                payment.GatewayKeySecret = null;
            }

            return new SystemSettingsResponseDto
            {
                Payments = payment ?? new(),
                OrderRules = rules ?? new()
            };
        }

        public async Task<PublicPaymentConfigDto> GetPublicPaymentConfigAsync(int campusId)
        {
            var paymentJson = await _repository.GetSettingAsync(campusId, "Payment", "General");
            var payment = paymentJson != null
                ? JsonSerializer.Deserialize<PaymentSettingsDto>(paymentJson.SettingValueJson)
                : null;

            if (payment == null)
            {
                return new PublicPaymentConfigDto();
            }

            var minTopUp = payment.WalletMinTopUpAmount > 0 ? payment.WalletMinTopUpAmount : 50.00m;
            var maxTopUp = payment.WalletMaxTopUpAmount > minTopUp ? payment.WalletMaxTopUpAmount : 5000.00m;

            return new PublicPaymentConfigDto
            {
                UpiEnabled = payment.UpiEnabled,
                UpiVpa = string.IsNullOrWhiteSpace(payment.UpiVpa) ? "canteen.apex@icici" : payment.UpiVpa,
                UpiMerchantName = string.IsNullOrWhiteSpace(payment.UpiMerchantName) ? "Apex Institute Canteen" : payment.UpiMerchantName,
                CardNetBankingEnabled = payment.CardNetBankingEnabled,
                GatewayProvider = string.IsNullOrWhiteSpace(payment.GatewayProvider) ? "Razorpay" : payment.GatewayProvider,
                GatewayKeyId = payment.GatewayKeyId,
                CampusWalletEnabled = payment.CampusWalletEnabled,
                CampusWalletMaxBalance = payment.CampusWalletMaxBalance > 0 ? payment.CampusWalletMaxBalance : 10000.00m,
                WalletMinTopUpAmount = minTopUp,
                WalletMaxTopUpAmount = maxTopUp,
                WalletIsTransferable = payment.WalletIsTransferable,
                WalletNonRefundableNotice = string.IsNullOrWhiteSpace(payment.WalletNonRefundableNotice)
                    ? "Wallet balance is non-refundable (no cash or bank withdrawal). Balances are transferable between campus users and carried forward across academic semesters."
                    : payment.WalletNonRefundableNotice,
                CashOnCounterEnabled = payment.CashOnCounterEnabled,
                MinOrderAmount = payment.MinOrderAmount,
                GstPercent = payment.GstPercent
            };
        }

        public async Task<PaymentSettingsDto> UpdatePaymentSettingsAsync(PaymentSettingsDto dto, int campusId, string performedBy)
        {
            if (dto.WalletMinTopUpAmount <= 0) dto.WalletMinTopUpAmount = 50.00m;
            if (dto.WalletMaxTopUpAmount <= dto.WalletMinTopUpAmount)
            {
                throw new InvalidOperationException($"Maximum wallet top-up amount (₹{dto.WalletMaxTopUpAmount:F0}) must be greater than minimum top-up amount (₹{dto.WalletMinTopUpAmount:F0}).");
            }

            // Preserve existing secret when admin updates other payment settings without re-entering the secret.
            if (string.IsNullOrWhiteSpace(dto.GatewayKeySecret))
            {
                var existingJson = await _repository.GetSettingAsync(campusId, "Payment", "General");
                var existing = existingJson != null ? JsonSerializer.Deserialize<PaymentSettingsDto>(existingJson.SettingValueJson) : null;
                if (!string.IsNullOrWhiteSpace(existing?.GatewayKeySecret))
                {
                    dto.GatewayKeySecret = existing.GatewayKeySecret;
                }
            }

            var setting = new CanteenSetting
            {
                CampusId = campusId,
                Category = "Payment",
                SettingKey = "General",
                SettingValueJson = JsonSerializer.Serialize(dto),
                UpdatedAt = DateTime.UtcNow
            };

            await _repository.SaveSettingAsync(setting);

            await _auditService.LogActionAsync(
                campusId,
                null,
                performedBy,
                "UPDATE_PAYMENT_SETTINGS",
                "CanteenSetting",
                "Payment.General",
                "Updated payment gateways and GST settings."
            );

            dto.GatewayKeySecret = null;
            return dto;
        }

        public async Task<OrderRulesDto> UpdateOrderRulesAsync(OrderRulesDto dto, int campusId, string performedBy)
        {
            var setting = new CanteenSetting
            {
                CampusId = campusId,
                Category = "OrderRules",
                SettingKey = "General",
                SettingValueJson = JsonSerializer.Serialize(dto),
                UpdatedAt = DateTime.UtcNow
            };

            await _repository.SaveSettingAsync(setting);

            await _auditService.LogActionAsync(
                campusId,
                null,
                performedBy,
                "UPDATE_ORDER_RULES",
                "CanteenSetting",
                "OrderRules.General",
                "Updated ordering limits and rules."
            );

            return dto;
        }
    }
}

