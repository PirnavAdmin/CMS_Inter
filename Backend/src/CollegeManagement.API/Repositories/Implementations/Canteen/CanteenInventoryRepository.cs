using System.Data;
using CollegeManagement.API.Data;
using CollegeManagement.API.Models.Canteen;
using CollegeManagement.API.Models.Canteen;
using CollegeManagement.API.Repositories.Interfaces.Canteen;
using Dapper;
using Microsoft.EntityFrameworkCore;

namespace CollegeManagement.API.Repositories.Implementations.Canteen
{
    public class CanteenInventoryRepository : ICanteenInventoryRepository
    {
        private readonly AppDbContext _dbContext;
        private readonly DatabaseContext _connectionFactory;

        public CanteenInventoryRepository(AppDbContext dbContext, DatabaseContext connectionFactory)
        {
            _dbContext = dbContext;
            _connectionFactory = connectionFactory;
        }

        public async Task<IEnumerable<CanteenInventoryItem>> GetItemsAsync(int campusId, int? outletId = null, string? storeType = null)
        {
            var query = _dbContext.CanteenInventoryItems
                .Include(i => i.Outlet)
                .Include(i => i.Warehouse)
                .Where(i => i.CampusId == campusId);

            if (!string.IsNullOrWhiteSpace(storeType) && storeType.Equals("CentralWarehouse", StringComparison.OrdinalIgnoreCase))
            {
                query = query.Where(i => i.WarehouseId != null || i.StoreType == "CentralWarehouse" || i.OutletId == null);
            }
            else if (outletId.HasValue && outletId.Value > 0)
            {
                query = query.Where(i => i.OutletId == outletId.Value && i.StoreType != "CentralWarehouse");
            }
            else if (!string.IsNullOrWhiteSpace(storeType) && storeType.Equals("KitchenOutlet", StringComparison.OrdinalIgnoreCase))
            {
                query = query.Where(i => i.StoreType != "CentralWarehouse" && i.OutletId != null);
            }

            var result = await query.OrderBy(i => i.IngredientName).AsNoTracking().ToListAsync();

            var hasDuplicates = result
                .GroupBy(i => new
                {
                    Scope = (i.WarehouseId != null || i.StoreType == "CentralWarehouse" || i.OutletId == null)
                        ? "CENTRAL"
                        : $"OUTLET_{i.OutletId}",
                    Name = (i.IngredientName ?? string.Empty).Trim().ToLowerInvariant()
                })
                .Any(g => g.Count() > 1);

            if (hasDuplicates)
            {
                await MergeDuplicateItemsAsync(campusId);
                result = await query.OrderBy(i => i.IngredientName).AsNoTracking().ToListAsync();
            }

            return result;
        }

