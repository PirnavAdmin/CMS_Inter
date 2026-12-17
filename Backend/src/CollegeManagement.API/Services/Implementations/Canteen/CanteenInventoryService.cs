using System.Text.Json;
using CollegeManagement.API.DTOs.Canteen.Inventory;
using CollegeManagement.API.Models.Canteen;
using CollegeManagement.API.Repositories.Interfaces.Canteen;
using CollegeManagement.API.Services.Interfaces.Canteen;
using CollegeManagement.API.Services.Interfaces.Canteen;
using CollegeManagement.API.Services.Interfaces.Canteen;

namespace CollegeManagement.API.Services.Implementations.Canteen
{
    public class CanteenInventoryService : ICanteenInventoryService
    {
        private readonly ICanteenInventoryRepository _repository;
        private readonly ICanteenAuditService _auditService;
        private readonly ICanteenNotificationService _notificationService;

        public CanteenInventoryService(
            ICanteenInventoryRepository repository,
            ICanteenAuditService auditService,
            ICanteenNotificationService notificationService)
        {
            _repository = repository;
            _auditService = auditService;
            _notificationService = notificationService;
        }

        public async Task<IEnumerable<InventoryItemDto>> GetItemsAsync(int campusId, int? outletId = null, string? storeType = null)
        {
            var items = await _repository.GetItemsAsync(campusId, outletId, storeType);
            return items.Select(MapToItemDto).ToList();
        }

        public async Task<InventoryItemDto?> GetItemByIdAsync(int id, int campusId)
        {
            var item = await _repository.GetItemByIdAsync(id, campusId);
            return item == null ? null : MapToItemDto(item);
        }

        public async Task<InventoryItemDto> CreateItemAsync(CreateInventoryItemDto dto, int campusId, string performedBy)
        {
            var isCentral = string.Equals(dto.StoreType, "CentralWarehouse", StringComparison.OrdinalIgnoreCase) ||
                            dto.WarehouseId.HasValue ||
                            (dto.OutletId == null || dto.OutletId <= 0);

            var targetName = dto.IngredientName.Trim();
            var existingItems = await _repository.GetItemsAsync(
                campusId,
                isCentral ? null : dto.OutletId,
                isCentral ? "CentralWarehouse" : "KitchenOutlet");

            var existing = existingItems.FirstOrDefault(i =>
                string.Equals(i.IngredientName.Trim(), targetName, StringComparison.OrdinalIgnoreCase));

            if (existing != null)
            {
                existing.AvailableQuantity += dto.AvailableQuantity;
                if (dto.CostPerUnit > 0) existing.CostPerUnit = dto.CostPerUnit;
                if (dto.ReorderLevel > 0) existing.ReorderLevel = dto.ReorderLevel;
                if (!string.IsNullOrWhiteSpace(dto.BatchNumber)) existing.BatchNumber = dto.BatchNumber.Trim();
                if (dto.ExpiryDate.HasValue) existing.ExpiryDate = dto.ExpiryDate;
                existing.Status = existing.AvailableQuantity <= 0
                    ? "Out of Stock"
                    : (existing.AvailableQuantity <= existing.ReorderLevel ? "Low Stock" : "In Stock");
                existing.UpdatedAt = DateTime.UtcNow;

                var updatedExisting = await _repository.UpdateItemAsync(existing);

                if (dto.AvailableQuantity > 0)
                {
                    try
                    {
                        await _repository.AddMovementAsync(new CanteenStockMovement
                        {
                            ItemId = updatedExisting.ItemId,
                            MovementType = "Stock In",
                            Quantity = dto.AvailableQuantity,
                            BatchNumber = updatedExisting.BatchNumber,
                            ExpiryDate = updatedExisting.ExpiryDate,
                            Reference = "RESTOCK",
                            Reason = $"Restocked existing inventory item '{updatedExisting.IngredientName}'",
                            PerformedBy = performedBy,
                            DateTime = DateTime.UtcNow
                        });
                    }
                    catch { }
                }

                await _auditService.LogActionAsync(
                    campusId,
                    isCentral ? null : dto.OutletId,
                    performedBy,
                    "RESTOCK_INVENTORY_ITEM",
                    "CanteenInventoryItem",
                    updatedExisting.ItemId.ToString(),
                    $"Restocked '{updatedExisting.IngredientName}' by +{dto.AvailableQuantity} {updatedExisting.Unit} (New qty: {updatedExisting.AvailableQuantity})."
                );

                return MapToItemDto(updatedExisting);
            }

            var item = new CanteenInventoryItem
            {
                CampusId = campusId,
                OutletId = isCentral ? null : dto.OutletId,
                WarehouseId = isCentral ? (dto.WarehouseId ?? 1) : null,
                StoreType = isCentral ? "CentralWarehouse" : "KitchenOutlet",
                IngredientName = targetName,
                Category = string.IsNullOrWhiteSpace(dto.Category) ? "Groceries" : dto.Category.Trim(),
                AvailableQuantity = dto.AvailableQuantity,
                Unit = string.IsNullOrWhiteSpace(dto.Unit) ? "kg" : dto.Unit.Trim(),
                ReorderLevel = dto.ReorderLevel > 0 ? dto.ReorderLevel : 10m,
                CostPerUnit = dto.CostPerUnit,
                BatchNumber = dto.BatchNumber ?? $"BAT-{Random.Shared.Next(100, 999)}",
                ExpiryDate = dto.ExpiryDate,
                Status = dto.AvailableQuantity <= 0 ? "Out of Stock" : (dto.AvailableQuantity <= (dto.ReorderLevel > 0 ? dto.ReorderLevel : 10m) ? "Low Stock" : "In Stock"),
                CreatedAt = DateTime.UtcNow
            };

            var created = await _repository.AddItemAsync(item);

            if (dto.AvailableQuantity > 0)
            {
                try
                {
                    await _repository.AddMovementAsync(new CanteenStockMovement
                    {
                        ItemId = created.ItemId,
                        MovementType = "Stock In",
                        Quantity = dto.AvailableQuantity,
                        BatchNumber = created.BatchNumber,
                        ExpiryDate = created.ExpiryDate,
                        Reference = "INITIAL-STOCK",
                        Reason = "Initial stock entry on item registration",
                        PerformedBy = performedBy,
                        DateTime = DateTime.UtcNow
                    });
                }
                catch { }
            }

            await _auditService.LogActionAsync(
                campusId,
                null,
                performedBy,
                "CREATE_INVENTORY_ITEM",
                "CanteenInventoryItem",
                created.ItemId.ToString(),
                $"Added raw material '{created.IngredientName}' with initial stock {created.AvailableQuantity} {created.Unit}."
            );

            return MapToItemDto(created);
        }

