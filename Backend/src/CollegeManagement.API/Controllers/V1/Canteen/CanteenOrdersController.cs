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

        [HttpGet]
        [Authorize(Policy = "RequireCanteenStaffOrAdmin")]
        public async Task<IActionResult> GetAll(
            [FromQuery] int? outletId,
            [FromQuery] string? status,
            [FromQuery] string? searchTerm,
            [FromQuery] string? dateFilter)
        {
            var campusId = User.ResolveCampusId(Request);
            var userRole = User.ResolveUserRole();
            if (User.IsOutletRestrictedRole())
            {
                var liveOutletId = await CanteenClaimsHelper.ResolveLiveAssignedOutletIdAsync(_dbContext, User, campusId);
                if (!liveOutletId.HasValue)
                {
                    return StatusCode(403, CanteenApiResponse<string>.ErrorResponse("No canteen assigned yet. Please contact an administrator."));
                }
                outletId = liveOutletId.Value;
            }
            var orders = await _orderService.GetAllAsync(campusId, outletId, status, searchTerm, dateFilter);
            var isKitchenOrCounterRole =
                userRole.Contains("Chef", StringComparison.OrdinalIgnoreCase) ||
                userRole.Contains("Canteen Staff", StringComparison.OrdinalIgnoreCase) ||
                userRole.Contains("Cashier", StringComparison.OrdinalIgnoreCase);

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
                return Unauthorized(CanteenApiResponse<string>.ErrorResponse("User identity could not be verified."));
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
                return Unauthorized(CanteenApiResponse<string>.ErrorResponse("User identity could not be verified."));
            }

            var orders = await _orderService.GetMyOrdersAsync(userId, campusId, activeOnly: true);
            return Ok(CanteenApiResponse<IEnumerable<OrderDto>>.SuccessResponse(orders));
        }

        [HttpGet("kds")]
        [Authorize(Policy = "RequireCanteenStaffOrAdmin")]
        public async Task<IActionResult> GetKdsOrders([FromQuery] int? outletId)
        {
            var campusId = User.ResolveCampusId(Request);
            if (User.IsOutletRestrictedRole())
            {
                var liveOutletId = await CanteenClaimsHelper.ResolveLiveAssignedOutletIdAsync(_dbContext, User, campusId);
                if (!liveOutletId.HasValue)
                {
                    return StatusCode(403, CanteenApiResponse<string>.ErrorResponse("No canteen assigned yet. Please contact an administrator."));
                }
                outletId = liveOutletId.Value;
            }
            var orders = await _orderService.GetAllAsync(campusId, outletId, "Preparing", null, null);
            return Ok(CanteenApiResponse<IEnumerable<OrderDto>>.SuccessResponse(orders));
        }

        [HttpGet("{id}")]
        public async Task<IActionResult> GetById(string id)
        {
            var campusId = User.ResolveCampusId(Request);
            var order = await _orderService.GetByIdAsync(id, campusId);
            if (order == null)
            {
                return NotFound(CanteenApiResponse<string>.ErrorResponse($"Order with ID {id} was not found."));
            }
            var role = User.ResolveUserRole();
            bool isPrivileged = role.Contains("Admin", StringComparison.OrdinalIgnoreCase) ||
                                role.Contains("Manager", StringComparison.OrdinalIgnoreCase) ||
                                role.Contains("Cashier", StringComparison.OrdinalIgnoreCase) ||
                                role.Contains("Chef", StringComparison.OrdinalIgnoreCase) ||
                                role.Contains("Canteen", StringComparison.OrdinalIgnoreCase);
            if (User.IsOutletRestrictedRole())
            {
                var liveOutletId = await CanteenClaimsHelper.ResolveLiveAssignedOutletIdAsync(_dbContext, User, campusId);
                if (!liveOutletId.HasValue || order.OutletId != liveOutletId.Value)
                {
                    return StatusCode(403, CanteenApiResponse<string>.ErrorResponse("You are not authorized to view this outlet's order."));
                }
            }
            else if (!isPrivileged)
            {
                var currentUserId = User.ResolveUserId();
                var ownerUserId = await _dbContext.CanteenOrders
                    .AsNoTracking()
                    .Where(o => o.OrderId == id)
                    .Select(o => o.UserId)
                    .FirstOrDefaultAsync();
                if (currentUserId <= 0 || !ownerUserId.HasValue || ownerUserId.Value != currentUserId)
                {
                    return StatusCode(403, CanteenApiResponse<string>.ErrorResponse("You are not authorized to view this order."));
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
                return BadRequest(CanteenApiResponse<string>.ErrorResponse("Validation failed.", errors));
            }

            try
            {
                var campusId = User.ResolveCampusId(Request);
                var userName = User.ResolveUserName();
                var userRole = User.ResolveUserRole();
                var resolvedUserId = User.ResolveUserId();
                bool isStaffOrAdminCaller =
                    userRole.Contains("Admin", StringComparison.OrdinalIgnoreCase) ||
                    userRole.Contains("Manager", StringComparison.OrdinalIgnoreCase) ||
                    userRole.Contains("Cashier", StringComparison.OrdinalIgnoreCase) ||
                    userRole.Contains("Chef", StringComparison.OrdinalIgnoreCase) ||
                    userRole.Contains("Canteen", StringComparison.OrdinalIgnoreCase);

                if (User.IsOutletRestrictedRole())
                {
                    var liveOutletId = await CanteenClaimsHelper.ResolveLiveAssignedOutletIdAsync(_dbContext, User, campusId);
                    if (!liveOutletId.HasValue)
                    {
                        return StatusCode(403, CanteenApiResponse<string>.ErrorResponse("No canteen assigned yet. Please contact an administrator."));
                    }
                    dto.OutletId = liveOutletId.Value;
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
                return NotFound(CanteenApiResponse<string>.ErrorResponse(ex.Message));
            }
            catch (InvalidOperationException ex)
            {
                return BadRequest(CanteenApiResponse<string>.ErrorResponse(ex.Message));
            }
        }

        [HttpPatch("{id}/status")]
        [Authorize(Policy = "RequireCanteenStaffOrAdmin")]
        public async Task<IActionResult> UpdateStatus(string id, [FromBody] UpdateOrderStatusDto dto)
        {
            if (!ModelState.IsValid)
            {
                var errors = ModelState.Values.SelectMany(v => v.Errors).Select(e => e.ErrorMessage).ToList();
                return BadRequest(CanteenApiResponse<string>.ErrorResponse("Validation failed.", errors));
            }

            try
            {
                var campusId = User.ResolveCampusId(Request);
                if (User.IsOutletRestrictedRole())
                {
                    var liveOutletId = await CanteenClaimsHelper.ResolveLiveAssignedOutletIdAsync(_dbContext, User, campusId);
                    var targetOutletId = await _dbContext.CanteenOrders.AsNoTracking()
                        .Where(o => o.OrderId == id && o.CampusId == campusId)
                        .Select(o => (int?)o.OutletId)
                        .FirstOrDefaultAsync();
                    if (!liveOutletId.HasValue || (targetOutletId.HasValue && targetOutletId.Value != liveOutletId.Value))
                    {
                        return StatusCode(403, CanteenApiResponse<string>.ErrorResponse("You are not authorized to update orders for this outlet."));
                    }
                }
                var userName = User.ResolveUserName();
                var updated = await _orderService.UpdateStatusAsync(id, dto, campusId, userName);
                return Ok(CanteenApiResponse<OrderDto>.SuccessResponse(updated, $"Order transitioned to {updated.Status}."));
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

        [HttpPost("{id}/cancel")]
        public async Task<IActionResult> Cancel(string id, [FromBody] CancelOrderDto dto)
        {
            if (!ModelState.IsValid)
            {
                var errors = ModelState.Values.SelectMany(v => v.Errors).Select(e => e.ErrorMessage).ToList();
                return BadRequest(CanteenApiResponse<string>.ErrorResponse("Validation failed.", errors));
            }

            try
            {
                var campusId = User.ResolveCampusId(Request);
                if (User.IsOutletRestrictedRole())
                {
                    var liveOutletId = await CanteenClaimsHelper.ResolveLiveAssignedOutletIdAsync(_dbContext, User, campusId);
                    var targetOutletId = await _dbContext.CanteenOrders.AsNoTracking()
                        .Where(o => o.OrderId == id && o.CampusId == campusId)
                        .Select(o => (int?)o.OutletId)
                        .FirstOrDefaultAsync();
                    if (!liveOutletId.HasValue || (targetOutletId.HasValue && targetOutletId.Value != liveOutletId.Value))
                    {
                        return StatusCode(403, CanteenApiResponse<string>.ErrorResponse("You are not authorized to cancel orders for this outlet."));
                    }
                }
                var userName = User.ResolveUserName();
                var role = User.ResolveUserRole();
                bool isCustomerSelfCancel =
                    !role.Contains("Admin", StringComparison.OrdinalIgnoreCase) &&
                    !role.Contains("Manager", StringComparison.OrdinalIgnoreCase) &&
                    !role.Contains("Cashier", StringComparison.OrdinalIgnoreCase) &&
                    !role.Contains("Chef", StringComparison.OrdinalIgnoreCase) &&
                    !role.Contains("Canteen", StringComparison.OrdinalIgnoreCase);
                if (isCustomerSelfCancel)
                {
                    var currentUserId = User.ResolveUserId();
                    var ownerUserId = await _dbContext.CanteenOrders
                        .AsNoTracking()
                        .Where(o => o.OrderId == id)
                        .Select(o => o.UserId)
                        .FirstOrDefaultAsync();
                    if (currentUserId <= 0 || !ownerUserId.HasValue || ownerUserId.Value != currentUserId)
                    {
                        return StatusCode(403, CanteenApiResponse<string>.ErrorResponse("You can only cancel your own orders."));
                    }
                }
                var updated = await _orderService.CancelOrderAsync(id, dto, campusId, userName, isCustomerSelfCancel);
                return Ok(CanteenApiResponse<OrderDto>.SuccessResponse(updated, "Order cancelled successfully."));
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

        [HttpPost("{id}/refund")]
        [Authorize(Policy = "RequireCanteenAdmin")]
        public async Task<IActionResult> ProcessRefund(string id)
        {
            try
            {
                var campusId = User.ResolveCampusId(Request);
                if (User.IsOutletRestrictedRole())
                {
                    var liveOutletId = await CanteenClaimsHelper.ResolveLiveAssignedOutletIdAsync(_dbContext, User, campusId);
                    if (!liveOutletId.HasValue)
                    {
                        return StatusCode(403, CanteenApiResponse<string>.ErrorResponse("No canteen assigned yet. Please contact an administrator."));
                    }
                }
                var userName = User.ResolveUserName();
                var updated = await _orderService.ProcessRefundAsync(id, campusId, userName);
                return Ok(CanteenApiResponse<OrderDto>.SuccessResponse(updated, $"Refund of \u20B9{updated.TotalAmount} processed successfully."));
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

        [HttpDelete("{id}")]
        [Authorize(Policy = "RequireCanteenAdmin")]
        public async Task<IActionResult> Delete(string id)
        {
            var campusId = User.ResolveCampusId(Request);
            var deleted = await _orderService.DeleteAsync(id, campusId);
            if (!deleted)
            {
                return NotFound(CanteenApiResponse<string>.ErrorResponse($"Order with ID {id} was not found."));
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


