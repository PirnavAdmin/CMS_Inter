import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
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
} from 'lucide-react';
import generalSettingsIcon from '@/assets/sidebar-3d/general-settings.svg';
import ThemeSettingsCard from '@/shared/components/ThemeSettingsCard.jsx';
import { getApiErrorMessage } from '@/api/axios.js';
import {
  passwordRequirementResults,
  passwordStrength,
  validateStrongPassword,
} from '@/modules/auth/passwordPolicy.js';
import { useAuth } from '../../../app/providers/AuthProvider';
import { useToast } from '../../../app/providers/ToastProvider';
import { useStaffOutlet } from '../hooks/useStaffOutlet';
import { PageHeader } from '../../../components/common/PageHeader';
import { staffHrService } from '../services/staffHrService';
import '@/modules/faculty/styles/FacultySettings.css';

export const StaffSettingsPage = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { activeOutletName } = useStaffOutlet();
  const { success } = useToast();

  const [modalOpen, setModalOpen] = useState(false);
  const [activeTab, setActiveTab] = useState('password'); // 'password' | 'profile'

  const [oldPassword, setOldPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showOldPassword, setShowOldPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [passwordSuccess, setPasswordSuccess] = useState(false);

  const [profileError, setProfileError] = useState('');
  const [profileSuccess, setProfileSuccess] = useState('');
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [staffProfile, setStaffProfile] = useState({
    staffId: user?.staffId || user?.id || null,
    fullName: user?.fullName || user?.name || '',
    employeeId: user?.employeeId || (user?.staffId ? String(user.staffId) : ''),
    designation: user?.designation || '',
    outlet: activeOutletName || user?.outletName || '',
    email: user?.email || '',
    mobile: user?.phoneNumber || user?.phone || user?.mobile || '',
  });

  useEffect(() => {
    let active = true;
    setProfileError('');
    staffHrService
      .fetchMyProfile()
      .then((data) => {
        if (!active || !data) return;
        setStaffProfile({
          staffId: data.staffId || data.id || user?.staffId || user?.id || null,
          fullName: data.fullName || '',
          employeeId: data.employeeId || (data.staffId ? String(data.staffId) : ''),
          designation: data.designation || '',
          outlet: activeOutletName || data.outletName || '',
          email: data.email || '',
          mobile: data.mobile || '',
        });
      })
      .catch((err) => {
        if (!active) return;
        setProfileError(staffHrService.getErrorMessage(err, 'Unable to load staff profile from server.'));
      });
    return () => {
      active = false;
    };
  }, [activeOutletName]);

  const policyResults = passwordRequirementResults(newPassword);
  const strengthLabel = newPassword ? passwordStrength(newPassword) : '';
  const satisfiedCount = policyResults.filter((r) => r.satisfied).length;
  const strengthColor =
    satisfiedCount <= 2 ? '#ef4444' : satisfiedCount < policyResults.length ? '#f59e0b' : '#16a34a';
  const strengthPercent = (satisfiedCount / policyResults.length) * 100;
  const isConfirmEntered = Boolean(confirmPassword);
  const isPasswordsMatch = isConfirmEntered && newPassword === confirmPassword;

  const resetPasswordState = () => {
    setOldPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setShowOldPassword(false);
    setShowNewPassword(false);
    setShowConfirmPassword(false);
    setFormError('');
    setPasswordSuccess(false);
  };

  const openGeneralModal = (tab = 'password') => {
    resetPasswordState();
    setActiveTab(tab);
    setModalOpen(true);
  };

  const closeGeneralModal = () => {
    if (isSubmitting || isSavingProfile) return;
    resetPasswordState();
    setProfileError('');
    setProfileSuccess('');
    setModalOpen(false);
  };

  useEffect(() => {
    if (!modalOpen) return undefined;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && !isSubmitting && !isSavingProfile) {
        setModalOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [modalOpen, isSubmitting, isSavingProfile]);

  const handleSaveProfile = async (e) => {
    if (e) e.preventDefault();
    if (isSavingProfile) return;

    setProfileError('');
    setProfileSuccess('');

    const trimmedName = String(staffProfile.fullName || '').trim();
    const trimmedEmail = String(staffProfile.email || '').trim();
    const trimmedMobile = String(staffProfile.mobile || '').replace(/\D/g, '');

    if (!trimmedName) {
      setProfileError('Full Name is required.');
      return;
    }
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setProfileError('Please enter a valid email address.');
      return;
    }
    if (!trimmedMobile || trimmedMobile.length !== 10) {
      setProfileError('Please enter a valid 10-digit mobile number.');
      return;
    }

    setIsSavingProfile(true);
    try {
      const payload = {
        staffId: staffProfile.staffId || user?.staffId || user?.id,
        fullName: trimmedName,
        email: trimmedEmail,
        mobile: trimmedMobile,
        phone: trimmedMobile,
      };
      const res = await staffHrService.updateMyProfile(payload);
      if (res?.success === false || res?.Success === false || res?.status === false) {
        setProfileError(res?.message || res?.Message || 'Failed to update profile details.');
        return;
      }
      setStaffProfile((prev) => ({
        ...prev,
        fullName: trimmedName,
        email: trimmedEmail,
        mobile: trimmedMobile,
      }));
      setProfileSuccess('Profile details updated successfully.');
      success('Profile Updated', 'Your profile details have been saved.');
    } catch (err) {
      setProfileError(staffHrService.getErrorMessage(err, 'Failed to update profile details.'));
    } finally {
      setIsSavingProfile(false);
    }
  };

  const handleChangePassword = async (e) => {
    if (e) e.preventDefault();
    if (isSubmitting) return;

    setFormError('');
    setPasswordSuccess(false);

    if (!oldPassword.trim() || !newPassword || !confirmPassword) {
      setFormError('Please fill in all password fields.');
      return;
    }
    if (newPassword !== newPassword.trim()) {
      setFormError('New password cannot start or end with spaces.');
      return;
    }

    const policyError = validateStrongPassword(newPassword);
    if (policyError) {
      setFormError(policyError);
      return;
    }
    if (newPassword === oldPassword) {
      setFormError('New password cannot be the same as current password.');
      return;
    }
    if (confirmPassword !== newPassword) {
      setFormError('New password and confirmation password do not match.');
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
        'Password changed successfully.';

      try {
        window.localStorage.removeItem('pirnav-remember-credentials');
      } catch {
        // ignore storage cleanup errors
      }

      resetPasswordState();
      setPasswordSuccess(true);
      success('Password Updated', successMsg);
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
            : 'Current password is incorrect or your session has expired.'
        );
      } else {
        setFormError(
          apiMsg ||
            err?.response?.data?.title ||
            'Failed to change password. Please check your current password and try again.'
        );
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
      <PageHeader
        title="Settings"
        description="Manage your canteen staff account, profile settings, password, and appearance preferences."
      />

      {/* Two-card Settings Grid matching Parent & Exam Cell Settings */}
      <div
        className="faculty-settings-grid"
        style={{
          gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 380px))',
          gap: '20px',
          marginTop: '0',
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
              onClick={() => openGeneralModal('password')}
            >
              Manage General Settings <ArrowRight size={14} />
            </button>
          </div>
        </article>

        <ThemeSettingsCard />
      </div>

      {/* General Settings Management Modal */}
      {modalOpen && typeof document !== 'undefined' && createPortal(
        <div
          className="faculty-settings-modal-overlay"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) closeGeneralModal();
          }}
        >
          <div
            className="faculty-settings-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="canteen-general-settings-title"
            onMouseDown={(e) => e.stopPropagation()}
          >
            <div className="faculty-settings-modal-head">
              <h2 id="canteen-general-settings-title">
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
                aria-selected={activeTab === 'password'}
                className={`faculty-settings-tab-btn ${activeTab === 'password' ? 'is-active' : ''}`}
                onClick={() => {
                  setActiveTab('password');
                  setFormError('');
                  setPasswordSuccess(false);
                }}
              >
                <Lock size={15} /> Reset / Change Password
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'profile'}
                className={`faculty-settings-tab-btn ${activeTab === 'profile' ? 'is-active' : ''}`}
                onClick={() => {
                  setActiveTab('profile');
                  setProfileError('');
                  setProfileSuccess('');
                }}
              >
                <User size={15} /> Profile Details
              </button>
            </div>

            {activeTab === 'password' && (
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

                  <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                    <div className="faculty-settings-field">
                      <label htmlFor="canteen-old-pass">Current Password</label>
                      <div className="faculty-settings-password-wrap">
                        <input
                          id="canteen-old-pass"
                          type={showOldPassword ? 'text' : 'password'}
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
                          className="faculty-settings-password-toggle"
                          onClick={() => setShowOldPassword((v) => !v)}
                          aria-label={showOldPassword ? 'Hide current password' : 'Show current password'}
                          tabIndex={-1}
                          disabled={isSubmitting}
                        >
                          {showOldPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                        </button>
                      </div>
                    </div>

                    <div className="faculty-settings-field">
                      <label htmlFor="canteen-new-pass">New Password</label>
                      <div className="faculty-settings-password-wrap">
                        <input
                          id="canteen-new-pass"
                          type={showNewPassword ? 'text' : 'password'}
                          placeholder="Enter new password (min 8 characters)"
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
                          className="faculty-settings-password-toggle"
                          onClick={() => setShowNewPassword((v) => !v)}
                          aria-label={showNewPassword ? 'Hide new password' : 'Show new password'}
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
                                className={`faculty-password-criteria-item ${req.satisfied ? 'met' : ''}`}
                              >
                                {req.satisfied ? '✓' : '○'} {req.label}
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
                      <label htmlFor="canteen-conf-pass">Confirm New Password</label>
                      <div className="faculty-settings-password-wrap">
                        <input
                          id="canteen-conf-pass"
                          type={showConfirmPassword ? 'text' : 'password'}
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
                          className="faculty-settings-password-toggle"
                          onClick={() => setShowConfirmPassword((v) => !v)}
                          aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                          tabIndex={-1}
                          disabled={isSubmitting}
                        >
                          {showConfirmPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                        </button>
                      </div>
                      {isConfirmEntered && (
                        <div style={{ marginTop: 4 }}>
                          {isPasswordsMatch ? (
                            <span style={{ fontSize: 11, color: '#16a34a', fontWeight: 600 }}>
                              ✓ Passwords match
                            </span>
                          ) : (
                            <span style={{ fontSize: 11, color: '#dc2626', fontWeight: 600 }}>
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
                    {isSubmitting ? 'Changing Password...' : 'Change Password'}
                  </button>
                </div>
              </form>
            )}

            {activeTab === 'profile' && (
              <form onSubmit={handleSaveProfile} noValidate>
                <div className="faculty-settings-modal-body">
                  {profileError && (
                    <div className="faculty-settings-alert error" role="alert" style={{ marginBottom: 14 }}>
                      <AlertCircle size={16} style={{ flexShrink: 0 }} />
                      <span>{profileError}</span>
                    </div>
                  )}
                  {profileSuccess && (
                    <div className="faculty-settings-alert success" style={{ marginBottom: 14 }}>
                      <CheckCircle2 size={16} style={{ flexShrink: 0 }} />
                      <span>{profileSuccess}</span>
                    </div>
                  )}
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
                    <div className="faculty-settings-field">
                      <label htmlFor="canteen-prof-name">Full Name</label>
                      <input
                        id="canteen-prof-name"
                        type="text"
                        value={staffProfile.fullName}
                        onChange={(e) => {
                          setStaffProfile((prev) => ({ ...prev, fullName: e.target.value }));
                          if (profileError) setProfileError('');
                          if (profileSuccess) setProfileSuccess('');
                        }}
                        disabled={isSavingProfile}
                        required
                      />
                    </div>
                    <div className="faculty-settings-field">
                      <label htmlFor="canteen-prof-id">Staff ID</label>
                      <input id="canteen-prof-id" type="text" value={staffProfile.employeeId || '—'} disabled />
                    </div>
                    <div className="faculty-settings-field">
                      <label htmlFor="canteen-prof-desig">Designation</label>
                      <input id="canteen-prof-desig" type="text" value={staffProfile.designation || '—'} disabled />
                    </div>
                    <div className="faculty-settings-field">
                      <label htmlFor="canteen-prof-outlet">Assigned Outlet</label>
                      <input id="canteen-prof-outlet" type="text" value={staffProfile.outlet || '—'} disabled />
                    </div>
                    <div className="faculty-settings-field">
                      <label htmlFor="canteen-prof-email">Email</label>
                      <input
                        id="canteen-prof-email"
                        type="email"
                        value={staffProfile.email}
                        onChange={(e) => {
                          setStaffProfile((prev) => ({ ...prev, email: e.target.value }));
                          if (profileError) setProfileError('');
                          if (profileSuccess) setProfileSuccess('');
                        }}
                        disabled={isSavingProfile}
                        required
                      />
                    </div>
                    <div className="faculty-settings-field">
                      <label htmlFor="canteen-prof-mobile">Mobile</label>
                      <input
                        id="canteen-prof-mobile"
                        type="tel"
                        maxLength={10}
                        value={staffProfile.mobile}
                        onChange={(e) => {
                          const digits = e.target.value.replace(/\D/g, '').slice(0, 10);
                          setStaffProfile((prev) => ({ ...prev, mobile: digits }));
                          if (profileError) setProfileError('');
                          if (profileSuccess) setProfileSuccess('');
                        }}
                        disabled={isSavingProfile}
                        required
                      />
                    </div>
                  </div>
                </div>
                <div className="faculty-settings-modal-foot">
                  <button
                    type="button"
                    className="cms-btn cms-btn-ghost"
                    onClick={closeGeneralModal}
                    disabled={isSavingProfile}
                  >
                    Close
                  </button>
                  <button
                    type="button"
                    className="cms-btn cms-btn-ghost"
                    onClick={() => {
                      closeGeneralModal();
                      navigate('/canteen-staff-dashboard/profile');
                    }}
                    disabled={isSavingProfile}
                  >
                    Open My Profile <ArrowRight size={14} />
                  </button>
                  <button
                    type="submit"
                    className="cms-btn cms-btn-primary"
                    disabled={isSavingProfile}
                  >
                    {isSavingProfile ? 'Saving...' : 'Save Profile'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>,
        document.body
      )}
    </div>
  );
};

export default StaffSettingsPage;
