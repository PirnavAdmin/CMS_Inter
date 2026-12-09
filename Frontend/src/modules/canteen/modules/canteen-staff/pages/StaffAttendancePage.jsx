import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Clock,
  LogIn,
  LogOut,
  Calendar,
  CheckCircle2,
  UserX,
  AlertCircle,
  RefreshCw,
  Download,
  Send,
} from 'lucide-react';
import { useAuth } from '../../../app/providers/AuthProvider';
import { useToast } from '../../../app/providers/ToastProvider';
import { useStaffOutlet } from '../hooks/useStaffOutlet';
import { PageHeader } from '../../../components/common/PageHeader';
import { StatCard } from '../../../components/common/StatCard';
import { Card } from '../../../components/common/Card';
import { Button } from '../../../components/common/Button';
import { StatusBadge } from '../../../components/common/StatusBadge';
import { EmptyState } from '../../../components/common/EmptyState';
import { SearchInput } from '../../../components/common/SearchInput';
import { Modal } from '../../../components/modals/Modal';
import { staffHrService } from '../services/staffHrService';

const PERIOD_OPTIONS = [
  { value: 'week', label: 'This Week' },
  { value: 'last_week', label: 'Last Week' },
  { value: 'month', label: 'This Month' },
  { value: 'last_month', label: 'Last Month' },
];

const STATUS_FILTER_OPTIONS = ['All', 'Present', 'Late', 'Absent', 'On Leave', 'Holiday'];

const parseTimeToMinutes = (timeStr) => {
  if (!timeStr || timeStr === '--') return null;
  const cleaned = String(timeStr).replace(/[\u202F\u00A0]/g, ' ').trim();
  const match = cleaned.match(/^(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM)?$/i);
  if (!match) return null;
  let hours = parseInt(match[1], 10);
  const minutes = parseInt(match[2], 10);
  const ampm = match[3]?.toUpperCase();
  if (ampm === 'PM' && hours < 12) hours += 12;
  if (ampm === 'AM' && hours === 12) hours = 0;
  return hours * 60 + minutes;
};

const toInputTime = (value) => {
  if (!value || value === '--') return '';
  const match = String(value)
    .replace(/[\u202F\u00A0]/g, ' ')
    .trim()
    .match(/^(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM)?$/i);
  if (!match) return '';
  let h = parseInt(match[1], 10);
  const m = match[2];
  const ampm = match[3]?.toUpperCase();
  if (ampm === 'PM' && h < 12) h += 12;
  if (ampm === 'AM' && h === 12) h = 0;
  return `${String(h).padStart(2, '0')}:${m}`;
};

const calcDuration = (inTime, outTime) => {
  const inMins = parseTimeToMinutes(inTime);
  if (inMins === null) return '--';
  const outMins =
    outTime && outTime !== '--'
      ? parseTimeToMinutes(outTime)
      : (() => {
          const now = new Date();
          return now.getHours() * 60 + now.getMinutes();
        })();
  if (outMins === null || outMins < inMins) return '--';
  const diff = outMins - inMins;
  return `${Math.floor(diff / 60)}h ${diff % 60}m`;
};

