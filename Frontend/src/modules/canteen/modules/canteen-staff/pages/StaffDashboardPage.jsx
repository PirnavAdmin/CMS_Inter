import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BellRing,
  CheckCircle2,
  ChefHat,
  Clock,
  RefreshCw,
  Store,
  AlertTriangle,
  AlertCircle,
  Sparkles,
  ArrowRight,
  PackagePlus,
  CalendarDays,
  CalendarOff,
  CheckCheck,
  Flame
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../../app/providers/AuthProvider';
import { useStaffOrders } from '../hooks/useStaffOrders';
import { useStaffInventory } from '../hooks/useStaffInventory';
import {
  isStatusPlaced,
  isStatusAccepted,
  isStatusPreparing,
  isStatusReady,
  isStatusCompleted,
  isStatusCancelled
} from '../services/staffOrderService';
import {
  formatCurrency,
  formatDate,
  formatNumber,
  isSameIstDate,
  parseUtcDate
} from '../../../utils/formatters';
import { Button } from '../../../components/common/Button';
import { StatusBadge } from '../../../components/common/StatusBadge';
import { staffHrService } from '../services/staffHrService';
import useLiveModuleSync from '@/hooks/useLiveModuleSync.js';
import notificationHubService from '@/services/notificationHubService.js';
import styles from '../styles/staff.module.css';

const MAX_CARD_ITEMS = 4;

const orderDate = (order) => order.createdAt || order.orderDate;

const toMillis = (val) => {
  if (!val) return 0;
  const parsed = parseUtcDate(val);
  if (parsed) return parsed.getTime();
  const ms = new Date(val).getTime();
  return Number.isNaN(ms) ? 0 : ms;
};

const getLeaveTypeLabel = (leave) => {
  if (leave?.leaveCategoryName) return leave.leaveCategoryName;
  const raw = String(leave?.leaveType || '').trim();
  if (!raw) return 'Leave';
  return /leave$/i.test(raw) ? raw : `${raw} Leave`;
};

const formatOrderItemsSummary = (order) => {
  const items = Array.isArray(order?.items) ? order.items : [];
  if (items.length > 0) {
    return items.map((i) => `${i.name || i.itemName || 'Item'} (x${i.qty || i.quantity || 1})`).join(', ');
  }
  return order?.itemCount ? `${order.itemCount} items` : 'Standard Order';
};

