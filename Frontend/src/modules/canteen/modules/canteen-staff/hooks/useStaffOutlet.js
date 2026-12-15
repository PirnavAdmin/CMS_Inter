import { useMemo, useCallback } from 'react';
import { useCanteensContext } from '../../../app/providers/CanteenProvider';
import { useAuth } from '../../../app/providers/AuthProvider';
import { cleanOutletId } from '../services/staffOrderService';

/**
 * Canteen Staff Outlet Context Hook
 * Pure live integration with registered backend canteen outlets.
 * ZERO mock data, ZERO localStorage, ZERO dummy fallbacks.
 */
export const useStaffOutlet = () => {
  const { user } = useAuth();
  const canteensContext = useCanteensContext();

  const myAssignedOutlet = canteensContext?.myAssignedOutlet ?? null;
  const isAssignedOutletLoaded = Boolean(canteensContext?.myAssignedOutletLoaded);

  const assignedOutletId = isAssignedOutletLoaded
    ? (myAssignedOutlet?.outletId ?? myAssignedOutlet?.id ?? null)
    : (user?.assignedOutletId ?? user?.outletId ?? user?.canteenId ?? null);
  const hasAssignedOutlet =
    assignedOutletId != null && String(assignedOutletId).trim() !== '' && String(assignedOutletId) !== '0';
  const roleCombined = `${user?.roleCode || ''} ${user?.role || ''}`.toLowerCase();
  const isCanteenStaff =
    ['CANTEEN_STAFF', 'CANTEEN_CHEF', 'CASHIER', 'CANTEEN_CASHIER'].includes(String(user?.roleCode || '').toUpperCase()) ||
    /canteen.?chef|canteen.?staff|\bchef\b|cashier|billing/.test(roleCombined);
  const isStaffRestricted = Boolean(
    isCanteenStaff ||
    (hasAssignedOutlet && user?.role && !String(user.role).toLowerCase().includes('admin') && !String(user.role).toLowerCase().includes('manager'))
  );

  const rawCanteens = canteensContext?.canteens;
  const contextSelectedOutlet = canteensContext?.selectedOutlet;

  // Dining outlets derived purely from backend canteens in CanteenContext (excluding Central Warehouse)
  const outlets = useMemo(() => {
    if (Array.isArray(rawCanteens) && rawCanteens.length > 0) {
      return rawCanteens
        .filter((c) => {
          const oid = Number(c.outletId ?? c.id);
          const name = (c.name || c.outletName || '').toLowerCase();
          const code = (c.code || '').toUpperCase();
          return oid !== 4 && code !== 'WH-01' && !name.includes('warehouse');
        })
        .map((c) => {
          const cleanedId = cleanOutletId(c.outletId ?? c.id);
          if (!cleanedId) return null;
          return {
            id: cleanedId,
            outletId: cleanedId,
            name: c.name || c.outletName || `Outlet #${cleanedId}`,
            campus: typeof c.campus === 'object' ? (c.campus?.name || '') : (c.campus || ''),
            code: c.code || `OUT-${cleanedId}`,
            status: c.status || 'Active',
            assignedStaff: c.assignedStaff || []
          };
        })
        .filter(Boolean);
    }
    return [];
  }, [rawCanteens]);

  const selectedOutlet = useMemo(() => {
    if (hasAssignedOutlet) {
      const cleanAssigned = cleanOutletId(assignedOutletId);
      return String(cleanAssigned || assignedOutletId);
    }
    if (isStaffRestricted) return '';
    if (contextSelectedOutlet && contextSelectedOutlet !== 'ALL') {
      return String(contextSelectedOutlet);
    }
    if (outlets.length > 0) {
      return String(outlets[0].id);
    }
    return '';
  }, [assignedOutletId, hasAssignedOutlet, isStaffRestricted, contextSelectedOutlet, outlets]);

  const selectedOutletObj = useMemo(() => {
    if (!selectedOutlet) return null;
    if (isStaffRestricted && !hasAssignedOutlet) return null;
    const matched = outlets.find(
      (o) => String(o.id) === String(selectedOutlet) || String(o.outletId) === String(selectedOutlet)
    );
    if (matched) return matched;
    if (hasAssignedOutlet && myAssignedOutlet && String(myAssignedOutlet.outletId ?? myAssignedOutlet.id) === String(selectedOutlet)) {
      return {
        id: cleanOutletId(myAssignedOutlet.outletId ?? myAssignedOutlet.id),
        outletId: cleanOutletId(myAssignedOutlet.outletId ?? myAssignedOutlet.id),
        name: myAssignedOutlet.name || myAssignedOutlet.outletName || `Outlet #${selectedOutlet}`,
        campus: typeof myAssignedOutlet.campus === 'object' ? (myAssignedOutlet.campus?.name || '') : (myAssignedOutlet.campus || ''),
        code: myAssignedOutlet.code || `OUT-${selectedOutlet}`,
        status: myAssignedOutlet.status || 'Active',
        assignedStaff: myAssignedOutlet.assignedStaff || []
      };
    }
    return null;
  }, [outlets, selectedOutlet, isStaffRestricted, hasAssignedOutlet, myAssignedOutlet]);

  const availableCampuses = useMemo(() => {
    const seen = new Set();
    outlets.forEach((o) => {
      if (o.campus) seen.add(o.campus);
    });
    return Array.from(seen);
  }, [outlets]);

  const activeOutletName = selectedOutletObj?.name || '';
  const activeCampusName =
    selectedOutletObj?.campus || (!isStaffRestricted ? (outlets[0]?.campus || '') : '');

  const changeOutlet = useCallback(
    (outletId) => {
      if (isStaffRestricted) {
        return;
      }
      const val = String(outletId);
      if (canteensContext?.setSelectedOutlet) {
        canteensContext.setSelectedOutlet(val);
      }
      window.dispatchEvent(new CustomEvent('cms:outlet_changed', { detail: { outletId: val } }));
    },
    [isStaffRestricted, canteensContext]
  );

  const isOrderInCurrentOutlet = useCallback(
    (order) => {
      if (!order) return false;
      if (isStaffRestricted && !hasAssignedOutlet) return false;
      if (!selectedOutlet || selectedOutlet === 'ALL') return true;

      const targetOutletId = cleanOutletId(selectedOutlet);
      if (!targetOutletId) return true;

      const orderOutletId = cleanOutletId(order.outletId ?? order.OutletId);
      if (orderOutletId !== undefined) {
        return Number(orderOutletId) === Number(targetOutletId);
      }

      const orderOutletName = (order.outletName ?? order.OutletName ?? '').toLowerCase();
      if (orderOutletName && activeOutletName) {
        const activeName = activeOutletName.toLowerCase();
        return orderOutletName.includes(activeName) || activeName.includes(orderOutletName);
      }

      return false;
    },
    [selectedOutlet, activeOutletName, isStaffRestricted, hasAssignedOutlet]
  );

  const filterOrdersByOutlet = useCallback(
    (ordersList) => {
      if (!Array.isArray(ordersList)) return [];
      return ordersList.filter(isOrderInCurrentOutlet);
    },
    [isOrderInCurrentOutlet]
  );

  return {
    outlets,
    selectedOutlet,
    selectedOutletObj,
    activeOutletName,
    activeCampusName,
    availableCampuses,
    selectedCampus: activeCampusName,
    setSelectedCampus: canteensContext?.setSelectedCampus,
    outletsLoading: canteensContext?.loading ?? false,
    outletsError: canteensContext?.error ?? null,
    isStaffRestricted,
    hasAssignedOutlet,
    isAssignedOutletLoaded,
    assignedOutletId,
    changeOutlet,
    isOrderInCurrentOutlet,
    filterOrdersByOutlet
  };
};

export default useStaffOutlet;