        private async Task MergeDuplicateItemsAsync(int campusId)
        {
            var allCampusItems = await _dbContext.CanteenInventoryItems
                .Where(i => i.CampusId == campusId)
                .OrderBy(i => i.ItemId)
                .ToListAsync();

            var duplicateGroups = allCampusItems
                .GroupBy(i => new
                {
                    Scope = (i.WarehouseId != null || i.StoreType == "CentralWarehouse" || i.OutletId == null)
                        ? "CENTRAL"
                        : $"OUTLET_{i.OutletId}",
                    Name = (i.IngredientName ?? string.Empty).Trim().ToLowerInvariant()
                })
                .Where(g => g.Count() > 1)
                .ToList();

            if (duplicateGroups.Count == 0) return;

            foreach (var group in duplicateGroups)
            {
                var ordered = group.OrderBy(i => i.ItemId).ToList();
                var primary = ordered[0];
                var duplicates = ordered.Skip(1).ToList();
                var dupIds = duplicates.Select(d => d.ItemId).ToList();

                primary.IngredientName = primary.IngredientName.Trim();
                primary.AvailableQuantity += duplicates.Sum(d => d.AvailableQuantity);
                primary.ReorderLevel = Math.Max(primary.ReorderLevel, duplicates.Max(d => d.ReorderLevel));

                var latestCost = ordered.LastOrDefault(d => d.CostPerUnit > 0)?.CostPerUnit;
                if (latestCost.HasValue) primary.CostPerUnit = latestCost.Value;

                var latestBatch = ordered.LastOrDefault(d => !string.IsNullOrWhiteSpace(d.BatchNumber))?.BatchNumber;
                if (!string.IsNullOrWhiteSpace(latestBatch)) primary.BatchNumber = latestBatch;

                var latestExpiry = ordered.LastOrDefault(d => d.ExpiryDate.HasValue)?.ExpiryDate;
                if (latestExpiry.HasValue) primary.ExpiryDate = latestExpiry;

                primary.Status = primary.AvailableQuantity <= 0
                    ? "Out of Stock"
                    : (primary.AvailableQuantity <= primary.ReorderLevel ? "Low Stock" : "In Stock");
                primary.UpdatedAt = DateTime.UtcNow;

                var movements = await _dbContext.CanteenStockMovements
                    .Where(m => dupIds.Contains(m.ItemId))
                    .ToListAsync();
                foreach (var mov in movements)
                {
                    mov.ItemId = primary.ItemId;
                }

                var requests = await _dbContext.CanteenStockRequests
                    .Where(r => r.ItemId.HasValue && dupIds.Contains(r.ItemId.Value))
                    .ToListAsync();
                foreach (var req in requests)
                {
                    req.ItemId = primary.ItemId;
                }

                _dbContext.CanteenInventoryItems.RemoveRange(duplicates);
            }

            await _dbContext.SaveChangesAsync();
        }

        public async Task<CanteenInventoryItem?> GetItemByIdAsync(int id, int campusId)
        {
            return await _dbContext.CanteenInventoryItems
                .Include(i => i.Outlet)
                .Include(i => i.Warehouse)
                .FirstOrDefaultAsync(i => i.ItemId == id && i.CampusId == campusId);
        }

        public async Task<CanteenInventoryItem> AddItemAsync(CanteenInventoryItem item)
        {
            try
            {
                item.CreatedAt = DateTime.UtcNow;
                await _dbContext.CanteenInventoryItems.AddAsync(item);
                await _dbContext.SaveChangesAsync();
                return item;
            }
            catch
            {
                using var connection = _connectionFactory.CreateConnection();
                var created = await connection.QueryFirstOrDefaultAsync<CanteenInventoryItem>(
                    "sp_Canteen_AddInventoryItem",
                    new
                    {
                        p_CampusId = item.CampusId,
                        p_OutletId = item.OutletId,
                        p_IngredientName = item.IngredientName,
                        p_Category = item.Category,
                        p_AvailableQuantity = item.AvailableQuantity,
                        p_Unit = item.Unit,
                        p_ReorderLevel = item.ReorderLevel,
                        p_CostPerUnit = item.CostPerUnit,
                        p_BatchNumber = item.BatchNumber,
                        p_ExpiryDate = item.ExpiryDate,
                        p_Status = item.Status
                    },
                    commandType: CommandType.StoredProcedure);

                return created ?? item;
            }
        }

        public async Task<CanteenInventoryItem> UpdateItemAsync(CanteenInventoryItem item)
        {
            try
            {
                var existing = await _dbContext.CanteenInventoryItems.FirstOrDefaultAsync(i => i.ItemId == item.ItemId && i.CampusId == item.CampusId);
                if (existing != null)
                {
                    existing.IngredientName = item.IngredientName;
                    existing.Category = item.Category;
                    existing.AvailableQuantity = item.AvailableQuantity;
                    existing.Unit = item.Unit;
                    existing.ReorderLevel = item.ReorderLevel;
                    existing.CostPerUnit = item.CostPerUnit;
                    existing.BatchNumber = item.BatchNumber;
                    existing.ExpiryDate = item.ExpiryDate;
                    existing.Status = item.Status;
                    if (item.OutletId > 0) existing.OutletId = item.OutletId;
                    existing.UpdatedAt = DateTime.UtcNow;
                    await _dbContext.SaveChangesAsync();
                    return existing;
                }
            }
            catch { }

            try
            {
                using var connection = _connectionFactory.CreateConnection();
                var updated = await connection.QueryFirstOrDefaultAsync<CanteenInventoryItem>(
                    "sp_Canteen_UpdateInventoryItem",
                    new
                    {
                        p_ItemId = item.ItemId,
                        p_AvailableQuantity = item.AvailableQuantity,
                        p_CostPerUnit = item.CostPerUnit,
                        p_Status = item.Status
                    },
                    commandType: CommandType.StoredProcedure);

                return updated ?? item;
            }
            catch
            {
                item.UpdatedAt = DateTime.UtcNow;
                _dbContext.CanteenInventoryItems.Update(item);
                await _dbContext.SaveChangesAsync();
                return item;
            }
        }

