using Asp.Versioning;
using CollegeManagement.API.DTOs.Canteen.Dashboard;
using CollegeManagement.API.Helpers.Canteen;
using CollegeManagement.API.Services.Interfaces.Canteen;
using Microsoft.AspNetCore.Mvc;

namespace CollegeManagement.API.Controllers.V1.Canteen
{
    [ApiController]
    [ApiVersion("1.0")]
    [Route("api/v{version:apiVersion}/canteen-dashboard")]
    public class CanteenDashboardController : ControllerBase
    {
        private readonly ICanteenDashboardService _dashboardService;

        public CanteenDashboardController(ICanteenDashboardService dashboardService)
        {
            _dashboardService = dashboardService;
        }

        [HttpGet("summary")]
        public async Task<IActionResult> GetSummary([FromQuery] int? outletId)
        {
            var campusId = User.ResolveCampusId(Request);
            var assignedOutletId = User.ResolveOutletId();
            if (string.Equals(User.ResolveUserRole(), "Cashier", StringComparison.OrdinalIgnoreCase) && assignedOutletId.HasValue)
            {
                outletId = assignedOutletId.Value;
            }
            var summary = await _dashboardService.GetSummaryAsync(campusId, outletId);
            return Ok(CanteenApiResponse<DashboardSummaryDto>.SuccessResponse(summary));
        }

        [HttpGet("hourly-sales")]
        public async Task<IActionResult> GetHourlySales([FromQuery] int? outletId)
        {
            var campusId = User.ResolveCampusId(Request);
            var assignedOutletId = User.ResolveOutletId();
            if (string.Equals(User.ResolveUserRole(), "Cashier", StringComparison.OrdinalIgnoreCase) && assignedOutletId.HasValue)
            {
                outletId = assignedOutletId.Value;
            }
            var sales = await _dashboardService.GetHourlySalesAsync(campusId, outletId);
            return Ok(CanteenApiResponse<IEnumerable<HourlySalesDto>>.SuccessResponse(sales));
        }

        [HttpGet("live-orders")]
        public async Task<IActionResult> GetLiveOrders([FromQuery] int? outletId)
        {
            var campusId = User.ResolveCampusId(Request);
            var assignedOutletId = User.ResolveOutletId();
            if (string.Equals(User.ResolveUserRole(), "Cashier", StringComparison.OrdinalIgnoreCase) && assignedOutletId.HasValue)
            {
                outletId = assignedOutletId.Value;
            }
            var orders = await _dashboardService.GetLiveOrdersAsync(campusId, outletId);
            return Ok(CanteenApiResponse<IEnumerable<LiveOrderDto>>.SuccessResponse(orders));
        }

        [HttpGet("top-selling")]
        public async Task<IActionResult> GetTopSelling([FromQuery] int? outletId)
        {
            var campusId = User.ResolveCampusId(Request);
            var assignedOutletId = User.ResolveOutletId();
            if (string.Equals(User.ResolveUserRole(), "Cashier", StringComparison.OrdinalIgnoreCase) && assignedOutletId.HasValue)
            {
                outletId = assignedOutletId.Value;
            }
            var items = await _dashboardService.GetTopSellingItemsAsync(campusId, outletId);
            return Ok(CanteenApiResponse<IEnumerable<TopSellingItemDto>>.SuccessResponse(items));
        }

        [HttpGet("stock-alerts")]
        public async Task<IActionResult> GetStockAlerts([FromQuery] int? outletId)
        {
            var campusId = User.ResolveCampusId(Request);
            var assignedOutletId = User.ResolveOutletId();
            if (string.Equals(User.ResolveUserRole(), "Cashier", StringComparison.OrdinalIgnoreCase) && assignedOutletId.HasValue)
            {
                outletId = assignedOutletId.Value;
            }
            var alerts = await _dashboardService.GetStockAlertsAsync(campusId, outletId);
            return Ok(CanteenApiResponse<IEnumerable<StockAlertDto>>.SuccessResponse(alerts));
        }

        [HttpGet("outlet-sales")]
        public async Task<IActionResult> GetOutletSales()
        {
            var campusId = User.ResolveCampusId(Request);
            var sales = await _dashboardService.GetOutletSalesAsync(campusId);
            return Ok(CanteenApiResponse<IEnumerable<OutletSalesDto>>.SuccessResponse(sales));
        }
    }
}


