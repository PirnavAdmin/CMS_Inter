using System.Data;
using CollegeManagement.API.Data;
using CollegeManagement.API.Models.Canteen;
using CollegeManagement.API.Models.Canteen;
using CollegeManagement.API.Repositories.Interfaces.Canteen;
using Dapper;
using Microsoft.EntityFrameworkCore;

namespace CollegeManagement.API.Repositories.Implementations.Canteen
{
    public class CanteenOrderRepository : ICanteenOrderRepository
    {
        private readonly AppDbContext _dbContext;
        private readonly DatabaseContext _connectionFactory;

        public CanteenOrderRepository(AppDbContext dbContext, DatabaseContext connectionFactory)
        {
            _dbContext = dbContext;
            _connectionFactory = connectionFactory;
        }

        public async Task<IEnumerable<CanteenOrder>> GetAllAsync(int campusId, int? outletId = null, string? status = null, string? searchTerm = null)
        {
            try
            {
                using var connection = _connectionFactory.CreateConnection();
                using var multi = await connection.QueryMultipleAsync(
                    "sp_Canteen_GetAllOrders",
                    new
                    {
                        p_CampusId = campusId,
                        p_OutletId = outletId ?? 0,
                        p_Status = status,
                        p_SearchTerm = searchTerm
                    },
                    commandType: CommandType.StoredProcedure);

                var orders = multi.Read<CanteenOrder, CanteenOutlet, CanteenOrder>(
                    (order, outlet) =>
                    {
                        order.Outlet = outlet;
                        return order;
                    },
                    splitOn: "OutletId").ToList();

                var items = (await multi.ReadAsync<CanteenOrderItem>()).ToList();
                var itemsByOrder = items.GroupBy(i => i.OrderId).ToDictionary(g => g.Key, g => g.ToList());

                foreach (var o in orders)
                {
                    if (itemsByOrder.TryGetValue(o.OrderId, out var orderItems))
                    {
                        o.Items = orderItems;
                    }
                }

                if (outletId.HasValue && outletId.Value > 0)
                {
                    orders = orders.Where(o => o.OutletId == outletId.Value).ToList();
                }

                return orders;
            }
            catch
            {
                var query = _dbContext.CanteenOrders
                    .AsNoTracking()
                    .AsSplitQuery()
                    .Include(o => o.Outlet)
                    .Include(o => o.Items)
                    .Include(o => o.Timeline)
                    .Include(o => o.Payments)
                    .Where(o => o.CampusId == campusId);

                if (outletId.HasValue && outletId.Value > 0)
                {
                    query = query.Where(o => o.OutletId == outletId.Value);
                }

                if (!string.IsNullOrWhiteSpace(status) && status != "ALL")
                {
                    query = query.Where(o => o.Status == status);
                }

                if (!string.IsNullOrWhiteSpace(searchTerm))
                {
                    var term = searchTerm.Trim().ToLower();
                    query = query.Where(o => o.OrderId.ToLower().Contains(term) ||
                                             o.Token.ToLower().Contains(term) ||
                                             o.CustomerName.ToLower().Contains(term));
                }

                return await query.OrderByDescending(o => o.OrderDate).AsNoTracking().ToListAsync();
            }
        }

        public async Task<IEnumerable<CanteenOrder>> GetByUserIdAsync(int userId, int campusId, bool activeOnly = false)
        {
            var query = _dbContext.CanteenOrders
                .AsNoTracking()
                .AsSplitQuery()
                .Include(o => o.Outlet)
                .Include(o => o.Items)
                .Include(o => o.Timeline)
                .Include(o => o.Payments)
                .Where(o => o.CampusId == campusId && o.UserId == userId);

            if (activeOnly)
            {
                var activeStatuses = new[] { "Pending", "Placed", "Accepted", "Preparing", "Ready for Pickup", "Ready" };
                query = query.Where(o => activeStatuses.Contains(o.Status));
            }

            return await query
                .OrderByDescending(o => o.OrderDate)
                .Take(activeOnly ? 10 : 50)
                .ToListAsync();
        }

        public async Task<CanteenOrder?> GetByIdAsync(string id, int campusId)
        {
            try
            {
                using var connection = _connectionFactory.CreateConnection();
                using var multi = await connection.QueryMultipleAsync(
                    "sp_Canteen_GetOrderById",
                    new { p_OrderId = id, p_CampusId = campusId },
                    commandType: CommandType.StoredProcedure);

                var order = await multi.ReadFirstOrDefaultAsync<CanteenOrder>();
                if (order != null)
                {
                    order.Items = (await multi.ReadAsync<CanteenOrderItem>()).ToList();
                    order.Timeline = (await multi.ReadAsync<CanteenOrderTimeline>()).ToList();
                    order.Payments = (await multi.ReadAsync<CanteenPaymentTransaction>()).ToList();

                    var outlet = await _dbContext.CanteenOutlets.FindAsync(order.OutletId);
                    order.Outlet = outlet;
                }

                return order;
            }
            catch
            {
                return await _dbContext.CanteenOrders
                    .AsNoTracking()
                    .AsSplitQuery()
                    .Include(o => o.Outlet)
                    .Include(o => o.Items)
                    .Include(o => o.Timeline)
                    .Include(o => o.Payments)
                    .FirstOrDefaultAsync(o => o.OrderId == id && o.CampusId == campusId);
            }
        }

