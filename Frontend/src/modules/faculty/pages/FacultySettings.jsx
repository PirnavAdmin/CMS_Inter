import React, { useState, useEffect, useCallback } from "react";
import { ArrowRight, Lock, Bell, CheckCircle2, AlertCircle, X, ShieldCheck, Eye, EyeOff, Palette, Sun, Moon, Check } from "lucide-react";
import { useTheme, VALID_PALETTES } from "@/hooks/useTheme.js";
import { THEME_OPTIONS } from "@/shared/components/ThemePalettePicker.jsx";
import generalSettingsIcon from "@/assets/sidebar-3d/general-settings.svg";
import { useFaculty } from "../FacultyContext.jsx";
import apiClient, { getApiErrorMessage } from "@/api/apiClient.js";
import { apiEndpoints } from "@/api/apiEndpoints.js";
import "../styles/FacultySettings.css";

export default function FacultySettings() {
  const { profileData, setProfileData, notify } = useFaculty();
  const {
    theme,
    setTheme,
    toggle: toggleTheme,
    palette,
    setPalette,
    customColor,
    setCustomColor,
    isThemeLocked
  } = useTheme();
  const [modalOpen, setModalOpen] = useState(false);
  const [activeTab, setActiveTab] = useState("password"); // "password" | "preferences"

  // Password Form State
  const [passwordForm, setPasswordForm] = useState({
    currentPassword: "",
    newPassword: "",
    confirmPassword: "",
  });
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [passwordError, setPasswordError] = useState("");
  const [passwordSuccess, setPasswordSuccess] = useState(false);

  // Live Password Criteria & Strength Feedback
  const newPwd = passwordForm.newPassword || "";
  const pwdCriteria = {
    minLength: newPwd.length >= 6,
    hasUpper: /[A-Z]/.test(newPwd),
    hasNumber: /[0-9]/.test(newPwd),
    hasSpecial: /[^A-Za-z0-9]/.test(newPwd),
  };
  const metCount = Object.values(pwdCriteria).filter(Boolean).length;
  const isPasswordStrong = metCount === 4;

  const strengthLabel =
    newPwd.length === 0 ? "" :
    metCount <= 1 ? "Weak" :
    metCount <= 3 ? "Medium" :
    "Strong";

  const strengthColor =
    metCount <= 1 ? "#ef4444" :
    metCount <= 3 ? "#f59e0b" :
    "#16a34a";

  const strengthPercent = (metCount / 4) * 100;

  const confirmPwd = passwordForm.confirmPassword || "";
  const isConfirmEntered = confirmPwd.length > 0;
  const isPasswordsMatch = isConfirmEntered && newPwd === confirmPwd;

  // General Preferences State
  const [preferences, setPreferences] = useState({
    emailAlerts: true,
    smsAlerts: false,
    timetableReminder: true,
    autoLogoutTimeout: "30",
  });

  // Action / Loading States
  const [loadingSettings, setLoadingSettings] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);
  const [savingPreferences, setSavingPreferences] = useState(false);

  // Load Settings from Backend API
  const loadSettings = useCallback(async () => {
    setLoadingSettings(true);
    try {
      const res = await apiClient.get(apiEndpoints.faculty.settings);
      const data = res?.data?.data || res?.data;
      if (data) {
        if (data.profile && setProfileData) {
          setProfileData((current) => ({
            ...current,
            id: data.profile.id || current.id,
            fullName: data.profile.fullName || current.fullName,
            employeeId: data.profile.employeeId || current.employeeId,
            department: data.profile.department || current.department,
            designation: data.profile.designation || current.designation,
            mobile: data.profile.mobile || current.mobile,
            email: data.profile.personalEmail || current.email,
            personalEmail: data.profile.personalEmail || current.personalEmail,
            address: data.profile.address || current.address,
            altMobile: data.profile.emergencyContact || current.altMobile,
          }));
        }

        if (data.preferences) {
          setPreferences({
            emailAlerts: data.preferences.emailAlerts ?? true,
            smsAlerts: data.preferences.smsAlerts ?? false,
            timetableReminder: data.preferences.timetableReminder ?? true,
            autoLogoutTimeout: String(data.preferences.autoLogoutTimeout || "30"),
          });
        }
      }
    } catch (err) {
      console.warn("Could not load faculty settings from server:", err?.message || err);
    } finally {
      setLoadingSettings(false);
    }
  }, [setProfileData]);

  // Initial fetch on mount
  useEffect(() => {
    loadSettings();
  }, [loadSettings]);

  // Escape key listener to close modal
  useEffect(() => {
    if (!modalOpen) return;
    const handleKeyDown = (e) => {
      if (e.key === "Escape" && !savingPassword && !savingPreferences) {
        setModalOpen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [modalOpen, savingPassword, savingPreferences]);

  const handleOpenModal = (tab = "password") => {
    setActiveTab(tab);
    setPasswordForm({ currentPassword: "", newPassword: "", confirmPassword: "" });
    setShowCurrentPassword(false);
    setShowNewPassword(false);
    setShowConfirmPassword(false);
    setPasswordError("");
    setPasswordSuccess(false);
    setModalOpen(true);
    loadSettings();
  };

  const handleUpdatePassword = async (e) => {
    e.preventDefault();
    setPasswordError("");
    setPasswordSuccess(false);

    if (!passwordForm.currentPassword) {
      setPasswordError("Please enter your current password.");
      return;
    }
    if (!passwordForm.newPassword) {
      setPasswordError("Please enter a new password.");
      return;
    }
    if (passwordForm.newPassword.length < 6) {
      setPasswordError("New password must be at least 6 characters long.");
      return;
    }
    if (!pwdCriteria.hasUpper) {
      setPasswordError("New password must contain at least one uppercase letter (A-Z).");
      return;
    }
    if (!pwdCriteria.hasNumber) {
      setPasswordError("New password must contain at least one number (0-9).");
      return;
    }
    if (!pwdCriteria.hasSpecial) {
      setPasswordError("New password must contain at least one special symbol (e.g. !@#$%^&*).");
      return;
    }
    if (passwordForm.newPassword === passwordForm.currentPassword) {
      setPasswordError("New password cannot be the same as your current password.");
      return;
    }
    if (passwordForm.newPassword !== passwordForm.confirmPassword) {
      setPasswordError("New password and confirmation password do not match.");
      return;
    }

    setSavingPassword(true);
    try {
      const payload = {
        currentPassword: passwordForm.currentPassword,
        newPassword: passwordForm.newPassword,
        confirmPassword: passwordForm.confirmPassword,
      };

      const res = await apiClient.post(apiEndpoints.faculty.changePassword, payload);
      setPasswordSuccess(true);
      setPasswordForm({ currentPassword: "", newPassword: "", confirmPassword: "" });
      setShowCurrentPassword(false);
      setShowNewPassword(false);
      setShowConfirmPassword(false);
      notify(res?.data?.message || "Password updated successfully!", "success");
      setTimeout(() => {
        setModalOpen(false);
        setPasswordSuccess(false);
      }, 1200);
    } catch (err) {
      const msg = getApiErrorMessage(err) || "Failed to update password.";
      setPasswordError(msg);
    } finally {
      setSavingPassword(false);
    }
  };

  const handleSavePreferences = async (e) => {
    e.preventDefault();
    setSavingPreferences(true);
    try {
      const payload = {
        emailAlerts: !!preferences.emailAlerts,
        smsAlerts: !!preferences.smsAlerts,
        timetableReminder: !!preferences.timetableReminder,
        autoLogoutTimeout: String(preferences.autoLogoutTimeout || "30"),
      };

      const res = await apiClient.put(apiEndpoints.faculty.updatePreferences, payload);
      notify(res?.data?.message || "General preferences saved successfully!", "success");
      setModalOpen(false);
    } catch (err) {
      notify(getApiErrorMessage(err) || "Failed to save preferences.", "error");
    } finally {
      setSavingPreferences(false);
    }
  };

  return (
    <div className="faculty-settings-container">
      {/* Page Header */}
      <div className="cms-page-head">
        <div>
          <h1>Settings</h1>
          <p>Manage your faculty account, profile settings, password, and general preferences.</p>
        </div>
      </div>

      {/* Settings Grid with Single "General Settings" Card */}
      <div className="faculty-settings-grid">
        <article className="faculty-settings-card is-featured">
          <div>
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
              onClick={() => handleOpenModal("password")}
            >
              Manage General Settings <ArrowRight size={14} />
            </button>
          </div>
        </article>

        {/* Themes & Workspace Appearance Card */}
        <article className="faculty-settings-card is-featured">
          <div>
            <div className="faculty-settings-card-header">
              <div
                className="faculty-settings-card-icon"
                style={{
                  background: "var(--cms-primary-soft, rgba(53, 94, 59, 0.12))",
                  color: "var(--cms-primary, #355e3b)",
                  borderRadius: "10px",
                  display: "grid",
                  placeItems: "center",
                  width: 44,
                  height: 44
                }}
              >
                <Palette size={22} />
              </div>
              <h3>Themes &amp; Appearance</h3>
            </div>
            <p>
              Customize your Staff Portal display mode (Light / Dark) and select your preferred institutional accent color palette.
            </p>
          </div>
          <div className="faculty-settings-card-footer">
            <button
              type="button"
              className="cms-btn cms-btn-primary"
              onClick={() => handleOpenModal("themes")}
            >
              Customize Themes <ArrowRight size={14} />
            </button>
          </div>
        </article>
      </div>

      {/* Interactive Management Modal */}
      {modalOpen && (
        <div className="faculty-settings-modal-overlay" onClick={() => setModalOpen(false)}>
          <div className="faculty-settings-modal" onClick={(e) => e.stopPropagation()}>
            <div className="faculty-settings-modal-head">
              <h2>
                <ShieldCheck size={20} className="faculty-settings-shield-icon" />
                General Settings Management
              </h2>
              <button
                type="button"
                className="faculty-settings-modal-close"
                onClick={() => setModalOpen(false)}
                aria-label="Close"
              >
                <X size={18} />
              </button>
            </div>

            {/* Navigation Tabs inside modal */}
            <div className="faculty-settings-tabs" role="tablist" aria-label="General settings">
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "password"}
                className={`faculty-settings-tab-btn ${activeTab === "password" ? "is-active" : ""}`}
                onClick={() => {
                  setActiveTab("password");
                  setPasswordError("");
                  setPasswordSuccess(false);
                }}
              >
                <Lock size={15} /> Reset / Change Password
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "preferences"}
                className={`faculty-settings-tab-btn ${activeTab === "preferences" ? "is-active" : ""}`}
                onClick={() => {
                  setActiveTab("preferences");
                  setShowCurrentPassword(false);
                  setShowNewPassword(false);
                  setShowConfirmPassword(false);
                }}
              >
                <Bell size={15} /> General Preferences
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "themes"}
                className={`faculty-settings-tab-btn ${activeTab === "themes" ? "is-active" : ""}`}
                onClick={() => {
                  setActiveTab("themes");
                  setShowCurrentPassword(false);
                  setShowNewPassword(false);
                  setShowConfirmPassword(false);
                }}
              >
                <Palette size={15} /> Themes &amp; Appearance
              </button>
            </div>

            {/* Tab 2: Reset / Change Password */}
            {activeTab === "password" && (
              <form onSubmit={handleUpdatePassword}>
                <div className="faculty-settings-modal-body">
                  {passwordError && (
                    <div className="faculty-settings-alert error">
                      <AlertCircle size={16} /> {passwordError}
                    </div>
                  )}
                  {passwordSuccess && (
                    <div className="faculty-settings-alert success">
                      <CheckCircle2 size={16} /> Password updated successfully!
                    </div>
                  )}

                  <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                    <div className="faculty-settings-field">
                      <label>Current Password</label>
                      <div className="faculty-settings-password-wrap">
                        <input
                          type={showCurrentPassword ? "text" : "password"}
                          placeholder="Enter current password"
                          value={passwordForm.currentPassword}
                          onChange={(e) => setPasswordForm({ ...passwordForm, currentPassword: e.target.value })}
                          required
                          disabled={savingPassword}
                        />
                        <button
                          type="button"
                          className="faculty-settings-password-toggle"
                          onClick={() => setShowCurrentPassword((prev) => !prev)}
                          aria-label={showCurrentPassword ? "Hide current password" : "Show current password"}
                          tabIndex={-1}
                        >
                          {showCurrentPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                        </button>
                      </div>
                    </div>
                    <div className="faculty-settings-field">
                      <label>New Password</label>
                      <div className="faculty-settings-password-wrap">
                        <input
                          type={showNewPassword ? "text" : "password"}
                          placeholder="Enter new password (min. 6 characters)"
                          value={passwordForm.newPassword}
                          onChange={(e) => setPasswordForm({ ...passwordForm, newPassword: e.target.value })}
                          required
                          disabled={savingPassword}
                        />
                        <button
                          type="button"
                          className="faculty-settings-password-toggle"
                          onClick={() => setShowNewPassword((prev) => !prev)}
                          aria-label={showNewPassword ? "Hide new password" : "Show new password"}
                          tabIndex={-1}
                        >
                          {showNewPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                        </button>
                      </div>
                      {newPwd.length > 0 ? (
                        <div className="faculty-password-strength-box">
                          <div className="faculty-password-strength-label">
                            <span>Password Strength</span>
                            <span style={{ color: strengthColor, fontWeight: 700 }}>{strengthLabel}</span>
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
                      <label>Confirm New Password</label>
                      <div className="faculty-settings-password-wrap">
                        <input
                          type={showConfirmPassword ? "text" : "password"}
                          placeholder="Re-enter new password"
                          value={passwordForm.confirmPassword}
                          onChange={(e) => setPasswordForm({ ...passwordForm, confirmPassword: e.target.value })}
                          required
                          disabled={savingPassword}
                        />
                        <button
                          type="button"
                          className="faculty-settings-password-toggle"
                          onClick={() => setShowConfirmPassword((prev) => !prev)}
                          aria-label={showConfirmPassword ? "Hide confirm password" : "Show confirm password"}
                          tabIndex={-1}
                        >
                          {showConfirmPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                        </button>
                      </div>
                      {isConfirmEntered && (
                        <div style={{ marginTop: 4 }}>
                          {isPasswordsMatch ? (
                            <span style={{ fontSize: 11, color: "#16a34a", fontWeight: 600, display: "inline-flex", alignItems: "center", gap: 4 }}>
                              ✓ Passwords match
                            </span>
                          ) : (
                            <span style={{ fontSize: 11, color: "#dc2626", fontWeight: 600, display: "inline-flex", alignItems: "center", gap: 4 }}>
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
                    onClick={() => setModalOpen(false)}
                    disabled={savingPassword}
                  >
                    Cancel
                  </button>
                  <button type="submit" className="cms-btn cms-btn-primary" disabled={savingPassword}>
                    {savingPassword ? "Updating Password..." : "Update Password"}
                  </button>
                </div>
              </form>
            )}

            {/* Tab 3: General Preferences */}
            {activeTab === "preferences" && (
              <form onSubmit={handleSavePreferences}>
                <div className="faculty-settings-modal-body">
                  <div className="faculty-settings-switch-row">
                    <div className="faculty-settings-switch-info">
                      <h4>Email Attendance Alerts</h4>
                      <p>Receive daily student absent roll-call confirmation emails.</p>
                    </div>
                    <input
                      type="checkbox"
                      checked={preferences.emailAlerts}
                      onChange={(e) => setPreferences({ ...preferences, emailAlerts: e.target.checked })}
                      style={{ width: 18, height: 18, cursor: "pointer", accentColor: "var(--cms-primary, #6f8400)" }}
                      disabled={savingPreferences}
                    />
                  </div>

                  <div className="faculty-settings-switch-row">
                    <div className="faculty-settings-switch-info">
                      <h4>SMS Urgent Alerts</h4>
                      <p>Receive SMS for urgent administrative and exam duty notices.</p>
                    </div>
                    <input
                      type="checkbox"
                      checked={preferences.smsAlerts}
                      onChange={(e) => setPreferences({ ...preferences, smsAlerts: e.target.checked })}
                      style={{ width: 18, height: 18, cursor: "pointer", accentColor: "var(--cms-primary, #6f8400)" }}
                      disabled={savingPreferences}
                    />
                  </div>

                  <div className="faculty-settings-switch-row">
                    <div className="faculty-settings-switch-info">
                      <h4>Timetable Slot Reminders</h4>
                      <p>Send advance 15-minute reminders before lecture commencement.</p>
                    </div>
                    <input
                      type="checkbox"
                      checked={preferences.timetableReminder}
                      onChange={(e) => setPreferences({ ...preferences, timetableReminder: e.target.checked })}
                      style={{ width: 18, height: 18, cursor: "pointer", accentColor: "var(--cms-primary, #6f8400)" }}
                      disabled={savingPreferences}
                    />
                  </div>

                  <div className="faculty-settings-field" style={{ marginTop: 12 }}>
                    <label>Auto-Logout Inactivity Duration</label>
                    <select
                      value={preferences.autoLogoutTimeout}
                      onChange={(e) => setPreferences({ ...preferences, autoLogoutTimeout: e.target.value })}
                      disabled={savingPreferences}
                    >
                      <option value="15">15 Minutes</option>
                      <option value="30">30 Minutes (Recommended)</option>
                      <option value="60">1 Hour</option>
                      <option value="120">2 Hours</option>
                    </select>
                  </div>
                </div>
                <div className="faculty-settings-modal-foot">
                  <button
                    type="button"
                    className="cms-btn cms-btn-ghost"
                    onClick={() => setModalOpen(false)}
                    disabled={savingPreferences}
                  >
                    Cancel
                  </button>
                  <button type="submit" className="cms-btn cms-btn-primary" disabled={savingPreferences}>
                    {savingPreferences ? "Saving Preferences..." : "Save Preferences"}
                  </button>
                </div>
              </form>
            )}

            {/* Tab 4: Themes & Appearance */}
            {activeTab === "themes" && (
              <div>
                <div className="faculty-settings-modal-body">
                  {isThemeLocked && (
                    <div className="faculty-settings-alert error" style={{ marginBottom: 14 }}>
                      <AlertCircle size={16} /> Global theme policy is managed by Administration. Your portal uses the institution-enforced appearance.
                    </div>
                  )}

                  <div className="faculty-settings-switch-row" style={{ marginBottom: 16 }}>
                    <div className="faculty-settings-switch-info">
                      <h4>Display Mode ({theme === "dark" ? "Dark" : "Light"})</h4>
                      <p>Switch between light and dark workspace surfaces.</p>
                    </div>
                    <button
                      type="button"
                      className="cms-btn cms-btn-ghost"
                      disabled={isThemeLocked}
                      onClick={() => toggleTheme?.()}
                      style={{ display: "inline-flex", alignItems: "center", gap: 6 }}
                    >
                      {theme === "dark" ? <Sun size={15} /> : <Moon size={15} />}
                      <span>{theme === "dark" ? "Switch to Light" : "Switch to Dark"}</span>
                    </button>
                  </div>

                  <div className="faculty-settings-field">
                    <label>Accent Color Palette</label>
                    <div
                      style={{
                        display: "grid",
                        gridTemplateColumns: "repeat(auto-fill, minmax(150px, 1fr))",
                        gap: 10,
                        marginTop: 6,
                      }}
                    >
                      {THEME_OPTIONS.filter((opt) => VALID_PALETTES.includes(opt.id)).map((opt) => {
                        const isSelected = palette === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            disabled={isThemeLocked}
                            onClick={() => {
                              setPalette?.(opt.id);
                              notify?.(`Theme palette switched to ${opt.name}.`, "success");
                            }}
                            style={{
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "space-between",
                              gap: 8,
                              padding: "10px 12px",
                              borderRadius: 10,
                              border: isSelected
                                ? "2px solid var(--cms-primary, #6f8400)"
                                : "1px solid var(--cms-border, #d7ddc6)",
                              background: isSelected
                                ? "var(--cms-primary-soft, #eef3d9)"
                                : "var(--cms-surface, #ffffff)",
                              color: "var(--cms-text, #1d2519)",
                              cursor: isThemeLocked ? "not-allowed" : "pointer",
                              opacity: isThemeLocked ? 0.65 : 1,
                              fontSize: 12,
                              fontWeight: isSelected ? 700 : 600,
                            }}
                          >
                            <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                              <span
                                style={{
                                  width: 14,
                                  height: 14,
                                  borderRadius: "999px",
                                  background: opt.swatches?.[0] || "#6f8400",
                                  border: "1px solid rgba(0,0,0,0.12)",
                                  flexShrink: 0,
                                }}
                              />
                              <span>{opt.name}</span>
                            </span>
                            {isSelected && <Check size={14} style={{ color: "var(--cms-primary, #6f8400)" }} />}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {!isThemeLocked && (
                    <div className="faculty-settings-switch-row" style={{ marginTop: 14 }}>
                      <div className="faculty-settings-switch-info">
                        <h4>Custom Accent Color</h4>
                        <p>Choose your own brand hex color across buttons and highlights.</p>
                      </div>
                      <input
                        type="color"
                        aria-label="Custom accent color"
                        value={customColor || "#6f8400"}
                        disabled={isThemeLocked}
                        onChange={(e) => {
                          setCustomColor?.(e.target.value);
                          setPalette?.("custom");
                        }}
                        style={{
                          width: 40,
                          height: 32,
                          padding: 2,
                          borderRadius: 6,
                          border: "1px solid var(--cms-border, #d7ddc6)",
                          background: "transparent",
                          cursor: "pointer",
                        }}
                      />
                    </div>
                  )}
                </div>
                <div className="faculty-settings-modal-foot">
                  <button
                    type="button"
                    className="cms-btn cms-btn-primary"
                    onClick={() => setModalOpen(false)}
                  >
                    Done
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
