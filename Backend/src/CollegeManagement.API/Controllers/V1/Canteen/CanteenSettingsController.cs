using Asp.Versioning;
using CollegeManagement.API.DTOs.Canteen.Settings;
using CollegeManagement.API.Helpers.Canteen;
using CollegeManagement.API.Services.Interfaces.Canteen;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace CollegeManagement.API.Controllers.V1.Canteen
{
    [ApiController]
    [ApiVersion("1.0")]
    [Route("api/v{version:apiVersion}/canteen-settings")]
    [Authorize(Policy = "RequireCanteenAdmin")]
    public class CanteenSettingsController : ControllerBase
    {
        private readonly ICanteenSettingsService _settingsService;

        public CanteenSettingsController(ICanteenSettingsService settingsService)
        {
            _settingsService = settingsService;
        }

        [AllowAnonymous]
        [HttpGet]
        public async Task<IActionResult> GetSettings()
        {
            var campusId = User.Identity?.IsAuthenticated == true ? User.ResolveCampusId(Request) : 1;
            var settings = await _settingsService.GetSettingsAsync(campusId);
            return Ok(CanteenApiResponse<SystemSettingsResponseDto>.SuccessResponse(settings));
        }

        [AllowAnonymous]
        [HttpGet("public-payment-config")]
        public async Task<IActionResult> GetPublicPaymentConfig()
        {
            var campusId = User.Identity?.IsAuthenticated == true ? User.ResolveCampusId(Request) : 1;
            var config = await _settingsService.GetPublicPaymentConfigAsync(campusId);
            return Ok(CanteenApiResponse<PublicPaymentConfigDto>.SuccessResponse(config));
        }

        [HttpPut("payments")]
        public async Task<IActionResult> UpdatePaymentSettings([FromBody] PaymentSettingsDto dto)
        {
            var campusId = User.ResolveCampusId(Request);
            var userName = User.ResolveUserName();
            var result = await _settingsService.UpdatePaymentSettingsAsync(dto, campusId, userName);
            return Ok(CanteenApiResponse<PaymentSettingsDto>.SuccessResponse(result, "Payment settings updated successfully."));
        }

        [HttpPut("rules")]
        public async Task<IActionResult> UpdateOrderRules([FromBody] OrderRulesDto dto)
        {
            var campusId = User.ResolveCampusId(Request);
            var userName = User.ResolveUserName();
            var result = await _settingsService.UpdateOrderRulesAsync(dto, campusId, userName);
            return Ok(CanteenApiResponse<OrderRulesDto>.SuccessResponse(result, "Order rules updated successfully."));
        }
    }
}

