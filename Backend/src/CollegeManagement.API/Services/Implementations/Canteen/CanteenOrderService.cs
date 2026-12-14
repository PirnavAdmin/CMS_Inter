using CollegeManagement.API.DTOs.Canteen.Orders;
using CollegeManagement.API.Helpers.Canteen;
using CollegeManagement.API.Models.Canteen;
using CollegeManagement.API.Models.Canteen;
using CollegeManagement.API.Repositories.Interfaces.Canteen;
using CollegeManagement.API.Repositories.Interfaces.Canteen;
using CollegeManagement.API.Services.Interfaces.Canteen;
using CollegeManagement.API.Services.Interfaces.Canteen;
using CollegeManagement.API.Services.Interfaces.Canteen;
using CollegeManagement.API.Services.Interfaces.Canteen;

namespace CollegeManagement.API.Services.Implementations.Canteen
{
    public class CanteenOrderService : ICanteenOrderService
    {
        private readonly ICanteenOrderRepository _repository;
        private readonly ICanteenMenuRepository _menuRepository;
        private readonly ICanteenAuditService _auditService;
        private readonly ICanteenSettingsService _settingsService;
        private readonly ICanteenNotificationService _notificationService;
        private readonly ICanteenWalletService _walletService;

        private static readonly Dictionary<string, string[]> PermittedNextStates = new()
        {
            ["Placed"] = new[] { "Accepted", "Preparing", "Cancelled" },
            ["Accepted"] = new[] { "Preparing", "Cancelled" },
            ["Preparing"] = new[] { "Ready for Pickup", "Cancelled" },
            ["Ready for Pickup"] = new[] { "Collected", "Completed", "Cancelled" },
            ["Collected"] = Array.Empty<string>(),
            ["Completed"] = Array.Empty<string>(),
            ["Cancelled"] = new[] { "Refunded" },
            ["Refunded"] = Array.Empty<string>()
        };

        public CanteenOrderService(
            ICanteenOrderRepository repository,
            ICanteenMenuRepository menuRepository,
            ICanteenAuditService auditService,
            ICanteenSettingsService settingsService,
            ICanteenNotificationService notificationService,
            ICanteenWalletService walletService)
        {
            _repository = repository;
            _menuRepository = menuRepository;
            _auditService = auditService;
            _settingsService = settingsService;
            _notificationService = notificationService;
            _walletService = walletService;
        }

        public async Task<IEnumerable<OrderDto>> GetAllAsync(int campusId, int? outletId = null, string? status = null, string? searchTerm = null, string? dateFilter = null)
        {
            var orders = await _repository.GetAllAsync(campusId, outletId, status, searchTerm);
            if (!string.IsNullOrWhiteSpace(dateFilter))
            {
                var todayIst = IndianTime.Today;
                if (dateFilter.Equals("today", StringComparison.OrdinalIgnoreCase))
                {
                    orders = orders.Where(o => IndianTime.ToIst(o.OrderDate).Date == todayIst);
                }
                else if (dateFilter.Equals("yesterday", StringComparison.OrdinalIgnoreCase))
                {
                    orders = orders.Where(o => IndianTime.ToIst(o.OrderDate).Date == todayIst.AddDays(-1));
                }
                else if (dateFilter.Equals("last7days", StringComparison.OrdinalIgnoreCase))
                {
                    orders = orders.Where(o => IndianTime.ToIst(o.OrderDate).Date >= todayIst.AddDays(-7));
                }
            }
            return orders.Select(MapToDto).ToList();
        }

        public async Task<IEnumerable<OrderDto>> GetMyOrdersAsync(int userId, int campusId, bool activeOnly = false)
        {
            var orders = await _repository.GetByUserIdAsync(userId, campusId, activeOnly);
            return orders.Select(MapToDto).ToList();
        }

        public async Task<OrderDto?> GetByIdAsync(string id, int campusId)
        {
            var order = await _repository.GetByIdAsync(id, campusId);
            return order == null ? null : MapToDto(order);
        }