        public async Task<bool> DeleteItemAsync(int id, int campusId)
        {
            try
            {
                var item = await _dbContext.CanteenInventoryItems.FirstOrDefaultAsync(i => i.ItemId == id && i.CampusId == campusId);
                if (item == null) return false;

                var movements = _dbContext.CanteenStockMovements.Where(m => m.ItemId == id);
                _dbContext.CanteenStockMovements.RemoveRange(movements);

                _dbContext.CanteenInventoryItems.Remove(item);
                await _dbContext.SaveChangesAsync();
                return true;
            }
            catch
            {
                return false;
            }
        }

        public async Task<CanteenStockMovement> AddMovementAsync(CanteenStockMovement movement)
        {
            try
            {
                using var connection = _connectionFactory.CreateConnection();
                var created = await connection.QueryFirstOrDefaultAsync<CanteenStockMovement>(
                    "sp_Canteen_AddStockMovement",
                    new
                    {
                        p_ItemId = movement.ItemId,
                        p_MovementType = movement.MovementType,
                        p_Quantity = movement.Quantity,
                        p_BatchNumber = movement.BatchNumber,
                        p_ExpiryDate = movement.ExpiryDate,
                        p_Reference = movement.Reference,
                        p_Reason = movement.Reason,
                        p_PerformedBy = movement.PerformedBy
                    },
                    commandType: CommandType.StoredProcedure);

                return created ?? movement;
            }
            catch
            {
                await _dbContext.CanteenStockMovements.AddAsync(movement);
                await _dbContext.SaveChangesAsync();
                return movement;
            }
        }

        public async Task<IEnumerable<CanteenStockMovement>> GetLedgerAsync(int campusId, int? outletId = null, string? storeType = null)
        {
            var query = _dbContext.CanteenStockMovements
                .Include(m => m.Item)
                    .ThenInclude(i => i!.Outlet)
                .Include(m => m.Item)
                    .ThenInclude(i => i!.Warehouse)
                .Where(m => m.Item != null && m.Item.CampusId == campusId);

            if (!string.IsNullOrWhiteSpace(storeType) && storeType.Equals("CentralWarehouse", StringComparison.OrdinalIgnoreCase))
            {
                query = query.Where(m => m.Item!.WarehouseId != null || m.Item.StoreType == "CentralWarehouse" || m.Item.OutletId == null);
            }
            else if (outletId.HasValue && outletId.Value > 0)
            {
                query = query.Where(m => m.Item!.OutletId == outletId.Value && m.Item.StoreType != "CentralWarehouse");
            }
            else if (!string.IsNullOrWhiteSpace(storeType) && storeType.Equals("KitchenOutlet", StringComparison.OrdinalIgnoreCase))
            {
                query = query.Where(m => m.Item!.StoreType != "CentralWarehouse" && m.Item.OutletId != null);
            }

            return await query.OrderByDescending(m => m.DateTime).AsNoTracking().ToListAsync();
        }

