using System.Data;
using CollegeManagement.API.Data;
using CollegeManagement.API.DTOs.Canteen.Dashboard;
using CollegeManagement.API.Repositories.Interfaces.Canteen;
using Dapper;

namespace CollegeManagement.API.Repositories.Implementations.Canteen
{
    public class CanteenDashboardRepository : ICanteenDashboardRepository
    {
        private readonly DatabaseContext _connectionFactory;

        public CanteenDashboardRepository(DatabaseContext connectionFactory)
        {
            _connectionFactory = connectionFactory;
        }

        public async Task<DashboardSummaryDto> GetSummaryAsync(int campusId, int? outletId = null)
        {
            using var connection = _connectionFactory.CreateConnection();
            var parameters = new DynamicParameters();
            parameters.Add("p_CampusId", campusId);
            parameters.Add("p_OutletId", outletId ?? 0);

            var summary = await connection.QueryFirstOrDefaultAsync<dynamic>(
                "sp_Canteen_GetDashboardSummary",
                parameters,
                commandType: CommandType.StoredProcedure);

            return new DashboardSummaryDto
            {
                TodayRevenue = (decimal)(summary?.TodayRevenue ?? 0m),
                TotalSales = (decimal)(summary?.TotalSales ?? 0m),
                TotalOrders = (int)(summary?.TotalOrders ?? 0),
                TodayOrders = (int)(summary?.TodayOrders ?? 0),
                ActiveOrders = (int)(summary?.ActiveOrders ?? 0),
                PendingOrders = (int)(summary?.PendingOrders ?? 0),
                AcceptedOrders = (int)(summary?.AcceptedOrders ?? 0),
                PreparingOrders = (int)(summary?.PreparingOrders ?? 0),
                ReadyForPickup = (int)(summary?.ReadyForPickup ?? 0),
                CompletedOrders = (int)(summary?.CompletedOrders ?? 0),
                CancelledOrders = (int)(summary?.CancelledOrders ?? 0),
                ActiveOutlets = (int)(summary?.ActiveOutlets ?? 1),
                AvgPrepTime = "14 mins",
                AveragePreparationTime = "14 mins",
                RevenueGrowthPercent = 12.4m,
                HourlyPeakTime = "12:30 PM - 01:45 PM"
            };
        }

        public async Task<IEnumerable<HourlySalesDto>> GetHourlySalesAsync(int campusId, int? outletId = null)
        {
            using var connection = _connectionFactory.CreateConnection();
            var parameters = new DynamicParameters();
            parameters.Add("p_CampusId", campusId);
            parameters.Add("p_OutletId", outletId ?? 0);

            return await connection.QueryAsync<HourlySalesDto>(
                "sp_Canteen_GetHourlySales",
                parameters,
                commandType: CommandType.StoredProcedure);
        }

        public async Task<IEnumerable<LiveOrderDto>> GetLiveOrdersAsync(int campusId, int? outletId = null)
        {
            using var connection = _connectionFactory.CreateConnection();
            var parameters = new DynamicParameters();
            parameters.Add("p_CampusId", campusId);
            parameters.Add("p_OutletId", outletId ?? 0);

            var orders = (await connection.QueryAsync<LiveOrderDto>(
                "sp_Canteen_GetLiveOrders",
                parameters,
                commandType: CommandType.StoredProcedure))
                .Where(o => string.Equals(o.Status, "Placed", StringComparison.OrdinalIgnoreCase)
                         || string.Equals(o.Status, "Accepted", StringComparison.OrdinalIgnoreCase)
                         || string.Equals(o.Status, "Preparing", StringComparison.OrdinalIgnoreCase)
                         || string.Equals(o.Status, "Ready for Pickup", StringComparison.OrdinalIgnoreCase)
                         || string.Equals(o.Status, "Ready", StringComparison.OrdinalIgnoreCase))
                .ToList();

            if (orders.Count > 0)
            {
                var orderIds = orders.Select(o => o.OrderId).ToList();
                var itemsParameters = new
                {
                    p_OrderIds = string.Join(",", orderIds)
                };

                var items = await connection.QueryAsync<dynamic>(
                    "sp_Canteen_GetLiveOrderItems",
                    itemsParameters,
                    commandType: CommandType.StoredProcedure);

                var itemsByOrder = items.GroupBy(i => (string)i.OrderId);

                foreach (var grp in itemsByOrder)
                {
                    var targetOrder = orders.FirstOrDefault(o => o.OrderId == grp.Key);
                    if (targetOrder != null)
                    {
                        targetOrder.Items = grp.Select(i => new LiveOrderItemDto
                        {
                            Name = (string)i.Name,
                            Qty = (int)i.Qty,
                            Price = (decimal)i.Price
                        }).ToList();
                    }
                }
            }

            return orders;
        }

        public async Task<IEnumerable<TopSellingItemDto>> GetTopSellingItemsAsync(int campusId, int? outletId = null)
        {
            using var connection = _connectionFactory.CreateConnection();
            var parameters = new DynamicParameters();
            parameters.Add("p_CampusId", campusId);
            parameters.Add("p_OutletId", outletId ?? 0);

            return await connection.QueryAsync<TopSellingItemDto>(
                "sp_Canteen_GetTopSellingItems",
                parameters,
                commandType: CommandType.StoredProcedure);
        }

        public async Task<IEnumerable<StockAlertDto>> GetStockAlertsAsync(int campusId, int? outletId = null)
        {
            using var connection = _connectionFactory.CreateConnection();
            var parameters = new DynamicParameters();
            parameters.Add("p_CampusId", campusId);
            parameters.Add("p_OutletId", outletId ?? 0);

            return await connection.QueryAsync<StockAlertDto>(
                "sp_Canteen_GetStockAlerts",
                parameters,
                commandType: CommandType.StoredProcedure);
        }

        public async Task<IEnumerable<OutletSalesDto>> GetOutletSalesAsync(int campusId)
        {
            using var connection = _connectionFactory.CreateConnection();
            var parameters = new DynamicParameters();
            parameters.Add("p_CampusId", campusId);

            return await connection.QueryAsync<OutletSalesDto>(
                "sp_Canteen_GetOutletSales",
                parameters,
                commandType: CommandType.StoredProcedure);
        }
    }
}

