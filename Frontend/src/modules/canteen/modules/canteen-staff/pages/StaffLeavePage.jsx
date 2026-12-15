import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CalendarOff,
  Calendar,
  Plus,
  RefreshCw,
  AlertCircle,
  Send,
} from 'lucide-react';
import { useAuth } from '../../../app/providers/AuthProvider';
import { useToast } from '../../../app/providers/ToastProvider';
import { useStaffOutlet } from '../hooks/useStaffOutlet';
import { getAuthToken } from '@/modules/auth/authStorage.js';
import { useAcademicContext } from '@/context/AcademicContext.jsx';
import { useCampusContext } from '@/context/CampusContext.jsx';
import useLiveModuleSync from '@/hooks/useLiveModuleSync.js';
import notificationHubService from '@/services/notificationHubService.js';
import { PageHeader } from '../../../components/common/PageHeader';
import { StatCard } from '../../../components/common/StatCard';
import { Card } from '../../../components/common/Card';
import { Button } from '../../../components/common/Button';
import { StatusBadge } from '../../../components/common/StatusBadge';
import { EmptyState } from '../../../components/common/EmptyState';
import { SearchInput } from '../../../components/common/SearchInput';
import { Modal } from '../../../components/modals/Modal';
import { staffHrService } from '../services/staffHrService';
import { useEffectivePermissions } from '@/modules/admin/AdminRolesPermissions/useEffectivePermissions.js';
import { ACTIONS } from '@/modules/admin/AdminRolesPermissions/rolesPermissions.constants.js';
import styles from '../styles/staff.module.css';

const STATUS_TABS = ['All', 'Pending', 'Approved', 'Rejected', 'Cancelled'];