        public async Task<IEnumerable<CanteenPurchaseOrder>> GetPurchaseOrdersAsync(int campusId, int? outletId = null, string? storeType = null)
        {
            var query = _dbContext.CanteenPurchaseOrders
                .Include(p => p.Supplier)
                .Include(p => p.Warehouse)
                .Where(p => p.CampusId == campusId);

            if (!string.IsNullOrWhiteSpace(storeType) && storeType.Equals("CentralWarehouse", StringComparison.OrdinalIgnoreCase))
            {
                query = query.Where(p => p.WarehouseId != null || p.OutletId == null);
            }
            else if (outletId.HasValue && outletId.Value > 0)
            {
                query = query.Where(p => p.OutletId == outletId.Value);
            }

            return await query.OrderByDescending(p => p.OrderDate).AsNoTracking().ToListAsync();
        }

        public async Task<CanteenPurchaseOrder?> GetPurchaseOrderByIdAsync(int id, int campusId)
        {
            return await _dbContext.CanteenPurchaseOrders
                .Include(p => p.Supplier)
                .Include(p => p.Warehouse)
                .FirstOrDefaultAsync(p => p.PurchaseOrderId == id && p.CampusId == campusId);
        }

        public async Task<CanteenPurchaseOrder> CreatePurchaseOrderAsync(CanteenPurchaseOrder po)
        {
            try
            {
                using var connection = _connectionFactory.CreateConnection();
                var created = await connection.QueryFirstOrDefaultAsync<CanteenPurchaseOrder>(
                    "sp_Canteen_CreatePurchaseOrder",
                    new
                    {
                        p_CampusId = po.CampusId,
                        p_OutletId = po.OutletId,
                        p_PoNumber = po.PoNumber,
                        p_SupplierId = po.SupplierId,
                        p_SupplierName = po.SupplierName,
                        p_OrderDate = po.OrderDate,
                        p_ExpectedDelivery = po.ExpectedDelivery,
                        p_TotalAmount = po.TotalAmount,
                        p_Status = po.Status,
                        p_ItemsJson = po.ItemsJson
                    },
                    commandType: CommandType.StoredProcedure);

                return created ?? po;
            }
            catch
            {
                await _dbContext.CanteenPurchaseOrders.AddAsync(po);
                await _dbContext.SaveChangesAsync();
                return po;
            }
        }

        public async Task<CanteenPurchaseOrder> UpdatePurchaseOrderAsync(CanteenPurchaseOrder po)
        {
            try
            {
                using var connection = _connectionFactory.CreateConnection();
                var updated = await connection.QueryFirstOrDefaultAsync<CanteenPurchaseOrder>(
                    "sp_Canteen_UpdatePurchaseOrderStatus",
                    new
                    {
                        p_PurchaseOrderId = po.PurchaseOrderId,
                        p_Status = po.Status
                    },
                    commandType: CommandType.StoredProcedure);

                return updated ?? po;
            }
            catch
            {
                po.UpdatedAt = DateTime.UtcNow;
                _dbContext.CanteenPurchaseOrders.Update(po);
                await _dbContext.SaveChangesAsync();
                return po;
            }
        }

        public async Task<IEnumerable<CanteenSupplier>> GetSuppliersAsync(int campusId)
        {
            try
            {
                using var connection = _connectionFactory.CreateConnection();
                return await connection.QueryAsync<CanteenSupplier>(
                    "sp_Canteen_GetSuppliers",
                    new { p_CampusId = campusId },
                    commandType: CommandType.StoredProcedure);
            }
            catch
            {
                return await _dbContext.CanteenSuppliers
                    .Where(s => s.CampusId == campusId)
                    .OrderBy(s => s.Name)
                    .AsNoTracking()
                    .ToListAsync();
            }
        }

        public async Task<CanteenSupplier?> GetSupplierByIdAsync(int id, int campusId)
        {
            try
            {
                using var connection = _connectionFactory.CreateConnection();
                return await connection.QueryFirstOrDefaultAsync<CanteenSupplier>(
                    "sp_Canteen_GetSupplierById",
                    new { p_SupplierId = id, p_CampusId = campusId },
                    commandType: CommandType.StoredProcedure);
            }
            catch
            {
                return await _dbContext.CanteenSuppliers
                    .FirstOrDefaultAsync(s => s.SupplierId == id && s.CampusId == campusId);
            }
        }

