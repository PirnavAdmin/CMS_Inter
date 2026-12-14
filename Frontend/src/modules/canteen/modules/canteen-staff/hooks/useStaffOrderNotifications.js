import { useState, useEffect, useCallback, useRef } from 'react';
import { useAuth } from '../../../app/providers/AuthProvider';
import { subscribeToOrderSync } from '../../../utils/orderSync';
import { soundService } from '../../../services/soundService';
import notificationHubService from '@/services/notificationHubService.js';
import { formatCurrency, formatDateTime, isSameIstDate, parseUtcDate } from '../../../utils/formatters';
import { useStaffOutlet } from './useStaffOutlet';
import {
  staffOrderService,
  normalizeOrder,
  cleanOutletId,
  isStatusAccepted,
  isStatusPlaced
} from '../services/staffOrderService';

const DISPLAY_DURATION_MS = 9000;
const DISPLAY_DURATION_SECONDS = Math.round(DISPLAY_DURATION_MS / 1000);
const FADE_OUT_MS = 280;
const POLL_INTERVAL_MS = 3000;

const formatOrderName = (order) => {
  const items = Array.isArray(order?.items) ? order.items : [];
  if (items.length === 0) {
    return order?.orderNumber || order?.token || 'New Canteen Order';
  }
  const firstName = String(items[0]?.name || 'Order Item').trim();
  if (items.length === 1) {
    const qty = Number(items[0]?.quantity || 1);
    return qty > 1 ? `${firstName} × ${qty}` : firstName;
  }
  return `${firstName} +${items.length - 1} more`;
};

const formatItemsSummary = (order) => {
  const items = Array.isArray(order?.items) ? order.items : [];
  if (items.length === 0) {
    return order?.orderNumber ? `Order ${order.orderNumber}` : 'New Canteen Order';
  }
  return items
    .map((item) => {
      const name = String(item?.name || 'Item').trim();
      const qty = Number(item?.quantity || 1);
      return qty > 1 ? `${name} × ${qty}` : name;
    })
    .join(', ');
};

const formatTokenValue = (order) => {
  const raw = String(order?.token || order?.orderNumber || order?.id || '—').trim();
  return raw.replace(/^token\s*:\s*/i, '');
};

const getOrderTimestampMs = (order) => {
  // OrderDate/CreatedAt are persisted at creation. Status timestamps must never
  // make an old order look new.
  const rawTime = order?.createdAt || order?.orderDate || null;
  if (!rawTime) return 0;
  const parsed = parseUtcDate(rawTime);
  if (parsed) return parsed.getTime();
  const ms = new Date(rawTime).getTime();
  return Number.isNaN(ms) ? 0 : ms;
};

const isOrderCreatedToday = (order) => {
  const createdAt = order?.createdAt || order?.orderDate;
  return Boolean(createdAt && parseUtcDate(createdAt) && isSameIstDate(createdAt));
};

const compareOrdersChronologically = (a, b) => {
  const timeA = getOrderTimestampMs(a);
  const timeB = getOrderTimestampMs(b);
  if (timeA !== timeB) return timeA - timeB;
  const numA = Number(a?.id);
  const numB = Number(b?.id);
  if (Number.isFinite(numA) && Number.isFinite(numB) && numA !== numB) {
    return numA - numB;
  }
  return String(a?.id || '').localeCompare(String(b?.id || ''));
};

const isCandidateNewerOrEqual = (candidateOrder, currentNotif) => {
  if (!currentNotif) return true;
  const candidateTs = getOrderTimestampMs(candidateOrder);
  const currentTs = currentNotif.orderTimestampMs || 0;
  if (candidateTs !== currentTs) {
    return candidateTs > currentTs;
  }
  const candNum = Number(candidateOrder?.id);
  const currNum = Number(currentNotif.id);
  if (Number.isFinite(candNum) && Number.isFinite(currNum)) {
    return candNum >= currNum;
  }
  return String(candidateOrder?.id || '').localeCompare(String(currentNotif.id || '')) >= 0;
};

