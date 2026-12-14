import React, { createContext, useContext, useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { useAuth } from './AuthProvider';
import { useToast } from './ToastProvider';
import { notificationService } from '../../services/api/notificationService';
import { soundService } from '../../services/soundService';
import { notifyOrderStatusUpdated } from '../../utils/orderSync';
import notificationHubService from '@/services/notificationHubService.js';

const NotificationContext = createContext(null);

export const NotificationProvider = ({ children }) => {
  const { isAuthenticated, user } = useAuth();
  const roleStr = String(user?.role || '').toUpperCase();
  const roleCodeStr = String(user?.roleCode || '').toUpperCase();
  const isKitchenStaff = Boolean(
    user &&
      !roleStr.includes('CASHIER') &&
      !roleStr.includes('MANAGER') &&
      !roleStr.includes('ADMIN') &&
      (roleStr.includes('CHEF') ||
        roleStr.includes('STAFF') ||
        roleCodeStr === 'CANTEEN_CHEF' ||
        roleCodeStr === 'CANTEEN_STAFF')
  );
  const toast = useToast();
  const toastRef = useRef(toast);

  useEffect(() => {
    toastRef.current = toast;
  }, [toast]);

  const [notifications, setNotifications] = useState([]);
  const [totalCount, setTotalCount] = useState(0);
  const [unreadCounts, setUnreadCounts] = useState({
    totalUnread: 0,
    orderUnread: 0,
    inventoryUnread: 0,
    systemUnread: 0,
  });
  const [isConnected, setIsConnected] = useState(false);
  const [loading, setLoading] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(soundService.isSoundEnabled());

  const fetchNotifications = useCallback(async (params = { page: 1, pageSize: 20 }) => {
    if (!isAuthenticated) return;
    try {
      setLoading(true);
      const data = await notificationService.getNotifications(params);
      if (data && data.items) {
        setNotifications(data.items);
        setTotalCount(data.totalCount || data.items.length);
      } else if (Array.isArray(data)) {
        setNotifications(data);
        setTotalCount(data.length);
      }
    } catch (err) {
      console.warn('Failed to fetch notifications:', err?.message);
    } finally {
      setLoading(false);
    }
  }, [isAuthenticated]);

  const fetchUnreadCounts = useCallback(async () => {
    if (!isAuthenticated) return;
    try {
      const counts = await notificationService.getUnreadCounts();
      if (counts) {
        setUnreadCounts(counts);
      }
    } catch {
      // ignore fallback error
    }
  }, [isAuthenticated]);

  const markAsRead = useCallback(async (id) => {
    try {
      await notificationService.markAsRead(id);
      setNotifications((prev) =>
        prev.map((n) => (String(n.id ?? n.notificationId) === String(id) ? { ...n, isRead: true } : n))
      );
      setUnreadCounts((prev) => ({
        ...prev,
        totalUnread: Math.max(0, (prev.totalUnread || 0) - 1),
      }));
    } catch (err) {
      console.warn('Failed to mark notification as read:', err?.message);
    }
  }, []);

  const markAllAsRead = useCallback(async () => {
    try {
      await notificationService.markAllAsRead();
      setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
      setUnreadCounts({ totalUnread: 0, orderUnread: 0, inventoryUnread: 0, systemUnread: 0 });
    } catch (err) {
      console.warn('Failed to mark all notifications as read:', err?.message);
    }
  }, []);

  const deleteNotification = useCallback(async (id) => {
    try {
      await notificationService.deleteNotification(id);
      setNotifications((prev) => prev.filter((n) => String(n.id ?? n.notificationId) !== String(id)));
      setTotalCount((prev) => Math.max(0, prev - 1));
    } catch (err) {
      console.warn('Failed to delete notification:', err?.message);
    }
  }, []);

  const clearAll = useCallback(async () => {
    try {
      await notificationService.clearAll?.();
      setNotifications([]);
      setTotalCount(0);
      setUnreadCounts({ totalUnread: 0, orderUnread: 0, inventoryUnread: 0, systemUnread: 0 });
    } catch {
      // ignore
    }
  }, []);

  const toggleSound = useCallback(() => {
    const nextState = soundService.toggleSound();
    setSoundEnabled(nextState);
    return nextState;
  }, []);

  const requestDesktopPermission = useCallback(async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) return 'denied';
    return window.Notification.requestPermission();
  }, []);

  const joinOutletGroup = useCallback(async () => {}, []);

  useEffect(() => {
    if (!isAuthenticated) return;

    fetchNotifications({ page: 1, pageSize: 20 });
    fetchUnreadCounts();

    const unsubNotif = notificationHubService.subscribe((newNotif) => {
      if (!newNotif) return;
      setIsConnected(true);

      const catLower = String(newNotif.category || '').toLowerCase();
      const entityLower = String(newNotif.entityType || '').toLowerCase();
      const titleLower = String(newNotif.title || '').toLowerCase();
      const msgLower = String(newNotif.message || '').toLowerCase();
      const notifStatusLower = String(newNotif.status || newNotif.orderStatus || '').toLowerCase();
      const isOrderNotif = catLower === 'order' || entityLower === 'order' || titleLower.includes('order');

      let mappedStatus = 'Placed';
      if (notifStatusLower.includes('ready') || titleLower.includes('ready')) mappedStatus = 'Ready for Pickup';
      else if (notifStatusLower.includes('preparing') || titleLower.includes('preparing')) mappedStatus = 'Preparing';
      else if (notifStatusLower.includes('accepted') || titleLower.includes('accepted') || msgLower.includes('accepted')) mappedStatus = 'Accepted';
      else if (notifStatusLower.includes('cancelled') || notifStatusLower.includes('rejected') || titleLower.includes('cancelled') || titleLower.includes('rejected')) mappedStatus = 'Cancelled';
      else if (notifStatusLower.includes('collected') || notifStatusLower.includes('completed') || titleLower.includes('collected') || titleLower.includes('completed')) mappedStatus = 'Collected';

      // Kitchen staff must NOT receive popup, toast, or sound for Placed/Pending orders.
      if (isKitchenStaff && isOrderNotif && mappedStatus === 'Placed') {
        return;
      }

      const normalized = {
        ...newNotif,
        id: newNotif.id ?? newNotif.notificationId ?? `notif-${Date.now()}`,
        isRead: Boolean(newNotif.isRead),
        createdAt: newNotif.createdAt || new Date().toISOString(),
      };

      setNotifications((prev) => [normalized, ...prev.filter((n) => String(n.id) !== String(normalized.id))]);
      setTotalCount((prev) => prev + 1);
      setUnreadCounts((prev) => ({
        ...prev,
        totalUnread: (prev.totalUnread || 0) + 1,
      }));

      if (soundService.isSoundEnabled()) {
        soundService.play(newNotif.type === 'Warning' || newNotif.type === 'Danger' ? 'alert' : 'notification');
      }

      if (toastRef.current) {
        const typeLower = String(newNotif.type || '').toLowerCase();
        if (typeLower === 'danger' || titleLower.includes('cancelled')) {
          toastRef.current.error(newNotif.title, newNotif.message);
        } else if (typeLower === 'warning' || titleLower.includes('low stock')) {
          toastRef.current.warning(newNotif.title, newNotif.message);
        } else if (titleLower.includes('ready') || typeLower === 'success') {
          toastRef.current.success(newNotif.title, newNotif.message);
        } else {
          toastRef.current.info(newNotif.title, newNotif.message);
        }
      }

      if (catLower === 'order' || entityLower === 'order') {
        notifyOrderStatusUpdated({
          id: newNotif.entityId ?? newNotif.referenceId,
          orderId: newNotif.entityId ?? newNotif.referenceId,
          status: mappedStatus,
          newStatus: mappedStatus,
          title: newNotif.title,
          message: newNotif.message,
        });
      }
    });

    const unsubOrders = notificationHubService.subscribeCanteenOrderUpdates((payload) => {
      if (!payload) return;
      setIsConnected(true);
      const tLower = String(payload.title || '').toLowerCase();
      let mappedStatus = payload.status || payload.newStatus;
      if (!mappedStatus) {
        if (tLower.includes('ready')) mappedStatus = 'Ready for Pickup';
        else if (tLower.includes('preparing')) mappedStatus = 'Preparing';
        else if (tLower.includes('accepted')) mappedStatus = 'Accepted';
        else if (tLower.includes('cancelled')) mappedStatus = 'Cancelled';
        else if (tLower.includes('collected') || tLower.includes('completed')) mappedStatus = 'Collected';
      }

      notifyOrderStatusUpdated({
        id: payload.orderId ?? payload.id,
        orderId: payload.orderId ?? payload.id,
        status: mappedStatus,
        newStatus: mappedStatus,
        title: payload.title,
        message: payload.message,
      });
    });

    const handleScopeRefresh = () => {
      fetchNotifications({ page: 1, pageSize: 20 });
      fetchUnreadCounts();
    };
    window.addEventListener('campus-changed', handleScopeRefresh);
    window.addEventListener('academic-year-changed', handleScopeRefresh);
    window.addEventListener('cms-auth-login', handleScopeRefresh);

    return () => {
      window.removeEventListener('campus-changed', handleScopeRefresh);
      window.removeEventListener('academic-year-changed', handleScopeRefresh);
      window.removeEventListener('cms-auth-login', handleScopeRefresh);
      unsubNotif?.();
      unsubOrders?.();
    };
  }, [isAuthenticated, fetchNotifications, fetchUnreadCounts]);

  const unreadCount = useMemo(() => {
    const unreadInList = Array.isArray(notifications) ? notifications.filter((n) => !n.isRead).length : 0;
    return Math.max(unreadCounts.totalUnread || 0, unreadInList);
  }, [notifications, unreadCounts.totalUnread]);

  const value = {
    notifications,
    totalCount,
    unreadCounts,
    unreadCount,
    isConnected,
    loading,
    soundEnabled,
    fetchNotifications,
    fetchUnreadCounts,
    markAsRead,
    markAllAsRead,
    deleteNotification,
    clearAll,
    joinOutletGroup,
    toggleSound,
    requestDesktopPermission,
  };

  return <NotificationContext.Provider value={value}>{children}</NotificationContext.Provider>;
};

export const useNotifications = () => {
  const context = useContext(NotificationContext);
  if (!context) {
    throw new Error('useNotifications must be used within a NotificationProvider');
  }
  return context;
};

export default NotificationProvider;