        public async Task<InventoryItemDto?> UpdateItemAsync(int id, UpdateInventoryItemDto dto, int campusId, string performedBy)
        {
            var item = await _repository.GetItemByIdAsync(id, campusId);
            if (item == null) return null;

            var oldQty = item.AvailableQuantity;

            if (!string.IsNullOrWhiteSpace(dto.IngredientName)) item.IngredientName = dto.IngredientName.Trim();
            if (!string.IsNullOrWhiteSpace(dto.Category)) item.Category = dto.Category.Trim();
            if (!string.IsNullOrWhiteSpace(dto.Unit)) item.Unit = dto.Unit.Trim();
            if (dto.ReorderLevel.HasValue) item.ReorderLevel = dto.ReorderLevel.Value;
            if (dto.CostPerUnit.HasValue) item.CostPerUnit = dto.CostPerUnit.Value;
            if (dto.OutletId.HasValue && dto.OutletId.Value > 0) item.OutletId = dto.OutletId.Value;
            if (!string.IsNullOrWhiteSpace(dto.BatchNumber)) item.BatchNumber = dto.BatchNumber;
            if (dto.ExpiryDate.HasValue) item.ExpiryDate = dto.ExpiryDate.Value;

            if (dto.AvailableQuantity.HasValue)
            {
                item.AvailableQuantity = dto.AvailableQuantity.Value;
            }

            if (item.AvailableQuantity <= 0) item.Status = "Out of Stock";
            else if (item.AvailableQuantity <= item.ReorderLevel) item.Status = "Low Stock";
            else item.Status = "In Stock";

            var updated = await _repository.UpdateItemAsync(item);

            if (dto.AvailableQuantity.HasValue && dto.AvailableQuantity.Value != oldQty)
            {
                var diff = dto.AvailableQuantity.Value - oldQty;
                try
                {
                    await _repository.AddMovementAsync(new CanteenStockMovement
                    {
                        ItemId = item.ItemId,
                        MovementType = "Adjustment",
                        Quantity = diff,
                        BatchNumber = item.BatchNumber,
                        ExpiryDate = item.ExpiryDate,
                        Reference = "DIRECT-UPDATE",
                        Reason = $"Direct stock edit by {performedBy} (from {oldQty} to {item.AvailableQuantity} {item.Unit})",
                        PerformedBy = performedBy,
                        DateTime = DateTime.UtcNow
                    });
                }
                catch { }

                // Notify admin if stock dropped to low/out
                if (item.Status == "Out of Stock" || item.Status == "Low Stock")
                {
                    try
                    {
                        string alertType = item.Status == "Out of Stock" ? "\u26D4 Out of Stock" : "\u26A0 Low Stock";
                        await _notificationService.NotifyAdminsAsync(
                            campusId,
                            $"Inventory Alert \u2013 {alertType}",
                            $"'{item.IngredientName}' is {item.Status}. Current: {item.AvailableQuantity} {item.Unit} (Reorder level: {item.ReorderLevel} {item.Unit}).",
                            "Stock", item.Status == "Out of Stock" ? "Error" : "Warning",
                            "/admin-dashboard/canteen/inventory",
                            item.ItemId.ToString(), "CanteenInventoryItem");
                    }
                    catch { }
                }
            }

            await _auditService.LogActionAsync(
                campusId,
                null,
                performedBy,
                "UPDATE_INVENTORY_ITEM",
                "CanteenInventoryItem",
                item.ItemId.ToString(),
                $"Updated inventory item '{item.IngredientName}'. Stock: {item.AvailableQuantity} {item.Unit}."
            );

            return MapToItemDto(updated);
        }

        public async Task<bool> DeleteItemAsync(int id, int campusId, string performedBy)
        {
            var item = await _repository.GetItemByIdAsync(id, campusId);
            if (item == null) return false;

            var success = await _repository.DeleteItemAsync(id, campusId);
            if (success)
            {
                await _auditService.LogActionAsync(
                    campusId,
                    null,
                    performedBy,
                    "DELETE_INVENTORY_ITEM",
                    "CanteenInventoryItem",
                    id.ToString(),
                    $"Deleted inventory item '{item.IngredientName}'."
                );
            }
            return success;
        }

        public async Task<StockMovementLedgerDto> RecordMovementAsync(RecordStockMovementDto dto, int campusId, string performedBy)
        {
            var item = await _repository.GetItemByIdAsync(dto.IngredientId, campusId);
            if (item == null)
            {
                throw new KeyNotFoundException($"Inventory item with ID {dto.IngredientId} was not found.");
            }

            if (dto.Quantity == 0)
            {
                throw new InvalidOperationException("Movement quantity cannot be zero.");
            }
            if (dto.MovementType != "Adjustment" && dto.Quantity < 0)
            {
                throw new InvalidOperationException($"Quantity for '{dto.MovementType}' must be greater than zero.");
            }

            decimal absQty = Math.Abs(dto.Quantity);

            if (dto.MovementType == "Stock In")
            {
                item.AvailableQuantity += absQty;
            }
            else if (dto.MovementType == "Stock Out" || dto.MovementType == "Wastage")
            {
                if (item.AvailableQuantity < absQty)
                {
                    throw new InvalidOperationException($"Insufficient stock: Only {item.AvailableQuantity} {item.Unit} available, but attempted to deduct {absQty} {item.Unit}.");
                }
                item.AvailableQuantity -= absQty;
            }
            else if (dto.MovementType == "Adjustment")
            {
                item.AvailableQuantity += dto.Quantity;
                if (item.AvailableQuantity < 0)
                {
                    throw new InvalidOperationException("Adjustment cannot result in negative stock quantity.");
                }
            }

            // Recalculate status
            if (item.AvailableQuantity <= 0) item.Status = "Out of Stock";
            else if (item.AvailableQuantity <= item.ReorderLevel) item.Status = "Low Stock";
            else item.Status = "In Stock";

            await _repository.UpdateItemAsync(item);

            // Notify admin if stock is now low or out
            if (item.Status == "Out of Stock" || item.Status == "Low Stock")
            {
                try
                {
                    string alertType = item.Status == "Out of Stock" ? "\u26D4 Out of Stock" : "\u26A0 Low Stock";
                    await _notificationService.NotifyAdminsAsync(
                        campusId,
                        $"Inventory Alert \u2013 {alertType}",
                        $"'{item.IngredientName}' is {item.Status}. Current: {item.AvailableQuantity} {item.Unit} (Reorder level: {item.ReorderLevel} {item.Unit}).",
                        "Stock", item.Status == "Out of Stock" ? "Error" : "Warning",
                        "/admin-dashboard/canteen/inventory",
                        item.ItemId.ToString(), "CanteenInventoryItem");
                }
                catch { }
            }

            var movement = new CanteenStockMovement
            {
                ItemId = item.ItemId,
                MovementType = dto.MovementType,
                Quantity = dto.Quantity,
                BatchNumber = dto.BatchNumber ?? item.BatchNumber,
                ExpiryDate = dto.ExpiryDate ?? item.ExpiryDate,
                Reference = dto.Reference ?? $"ADJ-{Random.Shared.Next(100, 999)}",
                Reason = dto.Reason.Trim(),
                PerformedBy = performedBy,
                DateTime = DateTime.UtcNow
            };

            var createdMovement = await _repository.AddMovementAsync(movement);

            // If Stock Out specifies a destination kitchen outlet, transfer stock into that outlet
            if (dto.MovementType == "Stock Out" && dto.ToOutletId.HasValue && dto.ToOutletId.Value > 0 && item.OutletId != dto.ToOutletId.Value)
            {
                var targetOutletItems = await _repository.GetItemsAsync(campusId, dto.ToOutletId.Value, "KitchenOutlet");
                var destItem = targetOutletItems.FirstOrDefault(i =>
                    string.Equals(i.IngredientName.Trim(), item.IngredientName.Trim(), StringComparison.OrdinalIgnoreCase));

                if (destItem != null)
                {
                    destItem.AvailableQuantity += absQty;
                    if (destItem.CostPerUnit <= 0 && item.CostPerUnit > 0) destItem.CostPerUnit = item.CostPerUnit;
                    if (string.IsNullOrWhiteSpace(destItem.BatchNumber) && !string.IsNullOrWhiteSpace(item.BatchNumber)) destItem.BatchNumber = item.BatchNumber;
                    if (!destItem.ExpiryDate.HasValue && item.ExpiryDate.HasValue) destItem.ExpiryDate = item.ExpiryDate;
                    destItem.Status = destItem.AvailableQuantity <= 0 ? "Out of Stock" : (destItem.AvailableQuantity <= destItem.ReorderLevel ? "Low Stock" : "In Stock");
                    await _repository.UpdateItemAsync(destItem);
                }
                else
                {
                    destItem = await _repository.AddItemAsync(new CanteenInventoryItem
                    {
                        CampusId = campusId,
                        OutletId = dto.ToOutletId.Value,
                        WarehouseId = null,
                        StoreType = "KitchenOutlet",
                        IngredientName = item.IngredientName.Trim(),
                        Category = item.Category,
                        AvailableQuantity = absQty,
                        Unit = item.Unit,
                        ReorderLevel = item.ReorderLevel,
                        CostPerUnit = item.CostPerUnit,
                        BatchNumber = dto.BatchNumber ?? item.BatchNumber,
                        ExpiryDate = dto.ExpiryDate ?? item.ExpiryDate,
                        Status = "In Stock",
                        CreatedAt = DateTime.UtcNow
                    });
                }

                await _repository.AddMovementAsync(new CanteenStockMovement
                {
                    ItemId = destItem.ItemId,
                    MovementType = "Stock In",
                    Quantity = absQty,
                    BatchNumber = dto.BatchNumber ?? item.BatchNumber,
                    ExpiryDate = dto.ExpiryDate ?? item.ExpiryDate,
                    Reference = movement.Reference,
                    Reason = $"Transferred from Central Store ({dto.Reason.Trim()})",
                    PerformedBy = performedBy,
                    DateTime = DateTime.UtcNow
                });
            }

            await _auditService.LogActionAsync(
                campusId,
                null,
                performedBy,
                "RECORD_STOCK_MOVEMENT",
                "CanteenInventoryItem",
                item.ItemId.ToString(),
                $"{dto.MovementType} of {dto.Quantity} {item.Unit} on '{item.IngredientName}'. Reason: {dto.Reason}."
            );

            return MapToLedgerDto(createdMovement, item);
        }

