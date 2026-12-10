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
import ParentLayout from "../components/ParentLayout.jsx";
import { useParentPortal } from "../context/ParentPortalContext.jsx";
import { getStoredParentProfile } from "../parentData.js";
import { Toast } from "@/shared/components/Ui.jsx";
import { getApiErrorMessage } from "@/api/axios.js";
import { changeParentPassword } from "@/api/parentApi.js";
import "@/modules/faculty/styles/FacultySettings.css";
import "../ParentDashboard.css";

export default function ParentSettingsPage() {
  const navigate = useNavigate();
  const { parentUser, availableChildren = [] } = useParentPortal() || {};
  const parentProfile = parentUser || getStoredParentProfile(parentUser?.id) || {};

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
  const [toastMessage, setToastMessage] = useState("");

  const pwdCriteria = {
    minLength: (newPassword || "").length >= 6,
    hasUpper: /[A-Z]/.test(newPassword || ""),
    hasNumber: /[0-9]/.test(newPassword || ""),
    hasSpecial: /[^A-Za-z0-9]/.test(newPassword || ""),
  };
  const metCount = Object.values(pwdCriteria).filter(Boolean).length;
  const strengthLabel =
    !newPassword
      ? ""
      : metCount <= 1
      ? "Weak"
      : metCount <= 3
      ? "Medium"
      : "Strong";
  const strengthColor =
    metCount <= 1 ? "#ef4444" : metCount <= 3 ? "#f59e0b" : "#16a34a";
  const strengthPercent = (metCount / 4) * 100;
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
    if (newPassword.length < 6) {
      setFormError("New password must be at least 6 characters.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setFormError("New password and confirm password do not match.");
      return;
    }
    if (newPassword === oldPassword) {
      setFormError("New password must be different from your current password.");
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await changeParentPassword({
        oldPassword,
        newPassword,
        confirmPassword,
      });

      const isExplicitFailure =
        res?.success === false ||
        res?.Success === false ||
        res?.status === false ||
        res?.Status === false;

      if (isExplicitFailure) {
        setFormError(
          res?.message ||
            res?.Message ||
            "Failed to change password. Please check your current password."
        );
        return;
      }

      const successMsg =
        (typeof res === "string" && res.trim()) ||
        res?.message ||
        res?.Message ||
        "Password updated successfully! Use your new password on your next login.";

      try {
        window.localStorage.removeItem("pirnav-remember-credentials");
      } catch {
        /* ignore storage cleanup errors */
      }

      resetPasswordState();
      setPasswordSuccess(true);
      setToastMessage(successMsg);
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
        setFormError(apiMsg || "Failed to update password. Please verify your current password.");
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <ParentLayout
      title="Settings"
      subtitle="Manage your parent account, profile settings, password, and appearance preferences."
      breadcrumb={["Parent Portal", "Settings"]}
    >
      <div className="parent-dashboard-wrapper">
        <Toast message={toastMessage} onClose={() => setToastMessage("")} />

        {/* Two-card Settings Grid matching Transport/Staff Settings layout */}
        <div className="faculty-settings-grid" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(320px, 380px))", gap: "20px", marginTop: "6px" }}>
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
                        <span>Password updated successfully!</span>
                      </div>
                    )}

                    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                      <div className="faculty-settings-field">
                        <label htmlFor="old-pass">Current Password</label>
                        <div className="faculty-settings-password-wrap">
                          <input
                            id="old-pass"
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
                        <label htmlFor="new-pass">New Password</label>
                        <div className="faculty-settings-password-wrap">
                          <input
                            id="new-pass"
                            type={showNewPassword ? "text" : "password"}
                            placeholder="Enter new password (min 6 characters)"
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
                              <span className={`faculty-password-criteria-item ${pwdCriteria.minLength ? "met" : ""}`}>
                                {pwdCriteria.minLength ? "✓" : "○"} Min. 6 chars
                              </span>
                              <span className={`faculty-password-criteria-item ${pwdCriteria.hasUpper ? "met" : ""}`}>
                                {pwdCriteria.hasUpper ? "✓" : "○"} 1 Uppercase (A-Z)
                              </span>
                              <span className={`faculty-password-criteria-item ${pwdCriteria.hasNumber ? "met" : ""}`}>
                                {pwdCriteria.hasNumber ? "✓" : "○"} 1 Number (0-9)
                              </span>
                              <span className={`faculty-password-criteria-item ${pwdCriteria.hasSpecial ? "met" : ""}`}>
                                {pwdCriteria.hasSpecial ? "✓" : "○"} 1 Symbol (!@#$)
                              </span>
                            </div>
                          </div>
                        ) : (
                          <span className="faculty-settings-hint">
                            Include uppercase letters, numbers, and symbols for high strength.
                          </span>
                        )}
                      </div>

                      <div className="faculty-settings-field">
                        <label htmlFor="conf-pass">Confirm New Password</label>
                        <div className="faculty-settings-password-wrap">
                          <input
                            id="conf-pass"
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
                      {isSubmitting ? "Updating Password..." : "Update Password"}
                    </button>
                  </div>
                </form>
              )}

              {activeTab === "profile" && (
                <div>
                  <div className="faculty-settings-modal-body">
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
                      <div className="faculty-settings-field">
                        <label>Guardian Name</label>
                        <input type="text" value={parentProfile.name || "—"} disabled />
                      </div>
                      <div className="faculty-settings-field">
                        <label>Relation</label>
                        <input type="text" value={parentProfile.relation || "Parent / Guardian"} disabled />
                      </div>
                      <div className="faculty-settings-field">
                        <label>Primary Mobile</label>
                        <input type="text" value={parentProfile.mobile || "—"} disabled />
                      </div>
                      <div className="faculty-settings-field">
                        <label>Primary Email</label>
                        <input type="text" value={parentProfile.email || "—"} disabled />
                      </div>
                      <div className="faculty-settings-field" style={{ gridColumn: "1 / -1" }}>
                        <label>Linked Students</label>
                        <input
                          type="text"
                          value={
                            availableChildren.length > 0
                              ? availableChildren.map((c) => c.name).filter(Boolean).join(", ")
                              : "—"
                          }
                          disabled
                        />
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
                        navigate("/parent-dashboard/profile");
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
      </div>
    </ParentLayout>
  );
}
