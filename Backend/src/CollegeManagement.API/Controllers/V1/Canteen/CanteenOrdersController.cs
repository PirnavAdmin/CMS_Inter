using Asp.Versioning;
using CollegeManagement.API.Data;
using CollegeManagement.API.DTOs.Canteen.Orders;
using CollegeManagement.API.Helpers.Canteen;
using CollegeManagement.API.Services.Interfaces.Canteen;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace CollegeManagement.API.Controllers.V1.Canteen
{
    [ApiController]
    [ApiVersion("1.0")]
    [Authorize]
    [Route("api/v{version:apiVersion}/canteen-orders")]
    public class CanteenOrdersController : ControllerBase
    {
        private readonly ICanteenOrderService _orderService;
        private readonly AppDbContext _dbContext;

        public CanteenOrdersController(ICanteenOrderService orderService, AppDbContext dbContext)
        {
            _orderService = orderService;
            _dbContext = dbContext;
        }

        private async Task<bool> IsOrderOwnerAsync(string orderId, int campusId, int currentUserId)
        {
            if (currentUserId <= 0) return false;
            var ownerUserId = await _dbContext.CanteenOrders
                .AsNoTracking()
                .Where(o => o.OrderId == orderId && o.CampusId == campusId)
                .Select(o => o.UserId)
                .FirstOrDefaultAsync();
            return ownerUserId == currentUserId;
        }

        [HttpGet]
        [Authorize(Policy = "RequireCanteenStaffOrAdmin")]
        public async Task<IActionResult> GetAll(
            [FromQuery] int? outletId,
            [FromQuery] string? status,
            [FromQuery] string? searchTerm,
            [FromQuery] string? dateFilter)
        {
            var campusId = User.ResolveCampusId(Request);
            var (resolvedOutletId, errorResult) = await CanteenClaimsHelper.ResolveEffectiveOutletAsync(_dbContext, User, campusId, outletId);
            if (errorResult != null) return errorResult;
            outletId = resolvedOutletId;

            var orders = await _orderService.GetAllAsync(campusId, outletId, status, searchTerm, dateFilter);
            var isKitchenOrCounterRole = User.ResolveUserRoles().Any(r =>
                r.Contains("Chef", StringComparison.OrdinalIgnoreCase) ||
                r.Contains("Canteen Staff", StringComparison.OrdinalIgnoreCase) ||
                r.Contains("Cashier", StringComparison.OrdinalIgnoreCase));

            if (!isKitchenOrCounterRole && !string.Equals(dateFilter, "today", StringComparison.OrdinalIgnoreCase))
            {
                var ayWindow = await CanteenClaimsHelper.ResolveAcademicYearWindowAsync(_dbContext, User, Request);
                if (ayWindow.HasValue)
                {
                    orders = orders.Where(o => o.OrderDate >= ayWindow.Value.Start && o.OrderDate <= ayWindow.Value.End);
                }
            }
            return Ok(CanteenApiResponse<IEnumerable<OrderDto>>.SuccessResponse(orders));
        }

        [HttpGet("my-orders")]
        [Authorize]
        public async Task<IActionResult> GetMyOrders([FromQuery] bool activeOnly = false)
        {
            var campusId = User.ResolveCampusId(Request);
            var userId = User.ResolveUserId();
            if (userId <= 0)
            {
                return CanteenControllerResults.Unauthorized("User identity could not be verified.");
            }

            var orders = await _orderService.GetMyOrdersAsync(userId, campusId, activeOnly);
            if (!activeOnly)
            {
                var ayWindow = await CanteenClaimsHelper.ResolveAcademicYearWindowAsync(_dbContext, User, Request);
                if (ayWindow.HasValue)
                {
                    orders = orders.Where(o => o.OrderDate >= ayWindow.Value.Start && o.OrderDate <= ayWindow.Value.End);
                }
            }
            return Ok(CanteenApiResponse<IEnumerable<OrderDto>>.SuccessResponse(orders));
        }

        [HttpGet("my-active")]
        [Authorize]
        public async Task<IActionResult> GetMyActiveOrders()
        {
            var campusId = User.ResolveCampusId(Request);
            var userId = User.ResolveUserId();
            if (userId <= 0)
            {
                return CanteenControllerResults.Unauthorized("User identity could not be verified.");
            }

            var orders = await _orderService.GetMyOrdersAsync(userId, campusId, activeOnly: true);
            return Ok(CanteenApiResponse<IEnumerable<OrderDto>>.SuccessResponse(orders));
        }

        [HttpGet("kds")]
        [Authorize(Policy = "RequireCanteenStaffOrAdmin")]
        public async Task<IActionResult> GetKdsOrders([FromQuery] int? outletId)
        {
            var campusId = User.ResolveCampusId(Request);
            var (resolvedOutletId, errorResult) = await CanteenClaimsHelper.ResolveEffectiveOutletAsync(_dbContext, User, campusId, outletId);
            if (errorResult != null) return errorResult;
            var orders = await _orderService.GetAllAsync(campusId, resolvedOutletId, "Preparing", null, null);
            return Ok(CanteenApiResponse<IEnumerable<OrderDto>>.SuccessResponse(orders));
        }

        [HttpGet("{id}")]
        public async Task<IActionResult> GetById(string id)
        {
            var campusId = User.ResolveCampusId(Request);
            var order = await _orderService.GetByIdAsync(id, campusId);
            if (order == null)
            {
                return CanteenControllerResults.NotFound($"Order with ID {id} was not found.");
            }

            if (User.IsOutletRestrictedRole())
            {
                var (_, errorResult) = await CanteenClaimsHelper.EnsureRestrictedOutletMatchAsync(
                    _dbContext, User, campusId, order.OutletId, "You are not authorized to view this outlet's order.");
                if (errorResult != null) return errorResult;
            }
            else if (!User.IsCanteenPrivilegedRole())
            {
                if (!await IsOrderOwnerAsync(id, campusId, User.ResolveUserId()))
                {
                    return CanteenControllerResults.Forbidden("You are not authorized to view this order.");
                }
            }
            return Ok(CanteenApiResponse<OrderDto>.SuccessResponse(order));
        }

        [HttpPost]
        public async Task<IActionResult> Create([FromBody] CreateOrderDto dto)
        {
            if (!ModelState.IsValid)
            {
                var errors = ModelState.Values.SelectMany(v => v.Errors).Select(e => e.ErrorMessage).ToList();
                return CanteenControllerResults.BadRequest("Validation failed.", errors);
            }

            try
            {
                var campusId = User.ResolveCampusId(Request);
                var userName = User.ResolveUserName();
                var userRole = User.ResolveUserRole();
                var resolvedUserId = User.ResolveUserId();
                bool isStaffOrAdminCaller = User.IsCanteenPrivilegedRole();

                if (User.IsOutletRestrictedRole())
                {
                    var (liveOutletId, errorResult) = await CanteenClaimsHelper.ResolveEffectiveOutletAsync(_dbContext, User, campusId);
                    if (errorResult != null) return errorResult;
                    dto.OutletId = liveOutletId!.Value;
                }

                if (!isStaffOrAdminCaller)
                {
                    if (resolvedUserId > 0) dto.UserId = resolvedUserId;
                    dto.CustomerRole = userRole.Contains("Faculty", StringComparison.OrdinalIgnoreCase) ? "Faculty" : "Student";
                    dto.PackagingFee = null;
                }
                else if (resolvedUserId > 0 && (!dto.UserId.HasValue || dto.UserId.Value <= 0))
                {
                    dto.UserId = resolvedUserId;
                }
                var created = await _orderService.CreateAsync(dto, campusId, userName);
                return CreatedAtAction(nameof(GetById), new { id = created.Id }, CanteenApiResponse<OrderDto>.SuccessResponse(created, $"Order created with token {created.Token}."));
            }
            catch (KeyNotFoundException ex)
            {
                return CanteenControllerResults.NotFound(ex.Message);
            }
            catch (InvalidOperationException ex)
            {
                return CanteenControllerResults.BadRequest(ex.Message);
            }
        }

        [HttpPatch("{id}/status")]
        [Authorize(Policy = "RequireCanteenStaffOrAdmin")]
        public async Task<IActionResult> UpdateStatus(string id, [FromBody] UpdateOrderStatusDto dto)
        {
            if (!ModelState.IsValid)
            {
                var errors = ModelState.Values.SelectMany(v => v.Errors).Select(e => e.ErrorMessage).ToList();
                return CanteenControllerResults.BadRequest("Validation failed.", errors);
            }

            try
            {
                var campusId = User.ResolveCampusId(Request);
                if (User.IsOutletRestrictedRole())
                {
                    var targetOutletId = await _dbContext.CanteenOrders.AsNoTracking()
                        .Where(o => o.OrderId == id && o.CampusId == campusId)
                        .Select(o => (int?)o.OutletId)
                        .FirstOrDefaultAsync();
                    var (_, errorResult) = await CanteenClaimsHelper.EnsureRestrictedOutletMatchAsync(
                        _dbContext, User, campusId, targetOutletId, "You are not authorized to update orders for this outlet.");
                    if (errorResult != null) return errorResult;
                }
                var userName = User.ResolveUserName();
                var updated = await _orderService.UpdateStatusAsync(id, dto, campusId, userName);
                return Ok(CanteenApiResponse<OrderDto>.SuccessResponse(updated, $"Order transitioned to {updated.Status}."));
            }
            catch (KeyNotFoundException ex)
            {
                return CanteenControllerResults.NotFound(ex.Message);
            }
            catch (InvalidOperationException ex)
            {
                return CanteenControllerResults.BadRequest(ex.Message);
            }
        }

        [HttpPost("{id}/cancel")]
        public async Task<IActionResult> Cancel(string id, [FromBody] CancelOrderDto dto)
        {
            if (!ModelState.IsValid)
            {
                var errors = ModelState.Values.SelectMany(v => v.Errors).Select(e => e.ErrorMessage).ToList();
                return CanteenControllerResults.BadRequest("Validation failed.", errors);
            }

            try
            {
                var campusId = User.ResolveCampusId(Request);
                if (User.IsOutletRestrictedRole())
                {
                    var targetOutletId = await _dbContext.CanteenOrders.AsNoTracking()
                        .Where(o => o.OrderId == id && o.CampusId == campusId)
                        .Select(o => (int?)o.OutletId)
                        .FirstOrDefaultAsync();
                    var (_, errorResult) = await CanteenClaimsHelper.EnsureRestrictedOutletMatchAsync(
                        _dbContext, User, campusId, targetOutletId, "You are not authorized to cancel orders for this outlet.");
                    if (errorResult != null) return errorResult;
                }
                var userName = User.ResolveUserName();
                bool isCustomerSelfCancel = !User.IsCanteenPrivilegedRole();
                if (isCustomerSelfCancel && !await IsOrderOwnerAsync(id, campusId, User.ResolveUserId()))
                {
                    return CanteenControllerResults.Forbidden("You can only cancel your own orders.");
                }
                var updated = await _orderService.CancelOrderAsync(id, dto, campusId, userName, isCustomerSelfCancel);
                return Ok(CanteenApiResponse<OrderDto>.SuccessResponse(updated, "Order cancelled successfully."));
            }
            catch (KeyNotFoundException ex)
            {
                return CanteenControllerResults.NotFound(ex.Message);
            }
            catch (InvalidOperationException ex)
            {
                return CanteenControllerResults.BadRequest(ex.Message);
            }
        }

        [HttpPost("{id}/refund")]
        [Authorize(Policy = "RequireCanteenAdmin")]
        public async Task<IActionResult> ProcessRefund(string id)
        {
            try
            {
                var campusId = User.ResolveCampusId(Request);
                var userName = User.ResolveUserName();
                var updated = await _orderService.ProcessRefundAsync(id, campusId, userName);
                return Ok(CanteenApiResponse<OrderDto>.SuccessResponse(updated, $"Refund of \u20B9{updated.TotalAmount} processed successfully."));
            }
            catch (KeyNotFoundException ex)
            {
                return CanteenControllerResults.NotFound(ex.Message);
            }
            catch (InvalidOperationException ex)
            {
                return CanteenControllerResults.BadRequest(ex.Message);
            }
        }

        [HttpDelete("{id}")]
        [Authorize(Policy = "RequireCanteenAdmin")]
        public async Task<IActionResult> Delete(string id)
        {
            var campusId = User.ResolveCampusId(Request);
            var deleted = await _orderService.DeleteAsync(id, campusId);
            if (!deleted)
            {
                return CanteenControllerResults.NotFound($"Order with ID {id} was not found.");
            }
            return Ok(CanteenApiResponse<string>.SuccessResponse(id, $"Order {id} removed successfully."));
        }

        [HttpDelete("cleanup/test-orders")]
        [Authorize(Policy = "RequireCanteenAdmin")]
        public async Task<IActionResult> DeleteTestOrders()
        {
            var campusId = User.ResolveCampusId(Request);
            var count = await _orderService.DeleteTestOrdersAsync(campusId);
            return Ok(CanteenApiResponse<int>.SuccessResponse(count, $"Successfully removed {count} test orders."));
        }
    }
}


