import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import AuthLayout from "@/shared/layouts/AuthLayout.jsx";
import { Field, useForm } from "@/shared/components/Ui.jsx";
import apiClient, { getApiErrorMessage } from "@/api/axios.js";
import { clearPasswordResetContext, loginUser } from "@/modules/auth/services/authService.js";
import { getCurrentUserPermissions } from "@/modules/admin/AdminRolesPermissions/rolesPermissions.service.js";
import { clearAuthSession, saveAuthSession } from "@/modules/auth/authStorage.js";
import { invalidateEffectivePermissionsCache } from "@/modules/admin/AdminRolesPermissions/useEffectivePermissions.js";
import { isCanteenStaffRole, resolveHomePortalPath } from "@/routes/ProtectedRoute.jsx";
import { useCampusImages } from "../../admin/AdminSettings/campusImages.js";
import { getCampusContent } from "../../admin/AdminSettings/campusContent.js";
import { isSuperAdminRole } from "@/modules/super-admin/superAdminSession.js";
import { isStaffPortalUnlocked } from "@/modules/faculty/profileCompletion.js";
import { syncUserTheme } from "@/hooks/useTheme.js";

const fields = [
  {
    name: "email",
    label: "Email or Mobile",
    type: "text",
    required: true,
    placeholder: "Admin@CMS.com",
    autoComplete: "username",
    full: true,
  },
  {
    name: "password",
    label: "Password",
    type: "password",
    required: true,
    placeholder: "Password",
    autoComplete: "current-password",
    full: true,
  },
];

const REMEMBER_KEY = "pirnav-remember-credentials";
const LEGACY_REMEMBER_KEY = "pirnav-remember-email";

function saveRememberedCredentials(credentials) {
  try {
    if (credentials) {
      window.localStorage.setItem(REMEMBER_KEY, JSON.stringify(credentials));
    } else {
      window.localStorage.removeItem(REMEMBER_KEY);
    }
    window.localStorage.removeItem(LEGACY_REMEMBER_KEY);
  } catch {
    /* storage unavailable */
  }
}