const escapeCsv = (val) => {
  const s = String(val ?? '');
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export const StaffAttendancePage = () => {
  const { user } = useAuth();
  const { activeOutletName } = useStaffOutlet();
  const { success, error: toastError } = useToast();

  const [period, setPeriod] = useState('week');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');

  const [timingConfig, setTimingConfig] = useState(null);
  const [todayRaw, setTodayRaw] = useState(null);
  const [monthlyMetrics, setMonthlyMetrics] = useState(null);
  const [historyLogs, setHistoryLogs] = useState([]);
  const [historyMetrics, setHistoryMetrics] = useState({});

  const [loadingToday, setLoadingToday] = useState(true);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [todayError, setTodayError] = useState('');
  const [historyError, setHistoryError] = useState('');
  const [actionBusy, setActionBusy] = useState(false);

  const [regModal, setRegModal] = useState(null);
  const [regForm, setRegForm] = useState({
    requestType: 'Late Attendance',
    requestedInTime: '',
    requestedOutTime: '',
    reason: '',
  });
  const [regSubmitting, setRegSubmitting] = useState(false);

  const historySeqRef = useRef(0);

  const fetchTodayAndConfig = useCallback(async () => {
    setLoadingToday(true);
    setTodayError('');
    try {
      const [todayRes, cfgRes] = await Promise.allSettled([
        staffHrService.getMyTodayAttendance(),
        staffHrService.getTimingConfig(),
      ]);
      if (cfgRes.status === 'fulfilled' && cfgRes.value) {
        setTimingConfig(cfgRes.value);
      }
      if (todayRes.status === 'fulfilled') {
        setTodayRaw(todayRes.value || {});
      } else {
        setTodayError(staffHrService.getErrorMessage(todayRes.reason, 'Failed to load today attendance.'));
      }
    } catch (err) {
      setTodayError(staffHrService.getErrorMessage(err, 'Failed to load today attendance.'));
    } finally {
      setLoadingToday(false);
    }
  }, []);

  const fetchHistory = useCallback(async (targetPeriod = period) => {
    const seq = ++historySeqRef.current;
    setLoadingHistory(true);
    setHistoryError('');
    try {
      const res = await staffHrService.getMyAttendanceHistory(targetPeriod);
      if (historySeqRef.current !== seq) return;
      setHistoryLogs(res.logs || []);
      setHistoryMetrics(res.metrics || {});
      if (targetPeriod === 'month') {
        setMonthlyMetrics(res.metrics || {});
      }
    } catch (err) {
      if (historySeqRef.current !== seq) return;
      setHistoryLogs([]);
      setHistoryError(staffHrService.getErrorMessage(err, 'Unable to load attendance history.'));
    } finally {
      if (historySeqRef.current === seq) {
        setLoadingHistory(false);
      }
    }
  }, [period]);

  const fetchMonthlySummary = useCallback(async () => {
    try {
      const res = await staffHrService.getMyAttendanceHistory('month');
      if (res?.metrics) setMonthlyMetrics(res.metrics);
    } catch {
      // ignore background summary refresh errors
    }
  }, []);

  useEffect(() => {
    fetchTodayAndConfig();
    fetchMonthlySummary();
  }, [fetchTodayAndConfig, fetchMonthlySummary]);

  useEffect(() => {
    fetchHistory(period);
  }, [period, fetchHistory]);

  const today = useMemo(() => {
    const raw = todayRaw || {};
    const inTime = raw.inTime || raw.InTime || null;
    const outTime = raw.outTime || raw.OutTime || null;
    const isLate = Boolean(raw.isLate ?? raw.IsLate);
    const isMissedCheckout = Boolean(raw.isMissedCheckout ?? raw.IsMissedCheckout);
    const shiftStart = raw.shiftStartTime || raw.ShiftStartTime || timingConfig?.workStartTime || user?.shiftStartTime || '--';
    const shiftEnd = raw.shiftEndTime || raw.ShiftEndTime || timingConfig?.workEndTime || user?.shiftEndTime || '--';
    const shiftName =
      raw.shiftName ||
      raw.ShiftName ||
      user?.shift ||
      (shiftStart !== '--' && shiftEnd !== '--' ? `${shiftStart} – ${shiftEnd}` : 'Configured Shift');

    let statusKey = 'not_punched';
    if (outTime) statusKey = 'punched_out';
    else if (isMissedCheckout) statusKey = 'missed_checkout';
    else if (inTime) statusKey = 'punched_in';

    const statusLabel =
      raw.todayStatus ||
      raw.TodayStatus ||
      (inTime ? (isLate ? 'Late' : 'Present') : 'Not Punched In');

    return {
      statusKey,
      statusLabel,
      inTime,
      outTime,
      shiftName,
      shiftStart,
      shiftEnd,
      cutoffTime: raw.checkoutCutoffTime || raw.CheckoutCutoffTime || '--',
      workingHours: raw.shiftDuration || raw.ShiftDuration || (inTime ? calcDuration(inTime, outTime) : '--'),
      isLate,
      isMissedCheckout,
      markedByAdmin: Boolean(raw.markedByAdmin ?? raw.MarkedByAdmin),
      isCheckOutAllowed: raw.isCheckOutAllowed ?? raw.IsCheckOutAllowed ?? Boolean(inTime && !outTime),
      dateLabel:
        raw.dateFormatted ||
        raw.DateFormatted ||
        new Date().toLocaleDateString('en-IN', {
          weekday: 'short',
          day: '2-digit',
          month: 'short',
          year: 'numeric',
        }),
    };
  }, [todayRaw, timingConfig, user?.shift, user?.shiftStartTime, user?.shiftEndTime]);

  const handlePunchIn = async () => {
    if (actionBusy || today.statusKey !== 'not_punched') return;
    setActionBusy(true);
    try {
      const res = await staffHrService.punchIn();
      success('Checked In', res.message || 'Check-in recorded successfully.');
      await Promise.all([fetchTodayAndConfig(), fetchHistory(period), fetchMonthlySummary()]);
    } catch (err) {
      toastError('Check-In Failed', staffHrService.getErrorMessage(err, 'Unable to punch in.'));
    } finally {
      setActionBusy(false);
    }
  };

  const handlePunchOut = async () => {
    if (actionBusy || !today.inTime || today.outTime) return;
    setActionBusy(true);
    try {
      const res = await staffHrService.punchOut();
      success('Checked Out', res.message || 'Check-out recorded successfully.');
      await Promise.all([fetchTodayAndConfig(), fetchHistory(period), fetchMonthlySummary()]);
    } catch (err) {
      toastError('Check-Out Failed', staffHrService.getErrorMessage(err, 'Unable to punch out.'));
    } finally {
      setActionBusy(false);
    }
  };

  const openRegularizeModal = (row) => {
    setRegModal(row);
    setRegForm({
      requestType:
        row.status === 'Late'
          ? 'Late Attendance'
          : row.isMissedCheckout
          ? 'Missed Check-Out'
          : 'Attendance Correction',
      requestedInTime: toInputTime(row.inTime),
      requestedOutTime: toInputTime(row.outTime),
      reason: '',
    });
  };

  const handleRegularizeSubmit = async (e) => {
    e.preventDefault();
    if (!regModal || regSubmitting) return;
    if (!regForm.reason.trim()) {
      toastError('Missing Reason', 'Please describe the reason for regularization.');
      return;
    }
    setRegSubmitting(true);
    try {
      const res = await staffHrService.submitAttendanceRegularization({
        attendanceDate: regModal.rawDate || regModal.date,
        requestType: regForm.requestType,
        requestedInTime: regForm.requestedInTime || null,
        requestedOutTime: regForm.requestedOutTime || null,
        reason: regForm.reason.trim(),
      });
      success('Request Submitted', res.message);
      setRegModal(null);
      await fetchHistory(period);
    } catch (err) {
      toastError('Regularization Failed', staffHrService.getErrorMessage(err, 'Unable to submit regularization.'));
    } finally {
      setRegSubmitting(false);
    }
  };

  const normalizedLogs = useMemo(() => {
    return (historyLogs || []).map((row, idx) => {
      const inTime = row.inTime || row.InTime || '--';
      const outTime = row.outTime || row.OutTime || '--';
      const status = row.status || row.Status || '--';
      const hours = row.hours || row.Hours || (inTime !== '--' && outTime !== '--' ? calcDuration(inTime, outTime) : '--');
      const isMissedCheckout = Boolean(row.isMissedCheckout ?? row.IsMissedCheckout);
      const regState = row.regularizationState || row.RegularizationState || null;
      const canRegularize =
        row.canRegularize !== undefined || row.CanRegularize !== undefined
          ? Boolean(row.canRegularize ?? row.CanRegularize)
          : !regState && (status === 'Late' || status === 'Absent' || isMissedCheckout);

      return {
        id: row.id || row.Id || `${row.rawDate || row.date || idx}`,
        day: row.day || row.Day || '--',
        date: row.date || row.Date || '--',
        rawDate: row.rawDate || row.RawDate || '',
        shift: row.shift || row.Shift || '--',
        inTime,
        outTime,
        hours,
        device: row.device || row.Device || 'Web Portal',
        status,
        isMissedCheckout,
        regState,
        canRegularize,
        markedByAdmin: Boolean(row.markedByAdmin ?? row.MarkedByAdmin),
      };
    });
  }, [historyLogs]);

  const filteredLogs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return normalizedLogs.filter((row) => {
      if (statusFilter !== 'All' && row.status.toLowerCase() !== statusFilter.toLowerCase()) {
        return false;
      }
      if (q) {
        const hay = [row.date, row.day, row.status, row.shift, row.device].join(' ').toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [normalizedLogs, searchQuery, statusFilter]);

  const summary = monthlyMetrics || historyMetrics || {};
  const attendancePct =
    summary.attendancePercentage ?? summary.AttendancePercentage ?? 0;

  const handleExportReport = () => {
    if (filteredLogs.length === 0) {
      toastError('Nothing to Export', 'No attendance records available for the selected range.');
      return;
    }
    const headers = ['Date', 'Day', 'Shift', 'Check In', 'Check Out', 'Working Hours', 'Device', 'Status'];
    const lines = [
      headers.join(','),
      ...filteredLogs.map((r) =>
        [r.date, r.day, r.shift, r.inTime, r.outTime, r.hours, r.device, r.status]
          .map(escapeCsv)
          .join(',')
      ),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `canteen-staff-attendance-${period}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      <PageHeader
        title="My Attendance"
        description={`Biometric & web shift attendance for ${user?.fullName || user?.name || 'Canteen Staff'}${activeOutletName ? ` • ${activeOutletName}` : ''}.`}
        actions={
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <Button variant="secondary" size="sm" icon={Download} onClick={handleExportReport}>
              Export CSV
            </Button>
            <Button
              variant="secondary"
              size="sm"
              icon={RefreshCw}
              loading={loadingToday || loadingHistory}
              onClick={() => {
                fetchTodayAndConfig();
                fetchHistory(period);
                fetchMonthlySummary();
              }}
            >
              Refresh
            </Button>
          </div>
        }
      />

      {/* Monthly Summary KPIs */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: '14px' }}>
        <StatCard
          title="Working Days (Month)"
          value={summary.workingDays || summary.WorkingDays || '0 Days'}
          description={summary.workingDaysSub || summary.WorkingDaysSub || 'Current month'}
          icon={Calendar}
        />
        <StatCard
          title="Present Days"
          value={summary.presentDays || summary.PresentDays || '0 Days'}
          description={`${attendancePct}% attendance rate`}
          icon={CheckCircle2}
          color="var(--color-success)"
          bgColor="var(--color-success-bg)"
        />
        <StatCard
          title="Approved Leaves"
          value={summary.leaves || summary.Leaves || '0 Days'}
          description={summary.leavesSub || summary.LeavesSub || 'Approved leave days'}
          icon={Clock}
          color="var(--color-warning)"
          bgColor="var(--color-warning-bg)"
        />
        <StatCard
          title="Absent / LOP"
          value={summary.absentDays || summary.AbsentDays || '0 Days'}
          description={summary.absentDaysSub || summary.AbsentDaysSub || 'Monthly absences'}
          icon={UserX}
          color="var(--color-danger)"
          bgColor="var(--color-danger-bg)"
        />
      </div>

      {/* Today's Shift & Punch Controls */}
      <Card
        title="Today's Attendance & Shift"
        subtitle={`${today.dateLabel} • ${today.shiftName}`}
        actions={<StatusBadge status={today.statusLabel} />}
      >
        {loadingToday ? (
          <div style={{ padding: '24px 0', textAlign: 'center', color: 'var(--text-muted)' }}>
            Loading today&apos;s attendance record...
          </div>
        ) : todayError ? (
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
            flexWrap: 'wrap',
          }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', fontSize: '13px' }}>
              <AlertCircle size={16} /> {todayError}
            </span>
            <Button size="sm" variant="secondary" onClick={fetchTodayAndConfig}>
              Retry
            </Button>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '12px' }}>
              <div style={{ padding: '14px', borderRadius: 'var(--border-radius-md)', backgroundColor: 'var(--bg-app)', border: '1px solid var(--border-color)' }}>
                <div style={{ fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-muted)' }}>Check-In Time</div>
                <div style={{ fontSize: '18px', fontWeight: 700, marginTop: '4px', color: 'var(--text-primary)' }}>
                  {today.inTime || '--:--'}
                </div>
              </div>
              <div style={{ padding: '14px', borderRadius: 'var(--border-radius-md)', backgroundColor: 'var(--bg-app)', border: '1px solid var(--border-color)' }}>
                <div style={{ fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-muted)' }}>Check-Out Time</div>
                <div style={{ fontSize: '18px', fontWeight: 700, marginTop: '4px', color: 'var(--text-primary)' }}>
                  {today.outTime || '--:--'}
                </div>
              </div>
              <div style={{ padding: '14px', borderRadius: 'var(--border-radius-md)', backgroundColor: 'var(--bg-app)', border: '1px solid var(--border-color)' }}>
                <div style={{ fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-muted)' }}>Working Hours</div>
                <div style={{ fontSize: '18px', fontWeight: 700, marginTop: '4px', color: 'var(--text-primary)' }}>
                  {today.workingHours}
                </div>
              </div>
              <div style={{ padding: '14px', borderRadius: 'var(--border-radius-md)', backgroundColor: 'var(--bg-app)', border: '1px solid var(--border-color)' }}>
                <div style={{ fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-muted)' }}>Shift Window</div>
                <div style={{ fontSize: '14px', fontWeight: 600, marginTop: '6px', color: 'var(--text-primary)' }}>
                  {today.shiftStart} – {today.shiftEnd}
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' }}>
              <Button
                variant="primary"
                icon={LogIn}
                loading={actionBusy}
                disabled={today.statusKey !== 'not_punched' || today.markedByAdmin}
                onClick={handlePunchIn}
              >
                {today.inTime ? `Checked In (${today.inTime})` : 'Check In'}
              </Button>
              <Button
                variant="secondary"
                icon={LogOut}
                loading={actionBusy}
                disabled={!today.inTime || Boolean(today.outTime) || today.isCheckOutAllowed === false}
                onClick={handlePunchOut}
              >
                {today.outTime ? `Checked Out (${today.outTime})` : 'Check Out'}
              </Button>
              {today.markedByAdmin && (
                <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                  Marked by Administration
                </span>
              )}
            </div>
          </div>
        )}
      </Card>

      {/* Attendance History & Reports */}
      <Card
        title="Attendance History & Logs"
        subtitle={`Showing ${filteredLogs.length} record(s)`}
        actions={
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
            {PERIOD_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => setPeriod(opt.value)}
                style={{
                  padding: '6px 12px',
                  borderRadius: 'var(--border-radius-md)',
                  fontSize: '12.5px',
                  fontWeight: 600,
                  border: '1px solid var(--border-color)',
                  backgroundColor: period === opt.value ? 'var(--color-primary)' : 'var(--bg-surface)',
                  color: period === opt.value ? '#ffffff' : 'var(--text-secondary)',
                  cursor: 'pointer',
                }}
              >
                {opt.label}
              </button>
            ))}
          </div>
        }
      >
        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', marginBottom: '16px' }}>
          <div style={{ flex: '1 1 220px' }}>
            <SearchInput
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search date, day, shift, or status..."
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filter by attendance status"
            style={{ padding: '8px 12px', minWidth: '150px' }}
          >
            {STATUS_FILTER_OPTIONS.map((opt) => (
              <option key={opt} value={opt}>
                {opt === 'All' ? 'All Statuses' : opt}
              </option>
            ))}
          </select>
        </div>

        {loadingHistory ? (
          <div style={{ padding: '32px 0', textAlign: 'center', color: 'var(--text-muted)' }}>
            Loading attendance history...
          </div>
        ) : historyError ? (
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
            <span style={{ fontSize: '13px' }}>{historyError}</span>
            <Button size="sm" variant="secondary" onClick={() => fetchHistory(period)}>
              Retry
            </Button>
          </div>
        ) : filteredLogs.length === 0 ? (
          <EmptyState
            icon={Calendar}
            title="No attendance logs found"
            description="No attendance entries match the selected period and filters."
          />
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px' }}>
              <thead>
                <tr style={{ borderBottom: '1px solid var(--border-color)', textAlign: 'left', color: 'var(--text-muted)' }}>
                  <th style={{ padding: '10px 12px', fontWeight: 600 }}>Date</th>
                  <th style={{ padding: '10px 12px', fontWeight: 600 }}>Day</th>
                  <th style={{ padding: '10px 12px', fontWeight: 600 }}>Shift</th>
                  <th style={{ padding: '10px 12px', fontWeight: 600 }}>Check In</th>
                  <th style={{ padding: '10px 12px', fontWeight: 600 }}>Check Out</th>
                  <th style={{ padding: '10px 12px', fontWeight: 600 }}>Working Hours</th>
                  <th style={{ padding: '10px 12px', fontWeight: 600 }}>Status</th>
                  <th style={{ padding: '10px 12px', fontWeight: 600 }}>Action</th>
                </tr>
              </thead>
              <tbody>
                {filteredLogs.map((row) => (
                  <tr key={row.id} style={{ borderBottom: '1px solid var(--border-color-subtle)' }}>
                    <td style={{ padding: '12px', fontWeight: 600, color: 'var(--text-primary)' }}>{row.date}</td>
                    <td style={{ padding: '12px', color: 'var(--text-secondary)' }}>{row.day}</td>
                    <td style={{ padding: '12px', color: 'var(--text-secondary)' }}>{row.shift}</td>
                    <td style={{ padding: '12px', color: 'var(--text-primary)' }}>{row.inTime}</td>
                    <td style={{ padding: '12px', color: 'var(--text-primary)' }}>{row.outTime}</td>
                    <td style={{ padding: '12px', fontWeight: 600, color: 'var(--text-primary)' }}>{row.hours}</td>
                    <td style={{ padding: '12px' }}>
                      <StatusBadge status={row.status} size="sm" />
                    </td>
                    <td style={{ padding: '12px' }}>
                      {row.regState ? (
                        <StatusBadge status={row.regState} size="sm" />
                      ) : row.canRegularize ? (
                        <Button size="sm" variant="outline" onClick={() => openRegularizeModal(row)}>
                          Regularize
                        </Button>
                      ) : (
                        <span style={{ color: 'var(--text-muted)' }}>—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Regularization Request Modal */}
      <Modal
        isOpen={Boolean(regModal)}
        onClose={() => !regSubmitting && setRegModal(null)}
        title="Request Attendance Regularization"
        subtitle={regModal ? `${regModal.date} (${regModal.status})` : ''}
      >
        <form onSubmit={handleRegularizeSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          <div>
            <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 600, marginBottom: '6px' }}>
              Request Type
            </label>
            <select
              value={regForm.requestType}
              onChange={(e) => setRegForm((p) => ({ ...p, requestType: e.target.value }))}
              style={{ width: '100%', padding: '9px 12px' }}
            >
              <option value="Late Attendance">Late Attendance</option>
              <option value="Missed Check-Out">Missed Check-Out</option>
              <option value="Attendance Correction">Attendance Correction</option>
            </select>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
            <div>
              <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 600, marginBottom: '6px' }}>
                Requested Check-In Time
              </label>
              <input
                type="time"
                value={regForm.requestedInTime}
                onChange={(e) => setRegForm((p) => ({ ...p, requestedInTime: e.target.value }))}
                style={{ width: '100%', padding: '8px 10px' }}
              />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 600, marginBottom: '6px' }}>
                Requested Check-Out Time
              </label>
              <input
                type="time"
                value={regForm.requestedOutTime}
                onChange={(e) => setRegForm((p) => ({ ...p, requestedOutTime: e.target.value }))}
                style={{ width: '100%', padding: '8px 10px' }}
              />
            </div>
          </div>
          <div>
            <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 600, marginBottom: '6px' }}>
              Reason *
            </label>
            <textarea
              rows={3}
              required
              value={regForm.reason}
              onChange={(e) => setRegForm((p) => ({ ...p, reason: e.target.value }))}
              placeholder="Explain why regularization is needed..."
              style={{ width: '100%', padding: '9px 12px' }}
            />
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
            <Button variant="secondary" onClick={() => setRegModal(null)} disabled={regSubmitting}>
              Cancel
            </Button>
            <Button type="submit" icon={Send} loading={regSubmitting}>
              Submit Request
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

export default StaffAttendancePage;
