using CollegeManagement.API.DTOs.Canteen.Dashboard;
using CollegeManagement.API.Repositories.Interfaces.Canteen;
using CollegeManagement.API.Services.Interfaces.Canteen;

namespace CollegeManagement.API.Services.Implementations.Canteen
{
    public class CanteenDashboardService : ICanteenDashboardService
    {
        private readonly ICanteenDashboardRepository _repository;

        public CanteenDashboardService(ICanteenDashboardRepository repository)
        {
            _repository = repository;
        }

        public async Task<DashboardSummaryDto> GetSummaryAsync(int campusId, int? outletId = null)
        {
            return await _repository.GetSummaryAsync(campusId, outletId);
        }

        public async Task<IEnumerable<HourlySalesDto>> GetHourlySalesAsync(int campusId, int? outletId = null)
        {
            return await _repository.GetHourlySalesAsync(campusId, outletId);
        }

        public async Task<IEnumerable<LiveOrderDto>> GetLiveOrdersAsync(int campusId, int? outletId = null)
        {
            return await _repository.GetLiveOrdersAsync(campusId, outletId);
        }

        public async Task<IEnumerable<TopSellingItemDto>> GetTopSellingItemsAsync(int campusId, int? outletId = null)
        {
            return await _repository.GetTopSellingItemsAsync(campusId, outletId);
        }

        public async Task<IEnumerable<StockAlertDto>> GetStockAlertsAsync(int campusId, int? outletId = null)
        {
            return await _repository.GetStockAlertsAsync(campusId, outletId);
        }

        public async Task<IEnumerable<OutletSalesDto>> GetOutletSalesAsync(int campusId)
        {
            return await _repository.GetOutletSalesAsync(campusId);
        }
    }
}