/**
 * Monitors new backend orders for authenticated Canteen Staff across all Staff routes.
 * Maintains a single bottom-right active notification popup: when multiple orders arrive
 * together or in quick succession, only the newest order (by backend timestamp) is displayed,
 * replacing any previous popup immediately while preserving all orders in KDS and Order Management.
 */
export const useStaffOrderNotifications = () => {
  const { user } = useAuth();
  const { selectedOutlet, outletsLoading, isStaffRestricted, isOrderInCurrentOutlet } = useStaffOutlet();

  const roleStr = String(user?.role || '').toUpperCase();
  const roleCodeStr = String(user?.roleCode || '').toUpperCase();
  const isAuthenticatedStaff = Boolean(
    user &&
      (roleStr.includes('CHEF') ||
        roleStr.includes('STAFF') ||
        roleCodeStr === 'CANTEEN_CHEF' ||
        roleCodeStr === 'CANTEEN_STAFF')
  );

  const [activeNotification, setActiveNotification] = useState(null);
  const [secondsLeft, setSecondsLeft] = useState(DISPLAY_DURATION_SECONDS);
  const [isExiting, setIsExiting] = useState(false);

  const activeNotificationRef = useRef(null);
  const latestPresentedOrderRef = useRef(null);
  const statusByOrderIdRef = useRef(new Map());
  const notifiedOrderIdsRef = useRef(new Set());
  const handledBackendEventIdsRef = useRef(new Set());
  const processingOrderIdsRef = useRef(new Set());
  const baselineInitializedRef = useRef(false);
  const prevOutletRef = useRef(selectedOutlet);
  const isFetchingRef = useRef(false);

  const countdownIntervalRef = useRef(null);
  const exitTimerRef = useRef(null);
  const hideTimerRef = useRef(null);

  const clearDisplayTimers = useCallback(() => {
    if (countdownIntervalRef.current) {
      clearInterval(countdownIntervalRef.current);
      countdownIntervalRef.current = null;
    }
    if (exitTimerRef.current) {
      clearTimeout(exitTimerRef.current);
      exitTimerRef.current = null;
    }
    if (hideTimerRef.current) {
      clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
  }, []);

  const dismissNotification = useCallback(() => {
    clearDisplayTimers();
    if (!activeNotificationRef.current) return;
    setIsExiting(true);
    hideTimerRef.current = setTimeout(() => {
      activeNotificationRef.current = null;
      setActiveNotification(null);
      setIsExiting(false);
      hideTimerRef.current = null;
    }, FADE_OUT_MS);
  }, [clearDisplayTimers]);

  const presentOrders = useCallback(
    (acceptedOrders) => {
      if (!Array.isArray(acceptedOrders) || acceptedOrders.length === 0) return;

      const freshOrders = [];
      const seenBatchIds = new Set();

      const sorted = [...acceptedOrders].sort(compareOrdersChronologically);
      sorted.forEach((order) => {
        const oid = String(order?.id || '').trim();
        if (!oid || seenBatchIds.has(oid) || notifiedOrderIdsRef.current.has(oid)) {
          return;
        }
        seenBatchIds.add(oid);
        statusByOrderIdRef.current.set(oid, order.status);
        freshOrders.push(order);
      });

      if (freshOrders.length === 0) return;

      // Pick strictly the newest order by actual backend timestamp (never queue multiple popups)
      const latestOrder = freshOrders[freshOrders.length - 1];
      if (!latestOrder) return;

      if (
        latestPresentedOrderRef.current &&
        compareOrdersChronologically(latestOrder, latestPresentedOrderRef.current) < 0
      ) {
        return;
      }

      // Guard against out-of-order delayed events overwriting an even newer visible notification
      if (
        activeNotificationRef.current &&
        !isCandidateNewerOrEqual(latestOrder, activeNotificationRef.current)
      ) {
        return;
      }

      clearDisplayTimers();

      const now = Date.now();
      const uniqueKey = `${latestOrder.id || 'order'}-${now}-${Math.random().toString(36).slice(2, 7)}`;
      const customerName = String(
        latestOrder?.customer?.name || latestOrder?.customerName || 'Customer'
      ).trim();
      const orderType = String(latestOrder?.orderType || 'Pickup').trim();
      const totalAmt = Number(latestOrder?.totalAmount ?? 0);
      const orderDetails =
        totalAmt > 0
          ? `${orderType} • ${formatCurrency(totalAmt)}`
          : `${orderType} • Ready for kitchen`;

      const nextNotification = {
        id: String(latestOrder.id || ''),
        key: uniqueKey,
        orderNumber: latestOrder.orderNumber || '',
        token: formatTokenValue(latestOrder),
        customerName,
        orderName: formatOrderName(latestOrder),
        itemsSummary: formatItemsSummary(latestOrder),
        orderDetails,
        orderDateTime: formatDateTime(latestOrder.createdAt || latestOrder.orderDate),
        message: 'New order ready for kitchen preparation',
        orderTimestampMs: getOrderTimestampMs(latestOrder)
      };

      activeNotificationRef.current = nextNotification;
      latestPresentedOrderRef.current = latestOrder;
      setActiveNotification(nextNotification);
      // Mark only after the notification has been prepared and handed to React.
      freshOrders.forEach((order) => notifiedOrderIdsRef.current.add(String(order.id)));
      setSecondsLeft(DISPLAY_DURATION_SECONDS);
      setIsExiting(false);

      if (soundService.isSoundEnabled()) {
        soundService.playNewOrderSound();
      }

      const startedAt = Date.now();
      countdownIntervalRef.current = setInterval(() => {
        const elapsed = Date.now() - startedAt;
        const remaining = Math.max(1, Math.ceil((DISPLAY_DURATION_MS - elapsed) / 1000));
        setSecondsLeft(remaining);
      }, 250);

      exitTimerRef.current = setTimeout(() => {
        setIsExiting(true);
        exitTimerRef.current = null;
      }, DISPLAY_DURATION_MS - FADE_OUT_MS);

      hideTimerRef.current = setTimeout(() => {
        clearDisplayTimers();
        activeNotificationRef.current = null;
        setActiveNotification(null);
        setIsExiting(false);
      }, DISPLAY_DURATION_MS);
    },
    [clearDisplayTimers]
  );

  const checkForNewOrders = useCallback(async () => {
    if (!isAuthenticatedStaff) return;
    if (isStaffRestricted && !selectedOutlet) {
      clearDisplayTimers();
      setActiveNotification(null);
      statusByOrderIdRef.current.clear();
      baselineInitializedRef.current = false;
      return;
    }
    if (outletsLoading && !selectedOutlet) return;
    if (isFetchingRef.current) return;

    isFetchingRef.current = true;
    try {
      const targetId = cleanOutletId(selectedOutlet);
      const params = (targetId && selectedOutlet !== 'ALL') ? { outletId: targetId } : {};
      const allOrders = await staffOrderService.getAllOrders(params);
      const outletOrders = (Array.isArray(allOrders) ? allOrders : []).filter(isOrderInCurrentOutlet);

      if (!baselineInitializedRef.current) {
        statusByOrderIdRef.current.clear();
        outletOrders.forEach((order) => {
          const oid = String(order.id || '');
          if (!oid) return;
          statusByOrderIdRef.current.set(oid, order.status);
          // Only orders already Accepted or beyond predate this listener.
          // Placed/Pending orders must NOT be marked notified yet so that when
          // the Cashier later accepts them, the kitchen notification triggers once.
          if (!isStatusPlaced(order.status)) {
            notifiedOrderIdsRef.current.add(oid);
          }
        });
        baselineInitializedRef.current = true;
        return;
      }

      const newlyAccepted = [];
      outletOrders.forEach((order) => {
        const oid = String(order.id || '');
        if (!oid) return;
        const prevStatus = statusByOrderIdRef.current.get(oid);

        if (
          isOrderCreatedToday(order) &&
          isStatusAccepted(order.status) &&
          !notifiedOrderIdsRef.current.has(oid) &&
          (prevStatus === undefined || isStatusPlaced(prevStatus) || !isStatusAccepted(prevStatus))
        ) {
          newlyAccepted.push(order);
        }

        statusByOrderIdRef.current.set(oid, order.status);
      });

      if (newlyAccepted.length > 0) {
        presentOrders(newlyAccepted);
        newlyAccepted.forEach((acceptedOrder) => {
          window.dispatchEvent(new CustomEvent('cms:order_updated', { detail: acceptedOrder }));
        });
      }
    } catch {
      // Transient polling errors do not disrupt active staff pages or show mock data
    } finally {
      isFetchingRef.current = false;
    }
  }, [isAuthenticatedStaff, isStaffRestricted, outletsLoading, selectedOutlet, isOrderInCurrentOutlet, presentOrders, clearDisplayTimers]);

  // Reset baseline cleanly only when switching between two concrete outlets
  useEffect(() => {
    const prevOutlet = prevOutletRef.current;
    prevOutletRef.current = selectedOutlet;
    if (prevOutlet && selectedOutlet && prevOutlet !== selectedOutlet) {
      baselineInitializedRef.current = false;
      statusByOrderIdRef.current.clear();
    }
  }, [selectedOutlet]);

  // Real-time subscription + background polling across all Canteen Staff pages
  useEffect(() => {
    if (!isAuthenticatedStaff) {
      clearDisplayTimers();
      activeNotificationRef.current = null;
      setActiveNotification(null);
      setIsExiting(false);
      return undefined;
    }

    checkForNewOrders();

    const hasCompleteOrderPayload = (rawPayload, normalized) =>
      Boolean(
        normalized?.id &&
          (normalized.outletId !== undefined || (rawPayload?.outletName ?? rawPayload?.OutletName)) &&
          Array.isArray(normalized.items) &&
          normalized.items.length > 0 &&
          (rawPayload?.token || rawPayload?.Token || rawPayload?.orderNumber || rawPayload?.OrderNumber)
      );

    const handleSyncedOrderCreate = (rawOrder) => {
      if (!rawOrder) {
        return;
      }

      const candidate = rawOrder?.order || rawOrder;
      const order = normalizeOrder(candidate);
      const oid = String(order?.id || '');
      if (!oid) {
        return;
      }

      statusByOrderIdRef.current.set(oid, order.status);

      // Customer order creation (Placed/Pending) must NEVER trigger kitchen popup or sound.
      // Only trigger if the order is already in Accepted state.
      if (isStatusAccepted(order.status)) {
        if (!isOrderCreatedToday(order)) return;
        if (!hasCompleteOrderPayload(candidate, order)) {
          checkForNewOrders();
          return;
        }
        if (isOrderInCurrentOutlet(order) && !notifiedOrderIdsRef.current.has(oid)) {
          presentOrders([order]);
        }
      }
    };

    const handleSyncedOrderUpdate = (rawOrder) => {
      if (!rawOrder) {
        checkForNewOrders();
        return;
      }

      // Same-tab StaffOrderBoard actions wrap { orderId, newStatus, updatedOrder };
      // record status quietly so staff aren't notified for their own local click.
      if (rawOrder.updatedOrder && rawOrder.orderId !== undefined) {
        const ownId = String(rawOrder.orderId);
        if (rawOrder.updatedOrder.status) {
          statusByOrderIdRef.current.set(ownId, rawOrder.updatedOrder.status);
        }
        if (isStatusAccepted(rawOrder.newStatus || rawOrder.updatedOrder.status)) {
          notifiedOrderIdsRef.current.add(ownId);
        }
        return;
      }

      const candidate = rawOrder?.order || rawOrder;
      const order = normalizeOrder(candidate);
      const oid = String(order?.id || '');
      if (!oid) {
        checkForNewOrders();
        return;
      }

      // Lightweight SignalR events (e.g. from NotificationProvider) omit items/outletId/token;
      // trigger an immediate backend fetch to verify outlet & load ticket/item details right away.
      if (!hasCompleteOrderPayload(candidate, order)) {
        if (isStatusAccepted(order.status) || !rawOrder.status) {
          checkForNewOrders();
        }
        return;
      }

      if (!isOrderInCurrentOutlet(order)) return;
      if (!isOrderCreatedToday(order)) return;

      const prevStatus = statusByOrderIdRef.current.get(oid);
      statusByOrderIdRef.current.set(oid, order.status);

      if (
        isStatusAccepted(order.status) &&
        !notifiedOrderIdsRef.current.has(oid) &&
        (prevStatus === undefined || isStatusPlaced(prevStatus) || !isStatusAccepted(prevStatus))
      ) {
        presentOrders([order]);
      }
    };

    const handleBackendOrderEvent = async (payload) => {
      const eventTitle = String(payload?.title || '').trim().toLowerCase();
      const isAcceptanceOrOrderEvent =
        !eventTitle ||
        eventTitle === 'new order received' ||
        eventTitle === 'order accepted' ||
        eventTitle.includes('accepted');
      if (!isAcceptanceOrOrderEvent) return;

      const orderId = payload?.orderId ?? payload?.id ?? payload?.entityId ?? payload?.referenceId;
      if (orderId == null) {
        checkForNewOrders();
        return;
      }
      const oid = String(orderId);
      if (notifiedOrderIdsRef.current.has(oid) || handledBackendEventIdsRef.current.has(oid) || processingOrderIdsRef.current.has(oid)) return;
      processingOrderIdsRef.current.add(oid);
      try {
        const order = await staffOrderService.getOrderById(orderId);
        if (!order?.id || !isOrderInCurrentOutlet(order)) return;
        if (!isOrderCreatedToday(order)) return;
        // Kitchen notification must trigger ONLY when backend order status is ACCEPTED
        if (!isStatusAccepted(order.status)) {
          statusByOrderIdRef.current.set(oid, order.status);
          return;
        }
        handledBackendEventIdsRef.current.add(oid);
        if (!notifiedOrderIdsRef.current.has(oid)) {
          presentOrders([order]);
        }
        statusByOrderIdRef.current.set(oid, order.status);
      } catch {
        // The regular server resync will recover the order if its detail endpoint is temporarily unavailable.
        checkForNewOrders();
      } finally {
        processingOrderIdsRef.current.delete(oid);
      }
    };

    const unsubscribeSync = subscribeToOrderSync(handleSyncedOrderUpdate, handleSyncedOrderCreate);
    const unsubscribeBackendOrders = notificationHubService.subscribeCanteenOrderUpdates(handleBackendOrderEvent);

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        checkForNewOrders();
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    const pollTimer = setInterval(() => {
      checkForNewOrders();
    }, POLL_INTERVAL_MS);

    return () => {
      clearInterval(pollTimer);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      unsubscribeSync();
      unsubscribeBackendOrders?.();
    };
  }, [
    isAuthenticatedStaff,
    checkForNewOrders,
    isOrderInCurrentOutlet,
    presentOrders,
    clearDisplayTimers
  ]);

  // Clear timers on unmount
  useEffect(() => {
    return () => {
      clearDisplayTimers();
    };
  }, [clearDisplayTimers]);

  return {
    activeNotification: isAuthenticatedStaff ? activeNotification : null,
    secondsLeft,
    isExiting,
    dismissNotification
  };
};

export default useStaffOrderNotifications;
