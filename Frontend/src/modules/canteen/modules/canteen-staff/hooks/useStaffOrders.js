import { useState, useEffect, useCallback, useRef } from 'react';
import {
  staffOrderService,
  cleanOutletId,
  normalizeOrder,
  isStatusPreparing,
  isStatusReady
} from '../services/staffOrderService';
import { subscribeToOrderSync } from '../../../utils/orderSync';
import { useAuth } from '../../../app/providers/AuthProvider';
import { useStaffOutlet } from './useStaffOutlet';

/**
 * Fast shallow comparison of order arrays to prevent unnecessary React re-renders
 */
const areOrdersEqual = (prev, next) => {
  if (!Array.isArray(prev) || !Array.isArray(next)) return false;
  if (prev.length !== next.length) return false;
  for (let i = 0; i < prev.length; i++) {
    const p = prev[i];
    const n = next[i];
    if (
      p.id !== n.id ||
      p.status !== n.status ||
      p.prepStartedAt !== n.prepStartedAt ||
      p.prepCompletedAt !== n.prepCompletedAt ||
      (p.timeline?.length || 0) !== (n.timeline?.length || 0)
    ) {
      return false;
    }
  }
  return true;
};

export const useStaffOrders = (outletOverride = null) => {
  const { user } = useAuth();
  const {
    selectedOutlet: activeOutletId,
    activeOutletName,
    activeCampusName,
    outletsLoading,
    outletsError,
    isStaffRestricted,
    isOrderInCurrentOutlet
  } = useStaffOutlet();

  const currentOutletId = outletOverride ?? activeOutletId;

  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const isFetchingRef = useRef(false);
  const isFirstMountRef = useRef(true);
  const debounceTimerRef = useRef(null);
  const hydratedPrepStartRef = useRef(new Map());
  const hydratingOrderIdsRef = useRef(new Set());

  const loadOrders = useCallback(async (isManualRefresh = false) => {
    if (isStaffRestricted && !activeOutletId) {
      setOrders([]);
      setError(null);
      setLoading(false);
      isFirstMountRef.current = false;
      return;
    }
    if (outletsLoading && !currentOutletId) {
      return;
    }
    if (isFetchingRef.current) return;
    isFetchingRef.current = true;

    if (isManualRefresh || isFirstMountRef.current) {
      setLoading(true);
    }

    try {
      setError(null);
      const targetId = cleanOutletId(currentOutletId);
      const params = (targetId && currentOutletId !== 'ALL') ? { outletId: targetId } : {};
      const data = await staffOrderService.getAllOrders(params);
      const freshList = Array.isArray(data) ? data : [];

      const outletFilteredList = freshList.filter(isOrderInCurrentOutlet).map((order) => {
        const oid = String(order.id || '');
        if (!oid) return order;
        if (order.prepStartedAt) {
          hydratedPrepStartRef.current.set(oid, order.prepStartedAt);
          return order;
        }
        const cachedStart = hydratedPrepStartRef.current.get(oid);
        if (cachedStart && (isStatusPreparing(order.status) || isStatusReady(order.status))) {
          return {
            ...order,
            prepStartedAt: cachedStart,
            preparationStartedAt: cachedStart
          };
        }
        return order;
      });

      setOrders((prevOrders) => {
        if (areOrdersEqual(prevOrders, outletFilteredList)) {
          return prevOrders;
        }
        return outletFilteredList;
      });

      // Hydrate exact backend preparationStartedAt from detail endpoint for any active Preparing
      // order whose summary list payload omitted timeline/timestamp fields (e.g. after browser refresh).
      const missingPrepOrders = outletFilteredList.filter(
        (order) =>
          order?.id &&
          isStatusPreparing(order.status) &&
          !order.prepStartedAt &&
          !hydratingOrderIdsRef.current.has(String(order.id))
      );

      missingPrepOrders.forEach((order) => {
        const oid = String(order.id);
        hydratingOrderIdsRef.current.add(oid);
        staffOrderService
          .getOrderById(order.id)
          .then((detailed) => {
            if (detailed?.prepStartedAt) {
              hydratedPrepStartRef.current.set(oid, detailed.prepStartedAt);
              setOrders((prev) =>
                prev.map((o) =>
                  String(o.id) === oid
                    ? {
                        ...o,
                        ...detailed,
                        prepStartedAt: detailed.prepStartedAt,
                        preparationStartedAt: detailed.prepStartedAt
                      }
                    : o
                )
              );
            }
          })
          .catch(() => {})
          .finally(() => {
            hydratingOrderIdsRef.current.delete(oid);
          });
      });
    } catch (err) {
      console.error('Failed to load staff orders:', err);
      setOrders([]);
      setError(err.message || outletsError || 'Unable to load orders from server.');
    } finally {
      isFetchingRef.current = false;
      isFirstMountRef.current = false;
      setLoading(false);
    }
  }, [activeOutletId, currentOutletId, isStaffRestricted, outletsLoading, outletsError, isOrderInCurrentOutlet]);

  const manualRefresh = useCallback(() => {
    return loadOrders(true);
  }, [loadOrders]);

  useEffect(() => {
    loadOrders(false);

    const scheduleSyncReload = () => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }
      debounceTimerRef.current = setTimeout(() => {
        loadOrders(false);
      }, 400);
    };

    const applyIncomingOrder = (rawPayload) => {
      const candidate = rawPayload?.updatedOrder || rawPayload?.order || rawPayload;
      if (candidate && typeof candidate === 'object' && candidate.id) {
        const normalized = normalizeOrder(candidate);
        if (isOrderInCurrentOutlet(normalized)) {
          const oid = String(normalized.id);
          if (normalized.prepStartedAt) {
            hydratedPrepStartRef.current.set(oid, normalized.prepStartedAt);
          } else {
            const cachedStart = hydratedPrepStartRef.current.get(oid);
            if (cachedStart && (isStatusPreparing(normalized.status) || isStatusReady(normalized.status))) {
              normalized.prepStartedAt = cachedStart;
              normalized.preparationStartedAt = cachedStart;
            }
          }
          setOrders((prev) => {
            const exists = prev.some((o) => String(o.id) === oid);
            if (exists) {
              return prev.map((o) => (String(o.id) === oid ? { ...o, ...normalized } : o));
            }
            return [normalized, ...prev];
          });
        }
      }
      scheduleSyncReload();
    };

    const handleOrderEvent = (e) => {
      applyIncomingOrder(e?.detail);
    };

    const handleOutletEvent = () => {
      loadOrders(true);
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        loadOrders(false);
      }
    };

    window.addEventListener('cms:order_status_updated', handleOrderEvent);
    window.addEventListener('cms:order_created', handleOrderEvent);
    window.addEventListener('cms:order_updated', handleOrderEvent);
    window.addEventListener('cms:outlet_changed', handleOutletEvent);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    // Real-time cross-tab sync for new Placed orders and Cashier Acceptances
    const unsubscribeSync = subscribeToOrderSync(
      (syncedOrder) => applyIncomingOrder(syncedOrder),
      (createdOrder) => applyIncomingOrder(createdOrder)
    );

    const pollInterval = setInterval(() => {
      loadOrders(false);
    }, 4000);

    return () => {
      clearInterval(pollInterval);
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }
      window.removeEventListener('cms:order_status_updated', handleOrderEvent);
      window.removeEventListener('cms:order_created', handleOrderEvent);
      window.removeEventListener('cms:order_updated', handleOrderEvent);
      window.removeEventListener('cms:outlet_changed', handleOutletEvent);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      unsubscribeSync();
    };
  }, [loadOrders, isOrderInCurrentOutlet]);

  const operatorName = user?.fullName || user?.username || user?.name || 'Staff';

  const advanceOrderStatus = useCallback(async (orderId, nextStatus, note = '') => {
    const updated = await staffOrderService.updateOrderStatus(orderId, nextStatus, note, operatorName);
    setOrders((prev) => prev.map((o) => String(o.id) === String(orderId) ? updated : o));
    return updated;
  }, [operatorName]);

  const acceptOrder = useCallback(async (orderId) => {
    const updated = await staffOrderService.acceptOrder(orderId, operatorName);
    setOrders((prev) => prev.map((o) => String(o.id) === String(orderId) ? updated : o));
    return updated;
  }, [operatorName]);

  const ordersRef = useRef(orders);
  ordersRef.current = orders;

  const startPreparation = useCallback(async (orderId) => {
    const existing = ordersRef.current.find((o) => String(o.id) === String(orderId)) || null;
    const updated = await staffOrderService.startPreparation(orderId, operatorName, existing);
    if (updated?.prepStartedAt) {
      hydratedPrepStartRef.current.set(String(orderId), updated.prepStartedAt);
    }
    setOrders((prev) => prev.map((o) => String(o.id) === String(orderId) ? updated : o));
    return updated;
  }, [operatorName]);

  const markReadyForPickup = useCallback(async (orderId) => {
    const existing = ordersRef.current.find((o) => String(o.id) === String(orderId)) || null;
    const updated = await staffOrderService.markReadyForPickup(orderId, operatorName, existing);
    setOrders((prev) => prev.map((o) => String(o.id) === String(orderId) ? updated : o));
    return updated;
  }, [operatorName]);

  const rejectOrder = useCallback(async (orderId, reason) => {
    const updated = await staffOrderService.rejectOrder(orderId, reason, operatorName);
    setOrders((prev) => prev.map((o) => String(o.id) === String(orderId) ? updated : o));
    return updated;
  }, [operatorName]);

  const markCollected = useCallback(async (orderId) => {
    const updated = await staffOrderService.markCollected(orderId, operatorName);
    setOrders((prev) => prev.map((o) => String(o.id) === String(orderId) ? updated : o));
    return updated;
  }, [operatorName]);

  const completeOrder = useCallback(async (orderId) => {
    return markCollected(orderId);
  }, [markCollected]);

  const confirmPickupHandover = useCallback(async (orderId) => {
    return markCollected(orderId);
  }, [markCollected]);

  const metrics = staffOrderService.calculateMetrics(orders);

  return {
    orders,
    metrics,
    loading,
    error,
    selectedOutlet: currentOutletId,
    activeOutletName,
    activeCampusName,
    refreshOrders: manualRefresh,
    advanceOrderStatus,
    acceptOrder,
    startPreparation,
    markReadyForPickup,
    markCollected,
    rejectOrder,
    completeOrder,
    confirmPickupHandover
  };
};

export default useStaffOrders;
