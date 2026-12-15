/**
 * Canteen Staff HR & Self-Service API Adapter
 * Reuses existing CMS backend APIs with zero mock data, zero fake responses,
 * and strict scoping to the authenticated Canteen Staff member.
 */

import apiClient, { getApiErrorMessage } from '@/api/axios.js';
import { apiEndpoints } from '@/api/apiEndpoints.js';
import { attendanceService } from '@/api/attendanceService.js';
import { attendanceTimingApi } from '@/api/attendanceTimingApi.js';
import { holidayApi, clearHolidayCache } from '@/api/holidayApi.js';
import {
  getMyClaims as apiGetMyClaims,
  submitReimbursementClaim,
  uploadProof as apiUploadProof,
} from '@/api/reimbursementApi.js';
import { normalizeClaim } from '@/services/reimbursementService.js';
import { changePassword as authChangePassword } from '@/modules/auth/services/authService.js';

const unwrap = (res) => {
  const body = res?.data ?? res;
  if (
    body &&
    typeof body === 'object' &&
    (body.success === false || body.Success === false || body.status === false || body.Status === false)
  ) {
    throw new Error(body.message || body.Message || 'Request failed.');
  }
  return body?.data ?? body?.Data ?? body;
};

const extractArray = (res, keys = ['items', 'records', 'history', 'leaves', 'holidays', 'claims']) => {
  const data = unwrap(res);
  if (Array.isArray(data)) return data;
  if (data && typeof data === 'object') {
    for (const k of keys) {
      if (Array.isArray(data[k])) return data[k];
      const pascal = k[0].toUpperCase() + k.slice(1);
      if (Array.isArray(data[pascal])) return data[pascal];
    }
  }
  return [];
};

const formatAddress = (val) => {
  if (!val) return '';
  if (typeof val === 'string') return val.trim();
  if (typeof val === 'object') {
    const parts = [
      val.houseNumber || val.street || val.currentAddress || val.addressLine1,
      val.area || val.landmark,
      val.city,
      val.district,
      val.state,
      val.pincode || val.pin,
    ].filter(Boolean);
    return parts.join(', ');
  }
  return String(val);
};

const formatEmergencyContact = (val, altMobile = '') => {
  if (!val && !altMobile) return '';
  if (typeof val === 'string') return val.trim();
  if (typeof val === 'object') {
    const phone = val.mobile || val.phone || val.alternateMobile || altMobile || '';
    const rel = val.relationship || val.contactName || '';
    if (phone && rel) return `${phone} (${rel})`;
    return phone || rel || '';
  }
  return String(val || altMobile || '');
};

const normalizeLeaveStatus = (rawStatus) => {
  if (rawStatus === 1 || rawStatus === '1') return 'Pending';
  if (rawStatus === 2 || rawStatus === '2') return 'Approved';
  if (rawStatus === 3 || rawStatus === '3') return 'Rejected';
  if (rawStatus === 4 || rawStatus === '4') return 'Cancelled';
  const s = String(rawStatus || 'Pending').trim().toLowerCase();
  if (s === 'approved') return 'Approved';
  if (s === 'rejected') return 'Rejected';
  if (s === 'cancelled' || s === 'canceled') return 'Cancelled';
  return 'Pending';
};

const normalizeLeaveRecord = (item) => {
  if (!item || typeof item !== 'object') return item;
  const id = item.staffLeaveRequestId ?? item.StaffLeaveRequestId ?? item.id ?? item.Id ?? null;
  const rejectionReason =
    item.rejectionReason ??
    item.RejectionReason ??
    item.adminRemark ??
    item.AdminRemark ??
    item.remarks ??
    item.Remarks ??
    '';

  return {
    ...item,
    id: item.id ?? item.Id ?? id,
    staffLeaveRequestId: item.staffLeaveRequestId ?? item.StaffLeaveRequestId ?? id,
    leaveType: item.leaveType ?? item.LeaveType ?? 'Leave',
    leaveCategoryId: item.leaveCategoryId ?? item.LeaveCategoryId ?? null,
    leaveCategoryName: item.leaveCategoryName ?? item.LeaveCategoryName ?? null,
    startDate: item.startDate ?? item.StartDate ?? item.fromDate ?? null,
    endDate: item.endDate ?? item.EndDate ?? item.toDate ?? null,
    createdAt:
      item.createdAt ??
      item.CreatedAt ??
      item.appliedDate ??
      item.AppliedDate ??
      item.submittedAt ??
      null,
    updatedAt: item.updatedAt ?? item.UpdatedAt ?? null,
    totalDays: Number(item.totalDays ?? item.TotalDays ?? item.days ?? 0) || 0,
    status: normalizeLeaveStatus(item.status ?? item.Status),
    reason: item.reason ?? item.Reason ?? '',
    rejectionReason: typeof rejectionReason === 'string' ? rejectionReason.trim() : '',
    reviewedBy:
      item.reviewedBy ??
      item.ReviewedBy ??
      item.approvedByUserName ??
      item.ApprovedByUserName ??
      '',
    reviewedOn: item.reviewedOn ?? item.ReviewedOn ?? item.approvedAt ?? item.ApprovedAt ?? null,
  };
};

