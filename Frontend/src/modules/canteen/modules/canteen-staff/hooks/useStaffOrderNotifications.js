import { useState, useEffect, useCallback, useRef } from 'react';
import { useAuth } from '../../../app/providers/AuthProvider';
import { subscribeToOrderSync } from '../../../utils/orderSync';
import { useStaffOutlet } from './useStaffOutlet';
import {
  staffOrderService,
  normalizeOrder,
  cleanOutletId,
  isStatusAccepted,
  isStatusPlaced,
  isOrderApprovedForStaff
} from '../services/staffOrderService';

const DISPLAY_DURATION_MS = 30000;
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

const formatTokenValue = (order) => {
  const raw = String(order?.token || order?.orderNumber || order?.id || '—').trim();
  return raw.replace(/^token\s*:\s*/i, '');
};

const sortAcceptedChronologically = (list) => {
  return [...list].sort((a, b) => {
    const timeA = new Date(a.acceptedAt || a.updatedAt || a.orderDate || a.createdAt || 0).getTime() || 0;
    const timeB = new Date(b.acceptedAt || b.updatedAt || b.orderDate || b.createdAt || 0).getTime() || 0;
    if (timeA !== timeB) return timeA - timeB;
    return String(a.id).localeCompare(String(b.id));
  });
};

/**
 * Monitors accepted orders for authenticated Canteen Staff across all Staff routes.
 * Delivers immediate top-center floating notifications when orders enter Accepted state
 * via live backend sync or cross-tab BroadcastChannel updates, without duplicating
 * existing orders or mutating order records.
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
  const [secondsLeft, setSecondsLeft] = useState(30);
  const [isExiting, setIsExiting] = useState(false);

  const statusByOrderIdRef = useRef(new Map());
  const notifiedOrderIdsRef = useRef(new Set());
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
    setIsExiting(true);
    hideTimerRef.current = setTimeout(() => {
      setActiveNotification(null);
      setIsExiting(false);
      hideTimerRef.current = null;
    }, FADE_OUT_MS);
  }, [clearDisplayTimers]);

  const presentOrders = useCallback((acceptedOrders) => {
    if (!Array.isArray(acceptedOrders) || acceptedOrders.length === 0) return;

    const ordered = sortAcceptedChronologically(acceptedOrders);
    ordered.forEach((o) => {
      if (o?.id !== undefined && o?.id !== null && String(o.id) !== '') {
        notifiedOrderIdsRef.current.add(String(o.id));
        statusByOrderIdRef.current.set(String(o.id), o.status);
      }
    });

    const latestOrder = ordered[ordered.length - 1];
    if (!latestOrder) return;

    clearDisplayTimers();

    const uniqueKey = `${latestOrder.id || 'order'}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setActiveNotification({
      id: String(latestOrder.id || ''),
      key: uniqueKey,
      orderName: formatOrderName(latestOrder),
      token: formatTokenValue(latestOrder)
    });
    setSecondsLeft(30);
    setIsExiting(false);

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
      setActiveNotification(null);
      setIsExiting(false);
    }, DISPLAY_DURATION_MS);
  }, [clearDisplayTimers]);

  const checkForNewAcceptedOrders = useCallback(async () => {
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
          // Do not retroactively alert orders already Accepted or beyond before portal mount.
          // Placed orders remain un-notified so Cashier acceptance triggers immediately.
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
          isOrderApprovedForStaff(order) &&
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
      return undefined;
    }

    checkForNewAcceptedOrders();

    // Customer order creation NEVER triggers staff notifications; only record Placed baseline quietly.
    const handleSyncedOrderCreate = (rawOrder) => {
      if (!rawOrder) return;
      const order = normalizeOrder(rawOrder?.order || rawOrder);
      const oid = String(order?.id || '');
      if (!oid) return;
      statusByOrderIdRef.current.set(oid, order.status);
    };

    const handleSyncedOrderUpdate = (rawOrder) => {
      if (!rawOrder) {
        checkForNewAcceptedOrders();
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

      const order = normalizeOrder(rawOrder?.order || rawOrder);
      const oid = String(order?.id || '');
      if (!oid) {
        checkForNewAcceptedOrders();
        return;
      }

      if (!isOrderInCurrentOutlet(order)) return;

      const prevStatus = statusByOrderIdRef.current.get(oid);
      statusByOrderIdRef.current.set(oid, order.status);

      if (
        isOrderApprovedForStaff(order) &&
        isStatusAccepted(order.status) &&
        !notifiedOrderIdsRef.current.has(oid) &&
        (prevStatus === undefined || isStatusPlaced(prevStatus) || !isStatusAccepted(prevStatus))
      ) {
        presentOrders([order]);
      }
    };

    const unsubscribeSync = subscribeToOrderSync(handleSyncedOrderUpdate, handleSyncedOrderCreate);

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        checkForNewAcceptedOrders();
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    const pollTimer = setInterval(() => {
      checkForNewAcceptedOrders();
    }, POLL_INTERVAL_MS);

    return () => {
      clearInterval(pollTimer);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      unsubscribeSync();
    };
  }, [
    isAuthenticatedStaff,
    checkForNewAcceptedOrders,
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
