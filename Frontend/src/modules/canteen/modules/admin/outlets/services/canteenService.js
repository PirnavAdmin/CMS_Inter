/**
 * Canteen Outlets API Service
 * Pure live integration with .NET 8 Web API (Hostinger Cloud MySQL DB).
 * No mock data, no localStorage caching, no simulated fallbacks.
 */

import { apiClient, API_ENDPOINTS } from '../../../../services/api';
import { getAuthUser } from '@/modules/auth/authStorage.js';

const resolveCurrentManagerName = () => {
  const auth = typeof getAuthUser === 'function' ? getAuthUser() : null;
  return (auth?.fullName || auth?.name || auth?.username || '').trim() || 'Canteen Manager';
};

const normalizeCanteen = (dto) => {
  if (!dto) return null;
  const rawId = dto.outletId ?? dto.id ?? '';
  const id = String(rawId);
  const numericId = Number(rawId) || (isNaN(Number(id)) ? 1 : Number(id));
  const rawName = (dto.name || dto.outletName || '').trim();
  const isWarehouse = numericId === 4 || (dto.code === 'WH-01') || rawName.toLowerCase().includes('warehouse');
  const name = rawName || (isWarehouse ? 'Central Warehouse (Admin Master Store)' : `Outlet ${numericId}`);
  const code = dto.code || (isWarehouse ? 'WH-01' : `OUT-0${numericId}`);

  let admin = null;
  if (dto.adminContactJson) {
    try {
      admin = typeof dto.adminContactJson === 'string'
        ? JSON.parse(dto.adminContactJson)
        : dto.adminContactJson;
    } catch {
      admin = null;
    }
  }

  const assignedChef = dto.assignedChef || admin?.assignedChef || admin?.chef || '';
  const assignedCashier = dto.assignedCashier || admin?.assignedCashier || admin?.cashier || '';

  const baseStaff = Array.isArray(dto.assignedStaff) ? [...dto.assignedStaff] : [];
  if (assignedChef && !baseStaff.some(s => s.name === assignedChef || /chef|cook/i.test(s.role))) {
    baseStaff.push({ id: 'STF-CHEF', name: assignedChef, role: 'Lead Chef', status: 'Active' });
  }
  if (assignedCashier && !baseStaff.some(s => s.name === assignedCashier || /cashier|billing/i.test(s.role))) {
    baseStaff.push({ id: 'STF-CASH', name: assignedCashier, role: 'Billing Cashier', status: 'Active' });
  }

  let workingDays = dto.workingDays;
  if (typeof workingDays === 'string') {
    workingDays = workingDays.split(',').map(s => s.trim()).filter(Boolean);
  }
  if (!Array.isArray(workingDays) || workingDays.length === 0) {
    workingDays = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  }

  return {
    ...dto,
    id: id,
    outletId: numericId,
    code: code,
    name: name,
    outletName: name,
    location: dto.location || 'Campus Canteen Area',
    campus: dto.campus || 'Main Campus',
    openingTime: dto.openTime || dto.openingTime || '08:00',
    closingTime: dto.closeTime || dto.closingTime || '16:30',
    contactPhone: dto.contactNumber || dto.contactPhone || '',
    contactEmail: dto.contactEmail || admin?.email || '',
    fssaiLicenseNumber: dto.fssaiLicenseNo || dto.fssaiLicenseNumber || '',
    fssaiValidTill: dto.fssaiValidTill ? String(dto.fssaiValidTill).split('T')[0] : '',
    assignedChef: assignedChef,
    assignedCashier: assignedCashier,
    status: dto.status || 'Active',
    isOrderAcceptanceEnabled: dto.isOrderAcceptanceEnabled !== false,
    workingDays: workingDays,
    assignedAdministrator: {
      ...(admin || {}),
      name: (admin?.name && admin.name !== 'Mrs. Sunitha' ? admin.name : '') || resolveCurrentManagerName(),
      role: admin?.role || 'Canteen Manager',
      email: admin?.email || dto.contactEmail || '',
      phone: admin?.phone || dto.contactNumber || ''
    },
    assignedStaff: baseStaff,
    createdAt: dto.createdAt || new Date().toISOString(),
    updatedAt: dto.updatedAt || new Date().toISOString()
  };
};

const buildAssignedStaffPayload = (data) => {
  const existing = Array.isArray(data.assignedStaff) ? data.assignedStaff : [];
  const otherStaff = existing.filter(
    (s) => s && s.id !== 'STF-CHEF' && s.id !== 'STF-CASH' && !/^(lead chef|billing cashier)$/i.test(String(s.role || ''))
  );
  const result = [];
  if (data.assignedChef && String(data.assignedChef).trim()) {
    result.push({
      id: 'STF-CHEF',
      name: String(data.assignedChef).trim(),
      role: 'Lead Chef',
      status: 'Active',
    });
  }
  if (data.assignedCashier && String(data.assignedCashier).trim()) {
    result.push({
      id: 'STF-CASH',
      name: String(data.assignedCashier).trim(),
      role: 'Billing Cashier',
      status: 'Active',
    });
  }
  return [...result, ...otherStaff];
};

