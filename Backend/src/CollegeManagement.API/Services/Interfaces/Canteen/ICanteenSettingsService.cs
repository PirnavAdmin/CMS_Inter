using CollegeManagement.API.DTOs.Canteen.Settings;

namespace CollegeManagement.API.Services.Interfaces.Canteen
{
    public interface ICanteenSettingsService
    {
        Task<SystemSettingsResponseDto> GetSettingsAsync(int campusId);
        Task<PublicPaymentConfigDto> GetPublicPaymentConfigAsync(int campusId);
        Task<PaymentSettingsDto> UpdatePaymentSettingsAsync(PaymentSettingsDto dto, int campusId, string performedBy);
        Task<OrderRulesDto> UpdateOrderRulesAsync(OrderRulesDto dto, int campusId, string performedBy);
    }
}

