import { useState } from "react";
import { Lock, Eye, EyeOff, AlertCircle, ShieldCheck } from "lucide-react";
import ThemeSettingsCard from "@/shared/components/ThemeSettingsCard.jsx";
import ParentLayout from "../components/ParentLayout.jsx";
import { Modal, Toast } from "@/shared/components/Ui.jsx";
import { getApiErrorMessage } from "@/api/axios.js";
import { changeParentPassword } from "@/api/parentApi.js";
import "../ParentDashboard.css";

export default function ParentSettingsPage() {
  const [passwordModalOpen, setPasswordModalOpen] = useState(false);
  const [oldPassword, setOldPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showOldPassword, setShowOldPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState("");
  const [toastMessage, setToastMessage] = useState("");

  const resetPasswordModalState = () => {
    setOldPassword("");
    setNewPassword("");
    setConfirmPassword("");
    setShowOldPassword(false);
    setShowNewPassword(false);
    setShowConfirmPassword(false);
    setFormError("");
  };

  const openPasswordModal = () => {
    resetPasswordModalState();
    setPasswordModalOpen(true);
  };

  const closePasswordModal = () => {
    if (isSubmitting) return;
    resetPasswordModalState();
    setPasswordModalOpen(false);
  };

  const handleChangePassword = async (e) => {
    if (e) e.preventDefault();
    if (isSubmitting) return;

    setFormError("");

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

      resetPasswordModalState();
      setPasswordModalOpen(false);
      setToastMessage(successMsg);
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
      subtitle="Account security credentials and password management"
      breadcrumb={["Parent Portal", "Settings"]}
    >
      <div className="parent-dashboard-wrapper">
        <Toast message={toastMessage} onClose={() => setToastMessage("")} />
        <div style={{ marginBottom: "20px" }}>
          <ThemeSettingsCard />
        </div>

        {/* Account Security & Password */}
        <div className="parent-card">
          <div className="parent-card-header">
            <h3 className="parent-card-title">
              <Lock size={18} /> Account Security &amp; Password
            </h3>
          </div>
          <div
            className="parent-card-body"
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              flexWrap: "wrap",
              gap: 16,
            }}
          >
            <div>
              <strong style={{ fontSize: 14.5, display: "block", marginBottom: 2 }}>
                Change Parent Login Password
              </strong>
              <span style={{ fontSize: 13, color: "var(--cms-muted)" }}>
                Keep your account secure with a strong password of at least 6 characters.
              </span>
            </div>
            <button
              type="button"
              className="cms-btn cms-btn-outline"
              onClick={openPasswordModal}
            >
              <Lock size={14} /> Update Password
            </button>
          </div>
        </div>

        {/* Change Password Modal */}
        {passwordModalOpen && (
          <Modal
            title="Change Account Password"
            onClose={closePasswordModal}
            size="md"
            footer={
              <>
                <button
                  type="button"
                  className="cms-btn cms-btn-outline"
                  onClick={closePasswordModal}
                  disabled={isSubmitting}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  form="parent-change-password-form"
                  className="cms-btn cms-btn-primary"
                  disabled={isSubmitting}
                >
                  <ShieldCheck size={15} />
                  {isSubmitting ? "Updating Password..." : "Update Password"}
                </button>
              </>
            }
          >
            <form
              id="parent-change-password-form"
              onSubmit={handleChangePassword}
              style={{ display: "flex", flexDirection: "column", gap: 14 }}
              noValidate
            >
              {formError && (
                <div
                  role="alert"
                  style={{
                    display: "flex",
                    alignItems: "flex-start",
                    gap: 8,
                    padding: "10px 12px",
                    borderRadius: 8,
                    background: "rgba(239, 68, 68, 0.1)",
                    border: "1px solid rgba(239, 68, 68, 0.3)",
                    color: "#dc2626",
                    fontSize: 13,
                    fontWeight: 500,
                  }}
                >
                  <AlertCircle size={16} style={{ flexShrink: 0, marginTop: 1 }} />
                  <span>{formError}</span>
                </div>
              )}

              <div>
                <label className="cms-label" htmlFor="old-pass">
                  Current Password *
                </label>
                <div style={{ position: "relative" }}>
                  <input
                    id="old-pass"
                    type={showOldPassword ? "text" : "password"}
                    className="cms-input"
                    style={{ paddingRight: 38 }}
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
                    aria-label={showOldPassword ? "Hide current password" : "Show current password"}
                    onClick={() => setShowOldPassword((v) => !v)}
                    disabled={isSubmitting}
                    style={{
                      position: "absolute",
                      right: 10,
                      top: "50%",
                      transform: "translateY(-50%)",
                      background: "none",
                      border: "none",
                      color: "var(--cms-muted)",
                      cursor: "pointer",
                      padding: 2,
                      display: "flex",
                    }}
                  >
                    {showOldPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </div>

              <div>
                <label className="cms-label" htmlFor="new-pass">
                  New Password *
                </label>
                <div style={{ position: "relative" }}>
                  <input
                    id="new-pass"
                    type={showNewPassword ? "text" : "password"}
                    className="cms-input"
                    style={{ paddingRight: 38 }}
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
                    aria-label={showNewPassword ? "Hide new password" : "Show new password"}
                    onClick={() => setShowNewPassword((v) => !v)}
                    disabled={isSubmitting}
                    style={{
                      position: "absolute",
                      right: 10,
                      top: "50%",
                      transform: "translateY(-50%)",
                      background: "none",
                      border: "none",
                      color: "var(--cms-muted)",
                      cursor: "pointer",
                      padding: 2,
                      display: "flex",
                    }}
                  >
                    {showNewPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </div>

              <div>
                <label className="cms-label" htmlFor="conf-pass">
                  Confirm New Password *
                </label>
                <div style={{ position: "relative" }}>
                  <input
                    id="conf-pass"
                    type={showConfirmPassword ? "text" : "password"}
                    className="cms-input"
                    style={{ paddingRight: 38 }}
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
                    aria-label={showConfirmPassword ? "Hide confirm password" : "Show confirm password"}
                    onClick={() => setShowConfirmPassword((v) => !v)}
                    disabled={isSubmitting}
                    style={{
                      position: "absolute",
                      right: 10,
                      top: "50%",
                      transform: "translateY(-50%)",
                      background: "none",
                      border: "none",
                      color: "var(--cms-muted)",
                      cursor: "pointer",
                      padding: 2,
                      display: "flex",
                    }}
                  >
                    {showConfirmPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </div>
            </form>
          </Modal>
        )}
      </div>
    </ParentLayout>
  );
}
