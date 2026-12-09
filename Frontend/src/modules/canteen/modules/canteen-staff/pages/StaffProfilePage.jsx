import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Store,
  Shield,
  LogOut,
  CheckCircle2,
  Edit3,
  Camera,
  RefreshCw,
  AlertCircle,
  Save,
  Lock,
} from 'lucide-react';
import apiClient from '@/api/axios.js';
import { apiEndpoints } from '@/api/apiEndpoints.js';
import { useAuth } from '../../../app/providers/AuthProvider';
import { useToast } from '../../../app/providers/ToastProvider';
import { useStaffOutlet } from '../hooks/useStaffOutlet';
import { useEffectivePermissions } from '@/modules/admin/AdminRolesPermissions/useEffectivePermissions.js';
import { ACTIONS } from '@/modules/admin/AdminRolesPermissions/rolesPermissions.constants.js';
import { Card } from '../../../components/common/Card';
import { Button } from '../../../components/common/Button';
import { Modal } from '../../../components/modals/Modal';
import { staffHrService } from '../services/staffHrService';
import styles from '../styles/staff.module.css';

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
  const [profileStep, setProfileStep] = useState(4);
  const [documentType, setDocumentType] = useState('');
  const [documentFile, setDocumentFile] = useState(null);
  const [documentBusy, setDocumentBusy] = useState(false);
  const [documentMessage, setDocumentMessage] = useState(null);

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
    if (file.size > 5 * 1024 * 1024) {
      toastError('File Too Large', 'Profile photo must be 5 MB or less.');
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
        fullName: profile?.fullName || user?.fullName || user?.name || '',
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

  const handleDocumentUpload = async () => {
    if (!documentType.trim() || !documentFile || documentBusy) return;
    if (!/^application\/pdf$|^image\/(jpeg|jpg|png)$/i.test(documentFile.type || '') || documentFile.size > 10 * 1024 * 1024) {
      setDocumentMessage({ error: true, text: 'Choose a PDF, JPG, or PNG file up to 10 MB.' });
      return;
    }
    setDocumentBusy(true);
    setDocumentMessage(null);
    try {
      const targetStaffId = profile?.staffId || user?.staffId || user?.id;
      const formData = new FormData();
      formData.append('DocumentType', documentType.trim());
      formData.append('File', documentFile);
      const response = await apiClient.post(apiEndpoints.faculty.uploadDocument(targetStaffId), formData);
      const body = response?.data;
      if ((body?.success ?? body?.Success ?? body?.status ?? body?.Status) === false) {
        throw new Error(body?.message || body?.Message || 'Document upload failed.');
      }
      setDocumentType('');
      setDocumentFile(null);
      await loadProfile();
      setDocumentMessage({ error: false, text: 'Document uploaded successfully.' });
    } catch (err) {
      setDocumentMessage({ error: true, text: staffHrService.getErrorMessage(err, 'Unable to upload profile document.') });
    } finally {
      setDocumentBusy(false);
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
  const staffPhone = profile?.mobile || user?.phoneNumber || user?.phone || user?.mobile || '—';
  const joiningDate = formatDate(profile?.joiningDate || user?.joiningDate || user?.dateOfJoining);
  const accountStatus = profile?.status || (user?.isActive === false ? 'Inactive' : 'Active');
  const assignedOutletId = profile?.outletId ?? user?.assignedOutletId ?? user?.outletId ?? user?.canteenId;
  const assignedOutletName = profile?.outletName || user?.outletName;
  const hasAssignedOutlet = Boolean(assignedOutletId || assignedOutletName);
  const selectedOutletMatchesAssignment =
    assignedOutletId &&
    selectedOutletObj &&
    String(selectedOutletObj.outletId ?? selectedOutletObj.id) === String(assignedOutletId);
  const resolvedOutlet = hasAssignedOutlet
    ? assignedOutletName || (selectedOutletMatchesAssignment ? activeOutletName : '') || 'Assigned outlet'
    : 'Not assigned';
  const resolvedCampus = hasAssignedOutlet
    ? profile?.campusName || user?.campusName || (selectedOutletMatchesAssignment ? activeCampusName : '') || '—'
    : '—';
  const resolvedPhotoUrl = !photoFailed ? (profile?.photoUrl || user?.photoUrl || '') : '';

  const initials =
    displayName
      .split(' ')
      .filter(Boolean)
      .map((n) => n[0])
      .join('')
      .slice(0, 2)
      .toUpperCase() || 'ST';

  const profileSteps = ['Personal Info', 'Bank Info', 'Address Info', 'Experience', 'Documents', 'Preview'];
  const profileDocuments = Array.isArray(profile?.documents) ? profile.documents : Array.isArray(profile?.staffDocuments) ? profile.staffDocuments : [];

  const profileField = (label, value) => <div className={styles.profileInfoField} key={label}><span>{label}</span><strong>{value || 'Not available'}</strong></div>;
  const bankFields = [['Bank Name', profile?.bankName], ['Account Holder Name', profile?.accountHolderName], ['Account Number', profile?.accountNumber], ['IFSC Code', profile?.ifscCode], ['Branch', profile?.bankBranch || profile?.branch], ['Account Type', profile?.accountType]];
  const addressFields = [['Address', profile?.address], ['Emergency Contact', profile?.emergencyContact], ['Campus', resolvedCampus], ['Assigned Outlet', resolvedOutlet]];
  const experienceRows = Array.isArray(profile?.experience) ? profile.experience : Array.isArray(profile?.experiences) ? profile.experiences : [];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px', maxWidth: '920px', margin: '0 auto' }}>
      <PageHeader
        title="My Profile & Station Assignment"
        description="Authenticated Canteen Staff details, outlet assignment, and station authorizations."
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
      </header>

      {error && <div role="alert" className={styles.staffProfileError}><AlertCircle size={16} />{error}<Button size="sm" variant="secondary" onClick={loadProfile}>Retry</Button></div>}

      <Card className={styles.staffProfileSummary}>
        <div className={styles.staffProfileIdentity}>
          <div className={styles.staffProfileAvatarWrap}>
            {resolvedPhotoUrl ? <img className={styles.staffProfileAvatar} src={resolvedPhotoUrl} alt={displayName} onError={() => setPhotoFailed(true)} /> : <div className={styles.staffProfileAvatarFallback}>{initials}</div>}
            <input ref={photoInputRef} type="file" accept="image/jpeg,image/png,image/webp" onChange={handlePhotoChange} hidden />
            <button type="button" className={styles.staffProfileCamera} onClick={() => photoInputRef.current?.click()} disabled={uploadingPhoto} aria-label="Upload profile photo"><Camera size={15} /></button>
          </div>

          {/* Primary Station & Account Grid */}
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
                {[resolvedCampus, hasAssignedOutlet && selectedOutletMatchesAssignment ? selectedOutletObj?.code : ''].filter(Boolean).join(' • ') || '—'}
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
        <small>{uploadingPhoto ? 'Uploading profile photo...' : 'Choose an image up to 5 MB.'}</small>
      </Card>

      <nav className={styles.staffProfileStepper} aria-label="Profile steps">
        {profileSteps.map((step, index) => <button key={step} type="button" className={`${styles.staffProfileStep} ${profileStep === index ? styles.isActive : ''} ${profileStep > index ? styles.isComplete : ''}`} aria-current={profileStep === index ? 'step' : undefined} onClick={() => setProfileStep(index)}>
          <span>{profileStep > index ? <CheckCircle2 size={16} /> : index + 1}</span>{step}
        </button>)}
      </nav>

      <Card className={styles.staffProfileStepCard}>
        <div className={styles.staffProfileStepHeader}><h2>{profileSteps[profileStep]}</h2><span>Step {profileStep + 1} of 6</span></div>
        {loading ? <div className={styles.staffProfileEmpty}>Loading your staff profile...</div> : (
          <>
            {profileStep === 0 && <div className={styles.staffProfileInfoGrid}>{[
              ['Full Name', displayName], ['Staff ID', staffId], ['Email Address', userEmail], ['Phone Number', staffPhone],
              ['Designation', staffDesignation], ['Department', staffDepartment], ['Joining Date', joiningDate], ['Account Status', accountStatus],
              ['Username', username], ['Emergency Contact', profile?.emergencyContact],
            ].map(([label, value]) => profileField(label, value))}</div>}
            {profileStep === 1 && <div className={styles.staffProfileInfoGrid}>{bankFields.map(([label, value]) => profileField(label, value))}</div>}
            {profileStep === 2 && <div className={styles.staffProfileInfoGrid}>{addressFields.map(([label, value]) => profileField(label, value))}</div>}
            {profileStep === 3 && (experienceRows.length ? <div className={styles.staffProfileInfoGrid}>{experienceRows.flatMap((record, index) => [
              profileField(`Employer ${index + 1}`, record.employer || record.organization || record.institution),
              profileField(`Designation ${index + 1}`, record.designation),
              profileField(`From ${index + 1}`, formatDate(record.fromDate)),
              profileField(`To ${index + 1}`, formatDate(record.toDate)),
            ])}</div> : <div className={styles.staffProfileEmpty}>No experience details are available in your staff profile.</div>)}
            {profileStep === 4 && <>
              <div className={styles.staffProfileDocumentUpload}>
                <label><span>Document Type</span><input type="text" placeholder="Document type or title" value={documentType} disabled={documentBusy || !canEditProfile} onChange={(event) => setDocumentType(event.target.value)} /></label>
                <label><span>PDF or image, up to 10 MB</span><input type="file" accept=".pdf,.jpg,.jpeg,.png" disabled={documentBusy || !canEditProfile} onChange={(event) => setDocumentFile(event.target.files?.[0] || null)} />{documentFile && <small>{documentFile.name}</small>}</label>
                <Button variant="primary" onClick={handleDocumentUpload} disabled={!documentType.trim() || !documentFile || documentBusy || !canEditProfile} loading={documentBusy}>Upload Document</Button>
              </div>
              {documentMessage && <p role={documentMessage.error ? 'alert' : 'status'} className={documentMessage.error ? styles.staffProfileError : styles.staffProfileDocumentFeedback}>{documentMessage.text}</p>}
              {profileDocuments.length ? <div className={styles.staffProfileDocumentList}>{profileDocuments.map((document, index) => <div key={document.id || index}>{document.documentType || document.type || document.name || 'Document'}</div>)}</div> : <p className={styles.staffProfileEmpty}>No documents are available in your staff profile.</p>}
            </>}
            {profileStep === 5 && <div className={styles.staffProfilePreview}>
              <section><h3>Personal &amp; Professional Information</h3><div className={styles.staffProfileInfoGrid}>{[['Full Name', displayName], ['Staff ID', staffId], ['Email Address', userEmail], ['Designation', staffDesignation], ['Department', staffDepartment], ['Phone Number', staffPhone]].map(([label, value]) => profileField(label, value))}</div></section>
              <section><h3>Work Assignment</h3><div className={styles.staffProfileInfoGrid}>{[['Outlet', resolvedOutlet], ['Campus', resolvedCampus], ['Shift', staffShift], ['Joining Date', joiningDate]].map(([label, value]) => profileField(label, value))}</div></section>
              <div className={styles.staffProfileSignOut}><Button variant="danger" icon={LogOut} onClick={handleLogout}>Sign Out</Button></div>
            </div>}
          </>
        )}
        <footer className={styles.staffProfileStepFooter}>
          <Button variant="secondary" disabled={profileStep === 0} onClick={() => setProfileStep((step) => Math.max(0, step - 1))}>Previous</Button>
          <div><Button variant="secondary" icon={RefreshCw} loading={loading} onClick={loadProfile}>Refresh</Button>{profileStep < 5 && <Button variant="primary" onClick={() => setProfileStep((step) => Math.min(5, step + 1))}>Next</Button>}</div>
        </footer>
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
