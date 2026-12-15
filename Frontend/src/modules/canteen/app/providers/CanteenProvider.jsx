import React, { createContext, useContext, useState, useEffect, useCallback, useMemo } from 'react';
import { canteenService } from '../../modules/admin/outlets/services/canteenService';
import { CAMPUSES } from '../../modules/admin/outlets/constants/canteenConstants';
import { useToast } from './ToastProvider';
import { getAuthUser, getAuthItem } from '@/modules/auth/authStorage.js';

const CanteenContext = createContext(null);

const getAuthRoleInfo = () => {
  try {
    const parsedUser = getAuthUser();
    const roleStr = `${parsedUser?.role || ''} ${parsedUser?.roleCode || ''} ${parsedUser?.roleType || ''} ${getAuthItem('role') || ''}`.toLowerCase();
    const pathStr = typeof window !== 'undefined' ? (window.location?.pathname || '').toLowerCase() : '';
    const isAdminOrManager =
      /\b(super_?admin|admin|principal|dean|canteen.?manager|canteen.?admin)\b/.test(roleStr) &&
      !pathStr.startsWith('/canteen-staff-dashboard');
    const isStaffRole =
      pathStr.startsWith('/canteen-staff-dashboard') ||
      (!isAdminOrManager && /chef|canteen.?staff/.test(roleStr));
    const isCashier = !isAdminOrManager && !isStaffRole && (roleStr.includes('cashier') || pathStr.startsWith('/cashier-dashboard'));
    return { parsedUser, isStaffRole, isCashier, isAdminOrManager };
  } catch {
    return { parsedUser: null, isStaffRole: false, isCashier: false, isAdminOrManager: false };
  }
};

const isCanteenStaffSession = () => getAuthRoleInfo().isStaffRole;

const isWarehouseOutlet = (outlet) => {
  if (!outlet || typeof outlet !== 'object') return false;
  const oid = Number(outlet.outletId ?? outlet.id);
  const code = String(outlet.code || '').toUpperCase();
  const name = String(outlet.name || outlet.outletName || '').toLowerCase();
  return oid === 4 || code === 'WH-01' || name.includes('warehouse');
};

const normalizeOutletIdStr = (raw) => {
  const val = raw?.outletId ?? raw?.id ?? raw;
  if (val === null || val === undefined || val === '') return '';
  const str = String(val).trim();
  if (!str || str === '0' || str.toUpperCase() === 'ALL') return '';
  return str;
};

const getScopedOutletStorageKey = () => {
  try {
    const user = getAuthUser();
    const collegeId = Number(user?.collegeId || user?.CollegeId || 0);
    const suffix = collegeId > 0 ? `_c${collegeId}` : '';
    const campusId =
      localStorage.getItem(`cms_selected_campus_id${suffix}`) ||
      localStorage.getItem('cms_selected_campus_id') ||
      String(user?.campusId || 'default');
    return `cms_selected_outlet${suffix}_cp${campusId || 'default'}`;
  } catch {
    return 'cms_selected_outlet';
  }
};