        public async Task<IEnumerable<StockMovementLedgerDto>> GetLedgerAsync(int campusId, int? outletId = null, string? storeType = null)
        {
            var movements = await _repository.GetLedgerAsync(campusId, outletId, storeType);
            return movements.Select(m => MapToLedgerDto(m, m.Item)).ToList();
        }

        private static StockMovementLedgerDto MapToLedgerDto(CanteenStockMovement m, CanteenInventoryItem? item)
        {
            var isCentral = item != null && (
                string.Equals(item.StoreType, "CentralWarehouse", StringComparison.OrdinalIgnoreCase) ||
                item.WarehouseId.HasValue ||
                !item.OutletId.HasValue);

            var outletName = item == null
                ? string.Empty
                : isCentral
                    ? (item.Warehouse?.Name ?? "Central Warehouse (Admin Master Store)")
                    : (item.Outlet?.Name ?? $"Kitchen Outlet #{item.OutletId}");

            return new StockMovementLedgerDto
            {
                Id = m.MovementId,
                IngredientId = m.ItemId,
                IngredientName = item?.IngredientName ?? string.Empty,
                OutletId = isCentral ? null : item?.OutletId,
                WarehouseId = isCentral ? (item?.WarehouseId ?? 1) : null,
                StoreType = item?.StoreType ?? (isCentral ? "CentralWarehouse" : "KitchenOutlet"),
                OutletName = outletName,
                MovementType = m.MovementType,
                Quantity = m.Quantity,
                Unit = item?.Unit ?? "kg",
                BatchNumber = m.BatchNumber,
                ExpiryDate = m.ExpiryDate?.ToString("yyyy-MM-dd"),
                Reference = m.Reference,
                Reason = m.Reason,
                PerformedBy = m.PerformedBy,
                DateTime = m.DateTime
            };
        }

        private static List<PurchaseOrderItemDto> ParseItemsJson(string? json)
        {
            if (string.IsNullOrWhiteSpace(json)) return new List<PurchaseOrderItemDto>();
            try
            {
                return JsonSerializer.Deserialize<List<PurchaseOrderItemDto>>(json, new JsonSerializerOptions { PropertyNameCaseInsensitive = true })
                    ?? new List<PurchaseOrderItemDto>();
            }
            catch
            {
                return new List<PurchaseOrderItemDto>();
            }
        }

        public async Task<IEnumerable<PurchaseOrderDto>> GetPurchaseOrdersAsync(int campusId, int? outletId = null, string? storeType = null)
        {
            var pos = await _repository.GetPurchaseOrdersAsync(campusId, outletId, storeType);
            return pos.Select(p => new PurchaseOrderDto
            {
                Id = p.PurchaseOrderId,
                OutletId = p.OutletId,
                WarehouseId = p.WarehouseId,
                WarehouseName = p.Warehouse?.Name,
                PoNumber = p.PoNumber,
                SupplierId = p.SupplierId,
                SupplierName = p.SupplierName ?? p.Supplier?.Name ?? "Institutional CanteenSupplier",
                OrderDate = p.OrderDate.ToString("yyyy-MM-dd"),
                ExpectedDelivery = p.ExpectedDelivery?.ToString("yyyy-MM-dd"),
                TotalAmount = p.TotalAmount,
                Status = p.Status,
                Items = ParseItemsJson(p.ItemsJson),
                CreatedAt = p.CreatedAt
            }).ToList();
        }

        public async Task<PurchaseOrderDto> CreatePurchaseOrderAsync(CreatePurchaseOrderDto dto, int campusId, string performedBy)
        {
            var supplierName = dto.SupplierName;
            if (string.IsNullOrWhiteSpace(supplierName) && dto.SupplierId.HasValue)
            {
                var sup = await _repository.GetSupplierByIdAsync(dto.SupplierId.Value, campusId);
                supplierName = sup?.Name;
            }

            var totalAmount = dto.TotalAmount;
            if (totalAmount <= 0 && dto.Items != null && dto.Items.Count > 0)
            {
                totalAmount = dto.Items.Sum(i => i.Total > 0 ? i.Total : (i.Qty * i.UnitPrice));
            }

            var itemsJson = dto.Items != null && dto.Items.Count > 0
                ? JsonSerializer.Serialize(dto.Items)
                : null;

            var isCentralPo = dto.WarehouseId.HasValue || dto.OutletId == null || dto.OutletId <= 0;
            var po = new CanteenPurchaseOrder
            {
                CampusId = campusId,
                OutletId = isCentralPo ? null : dto.OutletId,
                WarehouseId = isCentralPo ? (dto.WarehouseId ?? 1) : null,
                PoNumber = $"PO-{DateTime.UtcNow.Year}-{Random.Shared.Next(1000, 9999)}",
                SupplierId = dto.SupplierId,
                SupplierName = supplierName,
                OrderDate = DateTime.UtcNow.Date,
                ExpectedDelivery = dto.ExpectedDelivery?.Date,
                TotalAmount = totalAmount,
                Status = "Submitted",
                ItemsJson = itemsJson,
                CreatedAt = DateTime.UtcNow
            };

            var created = await _repository.CreatePurchaseOrderAsync(po);

            await _auditService.LogActionAsync(
                campusId,
                null,
                performedBy,
                "CREATE_PURCHASE_ORDER",
                "CanteenPurchaseOrder",
                created.PurchaseOrderId.ToString(),
                $"Purchase order {created.PoNumber} created for amount {created.TotalAmount}."
            );

            return new PurchaseOrderDto
            {
                Id = created.PurchaseOrderId,
                OutletId = created.OutletId,
                WarehouseId = created.WarehouseId,
                WarehouseName = created.Warehouse?.Name,
                PoNumber = created.PoNumber,
                SupplierId = created.SupplierId,
                SupplierName = created.SupplierName,
                OrderDate = created.OrderDate.ToString("yyyy-MM-dd"),
                ExpectedDelivery = created.ExpectedDelivery?.ToString("yyyy-MM-dd"),
                TotalAmount = created.TotalAmount,
                Status = created.Status,
                Items = ParseItemsJson(created.ItemsJson),
                CreatedAt = created.CreatedAt
            };
        }

