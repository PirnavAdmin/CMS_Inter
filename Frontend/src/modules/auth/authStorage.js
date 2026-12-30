const AUTH_KEYS = ["token", "user", "role", "cms-parent-active-child", "cms_permissions", "cms_permissions_updated_at", "cms_permissions_cache", "rolePermissions"];

const storageValue = (storage, key) => {
  try { return storage?.getItem(key) ?? null; }
  catch { return null; }
};

export const getAuthItem = (key) => {
  if (typeof window === "undefined") return null;
  return storageValue(window.sessionStorage, key) ?? storageValue(window.localStorage, key);
};

export const getAuthToken = () => {
  const token = getAuthItem("token") || "";
  if (!token || token === "null" || token === "undefined") return "";

  if (
    token.startsWith("mock-") ||
    token.startsWith("demo-") ||
    token.startsWith("tm-") ||
    token.startsWith("parent-") ||
    token.startsWith("exam-cell-") ||
    token.startsWith("non-teaching-")
  ) {
    return "";
  }
  return token;
};

export const cleanUserObject = (user) => {
  if (!user || typeof user !== "object") return user;
  const cleaned = { ...user };
  for (const key of ["name", "fullName", "displayName"]) {
    if (typeof cleaned[key] === "string") {
      cleaned[key] = cleaned[key].replace(/\bDemo\s*/gi, "").trim();
    }
  }
  return cleaned;
};

export const getAuthUser = () => {
  try {
    const parsed = JSON.parse(getAuthItem("user") || "null");
    if (!parsed || typeof parsed !== "object") return parsed;

    const cleaned = cleanUserObject(parsed);

    // Fallback: decode CollegeId, CampusId, and UserId from JWT token if missing on user object
    if (!cleaned.collegeId || !cleaned.campusId || !cleaned.userId) {
      const token = getAuthItem("token");
      if (token && typeof token === "string" && token.includes(".")) {
        try {
          const parts = token.split(".");
          if (parts[1]) {
            const normalized = parts[1].replace(/-/g, "+").replace(/_/g, "/");
            const decoded = JSON.parse(
              typeof window !== "undefined" && typeof window.atob === "function"
                ? window.atob(normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "="))
                : Buffer.from(normalized, "base64").toString("utf-8")
            );
            const cid = decoded.CollegeId ?? decoded.collegeId ?? decoded.college_id;
            if (!cleaned.collegeId && cid !== undefined && cid !== null && String(cid).trim() !== "" && !isNaN(Number(cid))) {
              cleaned.collegeId = Number(cid);
            }
            const campId = decoded.CampusId ?? decoded.campusId ?? decoded.campus_id;
            if (!cleaned.campusId && campId !== undefined && campId !== null && String(campId).trim() !== "" && !isNaN(Number(campId))) {
              cleaned.campusId = Number(campId);
            }
            const uid = decoded.UserId ?? decoded.userId ?? decoded.sub ?? decoded.nameid;
            if (!cleaned.userId && uid !== undefined && uid !== null && String(uid).trim() !== "" && !isNaN(Number(uid))) {
              cleaned.userId = Number(uid);
            }
          }
        } catch {
          // Token decode fallback
        }
      }
    }
    const hasDemoName = ["name", "fullName", "displayName"].some(
      (key) => typeof parsed[key] === "string" && /\bDemo\b/i.test(parsed[key]),
    );
    if (hasDemoName && typeof window !== "undefined") {
      try {
        for (const storage of [window.localStorage, window.sessionStorage]) {
          if (storage.getItem("user")) storage.setItem("user", JSON.stringify(cleaned));
        }
      } catch {
        // Storage may be unavailable in restricted browser contexts.
      }
    }

    if (String(cleaned.role || "").toLowerCase() === "parent" && (cleaned.id === "parent-001" || !cleaned.userId)) {
      // Keep the existing demo parent account mapping for the seeded parent session.
      return {
        ...cleaned,
        id: "859",
        userId: 859,
        name: cleaned.name || "Naveen Ponnapula",
        fullName: "Parent / Guardian",
        email: "naveenponnapula0@gmail.com",
        mobile: "8765445678",
        role: "Parent",
        studentId: "860",
        studentName: "niharika",
      };
    }

    const roleLower = String(cleaned.role || "").toLowerCase();
    if (roleLower.includes("exam") || roleLower.includes("examination")) {
      const hasMultiTenantCollege = Boolean(cleaned.collegeId && Number(cleaned.collegeId) !== 1);
      return {
        ...cleaned,
        id: cleaned.id || 890,
        userId: cleaned.userId || 890,
        staffId: cleaned.staffId || (hasMultiTenantCollege ? null : 1109),
        campusId: cleaned.campusId || (hasMultiTenantCollege ? null : 1),
        assignedCampusIds: Array.isArray(cleaned.assignedCampusIds) && cleaned.assignedCampusIds.length > 0
          ? cleaned.assignedCampusIds
          : (hasMultiTenantCollege ? [] : [1]),
      };
    }

    return cleaned;
  } catch {
    return null;
  }
};

