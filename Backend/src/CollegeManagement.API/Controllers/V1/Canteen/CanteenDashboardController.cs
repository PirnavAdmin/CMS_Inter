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

        private async Task<int?> ResolveDashboardOutletAsync(int campusId, int? requestedOutletId)
        {
            if (User.IsOutletRestrictedRole())
            {
                var liveOutletId = await CanteenClaimsHelper.ResolveLiveAssignedOutletIdAsync(_dbContext, User, campusId);
                return liveOutletId ?? -1; // -1 signals unassigned restricted role
            }
            return requestedOutletId;
        }

        [HttpGet("summary")]
        public async Task<IActionResult> GetSummary([FromQuery] int? outletId)
        {
            var campusId = User.ResolveCampusId(Request);
            outletId = await ResolveDashboardOutletAsync(campusId, outletId);
            if (outletId == -1)
            {
                return StatusCode(403, CanteenApiResponse<string>.ErrorResponse("No canteen assigned yet. Please contact an administrator."));
            }
            var summary = await _dashboardService.GetSummaryAsync(campusId, outletId);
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
            outletId = await ResolveDashboardOutletAsync(campusId, outletId);
            if (outletId == -1)
            {
                return StatusCode(403, CanteenApiResponse<string>.ErrorResponse("No canteen assigned yet. Please contact an administrator."));
            }
            if (await IsTodayOutsideSelectedAcademicYearAsync())
            {
                return Ok(CanteenApiResponse<IEnumerable<HourlySalesDto>>.SuccessResponse(Array.Empty<HourlySalesDto>()));
            }
            var sales = await _dashboardService.GetHourlySalesAsync(campusId, outletId);
            return Ok(CanteenApiResponse<IEnumerable<HourlySalesDto>>.SuccessResponse(sales));
        }

        [HttpGet("live-orders")]
        public async Task<IActionResult> GetLiveOrders([FromQuery] int? outletId)
        {
            var campusId = User.ResolveCampusId(Request);
            outletId = await ResolveDashboardOutletAsync(campusId, outletId);
            if (outletId == -1)
            {
                return StatusCode(403, CanteenApiResponse<string>.ErrorResponse("No canteen assigned yet. Please contact an administrator."));
            }
            var orders = await _dashboardService.GetLiveOrdersAsync(campusId, outletId);
            return Ok(CanteenApiResponse<IEnumerable<LiveOrderDto>>.SuccessResponse(orders));
        }

        [HttpGet("top-selling")]
        public async Task<IActionResult> GetTopSelling([FromQuery] int? outletId)
        {
            var campusId = User.ResolveCampusId(Request);
            outletId = await ResolveDashboardOutletAsync(campusId, outletId);
            if (outletId == -1)
            {
                return StatusCode(403, CanteenApiResponse<string>.ErrorResponse("No canteen assigned yet. Please contact an administrator."));
            }
            if (await IsTodayOutsideSelectedAcademicYearAsync())
            {
                return Ok(CanteenApiResponse<IEnumerable<TopSellingItemDto>>.SuccessResponse(Array.Empty<TopSellingItemDto>()));
            }
            var items = await _dashboardService.GetTopSellingItemsAsync(campusId, outletId);
            return Ok(CanteenApiResponse<IEnumerable<TopSellingItemDto>>.SuccessResponse(items));
        }

        [HttpGet("stock-alerts")]
        public async Task<IActionResult> GetStockAlerts([FromQuery] int? outletId)
        {
            var campusId = User.ResolveCampusId(Request);
            outletId = await ResolveDashboardOutletAsync(campusId, outletId);
            if (outletId == -1)
            {
                return StatusCode(403, CanteenApiResponse<string>.ErrorResponse("No canteen assigned yet. Please contact an administrator."));
            }
            var alerts = await _dashboardService.GetStockAlertsAsync(campusId, outletId);
            return Ok(CanteenApiResponse<IEnumerable<StockAlertDto>>.SuccessResponse(alerts));
        }

        [HttpGet("outlet-sales")]
        public async Task<IActionResult> GetOutletSales()
        {
            if (await IsTodayOutsideSelectedAcademicYearAsync())
            {
                return Ok(CanteenApiResponse<IEnumerable<OutletSalesDto>>.SuccessResponse(Array.Empty<OutletSalesDto>()));
            }
            var campusId = User.ResolveCampusId(Request);
            var restrictedOutletId = await ResolveDashboardOutletAsync(campusId, null);
            if (restrictedOutletId == -1)
            {
                return StatusCode(403, CanteenApiResponse<string>.ErrorResponse("No canteen assigned yet. Please contact an administrator."));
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