        public async Task<PurchaseOrderDto> UpdatePurchaseOrderStatusAsync(int id, string status, int campusId, string performedBy)
        {
            var po = await _repository.GetPurchaseOrderByIdAsync(id, campusId);
            if (po == null)
            {
                throw new KeyNotFoundException($"Purchase order {id} was not found.");
            }

            var previousStatus = po.Status;
            if (string.Equals(previousStatus, "Received", StringComparison.OrdinalIgnoreCase) &&
                !string.Equals(status, "Received", StringComparison.OrdinalIgnoreCase))
            {
                throw new InvalidOperationException("Cannot change status of an already received purchase order.");
            }
            if (string.Equals(previousStatus, "Cancelled", StringComparison.OrdinalIgnoreCase) &&
                !string.Equals(status, "Cancelled", StringComparison.OrdinalIgnoreCase))
            {
                throw new InvalidOperationException("Cannot reactivate a cancelled purchase order.");
            }
            if (string.Equals(previousStatus, "Partially Received", StringComparison.OrdinalIgnoreCase) &&
                string.Equals(status, "Cancelled", StringComparison.OrdinalIgnoreCase))
            {
                throw new InvalidOperationException("Cannot cancel a purchase order that has already been partially received.");
            }
            po.Status = status;
            var updated = await _repository.UpdatePurchaseOrderAsync(po);

            // Step 5 -> Step 6: When PO status transitions to "Received", automatically inward goods to stock & ledger!
            if (!string.Equals(previousStatus, "Received", StringComparison.OrdinalIgnoreCase) &&
                string.Equals(status, "Received", StringComparison.OrdinalIgnoreCase))
            {
                var items = ParseItemsJson(po.ItemsJson);
                if (items != null && items.Count > 0)
                {
                    var isCentralPo = po.WarehouseId.HasValue || po.OutletId == null || po.OutletId <= 0;
                    var existingStockItems = (await _repository.GetItemsAsync(
                        campusId,
                        isCentralPo ? null : po.OutletId,
                        isCentralPo ? "CentralWarehouse" : "KitchenOutlet")).ToList();

                    foreach (var item in items)
                    {
                        if (string.IsNullOrWhiteSpace(item.IngredientName) || item.Qty <= 0) continue;
                        var remainingToReceive = item.ReceivedQty.HasValue
                            ? Math.Max(0, item.Qty - item.ReceivedQty.Value)
                            : item.Qty;
                        if (remainingToReceive <= 0) continue;

                        await InwardPoItemAsync(
                            po, isCentralPo, existingStockItems, campusId, performedBy,
                            item.IngredientName.Trim(),
                            remainingToReceive,
                            string.IsNullOrWhiteSpace(item.Unit) ? "kg" : item.Unit.Trim(),
                            item.UnitPrice,
                            item.BatchNumber,
                            item.ExpiryDate);

                        item.ReceivedQty = (item.ReceivedQty ?? 0m) + remainingToReceive;
                    }

                    updated.ItemsJson = JsonSerializer.Serialize(items);
                    updated = await _repository.UpdatePurchaseOrderAsync(updated);
                }
            }

            await _auditService.LogActionAsync(
                campusId,
                null,
                performedBy,
                "UPDATE_PO_STATUS",
                "CanteenPurchaseOrder",
                updated.PurchaseOrderId.ToString(),
                $"PO {updated.PoNumber} status changed to {status}."
            );

            return MapToPurchaseOrderDto(updated);
        }

        public async Task<PurchaseOrderDto> ReceivePurchaseOrderAsync(int id, ReceivePurchaseOrderDto dto, int campusId, string performedBy)
        {
            var po = await _repository.GetPurchaseOrderByIdAsync(id, campusId);
            if (po == null)
            {
                throw new KeyNotFoundException($"Purchase order {id} was not found.");
            }

            if (string.Equals(po.Status, "Received", StringComparison.OrdinalIgnoreCase) ||
                string.Equals(po.Status, "Cancelled", StringComparison.OrdinalIgnoreCase))
            {
                throw new InvalidOperationException($"Cannot receive purchase order while status is '{po.Status}'.");
            }

            var orderedItems = ParseItemsJson(po.ItemsJson);
            if (orderedItems.Count == 0)
            {
                throw new InvalidOperationException("Purchase order has no line items to receive.");
            }

            var isCentralPo = po.WarehouseId.HasValue || po.OutletId == null || po.OutletId <= 0;
            var existingStockItems = (await _repository.GetItemsAsync(
                campusId,
                isCentralPo ? null : po.OutletId,
                isCentralPo ? "CentralWarehouse" : "KitchenOutlet")).ToList();

            decimal totalReceivedInCall = 0m;
            foreach (var ordered in orderedItems)
            {
                var targetName = (ordered.IngredientName ?? string.Empty).Trim();
                var incoming = dto.Items?.FirstOrDefault(x =>
                    string.Equals((x.IngredientName ?? string.Empty).Trim(), targetName, StringComparison.OrdinalIgnoreCase));

                if (incoming != null && !incoming.IsMissing && incoming.ReceivedQty < 0)
                {
                    throw new InvalidOperationException($"Received quantity for '{targetName}' cannot be negative.");
                }

                if (incoming == null || incoming.IsMissing || incoming.ReceivedQty <= 0)
                {
                    if (!ordered.ReceivedQty.HasValue) ordered.ReceivedQty = 0m;
                    continue;
                }

                var unit = string.IsNullOrWhiteSpace(ordered.Unit) ? "kg" : ordered.Unit.Trim();
                var unitPrice = incoming.UnitPrice.HasValue && incoming.UnitPrice.Value > 0
                    ? incoming.UnitPrice.Value
                    : ordered.UnitPrice;

                await InwardPoItemAsync(
                    po, isCentralPo, existingStockItems, campusId, performedBy,
                    targetName, incoming.ReceivedQty, unit, unitPrice,
                    incoming.BatchNumber, incoming.ExpiryDate);

                ordered.ReceivedQty = (ordered.ReceivedQty ?? 0m) + incoming.ReceivedQty;
                ordered.UnitPrice = unitPrice;
                ordered.Total = ordered.ReceivedQty.Value * unitPrice;
                if (!string.IsNullOrWhiteSpace(incoming.BatchNumber)) ordered.BatchNumber = incoming.BatchNumber.Trim();
                if (incoming.ExpiryDate.HasValue) ordered.ExpiryDate = incoming.ExpiryDate;
                totalReceivedInCall += incoming.ReceivedQty;
            }

            if (totalReceivedInCall <= 0 && !dto.CloseAsComplete)
            {
                throw new InvalidOperationException("Enter at least one received quantity (> 0) or choose 'Close PO as Completed'.");
            }

            bool allFullyReceived = orderedItems.All(it => (it.ReceivedQty ?? 0m) >= it.Qty);
            foreach (var item in orderedItems)
            {
                item.Total = (item.ReceivedQty ?? 0m) * item.UnitPrice;
            }
            po.TotalAmount = orderedItems.Sum(it => (it.ReceivedQty ?? 0m) * it.UnitPrice);
            po.ItemsJson = JsonSerializer.Serialize(orderedItems);
            po.Status = (allFullyReceived || dto.CloseAsComplete) ? "Received" : "Partially Received";

            var updated = await _repository.UpdatePurchaseOrderAsync(po);

            await _auditService.LogActionAsync(
                campusId,
                po.OutletId,
                performedBy,
                "RECEIVE_PURCHASE_ORDER",
                "CanteenPurchaseOrder",
                updated.PurchaseOrderId.ToString(),
                $"PO {updated.PoNumber} reviewed & inwarded (Status: {updated.Status}). {(string.IsNullOrWhiteSpace(dto.Notes) ? "" : $"Notes: {dto.Notes.Trim()}")}".Trim()
            );

            return MapToPurchaseOrderDto(updated);
        }