        public async Task<OrderDto> CreateAsync(CreateOrderDto dto, int campusId, string performedBy)
        {
            var now = DateTime.UtcNow;
            var orderId = $"ORD-{now:yyyy}-{Random.Shared.Next(1000, 9999)}";
            var token = await _repository.GenerateNextDailyTokenAsync(dto.OutletId, IndianTime.Today);

            decimal subtotal = 0;
            var orderItems = new List<CanteenOrderItem>();
            string outletName = "Main Canteen";
            var pendingCapacityDeductions = new List<(int MenuItemId, int Quantity)>();

            foreach (var itemDto in dto.Items)
            {
                var menuItem = await _menuRepository.GetByIdAsync(itemDto.MenuItemId, campusId);
                if (menuItem == null)
                {
                    throw new KeyNotFoundException($"Menu item {itemDto.MenuItemId} not found.");
                }

                if (menuItem.Outlet != null && !string.IsNullOrWhiteSpace(menuItem.Outlet.Name))
                {
                    outletName = menuItem.Outlet.Name;
                }

                if (string.Equals(menuItem.Availability, "Unavailable", StringComparison.OrdinalIgnoreCase))
                {
                    throw new InvalidOperationException($"Cannot order '{menuItem.Name}'. It is currently Unavailable.");
                }

                if (menuItem.RemainingCapacity <= 0)
                {
                    throw new InvalidOperationException($"Cannot order '{menuItem.Name}'. It is currently Sold Out (0 left).");
                }

                if (menuItem.RemainingCapacity < itemDto.Quantity)
                {
                    throw new InvalidOperationException($"Only {menuItem.RemainingCapacity} of '{menuItem.Name}' left today. Please reduce quantity to {menuItem.RemainingCapacity} or less.");
                }

                decimal unitPrice = menuItem.Price;
                if (!string.IsNullOrWhiteSpace(itemDto.VariantName))
                {
                    var variant = menuItem.Variants.FirstOrDefault(v => v.Name.Equals(itemDto.VariantName, StringComparison.OrdinalIgnoreCase));
                    if (variant != null) unitPrice = variant.Price;
                }
                if (menuItem.DiscountPercent > 0)
                {
                    unitPrice = Math.Round(unitPrice * (1 - (menuItem.DiscountPercent / 100m)), 2);
                }

                decimal itemTotal = unitPrice * itemDto.Quantity;
                subtotal += itemTotal;

                orderItems.Add(new CanteenOrderItem
                {
                    OrderId = orderId,
                    MenuItemId = menuItem.MenuItemId,
                    ItemName = menuItem.Name,
                    VariantName = itemDto.VariantName,
                    UnitPrice = unitPrice,
                    Quantity = itemDto.Quantity,
                    TotalPrice = itemTotal
                });

                pendingCapacityDeductions.Add((menuItem.MenuItemId, itemDto.Quantity));
            }

            var settings = await _settingsService.GetSettingsAsync(campusId);
            decimal gstPercent = settings?.OrderRules?.GstPercent ?? settings?.Payments?.GstPercent ?? 5.0m;
            decimal packagingFee = 0m;
            bool packagingEnabled = settings?.OrderRules?.EnablePackagingFee ?? true;
            if (packagingEnabled)
            {
                decimal configuredFee = settings?.OrderRules?.PackagingFee ?? 5.0m;
                if (dto.PackagingFee.HasValue)
                {
                    packagingFee = dto.PackagingFee.Value;
                }
                else
                {
                    packagingFee = subtotal > 200 || subtotal == 0 ? 0 : configuredFee;
                }
            }

            decimal taxAmount = Math.Round(subtotal * (gstPercent / 100m), 2);
            decimal totalAmount = subtotal + taxAmount + packagingFee;

            bool isWalletPayment = !string.IsNullOrWhiteSpace(dto.PaymentMethod) &&
                                   dto.PaymentMethod.Contains("Wallet", StringComparison.OrdinalIgnoreCase);

            // Pre-check wallet balance before deducting menu stock so insufficient balance leaves capacity untouched
            if (isWalletPayment)
            {
                if (!dto.UserId.HasValue || dto.UserId.Value <= 0)
                {
                    throw new InvalidOperationException("Authenticated user identity is required to pay using Campus Wallet.");
                }
                await _walletService.EnsureSufficientBalanceForOrderAsync(dto.UserId.Value, campusId, 1, totalAmount);
            }

            foreach (var (menuItemId, quantity) in pendingCapacityDeductions)
            {
                // Deduct menu remaining capacity atomically via Stored Procedure
                await _menuRepository.DeductCapacityAsync(menuItemId, quantity);
            }

            bool isCashierOrAdmin = string.Equals(dto.CustomerRole, "Admin", StringComparison.OrdinalIgnoreCase) ||
                                    string.Equals(dto.CustomerRole, "Cashier", StringComparison.OrdinalIgnoreCase) ||
                                    string.Equals(dto.CustomerRole, "Staff", StringComparison.OrdinalIgnoreCase) ||
                                    string.Equals(dto.Status, "Accepted", StringComparison.OrdinalIgnoreCase);

            bool isCash = !string.IsNullOrWhiteSpace(dto.PaymentMethod) &&
                          (dto.PaymentMethod.Contains("Cash", StringComparison.OrdinalIgnoreCase) ||
                           dto.PaymentMethod.Contains("Counter", StringComparison.OrdinalIgnoreCase));

            bool isUpiPendingVerification = !isCashierOrAdmin &&
                                            !string.IsNullOrWhiteSpace(dto.PaymentMethod) &&
                                            (dto.PaymentMethod.Contains("UPI", StringComparison.OrdinalIgnoreCase) ||
                                             dto.PaymentMethod.Contains("QR", StringComparison.OrdinalIgnoreCase)) &&
                                            (string.Equals(dto.PaymentStatus, "Pending Verification", StringComparison.OrdinalIgnoreCase) ||
                                             string.Equals(dto.PaymentStatus, "Pending", StringComparison.OrdinalIgnoreCase) ||
                                             dto.PaymentMethod.Contains("Pending", StringComparison.OrdinalIgnoreCase) ||
                                             !string.IsNullOrWhiteSpace(dto.PaymentReference) ||
                                             !string.IsNullOrWhiteSpace(dto.PaymentScreenshot));

            string initialOrderStatus = isCashierOrAdmin ? "Accepted" : (dto.Status ?? "Placed");

            string initialPaymentStatus;
            DateTime? paidAt;
            if (isCashierOrAdmin)
            {
                initialPaymentStatus = "Paid";
                paidAt = now;
            }
            else if (isCash)
            {
                initialPaymentStatus = "Pending";
                paidAt = null;
            }
            else if (isUpiPendingVerification)
            {
                initialPaymentStatus = "Pending Verification";
                paidAt = null;
            }
            else
            {
                initialPaymentStatus = dto.PaymentStatus ?? "Paid";
                paidAt = now;
            }

            string uniqueTokenPart = $"{token}-{now:yyyyMMdd}-{Guid.NewGuid().ToString("N")[..6].ToUpper()}";
            string initialTxnId;

            bool isGenericPendingTxn = !string.IsNullOrWhiteSpace(dto.TransactionId) &&
                                       (dto.TransactionId.StartsWith("PENDING-", StringComparison.OrdinalIgnoreCase) ||
                                        dto.TransactionId.Contains("COLLECTION", StringComparison.OrdinalIgnoreCase) ||
                                        dto.TransactionId.Contains("COUNTER", StringComparison.OrdinalIgnoreCase));

            if (!string.IsNullOrWhiteSpace(dto.TransactionId) && !isGenericPendingTxn)
            {
                initialTxnId = dto.TransactionId.Trim();
                if (initialTxnId.Length > 60) initialTxnId = initialTxnId[..60];
            }
            else if (!string.IsNullOrWhiteSpace(dto.PaymentReference))
            {
                var cleanRef = dto.PaymentReference.Trim();
                initialTxnId = cleanRef.StartsWith("UTR-", StringComparison.OrdinalIgnoreCase)
                    ? cleanRef
                    : $"UTR-{cleanRef}";
                if (initialTxnId.Length > 60) initialTxnId = initialTxnId[..60];
            }
            else if (isCash)
            {
                initialTxnId = $"CASH-{uniqueTokenPart}";
            }
            else if (isCashierOrAdmin)
            {
                initialTxnId = $"TXN-POS-{uniqueTokenPart}";
            }
            else if (isUpiPendingVerification)
            {
                initialTxnId = $"PENDING-UPI-{uniqueTokenPart}";
            }
            else
            {
                initialTxnId = $"TXN-{Guid.NewGuid().ToString("N")[..12].ToUpper()}";
            }

            if (!isCashierOrAdmin &&
                !string.IsNullOrWhiteSpace(dto.PaymentMethod) &&
                dto.PaymentMethod.Contains("UPI", StringComparison.OrdinalIgnoreCase))
            {
                var utrDigits = new string((dto.PaymentReference ?? string.Empty).Where(char.IsDigit).ToArray());
                if (utrDigits.Length != 12)
                {
                    throw new InvalidOperationException("A valid 12-digit UPI Reference Number (UTR) is required for UPI payments.");
                }
            }

            var orderNotes = dto.Notes?.Trim();
            if (!string.IsNullOrWhiteSpace(dto.PaymentReference) && (orderNotes == null || !orderNotes.Contains(dto.PaymentReference)))
            {
                orderNotes = string.IsNullOrWhiteSpace(orderNotes)
                    ? $"[UTR: {dto.PaymentReference}]"
                    : $"{orderNotes} [UTR: {dto.PaymentReference}]";
            }
            if (!string.IsNullOrWhiteSpace(dto.PaymentScreenshot))
            {
                var proofValue = dto.PaymentScreenshot.StartsWith("data:", StringComparison.OrdinalIgnoreCase)
                    ? "attached-receipt"
                    : dto.PaymentScreenshot.Trim();
                if (orderNotes == null || !orderNotes.Contains(proofValue))
                {
                    orderNotes = string.IsNullOrWhiteSpace(orderNotes)
                        ? $"[Proof: {proofValue}]"
                        : $"{orderNotes} [Proof: {proofValue}]";
                }
            }
            if (!string.IsNullOrWhiteSpace(orderNotes) && orderNotes.Length > 490)
            {
                orderNotes = orderNotes[..490];
            }

            var timelineNote = isCashierOrAdmin
                ? "CanteenOrder placed at counter POS"
                : (string.IsNullOrWhiteSpace(orderNotes)
                    ? (isCash ? "CanteenOrder placed with Pay at Counter (Cash Pending)" : (isUpiPendingVerification ? $"CanteenOrder placed (UPI payment pending verification - {initialTxnId})" : "CanteenOrder placed via portal"))
                    : $"CanteenOrder placed via portal [Notes: {orderNotes}]");
            if (timelineNote.Length > 490)
            {
                timelineNote = timelineNote[..490];
            }

            var initialTimeline = new List<CanteenOrderTimeline>
            {
                new()
                {
                    OrderId = orderId,
                    Status = "Placed",
                    Note = timelineNote,
                    Timestamp = now
                }
            };

            if (isCashierOrAdmin)
            {
                initialTimeline.Add(new CanteenOrderTimeline
                {
                    OrderId = orderId,
                    Status = "Accepted",
                    Note = $"CanteenOrder accepted automatically by {dto.CustomerRole}",
                    Timestamp = now.AddSeconds(1)
                });
            }

            var order = new CanteenOrder
            {
                OrderId = orderId,
                CampusId = campusId,
                OutletId = dto.OutletId,
                UserId = dto.UserId > 0 ? dto.UserId : null,
                Token = token,
                CustomerName = dto.CustomerName.Trim(),
                CustomerRole = dto.CustomerRole,
                RollNo = dto.RollNo,
                Department = dto.Department,
                CustomerPhone = dto.Phone,
                CustomerEmail = dto.Email,
                Notes = orderNotes,
                Subtotal = subtotal,
                TaxAmount = taxAmount,
                PackagingFee = packagingFee,
                TotalAmount = totalAmount,
                Status = initialOrderStatus,
                OrderDate = now,
                Items = orderItems,
                Timeline = initialTimeline,
                Payments = new List<CanteenPaymentTransaction>
                {
                    new()
                    {
                        TransactionId = initialTxnId,
                        OrderId = orderId,
                        Method = dto.PaymentMethod,
                        Status = initialPaymentStatus,
                        Amount = totalAmount,
                        PaidAt = paidAt
                    }
                }
            };

            var created = await _repository.CreateAsync(order);

            if (isWalletPayment && dto.UserId.HasValue && dto.UserId.Value > 0)
            {
                var itemsSummary = string.Join(", ", orderItems.Select(i => i.Quantity > 1 ? $"{i.ItemName} x{i.Quantity}" : i.ItemName));
                var walletUsedFor = $"Order #{orderId} ({outletName}): {itemsSummary}";
                try
                {
                    var walletTxn = await _walletService.DebitForOrderAsync(
                        dto.UserId.Value,
                        campusId,
                        1,
                        orderId,
                        totalAmount,
                        walletUsedFor,
                        dto.CustomerName.Trim());

                    var walletPayment = created.Payments?.FirstOrDefault();
                    if (walletPayment != null && !string.IsNullOrWhiteSpace(walletTxn.TransactionCode))
                    {
                        walletPayment.TransactionId = walletTxn.TransactionCode;
                        await _repository.UpdatePaymentTransactionAsync(walletPayment);
                    }
                }
                catch
                {
                    // Roll back newly created order & menu capacity if atomic wallet debit fails
                    try { await _repository.DeleteAsync(created.OrderId, campusId); } catch { }
                    foreach (var (menuItemId, quantity) in pendingCapacityDeductions)
                    {
                        try { await _menuRepository.RestoreCapacityAsync(menuItemId, quantity); } catch { }
                    }
                    throw;
                }
            }

            try
            {
                await _auditService.LogActionAsync(
                    campusId,
                    null,
                    performedBy,
                    "CREATE_ORDER",
                    "CanteenOrder",
                    created.OrderId,
                    $"CanteenOrder {created.OrderId} placed with token {created.Token}. Total: {created.TotalAmount}."
                );
            }
            catch
            {
                // Non-blocking audit failure
            }

            created.Outlet = new CanteenOutlet
            {
                OutletId = dto.OutletId,
                Name = outletName
            };

            // Dispatch Notifications to User and Cashier
            try
            {
                // 1. Notify Customer (User)
                if (created.UserId.HasValue && created.UserId.Value > 0)
                {
                    await _notificationService.NotifyUserAsync(
                        created.UserId.Value,
                        "CanteenOrder Placed Successfully",
                        $"Your order #{created.OrderId} has been placed at {outletName}. Token: T-{created.Token}",
                        "CanteenOrder",
                        "Success",
                        "/student-dashboard/canteen/orders",
                        created.OrderId,
                        "CanteenOrder",
                        campusId
                    );
                }

                // 2. Notify Cashier at the outlet
                await _notificationService.NotifyOutletAsync(
                    created.OutletId,
                    null,
                    "New Order Received",
                    $"Order #{created.OrderId} placed by {created.CustomerName}. Token T-{created.Token}. Total: \u20B9{created.TotalAmount:F2}.",
                    "CanteenOrder",
                    "Info",
                    "/cashier-dashboard/orders",
                    created.OrderId,
                    "CanteenOrder",
                    campusId
                );
            }
            catch { }

            return MapToDto(created);
        }