        public async Task<CanteenSupplier> CreateSupplierAsync(CanteenSupplier supplier)
        {
            try
            {
                using var connection = _connectionFactory.CreateConnection();
                var created = await connection.QueryFirstOrDefaultAsync<CanteenSupplier>(
                    "sp_Canteen_CreateSupplier",
                    new
                    {
                        p_CampusId = supplier.CampusId,
                        p_Name = supplier.Name,
                        p_ContactPerson = supplier.ContactPerson,
                        p_Phone = supplier.Phone,
                        p_Email = supplier.Email,
                        p_Address = supplier.Address,
                        p_SuppliedCategories = supplier.SuppliedCategories,
                        p_Status = supplier.Status
                    },
                    commandType: CommandType.StoredProcedure);

                return created ?? supplier;
            }
            catch
            {
                await _dbContext.CanteenSuppliers.AddAsync(supplier);
                await _dbContext.SaveChangesAsync();
                return supplier;
            }
        }

        public async Task<CanteenSupplier?> UpdateSupplierAsync(CanteenSupplier supplier)
        {
            try
            {
                using var connection = _connectionFactory.CreateConnection();
                var updated = await connection.QueryFirstOrDefaultAsync<CanteenSupplier>(
                    "sp_Canteen_UpdateSupplier",
                    new
                    {
                        p_SupplierId = supplier.SupplierId,
                        p_CampusId = supplier.CampusId,
                        p_Name = supplier.Name,
                        p_ContactPerson = supplier.ContactPerson,
                        p_Phone = supplier.Phone,
                        p_Email = supplier.Email,
                        p_Address = supplier.Address,
                        p_SuppliedCategories = supplier.SuppliedCategories,
                        p_Gstin = supplier.Gstin,
                        p_FssaiNumber = supplier.FssaiNumber,
                        p_Status = supplier.Status
                    },
                    commandType: CommandType.StoredProcedure);

                return updated ?? supplier;
            }
            catch
            {
                var existing = await _dbContext.CanteenSuppliers.FirstOrDefaultAsync(s => s.SupplierId == supplier.SupplierId && s.CampusId == supplier.CampusId);
                if (existing == null) return null;

                existing.Name = supplier.Name;
                existing.ContactPerson = supplier.ContactPerson;
                existing.Phone = supplier.Phone;
                existing.Email = supplier.Email;
                existing.Address = supplier.Address;
                existing.SuppliedCategories = supplier.SuppliedCategories;
                existing.Gstin = supplier.Gstin ?? existing.Gstin;
                existing.FssaiNumber = supplier.FssaiNumber ?? existing.FssaiNumber;
                existing.Status = supplier.Status ?? existing.Status;

                _dbContext.CanteenSuppliers.Update(existing);
                await _dbContext.SaveChangesAsync();
                return existing;
            }
        }

        public async Task<(bool success, string actionTaken, int linkedPoCount)> DeleteSupplierAsync(int id, int campusId)
        {
            try
            {
                using var connection = _connectionFactory.CreateConnection();
                var result = await connection.QueryFirstOrDefaultAsync<dynamic>(
                    "sp_Canteen_DeleteSupplier",
                    new { p_SupplierId = id, p_CampusId = campusId },
                    commandType: CommandType.StoredProcedure);

                if (result != null)
                {
                    var dict = (IDictionary<string, object>)result;
                    var successVal = dict.ContainsKey("Success") ? Convert.ToInt32(dict["Success"]) == 1 : true;
                    var action = dict.ContainsKey("ActionTaken") ? dict["ActionTaken"]?.ToString() ?? "HARD_DELETED" : "HARD_DELETED";
                    var poCount = dict.ContainsKey("LinkedPOCount") ? Convert.ToInt32(dict["LinkedPOCount"]) : 0;
                    return (successVal, action, poCount);
                }
                return (false, "NOT_FOUND", 0);
            }
            catch
            {
                var supplier = await _dbContext.CanteenSuppliers.FirstOrDefaultAsync(s => s.SupplierId == id && s.CampusId == campusId);
                if (supplier == null) return (false, "NOT_FOUND", 0);

                var poCount = await _dbContext.CanteenPurchaseOrders.CountAsync(po => po.SupplierId == id && po.CampusId == campusId);
                if (poCount > 0)
                {
                    supplier.Status = "Inactive";
                    _dbContext.CanteenSuppliers.Update(supplier);
                    await _dbContext.SaveChangesAsync();
                    return (true, "SOFT_DELETED", poCount);
                }

                _dbContext.CanteenSuppliers.Remove(supplier);
                await _dbContext.SaveChangesAsync();
                return (true, "HARD_DELETED", 0);
            }
        }