        private async Task InwardPoItemAsync(
            CanteenPurchaseOrder po,
            bool isCentralPo,
            List<CanteenInventoryItem> existingStockItems,
            int campusId,
            string performedBy,
            string targetName,
            decimal qty,
            string unit,
            decimal unitPrice,
            string? explicitBatch,
            DateTime? explicitExpiry)
        {
            var match = existingStockItems.FirstOrDefault(s =>
                string.Equals(s.IngredientName.Trim(), targetName, StringComparison.OrdinalIgnoreCase));

            int targetItemId;
            var batch = !string.IsNullOrWhiteSpace(explicitBatch)
                ? explicitBatch.Trim()
                : $"PO-{po.PurchaseOrderId}-{DateTime.UtcNow:yyyyMMdd}";

            if (match != null)
            {
                match.AvailableQuantity += qty;
                if (unitPrice > 0) match.CostPerUnit = unitPrice;
                if (!string.IsNullOrWhiteSpace(explicitBatch)) match.BatchNumber = batch;
                if (explicitExpiry.HasValue) match.ExpiryDate = explicitExpiry.Value;

                if (match.AvailableQuantity <= 0) match.Status = "Out of Stock";
                else if (match.AvailableQuantity <= match.ReorderLevel) match.Status = "Low Stock";
                else match.Status = "In Stock";

                await _repository.UpdateItemAsync(match);
                targetItemId = match.ItemId;
            }
            else
            {
                var newItem = new CanteenInventoryItem
                {
                    CampusId = campusId,
                    OutletId = isCentralPo ? null : po.OutletId,
                    WarehouseId = isCentralPo ? (po.WarehouseId ?? 1) : null,
                    StoreType = isCentralPo ? "CentralWarehouse" : "KitchenOutlet",
                    IngredientName = targetName,
                    Category = "Groceries",
                    AvailableQuantity = qty,
                    Unit = unit,
                    ReorderLevel = Math.Max(5, qty * 0.2m),
                    CostPerUnit = unitPrice > 0 ? unitPrice : 0,
                    BatchNumber = batch,
                    ExpiryDate = explicitExpiry,
                    Status = "In Stock",
                    CreatedAt = DateTime.UtcNow
                };
                var createdItem = await _repository.AddItemAsync(newItem);
                targetItemId = createdItem.ItemId;
                existingStockItems.Add(createdItem);
            }

            await _repository.AddMovementAsync(new CanteenStockMovement
            {
                ItemId = targetItemId,
                MovementType = "Stock In",
                Quantity = qty,
                BatchNumber = batch,
                ExpiryDate = explicitExpiry,
                Reference = po.PoNumber,
                Reason = $"Procurement arrival from {po.SupplierName ?? "CanteenSupplier"} (PO: {po.PoNumber})",
                PerformedBy = string.IsNullOrWhiteSpace(performedBy) ? "Campus Inventory Incharge" : performedBy,
                DateTime = DateTime.UtcNow
            });
        }

        private static PurchaseOrderDto MapToPurchaseOrderDto(CanteenPurchaseOrder p) => new()
        {
            Id = p.PurchaseOrderId,
            OutletId = p.OutletId,
            WarehouseId = p.WarehouseId,
            WarehouseName = p.Warehouse?.Name,
            PoNumber = p.PoNumber,
            SupplierId = p.SupplierId,
            SupplierName = p.SupplierName ?? p.Supplier?.Name ?? "Institutional CanteenSupplier",
            OrderDate = p.OrderDate.ToString("yyyy-MM-dd"),
            ExpectedDelivery = p.ExpectedDelivery?.ToString("yyyy-MM-dd"),
            TotalAmount = p.TotalAmount,
            Status = p.Status,
            Items = ParseItemsJson(p.ItemsJson),
            CreatedAt = p.CreatedAt
        };

        public async Task<IEnumerable<SupplierDto>> GetSuppliersAsync(int campusId)
        {
            var suppliers = await _repository.GetSuppliersAsync(campusId);
            return suppliers.Select(s => new SupplierDto
            {
                Id = s.SupplierId,
                Name = s.Name,
                ContactPerson = s.ContactPerson,
                Phone = s.Phone,
                Email = s.Email,
                Address = s.Address,
                SuppliedCategories = s.SuppliedCategories,
                Gstin = s.Gstin,
                FssaiNumber = s.FssaiNumber,
                Status = s.Status
            }).ToList();
        }

        public async Task<SupplierDto> CreateSupplierAsync(CreateSupplierDto dto, int campusId, string performedBy)
        {
            var supplier = new CanteenSupplier
            {
                CampusId = campusId,
                Name = dto.Name.Trim(),
                ContactPerson = dto.ContactPerson?.Trim(),
                Phone = dto.Phone?.Trim(),
                Email = dto.Email?.Trim(),
                Address = dto.Address?.Trim(),
                SuppliedCategories = dto.SuppliedCategories?.Trim(),
                Gstin = dto.Gstin?.Trim(),
                FssaiNumber = dto.FssaiNumber?.Trim(),
                Status = "Active",
                CreatedAt = DateTime.UtcNow
            };

            var created = await _repository.CreateSupplierAsync(supplier);

            await _auditService.LogActionAsync(
                campusId,
                null,
                performedBy,
                "CREATE_SUPPLIER",
                "CanteenSupplier",
                created.SupplierId.ToString(),
                $"Created supplier '{created.Name}'."
            );

            return new SupplierDto
            {
                Id = created.SupplierId,
                Name = created.Name,
                ContactPerson = created.ContactPerson,
                Phone = created.Phone,
                Email = created.Email,
                Address = created.Address,
                SuppliedCategories = created.SuppliedCategories,
                Gstin = created.Gstin,
                FssaiNumber = created.FssaiNumber,
                Status = created.Status
            };
        }

        public async Task<SupplierDto?> UpdateSupplierAsync(int id, UpdateSupplierDto dto, int campusId, string performedBy)
        {
            var existing = await _repository.GetSupplierByIdAsync(id, campusId);
            if (existing == null) return null;

            existing.Name = dto.Name.Trim();
            existing.ContactPerson = dto.ContactPerson?.Trim();
            existing.Phone = dto.Phone?.Trim();
            existing.Email = dto.Email?.Trim();
            existing.Address = dto.Address?.Trim();
            existing.SuppliedCategories = dto.SuppliedCategories?.Trim();
            existing.Gstin = dto.Gstin?.Trim();
            existing.FssaiNumber = dto.FssaiNumber?.Trim();
            if (!string.IsNullOrWhiteSpace(dto.Status))
            {
                existing.Status = dto.Status.Trim();
            }

            var updated = await _repository.UpdateSupplierAsync(existing);
            if (updated == null) return null;

            await _auditService.LogActionAsync(
                campusId,
                null,
                performedBy,
                "UPDATE_SUPPLIER",
                "CanteenSupplier",
                updated.SupplierId.ToString(),
                $"Updated supplier '{updated.Name}'."
            );

            return new SupplierDto
            {
                Id = updated.SupplierId,
                Name = updated.Name,
                ContactPerson = updated.ContactPerson,
                Phone = updated.Phone,
                Email = updated.Email,
                Address = updated.Address,
                SuppliedCategories = updated.SuppliedCategories,
                Gstin = updated.Gstin,
                FssaiNumber = updated.FssaiNumber,
                Status = updated.Status
            };
        }

