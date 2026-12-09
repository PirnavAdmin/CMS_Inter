import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Clock,
  Store,
  Shield,
  LogOut,
  CheckCircle2,
  Mail,
  Phone,
  Briefcase,
  Building2,
  Calendar,
  MapPin,
  Edit3,
  Camera,
  RefreshCw,
  AlertCircle,
  Save,
} from 'lucide-react';
import { useAuth } from '../../../app/providers/AuthProvider';
import { useToast } from '../../../app/providers/ToastProvider';
import { useStaffOutlet } from '../hooks/useStaffOutlet';
import { useEffectivePermissions } from '@/modules/admin/AdminRolesPermissions/useEffectivePermissions.js';
import { ACTIONS } from '@/modules/admin/AdminRolesPermissions/rolesPermissions.constants.js';
import { PageHeader } from '../../../components/common/PageHeader';
import { Card } from '../../../components/common/Card';
import { StatusBadge } from '../../../components/common/StatusBadge';
import { Button } from '../../../components/common/Button';
import { Modal } from '../../../components/modals/Modal';
import { staffHrService } from '../services/staffHrService';

const formatDate = (val) => {
  if (!val) return '—';
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return String(val);
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
};

export const StaffProfilePage = () => {
  const { user, logout } = useAuth();
  const { activeOutletName, activeCampusName, selectedOutletObj } = useStaffOutlet();
  const { success, error: toastError } = useToast();
  const navigate = useNavigate();
  const photoInputRef = useRef(null);

  const permissions = useEffectivePermissions();
  const hasExplicitProfilePerm =
    Array.isArray(permissions?.permissions) &&
    permissions.permissions.some((p) => {
      const key = String(p?.moduleKey || p?.module || p?.key || '').toLowerCase();
      return key === 'profile' || key === 'staff-management';
    });
  const canEditProfile =
    !permissions?.loading &&
    (!hasExplicitProfilePerm ||
      Boolean(
        permissions?.can?.('profile', ACTIONS.EDIT) ||
          permissions?.can?.('staff-management', ACTIONS.EDIT)
      ));

  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [photoFailed, setPhotoFailed] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);

  const [editOpen, setEditOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [editForm, setEditForm] = useState({
    mobile: '',
    personalEmail: '',
    emergencyContact: '',
    address: '',
  });

  const loadProfile = useCallback(async () => {
    setLoading(true);
    setError('');
    setPhotoFailed(false);
    try {
      const data = await staffHrService.fetchMyProfile();
      setProfile(data);
      setEditForm({
        mobile: data.mobile || '',
        personalEmail: data.personalEmail || data.email || '',
        emergencyContact: data.emergencyContact || '',
        address: data.address || '',
      });
    } catch (err) {
      setError(staffHrService.getErrorMessage(err, 'Unable to load staff profile from server.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadProfile();
  }, [loadProfile]);

  const handleLogout = async () => {
    try {
      if (logout) await logout();
    } finally {
      navigate('/login', { replace: true });
    }
  };

  const handlePhotoChange = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || uploadingPhoto) return;
    if (!/^image\/(jpeg|jpg|png|webp)$/i.test(file.type || '')) {
      toastError('Invalid Image', 'Please choose a JPG, PNG, or WEBP image.');
      return;
    }
    if (file.size > 3 * 1024 * 1024) {
      toastError('File Too Large', 'Profile photo must be 3 MB or less.');
      return;
    }
    setUploadingPhoto(true);
    try {
      await staffHrService.uploadMyPhoto(file, profile?.staffId || user?.staffId || user?.id);
      success('Photo Updated', 'Profile photo uploaded successfully.');
      await loadProfile();
    } catch (err) {
      toastError('Upload Failed', staffHrService.getErrorMessage(err, 'Unable to upload profile photo.'));
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    try {
      await staffHrService.updateMyProfile({
        staffId: profile?.staffId || user?.staffId || user?.id,
        mobile: editForm.mobile.trim(),
        personalEmail: editForm.personalEmail.trim(),
        emergencyContact: editForm.emergencyContact.trim(),
        address: editForm.address.trim(),
      });
      success('Profile Updated', 'Your contact details have been saved.');
      setEditOpen(false);
      await loadProfile();
    } catch (err) {
      toastError('Update Failed', staffHrService.getErrorMessage(err, 'Unable to update profile details.'));
    } finally {
      setSaving(false);
    }
  };

  const displayName = profile?.fullName || user?.fullName || user?.name || 'Canteen Staff';
  const username = user?.username || profile?.employeeId || '—';
  const userEmail = profile?.email || user?.email || '—';
  const staffId =
    profile?.employeeId ||
    user?.employeeId ||
    (profile?.staffId || user?.staffId || user?.id ? `STF-${profile?.staffId || user?.staffId || user?.id}` : '—');
  const staffDesignation = profile?.designation || user?.designation || 'Canteen Staff';
  const staffDepartment = profile?.department || user?.department || 'Canteen';
  const staffShift = profile?.shift || user?.shift || 'Assigned Operational Shift';
  const staffPhone = profile?.mobile || user?.phoneNumber || user?.phone || user?.mobile || '—';
  const joiningDate = formatDate(profile?.joiningDate || user?.joiningDate || user?.dateOfJoining);
  const accountStatus = profile?.status || (user?.isActive === false ? 'Inactive' : 'Active');
  const resolvedOutlet = activeOutletName || profile?.outletName || user?.outletName || 'Not assigned';
  const resolvedCampus = profile?.campusName || activeCampusName || user?.campusName || '—';
  const resolvedPhotoUrl = !photoFailed ? (profile?.photoUrl || user?.photoUrl || '') : '';

  const initials =
    displayName
      .split(' ')
      .filter(Boolean)
      .map((n) => n[0])
      .join('')
      .slice(0, 2)
      .toUpperCase() || 'ST';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px', maxWidth: '920px', margin: '0 auto' }}>
      <PageHeader
        title="My Profile & Station Assignment"
        description="Authenticated Canteen Staff details, outlet assignment, shift timing, and station authorizations."
        actions={
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <Button variant="secondary" size="sm" icon={RefreshCw} loading={loading} onClick={loadProfile}>
              Refresh
            </Button>
            {canEditProfile && (
              <Button variant="primary" size="sm" icon={Edit3} onClick={() => setEditOpen(true)}>
                Edit Contact Info
              </Button>
            )}
          </div>
        }
      />

      {error && (
        <div
          style={{
            padding: '14px 16px',
            borderRadius: 'var(--border-radius-md)',
            backgroundColor: 'var(--color-danger-bg)',
            border: '1px solid var(--color-danger-border)',
            color: 'var(--color-danger-text)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px',
          }}
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', fontSize: '13px' }}>
            <AlertCircle size={16} /> {error}
          </span>
          <Button size="sm" variant="secondary" onClick={loadProfile}>
            Retry
          </Button>
        </div>
      )}

      <Card padding="24px">
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          {/* Identity Header */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '16px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '16px', flexWrap: 'wrap' }}>
              <div style={{ position: 'relative' }}>
                {resolvedPhotoUrl ? (
                  <img
                    src={resolvedPhotoUrl}
                    alt={displayName}
                    onError={() => setPhotoFailed(true)}
                    style={{
                      width: '68px',
                      height: '68px',
                      borderRadius: '50%',
                      objectFit: 'cover',
                      border: '2px solid var(--color-primary)',
                    }}
                  />
                ) : (
                  <div
                    style={{
                      width: '68px',
                      height: '68px',
                      borderRadius: '50%',
                      background: 'linear-gradient(135deg, var(--color-primary), var(--color-accent))',
                      color: '#ffffff',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: '22px',
                      fontWeight: 700,
                      flexShrink: 0,
                    }}
                  >
                    {initials}
                  </div>
                )}
                <input
                  ref={photoInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={handlePhotoChange}
                  style={{ display: 'none' }}
                />
                <button
                  type="button"
                  onClick={() => photoInputRef.current?.click()}
                  disabled={uploadingPhoto}
                  title="Upload profile photo"
                  aria-label="Upload profile photo"
                  style={{
                    position: 'absolute',
                    right: '-2px',
                    bottom: '-2px',
                    width: '26px',
                    height: '26px',
                    borderRadius: '50%',
                    backgroundColor: 'var(--color-primary)',
                    color: '#ffffff',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    border: '2px solid var(--bg-surface)',
                    cursor: 'pointer',
                  }}
                >
                  <Camera size={12} />
                </button>
              </div>

              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                  <h2 style={{ fontSize: '19px', fontWeight: 700, color: 'var(--text-primary)', margin: 0 }}>
                    {displayName}
                  </h2>
                  <StatusBadge status={accountStatus} size="sm" />
                </div>
                <div style={{ fontSize: '13px', color: 'var(--text-muted)', marginTop: '4px' }}>
                  {staffDesignation} • {staffDepartment} • Staff ID:{' '}
                  <code
                    style={{
                      backgroundColor: 'var(--bg-muted)',
                      padding: '2px 7px',
                      borderRadius: '4px',
                      color: 'var(--color-primary)',
                      fontWeight: 600,
                    }}
                  >
                    {staffId}
                  </code>
                </div>
              </div>
            </div>
          </div>

          {/* Primary Station & Operational Grid */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '14px' }}>
            <div style={{ padding: '14px', borderRadius: 'var(--border-radius-md)', backgroundColor: 'var(--bg-app)', border: '1px solid var(--border-color)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: 'var(--color-accent)', fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                <Store size={14} />
                <span>Assigned Outlet</span>
              </div>
              <div style={{ fontSize: '14px', fontWeight: 700, color: 'var(--text-primary)', marginTop: '6px' }}>
                {resolvedOutlet}
              </div>
              <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginTop: '2px' }}>
                {[resolvedCampus, selectedOutletObj?.code].filter(Boolean).join(' • ') || '—'}
              </div>
            </div>

            <div style={{ padding: '14px', borderRadius: 'var(--border-radius-md)', backgroundColor: 'var(--bg-app)', border: '1px solid var(--border-color)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: 'var(--color-primary)', fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                <Clock size={14} />
                <span>Operational Shift</span>
              </div>
              <div style={{ fontSize: '14px', fontWeight: 700, color: 'var(--text-primary)', marginTop: '6px' }}>
                {staffShift}
              </div>
              <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginTop: '2px' }}>
                Joining Date: {joiningDate}
              </div>
            </div>

            <div style={{ padding: '14px', borderRadius: 'var(--border-radius-md)', backgroundColor: 'var(--bg-app)', border: '1px solid var(--border-color)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: 'var(--color-success)', fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                <Mail size={14} />
                <span>Account Identity</span>
              </div>
              <div style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-primary)', marginTop: '6px' }}>
                Username: <code style={{ backgroundColor: 'var(--bg-muted)', padding: '2px 6px', borderRadius: '4px' }}>{username}</code>
              </div>
              <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginTop: '4px', wordBreak: 'break-all' }}>
                {userEmail}
              </div>
            </div>
          </div>

          {/* Personal & Professional Details */}
          <div style={{ borderTop: '1px solid var(--border-color)', paddingTop: '16px' }}>
            <h3 style={{ fontSize: '13.5px', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '12px' }}>
              Personal &amp; Professional Information
            </h3>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '12px', fontSize: '13px' }}>
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: '8px' }}>
                <Briefcase size={15} style={{ color: 'var(--text-muted)', marginTop: '2px' }} />
                <div>
                  <div style={{ fontSize: '11.5px', color: 'var(--text-muted)' }}>Designation</div>
                  <div style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{staffDesignation}</div>
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: '8px' }}>
                <Building2 size={15} style={{ color: 'var(--text-muted)', marginTop: '2px' }} />
                <div>
                  <div style={{ fontSize: '11.5px', color: 'var(--text-muted)' }}>Department</div>
                  <div style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{staffDepartment}</div>
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: '8px' }}>
                <Phone size={15} style={{ color: 'var(--text-muted)', marginTop: '2px' }} />
                <div>
                  <div style={{ fontSize: '11.5px', color: 'var(--text-muted)' }}>Phone Number</div>
                  <div style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{staffPhone}</div>
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: '8px' }}>
                <Calendar size={15} style={{ color: 'var(--text-muted)', marginTop: '2px' }} />
                <div>
                  <div style={{ fontSize: '11.5px', color: 'var(--text-muted)' }}>Joining Date</div>
                  <div style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{joiningDate}</div>
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: '8px' }}>
                <Phone size={15} style={{ color: 'var(--text-muted)', marginTop: '2px' }} />
                <div>
                  <div style={{ fontSize: '11.5px', color: 'var(--text-muted)' }}>Emergency Contact</div>
                  <div style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{profile?.emergencyContact || '—'}</div>
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: '8px' }}>
                <MapPin size={15} style={{ color: 'var(--text-muted)', marginTop: '2px' }} />
                <div>
                  <div style={{ fontSize: '11.5px', color: 'var(--text-muted)' }}>Address</div>
                  <div style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{profile?.address || '—'}</div>
                </div>
              </div>
            </div>
          </div>

          {/* Permissions */}
          <div style={{ borderTop: '1px solid var(--border-color)', paddingTop: '16px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12.5px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '10px' }}>
              <Shield size={14} />
              <span>Station Authorizations</span>
            </div>
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              {[
                'Order Board & Workflow Transitions',
                'Kitchen Display (KDS) Live Tickets',
                'Counter Pickup & Token Verification',
                'Raw Inventory & Waste Reporting',
                'Admin Stock Requisition Dispatch',
              ].map((perm) => (
                <span
                  key={perm}
                  style={{
                    padding: '5px 10px',
                    borderRadius: 'var(--border-radius-sm)',
                    backgroundColor: 'var(--bg-app)',
                    border: '1px solid var(--border-color)',
                    color: 'var(--text-secondary)',
                    fontSize: '12px',
                    fontWeight: 500,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                  }}
                >
                  <CheckCircle2 size={13} style={{ color: 'var(--color-success)' }} />
                  <span>{perm}</span>
                </span>
              ))}
            </div>
          </div>

          {/* Logout Action */}
          <div style={{ borderTop: '1px solid var(--border-color)', paddingTop: '16px', display: 'flex', justifyContent: 'flex-end' }}>
            <Button variant="danger" icon={LogOut} onClick={handleLogout}>
              Sign Out
            </Button>
          </div>
        </div>
      </Card>

      {/* Edit Contact Info Modal */}
      <Modal
        isOpen={editOpen}
        onClose={() => !saving && setEditOpen(false)}
        title="Edit Contact Information"
        subtitle="Update your phone number, emergency contact, or residential address"
      >
        <form onSubmit={handleSaveProfile} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          <div>
            <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 600, marginBottom: '6px' }}>
              Phone Number
            </label>
            <input
              type="tel"
              value={editForm.mobile}
              onChange={(e) => setEditForm((p) => ({ ...p, mobile: e.target.value }))}
              placeholder="Enter phone number"
              style={{ width: '100%', padding: '9px 12px' }}
            />
          </div>
          <div>
            <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 600, marginBottom: '6px' }}>
              Personal Email
            </label>
            <input
              type="email"
              value={editForm.personalEmail}
              onChange={(e) => setEditForm((p) => ({ ...p, personalEmail: e.target.value }))}
              placeholder="Enter email address"
              style={{ width: '100%', padding: '9px 12px' }}
            />
          </div>
          <div>
            <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 600, marginBottom: '6px' }}>
              Emergency Contact
            </label>
            <input
              type="text"
              value={editForm.emergencyContact}
              onChange={(e) => setEditForm((p) => ({ ...p, emergencyContact: e.target.value }))}
              placeholder="Contact name & phone number"
              style={{ width: '100%', padding: '9px 12px' }}
            />
          </div>
          <div>
            <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 600, marginBottom: '6px' }}>
              Residential Address
            </label>
            <textarea
              rows={2}
              value={editForm.address}
              onChange={(e) => setEditForm((p) => ({ ...p, address: e.target.value }))}
              placeholder="Enter address"
              style={{ width: '100%', padding: '9px 12px' }}
            />
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
            <Button variant="secondary" onClick={() => setEditOpen(false)} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" icon={Save} loading={saving}>
              Save Changes
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

export default StaffProfilePage;