const toDateKey = (val) => {
  if (!val) return '';
  const str = String(val).trim();
  const isoMatch = str.match(/^(\d{4}-\d{2}-\d{2})/);
  if (isoMatch) return isoMatch[1];
  const d = new Date(str);
  if (Number.isNaN(d.getTime())) return '';
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

const formatDate = (val) => {
  if (!val) return '—';
  const dateKey = toDateKey(val);
  if (dateKey) {
    const d = new Date(`${dateKey}T00:00:00`);
    if (!Number.isNaN(d.getTime())) {
      return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
    }
  }
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return String(val);
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
};

const decodeJwtClaims = () => {
  try {
    const token = getAuthToken();
    if (!token) return null;
    const parts = token.split('.');
    if (parts.length < 2) return null;
    return JSON.parse(atob(parts[1].replace(/-/g, '+').replace(/_/g, '/')));
  } catch {
    return null;
  }
};

const toIsoDateKey = (d) => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

const getLeaveTypeLabel = (l) => {
  if (l.leaveCategoryName) return l.leaveCategoryName;
  const raw = String(l.leaveType || '').trim();
  if (!raw) return 'Leave';
  return /leave$/i.test(raw) ? raw : `${raw} Leave`;
};

const mapCategoryToEnum = (category) => {
  const code = String(category?.categoryCode || '').trim().toUpperCase();
  const name = String(category?.categoryName || '').trim().toLowerCase();
  if (code === 'SL' || name.includes('sick') || name.includes('medical')) return 'Sick';
  if (code === 'EL' || name.includes('earned') || name.includes('privilege')) return 'Earned';
  if (code === 'ML' || name.includes('maternity') || name.includes('parental')) return 'Maternity';
  if (code === 'CL' || name.includes('casual')) return 'Casual';
  return 'Other';
};

export const StaffLeavePage = () => {
  const { user } = useAuth();
  const { activeOutletName } = useStaffOutlet();
  const { success, error: toastError } = useToast();
  const perms = useEffectivePermissions();
  const academicCtx = useAcademicContext?.() || {};
  const campusCtx = useCampusContext?.() || {};
  const canCreateLeaveCategory =
    perms.isSuperOrAdmin || perms.can('leave-types', ACTIONS.CREATE);

  const [profile, setProfile] = useState(null);
  const [categories, setCategories] = useState([]);
  const [holidays, setHolidays] = useState([]);
  const [leaveList, setLeaveList] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [statusTab, setStatusTab] = useState('All');
  const [searchQuery, setSearchQuery] = useState('');

  const [applyOpen, setApplyOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [cancellingId, setCancellingId] = useState(null);
  const [form, setForm] = useState({
    categoryId: '',
    customLeaveType: '',
    fromDate: '',
    toDate: '',
    reason: '',
  });

  const tokenClaims = useMemo(() => decodeJwtClaims(), []);

  const resolvedStaffId = useMemo(() => {
    const claimStaffId = Number(tokenClaims?.StaffId || tokenClaims?.staffId || tokenClaims?.staff_id || 0);
    const id = Number(
      profile?.staffId ||
      claimStaffId ||
      user?.staffId ||
      (user?.role !== 'Admin' ? user?.id : 0) ||
      0
    );
    return id > 0 ? id : null;
  }, [profile?.staffId, tokenClaims, user?.staffId, user?.id, user?.role]);

  const resolvedDepartmentId = useMemo(() => {
    const claimDeptId = Number(tokenClaims?.DepartmentId || tokenClaims?.departmentId || 0);
    return Number(profile?.departmentId || user?.departmentId || claimDeptId || 0);
  }, [profile?.departmentId, tokenClaims, user?.departmentId]);

  const resolvedCampusId = useMemo(() => {
    const claimCampusId = Number(tokenClaims?.CampusId || tokenClaims?.campusId || 0);
    const c = Number(
      profile?.campusId ||
      user?.campusId ||
      claimCampusId ||
      campusCtx?.selectedCampusId ||
      campusCtx?.selectedCampus?.campusId ||
      campusCtx?.selectedCampus?.id ||
      0
    );
    return c > 0 ? c : undefined;
  }, [
    profile?.campusId,
    tokenClaims,
    user?.campusId,
    campusCtx?.selectedCampusId,
    campusCtx?.selectedCampus?.campusId,
    campusCtx?.selectedCampus?.id
  ]);

  const resolvedAcademicYearId = useMemo(() => {
    const y = Number(academicCtx?.selectedAcademicYearId || user?.academicYearId || 0);
    return y > 0 ? y : undefined;
  }, [academicCtx?.selectedAcademicYearId, user?.academicYearId]);

  const loadLeaveData = useCallback(async ({ silent = false } = {}) => {
    if (!silent) {
      setLoading(true);
    }
    setError('');
    try {
      const [profRes, catRes, histRes, holRes] = await Promise.allSettled([
        staffHrService.fetchMyProfile(),
        staffHrService.getLeaveCategories(),
        staffHrService.getMyLeaveHistory(),
        staffHrService.getApplicableHolidays({ campusId: resolvedCampusId }),
      ]);

      if (profRes.status === 'fulfilled' && profRes.value) {
        setProfile(profRes.value);
      }

      if (catRes.status === 'fulfilled' && Array.isArray(catRes.value)) {
        const list = catRes.value;
        setCategories(list);
        setForm((prev) => ({
          ...prev,
          categoryId: prev.categoryId || String(list[0]?.leaveCategoryId ?? list[0]?.id ?? ''),
        }));
      }

      if (holRes.status === 'fulfilled' && Array.isArray(holRes.value)) {
        setHolidays(holRes.value);
      }

      if (histRes.status === 'fulfilled') {
        const sorted = [...(histRes.value?.history || [])].sort((a, b) => {
          const da = new Date(a.createdAt || a.startDate || 0).getTime();
          const db = new Date(b.createdAt || b.startDate || 0).getTime();
          return db - da;
        });
        setLeaveList(sorted);
      } else {
        setLeaveList([]);
        setError(staffHrService.getErrorMessage(histRes.reason, 'Failed to load leave records.'));
      }
    } catch (err) {
      setError(staffHrService.getErrorMessage(err, 'Failed to load leave records.'));
    } finally {
      if (!silent) {
        setLoading(false);
      }
    }
  }, [resolvedCampusId]);

  useEffect(() => {
    loadLeaveData();
  }, [loadLeaveData]);

  // Automatic real-time sync whenever Admin approves/rejects or staff attendance/leave changes
  useLiveModuleSync({
    moduleName: ['Leave', 'StaffAttendance', 'Attendance'],
    campusId: resolvedCampusId,
    debounceMs: 250,
    onRefresh: () => loadLeaveData({ silent: true }),
  });

  useEffect(() => {
    const refreshQuietly = () => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        loadLeaveData({ silent: true });
      }
    };

    const unsubNotif = notificationHubService.subscribe((notif) => {
      const cat = String(notif?.category || notif?.entityType || '').toLowerCase();
      const text = `${notif?.title || ''} ${notif?.message || ''}`.toLowerCase();
      if (cat.includes('leave') || text.includes('leave')) {
        loadLeaveData({ silent: true });
      }
    });

    window.addEventListener('focus', refreshQuietly);
    document.addEventListener('visibilitychange', refreshQuietly);
    return () => {
      unsubNotif?.();
      window.removeEventListener('focus', refreshQuietly);
      document.removeEventListener('visibilitychange', refreshQuietly);
    };
  }, [loadLeaveData]);

  const holidayDateSet = useMemo(() => {
    const set = new Set();
    holidays.forEach((h) => {
      const start = String(h.startDate || h.holidayDate || '').slice(0, 10);
      const end = String(h.endDate || start).slice(0, 10);
      if (!start) return;
      const cur = new Date(`${start}T00:00:00`);
      const last = new Date(`${end}T00:00:00`);
      if (Number.isNaN(cur.getTime()) || Number.isNaN(last.getTime())) return;
      while (cur <= last) {
        set.add(toIsoDateKey(cur));
        cur.setDate(cur.getDate() + 1);
      }
    });
    return set;
  }, [holidays]);

  const previewWorkingDays = useMemo(() => {
    if (!form.fromDate || !form.toDate) return 0;
    const start = new Date(`${form.fromDate}T00:00:00`);
    const end = new Date(`${form.toDate}T00:00:00`);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end < start) return 0;
    let count = 0;
    const cur = new Date(start);
    while (cur <= end) {
      if (cur.getDay() !== 0 && !holidayDateSet.has(toIsoDateKey(cur))) {
        count += 1;
      }
      cur.setDate(cur.getDate() + 1);
    }
    return count;
  }, [form.fromDate, form.toDate, holidayDateSet]);

  const categoryBalances = useMemo(() => {
    return categories.map((cat) => {
      const catId = cat.leaveCategoryId ?? cat.id;
      const name = cat.categoryName || 'Leave';
      const quota = Number(cat.annualQuota) || 0;
      const used = leaveList
        .filter((l) => {
          if (String(l.status || '').toLowerCase() !== 'approved') return false;
          if (catId && String(l.leaveCategoryId) === String(catId)) return true;
          return (
            String(l.leaveCategoryName || '').toLowerCase() === name.toLowerCase() ||
            String(l.leaveType || '').toLowerCase() === mapCategoryToEnum(cat).toLowerCase()
          );
        })
        .reduce((sum, l) => sum + (Number(l.totalDays) || 0), 0);
      return {
        id: catId || name,
        name,
        code: cat.categoryCode || '',
        quota,
        used,
        remaining: Math.max(0, quota - used),
      };
    });
  }, [categories, leaveList]);

  const filteredLeaves = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return leaveList.filter((l) => {
      const st = String(l.status || 'Pending').toLowerCase();
      if (statusTab !== 'All' && st !== statusTab.toLowerCase()) return false;
      if (q) {
        const hay = [
          getLeaveTypeLabel(l),
          l.reason,
          l.status,
          formatDate(l.startDate),
          formatDate(l.endDate),
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [leaveList, statusTab, searchQuery]);

  const handleApplyLeave = async (e) => {
    e.preventDefault();
    if (submitting) return;
    if (!form.fromDate || !form.toDate || !form.reason.trim()) {
      toastError('Incomplete Form', 'Please fill in Leave Type, From Date, To Date, and Reason.');
      return;
    }
    if (new Date(form.toDate) < new Date(form.fromDate)) {
      toastError('Invalid Dates', 'To Date cannot be earlier than From Date.');
      return;
    }
    if (previewWorkingDays <= 0) {
      toastError('Zero Working Days', 'Selected date range has 0 working days (Sundays and holidays excluded).');
      return;
    }

    const overlappingLeave = leaveList.find((existing) => {
      const st = String(existing.status || '').toLowerCase();
      if (st !== 'pending' && st !== 'approved') return false;
      const exStart = toDateKey(existing.startDate);
      const exEnd = toDateKey(existing.endDate || existing.startDate);
      if (!exStart || !exEnd) return false;
      return form.fromDate <= exEnd && form.toDate >= exStart;
    });
    if (overlappingLeave) {
      toastError(
        'Overlapping Leave Request',
        `You already have a ${overlappingLeave.status} request covering ${formatDate(overlappingLeave.startDate)} – ${formatDate(overlappingLeave.endDate)}.`
      );
      return;
    }

    setSubmitting(true);
    try {
      let targetCategoryId = form.categoryId;
      let targetLeaveType = 'Casual';
      let finalReason = form.reason.trim();

      if (String(form.categoryId) === 'OTHERS') {
        const customName = form.customLeaveType.trim();
        if (!customName) {
          toastError('Custom Leave Type', 'Please specify the custom leave type name.');
          setSubmitting(false);
          return;
        }
        const existing = categories.find(
          (c) => String(c.categoryName || '').trim().toLowerCase() === customName.toLowerCase()
        );
        if (existing) {
          targetCategoryId = existing.leaveCategoryId ?? existing.id;
          targetLeaveType = mapCategoryToEnum(existing);
        } else {
          const fallbackOther = categories.find((c) => {
            const name = String(c.categoryName || '').trim().toLowerCase();
            const code = String(c.categoryCode || '').trim().toUpperCase();
            return name === 'other' || name === 'others' || name.includes('other') || code === 'OTH';
          });
          targetCategoryId = fallbackOther?.leaveCategoryId ?? fallbackOther?.id ?? '';
          targetLeaveType = 'Other';

          if (canCreateLeaveCategory) {
            try {
              const code =
                customName
                  .replace(/[^a-zA-Z0-9]/g, '')
                  .substring(0, 4)
                  .toUpperCase() || 'LV';
              const created = await staffHrService.createCustomLeaveCategory({
                categoryName: customName,
                categoryCode: code,
                annualQuota: 10,
                applicableStaffType: 'All Staff',
                allowCarryForward: false,
                requiresProof: false,
                description: `Custom leave type: ${customName}`,
                displayOrder: categories.length + 1,
              });
              if (created?.leaveCategoryId ?? created?.id) {
                targetCategoryId = created.leaveCategoryId ?? created.id;
              }
            } catch (catErr) {
              const status = Number(catErr?.response?.status ?? catErr?.status);
              if (status !== 403 && status !== 404) {
                throw catErr;
              }
            }
          }

          if (!finalReason.toLowerCase().includes(customName.toLowerCase())) {
            finalReason = `[${customName}] ${finalReason}`;
          }
        }
      } else {
        const matched = categories.find(
          (c) => String(c.leaveCategoryId ?? c.id) === String(form.categoryId)
        );
        targetLeaveType = mapCategoryToEnum(matched);
        targetCategoryId = matched?.leaveCategoryId ?? matched?.id ?? form.categoryId;
      }

      const payload = {
        ...(resolvedStaffId ? { staffId: resolvedStaffId } : {}),
        leaveType: targetLeaveType,
        ...(Number(targetCategoryId) > 0 ? { leaveCategoryId: Number(targetCategoryId) } : {}),
        ...(String(form.categoryId) === 'OTHERS' && form.customLeaveType.trim()
          ? { customLeaveType: form.customLeaveType.trim() }
          : {}),
        startDate: new Date(`${form.fromDate}T00:00:00.000Z`).toISOString(),
        endDate: new Date(`${form.toDate}T00:00:00.000Z`).toISOString(),
        reason: finalReason,
        ...(resolvedDepartmentId ? { departmentId: resolvedDepartmentId } : {}),
        ...(resolvedCampusId ? { campusId: resolvedCampusId } : {}),
        ...(resolvedAcademicYearId ? { academicYearId: resolvedAcademicYearId } : {}),
      };

      const res = await staffHrService.applyLeave(payload);
      success('Leave Applied', res.message);
      setApplyOpen(false);
      setForm({
        categoryId: String(categories[0]?.leaveCategoryId ?? categories[0]?.id ?? ''),
        customLeaveType: '',
        fromDate: '',
        toDate: '',
        reason: '',
      });
      await loadLeaveData();
    } catch (err) {
      toastError('Leave Application Failed', staffHrService.getErrorMessage(err, 'Could not submit leave request.'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancelLeave = async (leave) => {
    const id = leave.staffLeaveRequestId ?? leave.id;
    if (!id || cancellingId) return;
    setCancellingId(id);
    try {
      await staffHrService.cancelLeave(id);
      success('Leave Cancelled', 'Leave application cancelled successfully.');
      await loadLeaveData();
    } catch (err) {
      toastError('Cancel Failed', staffHrService.getErrorMessage(err, 'Unable to cancel leave request.'));
    } finally {
      setCancellingId(null);
    }
  };

  return (
    <div className={styles.leavePage}>
      <PageHeader
        title="Leave Management"
        description="Apply for casual, sick, or earned leave and track approval status."
        actions={
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <Button variant="secondary" size="sm" icon={RefreshCw} loading={loading} onClick={loadLeaveData}>
              Refresh
            </Button>
            <Button variant="primary" size="sm" icon={Plus} onClick={() => setApplyOpen(true)}>
              Apply Leave
            </Button>
          </div>
        }
      />

      <section className={styles.leaveCategoryGrid} aria-label="Leave balance by category">
        {categoryBalances.map((balance) => (
          <StatCard key={balance.id} compact title={`${balance.name}${balance.code ? ` (${balance.code})` : ''}`}
            value={`${balance.used} / ${balance.quota} Days`} icon={Calendar} />
        ))}
      </section>
      <p className={styles.leaveQuotaNote}>Values show approved days used / applicable category policy quota, not a verified individual employee allocation.</p>
      {/* Leave History */}
      <Card
        title="Leave Applications History"
        subtitle={`${filteredLeaves.length} application(s)`}
        actions={
          <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
            {STATUS_TABS.map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setStatusTab(tab)}
                style={{
                  padding: '5px 11px',
                  borderRadius: 'var(--border-radius-md)',
                  fontSize: '12px',
                  fontWeight: 600,
                  border: '1px solid var(--border-color)',
                  backgroundColor: statusTab === tab ? 'var(--color-primary)' : 'var(--bg-surface)',
                  color: statusTab === tab ? '#ffffff' : 'var(--text-secondary)',
                  cursor: 'pointer',
                }}
              >
                {tab}
              </button>
            ))}
          </div>
        }
      >
        <div style={{ marginBottom: '14px', maxWidth: '360px' }}>
          <SearchInput
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search leave type, date, or reason..."
          />
        </div>

        {loading ? (
          <div style={{ padding: '32px 0', textAlign: 'center', color: 'var(--text-muted)' }}>
            Loading leave applications...
          </div>
        ) : error ? (
          <div style={{
            padding: '16px',
            borderRadius: 'var(--border-radius-md)',
            backgroundColor: 'var(--color-danger-bg)',
            border: '1px solid var(--color-danger-border)',
            color: 'var(--color-danger-text)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px',
          }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', fontSize: '13px' }}>
              <AlertCircle size={16} /> {error}
            </span>
            <Button size="sm" variant="secondary" onClick={loadLeaveData}>
              Retry
            </Button>
          </div>
        ) : filteredLeaves.length === 0 ? (
          <EmptyState
            icon={CalendarOff}
            title="No leave applications found"
            description="Apply for leave using the button above to submit your request for approval."
            action={
              <Button variant="primary" size="sm" icon={Plus} onClick={() => setApplyOpen(true)}>
                Apply Leave
              </Button>
            }
          />
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px' }}>
              <thead>
                <tr style={{ borderBottom: '1px solid var(--border-color)', textAlign: 'left', color: 'var(--text-muted)' }}>
                  <th style={{ padding: '10px 12px', fontWeight: 600 }}>Leave Type</th>
                  <th style={{ padding: '10px 12px', fontWeight: 600 }}>Submitted</th>
                  <th style={{ padding: '10px 12px', fontWeight: 600 }}>From</th>
                  <th style={{ padding: '10px 12px', fontWeight: 600 }}>To</th>
                  <th style={{ padding: '10px 12px', fontWeight: 600 }}>Days</th>
                  <th style={{ padding: '10px 12px', fontWeight: 600 }}>Reason</th>
                  <th style={{ padding: '10px 12px', fontWeight: 600 }}>Status</th>
                  <th style={{ padding: '10px 12px', fontWeight: 600 }}>Admin Remark</th>
                  <th style={{ padding: '10px 12px', fontWeight: 600 }}>Action</th>
                </tr>
              </thead>
              <tbody>
                {filteredLeaves.map((leave, idx) => {
                  const lid = leave.staffLeaveRequestId ?? leave.id ?? idx;
                  const isPending = String(leave.status || '').toLowerCase() === 'pending';
                  const adminRemark = leave.rejectionReason || leave.adminRemark || '';
                  return (
                    <tr key={lid} style={{ borderBottom: '1px solid var(--border-color-subtle)' }}>
                      <td style={{ padding: '12px', fontWeight: 600, color: 'var(--text-primary)' }}>
                        {getLeaveTypeLabel(leave)}
                      </td>
                      <td style={{ padding: '12px', color: 'var(--text-secondary)', whiteSpace: 'nowrap' }}>
                        {leave.createdAt ? formatDate(leave.createdAt) : '—'}
                      </td>
                      <td style={{ padding: '12px', color: 'var(--text-secondary)', whiteSpace: 'nowrap' }}>{formatDate(leave.startDate)}</td>
                      <td style={{ padding: '12px', color: 'var(--text-secondary)', whiteSpace: 'nowrap' }}>{formatDate(leave.endDate)}</td>
                      <td style={{ padding: '12px', fontWeight: 600, color: 'var(--text-primary)' }}>
                        {leave.totalDays ?? '—'}
                      </td>
                      <td style={{ padding: '12px', color: 'var(--text-secondary)', maxWidth: '240px' }}>
                        {leave.reason || '—'}
                      </td>
                      <td style={{ padding: '12px' }}>
                        <StatusBadge status={leave.status || 'Pending'} size="sm" />
                      </td>
                      <td style={{ padding: '12px', color: adminRemark ? 'var(--color-danger-text)' : 'var(--text-muted)', maxWidth: '220px' }}>
                        {adminRemark || '—'}
                      </td>
                      <td style={{ padding: '12px' }}>
                        {isPending ? (
                          <Button
                            size="sm"
                            variant="danger"
                            loading={cancellingId === lid}
                            onClick={() => handleCancelLeave(leave)}
                          >
                            Cancel
                          </Button>
                        ) : (
                          <span style={{ color: 'var(--text-muted)' }}>—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Apply Leave Modal */}
      <Modal
        isOpen={applyOpen}
        onClose={() => !submitting && setApplyOpen(false)}
        title="Apply for Leave"
        subtitle="Submitted requests follow your campus leave approval workflow"
        respectNavbar
      >
        <form onSubmit={handleApplyLeave} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          <div>
            <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 600, marginBottom: '6px' }}>
              Leave Type *
            </label>
            <select
              value={form.categoryId}
              onChange={(e) => setForm((p) => ({ ...p, categoryId: e.target.value }))}
              style={{ width: '100%', padding: '9px 12px' }}
              required
            >
              {categories.length === 0 ? (
                <option value="" disabled>No leave categories configured</option>
              ) : (
                categories.map((cat) => (
                  <option key={cat.leaveCategoryId ?? cat.id} value={String(cat.leaveCategoryId ?? cat.id)}>
                    {cat.categoryName} {cat.annualQuota ? `(${cat.annualQuota} days/yr)` : ''}
                  </option>
                ))
              )}
              <option value="OTHERS">Others (Custom)</option>
            </select>
          </div>

          {String(form.categoryId) === 'OTHERS' && (
            <div>
              <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 600, marginBottom: '6px' }}>
                Custom Leave Type *
              </label>
              <input
                type="text"
                required
                value={form.customLeaveType}
                onChange={(e) => setForm((p) => ({ ...p, customLeaveType: e.target.value }))}
                placeholder="e.g., Compensatory Off"
                style={{ width: '100%', padding: '9px 12px' }}
              />
            </div>
          )}

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
            <div>
              <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 600, marginBottom: '6px' }}>
                From Date *
              </label>
              <input
                type="date"
                required
                value={form.fromDate}
                onChange={(e) => setForm((p) => ({ ...p, fromDate: e.target.value }))}
                style={{ width: '100%', padding: '8px 10px' }}
              />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 600, marginBottom: '6px' }}>
                To Date *
              </label>
              <input
                type="date"
                required
                min={form.fromDate || undefined}
                value={form.toDate}
                onChange={(e) => setForm((p) => ({ ...p, toDate: e.target.value }))}
                style={{ width: '100%', padding: '8px 10px' }}
              />
            </div>
          </div>

          {form.fromDate && form.toDate && (
            <div style={{
              padding: '10px 12px',
              borderRadius: 'var(--border-radius-md)',
              backgroundColor: 'var(--color-info-bg)',
              color: 'var(--color-info-text)',
              fontSize: '12.5px',
              fontWeight: 600,
            }}>
              Effective Working Days: {previewWorkingDays} day(s) (Sundays and holidays excluded)
            </div>
          )}

          <div>
            <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 600, marginBottom: '6px' }}>
              Reason for Leave *
            </label>
            <textarea
              rows={3}
              required
              value={form.reason}
              onChange={(e) => setForm((p) => ({ ...p, reason: e.target.value }))}
              placeholder="Provide reason for leave..."
              style={{ width: '100%', padding: '9px 12px' }}
            />
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
            <Button variant="secondary" onClick={() => setApplyOpen(false)} disabled={submitting}>
              Cancel
            </Button>
            <Button type="submit" icon={Send} loading={submitting}>
              Submit Leave Request
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

export default StaffLeavePage;