        public async Task<SupplierDeleteResultDto> DeleteSupplierAsync(int id, int campusId, string performedBy)
        {
            var existing = await _repository.GetSupplierByIdAsync(id, campusId);
            if (existing == null)
            {
                return new SupplierDeleteResultDto
                {
                    Success = false,
                    ActionTaken = "NOT_FOUND",
                    LinkedPOCount = 0,
                    Message = $"CanteenSupplier with ID {id} not found."
                };
            }

            var (success, actionTaken, linkedPoCount) = await _repository.DeleteSupplierAsync(id, campusId);

            await _auditService.LogActionAsync(
                campusId,
                null,
                performedBy,
                actionTaken == "HARD_DELETED" ? "DELETE_SUPPLIER" : "DEACTIVATE_SUPPLIER",
                "CanteenSupplier",
                id.ToString(),
                actionTaken == "HARD_DELETED"
                    ? $"Permanently deleted supplier '{existing.Name}'."
                    : $"CanteenSupplier '{existing.Name}' has {linkedPoCount} linked purchase order(s). Marked status as 'Inactive'."
            );

            return new SupplierDeleteResultDto
            {
                Success = success,
                ActionTaken = actionTaken,
                LinkedPOCount = linkedPoCount,
                Message = actionTaken == "HARD_DELETED"
                    ? $"CanteenSupplier '{existing.Name}' deleted successfully."
                    : $"CanteenSupplier '{existing.Name}' has {linkedPoCount} purchase orders on record. Marked as Inactive for compliance."
            };
        }

        public async Task<SupplierDto?> UpdateSupplierStatusAsync(int id, string status, int campusId, string performedBy)
        {
            var existing = await _repository.GetSupplierByIdAsync(id, campusId);
            if (existing == null) return null;

            var updated = await _repository.ToggleSupplierStatusAsync(id, campusId, status);
            if (updated == null) return null;

            await _auditService.LogActionAsync(
                campusId,
                null,
                performedBy,
                "UPDATE_SUPPLIER_STATUS",
                "CanteenSupplier",
                id.ToString(),
                $"Changed status of supplier '{updated.Name}' to '{status}'."
            );

            return new SupplierDto
            {
                Id = updated.SupplierId,
                Name = updated.Name,
                ContactPerson = updated.ContactPerson,
                Phone = updated.Phone,
                Email = updated.Email,
                Address = updated.Address,
                SuppliedCategories = updated.SuppliedCategories,
                Gstin = updated.Gstin,
                FssaiNumber = updated.FssaiNumber,
                Status = updated.Status
            };
        }

        public async Task<IEnumerable<StockRequestDto>> GetStockRequestsAsync(int campusId, int? outletId = null, string? status = null)
        {
            var list = await _repository.GetStockRequestsAsync(campusId, outletId, status);
            return list.Select(MapToStockRequestDto).ToList();
        }

        public async Task<StockRequestDto?> GetStockRequestByIdAsync(string id, int campusId)
        {
            var req = await _repository.GetStockRequestByIdAsync(id, campusId);
            return req == null ? null : MapToStockRequestDto(req);
        }

        public async Task<StockRequestDto> CreateStockRequestAsync(CreateStockRequestDto dto, int campusId, string requestedBy)
        {
            var req = new CanteenStockRequest
            {
                CampusId = campusId,
                OutletId = dto.OutletId,
                ItemId = dto.ItemId,
                ItemCode = dto.ItemCode ?? (dto.ItemId.HasValue ? $"ING-{dto.ItemId.Value:D3}" : "ING-REQ"),
                ItemName = dto.ItemName.Trim(),
                Category = string.IsNullOrWhiteSpace(dto.Category) ? "Groceries" : dto.Category.Trim(),
                RequestedQuantity = dto.RequestedQuantity,
                Unit = string.IsNullOrWhiteSpace(dto.Unit) ? "kg" : dto.Unit.Trim(),
                Urgency = string.IsNullOrWhiteSpace(dto.Urgency) ? "Normal" : dto.Urgency.Trim(),
                Status = "Pending Review",
                Notes = dto.Notes?.Trim(),
                RequiredByDate = dto.RequiredByDate,
                RequestedBy = !string.IsNullOrWhiteSpace(dto.RequestedBy) ? dto.RequestedBy : requestedBy,
                CreatedAt = DateTime.UtcNow
            };

            var created = await _repository.CreateStockRequestAsync(req);

            await _auditService.LogActionAsync(
                campusId,
                dto.OutletId,
                requestedBy,
                "CREATE_STOCK_REQUEST",
                "CanteenStockRequest",
                created.RequestId.ToString(),
                $"Kitchen requisition submitted for {created.RequestedQuantity} {created.Unit} of '{created.ItemName}' ({created.Urgency} urgency)."
            );

            var loaded = await _repository.GetStockRequestByIdAsync(created.RequestId, campusId);

            // --- Notify Admin: New Kitchen Stock Request ---
            try
            {
                string urgencyLabel = string.Equals(req.Urgency, "Urgent", StringComparison.OrdinalIgnoreCase)
                    ? "\u26A0 URGENT" : req.Urgency ?? "Normal";
                await _notificationService.NotifyAdminsAsync(
                    campusId,
                    $"Kitchen Stock Request \u2013 {urgencyLabel}",
                    $"{created.ItemName} ({created.RequestedQuantity} {created.Unit}) requested by {created.RequestedBy}. Req# {created.RequestId}.",
                    "Stock", "Warning",
                    "/admin-dashboard/canteen/inventory",
                    created.RequestId.ToString(), "CanteenStockRequest");
            }
            catch { /* Non-blocking */ }

            return MapToStockRequestDto(loaded ?? created);
        }

        public async Task<StockRequestDto> UpdateStockRequestAsync(string id, UpdateStockRequestDto dto, int campusId, string performedBy)
        {
            var req = await _repository.GetStockRequestByIdAsync(id, campusId);
            if (req == null)
            {
                throw new KeyNotFoundException($"Stock request with ID {id} was not found.");
            }

            if (!req.Status.StartsWith("Pending", StringComparison.OrdinalIgnoreCase))
            {
                throw new InvalidOperationException("Cannot edit a requisition that has already been approved, dispatched, or received.");
            }

            if (dto.RequestedQuantity.HasValue && dto.RequestedQuantity.Value > 0)
            {
                req.RequestedQuantity = dto.RequestedQuantity.Value;
            }
            if (dto.Notes != null)
            {
                req.Notes = dto.Notes.Trim();
            }
            if (dto.RequiredByDate.HasValue)
            {
                req.RequiredByDate = dto.RequiredByDate.Value;
            }
            if (!string.IsNullOrWhiteSpace(dto.Urgency))
            {
                req.Urgency = dto.Urgency.Trim();
            }
            req.UpdatedAt = DateTime.UtcNow;

            var updated = await _repository.UpdateStockRequestAsync(req);

            await _auditService.LogActionAsync(
                campusId,
                req.OutletId,
                performedBy,
                "UPDATE_STOCK_REQUEST",
                "CanteenStockRequest",
                req.RequestId,
                $"Updated stock requisition #{req.RequestId} ({req.RequestedQuantity} {req.Unit})."
            );

            return MapToStockRequestDto(updated);
        }