export const clearAuthSession = () => {
  if (typeof window === "undefined") return;
  AUTH_KEYS.forEach((key) => {
    try { window.localStorage.removeItem(key); } catch { /* Storage may be unavailable. */ }
    try { window.sessionStorage.removeItem(key); } catch { /* Storage may be unavailable. */ }
  });
  try {
    window.localStorage.removeItem("staff_profile_data");
    window.sessionStorage.removeItem("staff_profile_data");
    // Remove tenant/campus/module cached keys to prevent cross-college leakage on the same browser
    const exactTenantKeys = new Set([
      "cms_hostel_fee_payments",
      "hostel_vacated_students",
      "cms_certificates",
      "cms_offer_letter_templates",
      "cms_offer_letter_automation",
      "cms_custom_tokens",
      "pjc-credential-settings",
      "NumberSeries_Config",
      "NumberSeries_Deleted",
      "studentAdmissionRecords",
      "studentAcademicAssignments",
      "cms_admin_profile",
      "cms_admin_photo",
    ]);
    Object.keys(window.localStorage || {}).forEach((k) => {
      if (
        (k.startsWith("staff_profile_") && k !== "staff_profile_photo" && !k.endsWith("_photo")) ||
        k.startsWith("cms_campuses_data") ||
        k.startsWith("cms_selected_campus_id") ||
        k.startsWith("cms_cached_boards") ||
        k.startsWith("cms_cached_academic_years") ||
        k.startsWith("cms_selected_board") ||
        k.startsWith("cms_selected_academic_year") || k.startsWith("NumberSeries_") || k.startsWith("pirnav_") || k === "cms_certificates" || k.startsWith("cms-parent-") || k.startsWith("cms_examcell_")
      ) {
        window.localStorage.removeItem(k);
      }
    });
    Object.keys(window.sessionStorage || {}).forEach((k) => {
      if (
        k.startsWith("cms_examcell_") ||
        k.startsWith("cms-parent-") ||
        k.startsWith("NumberSeries_") ||
        k === "pjc-mock-salary-v1" ||
        k === "warden-holiday-view" ||
        k === "campusai-pending-login-intro" ||
        k === "campusai-launcher-state" ||
        k === "campusai-fab-position" ||
        (k.startsWith("staff_profile_") && k !== "staff_profile_photo" && !k.endsWith("_photo"))
      ) {
        window.sessionStorage.removeItem(k);
      }
    });
  } catch { /* Storage unavailable */ }
  try {
    window.dispatchEvent(new Event("cms-auth-logout"));
  } catch { /* Event dispatch unavailable */ }
};

export const saveAuthSession = ({ token, user, role }, persistent) => {
  clearAuthSession();
  if (!token || typeof window === "undefined") return;
  const storage = persistent ? window.localStorage : window.sessionStorage;
  storage.setItem("token", String(token));
  const cleanedUser = cleanUserObject(user);
  storage.setItem("user", JSON.stringify(cleanedUser));
  storage.setItem("role", String(role ?? cleanedUser?.role ?? ""));
  try {
    window.sessionStorage.setItem("campusai-pending-login-intro", "1");
    window.sessionStorage.removeItem("campusai-launcher-state");
    window.sessionStorage.removeItem("campusai-fab-position");
  } catch { /* Storage unavailable */ }
  try {
    window.dispatchEvent(new Event("cms-auth-login"));
  } catch { /* Event dispatch unavailable */ }
};

export const getTenantKey = (baseKey) => {
  try {
    const user = getAuthUser();
    const cid = user?.collegeId ?? user?.CollegeId;
    if (cid !== null && cid !== undefined && Number(cid) > 0) {
      const campus = window.localStorage.getItem(`cms_selected_campus_id_c${cid}`) || user?.campusId || user?.CampusId || "";
      return campus ? `${baseKey}_c${cid}_p${campus}` : `${baseKey}_c${cid}`;
    }
  } catch { /* ignore */ }
  return baseKey;
};

export const updateAuthToken = (token) => {
  if (!token || typeof window === "undefined") return;
  const rawToken = String(token).replace(/^Bearer\s+/i, "").trim();
  if (window.localStorage.getItem("token")) {
    window.localStorage.setItem("token", rawToken);
  }
  if (window.sessionStorage.getItem("token")) {
    window.sessionStorage.setItem("token", rawToken);
  }
  if (!window.localStorage.getItem("token") && !window.sessionStorage.getItem("token")) {
    window.localStorage.setItem("token", rawToken);
  }
};

