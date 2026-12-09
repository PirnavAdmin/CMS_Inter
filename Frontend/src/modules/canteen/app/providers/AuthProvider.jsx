import React, { createContext, useContext, useState, useEffect, useMemo, useCallback } from 'react';
import { getAuthUser, getAuthToken, getAuthItem, clearAuthSession } from '@/modules/auth/authStorage.js';
import { ROLE_PERMISSIONS, ROLES } from '../../constants/permissions';

const AuthContext = createContext(null);

const mapCmsRole = (cmsUser, rawRole) => {
  const roleStr = String(rawRole || cmsUser?.role || cmsUser?.roleName || '').trim();
  const lower = roleStr.toLowerCase();
  const combinedTokens = [
    rawRole,
    cmsUser?.role,
    cmsUser?.roleCode,
    cmsUser?.roleName,
    cmsUser?.roleType,
    cmsUser?.designation,
    cmsUser?.designationName,
  ]
    .filter(Boolean)
    .map((val) => String(val).trim().toLowerCase());
  const departmentLower = String(cmsUser?.department || cmsUser?.departmentName || '').trim().toLowerCase();

  if (combinedTokens.some((tok) => tok.includes('cashier'))) {
    return { role: 'Cashier', roleCode: ROLES.CASHIER };
  }
  if (lower.includes('canteen') && (lower.includes('chef') || lower.includes('staff'))) {
    return { role: 'Staff', roleCode: ROLES.CANTEEN_STAFF };
  }
  if (lower === 'staff' || lower === 'chef' || lower.includes('kitchen')) {
    return { role: 'Staff', roleCode: ROLES.CANTEEN_STAFF };
  }
  if (
    combinedTokens.some(
      (tok) =>
        tok === 'canteen_manager' ||
        tok === 'canteenmanager' ||
        tok.includes('canteen_manager') ||
        tok === 'canteen_admin' ||
        tok === 'canteenadmin' ||
        tok.includes('canteen_admin') ||
        (tok.includes('canteen') && (tok.includes('manager') || tok.includes('admin')))
    )
  ) {
    return { role: 'Admin', roleCode: ROLES.INSTITUTION_ADMIN };
  }
  if (lower.includes('admin') || lower.includes('principal') || lower.includes('dean')) {
    return { role: 'Admin', roleCode: ROLES.INSTITUTION_ADMIN };
  }
  if (
    combinedTokens.some(
      (tok) =>
        tok === 'canteen_staff' ||
        tok === 'canteenstaff' ||
        tok.includes('canteen_staff') ||
        (tok.includes('canteen') && tok.includes('staff')) ||
        tok === 'staff' ||
        tok.includes('kitchen') ||
        tok.includes('chef') ||
        tok === 'cook'
    )
  ) {
    return { role: 'Staff', roleCode: ROLES.CANTEEN_STAFF };
  }
  if (lower.includes('faculty') || lower.includes('teacher') || lower.includes('hod') || lower.includes('professor') || lower.includes('lecturer')) {
    return { role: 'Faculty', roleCode: ROLES.FACULTY };
  }
  if (lower.includes('student')) {
    return { role: 'Student', roleCode: ROLES.STUDENT };
  }
  if (departmentLower.includes('canteen') || departmentLower.includes('kitchen')) {
    return { role: 'Staff', roleCode: ROLES.CANTEEN_STAFF };
  }
  return {
    role: roleStr || 'Student',
    roleCode: cmsUser?.roleCode || ROLES.STUDENT,
  };
};

