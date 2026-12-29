using Asp.Versioning;
using CollegeManagement.API.Data;
using CollegeManagement.API.DTOs.Canteen.Dashboard;
using CollegeManagement.API.Helpers.Canteen;
using CollegeManagement.API.Services.Interfaces.Canteen;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace CollegeManagement.API.Controllers.V1.Canteen
{
    [ApiController]
    [ApiVersion("1.0")]
    [Authorize(Policy = "RequireCanteenStaffOrAdmin")]
    [Route("api/v{version:apiVersion}/canteen-dashboard")]
    public class CanteenDashboardController : ControllerBase
    {
        private readonly ICanteenDashboardService _dashboardService;
        private readonly AppDbContext _dbContext;

        public CanteenDashboardController(ICanteenDashboardService dashboardService, AppDbContext dbContext)
        {
            _dashboardService = dashboardService;
            _dbContext = dbContext;
        }

        private async Task<bool> IsTodayOutsideSelectedAcademicYearAsync()
        {
            var ayWindow = await CanteenClaimsHelper.ResolveAcademicYearWindowAsync(_dbContext, User, Request);
            if (!ayWindow.HasValue) return false;
            var nowIst = IndianTime.Now;
            return nowIst < ayWindow.Value.Start || nowIst > ayWindow.Value.End;
        }

        private Task<(int? OutletId, IActionResult? ErrorResult)> ResolveDashboardOutletAsync(int campusId, int? requestedOutletId)
        {
            return CanteenClaimsHelper.ResolveEffectiveOutletAsync(
                _dbContext,
                User,
                campusId,
                requestedOutletId,
                validateCampusOwnership: true);
        }

        [HttpGet("summary")]
        public async Task<IActionResult> GetSummary([FromQuery] int? outletId)
        {
            var campusId = User.ResolveCampusId(Request);
            var (resolvedOutletId, errorResult) = await ResolveDashboardOutletAsync(campusId, outletId);
            if (errorResult != null) return errorResult;
            var summary = await _dashboardService.GetSummaryAsync(campusId, resolvedOutletId);
            if (await IsTodayOutsideSelectedAcademicYearAsync())
            {
                return Ok(CanteenApiResponse<DashboardSummaryDto>.SuccessResponse(new DashboardSummaryDto
                {
                    ActiveOutlets = summary.ActiveOutlets,
                    AvgPrepTime = summary.AvgPrepTime,
                    AveragePreparationTime = summary.AveragePreparationTime
                }));
            }
            return Ok(CanteenApiResponse<DashboardSummaryDto>.SuccessResponse(summary));
        }

        [HttpGet("hourly-sales")]
        public async Task<IActionResult> GetHourlySales([FromQuery] int? outletId)
        {
            var campusId = User.ResolveCampusId(Request);
            var (resolvedOutletId, errorResult) = await ResolveDashboardOutletAsync(campusId, outletId);
            if (errorResult != null) return errorResult;
            if (await IsTodayOutsideSelectedAcademicYearAsync())
            {
                return Ok(CanteenApiResponse<IEnumerable<HourlySalesDto>>.SuccessResponse(Array.Empty<HourlySalesDto>()));
            }
            var sales = await _dashboardService.GetHourlySalesAsync(campusId, resolvedOutletId);
            return Ok(CanteenApiResponse<IEnumerable<HourlySalesDto>>.SuccessResponse(sales));
        }

        [HttpGet("live-orders")]
        public async Task<IActionResult> GetLiveOrders([FromQuery] int? outletId)
        {
            var campusId = User.ResolveCampusId(Request);
            var (resolvedOutletId, errorResult) = await ResolveDashboardOutletAsync(campusId, outletId);
            if (errorResult != null) return errorResult;
            var orders = await _dashboardService.GetLiveOrdersAsync(campusId, resolvedOutletId);
            return Ok(CanteenApiResponse<IEnumerable<LiveOrderDto>>.SuccessResponse(orders));
        }

        [HttpGet("top-selling")]
        public async Task<IActionResult> GetTopSelling([FromQuery] int? outletId)
        {
            var campusId = User.ResolveCampusId(Request);
            var (resolvedOutletId, errorResult) = await ResolveDashboardOutletAsync(campusId, outletId);
            if (errorResult != null) return errorResult;
            if (await IsTodayOutsideSelectedAcademicYearAsync())
            {
                return Ok(CanteenApiResponse<IEnumerable<TopSellingItemDto>>.SuccessResponse(Array.Empty<TopSellingItemDto>()));
            }
            var items = await _dashboardService.GetTopSellingItemsAsync(campusId, resolvedOutletId);
            return Ok(CanteenApiResponse<IEnumerable<TopSellingItemDto>>.SuccessResponse(items));
        }

        [HttpGet("stock-alerts")]
        public async Task<IActionResult> GetStockAlerts([FromQuery] int? outletId)
        {
            var campusId = User.ResolveCampusId(Request);
            var (resolvedOutletId, errorResult) = await ResolveDashboardOutletAsync(campusId, outletId);
            if (errorResult != null) return errorResult;
            var alerts = await _dashboardService.GetStockAlertsAsync(campusId, resolvedOutletId);
            return Ok(CanteenApiResponse<IEnumerable<StockAlertDto>>.SuccessResponse(alerts));
        }

        [HttpGet("outlet-sales")]
        public async Task<IActionResult> GetOutletSales()
        {
            var campusId = User.ResolveCampusId(Request);
            var (restrictedOutletId, errorResult) = await ResolveDashboardOutletAsync(campusId, null);
            if (errorResult != null) return errorResult;
            if (await IsTodayOutsideSelectedAcademicYearAsync())
            {
                return Ok(CanteenApiResponse<IEnumerable<OutletSalesDto>>.SuccessResponse(Array.Empty<OutletSalesDto>()));
            }
            var sales = await _dashboardService.GetOutletSalesAsync(campusId);
            if (restrictedOutletId.HasValue)
            {
                sales = sales.Where(s => s.OutletId == restrictedOutletId.Value).ToList();
            }
            return Ok(CanteenApiResponse<IEnumerable<OutletSalesDto>>.SuccessResponse(sales));
        }
    }
}


