import { useState, useEffect, useCallback } from 'react';
import { menuService } from '../services/menuService';
import { useToast } from '../../../../app/providers/ToastProvider';
import { getAuthToken } from '@/modules/auth/authStorage.js';
import { getJwtExpiryState } from '@/api/apiClient.js';

const formatMenuActionError = (err, fallbackAction = 'perform this action') => {
  const status = Number(err?.status ?? err?.response?.status ?? err?.raw?.response?.status ?? 0);
  if (status === 401) {
    return 'Session expired. Please log in again.';
  }
  if (status === 403) {
    return `You do not have permission to ${fallbackAction} for this outlet.`;
  }
  if (status >= 500) {
    return 'Something went wrong on the server. Please try again.';
  }
  if (status === 400) {
    return err?.message || 'Please check the entered menu details and try again.';
  }
  return err?.message || 'Unable to complete menu operation.';
};

const ensureActiveSession = () => {
  const token = getAuthToken();
  const expiry = token ? getJwtExpiryState(token) : { isJwt: false };
  if (!token || (expiry.isJwt && expiry.isExpired)) {
    const authErr = new Error('Session expired. Please log in again.');
    authErr.status = 401;
    throw authErr;
  }
};

export const useMenuItems = (selectedOutlet = 'ALL', { skip = false } = {}) => {
  const [menuItems, setMenuItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const { success, error: toastError, info, warning } = useToast();

  const loadMenuItems = useCallback(async () => {
    if (skip) {
      setLoading(true);
      return;
    }
    try {
      setLoading(true);
      setError(null);
      const parsedOutletId = Number(selectedOutlet);
      const params =
        selectedOutlet && selectedOutlet !== 'ALL' && Number.isFinite(parsedOutletId) && parsedOutletId > 0
          ? { outletId: parsedOutletId }
          : {};
      const data = await menuService.getAll(params);
      setMenuItems(Array.isArray(data) ? data : (Array.isArray(data?.items) ? data.items : []));
    } catch (err) {
      console.error('Failed to load menu items:', err);
      setMenuItems([]);
      setError(err.message || 'Error loading menu');
      toastError('Menu Error', 'Could not load menu items from registry.');
    } finally {
      if (!skip) setLoading(false);
    }
  }, [selectedOutlet, skip, toastError]);

  useEffect(() => {
    loadMenuItems();

    const handleScopeChange = () => {
      loadMenuItems();
    };
    window.addEventListener('campus-changed', handleScopeChange);
    window.addEventListener('academic-year-changed', handleScopeChange);
    window.addEventListener('cms-auth-login', handleScopeChange);
    return () => {
      window.removeEventListener('campus-changed', handleScopeChange);
      window.removeEventListener('academic-year-changed', handleScopeChange);
      window.removeEventListener('cms-auth-login', handleScopeChange);
    };
  }, [loadMenuItems]);

  const createMenuItem = useCallback(async (data) => {
    try {
      ensureActiveSession();
      const created = await menuService.create(data);
      setMenuItems(prev => [created, ...prev]);
      success('Menu Item Added', `"${created.name}" (${created.code}) created successfully.`);
      return created;
    } catch (err) {
      toastError('Creation Failed', formatMenuActionError(err, 'create menu items'));
      throw err;
    }
  }, [success, toastError]);

  const updateMenuItem = useCallback(async (id, data) => {
    try {
      ensureActiveSession();
      const updated = await menuService.update(id, data);
      setMenuItems(prev => prev.map(item => (item.id === id || String(item.id) === String(id) || item.menuItemId === id || String(item.menuItemId) === String(id)) ? updated : item));
      success('Item Updated', `"${updated.name}" updated successfully.`);
      return updated;
    } catch (err) {
      toastError('Update Failed', formatMenuActionError(err, 'update menu items'));
      throw err;
    }
  }, [success, toastError]);

  const toggleStatus = useCallback(async (id) => {
    try {
      ensureActiveSession();
      const updated = await menuService.toggleStatus(id);
      setMenuItems(prev => prev.map(item => (item.id === id || String(item.id) === String(id) || item.menuItemId === id || String(item.menuItemId) === String(id)) ? updated : item));
      info('Status Changed', `"${updated.name}" is now ${updated.status}.`);
      return updated;
    } catch (err) {
      toastError('Error', formatMenuActionError(err, 'change menu item status'));
      throw err;
    }
  }, [info, toastError]);

  const togglePublish = useCallback(async (id) => {
    try {
      ensureActiveSession();
      const updated = await menuService.togglePublish(id);
      setMenuItems(prev => prev.map(item => (item.id === id || String(item.id) === String(id) || item.menuItemId === id || String(item.menuItemId) === String(id)) ? updated : item));
      info('Publication Updated', `"${updated.name}" marked as ${updated.publicationStatus}.`);
      return updated;
    } catch (err) {
      toastError('Error', formatMenuActionError(err, 'update menu item publication status'));
      throw err;
    }
  }, [info, toastError]);

  const deleteItem = useCallback(async (id) => {
    try {
      ensureActiveSession();
      const res = await menuService.deleteItem(id);
      if (res?.blockedByPolicy) {
        warning('Action Blocked by Institutional Policy', res.reason);
        return res;
      }
      setMenuItems(prev => prev.filter(item => String(item.id ?? item.menuItemId) !== String(id)));
      success('Item Deleted', 'Menu item permanently removed.');
      return res;
    } catch (err) {
      if (err?.status === 409 || err?.response?.status === 409) {
        warning('Action Blocked by Institutional Policy', err?.message || 'This menu item cannot be deleted because it has linked orders.');
        return { blockedByPolicy: true, reason: err?.message };
      }
      toastError('Deletion Failed', formatMenuActionError(err, 'delete menu items'));
      throw err;
    }
  }, [success, warning, toastError]);

  const resetDailyCapacity = useCallback(async (force = true) => {
    try {
      ensureActiveSession();
      const count = await menuService.resetDailyCapacity(force);
      await loadMenuItems();
      success('Daily Capacity Reset', `All menu items reset to full daily capacity (${count} items).`);
      return count;
    } catch (err) {
      toastError('Reset Failed', formatMenuActionError(err, 'reset menu daily capacity'));
      throw err;
    }
  }, [loadMenuItems, success, toastError]);

  const restockMenuItem = useCallback(async (id, addPortions) => {
    try {
      const updated = await menuService.restockToday(id, addPortions);
      setMenuItems(prev => prev.map(item => (item.id === id || String(item.id) === String(id) || item.menuItemId === id || String(item.menuItemId) === String(id)) ? updated : item));
      success(
        'Restocked for Today',
        `Added +${addPortions} portions to "${updated.name}". Today's remaining: ${updated.remainingCapacity} (resets to ${updated.dailyCapacity} tomorrow).`
      );
      return updated;
    } catch (err) {
      toastError('Restock Failed', err.message);
      throw err;
    }
  }, [success, toastError]);

  return {
    menuItems,
    loading,
    error,
    createMenuItem,
    updateMenuItem,
    toggleStatus,
    togglePublish,
    deleteItem,
    resetDailyCapacity,
    restockMenuItem,
    refreshMenu: loadMenuItems
  };
};

export default useMenuItems;