        public async Task<StockRequestDto> DispatchStockRequestAsync(string id, DispatchStockRequestDto dto, int campusId, string performedBy)
        {
            var req = await _repository.GetStockRequestByIdAsync(id, campusId);
            if (req == null)
            {
                throw new KeyNotFoundException($"Stock request with ID {id} was not found.");
            }

            if (!string.Equals(req.Status, "Pending Review", StringComparison.OrdinalIgnoreCase) &&
                !string.Equals(req.Status, "Pending", StringComparison.OrdinalIgnoreCase) &&
                !string.Equals(req.Status, "Requested", StringComparison.OrdinalIgnoreCase))
            {
                throw new InvalidOperationException($"Cannot dispatch stock request in '{req.Status}' status.");
            }

            var issuedQty = dto.IssuedQuantity > 0 ? dto.IssuedQuantity : req.RequestedQuantity;
            if (issuedQty <= 0)
            {
                throw new InvalidOperationException("Issued quantity must be greater than zero.");
            }

            // Find matching item in Central / Main Inventory
            var centralItems = await _repository.GetItemsAsync(campusId, storeType: "CentralWarehouse");
            var centralItem = centralItems.FirstOrDefault(i =>
                (i.WarehouseId != null || i.StoreType == "CentralWarehouse") &&
                (string.Equals(i.IngredientName.Trim(), req.ItemName.Trim(), StringComparison.OrdinalIgnoreCase) ||
                 (req.ItemId.HasValue && i.ItemId == req.ItemId.Value)))
                ?? centralItems.FirstOrDefault(i =>
                (req.ItemId.HasValue && i.ItemId == req.ItemId.Value) ||
                string.Equals(i.IngredientName.Trim(), req.ItemName.Trim(), StringComparison.OrdinalIgnoreCase));

            if (centralItem == null)
            {
                throw new InvalidOperationException($"Raw material '{req.ItemName}' was not found in Central Warehouse inventory.");
            }

            {
                if (centralItem.AvailableQuantity < issuedQty)
                {
                    throw new InvalidOperationException($"Insufficient central stock: Only {centralItem.AvailableQuantity} {centralItem.Unit} available in Main Inventory, cannot issue {issuedQty} {centralItem.Unit}.");
                }

                centralItem.AvailableQuantity -= issuedQty;
                if (centralItem.AvailableQuantity <= 0) centralItem.Status = "Out of Stock";
                else if (centralItem.AvailableQuantity <= centralItem.ReorderLevel) centralItem.Status = "Low Stock";
                else centralItem.Status = "In Stock";

                await _repository.UpdateItemAsync(centralItem);

                try
                {
                    await _repository.AddMovementAsync(new CanteenStockMovement
                    {
                        ItemId = centralItem.ItemId,
                        MovementType = "Stock Out",
                        Quantity = issuedQty,
                        BatchNumber = centralItem.BatchNumber,
                        ExpiryDate = centralItem.ExpiryDate,
                        Reference = $"INDENT-DISP-{req.RequestId}",
                        Reason = $"Dispatched {issuedQty} {centralItem.Unit} to {req.Outlet?.Name ?? $"Outlet #{req.OutletId}"} Kitchen (Req #{req.RequestId})",
                        PerformedBy = performedBy,
                        DateTime = DateTime.UtcNow
                    });
                }
                catch { }
            }

            req.IssuedQuantity = issuedQty;
            req.Status = "Dispatched";
            req.AdminNotes = dto.AdminNotes?.Trim();
            req.DispatchedBy = performedBy;
            req.DispatchedAt = DateTime.UtcNow;

            var updated = await _repository.UpdateStockRequestAsync(req);

            await _auditService.LogActionAsync(
                campusId,
                req.OutletId,
                performedBy,
                "DISPATCH_STOCK_REQUEST",
                "CanteenStockRequest",
                req.RequestId.ToString(),
                $"Stock dispatched: {issuedQty} {req.Unit} of '{req.ItemName}' issued to {req.Outlet?.Name ?? $"Outlet #{req.OutletId}"} Kitchen."
            );

            // Dispatch notification to Kitchen Staff of target outlet
            try
            {
                await _notificationService.NotifyOutletAsync(
                    req.OutletId,
                    "Staff",
                    "Requisition Dispatched",
                    $"Stock request #{req.RequestId} for '{req.ItemName}' ({issuedQty} {req.Unit}) has been dispatched from Central Store.",
                    "Inventory",
                    "Success",
                    "/canteen-staff-dashboard/stock-requests",
                    req.RequestId.ToString(),
                    "CanteenStockRequest",
                    campusId
                );
            }
            catch { }

            return MapToStockRequestDto(updated);
        }

        public async Task<StockRequestDto> ReceiveStockRequestAsync(string id, int campusId, string performedBy)
        {
            var req = await _repository.GetStockRequestByIdAsync(id, campusId);
            if (req == null)
            {
                throw new KeyNotFoundException($"Stock request with ID {id} was not found.");
            }

            if (req.Status == "Received")
            {
                return MapToStockRequestDto(req);
            }
            if (!string.Equals(req.Status, "Dispatched", StringComparison.OrdinalIgnoreCase) &&
                !string.Equals(req.Status, "Issued", StringComparison.OrdinalIgnoreCase))
            {
                throw new InvalidOperationException($"Cannot receive stock request while status is '{req.Status}'. It must be dispatched from Central Warehouse first.");
            }

            var receivedQty = req.IssuedQuantity ?? req.RequestedQuantity;

            // Look up matching Central Warehouse item to preserve CostPerUnit, BatchNumber, ExpiryDate
            var targetName = (req.ItemName ?? string.Empty).Trim();
            var centralItems = await _repository.GetItemsAsync(campusId, storeType: "CentralWarehouse");
            var centralSource = centralItems.FirstOrDefault(i =>
                string.Equals(i.IngredientName.Trim(), targetName, StringComparison.OrdinalIgnoreCase) ||
                (req.ItemId.HasValue && i.ItemId == req.ItemId.Value));

            // Check if this outlet kitchen already has an inventory item for this ingredient
            var outletItems = await _repository.GetItemsAsync(campusId, req.OutletId, "KitchenOutlet");
            var kitchenItem = outletItems.FirstOrDefault(i =>
                string.Equals(i.IngredientName.Trim(), targetName, StringComparison.OrdinalIgnoreCase));

            if (kitchenItem != null)
            {
                kitchenItem.AvailableQuantity += receivedQty;
                if (centralSource != null)
                {
                    if (kitchenItem.CostPerUnit <= 0 && centralSource.CostPerUnit > 0) kitchenItem.CostPerUnit = centralSource.CostPerUnit;
                    if (string.IsNullOrWhiteSpace(kitchenItem.BatchNumber) && !string.IsNullOrWhiteSpace(centralSource.BatchNumber)) kitchenItem.BatchNumber = centralSource.BatchNumber;
                    if (!kitchenItem.ExpiryDate.HasValue && centralSource.ExpiryDate.HasValue) kitchenItem.ExpiryDate = centralSource.ExpiryDate;
                }
                if (kitchenItem.AvailableQuantity <= 0) kitchenItem.Status = "Out of Stock";
                else if (kitchenItem.AvailableQuantity <= kitchenItem.ReorderLevel) kitchenItem.Status = "Low Stock";
                else kitchenItem.Status = "In Stock";

                await _repository.UpdateItemAsync(kitchenItem);

                try
                {
                    await _repository.AddMovementAsync(new CanteenStockMovement
                    {
                        ItemId = kitchenItem.ItemId,
                        MovementType = "Stock In",
                        Quantity = receivedQty,
                        BatchNumber = centralSource?.BatchNumber ?? kitchenItem.BatchNumber,
                        ExpiryDate = centralSource?.ExpiryDate ?? kitchenItem.ExpiryDate,
                        Reference = $"INDENT-RECV-{req.RequestId}",
                        Reason = $"Received from Main Inventory transfer (Req #{req.RequestId})",
                        PerformedBy = performedBy,
                        DateTime = DateTime.UtcNow
                    });
                }
                catch { }
            }
            else
            {
                var newItem = new CanteenInventoryItem
                {
                    CampusId = campusId,
                    OutletId = req.OutletId,
                    WarehouseId = null,
                    StoreType = "KitchenOutlet",
                    IngredientName = targetName,
                    Category = req.Category,
                    AvailableQuantity = receivedQty,
                    Unit = req.Unit,
                    ReorderLevel = 10,
                    CostPerUnit = centralSource?.CostPerUnit ?? 0,
                    BatchNumber = centralSource?.BatchNumber,
                    ExpiryDate = centralSource?.ExpiryDate,
                    Status = "In Stock",
                    CreatedAt = DateTime.UtcNow
                };

                var createdItem = await _repository.AddItemAsync(newItem);

                try
                {
                    await _repository.AddMovementAsync(new CanteenStockMovement
                    {
                        ItemId = createdItem.ItemId,
                        MovementType = "Stock In",
                        Quantity = receivedQty,
                        BatchNumber = createdItem.BatchNumber,
                        ExpiryDate = createdItem.ExpiryDate,
                        Reference = $"INDENT-RECV-{req.RequestId}",
                        Reason = $"Initial kitchen stock received from Main Inventory transfer (Req #{req.RequestId})",
                        PerformedBy = performedBy,
                        DateTime = DateTime.UtcNow
                    });
                }
                catch { }
            }

            req.Status = "Received";
            req.ReceivedBy = performedBy;
            req.ReceivedAt = DateTime.UtcNow;

            var updated = await _repository.UpdateStockRequestAsync(req);

            await _auditService.LogActionAsync(
                campusId,
                req.OutletId,
                performedBy,
                "RECEIVE_STOCK_REQUEST",
                "CanteenStockRequest",
                req.RequestId.ToString(),
                $"Stock receipt confirmed by {performedBy}: {receivedQty} {req.Unit} of '{req.ItemName}' added to kitchen inventory."
            );

            return MapToStockRequestDto(updated);
        }

