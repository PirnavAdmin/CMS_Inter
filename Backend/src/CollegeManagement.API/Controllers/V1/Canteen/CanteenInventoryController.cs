using Asp.Versioning;
using CollegeManagement.API.Data;
using CollegeManagement.API.DTOs.Canteen.Inventory;
using CollegeManagement.API.Helpers.Canteen;
using CollegeManagement.API.Services.Interfaces.Canteen;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace CollegeManagement.API.Controllers.V1.Canteen
{
    [ApiController]
    [ApiVersion("1.0")]
    [Route("api/v{version:apiVersion}/canteen-inventory")]
    [Authorize(Policy = "RequireCanteenStaffOrAdmin")]
    public class CanteenInventoryController : ControllerBase
    {
        private readonly ICanteenInventoryService _inventoryService;
        private readonly AppDbContext _dbContext;

        public CanteenInventoryController(ICanteenInventoryService inventoryService, AppDbContext dbContext)
        {
            _inventoryService = inventoryService;
            _dbContext = dbContext;
        }

        private async Task<(int? OutletId, IActionResult? ForbiddenResult)> ResolveRestrictedInventoryOutletAsync(int campusId, string forbiddenMessage)
        {
            if (!User.IsOutletRestrictedRole())
            {
                return (null, null);
            }

            var liveOutletId = await CanteenClaimsHelper.ResolveLiveAssignedOutletIdAsync(_dbContext, User, campusId);
            if (!liveOutletId.HasValue || liveOutletId.Value <= 0)
            {
                return (null, StatusCode(StatusCodes.Status403Forbidden,
                    CanteenApiResponse<string>.ErrorResponse(forbiddenMessage)));
            }

            return (liveOutletId.Value, null);
        }

        private async Task<IActionResult?> EnsureRestrictedItemAccessAsync(int itemId, int campusId, int restrictedOutletId, string forbiddenMessage)
        {
            var existing = await _inventoryService.GetItemByIdAsync(itemId, campusId);
            if (existing == null)
            {
                return NotFound(CanteenApiResponse<string>.ErrorResponse($"Inventory item with ID {itemId} was not found."));
            }
            if (existing.OutletId != restrictedOutletId)
            {
                return StatusCode(StatusCodes.Status403Forbidden,
                    CanteenApiResponse<string>.ErrorResponse(forbiddenMessage));
            }
            return null;
        }

        private async Task<IActionResult?> EnsureRestrictedStockRequestAccessAsync(string requestId, int campusId, string forbiddenMessage)
        {
            var (restrictedOutletId, forbidResult) = await ResolveRestrictedInventoryOutletAsync(campusId, forbiddenMessage);
            if (forbidResult != null) return forbidResult;
            if (!restrictedOutletId.HasValue) return null;

            var existing = await _inventoryService.GetStockRequestByIdAsync(requestId, campusId);
            if (existing == null)
            {
                return NotFound(CanteenApiResponse<string>.ErrorResponse($"Stock request with ID {requestId} was not found."));
            }
            if (existing.OutletId != restrictedOutletId.Value)
            {
                return StatusCode(StatusCodes.Status403Forbidden,
                    CanteenApiResponse<string>.ErrorResponse(forbiddenMessage));
            }
            return null;
        }

        [HttpGet]
        [HttpGet("items")]
        public async Task<IActionResult> GetItems([FromQuery] int? outletId, [FromQuery] string? storeType)
        {
            var campusId = User.ResolveCampusId(Request);
            if (User.IsOutletRestrictedRole())
            {
                var liveOutletId = await CanteenClaimsHelper.ResolveLiveAssignedOutletIdAsync(_dbContext, User, campusId);
                if (!liveOutletId.HasValue)
                    return StatusCode(403, CanteenApiResponse<string>.ErrorResponse("No canteen assigned yet. Please contact an administrator."));
                outletId = liveOutletId.Value;
                storeType = "KitchenOutlet";
            }
            var items = await _inventoryService.GetItemsAsync(campusId, outletId, storeType);
            return Ok(CanteenApiResponse<IEnumerable<InventoryItemDto>>.SuccessResponse(items));
        }

        [HttpPost("items")]
        [Authorize(Policy = "RequireCanteenMenuAccess")]
        public async Task<IActionResult> CreateItem([FromBody] CreateInventoryItemDto dto)
        {
            if (!ModelState.IsValid)
            {
                var errors = ModelState.Values.SelectMany(v => v.Errors).Select(e => e.ErrorMessage).ToList();
                return BadRequest(CanteenApiResponse<string>.ErrorResponse("Validation failed.", errors));
            }

            var campusId = User.ResolveCampusId(Request);
            var (restrictedOutletId, forbidResult) = await ResolveRestrictedInventoryOutletAsync(
                campusId,
                "You do not have permission to create inventory items without an assigned canteen outlet.");
            if (forbidResult != null) return forbidResult;

            if (restrictedOutletId.HasValue)
            {
                if (string.Equals(dto.StoreType, "CentralWarehouse", StringComparison.OrdinalIgnoreCase) || dto.WarehouseId.HasValue)
                {
                    return StatusCode(StatusCodes.Status403Forbidden,
                        CanteenApiResponse<string>.ErrorResponse("You do not have permission to create Central Warehouse inventory items."));
                }
                if (dto.OutletId.HasValue && dto.OutletId.Value > 0 && dto.OutletId.Value != restrictedOutletId.Value)
                {
                    return StatusCode(StatusCodes.Status403Forbidden,
                        CanteenApiResponse<string>.ErrorResponse("You do not have permission to manage inventory items for this outlet."));
                }
                dto.OutletId = restrictedOutletId.Value;
                dto.StoreType = "KitchenOutlet";
                dto.WarehouseId = null;
            }

            var userName = User.ResolveUserName();
            var created = await _inventoryService.CreateItemAsync(dto, campusId, userName);
            return Ok(CanteenApiResponse<InventoryItemDto>.SuccessResponse(created, $"Raw material '{created.IngredientName}' added to inventory successfully."));
        }

        [HttpPut("items/{id:int}")]
        [Authorize(Policy = "RequireCanteenMenuAccess")]
        public async Task<IActionResult> UpdateItem(int id, [FromBody] UpdateInventoryItemDto dto)
        {
            if (!ModelState.IsValid)
            {
                var errors = ModelState.Values.SelectMany(v => v.Errors).Select(e => e.ErrorMessage).ToList();
                return BadRequest(CanteenApiResponse<string>.ErrorResponse("Validation failed.", errors));
            }

            var campusId = User.ResolveCampusId(Request);
            var (restrictedOutletId, forbidResult) = await ResolveRestrictedInventoryOutletAsync(
                campusId,
                "You do not have permission to update inventory items without an assigned canteen outlet.");
            if (forbidResult != null) return forbidResult;

            if (restrictedOutletId.HasValue)
            {
                var existing = await _inventoryService.GetItemByIdAsync(id, campusId);
                if (existing == null)
                {
                    return NotFound(CanteenApiResponse<string>.ErrorResponse($"Inventory item with ID {id} was not found."));
                }
                if (existing.OutletId != restrictedOutletId.Value)
                {
                    return StatusCode(StatusCodes.Status403Forbidden,
                        CanteenApiResponse<string>.ErrorResponse("You do not have permission to update inventory items for this outlet."));
                }
                dto.OutletId = restrictedOutletId.Value;
                dto.StoreType = existing.StoreType;
                dto.WarehouseId = null;
            }

            var userName = User.ResolveUserName();
            var updated = await _inventoryService.UpdateItemAsync(id, dto, campusId, userName);
            if (updated == null)
            {
                return NotFound(CanteenApiResponse<string>.ErrorResponse($"Inventory item with ID {id} was not found."));
            }

            return Ok(CanteenApiResponse<InventoryItemDto>.SuccessResponse(updated, $"Inventory item '{updated.IngredientName}' updated successfully."));
        }

        [HttpDelete("items/{id:int}")]
        [Authorize(Policy = "RequireCanteenAdmin")]
        public async Task<IActionResult> DeleteItem(int id)
        {
            var campusId = User.ResolveCampusId(Request);
            var userName = User.ResolveUserName();
            var success = await _inventoryService.DeleteItemAsync(id, campusId, userName);
            if (!success)
            {
                return NotFound(CanteenApiResponse<string>.ErrorResponse($"Inventory item with ID {id} was not found."));
            }

            return Ok(CanteenApiResponse<bool>.SuccessResponse(true, "Inventory item deleted successfully."));
        }

        [HttpPost("movements")]
        public async Task<IActionResult> RecordMovement([FromBody] RecordStockMovementDto dto)
        {
            if (!ModelState.IsValid)
            {
                var errors = ModelState.Values.SelectMany(v => v.Errors).Select(e => e.ErrorMessage).ToList();
                return BadRequest(CanteenApiResponse<string>.ErrorResponse("Validation failed.", errors));
            }

            try
            {
                var campusId = User.ResolveCampusId(Request);
                var (restrictedOutletId, forbidResult) = await ResolveRestrictedInventoryOutletAsync(
                    campusId,
                    "You do not have permission to record stock movements without an assigned canteen outlet.");
                if (forbidResult != null) return forbidResult;

                if (restrictedOutletId.HasValue)
                {
                    var itemAccessError = await EnsureRestrictedItemAccessAsync(
                        dto.IngredientId,
                        campusId,
                        restrictedOutletId.Value,
                        "You do not have permission to record stock movements for this outlet.");
                    if (itemAccessError != null) return itemAccessError;
                }

                var userName = User.ResolveUserName();
                var result = await _inventoryService.RecordMovementAsync(dto, campusId, userName);
                return Ok(CanteenApiResponse<StockMovementLedgerDto>.SuccessResponse(result, "Stock movement recorded successfully."));
            }
            catch (KeyNotFoundException ex)
            {
                return NotFound(CanteenApiResponse<string>.ErrorResponse(ex.Message));
            }
            catch (InvalidOperationException ex)
            {
                return BadRequest(CanteenApiResponse<string>.ErrorResponse(ex.Message));
            }
        }

        [HttpGet("ledger")]
        public async Task<IActionResult> GetLedger([FromQuery] int? outletId, [FromQuery] string? storeType)
        {
            var campusId = User.ResolveCampusId(Request);
            var (restrictedOutletId, forbidResult) = await ResolveRestrictedInventoryOutletAsync(
                campusId,
                "No canteen assigned yet. Please contact an administrator.");
            if (forbidResult != null) return forbidResult;
            if (restrictedOutletId.HasValue)
            {
                outletId = restrictedOutletId.Value;
                storeType = "KitchenOutlet";
            }
            var ledger = await _inventoryService.GetLedgerAsync(campusId, outletId, storeType);
            return Ok(CanteenApiResponse<IEnumerable<StockMovementLedgerDto>>.SuccessResponse(ledger));
        }

        [HttpGet("purchase-orders")]
        public async Task<IActionResult> GetPurchaseOrders([FromQuery] int? outletId, [FromQuery] string? storeType)
        {
            var campusId = User.ResolveCampusId(Request);
            if (User.IsOutletRestrictedRole())
            {
                var liveOutletId = await CanteenClaimsHelper.ResolveLiveAssignedOutletIdAsync(_dbContext, User, campusId);
                if (!liveOutletId.HasValue)
                {
                    return Ok(CanteenApiResponse<IEnumerable<PurchaseOrderDto>>.SuccessResponse(Array.Empty<PurchaseOrderDto>()));
                }
                outletId = liveOutletId.Value;
                storeType = "KitchenOutlet";
            }
            var pos = await _inventoryService.GetPurchaseOrdersAsync(campusId, outletId, storeType);
            return Ok(CanteenApiResponse<IEnumerable<PurchaseOrderDto>>.SuccessResponse(pos));
        }

        [HttpPost("purchase-orders")]
        [Authorize(Policy = "RequireCanteenAdmin")]
        public async Task<IActionResult> CreatePurchaseOrder([FromBody] CreatePurchaseOrderDto dto)
        {
            if (!ModelState.IsValid)
            {
                var errors = ModelState.Values.SelectMany(v => v.Errors).Select(e => e.ErrorMessage).ToList();
                return BadRequest(CanteenApiResponse<string>.ErrorResponse("Validation failed.", errors));
            }

            var campusId = User.ResolveCampusId(Request);
            var userName = User.ResolveUserName();
            var created = await _inventoryService.CreatePurchaseOrderAsync(dto, campusId, userName);
            return Ok(CanteenApiResponse<PurchaseOrderDto>.SuccessResponse(created, $"Purchase order {created.PoNumber} created."));
        }

        [HttpPatch("purchase-orders/{id}/status")]
        [Authorize(Policy = "RequireCanteenAdmin")]
        public async Task<IActionResult> UpdatePOStatus(int id, [FromBody] UpdatePOStatusRequest request)
        {
            try
            {
                var campusId = User.ResolveCampusId(Request);
                var userName = User.ResolveUserName();
                var updated = await _inventoryService.UpdatePurchaseOrderStatusAsync(id, request.Status, campusId, userName);
                return Ok(CanteenApiResponse<PurchaseOrderDto>.SuccessResponse(updated, $"PO status updated to {updated.Status}."));
            }
            catch (KeyNotFoundException ex)
            {
                return NotFound(CanteenApiResponse<string>.ErrorResponse(ex.Message));
            }
            catch (InvalidOperationException ex)
            {
                return BadRequest(CanteenApiResponse<string>.ErrorResponse(ex.Message));
            }
        }

        [HttpPost("purchase-orders/{id}/receive")]
        [Authorize(Policy = "RequireCanteenAdmin")]
        public async Task<IActionResult> ReceivePurchaseOrder(int id, [FromBody] ReceivePurchaseOrderDto dto)
        {
            try
            {
                var campusId = User.ResolveCampusId(Request);
                var userName = User.ResolveUserName();
                var updated = await _inventoryService.ReceivePurchaseOrderAsync(id, dto, campusId, userName);
                return Ok(CanteenApiResponse<PurchaseOrderDto>.SuccessResponse(updated, $"Purchase order {updated.PoNumber} received ({updated.Status})."));
            }
            catch (KeyNotFoundException ex)
            {
                return NotFound(CanteenApiResponse<string>.ErrorResponse(ex.Message));
            }
            catch (InvalidOperationException ex)
            {
                return BadRequest(CanteenApiResponse<string>.ErrorResponse(ex.Message));
            }
        }

        [HttpGet("suppliers")]
        public async Task<IActionResult> GetSuppliers()
        {
            var campusId = User.ResolveCampusId(Request);
            var suppliers = await _inventoryService.GetSuppliersAsync(campusId);
            return Ok(CanteenApiResponse<IEnumerable<SupplierDto>>.SuccessResponse(suppliers));
        }

        [HttpPost("suppliers")]
        [Authorize(Policy = "RequireCanteenAdmin")]
        public async Task<IActionResult> CreateSupplier([FromBody] CreateSupplierDto dto)
        {
            if (!ModelState.IsValid)
            {
                var errors = ModelState.Values.SelectMany(v => v.Errors).Select(e => e.ErrorMessage).ToList();
                return BadRequest(CanteenApiResponse<string>.ErrorResponse("Validation failed.", errors));
            }

            var campusId = User.ResolveCampusId(Request);
            var userName = User.ResolveUserName();
            var created = await _inventoryService.CreateSupplierAsync(dto, campusId, userName);
            return Ok(CanteenApiResponse<SupplierDto>.SuccessResponse(created, $"Supplier '{created.Name}' created."));
        }

        [HttpPut("suppliers/{id:int}")]
        [Authorize(Policy = "RequireCanteenAdmin")]
        public async Task<IActionResult> UpdateSupplier(int id, [FromBody] UpdateSupplierDto dto)
        {
            if (!ModelState.IsValid)
            {
                var errors = ModelState.Values.SelectMany(v => v.Errors).Select(e => e.ErrorMessage).ToList();
                return BadRequest(CanteenApiResponse<string>.ErrorResponse("Validation failed.", errors));
            }

            var campusId = User.ResolveCampusId(Request);
            var userName = User.ResolveUserName();
            var updated = await _inventoryService.UpdateSupplierAsync(id, dto, campusId, userName);
            if (updated == null)
            {
                return NotFound(CanteenApiResponse<string>.ErrorResponse($"Supplier with ID {id} was not found."));
            }

            return Ok(CanteenApiResponse<SupplierDto>.SuccessResponse(updated, $"Supplier '{updated.Name}' updated successfully."));
        }

        [HttpDelete("suppliers/{id:int}")]
        [Authorize(Policy = "RequireCanteenAdmin")]
        public async Task<IActionResult> DeleteSupplier(int id)
        {
            var campusId = User.ResolveCampusId(Request);
            var userName = User.ResolveUserName();
            var result = await _inventoryService.DeleteSupplierAsync(id, campusId, userName);
            if (!result.Success && result.ActionTaken == "NOT_FOUND")
            {
                return NotFound(CanteenApiResponse<string>.ErrorResponse(result.Message));
            }

            return Ok(CanteenApiResponse<SupplierDeleteResultDto>.SuccessResponse(result, result.Message));
        }

        [HttpPatch("suppliers/{id:int}/status")]
        [Authorize(Policy = "RequireCanteenAdmin")]
        public async Task<IActionResult> UpdateSupplierStatus(int id, [FromBody] UpdateSupplierStatusDto dto)
        {
            var campusId = User.ResolveCampusId(Request);
            var userName = User.ResolveUserName();
            var updated = await _inventoryService.UpdateSupplierStatusAsync(id, dto.Status, campusId, userName);
            if (updated == null)
            {
                return NotFound(CanteenApiResponse<string>.ErrorResponse($"Supplier with ID {id} was not found."));
            }

            return Ok(CanteenApiResponse<SupplierDto>.SuccessResponse(updated, $"Supplier status updated to '{dto.Status}'."));
        }

        [HttpGet("stock-requests")]
        public async Task<IActionResult> GetStockRequests([FromQuery] int? outletId, [FromQuery] string? status)
        {
            var campusId = User.ResolveCampusId(Request);
            if (User.IsOutletRestrictedRole())
            {
                var liveOutletId = await CanteenClaimsHelper.ResolveLiveAssignedOutletIdAsync(_dbContext, User, campusId);
                if (!liveOutletId.HasValue)
                    return StatusCode(403, CanteenApiResponse<string>.ErrorResponse("No canteen assigned yet. Please contact an administrator."));
                outletId = liveOutletId.Value;
            }
            var requests = await _inventoryService.GetStockRequestsAsync(campusId, outletId, status);
            return Ok(CanteenApiResponse<IEnumerable<StockRequestDto>>.SuccessResponse(requests));
        }

        [HttpPost("stock-requests")]
        public async Task<IActionResult> CreateStockRequest([FromBody] CreateStockRequestDto dto)
        {
            if (!ModelState.IsValid)
            {
                var errors = ModelState.Values.SelectMany(v => v.Errors).Select(e => e.ErrorMessage).ToList();
                return BadRequest(CanteenApiResponse<string>.ErrorResponse("Validation failed.", errors));
            }

            var campusId = User.ResolveCampusId(Request);
            if (User.IsOutletRestrictedRole())
            {
                var liveOutletId = await CanteenClaimsHelper.ResolveLiveAssignedOutletIdAsync(_dbContext, User, campusId);
                if (!liveOutletId.HasValue)
                    return StatusCode(403, CanteenApiResponse<string>.ErrorResponse("No canteen assigned yet. Please contact an administrator."));
                dto.OutletId = liveOutletId.Value;
            }
            var userName = User.ResolveUserName();
            var created = await _inventoryService.CreateStockRequestAsync(dto, campusId, userName);
            return Ok(CanteenApiResponse<StockRequestDto>.SuccessResponse(created, $"Stock requisition #{created.RequestId} submitted successfully."));
        }

        [HttpPut("stock-requests/{id}")]
        public async Task<IActionResult> UpdateStockRequest(string id, [FromBody] UpdateStockRequestDto dto)
        {
            try
            {
                var campusId = User.ResolveCampusId(Request);
                var accessError = await EnsureRestrictedStockRequestAccessAsync(
                    id, campusId, "You do not have permission to update stock requests for this outlet.");
                if (accessError != null) return accessError;

                var userName = User.ResolveUserName();
                var updated = await _inventoryService.UpdateStockRequestAsync(id, dto, campusId, userName);
                return Ok(CanteenApiResponse<StockRequestDto>.SuccessResponse(updated, $"Stock requisition #{id} updated successfully."));
            }
            catch (KeyNotFoundException ex)
            {
                return NotFound(CanteenApiResponse<string>.ErrorResponse(ex.Message));
            }
            catch (InvalidOperationException ex)
            {
                return BadRequest(CanteenApiResponse<string>.ErrorResponse(ex.Message));
            }
        }

        [HttpPatch("stock-requests/{id}/dispatch")]
        [Authorize(Policy = "RequireCanteenAdmin")]
        public async Task<IActionResult> DispatchStockRequest(string id, [FromBody] DispatchStockRequestDto dto)
        {
            try
            {
                var campusId = User.ResolveCampusId(Request);
                var userName = User.ResolveUserName();
                var updated = await _inventoryService.DispatchStockRequestAsync(id, dto, campusId, userName);
                return Ok(CanteenApiResponse<StockRequestDto>.SuccessResponse(updated, $"Stock requisition #{id} dispatched from Main Inventory."));
            }
            catch (KeyNotFoundException ex)
            {
                return NotFound(CanteenApiResponse<string>.ErrorResponse(ex.Message));
            }
            catch (InvalidOperationException ex)
            {
                return BadRequest(CanteenApiResponse<string>.ErrorResponse(ex.Message));
            }
        }

        [HttpPatch("stock-requests/{id}/received")]
        public async Task<IActionResult> ReceiveStockRequest(string id)
        {
            try
            {
                var campusId = User.ResolveCampusId(Request);
                var accessError = await EnsureRestrictedStockRequestAccessAsync(
                    id, campusId, "You do not have permission to confirm stock receipts for this outlet.");
                if (accessError != null) return accessError;

                var userName = User.ResolveUserName();
                var updated = await _inventoryService.ReceiveStockRequestAsync(id, campusId, userName);
                return Ok(CanteenApiResponse<StockRequestDto>.SuccessResponse(updated, $"Stock requisition #{id} received into kitchen inventory."));
            }
            catch (KeyNotFoundException ex)
            {
                return NotFound(CanteenApiResponse<string>.ErrorResponse(ex.Message));
            }
            catch (InvalidOperationException ex)
            {
                return BadRequest(CanteenApiResponse<string>.ErrorResponse(ex.Message));
            }
        }

        [HttpPatch("stock-requests/{id}/reject")]
        [Authorize(Policy = "RequireCanteenAdmin")]
        public async Task<IActionResult> RejectStockRequest(string id, [FromBody] RejectStockRequestDto dto)
        {
            if (!ModelState.IsValid || string.IsNullOrWhiteSpace(dto.Reason))
            {
                return BadRequest(CanteenApiResponse<string>.ErrorResponse("A valid reason (minimum 3 characters) must be provided for rejecting this requisition."));
            }

            try
            {
                var campusId = User.ResolveCampusId(Request);
                var userName = User.ResolveUserName();
                var updated = await _inventoryService.RejectStockRequestAsync(id, dto.Reason, campusId, userName);
                return Ok(CanteenApiResponse<StockRequestDto>.SuccessResponse(updated, $"Stock requisition #{id} has been rejected."));
            }
            catch (KeyNotFoundException ex)
            {
                return NotFound(CanteenApiResponse<string>.ErrorResponse(ex.Message));
            }
            catch (InvalidOperationException ex)
            {
                return BadRequest(CanteenApiResponse<string>.ErrorResponse(ex.Message));
            }
        }

        [HttpDelete("stock-requests/{id}")]
        public async Task<IActionResult> DeleteStockRequest(string id)
        {
            try
            {
                var campusId = User.ResolveCampusId(Request);
                var accessError = await EnsureRestrictedStockRequestAccessAsync(
                    id, campusId, "You do not have permission to delete stock requests for this outlet.");
                if (accessError != null) return accessError;

                var userName = User.ResolveUserName();
                var success = await _inventoryService.DeleteStockRequestAsync(id, campusId, userName);
                if (!success)
                {
                    return NotFound(CanteenApiResponse<string>.ErrorResponse($"Stock request with ID {id} was not found."));
                }
                return Ok(CanteenApiResponse<bool>.SuccessResponse(true, "Stock request removed successfully."));
            }
            catch (InvalidOperationException ex)
            {
                return BadRequest(CanteenApiResponse<string>.ErrorResponse(ex.Message));
            }
        }
    }

    public class UpdatePOStatusRequest
    {
        public string Status { get; set; } = string.Empty;
    }
}


