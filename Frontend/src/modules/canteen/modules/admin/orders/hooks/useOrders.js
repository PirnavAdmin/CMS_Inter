import { useState, useEffect, useCallback } from 'react';
import { orderService } from '../services/orderService';
import { useToast } from '../../../../app/providers/ToastProvider';
import { notifyOrderStatusUpdated } from '../../../../utils/orderSync';

export const useOrders = ({ _localDemoMode = false, outletId = 'ALL', academicYearId = null, enabled = true } = {}) => {
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const { success, error: toastError, info } = useToast();

  const loadOrders = useCallback(async () => {
    if (!enabled) {
      setOrders([]);
      setLoading(false);
      return;
    }
    try {
      setLoading(true);
      setError(null);
      const params = {};
      if (outletId && String(outletId).toUpperCase() !== 'ALL' && String(outletId) !== 'NONE') {
        params.outletId = Number(outletId);
      }
      if (academicYearId) {
        params.academicYearId = academicYearId;
      }
      const data = await orderService.getAll(params);
      setOrders(Array.isArray(data) ? data : []);
    } catch (err) {
      console.error('Failed to load orders:', err);
      setError(err.message || 'Error loading orders');
      toastError('Order Error', 'Unable to retrieve order transactions.');
    } finally {
      setLoading(false);
    }
  }, [enabled, outletId, academicYearId, toastError]);

  useEffect(() => {
    loadOrders();
    const handleOrderEvent = () => loadOrders();
    window.addEventListener('cms:order_created', handleOrderEvent);
    window.addEventListener('campus-changed', handleOrderEvent);
    window.addEventListener('academic-year-changed', handleOrderEvent);
    window.addEventListener('cms-auth-login', handleOrderEvent);
    return () => {
      window.removeEventListener('cms:order_created', handleOrderEvent);
      window.removeEventListener('campus-changed', handleOrderEvent);
      window.removeEventListener('academic-year-changed', handleOrderEvent);
      window.removeEventListener('cms-auth-login', handleOrderEvent);
    };
  }, [loadOrders]);

  const updateOrderStatus = useCallback(async (orderId, newStatus, note = '') => {
    try {
      const updated = await orderService.updateStatus(orderId, newStatus, note);
      setOrders(prev => prev.map(o => o.id === orderId ? updated : o));
      notifyOrderStatusUpdated(updated);
      success('Status Updated', `Order ${updated.token} moved to ${newStatus}.`);
      return updated;
    } catch (err) {
      toastError('Update Blocked', err.message);
      throw err;
    }
  }, [success, toastError]);

  const cancelOrder = useCallback(async (orderId, reason) => {
    try {
      const updated = await orderService.cancelOrder(orderId, reason);
      setOrders(prev => prev.map(o => o.id === orderId ? updated : o));
      notifyOrderStatusUpdated(updated);
      info('Order Cancelled', `Order ${updated.token} has been marked as Cancelled.`);
      return updated;
    } catch (err) {
      toastError('Cancellation Error', err.message);
      throw err;
    }
  }, [info, toastError]);

  const processRefund = useCallback(async (orderId) => {
    try {
      const updated = await orderService.processRefund(orderId);
      setOrders(prev => prev.map(o => o.id === orderId ? updated : o));
      success('Refund Processed', `Refund of ${updated.totalAmount} processed for order ${updated.token}.`);
      return updated;
    } catch (err) {
      toastError('Refund Failed', err.message);
      throw err;
    }
  }, [success, toastError]);

  return {
    orders,
    loading,
    error,
    updateOrderStatus,
    cancelOrder,
    processRefund,
    refreshOrders: loadOrders
  };
};

export default useOrders;
