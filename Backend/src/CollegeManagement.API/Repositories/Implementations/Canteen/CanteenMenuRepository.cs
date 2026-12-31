using System.Collections.Concurrent;
using System.Data;
using CollegeManagement.API.Data;
using CollegeManagement.API.DTOs.Canteen.Menu;
using CollegeManagement.API.Helpers.Canteen;
using CollegeManagement.API.Models.Canteen;
using CollegeManagement.API.Repositories.Interfaces.Canteen;
using Dapper;
using Microsoft.EntityFrameworkCore;

namespace CollegeManagement.API.Repositories.Implementations.Canteen
{
    public class CanteenMenuRepository : ICanteenMenuRepository
    {
        private static readonly ConcurrentDictionary<string, bool> _extraCapacityColumnReady = new(StringComparer.OrdinalIgnoreCase);
        private readonly AppDbContext _dbContext;
        private readonly DatabaseContext _connectionFactory;

        public CanteenMenuRepository(AppDbContext dbContext, DatabaseContext connectionFactory)
        {
            _dbContext = dbContext;
            _connectionFactory = connectionFactory;
        }

        private async Task EnsureExtraCapacityColumnAsync()
        {
            var conn = _dbContext.Database.GetDbConnection();
            var dbKey = conn.Database ?? "default";
            if (_extraCapacityColumnReady.ContainsKey(dbKey)) return;

            var shouldClose = conn.State != ConnectionState.Open;
            if (shouldClose) await conn.OpenAsync();
            try
            {
                var exists = await conn.ExecuteScalarAsync<int>(
                    @"SELECT COUNT(1)
                      FROM INFORMATION_SCHEMA.COLUMNS
                      WHERE TABLE_SCHEMA = DATABASE()
                        AND TABLE_NAME = 'CanteenMenuItems'
                        AND COLUMN_NAME = 'ExtraCapacityToday'");

                if (exists == 0)
                {
                    await conn.ExecuteAsync(
                        "ALTER TABLE `CanteenMenuItems` ADD COLUMN `ExtraCapacityToday` INT NOT NULL DEFAULT 0 AFTER `RemainingCapacity`");
                }
                _extraCapacityColumnReady[dbKey] = true;
            }
            catch
            {
                // Ignore if concurrent DDL already added the column
                _extraCapacityColumnReady[dbKey] = true;
            }
            finally
            {
                if (shouldClose && conn.State == ConnectionState.Open)
                    await conn.CloseAsync();
            }
        }

        public async Task<IEnumerable<CanteenMenuItem>> GetAllAsync(int campusId, MenuItemFilterDto? filter = null)
        {
            await EnsureExtraCapacityColumnAsync();
            var query = _dbContext.CanteenMenuItems
                .Include(m => m.Category)
                .Include(m => m.Outlet)
                .Include(m => m.Variants)
                .Include(m => m.AddOns)
                .Where(m => m.CampusId == campusId);

            if (filter != null)
            {
                if (filter.OutletId.HasValue && filter.OutletId.Value > 0)
                {
                    query = query.Where(m => m.OutletId == filter.OutletId.Value);
                }
                if (filter.CategoryId.HasValue && filter.CategoryId.Value > 0)
                {
                    query = query.Where(m => m.CategoryId == filter.CategoryId.Value);
                }
                if (!string.IsNullOrWhiteSpace(filter.FoodType) && filter.FoodType != "ALL")
                {
                    query = query.Where(m => m.FoodType == filter.FoodType);
                }
                if (!string.IsNullOrWhiteSpace(filter.Status) && filter.Status != "ALL")
                {
                    query = query.Where(m => m.Status == filter.Status);
                }
                if (!string.IsNullOrWhiteSpace(filter.SearchTerm))
                {
                    var term = filter.SearchTerm.Trim().ToLower();
                    query = query.Where(m => m.Name.ToLower().Contains(term) || m.Code.ToLower().Contains(term));
                }
            }

            return await query.OrderBy(m => m.Code).AsNoTracking().ToListAsync();
        }

        public async Task<CanteenMenuItem?> GetByIdAsync(int id, int campusId)
        {
            await EnsureExtraCapacityColumnAsync();
            return await _dbContext.CanteenMenuItems
                .Include(m => m.Category)
                .Include(m => m.Outlet)
                .Include(m => m.Variants)
                .Include(m => m.AddOns)
                .FirstOrDefaultAsync(m => m.MenuItemId == id && m.CampusId == campusId);
        }

        public async Task<bool> ExistsByCodeAsync(string code, int campusId, int? excludeId = null)
        {
            var query = _dbContext.CanteenMenuItems
                .Where(m => m.CampusId == campusId && m.Code.ToLower() == code.Trim().ToLower());

            if (excludeId.HasValue)
            {
                query = query.Where(m => m.MenuItemId != excludeId.Value);
            }

            return await query.AnyAsync();
        }

        public async Task<CanteenMenuItem> CreateAsync(CanteenMenuItem item)
        {
            try
            {
                using var connection = _connectionFactory.CreateConnection();
                var created = await connection.QueryFirstOrDefaultAsync<CanteenMenuItem>(
                    "sp_Canteen_CreateMenuItem",
                    new
                    {
                        p_CampusId = item.CampusId,
                        p_OutletId = item.OutletId,
                        p_CategoryId = item.CategoryId,
                        p_Code = item.Code,
                        p_Name = item.Name,
                        p_Description = item.Description,
                        p_FoodType = item.FoodType,
                        p_Price = item.Price,
                        p_DailyCapacity = item.DailyCapacity,
                        p_RemainingCapacity = item.RemainingCapacity,
                        p_Availability = item.Availability,
                        p_Status = item.Status,
                        p_PublicationStatus = item.PublicationStatus,
                        p_ServingSize = item.ServingSize,
                        p_Calories = item.Calories,
                        p_ImageUrl = item.ImageUrl,
                        p_AllergensJson = item.AllergensJson,
                        p_WorkingDaysJson = item.WorkingDaysJson,
                        p_StartTime = item.StartTime,
                        p_EndTime = item.EndTime
                    },
                    commandType: CommandType.StoredProcedure);

                var targetId = created?.MenuItemId ?? item.MenuItemId;
                if (targetId > 0)
                {
                    if (item.DiscountPercent > 0)
                    {
                        await connection.ExecuteAsync(
                            "UPDATE `CanteenMenuItems` SET `DiscountPercent` = @DiscountPercent WHERE `MenuItemId` = @MenuItemId;",
                            new { item.DiscountPercent, MenuItemId = targetId });
                        if (created != null)
                        {
                            created.DiscountPercent = item.DiscountPercent;
                        }
                    }

                    if (item.Variants != null && item.Variants.Any())
                    {
                        foreach (var v in item.Variants)
                        {
                            await connection.ExecuteAsync(
                                "sp_Canteen_AddMenuItemVariant",
                                new { p_MenuItemId = targetId, p_Name = v.Name, p_Price = v.Price },
                                commandType: CommandType.StoredProcedure);
                        }
                    }

                    if (item.AddOns != null && item.AddOns.Any())
                    {
                        foreach (var a in item.AddOns)
                        {
                            await connection.ExecuteAsync(
                                "sp_Canteen_AddMenuItemAddon",
                                new { p_MenuItemId = targetId, p_Name = a.Name, p_Price = a.Price },
                                commandType: CommandType.StoredProcedure);
                        }
                    }
                }

                return created ?? item;
            }
            catch
            {
                await _dbContext.CanteenMenuItems.AddAsync(item);
                await _dbContext.SaveChangesAsync();
                return item;
            }
        }

        public async Task<CanteenMenuItem> UpdateAsync(CanteenMenuItem item)
        {
            await EnsureExtraCapacityColumnAsync();
            item.UpdatedAt = DateTime.UtcNow;
            _dbContext.CanteenMenuItems.Update(item);
            await _dbContext.SaveChangesAsync();
            return item;
        }

        public async Task<bool> DeleteAsync(int id, int campusId)
        {
            try
            {
                using var connection = _connectionFactory.CreateConnection();
                await connection.ExecuteAsync(
                    "sp_Canteen_ClearMenuItemVariants",
                    new { p_MenuItemId = id },
                    commandType: CommandType.StoredProcedure);
                await connection.ExecuteAsync(
                    "sp_Canteen_ClearMenuItemAddons",
                    new { p_MenuItemId = id },
                    commandType: CommandType.StoredProcedure);

                var rows = await connection.ExecuteScalarAsync<int>(
                    "sp_Canteen_DeleteMenuItem",
                    new { p_MenuItemId = id, p_CampusId = campusId },
                    commandType: CommandType.StoredProcedure);

                if (rows > 0) return true;
            }
            catch { }

            try
            {
                var item = await _dbContext.CanteenMenuItems
                    .Include(m => m.Variants)
                    .Include(m => m.AddOns)
                    .FirstOrDefaultAsync(m => m.MenuItemId == id && m.CampusId == campusId);
                if (item == null) return false;

                if (item.Variants != null && item.Variants.Any())
                {
                    _dbContext.CanteenMenuItemVariants.RemoveRange(item.Variants);
                }
                if (item.AddOns != null && item.AddOns.Any())
                {
                    _dbContext.CanteenMenuItemAddons.RemoveRange(item.AddOns);
                }

                _dbContext.CanteenMenuItems.Remove(item);
                await _dbContext.SaveChangesAsync();
                return true;
            }
            catch
            {
                return false;
            }
        }

        public async Task<int> GetHistoricalOrderCountAsync(int menuItemId)
        {
            try
            {
                using var connection = _connectionFactory.CreateConnection();
                return await connection.ExecuteScalarAsync<int>(
                    "sp_Canteen_GetMenuItemHistoricalOrderCount",
                    new { p_MenuItemId = menuItemId },
                    commandType: CommandType.StoredProcedure);
            }
            catch
            {
                return await _dbContext.CanteenOrderItems
                    .AsNoTracking()
                    .CountAsync(oi => oi.MenuItemId == menuItemId);
            }
        }

        public async Task<int> GetActiveTodayOrderCountAsync(int menuItemId)
        {
            try
            {
                var istToday = IndianTime.Today;
                var startOfTodayUtc = IndianTime.ToUtc(istToday);
                var endOfTodayUtc = IndianTime.ToUtc(istToday.AddDays(1));
                var activeStatuses = new[] { "Pending", "Placed", "Accepted", "Preparing", "Ready for Pickup", "Ready" };

                return await _dbContext.CanteenOrderItems
                    .AsNoTracking()
                    .Where(oi => oi.MenuItemId == menuItemId)
                    .Where(oi => oi.Order != null &&
                                 oi.Order.OrderDate >= startOfTodayUtc &&
                                 oi.Order.OrderDate < endOfTodayUtc &&
                                 activeStatuses.Contains(oi.Order.Status))
                    .CountAsync();
            }
            catch
            {
                return 0;
            }
        }

        public async Task<bool> DeductCapacityAsync(int menuItemId, int quantity)
        {
            await EnsureExtraCapacityColumnAsync();
            var item = await _dbContext.CanteenMenuItems.FindAsync(menuItemId);
            if (item == null) return false;

            var todayIst = IndianTime.Today;
            if (item.LastResetDate == null || item.LastResetDate.Value.Date < todayIst)
            {
                item.RemainingCapacity = item.DailyCapacity;
                item.ExtraCapacityToday = 0;
                if (item.Availability == "SoldOut") item.Availability = "Available";
                item.LastResetDate = todayIst;
                await _dbContext.SaveChangesAsync();
            }

            var rows = await _dbContext.Database.ExecuteSqlInterpolatedAsync(
                $@"UPDATE CanteenMenuItems
                   SET RemainingCapacity = RemainingCapacity - {quantity},
                       HistoricalOrderCount = HistoricalOrderCount + {quantity},
                       Availability = CASE WHEN RemainingCapacity - {quantity} <= 0 THEN 'SoldOut' ELSE Availability END,
                       UpdatedAt = {DateTime.UtcNow}
                   WHERE MenuItemId = {menuItemId} AND RemainingCapacity >= {quantity}");

            if (rows <= 0)
            {
                throw new InvalidOperationException($"Insufficient remaining capacity for '{item.Name}'.");
            }

            await _dbContext.Entry(item).ReloadAsync();
            return true;
        }

        public async Task<bool> RestoreCapacityAsync(int menuItemId, int quantity)
        {
            if (quantity <= 0) return false;
            await EnsureExtraCapacityColumnAsync();
            var item = await _dbContext.CanteenMenuItems.FindAsync(menuItemId);
            if (item == null) return false;

            var maxToday = Math.Max(0, item.DailyCapacity) + Math.Max(0, item.ExtraCapacityToday);
            item.RemainingCapacity = Math.Min(maxToday, Math.Max(0, item.RemainingCapacity) + quantity);
            item.HistoricalOrderCount = Math.Max(0, item.HistoricalOrderCount - quantity);
            if (string.Equals(item.Availability, "SoldOut", StringComparison.OrdinalIgnoreCase) && item.RemainingCapacity > 0)
            {
                item.Availability = "Available";
            }
            item.UpdatedAt = DateTime.UtcNow;

            await _dbContext.SaveChangesAsync();
            return true;
        }

        public async Task<int> ResetDailyCapacityAsync(int campusId, bool force = false, int? outletId = null)
        {
            await EnsureExtraCapacityColumnAsync();
            var todayIst = IndianTime.Today;
            var query = _dbContext.CanteenMenuItems.Where(m => campusId <= 0 || m.CampusId == campusId);
            if (outletId.HasValue && outletId.Value > 0)
            {
                query = query.Where(m => m.OutletId == outletId.Value);
            }
            if (!force)
            {
                query = query.Where(m => m.LastResetDate == null || m.LastResetDate < todayIst);
            }

            var items = await query.ToListAsync();
            if (items.Count == 0) return 0;
            foreach (var item in items)
            {
                item.RemainingCapacity = item.DailyCapacity;
                item.ExtraCapacityToday = 0;
                if (item.Availability == "SoldOut") item.Availability = "Available";
                item.LastResetDate = todayIst;
                item.UpdatedAt = DateTime.UtcNow;
            }

            return await _dbContext.SaveChangesAsync();
        }
    }
}

