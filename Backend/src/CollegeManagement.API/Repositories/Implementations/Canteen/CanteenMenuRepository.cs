using System.Data;
using CollegeManagement.API.Data;
using CollegeManagement.API.DTOs.Canteen.Menu;
using CollegeManagement.API.Helpers.Canteen;
using CollegeManagement.API.Models.Canteen;
using CollegeManagement.API.Models.Canteen;
using CollegeManagement.API.Models.Canteen;
using CollegeManagement.API.Repositories.Interfaces.Canteen;
using Dapper;
using Microsoft.EntityFrameworkCore;

namespace CollegeManagement.API.Repositories.Implementations.Canteen
{
    public class CanteenMenuRepository : ICanteenMenuRepository
    {
        private readonly AppDbContext _dbContext;
        private readonly DatabaseContext _connectionFactory;

        public CanteenMenuRepository(AppDbContext dbContext, DatabaseContext connectionFactory)
        {
            _dbContext = dbContext;
            _connectionFactory = connectionFactory;
        }

        public async Task<IEnumerable<CanteenMenuItem>> GetAllAsync(int campusId, MenuItemFilterDto? filter = null)
        {
            try
            {
                using var connection = _connectionFactory.CreateConnection();
                var items = await connection.QueryAsync<CanteenMenuItem, CanteenCategory, CanteenOutlet, CanteenMenuItem>(
                    "sp_Canteen_GetAllMenuItems",
                    (item, category, outlet) =>
                    {
                        item.Category = category;
                        item.Outlet = outlet;
                        return item;
                    },
                    new
                    {
                        p_CampusId = campusId,
                        p_OutletId = filter?.OutletId ?? 0,
                        p_CategoryId = filter?.CategoryId ?? 0,
                        p_FoodType = filter?.FoodType,
                        p_Status = filter?.Status,
                        p_SearchTerm = filter?.SearchTerm
                    },
                    splitOn: "CategoryId,OutletId",
                    commandType: CommandType.StoredProcedure);

                if (filter?.OutletId is > 0)
                {
                    items = items.Where(m => m.OutletId == filter.OutletId.Value);
                }

                return items;
            }
            catch
            {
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
        }

        public async Task<CanteenMenuItem?> GetByIdAsync(int id, int campusId)
        {
            try
            {
                using var connection = _connectionFactory.CreateConnection();
                using var multi = await connection.QueryMultipleAsync(
                    "sp_Canteen_GetMenuItemById",
                    new { p_MenuItemId = id, p_CampusId = campusId },
                    commandType: CommandType.StoredProcedure);

                var menuItem = await multi.ReadFirstOrDefaultAsync<CanteenMenuItem>();
                if (menuItem != null)
                {
                    menuItem.Variants = (await multi.ReadAsync<CanteenMenuItemVariant>()).ToList();
                    menuItem.AddOns = (await multi.ReadAsync<CanteenMenuItemAddon>()).ToList();

                    if (menuItem.CategoryId > 0)
                    {
                        menuItem.Category = await _dbContext.CanteenCategories.AsNoTracking().FirstOrDefaultAsync(c => c.CategoryId == menuItem.CategoryId);
                    }
                    if (menuItem.OutletId > 0)
                    {
                        menuItem.Outlet = await _dbContext.CanteenOutlets.AsNoTracking().FirstOrDefaultAsync(o => o.OutletId == menuItem.OutletId);
                    }
                }

                return menuItem;
            }
            catch
            {
                return await _dbContext.CanteenMenuItems
                    .Include(m => m.Category)
                    .Include(m => m.Outlet)
                    .Include(m => m.Variants)
                    .Include(m => m.AddOns)
                    .FirstOrDefaultAsync(m => m.MenuItemId == id && m.CampusId == campusId);
            }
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
            try
            {
                using var connection = _connectionFactory.CreateConnection();
                var updated = await connection.QueryFirstOrDefaultAsync<CanteenMenuItem>(
                    "sp_Canteen_UpdateMenuItem",
                    new
                    {
                        p_MenuItemId = item.MenuItemId,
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

                if (item.Variants != null)
                {
                    await connection.ExecuteAsync(
                        "sp_Canteen_ClearMenuItemVariants",
                        new { p_MenuItemId = item.MenuItemId },
                        commandType: CommandType.StoredProcedure);

                    foreach (var v in item.Variants)
                    {
                        await connection.ExecuteAsync(
                            "sp_Canteen_AddMenuItemVariant",
                            new { p_MenuItemId = item.MenuItemId, p_Name = v.Name, p_Price = v.Price },
                            commandType: CommandType.StoredProcedure);
                    }
                }

                if (item.AddOns != null)
                {
                    await connection.ExecuteAsync(
                        "sp_Canteen_ClearMenuItemAddons",
                        new { p_MenuItemId = item.MenuItemId },
                        commandType: CommandType.StoredProcedure);

                    foreach (var a in item.AddOns)
                    {
                        await connection.ExecuteAsync(
                            "sp_Canteen_AddMenuItemAddon",
                            new { p_MenuItemId = item.MenuItemId, p_Name = a.Name, p_Price = a.Price },
                            commandType: CommandType.StoredProcedure);
                    }
                }

                return updated ?? item;
            }
            catch
            {
                item.UpdatedAt = DateTime.UtcNow;
                _dbContext.CanteenMenuItems.Update(item);
                await _dbContext.SaveChangesAsync();
                return item;
            }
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
                return 0;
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
            try
            {
                using var connection = _connectionFactory.CreateConnection();
                var result = await connection.QueryFirstOrDefaultAsync(
                    "sp_Canteen_DeductMenuItemCapacity",
                    new { p_MenuItemId = menuItemId, p_Quantity = quantity },
                    commandType: CommandType.StoredProcedure);
                return result != null;
            }
            catch
            {
                var item = await _dbContext.CanteenMenuItems.FindAsync(menuItemId);
                if (item == null) return false;

                if (item.LastResetDate == null || item.LastResetDate < DateTime.UtcNow.Date)
                {
                    item.RemainingCapacity = item.DailyCapacity;
                    if (item.Availability == "SoldOut") item.Availability = "Available";
                    item.LastResetDate = DateTime.UtcNow.Date;
                }

                item.RemainingCapacity = Math.Max(0, item.RemainingCapacity - quantity);
                item.HistoricalOrderCount += quantity;
                if (item.RemainingCapacity <= 0) item.Availability = "SoldOut";
                item.UpdatedAt = DateTime.UtcNow;

                await _dbContext.SaveChangesAsync();
                return true;
            }
        }

        public async Task<bool> RestoreCapacityAsync(int menuItemId, int quantity)
        {
            try
            {
                using var connection = _connectionFactory.CreateConnection();
                var result = await connection.QueryFirstOrDefaultAsync(
                    "sp_Canteen_RestoreMenuItemCapacity",
                    new { p_MenuItemId = menuItemId, p_Quantity = quantity },
                    commandType: CommandType.StoredProcedure);
                return result != null;
            }
            catch
            {
                var item = await _dbContext.CanteenMenuItems.FindAsync(menuItemId);
                if (item == null) return false;

                item.RemainingCapacity = Math.Min(item.DailyCapacity, item.RemainingCapacity + quantity);
                item.HistoricalOrderCount = Math.Max(0, item.HistoricalOrderCount - quantity);
                if (item.Availability == "SoldOut" && item.RemainingCapacity > 0) item.Availability = "Available";
                item.UpdatedAt = DateTime.UtcNow;

                await _dbContext.SaveChangesAsync();
                return true;
            }
        }

        public async Task<int> ResetDailyCapacityAsync(int campusId, bool force = false, int? outletId = null)
        {
            if (outletId.HasValue && outletId.Value > 0)
            {
                var outletQuery = _dbContext.CanteenMenuItems
                    .Where(m => (campusId <= 0 || m.CampusId == campusId) && m.OutletId == outletId.Value);
                if (!force)
                {
                    var today = DateTime.UtcNow.Date;
                    outletQuery = outletQuery.Where(m => m.LastResetDate == null || m.LastResetDate < today);
                }

                var outletItems = await outletQuery.ToListAsync();
                foreach (var item in outletItems)
                {
                    item.RemainingCapacity = item.DailyCapacity;
                    if (item.Availability == "SoldOut") item.Availability = "Available";
                    item.LastResetDate = DateTime.UtcNow.Date;
                    item.UpdatedAt = DateTime.UtcNow;
                }

                return await _dbContext.SaveChangesAsync();
            }

            try
            {
                using var connection = _connectionFactory.CreateConnection();
                return await connection.ExecuteScalarAsync<int>(
                    "sp_Canteen_ResetDailyMenuCapacity",
                    new { p_CampusId = campusId, p_Force = force },
                    commandType: CommandType.StoredProcedure);
            }
            catch
            {
                var query = _dbContext.CanteenMenuItems.Where(m => campusId <= 0 || m.CampusId == campusId);
                if (!force)
                {
                    var today = DateTime.UtcNow.Date;
                    query = query.Where(m => m.LastResetDate == null || m.LastResetDate < today);
                }

                var items = await query.ToListAsync();
                foreach (var item in items)
                {
                    item.RemainingCapacity = item.DailyCapacity;
                    if (item.Availability == "SoldOut") item.Availability = "Available";
                    item.LastResetDate = DateTime.UtcNow.Date;
                    item.UpdatedAt = DateTime.UtcNow;
                }

                return await _dbContext.SaveChangesAsync();
            }
        }
    }
}

