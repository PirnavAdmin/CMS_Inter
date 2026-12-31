import React, { useState, useMemo, useEffect, useRef } from 'react';
import { useLiveModuleSync } from '@/hooks/useLiveModuleSync.js';
import { RefreshCw, UtensilsCrossed, Clock, Printer, ShoppingBag, History } from 'lucide-react';
import { PageHeader } from '../../../../components/common/PageHeader';
import { Button } from '../../../../components/common/Button';
import { Pagination } from '../../../../components/common/Pagination';
import { useOrders } from '../hooks/useOrders';
import { OrderFilters } from '../components/OrderFilters';
import { OrderTable } from '../components/OrderTable';
import { OrderDetailsModal } from '../components/OrderDetailsModal';
import { CancelOrderModal } from '../components/CancelOrderModal';
import { OrderReceiptModal } from '../components/OrderReceiptModal';
import { OrdersA4SheetModal } from '../components/OrdersA4SheetModal';
import { PlaceOrderCatalog } from '../components/PlaceOrderCatalog';
import { useCanteens } from '../../outlets/hooks/useCanteens';
import { useAuth } from '../../../../app/providers/AuthProvider';
import { useAcademicContext } from '@/context/AcademicContext.jsx';
import { orderService } from '../services/orderService';
import { paymentService } from '../../../../services/paymentService';
import { isSameIstDate, isYesterdayIST, isWithinDaysIST, getIstDateString } from '../../../../utils/formatters';
import { ORDER_STATUS, ORDER_LIFECYCLE_NEXT_STEPS } from '../../../../constants/appConstants';
import { subscribeToOrderSync } from '../../../../utils/orderSync';