        public async Task<OrderDto> UpdateStatusAsync(string id, UpdateOrderStatusDto dto, int campusId, string performedBy)
        {
            var order = await _repository.GetByIdAsync(id, campusId);
            if (order == null)
            {
                throw new KeyNotFoundException($"CanteenOrder with ID {id} was not found.");
            }

            var targetStatus = dto.Status.Equals("Completed", StringComparison.OrdinalIgnoreCase) ? "Collected" : dto.Status;
            var allowed = PermittedNextStates.GetValueOrDefault(order.Status, Array.Empty<string>());
            if (!allowed.Contains(dto.Status) && !allowed.Contains(targetStatus))
            {
                throw new InvalidOperationException($"Invalid status transition from '{order.Status}' to '{dto.Status}'. Permitted next states: {string.Join(", ", allowed)}.");
            }

            order.Status = targetStatus;
            var now = DateTime.UtcNow;

            order.Timeline.Add(new CanteenOrderTimeline
            {
                OrderId = order.OrderId,
                Status = targetStatus,
                Note = dto.Note ?? $"CanteenOrder transitioned to {targetStatus}",
                Timestamp = now
            });

            var updated = await _repository.UpdateAsync(order);

            // Settle Pending Cash payment ONLY when order is Delivered (Collected or Completed)
            // Settle Pending UPI verification when order is Accepted, Collected, or Completed
            if (order.Payments != null)
            {
                var pendingPayment = order.Payments.FirstOrDefault(p =>
                    p.Status.Equals("Pending", StringComparison.OrdinalIgnoreCase) ||
                    p.Status.Equals("Pending Verification", StringComparison.OrdinalIgnoreCase));

                if (pendingPayment != null)
                {
                    bool isCashPayment = !string.IsNullOrEmpty(pendingPayment.Method) &&
                                         pendingPayment.Method.Contains("Cash", StringComparison.OrdinalIgnoreCase);

                    bool shouldSettle = isCashPayment
                        ? (targetStatus.Equals("Collected", StringComparison.OrdinalIgnoreCase) ||
                           targetStatus.Equals("Completed", StringComparison.OrdinalIgnoreCase))
                        : (targetStatus.Equals("Accepted", StringComparison.OrdinalIgnoreCase) ||
                           targetStatus.Equals("Collected", StringComparison.OrdinalIgnoreCase) ||
                           targetStatus.Equals("Completed", StringComparison.OrdinalIgnoreCase));

                    if (shouldSettle)
                    {
                        pendingPayment.Status = "Paid";
                        pendingPayment.PaidAt = now;
                        if (string.IsNullOrEmpty(pendingPayment.TransactionId) || pendingPayment.TransactionId.StartsWith("PENDING-"))
                        {
                            pendingPayment.TransactionId = isCashPayment
                                ? $"CASH-{order.Token}-{now:HHmmss}"
                                : $"UPI-{order.Token}-{now:HHmmss}";
                        }

                        await _repository.UpdatePaymentTransactionAsync(pendingPayment);
                    }
                }
                updated.Payments = order.Payments;
            }

            // If transitioned to Cancelled via status update, settle pending payments / refund non-cash to wallet & restore menu capacity
            if (targetStatus.Equals("Cancelled", StringComparison.OrdinalIgnoreCase))
            {
                updated = await SettleCancellationPaymentsAndRefundAsync(
                    order,
                    campusId,
                    string.IsNullOrWhiteSpace(dto.Note) ? "Cancelled by canteen" : dto.Note,
                    performedBy,
                    now) ?? updated;

                if (order.Items != null)
                {
                    foreach (var item in order.Items)
                    {
                        await _menuRepository.RestoreCapacityAsync(item.MenuItemId, item.Quantity);
                    }
                }
            }

            await _auditService.LogActionAsync(
                campusId,
                null,
                performedBy,
                "UPDATE_ORDER_STATUS",
                "CanteenOrder",
                updated.OrderId,
                $"CanteenOrder status transitioned from '{order.Status}' to '{dto.Status}'."
            );

            // Dispatch CanteenOrder Status Update Notifications
            try
            {
                string outletName = order.Outlet?.Name ?? "Main Canteen";

                if (targetStatus == "Accepted")
                {
                    // 1. Chef / Kitchen Staff at outlet
                    await _notificationService.NotifyOutletAsync(
                        order.OutletId,
                        "Staff",
                        "New Order Accepted \u2013 Start Preparation",
                        $"Order #{order.OrderId} (Token T-{order.Token}) has been accepted. Begin preparation.",
                        "CanteenOrder", "Info", "/canteen-staff-dashboard/kitchen", order.OrderId, "CanteenOrder", campusId);

                    // 2. Customer
                    if (order.UserId.HasValue && order.UserId.Value > 0)
                    {
                        await _notificationService.NotifyUserAsync(
                            order.UserId.Value,
                            "Order Accepted",
                            $"Your order #{order.OrderId} (Token T-{order.Token}) has been accepted at {outletName}. Preparation starting soon!",
                            "CanteenOrder", "Info", "/student-dashboard/canteen/orders", order.OrderId, "CanteenOrder", campusId);
                    }
                }
                else if (targetStatus == "Preparing")
                {
                    // 1. Customer
                    if (order.UserId.HasValue && order.UserId.Value > 0)
                    {
                        await _notificationService.NotifyUserAsync(
                            order.UserId.Value,
                            "Your Order is Being Prepared \uD83C\uDF73",
                            $"Kitchen is currently preparing your order #{order.OrderId} (Token T-{order.Token}) at {outletName}.",
                            "CanteenOrder", "Info", "/student-dashboard/canteen/orders", order.OrderId, "CanteenOrder", campusId);
                    }

                    // 2. Cashier at outlet
                    await _notificationService.NotifyOutletAsync(
                        order.OutletId,
                        "Cashier",
                        "Order In Preparation",
                        $"Order #{order.OrderId} (Token T-{order.Token}) is being prepared by kitchen.",
                        "CanteenOrder", "Info", "/cashier-dashboard/orders", order.OrderId, "CanteenOrder", campusId);
                }
                else if (targetStatus == "Ready for Pickup")
                {
                    // 1. Customer
                    if (order.UserId.HasValue && order.UserId.Value > 0)
                    {
                        await _notificationService.NotifyUserAsync(
                            order.UserId.Value,
                            "Your Order is Ready! \uD83C\uDF89",
                            $"Your order is ready, grab your meal at {outletName}! Token: T-{order.Token}.",
                            "CanteenOrder", "Success", "/student-dashboard/canteen/orders", order.OrderId, "CanteenOrder", campusId);
                    }

                    // 2. Cashier at outlet
                    await _notificationService.NotifyOutletAsync(
                        order.OutletId,
                        "Cashier",
                        "CanteenOrder Ready for Pickup",
                        $"Token T-{order.Token} (#{order.OrderId}) is ready for pickup at {outletName}.",
                        "CanteenOrder", "Success", "/cashier-dashboard/orders", order.OrderId, "CanteenOrder", campusId);
                }
                else if (targetStatus == "Collected" || targetStatus == "Completed")
                {
                    // 1. Customer
                    if (order.UserId.HasValue && order.UserId.Value > 0)
                    {
                        await _notificationService.NotifyUserAsync(
                            order.UserId.Value,
                            "CanteenOrder Collected",
                            $"Your order #{order.OrderId} has been picked up. Enjoy your meal!",
                            "CanteenOrder", "Info", "/student-dashboard/canteen/orders", order.OrderId, "CanteenOrder", campusId);
                    }

                    // 2. Admin
                    await _notificationService.NotifyAdminsAsync(
                        campusId,
                        "CanteenOrder Completed & Collected",
                        $"CanteenOrder #{order.OrderId} (Token T-{order.Token}) reached the customer at {outletName}.",
                        "CanteenOrder", "Success", "/admin-dashboard/canteen/orders", order.OrderId, "CanteenOrder");
                }
                else if (targetStatus == "Cancelled")
                {
                    if (order.UserId.HasValue && order.UserId.Value > 0)
                    {
                        await _notificationService.NotifyUserAsync(
                            order.UserId.Value,
                            "CanteenOrder Cancelled",
                            $"Your order #{order.OrderId} has been cancelled. {(string.IsNullOrEmpty(dto.Note) ? "" : "Reason: " + dto.Note)}",
                            "CanteenOrder", "Danger", "/student-dashboard/canteen/orders", order.OrderId, "CanteenOrder", campusId);
                    }
                    await _notificationService.NotifyOutletAsync(
                        order.OutletId,
                        "Staff",
                        "CanteenOrder Cancelled",
                        $"CanteenOrder #{order.OrderId} has been cancelled.",
                        "CanteenOrder", "Warning", "/canteen-staff-dashboard/board", order.OrderId, "CanteenOrder", campusId);
                }
            }
            catch { }

            return MapToDto(updated);
        }

