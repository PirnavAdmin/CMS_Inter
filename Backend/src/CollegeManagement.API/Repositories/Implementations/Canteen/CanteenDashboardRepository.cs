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
            const string sql = @"
                SELECT 
                    COUNT(1) AS TotalOrders,
                    COALESCE(SUM(CASE WHEN DATE(CONVERT_TZ(OrderDate, '+00:00', '+05:30')) = DATE(CONVERT_TZ(UTC_TIMESTAMP(), '+00:00', '+05:30')) AND Status != 'Cancelled' THEN 1 ELSE 0 END), 0) AS TodayOrders,
                    COALESCE(SUM(CASE WHEN DATE(CONVERT_TZ(OrderDate, '+00:00', '+05:30')) = DATE(CONVERT_TZ(UTC_TIMESTAMP(), '+00:00', '+05:30')) AND Status != 'Cancelled' THEN TotalAmount ELSE 0 END), 0) AS TodayRevenue,
                    COALESCE(SUM(CASE WHEN Status != 'Cancelled' THEN TotalAmount ELSE 0 END), 0) AS TotalSales,
                    COALESCE(SUM(CASE WHEN Status IN ('Placed', 'Accepted', 'Preparing', 'Ready for Pickup') THEN 1 ELSE 0 END), 0) AS ActiveOrders,
                    COALESCE(SUM(CASE WHEN Status = 'Placed' THEN 1 ELSE 0 END), 0) AS PendingOrders,
                    COALESCE(SUM(CASE WHEN Status = 'Accepted' THEN 1 ELSE 0 END), 0) AS AcceptedOrders,
                    COALESCE(SUM(CASE WHEN Status = 'Preparing' THEN 1 ELSE 0 END), 0) AS PreparingOrders,
                    COALESCE(SUM(CASE WHEN Status = 'Ready for Pickup' THEN 1 ELSE 0 END), 0) AS ReadyForPickup,
                    COALESCE(SUM(CASE WHEN Status IN ('Completed', 'Collected') THEN 1 ELSE 0 END), 0) AS CompletedOrders,
                    COALESCE(SUM(CASE WHEN Status = 'Cancelled' THEN 1 ELSE 0 END), 0) AS CancelledOrders,
                    (SELECT COUNT(1) FROM `CanteenOutlets` WHERE `CampusId` = @CampusId AND `Status` = 'Active') AS ActiveOutlets
                FROM `CanteenOrders`
                WHERE `CampusId` = @CampusId
                  AND (@OutletId IS NULL OR @OutletId <= 0 OR `OutletId` = @OutletId);";

            var summary = await connection.QueryFirstOrDefaultAsync<dynamic>(
                sql,
                new { CampusId = campusId, OutletId = outletId });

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
            const string sql = @"
                SELECT 
                    DATE_FORMAT(CONVERT_TZ(OrderDate, '+00:00', '+05:30'), '%H:00') AS Hour,
                    COALESCE(SUM(TotalAmount), 0) AS Sales,
                    COUNT(1) AS Orders
                FROM `CanteenOrders`
                WHERE `CampusId` = @CampusId
                  AND DATE(CONVERT_TZ(OrderDate, '+00:00', '+05:30')) = DATE(CONVERT_TZ(UTC_TIMESTAMP(), '+00:00', '+05:30'))
                  AND `Status` != 'Cancelled'
                  AND (@OutletId IS NULL OR @OutletId <= 0 OR `OutletId` = @OutletId)
                GROUP BY DATE_FORMAT(CONVERT_TZ(OrderDate, '+00:00', '+05:30'), '%H:00')
                ORDER BY Hour ASC;";

            return await connection.QueryAsync<HourlySalesDto>(
                sql,
                new { CampusId = campusId, OutletId = outletId });
        }

        public async Task<IEnumerable<LiveOrderDto>> GetLiveOrdersAsync(int campusId, int? outletId = null)
        {
            using var connection = _connectionFactory.CreateConnection();
            const string sql = @"
                SELECT 
                    o.OrderId,
                    o.OrderId AS Id,
                    o.Token,
                    o.CustomerName,
                    o.CustomerName AS Customer,
                    o.CustomerRole,
                    co.Name AS OutletName,
                    co.Code AS OutletCode,
                    (SELECT COUNT(1) FROM `CanteenOrderItems` oi WHERE oi.OrderId = o.OrderId) AS ItemCount,
                    o.TotalAmount,
                    o.TotalAmount AS Total,
                    o.Status,
                    o.OrderDate,
                    COALESCE((SELECT pt.Status FROM `CanteenPaymentTransactions` pt WHERE pt.OrderId = o.OrderId ORDER BY pt.PaidAt DESC LIMIT 1), 'Pending') AS PaymentStatus,
                    COALESCE((SELECT pt.Method FROM `CanteenPaymentTransactions` pt WHERE pt.OrderId = o.OrderId ORDER BY pt.PaidAt DESC LIMIT 1), '') AS PaymentMethod,
                    CONCAT(TIMESTAMPDIFF(MINUTE, o.OrderDate, UTC_TIMESTAMP()), 'm') AS ElapsedTime,
                    CONCAT(TIMESTAMPDIFF(MINUTE, o.OrderDate, UTC_TIMESTAMP()), 'm') AS Slot,
                    DATE_FORMAT(CONVERT_TZ(o.OrderDate, '+00:00', '+05:30'), '%h:%i %p') AS OrderTime
                FROM `CanteenOrders` o
                INNER JOIN `CanteenOutlets` co ON o.OutletId = co.OutletId
                WHERE o.CampusId = @CampusId
                  AND o.Status IN ('Placed', 'Accepted', 'Preparing', 'Ready for Pickup', 'Ready')
                  AND (@OutletId IS NULL OR @OutletId <= 0 OR o.OutletId = @OutletId)
                ORDER BY 
                    CASE o.Status
                        WHEN 'Preparing' THEN 1
                        WHEN 'Ready for Pickup' THEN 2
                        WHEN 'Ready' THEN 2
                        WHEN 'Accepted' THEN 3
                        WHEN 'Placed' THEN 4
                        ELSE 5
                    END,
                    o.OrderDate DESC
                LIMIT 20;";

            var orders = (await connection.QueryAsync<LiveOrderDto>(
                sql,
                new { CampusId = campusId, OutletId = outletId }))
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
            const string sql = @"
                SELECT 
                    mi.MenuItemId AS Id,
                    mi.Code,
                    mi.Name,
                    cat.Name AS Category,
                    mi.FoodType,
                    CAST(COALESCE(SUM(oi.Quantity), 0) AS SIGNED) AS Count,
                    CAST(COALESCE(SUM(oi.Quantity), 0) AS SIGNED) AS QtySold,
                    COALESCE(SUM(oi.TotalPrice), 0) AS Revenue
                FROM `CanteenOrderItems` oi
                INNER JOIN `CanteenOrders` o ON oi.OrderId = o.OrderId
                INNER JOIN `CanteenMenuItems` mi ON oi.MenuItemId = mi.MenuItemId
                INNER JOIN `CanteenCategories` cat ON mi.CategoryId = cat.CategoryId
                WHERE o.CampusId = @CampusId
                  AND o.Status != 'Cancelled'
                  AND (@OutletId IS NULL OR @OutletId <= 0 OR o.OutletId = @OutletId)
                GROUP BY mi.MenuItemId, mi.Code, mi.Name, cat.Name, mi.FoodType
                ORDER BY QtySold DESC
                LIMIT 5;";

            return await connection.QueryAsync<TopSellingItemDto>(
                sql,
                new { CampusId = campusId, OutletId = outletId });
        }

        public async Task<IEnumerable<StockAlertDto>> GetStockAlertsAsync(int campusId, int? outletId = null)
        {
            using var connection = _connectionFactory.CreateConnection();
            const string sql = @"
                SELECT 
                    i.ItemId AS Id,
                    i.ItemId,
                    i.OutletId,
                    COALESCE(co.Name, 'Central Warehouse') AS Outlet,
                    COALESCE(co.Name, 'Central Warehouse') AS OutletName,
                    i.IngredientName AS Ingredient,
                    i.IngredientName,
                    i.AvailableQuantity,
                    CONCAT(i.AvailableQuantity, ' ', i.Unit) AS Available,
                    i.Unit,
                    i.ReorderLevel,
                    CASE 
                        WHEN i.ExpiryDate IS NOT NULL AND i.ExpiryDate < @TodayIst THEN 'Expired'
                        WHEN i.AvailableQuantity <= 0 THEN 'Out of Stock'
                        WHEN i.AvailableQuantity <= i.ReorderLevel THEN 'Low Stock'
                        ELSE COALESCE(i.Status, 'Low Stock')
                    END AS Status
                FROM `CanteenInventoryItems` i
                LEFT JOIN `CanteenOutlets` co ON i.OutletId = co.OutletId
                WHERE i.CampusId = @CampusId
                  AND (@OutletId IS NULL OR @OutletId <= 0 OR i.OutletId = @OutletId)
                  AND (i.AvailableQuantity <= i.ReorderLevel OR i.Status IN ('Low Stock', 'Out of Stock', 'Expired') OR (i.ExpiryDate IS NOT NULL AND i.ExpiryDate <= @TodayIst))
                ORDER BY i.AvailableQuantity ASC
                LIMIT 20;";

            return await connection.QueryAsync<StockAlertDto>(
                sql,
                new { CampusId = campusId, OutletId = outletId, TodayIst = Helpers.Canteen.IndianTime.Today });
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