export const StaffDashboardPage = () => {
  const { user } = useAuth();
  const {
    orders,
    loading: ordersLoading,
    error: ordersError,
    refreshOrders,
    activeOutletName
  } = useStaffOrders();
  const {
    stockRequests,
    lowStockItems,
    outOfStockItems,
    expiringItems,
    loading: inventoryLoading,
    error: inventoryError,
    inventoryRestricted,
    isUnassignedOutlet,
    refreshInventory
  } = useStaffInventory();

  const [todayAttendance, setTodayAttendance] = useState(null);
  const [attendanceLogs, setAttendanceLogs] = useState([]);
  const [leaveHistory, setLeaveHistory] = useState([]);
  const [hrLoading, setHrLoading] = useState(true);
  const [hrErrors, setHrErrors] = useState({ attendance: null, leave: null });

  const userIdentityKey = `${user?.userId ?? ''}:${user?.id ?? ''}:${user?.staffId ?? ''}:${user?.email ?? ''}`;

  const loadHrSummary = useCallback(async () => {
    setHrLoading(true);
    const [todayRes, historyRes, leaveRes] = await Promise.allSettled([
      staffHrService.getMyTodayAttendance(),
      staffHrService.getMyAttendanceHistory('month'),
      staffHrService.getMyLeaveHistory()
    ]);

    const nextErrors = { attendance: null, leave: null };

    if (todayRes.status === 'fulfilled') {
      setTodayAttendance(todayRes.value || {});
    } else {
      setTodayAttendance(null);
      nextErrors.attendance = staffHrService.getErrorMessage(
        todayRes.reason,
        'Unable to load attendance summary.'
      );
    }

    if (historyRes.status === 'fulfilled') {
      const logs = Array.isArray(historyRes.value?.logs) ? historyRes.value.logs : [];
      const sortedLogs = [...logs].sort((a, b) => {
        const msA = toMillis(a.rawDate || a.RawDate || a.date || a.Date);
        const msB = toMillis(b.rawDate || b.RawDate || b.date || b.Date);
        return msB - msA;
      });
      setAttendanceLogs(sortedLogs);
    } else {
      setAttendanceLogs([]);
      if (!nextErrors.attendance) {
        nextErrors.attendance = staffHrService.getErrorMessage(
          historyRes.reason,
          'Unable to load attendance logs.'
        );
      }
    }

    if (leaveRes.status === 'fulfilled') {
      const history = Array.isArray(leaveRes.value?.history) ? leaveRes.value.history : [];
      const sortedLeaves = [...history].sort((a, b) => {
        const msA = toMillis(a.updatedAt || a.createdAt || a.startDate);
        const msB = toMillis(b.updatedAt || b.createdAt || b.startDate);
        return msB - msA;
      });
      setLeaveHistory(sortedLeaves);
    } else {
      setLeaveHistory([]);
      nextErrors.leave = staffHrService.getErrorMessage(
        leaveRes.reason,
        'Unable to load leave records.'
      );
    }

    setHrErrors(nextErrors);
    setHrLoading(false);
  }, []);

  useEffect(() => {
    setTodayAttendance(null);
    setAttendanceLogs([]);
    setLeaveHistory([]);
    loadHrSummary();
  }, [loadHrSummary, userIdentityKey]);

  useLiveModuleSync({
    moduleName: ['Leave', 'StaffAttendance', 'Attendance'],
    debounceMs: 300,
    onRefresh: loadHrSummary
  });

  useEffect(() => {
    const refreshOnVisible = () => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        loadHrSummary();
      }
    };
    const unsubNotif = notificationHubService.subscribe((notif) => {
      const cat = String(notif?.category || notif?.entityType || '').toLowerCase();
      const text = `${notif?.title || ''} ${notif?.message || ''}`.toLowerCase();
      if (cat.includes('leave') || cat.includes('attendance') || text.includes('leave')) {
        loadHrSummary();
      }
    });
    window.addEventListener('focus', refreshOnVisible);
    document.addEventListener('visibilitychange', refreshOnVisible);
    return () => {
      unsubNotif?.();
      window.removeEventListener('focus', refreshOnVisible);
      document.removeEventListener('visibilitychange', refreshOnVisible);
    };
  }, [loadHrSummary]);

  const todayOrders = useMemo(
    () => orders.filter((order) => !orderDate(order) || isSameIstDate(orderDate(order))),
    [orders]
  );

  // 1. Inventory Alerts (latest/highest-priority deduplicated items)
  const allInventoryAlerts = useMemo(() => {
    const byKey = new Map();
    const pushAlert = (item, kind, priority) => {
      const key = String(item.id ?? item.ingredientId ?? item.itemCode ?? item.ingredientName ?? '');
      if (!key) return;
      const prev = byKey.get(key);
      if (!prev || priority > prev.priority) {
        byKey.set(key, {
          key,
          item,
          kind,
          priority,
          ts: toMillis(item.updatedAt || item.lastRestockedAt || item.createdAt || item.expiryDate)
        });
      }
    };

    outOfStockItems.forEach((item) => pushAlert(item, 'Out of Stock', 3));
    lowStockItems.forEach((item) => pushAlert(item, 'Low Stock', 2));
    expiringItems.forEach((item) => pushAlert(item, item.urgencyTag === 'expired' ? 'Expired' : 'Expiring Soon', 1));

    return Array.from(byKey.values()).sort((a, b) => {
      if (b.ts !== a.ts) return b.ts - a.ts;
      return b.priority - a.priority;
    });
  }, [outOfStockItems, lowStockItems, expiringItems]);

  const latestInventoryAlerts = useMemo(
    () => allInventoryAlerts.slice(0, MAX_CARD_ITEMS),
    [allInventoryAlerts]
  );

  // 2. Live Order Kitchen Queue (latest active orders consistent with Kitchen Display)
  const activeKitchenQueue = useMemo(() => {
    return [...orders]
      .filter((order) => !isStatusCompleted(order.status) && !isStatusCancelled(order.status))
      .sort((a, b) => {
        const tsA = toMillis(a.updatedAt || a.prepStartedAt || a.acceptedAt || a.orderDate || a.createdAt);
        const tsB = toMillis(b.updatedAt || b.prepStartedAt || b.acceptedAt || b.orderDate || b.createdAt);
        return tsB - tsA;
      });
  }, [orders]);

  const latestKitchenQueue = useMemo(
    () => activeKitchenQueue.slice(0, MAX_CARD_ITEMS),
    [activeKitchenQueue]
  );

  // 3. Admin Requisitions (latest stock requests matching Stock Requests module)
  const sortedRequisitions = useMemo(() => {
    return [...stockRequests].sort((a, b) => {
      const tsA = toMillis(a.updatedAt || a.createdAt || a.requestDate);
      const tsB = toMillis(b.updatedAt || b.createdAt || b.requestDate);
      if (tsB !== tsA) return tsB - tsA;
      return Number(b.id || b.requestId || 0) - Number(a.id || a.requestId || 0);
    });
  }, [stockRequests]);

  const latestRequisitions = useMemo(
    () => sortedRequisitions.slice(0, MAX_CARD_ITEMS),
    [sortedRequisitions]
  );

  // 4. Expiry Tracking (urgent & latest batches matching StaffExpiryTrackingPage)
  const expirySummaryCounts = useMemo(
    () => ({
      expired: expiringItems.filter((item) => item.urgencyTag === 'expired').length,
      today: expiringItems.filter((item) => item.urgencyTag === 'today').length,
      sevenDays: expiringItems.filter((item) => ['critical', 'soon'].includes(item.urgencyTag)).length
    }),
    [expiringItems]
  );

  const latestExpiringItems = useMemo(() => expiringItems.slice(0, 3), [expiringItems]);

  // 5. Attendance (consistent today status + latest history logs matching StaffAttendancePage)
  const todayAttendanceStatus = useMemo(() => {
    const raw = todayAttendance || {};
    const inTime = raw.inTime || raw.InTime || null;
    const isLate = Boolean(raw.isLate ?? raw.IsLate);
    return (
      raw.todayStatus ||
      raw.TodayStatus ||
      (inTime ? (isLate ? 'Late' : 'Present') : 'Not Punched In')
    );
  }, [todayAttendance]);

  const latestAttendanceLogs = useMemo(() => attendanceLogs.slice(0, 3), [attendanceLogs]);

  // 6. Leave Management (pending count + latest leave applications matching StaffLeavePage)
  const pendingLeaveCount = useMemo(
    () => leaveHistory.filter((leave) => String(leave.status || '').toLowerCase() === 'pending').length,
    [leaveHistory]
  );

  const latestLeaveRecords = useMemo(() => leaveHistory.slice(0, MAX_CARD_ITEMS), [leaveHistory]);

  const refresh = () => Promise.all([refreshOrders(), refreshInventory(), loadHrSummary()]);
  const name = user?.fullName || user?.name || user?.username || 'Staff';
  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good Morning' : hour < 17 ? 'Good Afternoon' : 'Good Evening';

  const cards = [
    {
      label: 'New Orders',
      value: todayOrders.filter((order) => isStatusPlaced(order.status)).length,
      note: 'Awaiting acceptance',
      icon: Clock,
      color: '#d97706',
      bg: '#fffbeb'
    },
    {
      label: 'Accepted Orders',
      value: todayOrders.filter((order) => isStatusAccepted(order.status)).length,
      note: 'Queued to start cooking',
      icon: CheckCircle2,
      color: '#0284c7',
      bg: '#f0f9ff'
    },
    {
      label: 'Preparing',
      value: todayOrders.filter((order) => isStatusPreparing(order.status)).length,
      note: 'Cooking at kitchen stations',
      icon: ChefHat,
      color: '#7c3aed',
      bg: '#f5f3ff'
    },
    {
      label: 'Ready for Pickup',
      value: todayOrders.filter((order) => isStatusReady(order.status)).length,
      note: 'Waiting at pickup counter',
      icon: BellRing,
      color: '#059669',
      bg: '#ecfdf5'
    }
  ];

  const todayInTime = todayAttendance?.inTime || todayAttendance?.InTime || '';
  const todayOutTime = todayAttendance?.outTime || todayAttendance?.OutTime || '';

  return (
    <div className="staff-admin-dashboard">
      <header className="staff-dashboard-header">
        <div className="staff-dashboard-title">
          <h1>
            <span aria-hidden="true">{String.fromCodePoint(0x2600, 0xFE0F)}</span> {greeting}, {name}!
          </h1>
          {activeOutletName ? (
            <span className="staff-outlet-badge">
              <Store size={13} />
              {activeOutletName}
            </span>
          ) : isUnassignedOutlet ? (
            <span className="staff-outlet-badge">
              <Store size={13} />
              No canteen assigned yet
            </span>
          ) : null}
        </div>
        <div className="staff-dashboard-actions">
          <span className="staff-updated">
            <Clock size={13} /> Live kitchen data
          </span>
          <Button
            variant="secondary"
            icon={RefreshCw}
            onClick={refresh}
            loading={ordersLoading || inventoryLoading || hrLoading}
          >
            Refresh Dashboard
          </Button>
        </div>
      </header>

      {(isUnassignedOutlet || ordersError || inventoryError) && (
        <div role="alert" className="staff-dashboard-error">
          {isUnassignedOutlet
            ? 'No canteen assigned yet. Please contact an administrator to assign you to a canteen outlet.'
            : (ordersError || inventoryError)}
        </div>
      )}

      <section className="staff-dashboard-kpis" aria-label="Canteen dashboard summary">
        {cards.map((card) => {
          const Icon = card.icon;
          return (
            <article className="staff-dashboard-kpi" key={card.label}>
              <span className="staff-kpi-icon" style={{ color: card.color, background: card.bg }}>
                <Icon size={17} />
              </span>
              <div className="staff-kpi-copy">
                <span className="staff-kpi-label">{card.label}</span>
                <div className="staff-kpi-value">{formatNumber(card.value)}</div>
                <span className="staff-kpi-note">{card.note}</span>
              </div>
            </article>
          );
        })}
      </section>

      <section className={styles.dashCardsGrid} aria-label="Kitchen dashboard details">
        {/* 1. Inventory Alerts -> Inventory Management */}
        <article className={styles.dashCard}>
          <div className={styles.dashCardHeader}>
            <div className={styles.dashCardTitleGroup}>
              <span className={styles.dashCardIcon}>
                <AlertTriangle size={15} />
              </span>
              <div className={styles.dashCardTitleCopy}>
                <strong>Inventory Alerts</strong>
                <small>Items requiring kitchen attention</small>
              </div>
            </div>
            <div className={styles.dashCardHeaderRight}>
              <span className={styles.dashCardCountPill}>{allInventoryAlerts.length} alerts</span>
              <Link className={styles.dashViewAllLink} to="/canteen-staff-dashboard/inventory">
                View All <ArrowRight size={12} />
              </Link>
            </div>
          </div>

          <div className={styles.dashCardBody}>
            {inventoryLoading && allInventoryAlerts.length === 0 ? (
              <div className={styles.dashCardState}>
                <span>Loading inventory alerts...</span>
              </div>
            ) : inventoryRestricted ? (
              <div className={styles.dashCardState}>
                <AlertCircle size={18} />
                <strong>Inventory access not enabled</strong>
                <span>Contact Canteen Admin to enable kitchen inventory access.</span>
              </div>
            ) : inventoryError ? (
              <div className={`${styles.dashCardState} ${styles.dashCardStateError}`}>
                <AlertCircle size={18} />
                <strong>Unable to load alerts</strong>
                <span>{inventoryError}</span>
              </div>
            ) : latestInventoryAlerts.length === 0 ? (
              <div className={styles.dashCardState}>
                <Sparkles size={18} style={{ color: '#059669' }} />
                <strong>All ingredients are well-stocked</strong>
                <span>No low stock, out of stock, or expiring items detected.</span>
              </div>
            ) : (
              <div className={styles.dashPreviewList}>
                {latestInventoryAlerts.map(({ key, item, kind }) => (
                  <div className={styles.dashPreviewRow} key={key}>
                    <div className={styles.dashPreviewMain}>
                      <div className={styles.dashPreviewTitle}>
                        {item.ingredientName || item.itemName || item.name || 'Ingredient'}
                      </div>
                      <div className={styles.dashPreviewSub}>
                        Available: {item.availableQuantity ?? 0} {item.unit || 'units'}
                        {item.reorderLevel ? ` • Min: ${item.reorderLevel}` : ''}
                      </div>
                    </div>
                    <span
                      className={`${styles.dashTag} ${
                        kind === 'Out of Stock' || kind === 'Expired'
                          ? styles.dashTagDanger
                          : styles.dashTagWarning
                      }`}
                    >
                      {kind}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className={styles.dashCardFooter}>
            <span>
              {allInventoryAlerts.length > MAX_CARD_ITEMS
                ? `Showing latest ${MAX_CARD_ITEMS} of ${allInventoryAlerts.length}`
                : `${allInventoryAlerts.length} active alert${allInventoryAlerts.length === 1 ? '' : 's'}`}
            </span>
            <Link className={styles.dashCardFooterLink} to="/canteen-staff-dashboard/inventory">
              Open Inventory Management <ArrowRight size={11} />
            </Link>
          </div>
        </article>

        {/* 2. Live Order Kitchen Queue -> Kitchen Display (KDS) */}
        <article className={styles.dashCard}>
          <div className={styles.dashCardHeader}>
            <div className={styles.dashCardTitleGroup}>
              <span className={styles.dashCardIcon}>
                <Flame size={15} />
              </span>
              <div className={styles.dashCardTitleCopy}>
                <strong>Live Order Kitchen Queue</strong>
                <small>Latest active orders for preparation</small>
              </div>
            </div>
            <div className={styles.dashCardHeaderRight}>
              <Link className={styles.dashViewAllLink} to="/canteen-staff-dashboard/kitchen">
                View All <ArrowRight size={12} />
              </Link>
            </div>
          </div>

          <div className={styles.dashCardBody}>
            {ordersLoading && orders.length === 0 ? (
              <div className={styles.dashCardState}>
                <span>Loading live kitchen queue...</span>
              </div>
            ) : ordersError ? (
              <div className={`${styles.dashCardState} ${styles.dashCardStateError}`}>
                <AlertCircle size={18} />
                <strong>Unable to load kitchen orders</strong>
                <span>{ordersError}</span>
              </div>
            ) : latestKitchenQueue.length === 0 ? (
              <div className={styles.dashCardState}>
                <ChefHat size={18} />
                <strong>No active orders in live queue</strong>
                <span>New incoming orders will appear here automatically.</span>
              </div>
            ) : (
              <div className={styles.dashPreviewList}>
                {latestKitchenQueue.map((ord) => (
                  <div className={styles.dashPreviewRow} key={ord.id || ord.token}>
                    <div className={styles.dashPreviewMain}>
                      <div className={styles.dashPreviewTitleRow}>
                        <span className={styles.dashPreviewToken}>{ord.token || 'T-ORD'}</span>
                        <span className={styles.dashPreviewTitle}>
                          {ord.customer?.name || ord.customerName || 'Customer'}
                        </span>
                      </div>
                      <div className={styles.dashPreviewSub}>
                        {formatOrderItemsSummary(ord)} • {formatCurrency(ord.totalAmount ?? 0)}
                      </div>
                    </div>
                    <div className={styles.dashPreviewMeta}>
                      <StatusBadge status={ord.status} size="sm" />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className={styles.dashCardFooter}>
            <span>
              {activeKitchenQueue.length > MAX_CARD_ITEMS
                ? `Showing latest ${MAX_CARD_ITEMS} of ${activeKitchenQueue.length}`
                : `${activeKitchenQueue.length} active ticket${activeKitchenQueue.length === 1 ? '' : 's'}`}
            </span>
            <Link className={styles.dashCardFooterLink} to="/canteen-staff-dashboard/kitchen">
              Open Kitchen Display (KDS) <ArrowRight size={11} />
            </Link>
          </div>
        </article>

        {/* 3. Admin Requisitions -> Admin Requisitions / Stock Requests */}
        <article className={styles.dashCard}>
          <div className={styles.dashCardHeader}>
            <div className={styles.dashCardTitleGroup}>
              <span className={styles.dashCardIcon}>
                <PackagePlus size={15} />
              </span>
              <div className={styles.dashCardTitleCopy}>
                <strong>Admin Requisitions</strong>
                <small>Recent stock requests sent to Admin</small>
              </div>
            </div>
            <div className={styles.dashCardHeaderRight}>
              <Link className={styles.dashViewAllLink} to="/canteen-staff-dashboard/stock-requests">
                View All <ArrowRight size={12} />
              </Link>
            </div>
          </div>

          <div className={styles.dashCardBody}>
            {inventoryLoading && sortedRequisitions.length === 0 ? (
              <div className={styles.dashCardState}>
                <span>Loading stock requests...</span>
              </div>
            ) : inventoryRestricted ? (
              <div className={styles.dashCardState}>
                <AlertCircle size={18} />
                <strong>Stock requisitions unavailable</strong>
                <span>Inventory permissions are not enabled for your role.</span>
              </div>
            ) : inventoryError ? (
              <div className={`${styles.dashCardState} ${styles.dashCardStateError}`}>
                <AlertCircle size={18} />
                <strong>Unable to load requisitions</strong>
                <span>{inventoryError}</span>
              </div>
            ) : latestRequisitions.length === 0 ? (
              <div className={styles.dashCardState}>
                <PackagePlus size={18} />
                <strong>No stock requests yet</strong>
                <span>Submit an ingredient requisition to Canteen Admin.</span>
              </div>
            ) : (
              <div className={styles.dashPreviewList}>
                {latestRequisitions.map((request, index) => (
                  <div className={styles.dashPreviewRow} key={request.id || request.requestId || index}>
                    <div className={styles.dashPreviewMain}>
                      <div className={styles.dashPreviewTitle}>
                        {request.ingredientName || request.itemName || request.name || 'Stock request'}
                      </div>
                      <div className={styles.dashPreviewSub}>
                        Qty: {request.quantity ?? request.requestedQuantity ?? '—'} {request.unit || ''}
                        {request.createdAt || request.requestDate
                          ? ` • ${formatDate(request.createdAt || request.requestDate)}`
                          : ''}
                      </div>
                    </div>
                    <div className={styles.dashPreviewMeta}>
                      <StatusBadge status={request.status || 'Pending'} size="sm" />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className={styles.dashCardFooter}>
            <span>
              {sortedRequisitions.length > MAX_CARD_ITEMS
                ? `Showing latest ${MAX_CARD_ITEMS} of ${sortedRequisitions.length}`
                : `${sortedRequisitions.length} request${sortedRequisitions.length === 1 ? '' : 's'}`}
            </span>
            <Link className={styles.dashCardFooterLink} to="/canteen-staff-dashboard/stock-requests">
              + Submit Stock Requisition <ArrowRight size={11} />
            </Link>
          </div>
        </article>

        {/* 4. Expiry Tracking -> Expiry Tracking */}
        <article className={styles.dashCard}>
          <div className={styles.dashCardHeader}>
            <div className={styles.dashCardTitleGroup}>
              <span className={styles.dashCardIcon}>
                <CalendarDays size={15} />
              </span>
              <div className={styles.dashCardTitleCopy}>
                <strong>Expiry Tracking</strong>
                <small>Monitor ingredients nearing expiry</small>
              </div>
            </div>
            <div className={styles.dashCardHeaderRight}>
              <Link className={styles.dashViewAllLink} to="/canteen-staff-dashboard/inventory/expiry">
                View All <ArrowRight size={12} />
              </Link>
            </div>
          </div>

          <div className={styles.dashCardBody}>
            {inventoryLoading && expiringItems.length === 0 ? (
              <div className={styles.dashCardState}>
                <span>Loading expiry tracking...</span>
              </div>
            ) : inventoryRestricted ? (
              <div className={styles.dashCardState}>
                <AlertCircle size={18} />
                <strong>Expiry tracking unavailable</strong>
                <span>Inventory permissions are not enabled for your role.</span>
              </div>
            ) : inventoryError ? (
              <div className={`${styles.dashCardState} ${styles.dashCardStateError}`}>
                <AlertCircle size={18} />
                <strong>Unable to load expiry records</strong>
                <span>{inventoryError}</span>
              </div>
            ) : (
              <>
                <div className={styles.dashSummaryPills}>
                  <div className={`${styles.dashSummaryPill} ${styles.dashSummaryPillDanger}`}>
                    <span>Expired</span>
                    <strong>{expirySummaryCounts.expired}</strong>
                  </div>
                  <div className={styles.dashSummaryPill}>
                    <span>Today</span>
                    <strong>{expirySummaryCounts.today}</strong>
                  </div>
                  <div className={styles.dashSummaryPill}>
                    <span>&le; 7 Days</span>
                    <strong>{expirySummaryCounts.sevenDays}</strong>
                  </div>
                </div>

                {latestExpiringItems.length === 0 ? (
                  <div className={styles.dashCardState}>
                    <CheckCircle2 size={18} style={{ color: '#059669' }} />
                    <strong>No batches nearing expiry</strong>
                    <span>All stocked ingredients are valid beyond 7 days.</span>
                  </div>
                ) : (
                  <div className={styles.dashPreviewList}>
                    {latestExpiringItems.map((item, idx) => (
                      <div className={styles.dashPreviewRow} key={item.id || item.itemCode || idx}>
                        <div className={styles.dashPreviewMain}>
                          <div className={styles.dashPreviewTitle}>{item.ingredientName}</div>
                          <div className={styles.dashPreviewSub}>
                            {item.batchNumber ? `Batch ${item.batchNumber} • ` : ''}
                            {item.expiryDate ? formatDate(item.expiryDate) : '—'}
                          </div>
                        </div>
                        <span
                          className={`${styles.dashTag} ${
                            item.urgencyTag === 'expired' || item.urgencyTag === 'today'
                              ? styles.dashTagDanger
                              : styles.dashTagWarning
                          }`}
                        >
                          {item.urgencyTag === 'expired'
                            ? 'Expired'
                            : item.urgencyTag === 'today'
                              ? 'Expires Today'
                              : `${item.daysToExpiry}d left`}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>

          <div className={styles.dashCardFooter}>
            <span>
              {expiringItems.length > 3
                ? `Showing top 3 of ${expiringItems.length} batches`
                : `${expiringItems.length} tracked batch${expiringItems.length === 1 ? '' : 'es'}`}
            </span>
            <Link className={styles.dashCardFooterLink} to="/canteen-staff-dashboard/inventory/expiry">
              Open Expiry Tracking <ArrowRight size={11} />
            </Link>
          </div>
        </article>

        {/* 5. Attendance -> Attendance */}
        <article className={styles.dashCard}>
          <div className={styles.dashCardHeader}>
            <div className={styles.dashCardTitleGroup}>
              <span className={styles.dashCardIcon}>
                <CheckCheck size={15} />
              </span>
              <div className={styles.dashCardTitleCopy}>
                <strong>Attendance</strong>
                <small>Today&apos;s status &amp; recent logs</small>
              </div>
            </div>
            <div className={styles.dashCardHeaderRight}>
              <Link className={styles.dashViewAllLink} to="/canteen-staff-dashboard/attendance">
                View All <ArrowRight size={12} />
              </Link>
            </div>
          </div>

          <div className={styles.dashCardBody}>
            {hrLoading && !todayAttendance && attendanceLogs.length === 0 ? (
              <div className={styles.dashCardState}>
                <span>Loading attendance records...</span>
              </div>
            ) : hrErrors.attendance ? (
              <div className={`${styles.dashCardState} ${styles.dashCardStateError}`}>
                <AlertCircle size={18} />
                <strong>Unable to load attendance</strong>
                <span>{hrErrors.attendance}</span>
              </div>
            ) : (
              <>
                <div className={styles.dashPreviewRow}>
                  <div className={styles.dashPreviewMain}>
                    <div className={styles.dashPreviewTitle}>Today&apos;s Status</div>
                    <div className={styles.dashPreviewSub}>
                      {todayInTime
                        ? `In: ${todayInTime}${todayOutTime ? ` • Out: ${todayOutTime}` : ''}`
                        : 'Not punched in yet today'}
                    </div>
                  </div>
                  <StatusBadge status={todayAttendanceStatus} size="sm" />
                </div>

                {latestAttendanceLogs.length === 0 ? (
                  <div className={styles.dashCardState}>
                    <CalendarDays size={18} />
                    <strong>No recent attendance logs</strong>
                    <span>Check in and review your shift details in Attendance.</span>
                  </div>
                ) : (
                  <div className={styles.dashPreviewList}>
                    {latestAttendanceLogs.map((row, idx) => (
                      <div
                        className={styles.dashPreviewRow}
                        key={row.id || row.Id || `${row.rawDate || row.date || idx}`}
                      >
                        <div className={styles.dashPreviewMain}>
                          <div className={styles.dashPreviewTitle}>{row.date || row.Date || '—'}</div>
                          <div className={styles.dashPreviewSub}>
                            In: {row.inTime || row.InTime || '--'} • Out: {row.outTime || row.OutTime || '--'}
                          </div>
                        </div>
                        <StatusBadge status={row.status || row.Status || '--'} size="sm" />
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>

          <div className={styles.dashCardFooter}>
            <span>
              {attendanceLogs.length > 0
                ? `Latest ${Math.min(3, attendanceLogs.length)} of ${attendanceLogs.length} logs`
                : 'Current month logs'}
            </span>
            <Link className={styles.dashCardFooterLink} to="/canteen-staff-dashboard/attendance">
              Open Attendance <ArrowRight size={11} />
            </Link>
          </div>
        </article>

        {/* 6. Leave Management -> Leave Management */}
        <article className={styles.dashCard}>
          <div className={styles.dashCardHeader}>
            <div className={styles.dashCardTitleGroup}>
              <span className={styles.dashCardIcon}>
                <CalendarOff size={15} />
              </span>
              <div className={styles.dashCardTitleCopy}>
                <strong>Leave Management</strong>
                <small>Recent leave applications &amp; status</small>
              </div>
            </div>
            <div className={styles.dashCardHeaderRight}>
              {pendingLeaveCount > 0 && (
                <span className={styles.dashCardCountPill}>{pendingLeaveCount} pending</span>
              )}
              <Link className={styles.dashViewAllLink} to="/canteen-staff-dashboard/leave">
                View All <ArrowRight size={12} />
              </Link>
            </div>
          </div>

          <div className={styles.dashCardBody}>
            {hrLoading && leaveHistory.length === 0 ? (
              <div className={styles.dashCardState}>
                <span>Loading leave records...</span>
              </div>
            ) : hrErrors.leave ? (
              <div className={`${styles.dashCardState} ${styles.dashCardStateError}`}>
                <AlertCircle size={18} />
                <strong>Unable to load leave records</strong>
                <span>{hrErrors.leave}</span>
              </div>
            ) : latestLeaveRecords.length === 0 ? (
              <div className={styles.dashCardState}>
                <CalendarOff size={18} />
                <strong>No leave applications yet</strong>
                <span>Apply for leave and track approvals in Leave Management.</span>
              </div>
            ) : (
              <div className={styles.dashPreviewList}>
                {latestLeaveRecords.map((leave, idx) => (
                  <div
                    className={styles.dashPreviewRow}
                    key={leave.id || leave.leaveRequestId || leave.Id || idx}
                  >
                    <div className={styles.dashPreviewMain}>
                      <div className={styles.dashPreviewTitle}>{getLeaveTypeLabel(leave)}</div>
                      <div className={styles.dashPreviewSub}>
                        {formatDate(leave.startDate)}
                        {leave.endDate && leave.endDate !== leave.startDate
                          ? ` – ${formatDate(leave.endDate)}`
                          : ''}
                      </div>
                    </div>
                    <StatusBadge status={leave.status || 'Pending'} size="sm" />
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className={styles.dashCardFooter}>
            <span>
              {leaveHistory.length > MAX_CARD_ITEMS
                ? `Showing latest ${MAX_CARD_ITEMS} of ${leaveHistory.length}`
                : `${pendingLeaveCount} pending • ${leaveHistory.length} total`}
            </span>
            <Link className={styles.dashCardFooterLink} to="/canteen-staff-dashboard/leave">
              Open Leave Management <ArrowRight size={11} />
            </Link>
          </div>
        </article>
      </section>
    </div>
  );
};

export default StaffDashboardPage;