        public async Task<OrderDto> CancelOrderAsync(string id, CancelOrderDto dto, int campusId, string performedBy, bool isCustomerSelfCancel = false)
        {
            var order = await _repository.GetByIdAsync(id, campusId);
            if (order == null)
            {
                throw new KeyNotFoundException($"CanteenOrder with ID {id} was not found.");
            }

            if (order.Status is "Collected" or "Completed")
            {
                throw new InvalidOperationException("Completed/Collected orders cannot be cancelled.");
            }

            if (order.Status is "Cancelled" or "Refunded")
            {
                throw new InvalidOperationException($"Order #{order.OrderId} is already {order.Status}.");
            }

            if (isCustomerSelfCancel && order.Status is "Preparing" or "Ready for Pickup" or "Ready")
            {
                throw new InvalidOperationException("Kitchen preparation has already started. Orders in Preparing or Ready for Pickup status cannot be cancelled.");
            }

            order.Status = "Cancelled";
            order.CancellationReason = dto.Reason;
            var now = DateTime.UtcNow;

            order.Timeline.Add(new CanteenOrderTimeline
            {
                OrderId = order.OrderId,
                Status = "Cancelled",
                Note = $"Cancelled: {dto.Reason}",
                Timestamp = now
            });

            var updated = await _repository.UpdateAsync(order);

            // Void pending payments or credit paid non-cash payments (Wallet / UPI / Card) back to Campus Wallet
            updated = await SettleCancellationPaymentsAndRefundAsync(order, campusId, dto.Reason, performedBy, now) ?? updated;

            // Restore menu remaining capacity for cancelled items atomically via Stored Procedure
            if (order.Items != null)
            {
                foreach (var item in order.Items)
                {
                    await _menuRepository.RestoreCapacityAsync(item.MenuItemId, item.Quantity);
                }
            }

            await _auditService.LogActionAsync(
                campusId,
                null,
                performedBy,
                "CANCEL_ORDER",
                "CanteenOrder",
                updated.OrderId,
                $"CanteenOrder cancelled. Reason: {dto.Reason}."
            );

            // Dispatch Cancellation Notifications
            try
            {
                if (order.UserId.HasValue && order.UserId.Value > 0)
                {
                    await _notificationService.NotifyUserAsync(
                        order.UserId.Value,
                        "CanteenOrder Cancelled",
                        $"Your order #{order.OrderId} was cancelled. Reason: {dto.Reason}",
                        "CanteenOrder", "Danger", "/student-dashboard/canteen/orders", order.OrderId, "CanteenOrder", campusId);
                }
                await _notificationService.NotifyOutletAsync(
                    order.OutletId,
                    "Staff",
                    "CanteenOrder Cancelled",
                    $"CanteenOrder #{order.OrderId} was cancelled. Reason: {dto.Reason}",
                    "CanteenOrder", "Warning", "/staff/board", order.OrderId, "CanteenOrder", campusId);
            }
            catch { }

            return MapToDto(updated);
        }