export const OrderListPage = ({ cashierMode = false }) => {
  const { user } = useAuth();
  const { selectedAcademicYear } = useAcademicContext?.() || {};
  const {
    selectedOutlet: globalOutlet,
    setSelectedOutlet: setGlobalOutlet,
    myAssignedOutlet,
    myAssignedOutletLoaded,
  } = useCanteens();

  const assignedOutletId = myAssignedOutletLoaded
    ? (myAssignedOutlet?.outletId ?? myAssignedOutlet?.id ?? null)
    : (user?.outletId ?? user?.assignedOutletId ?? user?.canteenOutletId ?? user?.assignedOutlet?.outletId ?? user?.assignedOutlet?.id ?? null);

  const activeOutletId = cashierMode
    ? (assignedOutletId ? String(assignedOutletId) : 'NONE')
    : (globalOutlet || 'ALL');
  const academicYearId = selectedAcademicYear?.id ?? selectedAcademicYear?.academicYearId ?? null;

  const {
    orders,
    loading,
    updateOrderStatus,
    cancelOrder,
    processRefund,
    refreshOrders
  } = useOrders({
    localDemoMode: cashierMode,
    outletId: activeOutletId,
    academicYearId,
    enabled: !cashierMode || Boolean(assignedOutletId),
  });

  const activeQueueStatuses = useMemo(
    () => cashierMode
      ? [ORDER_STATUS.ACCEPTED, ORDER_STATUS.PREPARING, ORDER_STATUS.READY_FOR_PICKUP]
      : [ORDER_STATUS.PLACED, ORDER_STATUS.ACCEPTED, ORDER_STATUS.PREPARING, ORDER_STATUS.READY_FOR_PICKUP],
    [cashierMode]
  );
  const activeQueueSet = useMemo(
    () => new Set(
      (cashierMode
        ? [ORDER_STATUS.ACCEPTED, ORDER_STATUS.PREPARING, ORDER_STATUS.READY_FOR_PICKUP, 'Ready']
        : [ORDER_STATUS.PLACED, ORDER_STATUS.ACCEPTED, ORDER_STATUS.PREPARING, ORDER_STATUS.READY_FOR_PICKUP, 'Ready']
      ).map(s => s.toLowerCase())
    ),
    [cashierMode]
  );
  const historyStatusOptions = useMemo(
    () => [ORDER_STATUS.COMPLETED, 'Completed', ORDER_STATUS.CANCELLED, ORDER_STATUS.REFUNDED],
    []
  );

  // Navigation tab: 'PLACE_ORDER' | 'LIVE_QUEUE' | 'ORDER_HISTORY'
  const [activeTab, setActiveTab] = useState('PLACE_ORDER');

  // Filters state for Today's Orders (syncs with global navbar outlet)
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedDate, setSelectedDate] = useState('TODAY');
  const [istToday, setIstToday] = useState(() => getIstDateString(new Date()));
  const [customStartDate, setCustomStartDate] = useState(() => getIstDateString(new Date()));
  const [customEndDate, setCustomEndDate] = useState(() => getIstDateString(new Date()));
  const [selectedStatus, setSelectedStatus] = useState('ALL');
  const [selectedPayment, setSelectedPayment] = useState('ALL');
  const [selectedOutlet, setSelectedOutlet] = useState(activeOutletId);
  const autoCancelledIdsRef = useRef(new Set());

  useEffect(() => {
    setSelectedOutlet(activeOutletId);
  }, [activeOutletId]);

  // Cart state shared with PlaceOrderCatalog
  const [catalogCart, setCatalogCart] = useState({});
  const [isCatalogCartOpen, setIsCatalogCartOpen] = useState(false);
  const totalCartCount = useMemo(() => {
    return Object.values(catalogCart).reduce((acc, entry) => acc + (entry?.quantity || 0), 0);
  }, [catalogCart]);

  // Live queue count (strictly today's active orders — excludes Collected / Completed / Cancelled / Refunded)
  const liveQueueCount = useMemo(() => {
    return orders.filter(o => {
      const orderOut = o.outletId ?? o.canteenId;
      const outletOk = selectedOutlet === 'ALL' || (selectedOutlet !== 'NONE' && (orderOut == null || String(orderOut) === String(selectedOutlet)));
      return outletOk && activeQueueSet.has(String(o.status || '').trim().toLowerCase()) && isSameIstDate(o.orderDate || o.createdAt);
    }).length;
  }, [orders, selectedOutlet, activeQueueSet]);

  // Count of completed/cancelled orders placed today in IST
  const historyOrdersCount = useMemo(() => {
    return orders.filter(o => {
      const orderOut = o.outletId ?? o.canteenId;
      const outletOk = selectedOutlet === 'ALL' || (selectedOutlet !== 'NONE' && (orderOut == null || String(orderOut) === String(selectedOutlet)));
      return outletOk && !activeQueueSet.has(String(o.status || '').trim().toLowerCase()) && isSameIstDate(o.orderDate || o.createdAt);
    }).length;
  }, [orders, selectedOutlet, activeQueueSet]);

  // Pagination state
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(5);

  // Modals & action loading state
  const [selectedOrder, setSelectedOrder] = useState(null);
  const [orderToCancel, setOrderToCancel] = useState(null);
  const [orderForReceipt, setOrderForReceipt] = useState(null);
  const [isA4SheetOpen, setIsA4SheetOpen] = useState(false);
  const [actionLoadingId, setActionLoadingId] = useState(null);
  const [modalLoading, setModalLoading] = useState(false);

  useEffect(() => {
    const id = window.setInterval(() => {
      const currentIst = getIstDateString(new Date());
      if (currentIst !== istToday) {
        setIstToday(currentIst);
        refreshOrders();
      }
    }, 60000);
    return () => window.clearInterval(id);
  }, [istToday, refreshOrders]);

  useEffect(() => {
    const expiredOrders = orders.filter((order) => {
      const statusLower = String(order.status || '').trim().toLowerCase();
      if (!activeQueueSet.has(statusLower)) return false;
      const orderIst = getIstDateString(order.orderDate || order.createdAt);
      return Boolean(orderIst && orderIst < istToday && !autoCancelledIdsRef.current.has(String(order.id)));
    });
    if (expiredOrders.length === 0) return;

    expiredOrders.forEach((order) => {
      const idKey = String(order.id);
      autoCancelledIdsRef.current.add(idKey);
      cancelOrder(order.id, 'Auto-cancelled: order exceeded the day without completion').catch(() => {
        autoCancelledIdsRef.current.delete(idKey);
      });
    });
  }, [orders, activeQueueSet, istToday, cancelOrder]);

  useLiveModuleSync(['Canteen', 'Orders'], () => {
    refreshOrders();
  });

  useEffect(() => {
    if (!cashierMode || (activeTab !== 'LIVE_QUEUE' && activeTab !== 'ORDER_HISTORY')) return undefined;
    const unsubscribe = subscribeToOrderSync(() => refreshOrders(), () => refreshOrders());
    return () => { unsubscribe(); };
  }, [cashierMode, activeTab, refreshOrders]);

  // Filtered orders
  const filteredOrders = useMemo(() => {
    return orders.filter(order => {
      const statusLower = String(order.status || '').trim().toLowerCase();
      const isActiveOrder = activeQueueSet.has(statusLower);

      if (activeTab === 'LIVE_QUEUE') {
        // Completed/Collected/Cancelled orders must NEVER appear in Live Queue
        if (!isActiveOrder) return false;
        if (!isSameIstDate(order.orderDate || order.createdAt)) return false;
      } else if (activeTab === 'ORDER_HISTORY') {
        if (isActiveOrder) return false;
        // Date filter (IST) applies in Order History
        const ordDate = order.orderDate || order.createdAt;
        if (selectedDate === 'TODAY' && !isSameIstDate(ordDate)) return false;
        if (selectedDate === 'YESTERDAY' && !isYesterdayIST(ordDate)) return false;
        if (selectedDate === 'LAST_7_DAYS' && !isWithinDaysIST(ordDate, 7)) return false;
        if (selectedDate === 'CUSTOM') {
          const ordIst = getIstDateString(ordDate);
          if (!ordIst) return false;
          if (customStartDate && ordIst < customStartDate) return false;
          if (customEndDate && ordIst > customEndDate) return false;
        }
      }

      if (searchTerm) {
        const q = searchTerm.toLowerCase();
        const matchesToken = order.token?.toLowerCase().includes(q);
        const matchesId = String(order.id ?? '').toLowerCase().includes(q);
        const matchesCustomer = order.customer?.name?.toLowerCase().includes(q);
        const matchesRoll = order.customer?.rollNo?.toLowerCase().includes(q);
        if (!matchesToken && !matchesId && !matchesCustomer && !matchesRoll) return false;
      }
      if (selectedStatus !== 'ALL' && order.status !== selectedStatus) return false;
      if (selectedPayment !== 'ALL' && order.payment?.status !== selectedPayment) return false;
      if (selectedOutlet === 'NONE') return false;
      const orderOut = order.outletId ?? order.canteenId;
      if (selectedOutlet !== 'ALL' && orderOut != null && String(orderOut) !== String(selectedOutlet)) return false;
      return true;
    });
  }, [orders, activeTab, activeQueueSet, selectedDate, customStartDate, customEndDate, searchTerm, selectedStatus, selectedPayment, selectedOutlet]);

  // Paginated records
  const paginatedOrders = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredOrders.slice(start, start + pageSize);
  }, [filteredOrders, currentPage, pageSize]);

  const handleResetFilters = () => {
    const todayIst = getIstDateString(new Date());
    setSearchTerm('');
    setSelectedDate('TODAY');
    setCustomStartDate(todayIst);
    setCustomEndDate(todayIst);
    setSelectedStatus('ALL');
    setSelectedPayment('ALL');
    setSelectedOutlet(activeOutletId);
    setCurrentPage(1);
  };

  const handleViewOrder = async (ord) => {
    setSelectedOrder(ord);
    try {
      const full = await orderService.getById(ord.id);
      if (full && full.id) {
        setSelectedOrder(prev => (prev && String(prev.id) === String(full.id) ? { ...prev, ...full } : prev));
      }
    } catch (err) {
      void err;
    }
  };

  const handleVerifyPayment = async (order) => {
    const orderId = typeof order === 'string' ? order : order.id;
    try {
      setActionLoadingId(orderId);
      setModalLoading(true);
      await paymentService.verifyPayment({
        orderId: orderId,
        verifiedBy: user?.fullName || user?.name || 'Cashier'
      });
      await refreshOrders();
      if (selectedOrder && selectedOrder.id === orderId) {
        setSelectedOrder(prev => ({
          ...prev,
          status: 'Accepted',
          payment: { ...(prev.payment || {}), status: 'Paid' }
        }));
      }
    } catch (err) {
      console.error('Payment verification failed:', err);
    } finally {
      setActionLoadingId(null);
      setModalLoading(false);
    }
  };

  const handleStatusAdvance = async (order, nextStatus) => {
    const orderId = typeof order === 'string' ? order : order.id;
    if (cashierMode) {
      const current = orders.find(item => String(item.id) === String(orderId));
      if (!current || ![ORDER_STATUS.ACCEPTED, ORDER_STATUS.COMPLETED].includes(nextStatus) || !(ORDER_LIFECYCLE_NEXT_STEPS[current.status] || []).includes(nextStatus)) return;
    }
    try {
      setActionLoadingId(orderId);
      setModalLoading(true);
      await updateOrderStatus(orderId, nextStatus);
      if (selectedOrder && selectedOrder.id === orderId) {
        setSelectedOrder(prev => ({ ...prev, status: nextStatus }));
      }
    } finally {
      setActionLoadingId(null);
      setModalLoading(false);
    }
  };

  const handleProcessRefund = async (orderId) => {
    try {
      setModalLoading(true);
      await processRefund(orderId);
      if (selectedOrder && selectedOrder.id === orderId) {
        setSelectedOrder(null);
      }
    } finally {
      setModalLoading(false);
    }
  };

  const handleConfirmCancel = async (orderId, reason) => {
    try {
      setModalLoading(true);
      await cancelOrder(orderId, reason);
      if (selectedOrder && selectedOrder.id === orderId) {
        setSelectedOrder(prev => (prev ? { ...prev, status: 'Cancelled', cancellationReason: reason } : null));
      }
    } finally {
      setModalLoading(false);
    }
  };

  const handleOrderPlaced = () => {
    setSelectedStatus('ALL');
    setCurrentPage(1);
    setActiveTab('LIVE_QUEUE');
    refreshOrders();
  };

  return (
    <div>
      <PageHeader
        title={
          activeTab === 'PLACE_ORDER'
            ? (cashierMode ? 'Counter POS & Place Order' : 'Admin Food Ordering & Catalog')
            : activeTab === 'LIVE_QUEUE'
              ? 'Order Management & Live Queue'
              : 'Completed & Order History'
        }
        breadcrumbItems={[
          { label: cashierMode ? 'Cashier' : 'Admin' },
          { label: 'Order Management' },
          {
            label:
              activeTab === 'PLACE_ORDER'
                ? 'Place Order'
                : activeTab === 'LIVE_QUEUE'
                  ? 'Live Queue'
                  : 'Order History'
          }
        ]}
        actions={
          activeTab !== 'PLACE_ORDER' ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Button
                variant="secondary"
                icon={Printer}
                onClick={() => setIsA4SheetOpen(true)}
                title="Download A4 Sheet configuration of currently filtered orders"
              >
                Download A4 Sheet
              </Button>
              <Button
                variant="secondary"
                icon={RefreshCw}
                onClick={refreshOrders}
                loading={loading}
              >
                Refresh Orders
              </Button>
            </div>
          ) : null
        }
      />

      {/* Two-Tab Navigation */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '8px',
          marginBottom: '16px',
          borderBottom: '1px solid var(--border-color)',
          paddingBottom: '12px',
          flexWrap: 'wrap'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <button
            type="button"
            onClick={() => setActiveTab('PLACE_ORDER')}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '8px',
              padding: '8px 18px',
              borderRadius: '8px',
              fontSize: '13px',
              fontWeight: 600,
              cursor: 'pointer',
              transition: 'all 0.15s ease',
              border: activeTab === 'PLACE_ORDER' ? 'none' : '1px solid var(--border-color)',
              backgroundColor: activeTab === 'PLACE_ORDER' ? 'var(--color-primary)' : 'var(--bg-surface)',
              color: activeTab === 'PLACE_ORDER' ? '#ffffff' : 'var(--text-secondary)',
              boxShadow: activeTab === 'PLACE_ORDER' ? 'var(--shadow-xs)' : 'none'
            }}
          >
            <UtensilsCrossed size={16} />
            <span>Place Order</span>
          </button>

          <button
            type="button"
            onClick={() => { setActiveTab('LIVE_QUEUE'); setSelectedStatus('ALL'); setCurrentPage(1); }}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '8px',
              padding: '8px 18px',
              borderRadius: '8px',
              fontSize: '13px',
              fontWeight: 600,
              cursor: 'pointer',
              transition: 'all 0.15s ease',
              border: activeTab === 'LIVE_QUEUE' ? 'none' : '1px solid var(--border-color)',
              backgroundColor: activeTab === 'LIVE_QUEUE' ? 'var(--color-primary)' : 'var(--bg-surface)',
              color: activeTab === 'LIVE_QUEUE' ? '#ffffff' : 'var(--text-secondary)',
              boxShadow: activeTab === 'LIVE_QUEUE' ? 'var(--shadow-xs)' : 'none'
            }}
          >
            <Clock size={16} />
            <span>Live Queue</span>
            {liveQueueCount > 0 && (
              <span
                style={{
                  padding: '2px 7px',
                  borderRadius: '9999px',
                  fontSize: '11px',
                  fontWeight: 700,
                  backgroundColor: activeTab === 'LIVE_QUEUE' ? 'rgba(255, 255, 255, 0.25)' : 'var(--bg-muted)',
                  color: activeTab === 'LIVE_QUEUE' ? '#ffffff' : 'var(--text-primary)'
                }}
              >
                {liveQueueCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => { setActiveTab('ORDER_HISTORY'); setSelectedStatus('ALL'); setCurrentPage(1); }}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '8px',
              padding: '8px 18px',
              borderRadius: '8px',
              fontSize: '13px',
              fontWeight: 600,
              cursor: 'pointer',
              transition: 'all 0.15s ease',
              border: activeTab === 'ORDER_HISTORY' ? 'none' : '1px solid var(--border-color)',
              backgroundColor: activeTab === 'ORDER_HISTORY' ? 'var(--color-primary)' : 'var(--bg-surface)',
              color: activeTab === 'ORDER_HISTORY' ? '#ffffff' : 'var(--text-secondary)',
              boxShadow: activeTab === 'ORDER_HISTORY' ? 'var(--shadow-xs)' : 'none'
            }}
          >
            <History size={16} />
            <span>Order History</span>
            {historyOrdersCount > 0 && (
              <span
                style={{
                  padding: '2px 7px',
                  borderRadius: '9999px',
                  fontSize: '11px',
                  fontWeight: 700,
                  backgroundColor: activeTab === 'ORDER_HISTORY' ? 'rgba(255, 255, 255, 0.25)' : 'var(--bg-muted)',
                  color: activeTab === 'ORDER_HISTORY' ? '#ffffff' : 'var(--text-primary)'
                }}
              >
                {historyOrdersCount}
              </span>
            )}
          </button>
        </div>

        {/* Cart Trigger Button Aligned in line with Today's Orders on the Right */}
        <button
          type="button"
          onClick={() => {
            if (activeTab !== 'PLACE_ORDER') setActiveTab('PLACE_ORDER');
            setIsCatalogCartOpen(true);
          }}
          style={{
            height: '36px',
            padding: '0 16px',
            borderRadius: '8px',
            backgroundColor: totalCartCount > 0 ? 'var(--color-primary)' : 'var(--bg-surface)',
            color: totalCartCount > 0 ? '#ffffff' : 'var(--text-primary)',
            border: totalCartCount > 0 ? 'none' : '1px solid var(--border-color)',
            fontWeight: 600,
            fontSize: '13px',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '8px',
            cursor: 'pointer',
            boxShadow: totalCartCount > 0 ? 'var(--shadow-sm)' : 'none',
            transition: 'all 0.15s ease'
          }}
        >
          <ShoppingBag size={16} />
          <span>Cart</span>
          {totalCartCount > 0 && (
            <span
              style={{
                backgroundColor: '#f59e0b',
                color: '#ffffff',
                padding: '1px 6px',
                borderRadius: '9999px',
                fontSize: '11px',
                fontWeight: 700
              }}
            >
              {totalCartCount}
            </span>
          )}
        </button>
      </div>

      {/* Tab 1: Place Order Food Catalog */}
      {activeTab === 'PLACE_ORDER' && (
        <PlaceOrderCatalog
          onOrderPlaced={handleOrderPlaced}
          cashierMode={cashierMode}
          cart={catalogCart}
          setCart={setCatalogCart}
          isCartOpen={isCatalogCartOpen}
          setIsCartOpen={setIsCatalogCartOpen}
        />
      )}

      {/* Tab 2 & 3: Live Queue (active only) & Order History (completed/cancelled) */}
      {(activeTab === 'LIVE_QUEUE' || activeTab === 'ORDER_HISTORY') && (
        <>
          {/* Filter Toolbar */}
          <OrderFilters
            searchTerm={searchTerm}
            onSearchChange={(v) => { setSearchTerm(v); setCurrentPage(1); }}
            selectedDate={selectedDate}
            onDateChange={(v) => { setSelectedDate(v); setCurrentPage(1); }}
            customStartDate={customStartDate}
            onCustomStartDateChange={(v) => { setCustomStartDate(v); setCurrentPage(1); }}
            customEndDate={customEndDate}
            onCustomEndDateChange={(v) => { setCustomEndDate(v); setCurrentPage(1); }}
            selectedStatus={selectedStatus}
            onStatusChange={(v) => { setSelectedStatus(v); setCurrentPage(1); }}
            selectedPayment={selectedPayment}
            onPaymentChange={(v) => { setSelectedPayment(v); setCurrentPage(1); }}
            selectedOutlet={selectedOutlet}
            onOutletChange={(v) => { setSelectedOutlet(v); setGlobalOutlet(v); setCurrentPage(1); }}
            onReset={handleResetFilters}
            hideOutlet={cashierMode}
            hideDateFilter={activeTab === 'LIVE_QUEUE'}
            statusOptions={activeTab === 'LIVE_QUEUE' ? activeQueueStatuses : historyStatusOptions}
          />

          {/* Order Table */}
          <OrderTable
            cashierMode={cashierMode}
            orders={paginatedOrders}
            loading={loading}
            actionLoadingId={actionLoadingId}
            onView={handleViewOrder}
            onAdvanceStatus={handleStatusAdvance}
            onCancel={(ord) => setOrderToCancel(ord)}
            onPrintReceipt={(ord) => setOrderForReceipt(ord)}
            onVerifyPayment={handleVerifyPayment}
            footer={
              <Pagination
                currentPage={currentPage}
                totalItems={filteredOrders.length}
                pageSize={pageSize}
                onPageChange={setCurrentPage}
                onPageSizeChange={(sz) => { setPageSize(sz); setCurrentPage(1); }}
                pageSizeOptions={[5, 10, 20]}
              />
            }
          />

          {/* Order Details Modal */}
          <OrderDetailsModal
            cashierMode={cashierMode}
            isOpen={Boolean(selectedOrder)}
            onClose={() => !modalLoading && setSelectedOrder(null)}
            order={selectedOrder}
            loading={modalLoading}
            onUpdateStatus={handleStatusAdvance}
            onOpenCancel={(ord) => setOrderToCancel(ord)}
            onProcessRefund={handleProcessRefund}
            onVerifyPayment={handleVerifyPayment}
          />

          {/* Cancel Order Modal */}
          <CancelOrderModal
            isOpen={Boolean(orderToCancel)}
            onClose={() => !modalLoading && setOrderToCancel(null)}
            order={orderToCancel}
            loading={modalLoading}
            onConfirmCancel={handleConfirmCancel}
          />

          {/* Order Receipt Preview Modal (Thermal / A4) */}
          <OrderReceiptModal
            isOpen={Boolean(orderForReceipt)}
            onClose={() => setOrderForReceipt(null)}
            order={orderForReceipt}
          />

          {/* Global A4 Sheet Configuration & Download Modal */}
          <OrdersA4SheetModal
            isOpen={isA4SheetOpen}
            onClose={() => setIsA4SheetOpen(false)}
            orders={filteredOrders}
            activeFilters={{
              date: selectedDate,
              outlet: selectedOutlet,
              status: selectedStatus,
              payment: selectedPayment,
              search: searchTerm
            }}
          />
        </>
      )}
    </div>
  );
};

export default OrderListPage;
