import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  ArrowRight,
  Lock,
  User,
  Eye,
  EyeOff,
  AlertCircle,
  CheckCircle2,
  ShieldCheck,
  X,
} from "lucide-react";
import generalSettingsIcon from "@/assets/sidebar-3d/general-settings.svg";
import ThemeSettingsCard from "@/shared/components/ThemeSettingsCard.jsx";
import DashboardLayout from "@/shared/layouts/DashboardLayout/DashboardLayout.jsx";
import { Toast } from "@/shared/components/Ui.jsx";
import apiClient, { getApiErrorMessage } from "@/api/axios.js";
import { apiEndpoints } from "@/api/apiEndpoints.js";
import { getAuthUser } from "@/modules/auth/authStorage.js";
import {
  passwordRequirementResults,
  passwordStrength,
  validateStrongPassword,
} from "@/modules/auth/passwordPolicy.js";
import "@/modules/faculty/styles/FacultySettings.css";

export default function ExamCellSettingsPage({
  subtitle = "Manage your exam cell account, profile settings, password, and appearance preferences.",
  breadcrumb = ["Exam Cell", "Settings"],
  embedded = false,
  profilePath = "/exam-cell-dashboard/profile",
} = {}) {
  const navigate = useNavigate();
  const authUser = getAuthUser() || {};

  const [modalOpen, setModalOpen] = useState(false);
  const [activeTab, setActiveTab] = useState("password"); // "password" | "profile"

  const [oldPassword, setOldPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showOldPassword, setShowOldPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState("");
  const [passwordSuccess, setPasswordSuccess] = useState(false);
  const [toast, setToast] = useState(null);

  const [staffProfile, setStaffProfile] = useState(() => ({
    fullName:
      authUser.fullName ||
      authUser.name ||
      [authUser.firstName, authUser.lastName].filter(Boolean).join(" ") ||
      "",
    employeeId: authUser.employeeId || authUser.empId || "",
    designation: authUser.designation || authUser.role || "",
    department: authUser.department || "",
    email: authUser.email || "",
    mobile: authUser.mobile || authUser.phone || "",
  }));

  useEffect(() => {
    let active = true;
    apiClient
      .get("/api/v1/staff/me", { skipErrorLog: true })
      .then((res) => {
        if (!active) return;
        const d = res?.data?.data || res?.data || null;
        if (!d || typeof d !== "object") return;
        const fullName =
          [d.firstName, d.middleName, d.lastName].filter(Boolean).join(" ").trim() ||
          d.fullName ||
          d.name ||
          "";
        setStaffProfile((prev) => ({
          fullName: fullName || prev.fullName,
          employeeId: d.employeeId || prev.employeeId,
          designation: d.designationName || d.designation || prev.designation,
          department: d.departmentName || d.department || prev.department,
          email: d.email || d.personalEmail || prev.email,
          mobile: d.mobile || d.phone || prev.mobile,
        }));
      })
      .catch(() => {
        // Keep authenticated session details when /staff/me is restricted
      });
    return () => {
      active = false;
    };
  }, []);

  const policyResults = passwordRequirementResults(newPassword);
  const strengthLabel = newPassword ? passwordStrength(newPassword) : "";
  const satisfiedCount = policyResults.filter((r) => r.satisfied).length;
  const strengthColor =
    satisfiedCount <= 2 ? "#ef4444" : satisfiedCount < policyResults.length ? "#f59e0b" : "#16a34a";
  const strengthPercent = (satisfiedCount / policyResults.length) * 100;
  const isConfirmEntered = Boolean(confirmPassword);
  const isPasswordsMatch = isConfirmEntered && newPassword === confirmPassword;

  const resetPasswordState = () => {
    setOldPassword("");
    setNewPassword("");
    setConfirmPassword("");
    setShowOldPassword(false);
    setShowNewPassword(false);
    setShowConfirmPassword(false);
    setFormError("");
    setPasswordSuccess(false);
  };

  const openGeneralModal = (tab = "password") => {
    resetPasswordState();
    setActiveTab(tab);
    setModalOpen(true);
  };

  const closeGeneralModal = () => {
    if (isSubmitting) return;
    resetPasswordState();
    setModalOpen(false);
  };

  useEffect(() => {
    if (!modalOpen) return undefined;
    const handleKeyDown = (e) => {
      if (e.key === "Escape" && !isSubmitting) {
        setModalOpen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [modalOpen, isSubmitting]);

  const handleChangePassword = async (e) => {
    if (e) e.preventDefault();
    if (isSubmitting) return;

    setFormError("");
    setPasswordSuccess(false);

    if (!oldPassword.trim() || !newPassword || !confirmPassword) {
      setFormError("Please fill in all password fields.");
      return;
    }
    if (newPassword !== newPassword.trim()) {
      setFormError("New password cannot start or end with spaces.");
      return;
    }

    const policyError = validateStrongPassword(newPassword);
    if (policyError) {
      setFormError(policyError);
      return;
    }
    if (newPassword === oldPassword) {
      setFormError("New password cannot be the same as current password.");
      return;
    }
    if (confirmPassword !== newPassword) {
      setFormError("New password and confirmation password do not match.");
      return;
    }

    setIsSubmitting(true);
    try {
      const payload = {
        oldPassword,
        currentPassword: oldPassword,
        newPassword,
        confirmNewPassword: confirmPassword,
        confirmPassword,
      };

      const response = await apiClient.post(apiEndpoints.auth.changePassword, payload, {
        timeout: 10000,
      });

      const body = response?.data;
      if (
        body &&
        (body.success === false ||
          body.Success === false ||
          body.status === false ||
          body.Status === false)
      ) {
        setFormError(
          body.message ||
            body.Message ||
            "Failed to update password. Please check your current password."
        );
        return;
      }

      const successMsg =
        (typeof body === "string" && body.trim()) ||
        body?.message ||
        body?.Message ||
        "Password changed successfully.";

      try {
        window.localStorage.removeItem("pirnav-remember-credentials");
      } catch {
        /* ignore storage cleanup errors */
      }

      resetPasswordState();
      setPasswordSuccess(true);
      setToast({ message: successMsg, type: "success" });
      setTimeout(() => {
        setModalOpen(false);
        setPasswordSuccess(false);
      }, 900);
    } catch (err) {
      const status = err?.response?.status;
      const apiMsg = getApiErrorMessage(err);
      if (status === 401) {
        setFormError(
          apiMsg && !/session has expired/i.test(apiMsg)
            ? apiMsg
            : "Current password is incorrect or your session has expired."
        );
      } else {
        setFormError(
          apiMsg ||
            err?.response?.data?.title ||
            "Failed to change password. Please check your current password and try again."
        );
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const content = (
    <>
      {toast && (
        <Toast
          message={toast.message}
          type={toast.type}
          onClose={() => setToast(null)}
        />
      )}

      {/* Two-card Settings Grid matching Parent Settings layout */}
      <div
        className="faculty-settings-grid"
        style={{
          gridTemplateColumns: "repeat(auto-fill, minmax(320px, 380px))",
          gap: "20px",
          marginTop: "6px",
        }}
      >
        <article className="faculty-settings-card is-featured">
          <div className="faculty-settings-card-body">
            <div className="faculty-settings-card-header">
              <div className="faculty-settings-card-icon">
                <img
                  className="faculty-settings-card-image"
                  src={generalSettingsIcon}
                  alt=""
                  aria-hidden="true"
                />
              </div>
              <h3>General Settings</h3>
            </div>
            <p>
              Manage personal profile details, contact information, update account password, and security preferences.
            </p>
          </div>
          <div className="faculty-settings-card-footer">
            <button
              type="button"
              className="cms-btn cms-btn-primary"
              onClick={() => openGeneralModal("password")}
            >
              Manage General Settings <ArrowRight size={14} />
            </button>
          </div>
        </article>

        <ThemeSettingsCard />
      </div>

      {/* General Settings Management Modal */}
      {modalOpen && (
        <div className="faculty-settings-modal-overlay" onClick={closeGeneralModal}>
          <div className="faculty-settings-modal" onClick={(e) => e.stopPropagation()}>
            <div className="faculty-settings-modal-head">
              <h2>
                <ShieldCheck size={20} className="faculty-settings-shield-icon" />
                General Settings Management
              </h2>
              <button
                type="button"
                className="faculty-settings-modal-close"
                onClick={closeGeneralModal}
                aria-label="Close"
              >
                <X size={18} />
              </button>
            </div>

            <div className="faculty-settings-tabs" role="tablist" aria-label="General settings">
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "password"}
                className={`faculty-settings-tab-btn ${activeTab === "password" ? "is-active" : ""}`}
                onClick={() => {
                  setActiveTab("password");
                  setFormError("");
                  setPasswordSuccess(false);
                }}
              >
                <Lock size={15} /> Reset / Change Password
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "profile"}
                className={`faculty-settings-tab-btn ${activeTab === "profile" ? "is-active" : ""}`}
                onClick={() => setActiveTab("profile")}
              >
                <User size={15} /> Profile Details
              </button>
            </div>

            {activeTab === "password" && (
              <form onSubmit={handleChangePassword} noValidate>
                <div className="faculty-settings-modal-body">
                  {formError && (
                    <div className="faculty-settings-alert error" role="alert">
                      <AlertCircle size={16} style={{ flexShrink: 0 }} />
                      <span>{formError}</span>
                    </div>
                  )}
                  {passwordSuccess && (
                    <div className="faculty-settings-alert success">
                      <CheckCircle2 size={16} style={{ flexShrink: 0 }} />
                      <span>Password changed successfully!</span>
                    </div>
                  )}

                  <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                    <div className="faculty-settings-field">
                      <label htmlFor="ec-old-pass">Current Password</label>
                      <div className="faculty-settings-password-wrap">
                        <input
                          id="ec-old-pass"
                          type={showOldPassword ? "text" : "password"}
                          placeholder="Enter current password"
                          value={oldPassword}
                          onChange={(e) => {
                            setOldPassword(e.target.value);
                            if (formError) setFormError("");
                          }}
                          autoComplete="current-password"
                          disabled={isSubmitting}
                          required
                        />
                        <button
                          type="button"
                          className="faculty-settings-password-toggle"
                          onClick={() => setShowOldPassword((v) => !v)}
                          aria-label={showOldPassword ? "Hide current password" : "Show current password"}
                          tabIndex={-1}
                          disabled={isSubmitting}
                        >
                          {showOldPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                        </button>
                      </div>
                    </div>

                    <div className="faculty-settings-field">
                      <label htmlFor="ec-new-pass">New Password</label>
                      <div className="faculty-settings-password-wrap">
                        <input
                          id="ec-new-pass"
                          type={showNewPassword ? "text" : "password"}
                          placeholder="Enter new password (min 8 characters)"
                          value={newPassword}
                          onChange={(e) => {
                            setNewPassword(e.target.value);
                            if (formError) setFormError("");
                          }}
                          autoComplete="new-password"
                          disabled={isSubmitting}
                          required
                        />
                        <button
                          type="button"
                          className="faculty-settings-password-toggle"
                          onClick={() => setShowNewPassword((v) => !v)}
                          aria-label={showNewPassword ? "Hide new password" : "Show new password"}
                          tabIndex={-1}
                          disabled={isSubmitting}
                        >
                          {showNewPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                        </button>
                      </div>
                      {newPassword.length > 0 ? (
                        <div className="faculty-password-strength-box">
                          <div className="faculty-password-strength-label">
                            <span>Password Strength</span>
                            <span style={{ color: strengthColor, fontWeight: 700 }}>
                              {strengthLabel}
                            </span>
                          </div>
                          <div className="faculty-password-strength-bar-bg">
                            <div
                              className="faculty-password-strength-bar-fill"
                              style={{ width: `${strengthPercent}%`, backgroundColor: strengthColor }}
                            />
                          </div>
                          <div className="faculty-password-criteria-list">
                            {policyResults.map((req) => (
                              <span
                                key={req.key}
                                className={`faculty-password-criteria-item ${req.satisfied ? "met" : ""}`}
                              >
                                {req.satisfied ? "✓" : "○"} {req.label}
                              </span>
                            ))}
                          </div>
                        </div>
                      ) : (
                        <span className="faculty-settings-hint">
                          Include 8+ characters, uppercase, lowercase, number, and symbol.
                        </span>
                      )}
                    </div>

                    <div className="faculty-settings-field">
                      <label htmlFor="ec-conf-pass">Confirm New Password</label>
                      <div className="faculty-settings-password-wrap">
                        <input
                          id="ec-conf-pass"
                          type={showConfirmPassword ? "text" : "password"}
                          placeholder="Re-enter new password"
                          value={confirmPassword}
                          onChange={(e) => {
                            setConfirmPassword(e.target.value);
                            if (formError) setFormError("");
                          }}
                          autoComplete="new-password"
                          disabled={isSubmitting}
                          required
                        />
                        <button
                          type="button"
                          className="faculty-settings-password-toggle"
                          onClick={() => setShowConfirmPassword((v) => !v)}
                          aria-label={showConfirmPassword ? "Hide confirm password" : "Show confirm password"}
                          tabIndex={-1}
                          disabled={isSubmitting}
                        >
                          {showConfirmPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                        </button>
                      </div>
                      {isConfirmEntered && (
                        <div style={{ marginTop: 4 }}>
                          {isPasswordsMatch ? (
                            <span style={{ fontSize: 11, color: "#16a34a", fontWeight: 600 }}>
                              ✓ Passwords match
                            </span>
                          ) : (
                            <span style={{ fontSize: 11, color: "#dc2626", fontWeight: 600 }}>
                              ✕ Passwords do not match
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                <div className="faculty-settings-modal-foot">
                  <button
                    type="button"
                    className="cms-btn cms-btn-ghost"
                    onClick={closeGeneralModal}
                    disabled={isSubmitting}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="cms-btn cms-btn-primary"
                    disabled={isSubmitting}
                  >
                    {isSubmitting ? "Changing Password..." : "Change Password"}
                  </button>
                </div>
              </form>
            )}

            {activeTab === "profile" && (
              <div>
                <div className="faculty-settings-modal-body">
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
                    <div className="faculty-settings-field">
                      <label>Full Name</label>
                      <input type="text" value={staffProfile.fullName || "—"} disabled />
                    </div>
                    <div className="faculty-settings-field">
                      <label>Employee ID</label>
                      <input type="text" value={staffProfile.employeeId || "—"} disabled />
                    </div>
                    <div className="faculty-settings-field">
                      <label>Designation</label>
                      <input type="text" value={staffProfile.designation || "—"} disabled />
                    </div>
                    <div className="faculty-settings-field">
                      <label>Department</label>
                      <input type="text" value={staffProfile.department || "—"} disabled />
                    </div>
                    <div className="faculty-settings-field">
                      <label>Email</label>
                      <input type="text" value={staffProfile.email || "—"} disabled />
                    </div>
                    <div className="faculty-settings-field">
                      <label>Mobile</label>
                      <input type="text" value={staffProfile.mobile || "—"} disabled />
                    </div>
                  </div>
                </div>
                <div className="faculty-settings-modal-foot">
                  <button
                    type="button"
                    className="cms-btn cms-btn-ghost"
                    onClick={closeGeneralModal}
                  >
                    Close
                  </button>
                  <button
                    type="button"
                    className="cms-btn cms-btn-primary"
                    onClick={() => {
                      closeGeneralModal();
                      navigate(profilePath);
                    }}
                  >
                    Open My Profile <ArrowRight size={14} />
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );

  if (embedded) {
    return (
      <>
        <div className="ip-page-head" style={{ marginBottom: 16 }}>
          <div>
            <h1>Settings</h1>
            <p>{subtitle}</p>
          </div>
        </div>
        {content}
      </>
    );
  }

  return (
    <DashboardLayout
      title="Settings"
      subtitle={subtitle}
      breadcrumb={breadcrumb}
    >
      {content}
    </DashboardLayout>
  );
}
