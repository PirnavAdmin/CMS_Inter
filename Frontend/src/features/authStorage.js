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

    // Fallback: decode CollegeId from JWT token if missing on user object
    if (!cleaned.collegeId) {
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
            const cid = decoded.CollegeId || decoded.collegeId;
            if (cid && !isNaN(Number(cid))) {
              cleaned.collegeId = Number(cid);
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
      return {
        ...cleaned,
        id: cleaned.id || 890,
        userId: cleaned.userId || 890,
        staffId: cleaned.staffId || 1109,
        campusId: cleaned.campusId || 1,
        assignedCampusIds: Array.isArray(cleaned.assignedCampusIds) && cleaned.assignedCampusIds.length > 0 ? cleaned.assignedCampusIds : [1],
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
    // Remove namespaced staff profiles but preserve user profile photos across logins/logouts
    Object.keys(window.localStorage || {}).forEach((k) => {
      if (k.startsWith("staff_profile_") && k !== "staff_profile_photo" && !k.endsWith("_photo")) {
        window.localStorage.removeItem(k);
      }
    });
    Object.keys(window.sessionStorage || {}).forEach((k) => {
      if (k.startsWith("staff_profile_") && k !== "staff_profile_photo" && !k.endsWith("_photo")) {
        window.sessionStorage.removeItem(k);
      }
    });
  } catch { /* Storage unavailable */ }
};

export const saveAuthSession = ({ token, user, role }, persistent) => {
  clearAuthSession();
  if (!token || typeof window === "undefined") return;
  const storage = persistent ? window.localStorage : window.sessionStorage;
  storage.setItem("token", String(token));
  const cleanedUser = cleanUserObject(user);
  storage.setItem("user", JSON.stringify(cleanedUser));
  storage.setItem("role", String(role ?? cleanedUser?.role ?? ""));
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

