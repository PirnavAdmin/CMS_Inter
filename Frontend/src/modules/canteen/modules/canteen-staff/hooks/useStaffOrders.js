import { useState, useEffect, useCallback, useRef } from 'react';
import { useLiveModuleSync } from '@/hooks/useLiveModuleSync.js';
import notificationHubService from '@/services/notificationHubService.js';
import {
  staffOrderService,
  cleanOutletId,
  normalizeOrder,
  isStatusPreparing,
  isStatusReady,
  getSessionPrepMeta,
  setSessionPrepMeta,
  clearSessionPrepMeta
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
      p.prepDurationSeconds !== n.prepDurationSeconds ||
      p.prepDurationFormatted !== n.prepDurationFormatted ||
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
  const hydratedCompletedMetaRef = useRef(new Map());
  const hydratingOrderIdsRef = useRef(new Set());

  const userIdentityKey = `${user?.id ?? user?.username ?? ''}:${activeOutletId ?? ''}`;
  useEffect(() => {
    hydratedPrepStartRef.current.clear();
    hydratedCompletedMetaRef.current.clear();
    hydratingOrderIdsRef.current.clear();
    clearSessionPrepMeta();
  }, [userIdentityKey]);

  const loadOrders = useCallback(async (isManualRefresh = false) => {
    if (isStaffRestricted && !activeOutletId) {
      setOrders([]);
      setError(outletsError || null);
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

      const [allRes, kdsRes] = await Promise.allSettled([
        staffOrderService.getAllOrders(params),
        staffOrderService.getKdsOrders(params)
      ]);

      if (allRes.status !== 'fulfilled' && kdsRes.status !== 'fulfilled') {
        throw allRes.reason || kdsRes.reason || new Error('Unable to load orders from server.');
      }

      const baseList = allRes.status === 'fulfilled' && Array.isArray(allRes.value) ? allRes.value : [];
      const kdsList = kdsRes.status === 'fulfilled' && Array.isArray(kdsRes.value) ? kdsRes.value : [];

      const kdsById = new Map();
      for (const kOrder of kdsList) {
        if (kOrder?.id) {
          kdsById.set(String(kOrder.id), kOrder);
        }
      }

      const mergedById = new Map();
      for (const order of baseList) {
        const oid = String(order?.id ?? '');
        if (!oid) continue;
        const kdsMatch = kdsById.get(oid);
        if (kdsMatch) {
          kdsById.delete(oid);
          const mergedStart = kdsMatch.prepStartedAt || order.prepStartedAt || null;
          const mergedEnd = kdsMatch.prepCompletedAt || order.prepCompletedAt || null;
          const mergedDur = kdsMatch.prepDurationSeconds || order.prepDurationSeconds || 0;
          const mergedFormatted = kdsMatch.prepDurationFormatted || order.prepDurationFormatted || '';
          const mergedTimeline =
            Array.isArray(kdsMatch.timeline) && kdsMatch.timeline.length >= (order.timeline?.length || 0)
              ? kdsMatch.timeline
              : order.timeline;
          mergedById.set(oid, {
            ...order,
            ...kdsMatch,
            items: Array.isArray(kdsMatch.items) && kdsMatch.items.length > 0 ? kdsMatch.items : order.items,
            timeline: mergedTimeline,
            prepStartedAt: mergedStart,
            preparationStartedAt: mergedStart,
            prepCompletedAt: mergedEnd,
            preparationCompletedAt: mergedEnd,
            prepDurationSeconds: mergedDur,
            prepDurationFormatted: mergedFormatted,
            configuredPrepMinutes: kdsMatch.configuredPrepMinutes ?? order.configuredPrepMinutes ?? null
          });
        } else {
          mergedById.set(oid, order);
        }
      }
      for (const [oid, remainingKds] of kdsById.entries()) {
        mergedById.set(oid, remainingKds);
      }

      const freshList = Array.from(mergedById.values());

      const outletFilteredList = freshList.filter(isOrderInCurrentOutlet).map((order) => {
        const oid = String(order.id || '');
        if (!oid) return order;
        const next = { ...order };

        if (next.prepStartedAt) {
          hydratedPrepStartRef.current.set(oid, next.prepStartedAt);
          setSessionPrepMeta(oid, { prepStartedAt: next.prepStartedAt });
        } else {
          const cachedStart =
            hydratedPrepStartRef.current.get(oid) ||
            getSessionPrepMeta(oid)?.prepStartedAt ||
            null;
          if (cachedStart && (isStatusPreparing(next.status) || isStatusReady(next.status))) {
            next.prepStartedAt = cachedStart;
            next.preparationStartedAt = cachedStart;
          }
        }

        if (isStatusReady(next.status)) {
          if (next.prepCompletedAt || next.prepDurationFormatted) {
            const doneMeta = {
              prepStartedAt: next.prepStartedAt || null,
              prepCompletedAt: next.prepCompletedAt || null,
              prepDurationSeconds: next.prepDurationSeconds || 0,
              prepDurationFormatted: next.prepDurationFormatted || ''
            };
            hydratedCompletedMetaRef.current.set(oid, doneMeta);
            setSessionPrepMeta(oid, doneMeta);
          } else {
            const cachedDone =
              hydratedCompletedMetaRef.current.get(oid) ||
              getSessionPrepMeta(oid) ||
              null;
            if (cachedDone) {
              next.prepStartedAt = next.prepStartedAt || cachedDone.prepStartedAt;
              next.preparationStartedAt = next.prepStartedAt;
              next.prepCompletedAt = next.prepCompletedAt || cachedDone.prepCompletedAt;
              next.preparationCompletedAt = next.prepCompletedAt;
              next.prepDurationSeconds = next.prepDurationSeconds || cachedDone.prepDurationSeconds;
              next.prepDurationFormatted = next.prepDurationFormatted || cachedDone.prepDurationFormatted;
            }
          }
        }

        return next;
      });

      setOrders((prevOrders) => {
        if (areOrdersEqual(prevOrders, outletFilteredList)) {
          return prevOrders;
        }
        return outletFilteredList;
      });

      // Hydrate exact backend preparation timestamps from detail endpoint when summary list payload omits them
      // (covers both active Preparing tickets and recently Ready for Pickup tickets after page refresh).
      const missingPrepOrders = outletFilteredList.filter((order) => {
        if (!order?.id || hydratingOrderIdsRef.current.has(String(order.id))) return false;
        if (isStatusPreparing(order.status) && !order.prepStartedAt) return true;
        if (isStatusReady(order.status) && (!order.prepCompletedAt || !order.prepStartedAt)) return true;
        return false;
      }).slice(0, 12);

      missingPrepOrders.forEach((order) => {
        const oid = String(order.id);
        hydratingOrderIdsRef.current.add(oid);
        staffOrderService
          .getOrderById(order.id)
          .then((detailed) => {
            if (!detailed) return;
            const resolvedStart = detailed.prepStartedAt || order.prepStartedAt || null;
            const resolvedEnd = detailed.prepCompletedAt || order.prepCompletedAt || null;
            if (resolvedStart) {
              hydratedPrepStartRef.current.set(oid, resolvedStart);
            }
            if (isStatusReady(detailed.status || order.status) && (resolvedEnd || detailed.prepDurationFormatted)) {
              hydratedCompletedMetaRef.current.set(oid, {
                prepStartedAt: resolvedStart,
                prepCompletedAt: resolvedEnd,
                prepDurationSeconds: detailed.prepDurationSeconds || 0,
                prepDurationFormatted: detailed.prepDurationFormatted || ''
              });
            }
            if (resolvedStart || resolvedEnd || detailed.prepDurationFormatted) {
              setOrders((prev) =>
                prev.map((o) =>
                  String(o.id) === oid
                    ? {
                        ...o,
                        ...detailed,
                        prepStartedAt: resolvedStart,
                        preparationStartedAt: resolvedStart,
                        prepCompletedAt: resolvedEnd,
                        preparationCompletedAt: resolvedEnd
                      }
                    : o
                )
              );
            }
          })
          .catch((detailErr) => {
            console.warn('Unable to hydrate preparation timestamp:', detailErr?.message || detailErr);
          })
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
      const candidateId = candidate?.id ?? candidate?.Id ?? candidate?.orderId ?? candidate?.OrderId;
      if (candidate && typeof candidate === 'object' && candidateId) {
        const normalized = normalizeOrder({ ...candidate, id: candidateId });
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
          if (isStatusReady(normalized.status)) {
            if (normalized.prepCompletedAt || normalized.prepDurationFormatted) {
              hydratedCompletedMetaRef.current.set(oid, {
                prepStartedAt: normalized.prepStartedAt || null,
                prepCompletedAt: normalized.prepCompletedAt || null,
                prepDurationSeconds: normalized.prepDurationSeconds || 0,
                prepDurationFormatted: normalized.prepDurationFormatted || ''
              });
            } else {
              const cachedDone = hydratedCompletedMetaRef.current.get(oid);
              if (cachedDone) {
                normalized.prepStartedAt = normalized.prepStartedAt || cachedDone.prepStartedAt;
                normalized.preparationStartedAt = normalized.prepStartedAt;
                normalized.prepCompletedAt = normalized.prepCompletedAt || cachedDone.prepCompletedAt;
                normalized.preparationCompletedAt = normalized.prepCompletedAt;
                normalized.prepDurationSeconds = normalized.prepDurationSeconds || cachedDone.prepDurationSeconds;
                normalized.prepDurationFormatted = normalized.prepDurationFormatted || cachedDone.prepDurationFormatted;
              }
            }
          }
          setOrders((prev) => {
            const exists = prev.some((o) => String(o.id) === oid);
            if (exists) {
              return prev.map((o) => {
                if (String(o.id) !== oid) return o;
                const keepPrepStart = normalized.prepStartedAt || o.prepStartedAt || null;
                const keepPrepEnd = normalized.prepCompletedAt || o.prepCompletedAt || null;
                return {
                  ...o,
                  ...normalized,
                  customer:
                    normalized.customer?.name && normalized.customer.name !== 'Customer'
                      ? normalized.customer
                      : o.customer,
                  items: Array.isArray(normalized.items) && normalized.items.length > 0 ? normalized.items : o.items,
                  timeline:
                    Array.isArray(normalized.timeline) && normalized.timeline.length >= (o.timeline?.length || 0)
                      ? normalized.timeline
                      : o.timeline,
                  prepStartedAt: keepPrepStart,
                  preparationStartedAt: keepPrepStart,
                  prepCompletedAt: keepPrepEnd,
                  preparationCompletedAt: keepPrepEnd,
                  prepDurationSeconds: normalized.prepDurationSeconds || o.prepDurationSeconds || 0,
                  prepDurationFormatted: normalized.prepDurationFormatted || o.prepDurationFormatted || ''
                };
              });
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

    const unsubscribeBackendOrders = notificationHubService.subscribeCanteenOrderUpdates(() => {
      loadOrders(false);
    });

    return () => {
      unsubscribeBackendOrders?.();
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

  useLiveModuleSync('Canteen', () => {
    loadOrders(false);
  });

  const operatorName = user?.fullName || user?.username || user?.name || 'Staff';

  const ordersRef = useRef(orders);
  ordersRef.current = orders;

  const startPreparation = useCallback(async (orderId) => {
    const existing = ordersRef.current.find((o) => String(o.id) === String(orderId)) || null;
    const updated = await staffOrderService.startOrderPreparation(orderId, operatorName, existing);
    if (updated?.prepStartedAt) {
      hydratedPrepStartRef.current.set(String(orderId), updated.prepStartedAt);
      setSessionPrepMeta(orderId, { prepStartedAt: updated.prepStartedAt });
    }
    setOrders((prev) => prev.map((o) => String(o.id) === String(orderId) ? updated : o));
    return updated;
  }, [operatorName]);

  const markReadyForPickup = useCallback(async (orderId) => {
    const existing = ordersRef.current.find((o) => String(o.id) === String(orderId)) || null;
    const updated = await staffOrderService.markReadyForPickup(orderId, operatorName, existing);
    if (updated?.prepStartedAt) {
      hydratedPrepStartRef.current.set(String(orderId), updated.prepStartedAt);
    }
    if (updated?.prepCompletedAt || updated?.prepDurationFormatted) {
      const doneMeta = {
        prepStartedAt: updated.prepStartedAt || existing?.prepStartedAt || null,
        prepCompletedAt: updated.prepCompletedAt || null,
        prepDurationSeconds: updated.prepDurationSeconds || 0,
        prepDurationFormatted: updated.prepDurationFormatted || ''
      };
      hydratedCompletedMetaRef.current.set(String(orderId), doneMeta);
      setSessionPrepMeta(orderId, doneMeta);
    }
    setOrders((prev) => prev.map((o) => String(o.id) === String(orderId) ? updated : o));
    return updated;
  }, [operatorName]);

  const advanceOrderStatus = useCallback(async (orderId, nextStatus, note = '') => {
    if (isStatusPreparing(nextStatus)) {
      return startPreparation(orderId);
    }
    if (isStatusReady(nextStatus)) {
      return markReadyForPickup(orderId);
    }
    const updated = await staffOrderService.updateOrderStatus(orderId, nextStatus, note, operatorName);
    setOrders((prev) => prev.map((o) => String(o.id) === String(orderId) ? updated : o));
    return updated;
  }, [operatorName, startPreparation, markReadyForPickup]);

  const acceptOrder = useCallback(async (orderId) => {
    const updated = await staffOrderService.acceptOrder(orderId, operatorName);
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
