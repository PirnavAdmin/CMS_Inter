import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  LogOut,
  CheckCircle2,
  Edit3,
  Camera,
  RefreshCw,
  AlertCircle,
  Save,
  Lock,
  Eye,
  UploadCloud,
  Trash2,
  X,
  User as UserIcon,
  ZoomIn,
  ZoomOut,
  RotateCw,
  Check,
  Loader2,
} from 'lucide-react';
import apiClient from '@/api/axios.js';
import { apiEndpoints } from '@/api/apiEndpoints.js';
import { useAuth } from '../../../app/providers/AuthProvider';
import { isValidEmailAddress, normalizeEmailAddress } from '@/utils/emailValidation.js';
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
  const [photoObjectUrl, setPhotoObjectUrl] = useState('');
  const [photoFailed, setPhotoFailed] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [removingPhoto, setRemovingPhoto] = useState(false);
  const [isPhotoActionModalOpen, setIsPhotoActionModalOpen] = useState(false);
  const [isViewPhotoOpen, setIsViewPhotoOpen] = useState(false);
  const [isCameraModalOpen, setIsCameraModalOpen] = useState(false);
  const [isCameraLoading, setIsCameraLoading] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [isCropModalOpen, setIsCropModalOpen] = useState(false);
  const [rawImageToCrop, setRawImageToCrop] = useState(null);
  const [cropZoom, setCropZoom] = useState(1);
  const [cropPan, setCropPan] = useState({ x: 0, y: 0 });
  const [cropRotation, setCropRotation] = useState(0);
  const [isDraggingCrop, setIsDraggingCrop] = useState(false);
  const [dragStartCrop, setDragStartCrop] = useState({ x: 0, y: 0 });
  const photoBlobRef = useRef('');
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const cropCanvasRef = useRef(null);

  const replacePhotoBlobUrl = useCallback((nextUrl) => {
    if (photoBlobRef.current && photoBlobRef.current !== nextUrl) {
      try {
        URL.revokeObjectURL(photoBlobRef.current);
      } catch {
        // ignore revoke failure
      }
    }
    photoBlobRef.current = nextUrl || '';
    setPhotoObjectUrl(nextUrl || '');
    setPhotoFailed(false);
  }, []);

  useEffect(() => {
    return () => {
      if (photoBlobRef.current) {
        try {
          URL.revokeObjectURL(photoBlobRef.current);
        } catch {
          // ignore revoke failure
        }
      }
    };
  }, []);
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
      const targetStaffId = data?.staffId || user?.staffId || user?.id;
      if (targetStaffId) {
        const blobUrl = await staffHrService.fetchStaffPhotoBlobUrl(targetStaffId, data?.photoUrl || '');
        if (blobUrl) {
          replacePhotoBlobUrl(blobUrl);
        }
      }
    } catch (err) {
      setError(staffHrService.getErrorMessage(err, 'Unable to load staff profile from server.'));
    } finally {
      setLoading(false);
    }
  }, [replacePhotoBlobUrl, user?.staffId, user?.id]);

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

  useEffect(() => {
    if (!isCameraModalOpen) return undefined;
    let active = true;
    setCameraError('');
    setIsCameraLoading(true);

    if (!navigator.mediaDevices?.getUserMedia) {
      setIsCameraLoading(false);
      setCameraError('Camera API is not supported in this browser.');
      return undefined;
    }

    navigator.mediaDevices
      .getUserMedia({
        video: { width: { ideal: 640 }, height: { ideal: 640 }, facingMode: 'user' },
        audio: false,
      })
      .then((stream) => {
        if (!active) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
        setIsCameraLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        setIsCameraLoading(false);
        setCameraError(
          err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError'
            ? 'Camera permission denied. Please allow camera access in your browser.'
            : 'No camera found or could not start video stream.'
        );
      });

    return () => {
      active = false;
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
    };
  }, [isCameraModalOpen]);

  useEffect(() => {
    if (!isCropModalOpen || !rawImageToCrop || !cropCanvasRef.current) return;
    const canvas = cropCanvasRef.current;
    const ctx = canvas.getContext('2d');
    const img = new Image();
    img.onload = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      ctx.save();
      ctx.translate(canvas.width / 2 + cropPan.x, canvas.height / 2 + cropPan.y);
      ctx.rotate((cropRotation * Math.PI) / 180);
      ctx.scale(cropZoom, cropZoom);

      const baseScale = Math.max(240 / img.width, 240 / img.height);
      const w = img.width * baseScale;
      const h = img.height * baseScale;
      ctx.drawImage(img, -w / 2, -h / 2, w, h);
      ctx.restore();

      const cropSize = 220;
      const left = (canvas.width - cropSize) / 2;
      const top = (canvas.height - cropSize) / 2;
      const r = 18;

      ctx.save();
      ctx.fillStyle = 'rgba(0, 0, 0, 0.48)';
      ctx.beginPath();
      ctx.rect(0, 0, canvas.width, canvas.height);
      ctx.moveTo(left + r, top);
      ctx.lineTo(left + cropSize - r, top);
      ctx.quadraticCurveTo(left + cropSize, top, left + cropSize, top + r);
      ctx.lineTo(left + cropSize, top + cropSize - r);
      ctx.quadraticCurveTo(left + cropSize, top + cropSize, left + cropSize - r, top + cropSize);
      ctx.lineTo(left + r, top + cropSize);
      ctx.quadraticCurveTo(left, top + cropSize, left, top + cropSize - r);
      ctx.lineTo(left + r, top);
      ctx.closePath();
      ctx.clip('evenodd');
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.restore();

      ctx.save();
      ctx.strokeStyle = '#7c3aed';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(left + r, top);
      ctx.lineTo(left + cropSize - r, top);
      ctx.quadraticCurveTo(left + cropSize, top, left + cropSize, top + r);
      ctx.lineTo(left + cropSize, top + cropSize - r);
      ctx.quadraticCurveTo(left + cropSize, top + cropSize, left + cropSize - r, top + cropSize);
      ctx.lineTo(left + r, top + cropSize);
      ctx.quadraticCurveTo(left, top + cropSize, left, top + cropSize - r);
      ctx.lineTo(left + r, top);
      ctx.closePath();
      ctx.stroke();
      ctx.restore();
    };
    img.src = rawImageToCrop;
  }, [isCropModalOpen, rawImageToCrop, cropZoom, cropPan, cropRotation]);

  const uploadPhotoFileToBackend = async (file) => {
    const targetStaffId = profile?.staffId || user?.staffId || user?.id;
    setUploadingPhoto(true);
    try {
      const uploadResult = await staffHrService.uploadMyPhoto(file, targetStaffId);
      let nextDisplayUrl = uploadResult?.verifiedBlobUrl || '';
      if (!nextDisplayUrl && targetStaffId) {
        const serverSavedPath =
          uploadResult?.photoPath ||
          uploadResult?.PhotoPath ||
          uploadResult?.photoUrl ||
          uploadResult?.PhotoUrl ||
          uploadResult?.profilePhoto ||
          '';
        nextDisplayUrl = await staffHrService.fetchStaffPhotoBlobUrl(targetStaffId, serverSavedPath);
      }
      if (!nextDisplayUrl) {
        nextDisplayUrl = URL.createObjectURL(file);
      }
      replacePhotoBlobUrl(nextDisplayUrl);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('cms-staff-photo-updated', { detail: { photoUrl: nextDisplayUrl, staffId: targetStaffId } }));
      }
      success('Photo Updated', 'Profile photo uploaded successfully.');
      const freshProfile = await staffHrService.fetchMyProfile().catch(() => null);
      if (freshProfile) {
        setProfile(freshProfile);
      }
    } catch (err) {
      toastError('Upload Failed', staffHrService.getErrorMessage(err, 'Unable to upload profile photo.'));
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handlePhotoChange = (e) => {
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
    const reader = new FileReader();
    reader.onload = (ev) => {
      if (ev.target?.result) {
        setRawImageToCrop(ev.target.result);
        setCropZoom(1);
        setCropPan({ x: 0, y: 0 });
        setCropRotation(0);
        setIsCropModalOpen(true);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleCaptureFromCamera = () => {
    if (!videoRef.current) return;
    const video = videoRef.current;
    const w = video.videoWidth || 640;
    const h = video.videoHeight || 640;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    ctx.translate(w, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(video, 0, 0, w, h);

    const capturedData = canvas.toDataURL('image/jpeg', 0.94);
    setIsCameraModalOpen(false);
    setRawImageToCrop(capturedData);
    setCropZoom(1);
    setCropPan({ x: 0, y: 0 });
    setCropRotation(0);
    setIsCropModalOpen(true);
  };

  const handleApplyCrop = () => {
    if (!rawImageToCrop || uploadingPhoto) return;
    const outCanvas = document.createElement('canvas');
    outCanvas.width = 400;
    outCanvas.height = 400;
    const ctx = outCanvas.getContext('2d');

    const img = new Image();
    img.onload = () => {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, 400, 400);

      ctx.save();
      const ratio = 400 / 220;
      ctx.translate(200 + cropPan.x * ratio, 200 + cropPan.y * ratio);
      ctx.rotate((cropRotation * Math.PI) / 180);
      ctx.scale(cropZoom, cropZoom);

      const baseScale = Math.max(240 / img.width, 240 / img.height);
      const w = img.width * baseScale * ratio;
      const h = img.height * baseScale * ratio;
      ctx.drawImage(img, -w / 2, -h / 2, w, h);
      ctx.restore();

      outCanvas.toBlob(async (blob) => {
        if (!blob) return;
        const croppedFile = new File([blob], `staff_${profile?.staffId || user?.staffId || 'profile'}.jpg`, {
          type: 'image/jpeg',
        });
        setIsCropModalOpen(false);
        setRawImageToCrop(null);
        await uploadPhotoFileToBackend(croppedFile);
      }, 'image/jpeg', 0.92);
    };
    img.src = rawImageToCrop;
  };

  const handleRemovePhoto = async () => {
    const targetStaffId = profile?.staffId || user?.staffId || user?.id;
    if (!targetStaffId || removingPhoto) return;
    setRemovingPhoto(true);
    try {
      const res = await staffHrService.removeMyPhoto(targetStaffId);
      replacePhotoBlobUrl('');
      setPhotoFailed(true);
      setProfile((prev) => (prev ? { ...prev, photoUrl: '' } : prev));
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('cms-staff-photo-updated', { detail: { photoUrl: '', staffId: targetStaffId } }));
      }
      setIsPhotoActionModalOpen(false);
      if (res?.deletedOnServer) {
        success('Photo Removed', 'Your profile photo has been removed.');
      } else {
        success('Photo Removed', 'Profile photo cleared for this view.');
      }
    } catch (err) {
      toastError('Remove Failed', staffHrService.getErrorMessage(err, 'Unable to remove profile photo.'));
    } finally {
      setRemovingPhoto(false);
    }
  };

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    if (saving) return;
    const cleanEmail = normalizeEmailAddress(editForm.personalEmail);
    if (cleanEmail && !isValidEmailAddress(cleanEmail)) {
      toastError('Invalid Email', 'Please enter a valid email address.');
      return;
    }
    setSaving(true);
    try {
      await staffHrService.updateMyProfile({
        staffId: profile?.staffId || user?.staffId || user?.id,
        fullName: profile?.fullName || user?.fullName || user?.name || '',
        mobile: editForm.mobile.trim(),
        personalEmail: cleanEmail,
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
  const staffShift = profile?.shift || user?.shift || '—';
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
  const resolvedPhotoUrl = !photoFailed ? (photoObjectUrl || '') : '';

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
    <div className={styles.staffProfilePage}>
      <header className={styles.staffProfilePageHeader}>
        <div><h1>My Profile</h1><p>Complete your profile step by step</p></div>
        <div className={styles.staffProfileActions}>
          <Button variant="secondary" icon={Lock} onClick={() => navigate('/canteen-staff-dashboard/settings')}>Change Password</Button>
          {canEditProfile && <Button variant="primary" icon={Edit3} onClick={() => setEditOpen(true)}>Edit</Button>}
        </div>
      </header>

      {error && <div role="alert" className={styles.staffProfileError}><AlertCircle size={16} />{error}<Button size="sm" variant="secondary" onClick={loadProfile}>Retry</Button></div>}

      <Card className={styles.staffProfileSummary}>
        <div className={styles.staffProfileIdentity}>
          <div className={styles.staffProfileAvatarWrap} onClick={() => !uploadingPhoto && setIsPhotoActionModalOpen(true)} style={{ cursor: 'pointer' }} title="Profile Photo Options">
            {resolvedPhotoUrl ? <img className={styles.staffProfileAvatar} src={resolvedPhotoUrl} alt={displayName} onError={() => setPhotoFailed(true)} /> : <div className={styles.staffProfileAvatarFallback}>{initials}</div>}
            <input ref={photoInputRef} type="file" accept="image/jpeg,image/png,image/webp" onChange={handlePhotoChange} hidden />
            <button type="button" className={styles.staffProfileCamera} onClick={(e) => { e.stopPropagation(); setIsPhotoActionModalOpen(true); }} disabled={uploadingPhoto} aria-label="Profile photo options"><Camera size={15} /></button>
          </div>
          <div className={styles.staffProfileMeta}>
            <strong>{displayName}</strong>
            <span>{staffDesignation}</span><span>{staffDepartment}</span><span>ID: {staffId}</span><span>{resolvedOutlet}</span><span>{resolvedCampus}</span>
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
        respectNavbar
      >
        <form onSubmit={handleSaveProfile} noValidate style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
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

      {/* 1. Profile Photo Action Menu Modal */}
      {isPhotoActionModalOpen && (
        <div
          className={styles.photoModalOverlay}
          onClick={() => setIsPhotoActionModalOpen(false)}
          role="presentation"
        >
          <div
            className={styles.photoActionModal}
            role="dialog"
            aria-modal="true"
            aria-label="Profile Photo Options"
            onClick={(e) => e.stopPropagation()}
          >
            <div className={styles.photoActionHeader}>
              <span className={styles.photoActionHeaderTitle}>Profile Photo</span>
              <button
                type="button"
                className={styles.photoModalCloseBtn}
                onClick={() => setIsPhotoActionModalOpen(false)}
                aria-label="Close"
              >
                <X size={16} />
              </button>
            </div>

            <div className={styles.photoActionPreview}>
              <div className={styles.photoActionAvatar}>
                {resolvedPhotoUrl ? (
                  <img
                    src={resolvedPhotoUrl}
                    alt={displayName}
                    onError={() => setPhotoFailed(true)}
                  />
                ) : (
                  <UserIcon size={40} style={{ color: '#94a3b8' }} />
                )}
              </div>
              <div className={styles.photoActionName}>{displayName}</div>
              <div className={styles.photoActionSubtitle}>ID: {staffId}</div>
            </div>

            <div className={styles.photoActionMenu}>
              <button
                type="button"
                className={styles.photoActionItem}
                disabled={!resolvedPhotoUrl}
                onClick={() => {
                  setIsPhotoActionModalOpen(false);
                  setIsViewPhotoOpen(true);
                }}
              >
                <span className={styles.photoActionIconWrap}>
                  <Eye size={16} />
                </span>
                <span>View Photo</span>
              </button>

              <button
                type="button"
                className={styles.photoActionItem}
                disabled={uploadingPhoto}
                onClick={() => {
                  setIsPhotoActionModalOpen(false);
                  setIsCameraModalOpen(true);
                }}
              >
                <span className={styles.photoActionIconWrap}>
                  <Camera size={16} />
                </span>
                <span>Take Photo with Camera</span>
              </button>

              <button
                type="button"
                className={styles.photoActionItem}
                disabled={uploadingPhoto}
                onClick={() => {
                  setIsPhotoActionModalOpen(false);
                  photoInputRef.current?.click();
                }}
              >
                <span className={styles.photoActionIconWrap}>
                  <UploadCloud size={16} />
                </span>
                <span>Upload Image File</span>
              </button>

              <div className={styles.photoActionDivider} />

              <button
                type="button"
                className={`${styles.photoActionItem} ${styles.photoActionItemDanger}`}
                disabled={!resolvedPhotoUrl || removingPhoto}
                onClick={handleRemovePhoto}
              >
                <span className={styles.photoActionIconWrap}>
                  <Trash2 size={16} />
                </span>
                <span>{removingPhoto ? 'Removing...' : 'Remove Photo'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 2. View Full Photo Modal */}
      {isViewPhotoOpen && (
        <div
          className={styles.photoModalOverlay}
          onClick={() => setIsViewPhotoOpen(false)}
          role="presentation"
        >
          <div
            className={styles.photoViewModal}
            role="dialog"
            aria-modal="true"
            aria-label="View Profile Photo"
            onClick={(e) => e.stopPropagation()}
          >
            <div className={styles.photoActionHeader}>
              <span className={styles.photoActionHeaderTitle}>Profile Photo</span>
              <button
                type="button"
                className={styles.photoModalCloseBtn}
                onClick={() => setIsViewPhotoOpen(false)}
                aria-label="Close"
              >
                <X size={16} />
              </button>
            </div>
            <div className={styles.photoViewBody}>
              {resolvedPhotoUrl ? (
                <img
                  className={styles.photoViewImg}
                  src={resolvedPhotoUrl}
                  alt={displayName}
                  onError={() => setPhotoFailed(true)}
                />
              ) : (
                <UserIcon size={96} style={{ color: '#94a3b8' }} />
              )}
            </div>
            <div className={styles.photoSubModalFooter}>
              <Button variant="secondary" size="sm" onClick={() => setIsViewPhotoOpen(false)}>
                Close
              </Button>
              <Button
                variant="primary"
                size="sm"
                onClick={() => {
                  setIsViewPhotoOpen(false);
                  setIsPhotoActionModalOpen(true);
                }}
              >
                Change Photo
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* 3. Live Camera Capture Modal */}
      {isCameraModalOpen && (
        <div
          className={styles.photoModalOverlay}
          onClick={() => setIsCameraModalOpen(false)}
          role="presentation"
        >
          <div
            className={styles.photoCameraModal}
            role="dialog"
            aria-modal="true"
            aria-label="Capture Profile Photo"
            onClick={(e) => e.stopPropagation()}
          >
            <div className={styles.photoActionHeader}>
              <span className={styles.photoActionHeaderTitle}>Capture Profile Photo</span>
              <button
                type="button"
                className={styles.photoModalCloseBtn}
                onClick={() => setIsCameraModalOpen(false)}
                aria-label="Close"
              >
                <X size={16} />
              </button>
            </div>
            <div className={styles.photoCameraBody}>
              {isCameraLoading && !cameraError && (
                <div className={styles.photoCameraFallback}>
                  <Loader2 size={28} className="spin" />
                  <span>Starting camera...</span>
                </div>
              )}
              {cameraError ? (
                <div className={styles.photoCameraFallback}>
                  <AlertCircle size={28} color="#f59e0b" />
                  <p style={{ margin: 0, fontSize: 13 }}>{cameraError}</p>
                  <Button
                    variant="primary"
                    size="sm"
                    icon={UploadCloud}
                    onClick={() => {
                      setIsCameraModalOpen(false);
                      photoInputRef.current?.click();
                    }}
                  >
                    Upload Photo Instead
                  </Button>
                </div>
              ) : (
                <div
                  className={styles.photoCameraViewport}
                  style={{ display: isCameraLoading ? 'none' : 'flex' }}
                >
                  <video ref={videoRef} autoPlay playsInline muted className={styles.photoCameraVideo} />
                  <div className={styles.photoCameraGuideBox} />
                </div>
              )}
            </div>
            <div className={styles.photoSubModalFooter}>
              <Button variant="secondary" size="sm" onClick={() => setIsCameraModalOpen(false)}>
                Cancel
              </Button>
              <Button
                variant="primary"
                size="sm"
                icon={Camera}
                disabled={isCameraLoading || Boolean(cameraError)}
                onClick={handleCaptureFromCamera}
              >
                Capture Photo
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* 4. Image Crop & Adjust Modal */}
      {isCropModalOpen && (
        <div
          className={styles.photoModalOverlay}
          onClick={() => {
            setIsCropModalOpen(false);
            setRawImageToCrop(null);
          }}
          role="presentation"
        >
          <div
            className={styles.photoCropModal}
            role="dialog"
            aria-modal="true"
            aria-label="Adjust & Crop Photo"
            onClick={(e) => e.stopPropagation()}
          >
            <div className={styles.photoActionHeader}>
              <span className={styles.photoActionHeaderTitle}>Adjust &amp; Crop Photo</span>
              <button
                type="button"
                className={styles.photoModalCloseBtn}
                onClick={() => {
                  setIsCropModalOpen(false);
                  setRawImageToCrop(null);
                }}
                aria-label="Close"
              >
                <X size={16} />
              </button>
            </div>
            <div className={styles.photoCropBody}>
              <p className={styles.photoCropInstructions}>
                Drag image to reposition, zoom, or rotate within the frame.
              </p>
              <div
                className={styles.photoCropCanvasWrap}
                onMouseDown={(e) => {
                  setIsDraggingCrop(true);
                  setDragStartCrop({ x: e.clientX - cropPan.x, y: e.clientY - cropPan.y });
                }}
                onMouseMove={(e) => {
                  if (!isDraggingCrop) return;
                  setCropPan({ x: e.clientX - dragStartCrop.x, y: e.clientY - dragStartCrop.y });
                }}
                onMouseUp={() => setIsDraggingCrop(false)}
                onMouseLeave={() => setIsDraggingCrop(false)}
                onTouchStart={(e) => {
                  if (e.touches.length === 1) {
                    setIsDraggingCrop(true);
                    setDragStartCrop({ x: e.touches[0].clientX - cropPan.x, y: e.touches[0].clientY - cropPan.y });
                  }
                }}
                onTouchMove={(e) => {
                  if (!isDraggingCrop || e.touches.length !== 1) return;
                  setCropPan({ x: e.touches[0].clientX - dragStartCrop.x, y: e.touches[0].clientY - dragStartCrop.y });
                }}
                onTouchEnd={() => setIsDraggingCrop(false)}
              >
                <canvas ref={cropCanvasRef} width={280} height={280} />
              </div>

              <div className={styles.photoCropControls}>
                <div className={styles.photoCropZoomGroup}>
                  <ZoomOut size={15} />
                  <input
                    type="range"
                    min="0.5"
                    max="3"
                    step="0.05"
                    value={cropZoom}
                    onChange={(e) => setCropZoom(parseFloat(e.target.value))}
                    className={styles.photoCropSlider}
                    aria-label="Zoom"
                  />
                  <ZoomIn size={15} />
                </div>
                <div className={styles.photoCropBtnRow}>
                  <button
                    type="button"
                    className={styles.photoCropControlBtn}
                    onClick={() => setCropRotation((prev) => (prev + 90) % 360)}
                  >
                    <RotateCw size={13} /> Rotate 90&deg;
                  </button>
                  <button
                    type="button"
                    className={styles.photoCropControlBtn}
                    onClick={() => {
                      setCropZoom(1);
                      setCropPan({ x: 0, y: 0 });
                      setCropRotation(0);
                    }}
                  >
                    <RefreshCw size={13} /> Reset
                  </button>
                </div>
              </div>
            </div>
            <div className={styles.photoSubModalFooter}>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  setIsCropModalOpen(false);
                  setRawImageToCrop(null);
                }}
              >
                Cancel
              </Button>
              <Button
                variant="primary"
                size="sm"
                icon={Check}
                loading={uploadingPhoto}
                onClick={handleApplyCrop}
              >
                Crop &amp; Save Photo
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default StaffProfilePage;