export const CanteenProvider = ({ children }) => {
  const isStaffSession = isCanteenStaffSession();
  const [canteens, setCanteens] = useState([]);
  const [myAssignedOutlet, setMyAssignedOutlet] = useState(null);
  const [myAssignedOutletLoaded, setMyAssignedOutletLoaded] = useState(false);
  const [selectedCampus, setSelectedCampus] = useState(() => (isStaffSession ? '' : 'Main Campus'));
  const [selectedOutlet, setSelectedOutletState] = useState(() => {
    if (isStaffSession) return 'ALL';
    try {
      const saved = localStorage.getItem(getScopedOutletStorageKey()) || localStorage.getItem('cms_selected_outlet');
      if (saved === '4' || saved === 'WH-01') return 'ALL';
      return saved || 'ALL';
    } catch {
      return 'ALL';
    }
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const { success, error: toastError, info } = useToast();

  const setSelectedOutlet = useCallback((outletId) => {
    let val = String(outletId || 'ALL');
    if (val === '4' || val === 'WH-01') val = 'ALL';
    setSelectedOutletState(val);
    if (isCanteenStaffSession()) return;
    try {
      localStorage.setItem(getScopedOutletStorageKey(), val);
    } catch {
      // ignore storage error
    }
  }, []);

  const diningCanteens = useMemo(
    () => (Array.isArray(canteens) ? canteens.filter((c) => c && !isWarehouseOutlet(c)) : []),
    [canteens]
  );

  const authorizedOutlets = useMemo(() => {
    const { parsedUser, isStaffRole, isCashier } = getAuthRoleInfo();
    if (!isStaffRole && !isCashier) {
      return diningCanteens;
    }

    const matched = [];
    const seenIds = new Set();
    const pushOutlet = (outlet) => {
      if (!outlet || isWarehouseOutlet(outlet)) return;
      const oid = normalizeOutletIdStr(outlet);
      if (!oid || seenIds.has(oid)) return;
      seenIds.add(oid);
      matched.push(outlet);
    };

    if (myAssignedOutlet) {
      const assignedId = normalizeOutletIdStr(myAssignedOutlet);
      const fromList = diningCanteens.find((c) => normalizeOutletIdStr(c) === assignedId);
      pushOutlet(fromList || myAssignedOutlet);
    }

    if (Array.isArray(parsedUser?.assignedOutlets)) {
      parsedUser.assignedOutlets.forEach((entry) => {
        const eid = normalizeOutletIdStr(entry);
        const fromList = diningCanteens.find((c) => normalizeOutletIdStr(c) === eid);
        if (fromList) pushOutlet(fromList);
        else if (entry && typeof entry === 'object') pushOutlet(entry);
      });
    }

    const userOutletId = normalizeOutletIdStr(
      parsedUser?.assignedOutletId ?? parsedUser?.outletId ?? parsedUser?.canteenId
    );
    if (userOutletId) {
      const fromList = diningCanteens.find((c) => normalizeOutletIdStr(c) === userOutletId);
      if (fromList) pushOutlet(fromList);
    }

    const staffIdentifiers = [
      parsedUser?.staffId,
      parsedUser?.id,
      parsedUser?.userId,
      parsedUser?.email,
      parsedUser?.username,
    ]
      .filter((v) => v !== null && v !== undefined && String(v).trim() !== '')
      .map((v) => String(v).trim().toLowerCase());

    if (staffIdentifiers.length > 0) {
      diningCanteens.forEach((outlet) => {
        const staffArr = Array.isArray(outlet?.assignedStaff) ? outlet.assignedStaff : [];
        const isAssignedHere = staffArr.some((s) => {
          const candidates = [s?.staffId, s?.id, s?.userId, s?.email, s?.username]
            .filter((v) => v !== null && v !== undefined && String(v).trim() !== '')
            .map((v) => String(v).trim().toLowerCase());
          return candidates.some((c) => staffIdentifiers.includes(c));
        });
        if (isAssignedHere) pushOutlet(outlet);
      });
    }

    return matched;
  }, [diningCanteens, myAssignedOutlet]);

  const isRestrictedToAssignedOutlet = useMemo(() => {
    const { isStaffRole, isCashier } = getAuthRoleInfo();
    if (!isStaffRole && !isCashier) return false;
    return authorizedOutlets.length <= 1;
  }, [authorizedOutlets]);

  const selectedOutletObj = useMemo(() => {
    if (selectedOutlet === 'ALL') return null;
    const pool = authorizedOutlets.length > 0 ? [...authorizedOutlets, ...diningCanteens] : diningCanteens;
    const found = pool.find((c) => String(c.outletId || c.id) === String(selectedOutlet));
    if (found && isWarehouseOutlet(found)) {
      return null;
    }
    return found || null;
  }, [authorizedOutlets, diningCanteens, selectedOutlet]);

  const availableCampuses = useMemo(() => {
    const list = !isCanteenStaffSession() && Array.isArray(CAMPUSES) ? [...CAMPUSES] : [];
    canteens.forEach(c => {
      const campName = typeof c?.campus === 'object' ? (c.campus?.name || c.campus?.id) : c?.campus;
      if (campName && !list.includes(campName)) {
        list.push(campName);
      }
    });
    return list;
  }, [canteens]);

  const loadCanteens = useCallback(async () => {
    try {
      setLoading(true);
      const staffSession = isCanteenStaffSession();
      let shouldFetchAssigned = staffSession;
      if (!shouldFetchAssigned) {
        try {
          const parsedUser = getAuthUser();
          const roleStr = `${parsedUser?.role || ''} ${parsedUser?.roleCode || ''} ${parsedUser?.roleType || ''} ${getAuthItem('role') || ''}`.toLowerCase();
          const pathStr = typeof window !== 'undefined' ? (window.location?.pathname || '').toLowerCase() : '';
          shouldFetchAssigned =
            /chef|canteen.?staff|cashier/.test(roleStr) ||
            pathStr.startsWith('/canteen-staff-dashboard') ||
            pathStr.startsWith('/cashier-dashboard');
        } catch {
          shouldFetchAssigned = false;
        }
      }

      const [outletsRes, assignedRes] = await Promise.allSettled([
        canteenService.getAll(),
        shouldFetchAssigned ? canteenService.getMyAssigned({ throwOnError: staffSession }) : Promise.resolve(null),
      ]);

      const list = outletsRes.status === 'fulfilled' && Array.isArray(outletsRes.value) ? outletsRes.value : [];
      setCanteens(list);

      let nextError = null;
      let loadedAssigned = null;
      if (shouldFetchAssigned) {
        if (assignedRes.status === 'fulfilled') {
          loadedAssigned = assignedRes.value || null;
          setMyAssignedOutlet(loadedAssigned);
        } else {
          setMyAssignedOutlet(null);
          nextError = assignedRes.reason?.message || 'Unable to load assigned canteen outlet from server.';
        }
        setMyAssignedOutletLoaded(true);
      } else if (outletsRes.status === 'rejected') {
        nextError = outletsRes.reason?.message || 'Failed to load canteens';
      }

      setSelectedOutletState((prev) => {
        const { isCashier } = getAuthRoleInfo();
        if (staffSession || isCashier) {
          const dining = list.filter((c) => c && !isWarehouseOutlet(c));
          const { parsedUser } = getAuthRoleInfo();
          const allowedIds = new Set();
          const assignedId = normalizeOutletIdStr(
            loadedAssigned ||
              parsedUser?.assignedOutletId ||
              parsedUser?.outletId ||
              parsedUser?.canteenId
          );
          if (assignedId) allowedIds.add(assignedId);
          if (Array.isArray(parsedUser?.assignedOutlets)) {
            parsedUser.assignedOutlets.forEach((o) => {
              const oid = normalizeOutletIdStr(o);
              if (oid) allowedIds.add(oid);
            });
          }
          const staffIds = [parsedUser?.staffId, parsedUser?.id, parsedUser?.userId, parsedUser?.email]
            .filter(Boolean)
            .map((v) => String(v).trim().toLowerCase());
          if (staffIds.length > 0) {
            dining.forEach((o) => {
              const sArr = Array.isArray(o?.assignedStaff) ? o.assignedStaff : [];
              if (sArr.some((s) => [s?.staffId, s?.id, s?.userId, s?.email].some((v) => v && staffIds.includes(String(v).trim().toLowerCase())))) {
                const oid = normalizeOutletIdStr(o);
                if (oid) allowedIds.add(oid);
              }
            });
          }

          if (allowedIds.size > 1 && prev && prev !== 'ALL' && allowedIds.has(String(prev))) {
            return String(prev);
          }
          if (assignedId) {
            return assignedId;
          }
          if (allowedIds.size > 0) {
            return Array.from(allowedIds)[0];
          }
          return 'ALL';
        }

        if (!prev || prev === 'ALL') return 'ALL';
        const stillExists = list.some((c) => String(c.outletId || c.id) === String(prev));
        return stillExists ? prev : 'ALL';
      });
      setError(nextError);
    } catch (err) {
      console.warn('Failed to load canteens from backend API:', err.message);
      setError(err.message || 'Failed to load canteens');
      setCanteens([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadCanteens();

    const handleScopeChange = () => {
      if (isCanteenStaffSession()) {
        setSelectedOutletState('ALL');
      } else {
        try {
          const saved = localStorage.getItem(getScopedOutletStorageKey());
          setSelectedOutletState(saved && saved !== '4' && saved !== 'WH-01' ? saved : 'ALL');
        } catch {
          setSelectedOutletState('ALL');
        }
      }
      loadCanteens();
    };

    window.addEventListener('campus-changed', handleScopeChange);
    window.addEventListener('academic-year-changed', handleScopeChange);
    window.addEventListener('cms-auth-login', handleScopeChange);
    return () => {
      window.removeEventListener('campus-changed', handleScopeChange);
      window.removeEventListener('academic-year-changed', handleScopeChange);
      window.removeEventListener('cms-auth-login', handleScopeChange);
    };
  }, [loadCanteens]);

  const getCanteen = useCallback((id) => {
    return canteens.find(c => String(c.id) === String(id) || String(c.outletId) === String(id)) || null;
  }, [canteens]);

  const createCanteen = useCallback(async (formData) => {
    try {
      const created = await canteenService.create(formData);
      setCanteens(prev => {
        const withoutNew = prev.filter(c => String(c.id) !== String(created.id) && String(c.outletId) !== String(created.outletId));
        return [created, ...withoutNew];
      });
      success('Canteen Created', `Successfully registered outlet "${created.name}" (${created.code}).`);
      return created;
    } catch (err) {
      toastError('Registration Failed', err.message || 'Error creating canteen.');
      throw err;
    }
  }, [success, toastError]);

  const updateCanteen = useCallback(async (id, formData) => {
    try {
      const updated = await canteenService.update(id, formData);
      setCanteens(prev => prev.map(c =>
        (String(c.id) === String(id) || String(c.outletId) === String(id)) ? updated : c
      ));
      success('Canteen Updated', `Updated configuration for "${updated.name}".`);
      return updated;
    } catch (err) {
      toastError('Update Failed', err.message || 'Error updating canteen.');
      throw err;
    }
  }, [success, toastError]);

  const toggleCanteenStatus = useCallback(async (id) => {
    try {
      const updated = await canteenService.toggleStatus(id);
      setCanteens(prev => prev.map(c => 
        (String(c.id) === String(id) || String(c.outletId) === String(id)) ? updated : c
      ));
      const statusText = updated.status === 'Active' ? 'Activated' : 'Deactivated';
      info(`Status Changed`, `Outlet "${updated.name}" is now ${statusText}.`);
      return updated;
    } catch (err) {
      toastError('Status Update Error', err.message || 'Error toggling canteen status.');
      throw err;
    }
  }, [info, toastError]);

  const assignStaff = useCallback(async (canteenId, staffData) => {
    try {
      const updated = await canteenService.assignStaffMember(canteenId, staffData);
      setCanteens(prev => prev.map(c =>
        (String(c.id) === String(canteenId) || String(c.outletId) === String(canteenId)) ? updated : c
      ));
      success('Staff Assigned', `Successfully assigned "${staffData.name}" as ${staffData.role}.`);
      return updated;
    } catch (err) {
      toastError('Assignment Failed', err.message || 'Error assigning staff member.');
      throw err;
    }
  }, [success, toastError]);

  const removeStaff = useCallback(async (canteenId, staffId) => {
    try {
      const updated = await canteenService.removeStaffMember(canteenId, staffId);
      setCanteens(prev => prev.map(c =>
        (String(c.id) === String(canteenId) || String(c.outletId) === String(canteenId)) ? updated : c
      ));
      info('Staff Removed', 'Staff assignment removed from outlet.');
      return updated;
    } catch (err) {
      toastError('Removal Failed', err.message || 'Error removing staff assignment.');
      throw err;
    }
  }, [info, toastError]);

  const resetDefaults = useCallback(async () => {
    const defaults = await canteenService.resetDefaults();
    setCanteens(defaults);
    info('Defaults Restored', 'Canteens have been reset to default institution seeds.');
  }, [info]);

  return (
    <CanteenContext.Provider
      value={{
        canteens,
        authorizedOutlets,
        isRestrictedToAssignedOutlet,
        myAssignedOutlet,
        myAssignedOutletLoaded,
        selectedCampus,
        setSelectedCampus,
        availableCampuses,
        selectedOutlet,
        setSelectedOutlet,
        selectedOutletObj,
        loading,
        error,
        getCanteen,
        createCanteen,
        updateCanteen,
        toggleCanteenStatus,
        assignStaff,
        removeStaff,
        resetDefaults,
        refreshCanteens: loadCanteens
      }}
    >
      {children}
    </CanteenContext.Provider>
  );
};

export const useCanteensContext = () => {
  const context = useContext(CanteenContext);
  if (!context) {
    throw new Error('useCanteensContext must be used within a CanteenProvider');
  }
  return context;
};

