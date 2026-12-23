using System.Data;
using CollegeManagement.API.Data;
using CollegeManagement.API.Models.Canteen;
using CollegeManagement.API.Repositories.Interfaces.Canteen;
using Dapper;
using Microsoft.EntityFrameworkCore;

namespace CollegeManagement.API.Repositories.Implementations.Canteen
{
    public class CanteenCategoryRepository : ICanteenCategoryRepository
    {
        private readonly AppDbContext _dbContext;
        private readonly DatabaseContext _connectionFactory;

        public CanteenCategoryRepository(AppDbContext dbContext, DatabaseContext connectionFactory)
        {
            _dbContext = dbContext;
            _connectionFactory = connectionFactory;
        }

        public async Task<IEnumerable<CanteenCategory>> GetAllAsync(int campusId)
        {
            return await _dbContext.CanteenCategories
                .Where(c => c.CampusId == campusId)
                .OrderBy(c => c.DisplayOrder)
                .ThenBy(c => c.Name)
                .AsNoTracking()
                .ToListAsync();
        }

        public async Task<CanteenCategory?> GetByIdAsync(int id, int campusId)
        {
            return await _dbContext.CanteenCategories
                .FirstOrDefaultAsync(c => c.CategoryId == id && c.CampusId == campusId);
        }

        public async Task<bool> ExistsByNameAsync(string name, int campusId, int? excludeId = null)
        {
            var query = _dbContext.CanteenCategories
                .Where(c => c.CampusId == campusId && c.Name.ToLower() == name.Trim().ToLower());

            if (excludeId.HasValue)
            {
                query = query.Where(c => c.CategoryId != excludeId.Value);
            }

            return await query.AnyAsync();
        }

        public async Task<CanteenCategory> CreateAsync(CanteenCategory category)
        {
            await _dbContext.CanteenCategories.AddAsync(category);
            await _dbContext.SaveChangesAsync();
            return category;
        }

        public async Task<CanteenCategory> UpdateAsync(CanteenCategory category)
        {
            category.UpdatedAt = DateTime.UtcNow;
            _dbContext.CanteenCategories.Update(category);
            await _dbContext.SaveChangesAsync();
            return category;
        }

        public async Task<bool> DeleteAsync(int id, int campusId)
        {
            var category = await GetByIdAsync(id, campusId);
            if (category == null) return false;

            _dbContext.CanteenCategories.Remove(category);
            await _dbContext.SaveChangesAsync();
            return true;
        }

        public async Task<(int linkedItemCount, int historicalOrderCount)> GetDependencyCountsAsync(int categoryId)
        {
            try
            {
                using var connection = _connectionFactory.CreateConnection();
                var counts = await connection.QueryFirstOrDefaultAsync<dynamic>(
                    "sp_Canteen_GetCategoryDependencyCounts",
                    new { p_CategoryId = categoryId },
                    commandType: CommandType.StoredProcedure);

                int linkedItems = (int)(counts?.LinkedItemCount ?? 0);
                int orders = (int)(counts?.HistoricalOrderCount ?? 0);
                return (linkedItems, orders);
            }
            catch
            {
                var linkedItems = await _dbContext.CanteenMenuItems.CountAsync(m => m.CategoryId == categoryId);
                var orders = await _dbContext.CanteenOrderItems
                    .CountAsync(oi => _dbContext.CanteenMenuItems.Any(m => m.MenuItemId == oi.MenuItemId && m.CategoryId == categoryId));
                return (linkedItems, orders);
            }
        }

        public async Task<Dictionary<int, (int linkedItemCount, int historicalOrderCount)>> GetBatchDependencyCountsAsync(int campusId)
        {
            try
            {
                using var connection = _connectionFactory.CreateConnection();
                var rows = await connection.QueryAsync<dynamic>(
                    "sp_Canteen_GetBatchCategoryDependencyCounts",
                    new { p_CampusId = campusId },
                    commandType: CommandType.StoredProcedure);

                var result = new Dictionary<int, (int, int)>();
                foreach (var row in rows)
                {
                    int catId = (int)row.CategoryId;
                    int linked = (int)(row.LinkedItemCount ?? 0);
                    int orders = (int)(row.HistoricalOrderCount ?? 0);
                    result[catId] = (linked, orders);
                }
                return result;
            }
            catch
            {
                var linkedCounts = await _dbContext.CanteenMenuItems
                    .AsNoTracking()
                    .Where(m => m.CampusId == campusId)
                    .GroupBy(m => m.CategoryId)
                    .Select(g => new { CategoryId = g.Key, Count = g.Count() })
                    .ToDictionaryAsync(x => x.CategoryId, x => x.Count);

                var orderCounts = await (
                    from oi in _dbContext.CanteenOrderItems.AsNoTracking()
                    join m in _dbContext.CanteenMenuItems.AsNoTracking() on oi.MenuItemId equals m.MenuItemId
                    where m.CampusId == campusId
                    group oi by m.CategoryId into g
                    select new { CategoryId = g.Key, Count = g.Count() }
                ).ToDictionaryAsync(x => x.CategoryId, x => x.Count);

                var fallback = new Dictionary<int, (int, int)>();
                foreach (var catId in linkedCounts.Keys.Union(orderCounts.Keys))
                {
                    fallback[catId] = (
                        linkedCounts.GetValueOrDefault(catId, 0),
                        orderCounts.GetValueOrDefault(catId, 0)
                    );
                }
                return fallback;
            }
        }
    }
}