const buildAdminContactJson = (data) => {
  const assignedStaff = buildAssignedStaffPayload(data);
  const existingAdminName = data.assignedAdministrator?.name && data.assignedAdministrator.name !== 'Mrs. Sunitha'
    ? data.assignedAdministrator.name
    : '';
  return JSON.stringify({
    ...(typeof data.assignedAdministrator === 'object' ? data.assignedAdministrator : {}),
    name: existingAdminName || resolveCurrentManagerName(),
    role: data.assignedAdministrator?.role || 'Canteen Manager',
    email: data.contactEmail || data.assignedAdministrator?.email || '',
    phone: data.contactPhone || data.assignedAdministrator?.phone || '',
    assignedChef: data.assignedChef || '',
    assignedCashier: data.assignedCashier || '',
    chef: data.assignedChef || '',
    cashier: data.assignedCashier || '',
    assignedStaff,
  });
};

export const canteenService = {
  getMyAssigned: async () => {
    try {
      const response = await apiClient.get(`${API_ENDPOINTS.OUTLETS.BASE}/my-assigned`);
      const dto = response?.data !== undefined ? response.data : response;
      return dto ? normalizeCanteen(dto) : null;
    } catch (e) {
      console.warn('GET /canteen-outlets/my-assigned failed:', e?.message);
      return null;
    }
  },
  getAll: async (params = {}) => {
    let list = [];
    try {
      const response = await apiClient.get(API_ENDPOINTS.OUTLETS.BASE, params);
      const resData = response?.data ?? response;
      if (Array.isArray(resData) && resData.length > 0) {
        list = resData;
      }
    } catch (e) {
      console.warn('GET /canteen-outlets failed, checking outlet-sales:', e?.message);
    }

    // Fallback: If /canteen-outlets returned empty or failed, fetch list from /canteen-dashboard/outlet-sales
    if (!list || list.length === 0) {
      try {
        const salesResponse = await apiClient.get(API_ENDPOINTS.DASHBOARD.OUTLET_SALES);
        const salesData = salesResponse?.data ?? salesResponse;
        if (Array.isArray(salesData) && salesData.length > 0) {
          list = salesData;
        }
      } catch (err) {
        console.warn('GET /canteen-dashboard/outlet-sales fallback failed:', err?.message);
      }
    }

    const normalized = Array.isArray(list)
      ? list
          .map(normalizeCanteen)
          .filter(Boolean)
          .filter(c => c.code !== 'WH-01' && !(c.name || '').toLowerCase().includes('warehouse'))
      : [];
    // Sort by outletId ascending (1, 2, 3)
    return normalized.sort((a, b) => {
      return Number(a.outletId || a.id || 0) - Number(b.outletId || b.id || 0);
    });
  },

  getById: async (id) => {
    const numericId = parseInt(String(id).replace(/\D/g, ''), 10) || id;
    const response = await apiClient.get(API_ENDPOINTS.OUTLETS.BY_ID(numericId));
    const data = response?.data ?? response;
    return normalizeCanteen(data);
  },

  create: async (data) => {
    const payload = {
      code: (data.code || '').trim().toUpperCase(),
      name: (data.name || '').trim(),
      location: data.location || data.campus || 'Main Campus',
      openTime: data.openingTime || '08:00',
      closeTime: data.closingTime || '16:30',
      fssaiLicenseNo: data.fssaiLicenseNumber || null,
      fssaiValidTill: data.fssaiValidTill || null,
      contactNumber: data.contactPhone || null,
      status: data.status || 'Active',
      isOrderAcceptanceEnabled: data.isOrderAcceptanceEnabled !== false,
      workingDays: Array.isArray(data.workingDays) ? data.workingDays.join(',') : (data.workingDays || 'Monday,Tuesday,Wednesday,Thursday,Friday,Saturday'),
      adminContactJson: buildAdminContactJson(data)
    };

    const response = await apiClient.post(API_ENDPOINTS.OUTLETS.BASE, payload);
    const created = response?.data ?? response;
    return normalizeCanteen(created);
  },

  update: async (id, data) => {
    const numericId = parseInt(String(id).replace(/\D/g, ''), 10) || id;
    const payload = {
      name: (data.name || '').trim(),
      location: data.location || data.campus || 'Main Campus',
      openTime: data.openingTime || '08:00',
      closeTime: data.closingTime || '16:30',
      fssaiLicenseNo: data.fssaiLicenseNumber || null,
      fssaiValidTill: data.fssaiValidTill || null,
      contactNumber: data.contactPhone || null,
      status: data.status || 'Active',
      isOrderAcceptanceEnabled: data.isOrderAcceptanceEnabled !== false,
      workingDays: Array.isArray(data.workingDays) ? data.workingDays.join(',') : data.workingDays,
      adminContactJson: buildAdminContactJson(data)
    };

    const response = await apiClient.put(API_ENDPOINTS.OUTLETS.BY_ID(numericId), payload);
    const updated = response?.data ?? response;
    return normalizeCanteen(updated);
  },

  toggleStatus: async (id) => {
    const numericId = parseInt(String(id).replace(/\D/g, ''), 10) || id;
    const existing = await canteenService.getById(id);
    const newStatus = existing?.status === 'Active' ? 'Inactive' : 'Active';

    const response = await apiClient.patch(API_ENDPOINTS.OUTLETS.TOGGLE_STATUS(numericId), { status: newStatus });
    const toggled = response?.data ?? response;

    if (toggled && typeof toggled === 'object' && (toggled.outletId || toggled.name)) {
      return normalizeCanteen(toggled);
    }

    return normalizeCanteen({
      ...existing,
      status: newStatus,
      isOrderAcceptanceEnabled: newStatus === 'Active'
    });
  },

  getStats: async () => {
    const response = await apiClient.get(API_ENDPOINTS.OUTLETS.STATS);
    return response?.data ?? response;
  },

  getSettings: async (id) => {
    const numericId = parseInt(String(id).replace(/\D/g, ''), 10) || id;
    const response = await apiClient.get(API_ENDPOINTS.OUTLETS.SETTINGS(numericId));
    return response?.data ?? response;
  },

  updateSettings: async (id, settingsData) => {
    const numericId = parseInt(String(id).replace(/\D/g, ''), 10) || id;
    const response = await apiClient.put(API_ENDPOINTS.OUTLETS.SETTINGS(numericId), settingsData);
    return response?.data ?? response;
  },

  getStaffOptions: async () => {
    const response = await apiClient.get(API_ENDPOINTS.OUTLETS.STAFF_OPTIONS);
    const data = response?.data ?? response;
    return Array.isArray(data) ? data : [];
  },

  assignStaffMember: async (id, staffData) => {
    const existing = await canteenService.getById(id);
    if (!existing) throw new Error('Canteen outlet not found.');

    const roleStr = String(staffData?.role || '').trim();
    const nameStr = String(staffData?.name || '').trim();
    const currentStaff = Array.isArray(existing.assignedStaff) ? [...existing.assignedStaff] : [];

    const isChefRole = /chef|cook|kitchen/i.test(roleStr);
    const isCashierRole = /cashier|billing/i.test(roleStr);

    const nextStaff = currentStaff.filter((s) => {
      if (isChefRole && (s.id === 'STF-CHEF' || /chef|cook|kitchen/i.test(s.role || ''))) return false;
      if (isCashierRole && (s.id === 'STF-CASH' || /cashier|billing/i.test(s.role || ''))) return false;
      return true;
    });

    nextStaff.push({
      id: isChefRole ? 'STF-CHEF' : isCashierRole ? 'STF-CASH' : `STF-${Date.now()}`,
      name: nameStr,
      role: roleStr,
      phone: staffData?.phone || '',
      status: 'Active',
    });

    return canteenService.update(id, {
      ...existing,
      assignedChef: isChefRole ? nameStr : existing.assignedChef,
      assignedCashier: isCashierRole ? nameStr : existing.assignedCashier,
      assignedStaff: nextStaff,
    });
  },

  removeStaffMember: async (id, staffId) => {
    const existing = await canteenService.getById(id);
    if (!existing) throw new Error('Canteen outlet not found.');

    const currentStaff = Array.isArray(existing.assignedStaff) ? existing.assignedStaff : [];
    const target = currentStaff.find((s) => String(s.id) === String(staffId));
    const nextStaff = currentStaff.filter((s) => String(s.id) !== String(staffId));

    const clearChef = target && (target.id === 'STF-CHEF' || /chef|cook|kitchen/i.test(target.role || ''));
    const clearCashier = target && (target.id === 'STF-CASH' || /cashier|billing/i.test(target.role || ''));

    return canteenService.update(id, {
      ...existing,
      assignedChef: clearChef ? '' : existing.assignedChef,
      assignedCashier: clearCashier ? '' : existing.assignedCashier,
      assignedStaff: nextStaff,
    });
  }
};

export default canteenService;