        public async Task<OrderDto> ProcessRefundAsync(string id, int campusId, string performedBy)
        {
            var order = await _repository.GetByIdAsync(id, campusId);
            if (order == null)
            {
                throw new KeyNotFoundException($"CanteenOrder with ID {id} was not found.");
            }

            if (order.Status != "Cancelled")
            {
                throw new InvalidOperationException("Only cancelled orders can be processed for refund.");
            }

            order.Status = "Refunded";
            var now = DateTime.UtcNow;

            var payment = order.Payments.FirstOrDefault();
            if (payment != null)
            {
                if (!IsCashPaymentMethod(payment.Method) &&
                    !payment.Status.Equals("Refunded", StringComparison.OrdinalIgnoreCase) &&
                    order.UserId.HasValue && order.UserId.Value > 0)
                {
                    await _walletService.RefundOrderToWalletAsync(
                        order.UserId.Value,
                        campusId,
                        1,
                        order.OrderId,
                        order.TotalAmount,
                        $"{order.CancellationReason ?? "Canteen order refund"} (Refunded from {payment.Method})",
                        performedBy);
                }
                payment.Status = "Refunded";
                await _repository.UpdatePaymentTransactionAsync(payment);
            }

            order.Timeline.Add(new CanteenOrderTimeline
            {
                OrderId = order.OrderId,
                Status = "Refunded",
                Note = payment != null && !IsCashPaymentMethod(payment.Method)
                    ? $"₹{order.TotalAmount:F2} ({payment.Method}) refunded to Campus Wallet."
                    : $"Refund of \u20B9{order.TotalAmount} processed successfully.",
                Timestamp = now
            });

            var updated = await _repository.UpdateAsync(order);
            updated.Payments = order.Payments;

            await _auditService.LogActionAsync(
                campusId,
                null,
                performedBy,
                "REFUND_ORDER",
                "CanteenOrder",
                updated.OrderId,
                $"Refund settled for amount \u20B9{updated.TotalAmount}."
            );

            return MapToDto(updated);
        }