export const staffHrService = {
  getErrorMessage: (err, fallback = 'Operation failed. Please try again.') =>
    getApiErrorMessage(err) || err?.message || fallback,

  // ── Profile & Settings ───────────────────────────────────────────────────
  fetchMyProfile: async () => {
    const res = await apiClient.get('/api/v1/staff/me');
    const d = unwrap(res);
    if (!d || typeof d !== 'object') {
      throw new Error('Staff profile payload is empty.');
    }
    const staffId = d.staffId ?? d.StaffId ?? d.id ?? d.Id ?? null;
    const fullName =
      [d.firstName, d.middleName, d.lastName].filter(Boolean).join(' ').trim() ||
      d.fullName ||
      d.FullName ||
      d.name ||
      '';

    return {
      id: d.id ?? d.Id ?? staffId,
      staffId,
      userId: d.userId ?? d.UserId ?? null,
      employeeId: d.employeeId ?? d.EmployeeId ?? '',
      fullName,
      firstName: d.firstName ?? '',
      lastName: d.lastName ?? '',
      email: d.email ?? d.Email ?? d.personalEmail ?? '',
      personalEmail: d.personalEmail ?? d.email ?? '',
      mobile: d.mobile ?? d.Mobile ?? d.phone ?? d.Phone ?? '',
      emergencyContact: formatEmergencyContact(d.emergencyContact, d.alternateMobile),
      address: formatAddress(d.currentAddress || d.address || d.permanentAddress),
      department: d.departmentName ?? d.DepartmentName ?? d.department ?? d.Department ?? '',
      departmentId: d.departmentId ?? d.DepartmentId ?? null,
      designation: d.designationName ?? d.DesignationName ?? d.designation ?? d.Designation ?? '',
      designationId: d.designationId ?? d.DesignationId ?? null,
      staffType: d.staffType ?? d.StaffType ?? '',
      joiningDate: d.dateOfJoining ?? d.joiningDate ?? d.JoiningDate ?? null,
      shift: d.shift ?? d.Shift ?? d.shiftName ?? '',
      status: d.status ?? d.Status ?? (d.isActive === false ? 'Inactive' : 'Active'),
      campusId: d.campusId ?? d.CampusId ?? null,
      campusName: d.campusName ?? d.CampusName ?? '',
      outletId: d.outletId ?? d.OutletId ?? null,
      outletName: d.outletName ?? d.OutletName ?? '',
      qualification: d.highestQualification ?? d.qualification ?? '',
      gender: d.gender ?? '',
      bloodGroup: d.bloodGroup ?? '',
      photoUrl:
        d.photoUrl ||
        d.PhotoUrl ||
        d.photoPath ||
        d.profilePhoto ||
        (staffId ? `/api/v1/staff/photo/${staffId}` : ''),
      raw: d,
    };
  },

  updateMyProfile: async (payload) => {
    try {
      const res = await apiClient.put(apiEndpoints.faculty.updateProfileSettings, payload);
      return unwrap(res);
    } catch (err) {
      if (err?.response?.status === 404 || err?.response?.status === 405) {
        if (payload?.staffId) {
          const fallbackRes = await apiClient.put(apiEndpoints.faculty.update(payload.staffId), payload);
          return unwrap(fallbackRes);
        }
      }
      throw err;
    }
  },

  fetchStaffPhotoBlobUrl: async (staffId, rawPhotoPath = '', expectedFile = null) => {
    const urlsToTry = [];
    if (staffId) {
      urlsToTry.push(apiEndpoints.faculty.getPhoto(staffId));
    }
    if (rawPhotoPath && typeof rawPhotoPath === 'string') {
      const cleaned = rawPhotoPath.trim();
      if (cleaned && !urlsToTry.includes(cleaned)) {
        if (/^https?:\/\//i.test(cleaned) || cleaned.startsWith('/')) {
          urlsToTry.push(cleaned);
        } else {
          urlsToTry.push(`/${cleaned.replace(/^~\//, '').replace(/\\/g, '/')}`);
        }
      }
    }

    for (let i = 0; i < urlsToTry.length; i += 1) {
      try {
        const res = await apiClient.get(urlsToTry[i], {
          responseType: 'blob',
          params: { _photoVersion: `${Date.now()}-${i}` },
          skipGlobalLoader: true,
          skipErrorLog: true,
        });
        const blob = res?.data;
        const mime = String(blob?.type || '').toLowerCase();
        if (!(blob instanceof Blob) || blob.size === 0 || (mime && !mime.startsWith('image/'))) {
          continue;
        }
        if (expectedFile && expectedFile instanceof Blob) {
          const [stored, uploaded] = await Promise.all([blob.arrayBuffer(), expectedFile.arrayBuffer()]);
          const a = new Uint8Array(stored);
          const b = new Uint8Array(uploaded);
          if (a.length !== b.length || a.some((byte, idx) => byte !== b[idx])) {
            continue;
          }
        }
        return URL.createObjectURL(blob);
      } catch {
        // try next candidate
      }
    }
    return '';
  },

  uploadMyPhoto: async (file, staffId) => {
    if (!staffId) {
      throw new Error('Staff profile ID is required before uploading a photo.');
    }
    const formData = new FormData();
    formData.append('StaffId', String(staffId));
    formData.append('Photo', file);
    const res = await apiClient.post(apiEndpoints.faculty.uploadPhoto, formData);
    const body = res?.data;
    const saved = unwrap(res);
    if (
      [body, saved].some(
        (r) =>
          (r?.status ?? r?.Status) === false ||
          (r?.success ?? r?.Success) === false
      )
    ) {
      throw new Error(body?.message || body?.Message || 'Photo upload failed.');
    }

    const savedPath =
      saved?.photoPath ??
      saved?.PhotoPath ??
      saved?.photoUrl ??
      saved?.PhotoUrl ??
      saved?.profilePhoto ??
      saved?.ProfilePhoto ??
      '';

    if (!savedPath) {
      // Double-check whether the server actually persisted the photo bytes before reporting success.
      const verifiedUrl = await staffHrService.fetchStaffPhotoBlobUrl(staffId, '', file);
      if (!verifiedUrl) {
        throw new Error('The server did not confirm saving the profile photo. Please try again.');
      }
      return { ...(typeof saved === 'object' ? saved : {}), verifiedBlobUrl: verifiedUrl };
    }

    return saved;
  },

  removeMyPhoto: async (staffId) => {
    if (!staffId) {
      throw new Error('Staff profile ID is required to remove the profile photo.');
    }
    try {
      const delRes = await apiClient.delete(apiEndpoints.faculty.getPhoto(staffId), { skipErrorLog: true });
      const body = delRes?.data;
      if ((body?.success ?? body?.Success ?? body?.status ?? body?.Status) !== false) {
        return { deletedOnServer: true };
      }
    } catch (err) {
      const st = err?.response?.status;
      if (st === 401 || st === 403) {
        throw err;
      }
    }

    try {
      const draftRes = await apiClient.post(
        apiEndpoints.faculty.saveProfileDraft(staffId),
        {
          sectionName: 'Personal',
          personal: {
            photoPath: '',
            photoUrl: '',
            profilePhoto: '',
            removePhoto: true,
          },
        },
        { skipErrorLog: true }
      );
      const body = draftRes?.data;
      if ((body?.status ?? body?.Status ?? body?.success ?? body?.Success) !== false) {
        return { deletedOnServer: true };
      }
    } catch (err) {
      const st = err?.response?.status;
      if (st === 401 || st === 403) {
        throw err;
      }
    }

    return { deletedOnServer: false };
  },

  fetchStaffSettings: async () => {
    const res = await apiClient.get(apiEndpoints.faculty.settings, { skipErrorLog: true });
    return unwrap(res) || {};
  },

  updateStaffPreferences: async (payload) => {
    const res = await apiClient.put(apiEndpoints.faculty.updatePreferences, payload);
    return unwrap(res);
  },

  changeMyPassword: async (payload) => {
    try {
      const res = await authChangePassword(payload);
      return unwrap(res);
    } catch (err) {
      if (err?.response?.status === 404 || err?.response?.status === 405) {
        const res = await apiClient.post(apiEndpoints.faculty.changePassword, {
          currentPassword: payload.currentPassword || payload.oldPassword,
          newPassword: payload.newPassword,
          confirmPassword: payload.confirmPassword || payload.confirmNewPassword,
        });
        return unwrap(res);
      }
      throw err;
    }
  },

  // ── Attendance ───────────────────────────────────────────────────────────
  getTimingConfig: async () => {
    const configs = await attendanceTimingApi.getConfigs();
    if (!Array.isArray(configs) || configs.length === 0) return null;
    return (
      configs.find((c) => c.staffType === 2 || /non.?teaching/i.test(String(c.staffType || ''))) ||
      configs[0]
    );
  },

  getMyTodayAttendance: async () => {
    const res = await attendanceService.getMyTodayStatus();
    return unwrap(res) || {};
  },

  punchIn: async (remarks = 'Canteen Staff Self Check-In via Web Portal') => {
    const res = await attendanceService.punchIn({
      verificationMethod: 3,
      deviceId: 'Web Portal',
      remarks,
    });
    return {
      raw: res,
      data: unwrap(res) || {},
      message: res?.message || res?.Message || 'Checked in successfully.',
    };
  },

  punchOut: async (remarks = 'Canteen Staff Self Check-Out via Web Portal') => {
    const res = await attendanceService.punchOut({
      verificationMethod: 3,
      deviceId: 'Web Portal',
      remarks,
    });
    return {
      raw: res,
      data: unwrap(res) || {},
      message: res?.message || res?.Message || 'Checked out successfully.',
    };
  },

  getMyAttendanceHistory: async (period = 'week') => {
    const res = await attendanceService.getMyAttendanceHistory(period);
    const data = unwrap(res) || {};
    return {
      logs: Array.isArray(data.logs || data.Logs) ? (data.logs || data.Logs) : [],
      metrics: data.metrics || data.Metrics || {},
    };
  },

  submitAttendanceRegularization: async (payload) => {
    const res = await attendanceService.submitRegularization(payload);
    return {
      data: unwrap(res),
      message: res?.message || res?.Message || 'Regularization request submitted.',
    };
  },

  // ── Leave Management ─────────────────────────────────────────────────────
  getLeaveCategories: async () => {
    const res = await apiClient.get(apiEndpoints.leaveCategories.getAll);
    return extractArray(res, ['categories', 'items', 'data']);
  },

  getLeaveCategorySummary: async () => {
    const res = await apiClient.get(apiEndpoints.leaveCategories.getSummary);
    return unwrap(res);
  },

  getMyLeaveHistory: async () => {
    const res = await attendanceService.getMyLeaveHistory();
    const data = unwrap(res) || {};
    const rawHistory = Array.isArray(data.history || data.History)
      ? (data.history || data.History)
      : Array.isArray(data)
      ? data
      : [];
    return {
      history: rawHistory.map(normalizeLeaveRecord),
      balance: data.balance || data.Balance || null,
    };
  },

  createCustomLeaveCategory: async (payload) => {
    const res = await apiClient.post(apiEndpoints.leaveCategories.create, payload);
    return unwrap(res);
  },

  applyLeave: async (payload) => {
    const res = await attendanceService.createLeaveRequest(payload);
    return {
      data: unwrap(res),
      message: res?.message || res?.Message || 'Leave application submitted successfully.',
    };
  },

  cancelLeave: async (leaveRequestId, reason = 'Cancelled by employee') => {
    const res = await attendanceService.actionLeaveRequest(leaveRequestId, {
      status: 'Cancelled',
      rejectionReason: reason,
    });
    return unwrap(res);
  },

  // ── Reimbursement ────────────────────────────────────────────────────────
  getMyReimbursements: async (params = {}) => {
    const res = await apiGetMyClaims(params);
    const rows = extractArray(res, ['claims', 'items', 'records']);
    return rows.map(normalizeClaim).filter(Boolean);
  },

  submitReimbursement: async (payload, proofFile = null) => {
    const res = await submitReimbursementClaim(payload);
    const created = unwrap(res) || {};
    const claimId = created.id ?? created.Id ?? created.claimId ?? created.ClaimId;
    if (proofFile && claimId) {
      await apiUploadProof(claimId, proofFile);
    }
    return created;
  },

  // ── Holidays ─────────────────────────────────────────────────────────────
  getApplicableHolidays: async ({ campusId, academicYearId } = {}) => {
    clearHolidayCache();
    const records = new Map();
    let page = 1;
    while (page <= 10) {
      const response = await holidayApi.getHolidays({
        ...(campusId ? { campusId } : {}),
        ...(academicYearId ? { academicYearId } : {}),
        page,
        pageSize: 100,
      });
      if (!response) {
        throw new Error('Unable to load holidays from server.');
      }
      const list = Array.isArray(response?.data)
        ? response.data
        : Array.isArray(response)
        ? response
        : [];
      const before = records.size;
      for (const h of list) {
        const id = h.id ?? h.Id ?? `${h.holidayName || h.name}_${h.startDate || h.holidayDate}`;
        records.set(String(id), h);
      }
      const totalPages = Number(response?.totalPages ?? 1);
      if (page >= totalPages || records.size === before) break;
      page += 1;
    }

    return Array.from(records.values()).filter((h) => {
      const hCampus = h.campusId ?? h.CampusId;
      if (campusId && hCampus != null && String(hCampus) !== String(campusId)) {
        return false;
      }
      const audience = String(h.appliesTo ?? h.AppliesTo ?? '').trim().toLowerCase();
      if (!audience) return true;
      return (
        audience.includes('all') ||
        audience.includes('staff') ||
        audience.includes('non-teaching') ||
        audience.includes('canteen') ||
        audience.includes('employee')
      );
    });
  },
};

export default staffHrService;