export default function Login() {
  const content = getCampusContent(useCampusImages());
  const { values, errors, setValue, validate } = useForm(fields, {});
  const [busy, setBusy] = useState(false);
  const [remember, setRemember] = useState(false);
  const [error, setError] = useState("");
  const navigate = useNavigate();
  const safetyTimeoutRef = useRef(null);

  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const isDeactivatedReason = params.get("reason") === "deactivated";
      const storedDeactivatedMsg =
        window.sessionStorage.getItem("cms_account_deactivated_msg") ||
        window.localStorage.getItem("cms_account_deactivated_msg");

      if (isDeactivatedReason || storedDeactivatedMsg) {
        setError(
          storedDeactivatedMsg ||
            "Your account has been deactivated by an administrator. Please contact support."
        );
        window.sessionStorage.removeItem("cms_account_deactivated_msg");
        window.localStorage.removeItem("cms_account_deactivated_msg");
      }
    } catch {
      /* storage unavailable */
    }
  }, []);

  useEffect(() => {
    return () => {
      if (safetyTimeoutRef.current) clearTimeout(safetyTimeoutRef.current);
    };
  }, []);


  useEffect(() => {
    try {
      const saved = JSON.parse(window.localStorage.getItem(REMEMBER_KEY) || "null");
      if (typeof saved?.emailOrMobile === "string" && typeof saved?.password === "string") {
        setValue("email", saved.emailOrMobile);
        setValue("password", saved.password);
        setRemember(true);
      } else {
        const savedEmail = window.localStorage.getItem(LEGACY_REMEMBER_KEY);
        if (savedEmail) {
          setValue("email", savedEmail);
          setRemember(true);
        }
      }
    } catch {
      /* storage unavailable */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const submit = async (e) => {
    e.preventDefault();
    if (busy) return;
    setError("");
    // Password managers can populate the DOM without dispatching the input
    // event React uses to update controlled field state. Read the submitted
    // controls so the credentials visible to the user are the ones we send.
    const submitted = new FormData(e.currentTarget);
    const emailOrMobile = String(submitted.get("email") || values.email || "").trim();
    const password = String(submitted.get("password") || values.password || "").trim();
    if (!emailOrMobile || !password) {
      validate();
      return;
    }

    if (!remember) saveRememberedCredentials(null);

    setBusy(true);
    if (safetyTimeoutRef.current) clearTimeout(safetyTimeoutRef.current);
    safetyTimeoutRef.current = setTimeout(() => {
      setBusy(false);
      setError("Sign-in request timed out. Please check your connection and try again.");
    }, 12000);

    // A login attempt must not inherit authorization from an older session.
    clearAuthSession();
    try {
      const result = await loginUser({ emailOrMobile, password });
      if (!result.token) throw new Error("The login response did not include an access token.");
      saveAuthSession({ token: result.token, user: result.user, role: result.user.role }, remember);
      if (isSuperAdminRole(result.user?.role)) {
        navigate("/super-admin/dashboard", { replace: true });
        return;
      }

      // Non-blocking bounded permissions + staff profile hydration (max 7s, with 1 retry on /staff/me)
      // so role/designation-specific portals (e.g. Canteen Chef -> /canteen-staff-dashboard) resolve reliably even on slow networks.
      const needsStaffProfile = Boolean(
        !result.user?.isAdmin &&
          (!result.user?.designation || !result.user?.department) &&
          (result.user?.staffId || /staff|non.?teach/i.test(String(result.user?.role || "")))
      );
      try {
        const timeoutPromise = new Promise((resolve) => setTimeout(() => resolve(null), 7000));
        const permsPromise = getCurrentUserPermissions().catch(() => null);
        const fetchStaffProfileWithRetry = () =>
          apiClient
            .get("/api/v1/staff/me", { skipErrorLog: true })
            .catch(() => apiClient.get("/api/v1/staff/me", { skipErrorLog: true }).catch(() => null));
        const staffProfilePromise = needsStaffProfile
          ? fetchStaffProfileWithRetry()
          : Promise.resolve(null);

        const settled = await Promise.race([
          Promise.all([permsPromise, staffProfilePromise]),
          timeoutPromise,
        ]);

        if (Array.isArray(settled)) {
          const [permsRes, profileRes] = settled;
          let updatedSession = false;
          if (permsRes?.data && Array.isArray(permsRes.data)) {
            result.user.permissions = permsRes.data;
            updatedSession = true;
          }
          const profileData = profileRes?.data?.data || profileRes?.data || null;
          if (profileData && typeof profileData === "object") {
            result.user = {
              ...result.user,
              staffId: result.user.staffId || profileData.staffId || profileData.id || null,
              employeeId: result.user.employeeId || profileData.employeeId || null,
              designation:
                result.user.designation ||
                profileData.designationName ||
                profileData.designation ||
                "",
              designationName:
                result.user.designationName ||
                profileData.designationName ||
                profileData.designation ||
                "",
              department:
                result.user.department ||
                profileData.departmentName ||
                profileData.department ||
                "",
              departmentName:
                result.user.departmentName ||
                profileData.departmentName ||
                profileData.department ||
                "",
              staffType: result.user.staffType || profileData.staffType || null,
              campusId: result.user.campusId || profileData.campusId || undefined,
              campusName: result.user.campusName || profileData.campusName || undefined,
              outletId: result.user.outletId || profileData.outletId || undefined,
              outletName: result.user.outletName || profileData.outletName || undefined,
            };
            updatedSession = true;
          }
          if (!result.user.roleType && isCanteenStaffRole(result.user?.role, result.user)) {
            result.user.roleType = "canteen_staff";
            updatedSession = true;
          }
          if (updatedSession) {
            saveAuthSession({ token: result.token, user: result.user, role: result.user.role }, remember);
          }
        }
      } catch (e) {
        console.warn("Could not load user permissions at login:", e?.message);
      }
      invalidateEffectivePermissionsCache();
      if (remember) saveRememberedCredentials({ emailOrMobile, password });

      const userWithRoleType = {
        ...result.user,
        roleType: result.user?.roleType || result.roleType,
      };
      const homePath = resolveHomePortalPath(result.user?.role, userWithRoleType, result.user?.permissions);

      if (safetyTimeoutRef.current) clearTimeout(safetyTimeoutRef.current);
      setBusy(false);
      await syncUserTheme({ force: true }).catch(() => {});

      if (homePath === "/faculty-dashboard") {
        const pStatus = result?.user?.profileStatus;
        const isCompleted = isStaffPortalUnlocked(pStatus, result?.user?.isOnboarded === true);
        navigate(isCompleted ? "/faculty-dashboard" : "/faculty-dashboard/profile", { replace: true });
      } else {
        navigate(homePath, { replace: true });
      }
    } catch (loginError) {
      clearAuthSession();
      const status = Number(loginError?.response?.status || 0);
      if ([400, 401, 403].includes(status) || loginError?.code === "INVALID_CREDENTIALS") {
        try {
          const saved = JSON.parse(window.localStorage.getItem(REMEMBER_KEY) || "null");
          if (saved && String(saved.emailOrMobile || "").trim().toLowerCase() === emailOrMobile.toLowerCase()) {
            saveRememberedCredentials(null);
          }
        } catch {
          /* storage unavailable */
        }
      }
      const serverMessage =
        loginError?.response?.data?.message ||
        loginError?.response?.data?.Message ||
        loginError?.response?.data?.error ||
        loginError?.response?.data?.Error ||
        loginError?.response?.data?.detail ||
        (typeof loginError?.response?.data === "string" ? loginError.response.data : null) ||
        loginError?.message;

      const displayMessage =
        serverMessage &&
        serverMessage !== "Error" &&
        !serverMessage.startsWith("Authentication failed because")
          ? serverMessage
          : [400, 401, 403].includes(status) || loginError?.code === "INVALID_CREDENTIALS"
          ? "Invalid Email or Password"
          : loginError?.code === "ECONNABORTED" || loginError?.message?.includes("timeout")
          ? "Sign-in request timed out. Please check your connection and try again."
          : getApiErrorMessage(loginError) || "Unable to sign in right now. Please try again.";

      setError(displayMessage);
    } finally {
      if (safetyTimeoutRef.current) clearTimeout(safetyTimeoutRef.current);
      setBusy(false);
    }
  };

  return (
    <AuthLayout title={content.loginHeading} subtitle={content.loginDescription}>
      <form
        className={busy ? "auth-login-form is-busy" : "auth-login-form"}
        onSubmit={submit}
        noValidate
        autoComplete="on"
        aria-busy={busy}
      >
        {error ? (
          <div className="cms-alert-error" role="alert">
            {error}
          </div>
        ) : null}
        <fieldset className="auth-login-fieldset" disabled={busy}>
          <div className="cms-form-grid">
            {fields.map((f) => (
              <Field
                key={f.name}
                field={f}
                value={values[f.name]}
                error={errors[f.name]}
                onChange={setValue}
              />
            ))}
          </div>
          <div className="cms-auth-row">
            <label className="cms-check" htmlFor="remember-me">
              <input
                id="remember-me"
                name="remember"
                type="checkbox"
                checked={remember}
                onChange={(e) => {
                  setRemember(e.target.checked);
                  if (!e.target.checked) saveRememberedCredentials(null);
                }}
              />
              <span>Remember me</span>
            </label>
            <Link
              to="/forgot-password"
              state={{ email: String(values.email || "").trim() }}
              className={busy ? "is-disabled" : ""}
              aria-disabled={busy}
              tabIndex={busy ? -1 : undefined}
              onClick={(event) => {
                if (busy) {
                  event.preventDefault();
                  return;
                }
                clearPasswordResetContext();
              }}
            >
              Forgot password?
            </Link>
          </div>
          <button type="submit" className="cms-btn cms-btn-primary auth-submit-btn" disabled={busy}>
            {busy ? "Signing in..." : content.loginButton}
          </button>
        </fieldset>
      </form>
    </AuthLayout>
  );
}