        private static bool IsCashPaymentMethod(string? method)
            => !string.IsNullOrWhiteSpace(method) && method.Contains("Cash", StringComparison.OrdinalIgnoreCase);

        private async Task<CanteenOrder?> SettleCancellationPaymentsAndRefundAsync(
            CanteenOrder order,
            int campusId,
            string reason,
            string performedBy,
            DateTime now)
        {
            if (order.Payments == null || order.Payments.Count == 0)
            {
                return null;
            }

            CanteenOrder? updated = null;

            foreach (var pendingPayment in order.Payments.Where(p =>
                p.Status.Equals("Pending", StringComparison.OrdinalIgnoreCase) ||
                p.Status.Equals("Pending Verification", StringComparison.OrdinalIgnoreCase)))
            {
                pendingPayment.Status = "Cancelled";
                await _repository.UpdatePaymentTransactionAsync(pendingPayment);
            }

            var paidNonCashPayment = order.Payments.FirstOrDefault(p =>
                p.Status.Equals("Paid", StringComparison.OrdinalIgnoreCase) &&
                !IsCashPaymentMethod(p.Method));

            if (paidNonCashPayment != null && order.UserId.HasValue && order.UserId.Value > 0)
            {
                await _walletService.RefundOrderToWalletAsync(
                    order.UserId.Value,
                    campusId,
                    1,
                    order.OrderId,
                    order.TotalAmount,
                    $"{reason} (Refunded from {paidNonCashPayment.Method})",
                    performedBy);

                paidNonCashPayment.Status = "Refunded";
                await _repository.UpdatePaymentTransactionAsync(paidNonCashPayment);
                order.Status = "Refunded";
                order.Timeline.Add(new CanteenOrderTimeline
                {
                    OrderId = order.OrderId,
                    Status = "Refunded",
                    Note = $"₹{order.TotalAmount:F2} ({paidNonCashPayment.Method}) credited to Campus Wallet on order cancellation.",
                    Timestamp = now
                });
                updated = await _repository.UpdateAsync(order);
            }

            if (updated != null)
            {
                updated.Payments = order.Payments;
            }

            return updated;
        }

