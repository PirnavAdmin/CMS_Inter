using CollegeManagement.API.Models.Canteen;

namespace CollegeManagement.API.Repositories.Interfaces.Canteen
{
    public interface ICanteenInventoryRepository
    {
        Task<IEnumerable<CanteenInventoryItem>> GetItemsAsync(int campusId, int? outletId = null, string? storeType = null);
        Task<CanteenInventoryItem?> GetItemByIdAsync(int id, int campusId);
        Task<CanteenInventoryItem> AddItemAsync(CanteenInventoryItem item);
        Task<CanteenInventoryItem> UpdateItemAsync(CanteenInventoryItem item);
        Task<bool> DeleteItemAsync(int id, int campusId);
        Task<CanteenStockMovement> AddMovementAsync(CanteenStockMovement movement);
        Task<IEnumerable<CanteenStockMovement>> GetLedgerAsync(int campusId, int? outletId = null, string? storeType = null);
        Task<IEnumerable<CanteenPurchaseOrder>> GetPurchaseOrdersAsync(int campusId, int? outletId = null, string? storeType = null);
        Task<CanteenPurchaseOrder?> GetPurchaseOrderByIdAsync(int id, int campusId);
        Task<CanteenPurchaseOrder> CreatePurchaseOrderAsync(CanteenPurchaseOrder po);
        Task<CanteenPurchaseOrder> UpdatePurchaseOrderAsync(CanteenPurchaseOrder po);
        Task<IEnumerable<CanteenSupplier>> GetSuppliersAsync(int campusId);
        Task<CanteenSupplier?> GetSupplierByIdAsync(int id, int campusId);
        Task<CanteenSupplier> CreateSupplierAsync(CanteenSupplier CanteenSupplier);
        Task<CanteenSupplier?> UpdateSupplierAsync(CanteenSupplier CanteenSupplier);
        Task<(bool success, string actionTaken, int linkedPoCount)> DeleteSupplierAsync(int id, int campusId);
        Task<CanteenSupplier?> ToggleSupplierStatusAsync(int id, int campusId, string status);
        Task<IEnumerable<CanteenStockRequest>> GetStockRequestsAsync(int campusId, int? outletId = null, string? status = null);
        Task<CanteenStockRequest?> GetStockRequestByIdAsync(string id, int campusId);
        Task<CanteenStockRequest> CreateStockRequestAsync(CanteenStockRequest request);
        Task<CanteenStockRequest> UpdateStockRequestAsync(CanteenStockRequest request);
        Task<bool> DeleteStockRequestAsync(string id, int campusId);
    }
}