        public async Task<CanteenSupplier?> ToggleSupplierStatusAsync(int id, int campusId, string status)
        {
            try
            {
                using var connection = _connectionFactory.CreateConnection();
                var updated = await connection.QueryFirstOrDefaultAsync<CanteenSupplier>(
                    "sp_Canteen_ToggleSupplierStatus",
                    new { p_SupplierId = id, p_CampusId = campusId, p_Status = status },
                    commandType: CommandType.StoredProcedure);

                return updated;
            }
            catch
            {
                var supplier = await _dbContext.CanteenSuppliers.FirstOrDefaultAsync(s => s.SupplierId == id && s.CampusId == campusId);
                if (supplier == null) return null;

                supplier.Status = status;
                _dbContext.CanteenSuppliers.Update(supplier);
                await _dbContext.SaveChangesAsync();
                return supplier;
            }
        }

        public async Task<IEnumerable<CanteenStockRequest>> GetStockRequestsAsync(int campusId, int? outletId = null, string? status = null)
        {
            var query = _dbContext.CanteenStockRequests
                .Include(r => r.Outlet)
                .Include(r => r.Item)
                .Where(r => r.CampusId == campusId);

            if (outletId.HasValue && outletId.Value > 0)
            {
                query = query.Where(r => r.OutletId == outletId.Value);
            }

            if (!string.IsNullOrWhiteSpace(status) && !string.Equals(status, "ALL", StringComparison.OrdinalIgnoreCase))
            {
                query = query.Where(r => r.Status == status);
            }

            return await query.OrderByDescending(r => r.CreatedAt).AsNoTracking().ToListAsync();
        }

        public async Task<CanteenStockRequest?> GetStockRequestByIdAsync(string id, int campusId)
        {
            return await _dbContext.CanteenStockRequests
                .Include(r => r.Outlet)
                .Include(r => r.Item)
                .FirstOrDefaultAsync(r => r.RequestId == id && r.CampusId == campusId);
        }

        public async Task<CanteenStockRequest> CreateStockRequestAsync(CanteenStockRequest request)
        {
            if (string.IsNullOrWhiteSpace(request.RequestId))
            {
                request.RequestId = $"REQ-{DateTime.UtcNow:yyyy}-{Random.Shared.Next(1000, 9999)}";
            }
            request.CreatedAt = DateTime.UtcNow;
            await _dbContext.CanteenStockRequests.AddAsync(request);
            await _dbContext.SaveChangesAsync();
            return request;
        }

        public async Task<CanteenStockRequest> UpdateStockRequestAsync(CanteenStockRequest request)
        {
            request.UpdatedAt = DateTime.UtcNow;
            _dbContext.CanteenStockRequests.Update(request);
            await _dbContext.SaveChangesAsync();
            return request;
        }

        public async Task<bool> DeleteStockRequestAsync(string id, int campusId)
        {
            var req = await _dbContext.CanteenStockRequests.FirstOrDefaultAsync(r => r.RequestId == id && r.CampusId == campusId);
            if (req == null) return false;

            _dbContext.CanteenStockRequests.Remove(req);
            await _dbContext.SaveChangesAsync();
            return true;
        }
    }
}