        public async Task<string> GenerateNextDailyTokenAsync(int outletId, DateTime date)
        {
            try
            {
                using var connection = _connectionFactory.CreateConnection();
                var token = await connection.ExecuteScalarAsync<string>(
                    "sp_Canteen_GenerateNextDailyToken",
                    new { p_OutletId = outletId, p_OrderDate = date.Date },
                    commandType: CommandType.StoredProcedure);

                if (!string.IsNullOrWhiteSpace(token))
                {
                    return token;
                }
            }
            catch
            {
                // Fall back to EF Core token calculation below
            }

            try
            {
                var istStartUtc = date.Date.AddHours(-5).AddMinutes(-30);
                var activeStatuses = new[] { "Placed", "Accepted", "Preparing", "Ready for Pickup", "Ready" };
                var tokens = await _dbContext.CanteenOrders
                    .AsNoTracking()
                    .Where(o => o.OutletId == outletId && (o.OrderDate >= istStartUtc || activeStatuses.Contains(o.Status)))
                    .Select(o => o.Token)
                    .ToListAsync();

                int maxNum = 100;
                foreach (var t in tokens)
                {
                    if (string.IsNullOrWhiteSpace(t)) continue;
                    var tail = t.Split('-').LastOrDefault();
                    if (int.TryParse(tail, out var num) && num > maxNum)
                    {
                        maxNum = num;
                    }
                }
                return $"T-{maxNum + 1}";
            }
            catch
            {
                return $"T-{DateTimeOffset.UtcNow.ToUnixTimeSeconds() % 10000}";
            }
        }

        public async Task<CanteenOrder> CreateAsync(CanteenOrder order)
        {
            if (order.Payments != null)
            {
                foreach (var payment in order.Payments)
                {
                    if (string.IsNullOrWhiteSpace(payment.TransactionId) ||
                        payment.TransactionId.Equals("PENDING-COUNTER-COLLECTION", StringComparison.OrdinalIgnoreCase) ||
                        await _dbContext.CanteenPaymentTransactions.AnyAsync(p => p.TransactionId == payment.TransactionId))
                    {
                        var methodPrefix = !string.IsNullOrWhiteSpace(payment.Method) && payment.Method.Contains("Cash", StringComparison.OrdinalIgnoreCase)
                            ? "CASH"
                            : (!string.IsNullOrWhiteSpace(payment.Method) && payment.Method.Contains("UPI", StringComparison.OrdinalIgnoreCase) ? "UPI" : "TXN");
                        payment.TransactionId = $"{methodPrefix}-{order.OrderId.Replace("ORD-", "")}-{Guid.NewGuid().ToString("N")[..6].ToUpper()}";
                    }
                }
            }

            await _dbContext.CanteenOrders.AddAsync(order);
            await _dbContext.SaveChangesAsync();
            return order;
        }

        public async Task<CanteenOrder> UpdateAsync(CanteenOrder order)
        {
            try
            {
                using var connection = _connectionFactory.CreateConnection();
                await connection.ExecuteAsync(
                    "sp_Canteen_UpdateOrderStatus",
                    new
                    {
                        p_OrderId = order.OrderId,
                        p_Status = order.Status,
                        p_CancellationReason = order.CancellationReason
                    },
                    commandType: CommandType.StoredProcedure);

                order.UpdatedAt = DateTime.UtcNow;
                return order;
            }
            catch
            {
                order.UpdatedAt = DateTime.UtcNow;
                _dbContext.CanteenOrders.Update(order);
                await _dbContext.SaveChangesAsync();
                return order;
            }
        }

        public async Task<bool> UpdatePaymentTransactionAsync(CanteenPaymentTransaction payment)
        {
            try
            {
                using var connection = _connectionFactory.CreateConnection();
                var rows = await connection.ExecuteAsync(
                    @"UPDATE CanteenPaymentTransactions 
                      SET Status = @Status, PaidAt = @PaidAt, TransactionId = @TransactionId, Method = @Method
                      WHERE OrderId = @OrderId;",
                    new
                    {
                        payment.Status,
                        payment.PaidAt,
                        payment.TransactionId,
                        payment.Method,
                        payment.OrderId
                    });
                return rows > 0;
            }
            catch
            {
                var existing = await _dbContext.CanteenPaymentTransactions.FirstOrDefaultAsync(p => p.OrderId == payment.OrderId);
                if (existing != null)
                {
                    existing.Status = payment.Status;
                    existing.PaidAt = payment.PaidAt;
                    existing.TransactionId = payment.TransactionId;
                    existing.Method = payment.Method;
                    await _dbContext.SaveChangesAsync();
                    return true;
                }
                return false;
            }
        }

        public async Task<bool> DeleteAsync(string id, int campusId)
        {
            try
            {
                var order = await _dbContext.CanteenOrders
                    .Include(o => o.Items)
                    .Include(o => o.Timeline)
                    .Include(o => o.Payments)
                    .FirstOrDefaultAsync(o => o.OrderId == id && (campusId <= 0 || o.CampusId == campusId));

                if (order == null) return false;

                _dbContext.CanteenOrders.Remove(order);
                await _dbContext.SaveChangesAsync();
                return true;
            }
            catch
            {
                using var connection = _connectionFactory.CreateConnection();
                var rows = await connection.ExecuteAsync(
                    "DELETE FROM Orders WHERE OrderId = @Id AND (@CampusId <= 0 OR CampusId = @CampusId);",
                    new { Id = id, CampusId = campusId });
                return rows > 0;
            }
        }
    }
}

