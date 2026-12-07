import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CalendarDays, ChevronRight } from 'lucide-react';
import { ResponsiveContainer, PieChart as RePieChart, Pie, Cell, Tooltip as ReTooltip } from 'recharts';
import apiClient from '@/api/apiClient.js';
import apiEndpoints from '@/api/apiEndpoints.js';
import { attendanceService } from '@/api/attendanceService.js';
import { useAcademicContext } from '@/context/AcademicContext.jsx';
import { getAuthUser } from '@/modules/auth/authStorage.js';
import '@/modules/admin/AdminDashboard/DashboardPage.css';

const parseNum = (v) => {
  if (v == null || v === '') return null;
  const match = String(v).match(/\d+/);
  return match ? parseInt(match[0], 10) : null;
};

export const CanteenStaffCards = ({ basePath = '/admin-dashboard/canteen' }) => {
  const navigate = useNavigate();
  const academicContext = useAcademicContext?.() || {};
  const effectiveAcademicYearId = academicContext.selectedAcademicYearId ?? 9;
  const effectiveBoardId = academicContext.selectedBoardId ?? 1;
  const authUser = useMemo(() => (typeof getAuthUser === 'function' ? getAuthUser() || {} : {}), []);

  const [holidaysData, setHolidaysData] = useState([]);
  const [holidaysLoading, setHolidaysLoading] = useState(false);
  const holidaysFetchingRef = useRef(false);
  const holidaysDataRef = useRef([]);

  const [myAttToday, setMyAttToday] = useState({
    status: 'not_punched',
    inTime: null,
    outTime: null,
    shiftStartTime: '08:30 AM',
    shiftEndTime: '05:30 PM',
  });
  const [myAttMetrics, setMyAttMetrics] = useState({
    workingDays: 0,
    presentDays: 0,
    leaves: 0,
    holidays: 0,
    absentDays: 0,
    leaveBalance: 15,
    elapsedDays: 0,
    monthLabel: new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric' }).format(new Date()),
    rate: 0,
  });

  const fetchUpcomingHolidays = useCallback(async () => {
    if (holidaysFetchingRef.current) return;
    holidaysFetchingRef.current = true;
    setHolidaysLoading(true);
    try {
      const params = {
        academicYearId: effectiveAcademicYearId || 9,
        boardId: effectiveBoardId || undefined,
        page: 1,
        pageSize: 10,
        status: 'Active',
      };
      let list = [];
      try {
        const res = await apiClient.get('/api/v1/holidays', { params });
        const d = res.data?.data || res.data?.items || res.data?.$values || (Array.isArray(res.data) ? res.data : []);
        list = Array.isArray(d) ? d : (d?.items || []);
      } catch {
        const res2 = await apiClient.get('/api/v1/dashboard/upcoming-holidays', { params });
        const d2 = res2.data?.data || res2.data || [];
        list = Array.isArray(d2) ? d2 : [];
      }
      setHolidaysData(list);
      holidaysDataRef.current = list;
    } catch (e) {
      console.warn('Could not fetch holidays:', e);
    } finally {
      setHolidaysLoading(false);
      holidaysFetchingRef.current = false;
    }
  }, [effectiveAcademicYearId, effectiveBoardId]);

  const fetchMyAttendance = useCallback(async () => {
    try {
      const staffId = authUser.staffId || authUser.id || authUser.employeeId;
      const now = new Date();
      const targetYear = now.getFullYear();
      const targetMonthIndex = now.getMonth();
      const daysInMonth = new Date(targetYear, targetMonthIndex + 1, 0).getDate();
      let sundaysInMonth = 0;
      for (let d = 1; d <= daysInMonth; d++) {
        if (new Date(targetYear, targetMonthIndex, d).getDay() === 0) {
          sundaysInMonth++;
        }
      }
      let holidaysCount = 0;
      const activeHolidays = holidaysDataRef.current?.length
        ? holidaysDataRef.current
        : (Array.isArray(holidaysData) ? holidaysData : []);
      if (Array.isArray(activeHolidays)) {
        activeHolidays.forEach((h) => {
          const hDate = new Date(h.startDate || h.holidayDate || h.date || h.HolidayDate);
          if (!isNaN(hDate.getTime()) && hDate.getFullYear() === targetYear && hDate.getMonth() === targetMonthIndex) {
            if (hDate.getDay() !== 0) holidaysCount++;
          }
        });
      }
      const calendarMonthWorkingDays = Math.max(1, daysInMonth - sundaysInMonth - holidaysCount);

      const todayPromise = apiClient.get('/api/v1/staff-attendance/my-today').catch(() => null);
      const weekHistoryPromise = apiClient.get('/api/v1/staff-attendance/my-history?period=week').catch(() => null);
      const monthHistoryPromise = apiClient.get('/api/v1/staff-attendance/my-history?period=month').catch(() => null);
      const staffDetailsPromise = staffId
        ? apiClient.get(apiEndpoints.staffAttendance.details(staffId)).catch(() => null)
        : Promise.resolve(null);
      const staffProfilePromise = staffId
        ? apiClient.get(`/api/v1/staff/${staffId}`).catch(() => null)
        : Promise.resolve(null);
      const leavePromise = attendanceService?.getMyLeaveHistory?.().catch(() => null);

      const [todayRes, weekRes, monthRes, staffDetailsRes, staffProfileRes, leaveRes] = await Promise.all([
        todayPromise,
        weekHistoryPromise,
        monthHistoryPromise,
        staffDetailsPromise,
        staffProfilePromise,
        leavePromise,
      ]);

      const todayRaw = todayRes?.data?.data !== undefined ? todayRes.data.data : todayRes?.data;
      const todayPayload = todayRaw?.status !== undefined || todayRaw?.inTime !== undefined ? todayRaw : null;
      if (todayPayload) {
        setMyAttToday({
          status: todayPayload.status || todayPayload.Status || (todayPayload.inTime ? 'punched_in' : 'not_punched'),
          inTime: todayPayload.inTime || todayPayload.InTime || null,
          outTime: todayPayload.outTime || todayPayload.OutTime || null,
          shiftStartTime: todayPayload.shiftStartTime || todayPayload.ShiftStartTime || '08:30 AM',
          shiftEndTime: todayPayload.shiftEndTime || todayPayload.ShiftEndTime || '05:30 PM',
        });
      }

      const weekPayload = weekRes?.data?.data !== undefined ? weekRes.data.data : (weekRes?.data || weekRes?.Data || weekRes);
      const monthPayload = monthRes?.data?.data !== undefined ? monthRes.data.data : (monthRes?.data || monthRes?.Data || monthRes);
      const monthLogs = Array.isArray(monthPayload?.logs || monthPayload?.Logs) ? (monthPayload.logs || monthPayload.Logs) : [];
      const weekLogs = Array.isArray(weekPayload?.logs || weekPayload?.Logs) ? (weekPayload.logs || weekPayload.Logs) : [];
      const monthMetrics = monthPayload?.metrics || monthPayload?.Metrics || {};
      const weekMetrics = weekPayload?.metrics || weekPayload?.Metrics || {};
      const hasMonthData = monthLogs.length > 0 || (parseNum(monthMetrics.presentDays || monthMetrics.PresentDays) || 0) > 0;
      const histPayload = hasMonthData
        ? monthPayload
        : (weekLogs.length > 0 || (parseNum(weekMetrics.presentDays || weekMetrics.PresentDays) || 0) > 0)
          ? weekPayload
          : monthPayload || weekPayload || {};

      const rawMetrics = histPayload?.metrics || histPayload?.Metrics || {};
      const rawLogs = Array.isArray(histPayload?.logs || histPayload?.Logs) ? (histPayload?.logs || histPayload?.Logs) : [];
      const staffData = staffDetailsRes?.data?.data || staffDetailsRes?.data || staffProfileRes?.data?.data || staffProfileRes?.data;

      const parsedWorkingDays = parseNum(rawMetrics.workingDays || rawMetrics.WorkingDays || staffData?.totalWorkingDays);
      let workingDays = (parsedWorkingDays && parsedWorkingDays >= 15) ? parsedWorkingDays : calendarMonthWorkingDays;
      let presentDays = parseNum(rawMetrics.presentDays || rawMetrics.PresentDays || staffData?.presentDays) ?? 0;
      let absentDays = parseNum(rawMetrics.absentDays || rawMetrics.AbsentDays || staffData?.absentDays) ?? 0;
      let leaves = parseNum(rawMetrics.leaves || rawMetrics.Leaves || staffData?.leaveDays || staffData?.leaves) ?? 0;
      let holidays = parseNum(rawMetrics.holidays || rawMetrics.Holidays || staffData?.holidays) ?? 0;

      if (rawLogs.length > 0) {
        let pCount = 0;
        let aCount = 0;
        let lCount = 0;
        let hCount = 0;
        rawLogs.forEach((l) => {
          const st = String(l.status || l.Status || '').toLowerCase();
          if (st.includes('present') || st.includes('late') || st.includes('admin')) pCount++;
          else if (st.includes('absent')) aCount++;
          else if (st.includes('leave')) lCount++;
          else if (st.includes('holiday') || st.includes('off') || st.includes('sunday') || Boolean(l.holidayName || l.HolidayName)) hCount++;
        });
        if (pCount > 0) presentDays = pCount;
        if (aCount > 0) absentDays = aCount;
        if (lCount > 0) leaves = lCount;
        if (hCount > 0) holidays = hCount;
        if (!workingDays) {
          workingDays = calendarMonthWorkingDays;
        }
      }

      if (workingDays < 15) {
        workingDays = calendarMonthWorkingDays;
      }

      const elapsed = presentDays + leaves + absentDays;
      const rate = (workingDays > 0 && presentDays > 0) ? Math.round((presentDays / workingDays) * 100) : 0;

      let leaveBalance = 15;
      const leaveData = leaveRes?.data?.data || leaveRes?.data?.Data || leaveRes?.data;
      if (leaveData?.balance?.remaining != null) leaveBalance = Number(leaveData.balance.remaining);
      else if (leaveData?.balance?.totalAvailable != null) leaveBalance = Number(leaveData.balance.totalAvailable);
      else if (leaveData?.balance?.total != null) leaveBalance = Math.max(0, Number(leaveData.balance.total) - (Number(leaveData.balance.used) || 0));
      else if (leaveData?.remaining != null) leaveBalance = Number(leaveData.remaining);

      const monthLabel = new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric' }).format(now);

      setMyAttMetrics({
        workingDays,
        presentDays,
        leaves,
        holidays,
        absentDays,
        leaveBalance,
        elapsedDays: elapsed,
        monthLabel,
        rate,
      });
    } catch (e) {
      console.warn('Could not load my attendance data:', e);
      setMyAttMetrics((prev) => ({ ...prev, rate: 0 }));
    }
  }, [authUser.staffId, authUser.id, authUser.employeeId, holidaysData]);

  useEffect(() => {
    fetchUpcomingHolidays().then(() => {
      fetchMyAttendance();
    });
  }, [effectiveAcademicYearId, effectiveBoardId]);

  const holidaysList = useMemo(() => {
    const raw = Array.isArray(holidaysData)
      ? holidaysData
      : holidaysData?.items || holidaysData?.holidays || [];
    if (!raw.length) return [];
    return raw.map((item, idx) => {
      const name = item.holidayName || item.name || item.title || 'Holiday';
      const type = item.holidayType || item.type || 'Festival Holiday';
      const start = item.startDate || item.holidayDate || item.date;
      const end = item.endDate || start;
      let dateRangeText = 'Scheduled';
      let dayOfWeek = '';
      let durationText = item.durationText || (item.totalDays ? `${item.totalDays} Days` : '1 Day');
      let badge = item.countdownText || item.badge || 'Upcoming';

      let tone = 'violet';
      const lower = String(type).toLowerCase();
      if (lower.includes('national') || lower.includes('public')) tone = 'orange';
      else if (lower.includes('festival')) tone = 'violet';
      else if (lower.includes('special')) tone = 'cyan';
      else if (lower.includes('vacation') || lower.includes('break')) tone = 'green';

      if (start) {
        const dStart = new Date(start);
        const dEnd = new Date(end);
        if (!isNaN(dStart.getTime())) {
          dayOfWeek = dStart.toLocaleDateString('en-US', { weekday: 'short' });
          const sText = dStart.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
          const eText = !isNaN(dEnd.getTime()) ? dEnd.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : sText;
          dateRangeText = (start === end || !item.endDate) ? sText : `${sText} - ${eText}`;
          const diff = Math.max(1, Math.round((dEnd.getTime() - dStart.getTime()) / 86400000) + 1);
          durationText = `${diff} ${diff === 1 ? 'Day' : 'Days'}`;

          const now = new Date();
          now.setHours(0, 0, 0, 0);
          const daysLeft = Math.ceil((dStart.getTime() - now.getTime()) / 86400000);
          if (daysLeft < 0) badge = 'Completed';
          else if (daysLeft === 0) badge = 'Today';
          else if (daysLeft === 1) badge = 'Tomorrow';
          else badge = `In ${daysLeft} Days`;
        }
      }

      return {
        id: item.id || item.holidayId || idx,
        name,
        type,
        tone,
        dateRangeText,
        dayOfWeek,
        durationText,
        badge,
      };
    });
  }, [holidaysData]);

  const myAttendanceDonutData = useMemo(() => {
    const p = myAttMetrics.presentDays || 0;
    const l = myAttMetrics.leaves || 0;
    const h = myAttMetrics.holidays || 0;
    const a = myAttMetrics.absentDays || 0;

    const items = [];
    if (p > 0) items.push({ name: 'Present', value: p, color: '#22a447' });
    if (l > 0) items.push({ name: 'Leave', value: l, color: '#f59e0b' });
    if (h > 0) items.push({ name: 'Holidays', value: h, color: '#94a3b8' });
    if (a > 0) items.push({ name: 'Absent', value: a, color: '#ef4444' });

    if (!items.length) return [{ name: 'No Data', value: 1, color: '#cbd5e1' }];
    return items;
  }, [myAttMetrics]);

  return (
    <>
      {/* My Attendance Card */}
      <article className="dashboard-card dashboard-staff-attendance-card" style={{ minHeight: '300px', display: 'flex', flexDirection: 'column' }}>
        <div className="dashboard-card-head">
          <h2>My Attendance ({myAttMetrics.monthLabel})</h2>
        </div>
        <div className="dashboard-card-body dashboard-attendance-body">
          <div className="dashboard-attendance-donut-row">
            <div className="dashboard-donut-chart-wrap" style={{ width: 108, height: 108, flex: '0 0 108px' }}>
              <ResponsiveContainer width="100%" height="100%">
                <RePieChart>
                  <Pie
                    data={myAttendanceDonutData}
                    dataKey="value"
                    nameKey="name"
                    innerRadius="65%"
                    outerRadius="90%"
                    paddingAngle={myAttendanceDonutData.filter((d) => d.value > 0).length > 1 ? 3 : 0}
                    stroke="var(--cms-surface, #ffffff)"
                    strokeWidth={2}
                  >
                    {myAttendanceDonutData.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                  </Pie>
                  <ReTooltip />
                </RePieChart>
              </ResponsiveContainer>
              <div className="dashboard-donut-center">
                <strong>{myAttMetrics.rate}%</strong>
                <span>PRESENT</span>
              </div>
            </div>

            <div className="dashboard-attendance-legend-vertical">
              <div className="legend-item">
                <span className="legend-label">
                  <span className="dot dot-present" /> Present ({myAttMetrics.presentDays} {myAttMetrics.presentDays === 1 ? 'Day' : 'Days'})
                </span>
              </div>
              <div className="legend-item">
                <span className="legend-label">
                  <span className="dot dot-late" /> Leave ({myAttMetrics.leaves} {myAttMetrics.leaves === 1 ? 'Day' : 'Days'})
                </span>
              </div>
              <div className="legend-item">
                <span className="legend-label">
                  <span className="dot" style={{ background: '#94a3b8' }} /> Holidays ({myAttMetrics.holidays} Days)
                </span>
              </div>
              <div className="legend-item">
                <span className="legend-label">
                  <span className="dot dot-absent" /> Absent ({myAttMetrics.absentDays} {myAttMetrics.absentDays === 1 ? 'Day' : 'Days'})
                </span>
              </div>
            </div>
          </div>

          <div className="dashboard-staff-kpi-wrap">
            <div className="dashboard-staff-kpis">
              <div
                className="staff-chip"
                onClick={() => navigate(`${basePath}/my-attendance`)}
                title="Click to view My Attendance"
              >
                <small>Working</small>
                <strong>{myAttMetrics.workingDays} Days</strong>
              </div>
              <div
                className="staff-chip text-present"
                onClick={() => navigate(`${basePath}/my-attendance`)}
                title="Click to view My Attendance"
              >
                <small>Present</small>
                <strong>{myAttMetrics.presentDays} {myAttMetrics.presentDays === 1 ? 'Day' : 'Days'}</strong>
              </div>
              <div
                className="staff-chip text-late"
                onClick={() => navigate(`${basePath}/my-attendance`)}
                title="Click to view My Attendance"
              >
                <small>Leave</small>
                <strong>{myAttMetrics.leaves} {myAttMetrics.leaves === 1 ? 'Day' : 'Days'}</strong>
              </div>
              <div
                className="staff-chip"
                onClick={() => navigate(`${basePath}/my-attendance`)}
                title="Click to view My Attendance"
              >
                <small>Holidays</small>
                <strong>{myAttMetrics.holidays} Days</strong>
              </div>
              <div
                className="staff-chip text-leave"
                onClick={() => navigate(`${basePath}/my-attendance`)}
                title="Click to view My Attendance"
              >
                <small>Balance</small>
                <strong>{myAttMetrics.leaveBalance} Days</strong>
              </div>
            </div>

            <div className="dashboard-staff-split-note" style={{ marginTop: '3px' }}>
              <span>
                Shift: <strong>{myAttToday.shiftStartTime} – {myAttToday.shiftEndTime}</strong>
              </span>
              <span className="split-divider">|</span>
              <span>
                Status:{' '}
                <strong
                  style={{
                    color:
                      myAttToday.status === 'punched_in'
                        ? '#22a447'
                        : myAttToday.status === 'punched_out'
                          ? '#f59e0b'
                          : '#64748b',
                  }}
                >
                  {myAttToday.status === 'punched_in'
                    ? `Checked In (${myAttToday.inTime || '--'})`
                    : myAttToday.status === 'punched_out'
                      ? `Checked Out (${myAttToday.outTime || '--'})`
                      : 'Not Checked In'}
                </strong>
              </span>
            </div>
          </div>

          <div className="dashboard-card-footer">
            <button
              type="button"
              className="dashboard-footer-btn"
              onClick={() => navigate(`${basePath}/my-attendance`)}
            >
              View Punch Logs <ChevronRight size={13} />
            </button>
          </div>
        </div>
      </article>

      {/* Upcoming Holidays Card */}
      <article className="dashboard-card dashboard-holiday-card" style={{ minHeight: '300px', display: 'flex', flexDirection: 'column' }}>
        <div className="dashboard-card-head">
          <h2>Upcoming Holidays ({holidaysList.length})</h2>
        </div>
        <div className="dashboard-card-body">
          <div className="dashboard-info-list" style={{ flex: 1, minHeight: 0, maxHeight: '195px', overflowY: 'auto' }}>
            {holidaysLoading && holidaysList.length === 0 ? (
              <div style={{ padding: '16px', textAlign: 'center', color: 'var(--cms-muted)', fontSize: '11px' }}>
                Loading holidays...
              </div>
            ) : holidaysList.length === 0 ? (
              <div style={{ padding: '16px', textAlign: 'center', color: 'var(--cms-muted)', fontSize: '11px' }}>
                No upcoming holidays scheduled.
              </div>
            ) : (
              holidaysList.map((item, index) => (
                <div key={`holiday-${item.id}-${index}`} className="dashboard-info-item dashboard-holiday-item" style={{ marginBottom: '4px' }}>
                  <span className={`dashboard-list-icon tone-${item.tone}`}>
                    <CalendarDays size={14} />
                  </span>
                  <div className="dashboard-info-content" style={{ flex: 1, minWidth: 0 }}>
                    <div className="dashboard-holiday-title-row" style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <strong style={{ fontSize: '11px' }}>{item.name}</strong>
                      <span className={`holiday-type-pill pill-${item.tone}`}>{item.type}</span>
                    </div>
                    <small className="dashboard-holiday-meta" style={{ display: 'flex', alignItems: 'center', gap: '4px', fontSize: '9px' }}>
                      <span>{item.dateRangeText}</span>
                      {item.dayOfWeek ? <span className="holiday-meta-dot">• {item.dayOfWeek}</span> : null}
                      <span className="holiday-duration-badge">{item.durationText}</span>
                    </small>
                  </div>
                  <span className={`dashboard-days-badge holiday-badge badge-${item.tone}`}>{item.badge}</span>
                </div>
              ))
            )}
          </div>
          <div className="dashboard-card-footer">
            <button
              type="button"
              className="dashboard-footer-btn"
              onClick={() => navigate(`${basePath}/holidays`)}
            >
              View Holiday Calendar <ChevronRight size={13} />
            </button>
          </div>
        </div>
      </article>
    </>
  );
};

export default CanteenStaffCards;
