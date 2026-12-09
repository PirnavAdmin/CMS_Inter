import React, { useState } from 'react';
import { Lock, Eye, EyeOff, AlertCircle, ShieldCheck } from 'lucide-react';
import ThemeSettingsCard from '@/shared/components/ThemeSettingsCard.jsx';
import { Modal } from '@/shared/components/Ui.jsx';
import { getApiErrorMessage } from '@/api/axios.js';
import { useToast } from '../../../app/providers/ToastProvider';
import { PageHeader } from '../../../components/common/PageHeader';
import { Card } from '../../../components/common/Card';
import { staffHrService } from '../services/staffHrService';
import '@/modules/faculty/styles/FacultySettings.css';

export const StaffSettingsPage = () => {
  const { success } = useToast();

  const [passwordModalOpen, setPasswordModalOpen] = useState(false);
  const [oldPassword, setOldPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showOldPassword, setShowOldPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState('');

  const resetPasswordModalState = () => {
    setOldPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setShowOldPassword(false);
    setShowNewPassword(false);
    setShowConfirmPassword(false);
    setFormError('');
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

    setFormError('');

    if (!oldPassword.trim() || !newPassword || !confirmPassword) {
      setFormError('Please fill in all password fields.');
      return;
    }
    if (newPassword !== newPassword.trim()) {
      setFormError('New password cannot start or end with spaces.');
      return;
    }
    if (newPassword.length < 6) {
      setFormError('New password must be at least 6 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setFormError('New password and confirm password do not match.');
      return;
    }
    if (newPassword === oldPassword) {
      setFormError('New password must be different from your current password.');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await staffHrService.changeMyPassword({
        oldPassword,
        currentPassword: oldPassword,
        newPassword,
        confirmPassword,
        confirmNewPassword: confirmPassword,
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
            'Failed to change password. Please check your current password.'
        );
        return;
      }

      const successMsg =
        (typeof res === 'string' && res.trim()) ||
        res?.message ||
        res?.Message ||
        'Password updated successfully! Use your new password on your next login.';

      try {
        window.localStorage.removeItem('pirnav-remember-credentials');
      } catch {
        // ignore storage cleanup errors
      }

      resetPasswordModalState();
      setPasswordModalOpen(false);
      success('Password Updated', successMsg);
    } catch (err) {
      const status = err?.response?.status;
      const apiMsg = getApiErrorMessage(err);
      if (status === 401) {
        setFormError(
          apiMsg && !/session has expired/i.test(apiMsg)
            ? apiMsg
            : 'Current password is incorrect or your session has expired.'
        );
      } else {
        setFormError(apiMsg || 'Failed to update password. Please verify your current password.');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      <PageHeader
        title="Settings"
        description="Account security credentials, theme customization, and password management"
      />

      <ThemeSettingsCard />

      {/* Account Security & Password (matching Parent Settings) */}
      <Card padding="0">
        <div
          style={{
            padding: '16px 20px',
            borderBottom: '1px solid var(--border-color)',
            display: 'flex',
            alignItems: 'center',
            gap: '10px',
          }}
        >
          <Lock size={18} style={{ color: 'var(--text-primary)' }} />
          <h3 style={{ margin: 0, fontSize: '15px', fontWeight: 700, color: 'var(--text-primary)' }}>
            Account Security &amp; Password
          </h3>
        </div>
        <div
          style={{
            padding: '20px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '16px',
          }}
        >
          <div>
            <strong style={{ fontSize: '14.5px', display: 'block', marginBottom: '2px', color: 'var(--text-primary)' }}>
              Change Canteen Staff Login Password
            </strong>
            <span style={{ fontSize: '13px', color: 'var(--text-muted)' }}>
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
      </Card>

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
                form="canteen-staff-change-password-form"
                className="cms-btn cms-btn-primary"
                disabled={isSubmitting}
              >
                <ShieldCheck size={15} />
                {isSubmitting ? 'Updating Password...' : 'Update Password'}
              </button>
            </>
          }
        >
          <form
            id="canteen-staff-change-password-form"
            onSubmit={handleChangePassword}
            style={{ display: 'flex', flexDirection: 'column', gap: 14 }}
            noValidate
          >
            {formError && (
              <div
                role="alert"
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: 8,
                  padding: '10px 12px',
                  borderRadius: 8,
                  background: 'rgba(239, 68, 68, 0.1)',
                  border: '1px solid rgba(239, 68, 68, 0.3)',
                  color: '#dc2626',
                  fontSize: 13,
                  fontWeight: 500,
                }}
              >
                <AlertCircle size={16} style={{ flexShrink: 0, marginTop: 1 }} />
                <span>{formError}</span>
              </div>
            )}

            <div>
              <label className="cms-label" htmlFor="canteen-old-pass">
                Current Password *
              </label>
              <div style={{ position: 'relative' }}>
                <input
                  id="canteen-old-pass"
                  type={showOldPassword ? 'text' : 'password'}
                  className="cms-input"
                  style={{ paddingRight: 38 }}
                  placeholder="Enter current password"
                  value={oldPassword}
                  onChange={(e) => {
                    setOldPassword(e.target.value);
                    if (formError) setFormError('');
                  }}
                  autoComplete="current-password"
                  disabled={isSubmitting}
                  required
                />
                <button
                  type="button"
                  aria-label={showOldPassword ? 'Hide current password' : 'Show current password'}
                  onClick={() => setShowOldPassword((v) => !v)}
                  disabled={isSubmitting}
                  style={{
                    position: 'absolute',
                    right: 10,
                    top: '50%',
                    transform: 'translateY(-50%)',
                    background: 'none',
                    border: 'none',
                    color: 'var(--cms-muted)',
                    cursor: 'pointer',
                    padding: 2,
                    display: 'flex',
                  }}
                >
                  {showOldPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </div>

            <div>
              <label className="cms-label" htmlFor="canteen-new-pass">
                New Password *
              </label>
              <div style={{ position: 'relative' }}>
                <input
                  id="canteen-new-pass"
                  type={showNewPassword ? 'text' : 'password'}
                  className="cms-input"
                  style={{ paddingRight: 38 }}
                  placeholder="Enter new password (min 6 characters)"
                  value={newPassword}
                  onChange={(e) => {
                    setNewPassword(e.target.value);
                    if (formError) setFormError('');
                  }}
                  autoComplete="new-password"
                  disabled={isSubmitting}
                  required
                />
                <button
                  type="button"
                  aria-label={showNewPassword ? 'Hide new password' : 'Show new password'}
                  onClick={() => setShowNewPassword((v) => !v)}
                  disabled={isSubmitting}
                  style={{
                    position: 'absolute',
                    right: 10,
                    top: '50%',
                    transform: 'translateY(-50%)',
                    background: 'none',
                    border: 'none',
                    color: 'var(--cms-muted)',
                    cursor: 'pointer',
                    padding: 2,
                    display: 'flex',
                  }}
                >
                  {showNewPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </div>

            <div>
              <label className="cms-label" htmlFor="canteen-conf-pass">
                Confirm New Password *
              </label>
              <div style={{ position: 'relative' }}>
                <input
                  id="canteen-conf-pass"
                  type={showConfirmPassword ? 'text' : 'password'}
                  className="cms-input"
                  style={{ paddingRight: 38 }}
                  placeholder="Re-enter new password"
                  value={confirmPassword}
                  onChange={(e) => {
                    setConfirmPassword(e.target.value);
                    if (formError) setFormError('');
                  }}
                  autoComplete="new-password"
                  disabled={isSubmitting}
                  required
                />
                <button
                  type="button"
                  aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                  onClick={() => setShowConfirmPassword((v) => !v)}
                  disabled={isSubmitting}
                  style={{
                    position: 'absolute',
                    right: 10,
                    top: '50%',
                    transform: 'translateY(-50%)',
                    background: 'none',
                    border: 'none',
                    color: 'var(--cms-muted)',
                    cursor: 'pointer',
                    padding: 2,
                    display: 'flex',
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
  );
};

export default StaffSettingsPage;