        public async Task<StockRequestDto> RejectStockRequestAsync(string id, string reason, int campusId, string performedBy)
        {
            var req = await _repository.GetStockRequestByIdAsync(id, campusId);
            if (req == null)
            {
                throw new KeyNotFoundException($"Stock request with ID {id} was not found.");
            }

            if (!req.Status.StartsWith("Pending", StringComparison.OrdinalIgnoreCase))
            {
                throw new InvalidOperationException($"Cannot reject a requisition with status '{req.Status}'. Only pending requisitions can be rejected.");
            }

            req.Status = "Rejected";
            req.RejectionReason = reason.Trim();
            req.AdminNotes = reason.Trim();
            req.UpdatedAt = DateTime.UtcNow;

            var updated = await _repository.UpdateStockRequestAsync(req);

            await _auditService.LogActionAsync(
                campusId,
                req.OutletId,
                performedBy,
                "REJECT_STOCK_REQUEST",
                "CanteenStockRequest",
                req.RequestId.ToString(),
                $"Stock request #{req.RequestId} rejected by {performedBy}. Reason: {reason}."
            );

            // Dispatch notification to Kitchen Staff of target outlet
            try
            {
                await _notificationService.NotifyOutletAsync(
                    req.OutletId,
                    "Staff",
                    "Kitchen Requisition Rejected",
                    $"Requisition #{req.RequestId} for '{req.ItemName}' was rejected. Reason: {reason.Trim()}",
                    "Stock",
                    "Warning",
                    "/staff/inventory?view=request",
                    req.RequestId.ToString(),
                    "CanteenStockRequest",
                    campusId
                );
            }
            catch { /* Non-blocking */ }

            return MapToStockRequestDto(updated);
        }

        public async Task<bool> DeleteStockRequestAsync(string id, int campusId, string performedBy)
        {
            var req = await _repository.GetStockRequestByIdAsync(id, campusId);
            if (req == null) return false;

            if (!req.Status.StartsWith("Pending", StringComparison.OrdinalIgnoreCase))
            {
                throw new InvalidOperationException("Cannot delete a requisition that has already been dispatched or received.");
            }

            var success = await _repository.DeleteStockRequestAsync(id, campusId);
            if (success)
            {
                await _auditService.LogActionAsync(
                    campusId,
                    req.OutletId,
                    performedBy,
                    "DELETE_STOCK_REQUEST",
                    "CanteenStockRequest",
                    id.ToString(),
                    $"Deleted stock requisition #{id} ('{req.ItemName}')."
                );
            }
            return success;
        }

        private static StockRequestDto MapToStockRequestDto(CanteenStockRequest r) => new()
        {
            Id = r.RequestId,
            CampusId = r.CampusId,
            OutletId = r.OutletId,
            OutletName = r.Outlet?.Name ?? (r.OutletId == 1 ? "Main Canteen Kitchen" : (r.OutletId == 4 ? "Central Warehouse" : $"Outlet #{r.OutletId} Kitchen")),
            SourceOutletId = r.SourceOutletId,
            ItemId = r.ItemId,
            ItemCode = r.ItemCode ?? (r.ItemId.HasValue ? $"ING-{r.ItemId.Value:D3}" : "ING-REQ"),
            ItemName = r.ItemName,
            Category = r.Category,
            RequestedQuantity = r.RequestedQuantity,
            IssuedQuantity = r.IssuedQuantity,
            Unit = r.Unit,
            Urgency = r.Urgency,
            Status = r.Status,
            Notes = r.Notes,
            AdminNotes = r.AdminNotes,
            RejectionReason = r.RejectionReason ?? (r.Status == "Rejected" ? r.AdminNotes : null),
            RequiredByDate = r.RequiredByDate?.ToString("yyyy-MM-dd"),
            RequestedBy = r.RequestedBy,
            DispatchedBy = r.DispatchedBy,
            ReceivedBy = r.ReceivedBy,
            CreatedAt = r.CreatedAt,
            DispatchedAt = r.DispatchedAt,
            ReceivedAt = r.ReceivedAt
        };

        private static InventoryItemDto MapToItemDto(CanteenInventoryItem i) => new()
        {
            Id = i.ItemId,
            OutletId = i.OutletId,
            WarehouseId = i.WarehouseId,
            StoreType = i.StoreType ?? (i.WarehouseId.HasValue ? "CentralWarehouse" : "KitchenOutlet"),
            OutletName = i.StoreType == "CentralWarehouse" || i.WarehouseId.HasValue
                ? (i.Warehouse?.Name ?? "Central Procurement Warehouse")
                : (i.Outlet?.Name ?? (i.OutletId.HasValue ? $"Kitchen Outlet #{i.OutletId}" : "Main Canteen")),
            WarehouseName = i.Warehouse?.Name ?? (i.WarehouseId.HasValue ? "Central Procurement Warehouse" : null),
            ItemCode = $"ING-{i.ItemId:D3}",
            IngredientName = i.IngredientName,
            Category = i.Category,
            AvailableQuantity = i.AvailableQuantity,
            Unit = i.Unit,
            ReorderLevel = i.ReorderLevel,
            CostPerUnit = i.CostPerUnit,
            BatchNumber = i.BatchNumber,
            ExpiryDate = i.ExpiryDate?.ToString("yyyy-MM-dd"),
            SupplierName = "Institutional Vendor",
            Status = i.Status,
            UpdatedAt = i.UpdatedAt
        };
    }
}