        public async Task<bool> DeleteAsync(string id, int campusId)
        {
            var order = await _repository.GetByIdAsync(id, campusId);
            if (order == null) return false;

            // Restore capacity if order was active
            if (order.Status != "Cancelled" && order.Status != "Collected" && order.Status != "Completed" && order.Items != null)
            {
                foreach (var item in order.Items)
                {
                    try { await _menuRepository.RestoreCapacityAsync(item.MenuItemId, item.Quantity); } catch { }
                }
            }

            return await _repository.DeleteAsync(id, campusId);
        }

        public async Task<int> DeleteTestOrdersAsync(int campusId)
        {
            var testOrderIds = new[]
            {
                "ORD-2026-3125",
                "ORD-2026-4631",
                "ORD-2026-2743",
                "ORD-2026-4291",
                "ORD-2026-7142",
                "ORD-2026-8399",
                "ORD-2026-6972",
                "ORD-2026-6343",
                "ORD-2026-7469",
                "ORD-2026-5951"
            };

            int count = 0;
            foreach (var id in testOrderIds)
            {
                if (await DeleteAsync(id, campusId))
                {
                    count++;
                }
            }
            return count;
        }

        private static OrderDto MapToDto(CanteenOrder o)
        {
            var payment = o.Payments.FirstOrDefault();
            string? specialNotes = !string.IsNullOrWhiteSpace(o.Notes)
                ? o.Notes
                : (o.Timeline?.FirstOrDefault(t => t.Note != null && t.Note.Contains("[Notes:"))?.Note is string noteStr
                    ? noteStr.Substring(noteStr.IndexOf("[Notes:") + 7).TrimEnd(']').Trim()
                    : null);

            return new OrderDto
            {
                Id = o.OrderId,
                Token = o.Token,
                OutletId = o.OutletId,
                OutletName = o.Outlet?.Name ?? string.Empty,
                Customer = new CustomerSummaryDto
                {
                    UserId = o.UserId,
                    Name = o.CustomerName,
                    Role = o.CustomerRole,
                    RollNo = o.RollNo,
                    Department = o.Department,
                    Phone = o.CustomerPhone,
                    Email = o.CustomerEmail
                },
                Items = o.Items.Select(i => new OrderItemDto
                {
                    Id = i.OrderItemId,
                    MenuItemId = i.MenuItemId,
                    Name = i.ItemName,
                    Variant = i.VariantName,
                    Price = i.UnitPrice,
                    Quantity = i.Quantity,
                    Total = i.TotalPrice
                }).ToList(),
                Subtotal = o.Subtotal,
                TaxAmount = o.TaxAmount,
                PackagingFee = o.PackagingFee,
                TotalAmount = o.TotalAmount,
                OrderDate = o.OrderDate,
                Status = o.Status,
                CancellationReason = o.CancellationReason,
                Notes = specialNotes,
                Payment = new PaymentSummaryDto
                {
                    Method = payment?.Method ?? "Counter Cash",
                    Status = payment?.Status ?? (payment?.Method?.Contains("Cash", StringComparison.OrdinalIgnoreCase) == true ? "Pending" : "Paid"),
                    TransactionId = payment?.TransactionId,
                    PaidAt = payment?.PaidAt,
                    PaymentScreenshot = (specialNotes != null && specialNotes.Contains("[Proof:"))
                        ? specialNotes.Substring(specialNotes.IndexOf("[Proof:") + 7).Split(']')[0].Trim()
                        : null
                },
                Timeline = o.Timeline.Select(t => new TimelineEntryDto
                {
                    Status = t.Status,
                    Timestamp = IndianTime.ToIst(t.Timestamp).ToString("hh:mm tt"),
                    Note = t.Note
                }).ToList()
            };
        }
    }
}

