/**
 * Canonical CMS portal path helpers for integrated Canteen modules.
 * Dynamically resolves Student vs Faculty paths for Customer Canteen views.
 */

export const ADMIN_CANTEEN_BASE = '/admin-dashboard/canteen';
export const CANTEEN_MANAGER_BASE = '/canteen-manager';
export const CASHIER_CANTEEN_BASE = '/cashier-dashboard';
export const STAFF_CANTEEN_BASE = '/canteen-staff-dashboard';

export const getAdminOrManagerCanteenBase = (pathname = '') => {
  const path = pathname || (typeof window !== 'undefined' ? window.location.pathname : '');
  if (path.startsWith(CANTEEN_MANAGER_BASE)) return CANTEEN_MANAGER_BASE;
  return ADMIN_CANTEEN_BASE;
};

export const getCustomerCanteenBase = (pathname = '') => {
  const path = pathname || (typeof window !== 'undefined' ? window.location.pathname : '');
  if (path.startsWith('/faculty-dashboard')) return '/faculty-dashboard/canteen';
  if (path.startsWith('/non-teaching-dashboard')) return '/non-teaching-dashboard/canteen';
  if (path.startsWith('/driver-dashboard')) return '/driver-dashboard/canteen';
  if (path.startsWith('/driver')) return '/driver/canteen';
  if (path.startsWith('/student-dashboard')) return '/student-dashboard/canteen';
  if (path.startsWith('/canteen-manager')) return CANTEEN_MANAGER_BASE;
  if (path.startsWith('/admin-dashboard')) return '/admin-dashboard/canteen';
  return '/student-dashboard/canteen';
};

export const customerCanteenPath = (subPath = '', pathname = '') => {
  const base = getCustomerCanteenBase(pathname);
  const cleanSub = String(subPath || '').replace(/^\/+/, '');
  if (!cleanSub || cleanSub === 'dashboard') return base;
  return `${base}/${cleanSub}`;
};

export const adminCanteenPath = (subPath = '', pathname = '') => {
  const base = getAdminOrManagerCanteenBase(pathname);
  const cleanSub = String(subPath || '').replace(/^\/+/, '');
  return cleanSub ? `${base}/${cleanSub}` : base;
};

export const canteenManagerPath = (subPath = '') => {
  const cleanSub = String(subPath || '').replace(/^\/+/, '');
  return cleanSub ? `${CANTEEN_MANAGER_BASE}/${cleanSub}` : CANTEEN_MANAGER_BASE;
};

export const cashierCanteenPath = (subPath = '') => {
  const cleanSub = String(subPath || '').replace(/^\/+/, '');
  if (!cleanSub || cleanSub === 'dashboard') return CASHIER_CANTEEN_BASE;
  return `${CASHIER_CANTEEN_BASE}/${cleanSub}`;
};

export const staffCanteenPath = (subPath = '') => {
  const cleanSub = String(subPath || '').replace(/^\/+/, '');
  if (!cleanSub || cleanSub === 'dashboard') return STAFF_CANTEEN_BASE;
  return `${STAFF_CANTEEN_BASE}/${cleanSub}`;
};