const buildNormalizedUser = () => {
  const cmsUser = getAuthUser();
  if (!cmsUser) return null;
  const rawRole = getAuthItem('role') || cmsUser.role || cmsUser.staffType || '';
  const { role, roleCode } = mapCmsRole(cmsUser, rawRole);

  let selectedCampusId = cmsUser.campusId ?? cmsUser.CampusId ?? 1;
  try {
    const suffix = cmsUser.collegeId ? `_c${cmsUser.collegeId}` : '';
    const storedCampus =
      (suffix ? window.localStorage.getItem(`cms_selected_campus_id${suffix}`) : null) ||
      window.localStorage.getItem('cms_selected_campus_id');
    if (storedCampus && Number(storedCampus) > 0) {
      selectedCampusId = Number(storedCampus);
    }
  } catch {
    // ignore storage errors
  }

  return {
    ...cmsUser,
    id: cmsUser.userId ?? cmsUser.id,
    userId: cmsUser.userId ?? cmsUser.id,
    name: cmsUser.fullName ?? cmsUser.name ?? cmsUser.username ?? 'User',
    fullName: cmsUser.fullName ?? cmsUser.name ?? cmsUser.username ?? 'User',
    role,
    cmsRole: rawRole,
    roleCode,
    campusId: selectedCampusId,
    institutionId: selectedCampusId,
    collegeId: cmsUser.collegeId ?? cmsUser.CollegeId ?? 1,
  };
};

export const AuthProvider = ({ children }) => {
  const [token, setToken] = useState(() => getAuthToken() || null);
  const [user, setUser] = useState(() => buildNormalizedUser());

  const syncFromCmsAuth = useCallback(() => {
    setToken(getAuthToken() || null);
    setUser(buildNormalizedUser());
  }, []);

  useEffect(() => {
    window.addEventListener('storage', syncFromCmsAuth);
    window.addEventListener('cms-staff-updated', syncFromCmsAuth);
    window.addEventListener('campus-changed', syncFromCmsAuth);
    return () => {
      window.removeEventListener('storage', syncFromCmsAuth);
      window.removeEventListener('cms-staff-updated', syncFromCmsAuth);
      window.removeEventListener('campus-changed', syncFromCmsAuth);
    };
  }, [syncFromCmsAuth]);

  const logout = useCallback(() => {
    clearAuthSession();
    setToken(null);
    setUser(null);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('cms-auth-logout'));
      window.location.replace('/login');
    }
  }, []);

  const userRole = useMemo(() => user?.role || 'Student', [user]);

  const permissions = useMemo(() => {
    const roleCode = user?.roleCode || (userRole === 'Admin' ? ROLES.INSTITUTION_ADMIN : userRole);
    return ROLE_PERMISSIONS[roleCode] || [];
  }, [user, userRole]);

  const hasPermission = useCallback(
    (permission) => {
      if (!permission) return true;
      if (userRole === 'Admin') return true;
      return permissions.includes(permission);
    },
    [permissions, userRole]
  );

  const hasAnyPermission = useCallback(
    (permList = []) => {
      if (!permList || permList.length === 0) return true;
      if (userRole === 'Admin') return true;
      return permList.some((p) => permissions.includes(p));
    },
    [permissions, userRole]
  );

  const value = useMemo(
    () => ({
      user,
      role: userRole,
      token,
      loading: false,
      isAuthenticated: Boolean(user && token),
      login: async () => ({ user: buildNormalizedUser(), token: getAuthToken() }),
      register: async () => ({ user: buildNormalizedUser(), token: getAuthToken() }),
      logout,
      hasPermission,
      hasAnyPermission,
      setUser,
    }),
    [user, userRole, token, logout, hasPermission, hasAnyPermission]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (context) return context;

  // Fallback when rendered outside Canteen AuthProvider
  const fallbackUser = buildNormalizedUser();
  const fallbackToken = getAuthToken() || null;
  const fallbackRole = fallbackUser?.role || 'Student';
  return {
    user: fallbackUser,
    role: fallbackRole,
    token: fallbackToken,
    loading: false,
    isAuthenticated: Boolean(fallbackUser && fallbackToken),
    logout: () => {
      clearAuthSession();
      window.location.replace('/login');
    },
    hasPermission: () => fallbackRole === 'Admin',
    hasAnyPermission: () => fallbackRole === 'Admin',
    setUser: () => {},
  };
};

export default AuthProvider;
