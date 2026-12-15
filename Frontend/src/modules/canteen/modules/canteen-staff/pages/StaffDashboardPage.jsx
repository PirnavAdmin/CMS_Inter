import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BellRing,
  CheckCircle2,
  ChefHat,
  Clock,
  RefreshCw,
  Store,
  AlertTriangle,
  AlertCircle,
  PackageCheck,
  ArrowRight,
  PackagePlus,
  CalendarDays,
  CheckCheck,
  ChevronRight,
  Flame
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { ResponsiveContainer, PieChart, Pie, Cell, Tooltip } from 'recharts';
import { useAuth } from '../../../app/providers/AuthProvider';
import { useAcademicContext } from '@/context/AcademicContext.jsx';
import { useStaffOrders } from '../hooks/useStaffOrders';
import { useStaffInventory } from '../hooks/useStaffInventory';
import {
  isStatusPlaced,
  isStatusAccepted,
  isStatusPreparing,
  isStatusReady,
  isStatusCompleted,
  isStatusCancelled
} from '../services/staffOrderService';
import {
  formatCurrency,
  formatDate,
  formatNumber,
  isSameIstDate,
  parseUtcDate
} from '../../../utils/formatters';
import { Button } from '../../../components/common/Button';
import { StatusBadge } from '../../../components/common/StatusBadge';
import { staffHrService } from '../services/staffHrService';
import useLiveModuleSync from '@/hooks/useLiveModuleSync.js';
import notificationHubService from '@/services/notificationHubService.js';
import styles from '../styles/staff.module.css';

const MAX_CARD_ITEMS = 4;

const orderDate = (order) => order.createdAt || order.orderDate;

const toMillis = (val) => {
  if (!val) return 0;
  const parsed = parseUtcDate(val);
  if (parsed) return parsed.getTime();
  const ms = new Date(val).getTime();
  return Number.isNaN(ms) ? 0 : ms;
};

const parseNum = (v) => {
  if (v == null || v === '') return null;
  const match = String(v).match(/-?\d+(\.\d+)?/);
  return match ? Number(match[0]) : null;
};

const toIsoDateOnly = (val) => {
  if (!val) return '';
  const m = String(val).trim().match(/^(\d{4}-\d{2}-\d{2})/);
  if (m) return m[1];
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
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

const renderAttendanceTooltip = ({ active, payload }) => {
  if (!active || !Array.isArray(payload) || payload.length === 0) return null;
  const item = payload[0];
  if (!item || item.name === 'No Data') return null;
  return (
    <div className={styles.attDonutTooltip}>
      <span
        className={styles.attDot}
        style={{ backgroundColor: item.payload?.color || '#22a447' }}
      />
      <span>{item.name}:</span>
      <strong>
        {item.value} {item.value === 1 ? 'Day' : 'Days'}
      </strong>
    </div>
  );
};

const formatOrderItemsSummary = (order) => {
  const items = Array.isArray(order?.items) ? order.items : [];
  if (items.length > 0) {
    return items.map((i) => `${i.name || i.itemName || 'Item'} (x${i.qty || i.quantity || 1})`).join(', ');
  }
  return order?.itemCount ? `${order.itemCount} items` : 'Standard Order';
};

export const StaffDashboardPage = () => {
  const { user } = useAuth();
  const academicContext = useAcademicContext?.() || {};
  const {
    orders,
    loading: ordersLoading,
    error: ordersError,
    refreshOrders,
    activeOutletName
  } = useStaffOrders();
  const {
    stockRequests,
    lowStockItems,
    outOfStockItems,
    trackedExpiryItems = [],
    expiringItems,
    loading: inventoryLoading,
    error: inventoryError,
    inventoryRestricted,
    isUnassignedOutlet,
    refreshInventory
  } = useStaffInventory();

  const [todayAttendance, setTodayAttendance] = useState(null);
  const [timingConfig, setTimingConfig] = useState(null);
  const [attendanceLogs, setAttendanceLogs] = useState([]);
  const [attendanceRawMetrics, setAttendanceRawMetrics] = useState({});
  const [leaveSummary, setLeaveSummary] = useState({ history: [], balance: null, categories: [] });
  const [holidays, setHolidays] = useState([]);
  const [hrLoading, setHrLoading] = useState(true);
  const [hrErrors, setHrErrors] = useState({ attendance: null, holidays: null });

  const resolvedCampusId = user?.campusId || undefined;
  const resolvedAcademicYearId = academicContext?.selectedAcademicYearId || user?.academicYearId || undefined;
  const userIdentityKey = `${user?.userId ?? ''}:${user?.id ?? ''}:${user?.staffId ?? ''}:${user?.email ?? ''}:${resolvedCampusId ?? ''}:${resolvedAcademicYearId ?? ''}`;

  const loadHrSummary = useCallback(async () => {
    setHrLoading(true);
    const [todayRes, historyRes, timingRes, leaveRes, categoriesRes, holidaysRes] = await Promise.allSettled([
      staffHrService.getMyTodayAttendance(),
      staffHrService.getMyAttendanceHistory('month'),
      staffHrService.getTimingConfig(),
      staffHrService.getMyLeaveHistory(),
      staffHrService.getLeaveCategories(),
      staffHrService.getApplicableHolidays({
        campusId: resolvedCampusId,
        academicYearId: resolvedAcademicYearId,
      }),
    ]);

    const nextErrors = { attendance: null, holidays: null };

    if (todayRes.status === 'fulfilled') {
      setTodayAttendance(todayRes.value || {});
    } else {
      setTodayAttendance(null);
      nextErrors.attendance = staffHrService.getErrorMessage(
        todayRes.reason,
        'Unable to load attendance summary.'
      );
    }

    if (historyRes.status === 'fulfilled') {
      const logs = Array.isArray(historyRes.value?.logs) ? historyRes.value.logs : [];
      const sortedLogs = [...logs].sort((a, b) => {
        const msA = toMillis(a.rawDate || a.RawDate || a.date || a.Date);
        const msB = toMillis(b.rawDate || b.RawDate || b.date || b.Date);
        return msB - msA;
      });
      setAttendanceLogs(sortedLogs);
      setAttendanceRawMetrics(historyRes.value?.metrics || {});
    } else {
      setAttendanceLogs([]);
      setAttendanceRawMetrics({});
      if (!nextErrors.attendance) {
        nextErrors.attendance = staffHrService.getErrorMessage(
          historyRes.reason,
          'Unable to load monthly attendance metrics.'
        );
      }
    }

    if (timingRes.status === 'fulfilled' && timingRes.value) {
      setTimingConfig(timingRes.value);
    } else {
      setTimingConfig(null);
    }

    setLeaveSummary({
      history: leaveRes.status === 'fulfilled' && Array.isArray(leaveRes.value?.history)
        ? leaveRes.value.history
        : [],
      balance: leaveRes.status === 'fulfilled' ? (leaveRes.value?.balance || null) : null,
      categories: categoriesRes.status === 'fulfilled' && Array.isArray(categoriesRes.value)
        ? categoriesRes.value
        : [],
    });

    if (holidaysRes.status === 'fulfilled' && Array.isArray(holidaysRes.value)) {
      setHolidays(holidaysRes.value);
    } else {
      setHolidays([]);
      nextErrors.holidays = staffHrService.getErrorMessage(
        holidaysRes.reason,
        'Unable to load upcoming holidays.'
      );
    }

    setHrErrors(nextErrors);
    setHrLoading(false);
  }, [resolvedCampusId, resolvedAcademicYearId]);

  useEffect(() => {
    setTodayAttendance(null);
    setTimingConfig(null);
    setAttendanceLogs([]);
    setAttendanceRawMetrics({});
    setLeaveSummary({ history: [], balance: null, categories: [] });
    setHolidays([]);
    loadHrSummary();
  }, [loadHrSummary, userIdentityKey]);

  useLiveModuleSync({
    moduleName: ['Leave', 'StaffAttendance', 'Attendance', 'Holiday', 'Holidays'],
    campusId: resolvedCampusId,
    debounceMs: 300,
    onRefresh: loadHrSummary
  });

  useEffect(() => {
    const refreshOnVisible = () => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        loadHrSummary();
      }
    };
    const unsubNotif = notificationHubService.subscribe((notif) => {
      const cat = String(notif?.category || notif?.entityType || '').toLowerCase();
      const text = `${notif?.title || ''} ${notif?.message || ''}`.toLowerCase();
      if (cat.includes('leave') || cat.includes('attendance') || cat.includes('holiday') || text.includes('leave') || text.includes('holiday')) {
        loadHrSummary();
      }
    });
    window.addEventListener('focus', refreshOnVisible);
    document.addEventListener('visibilitychange', refreshOnVisible);
    return () => {
      unsubNotif?.();
      window.removeEventListener('focus', refreshOnVisible);
      document.removeEventListener('visibilitychange', refreshOnVisible);
    };
  }, [loadHrSummary]);

  const todayOrders = useMemo(
    () => orders.filter((order) => !orderDate(order) || isSameIstDate(orderDate(order))),
    [orders]
  );

  // 1. Inventory Alerts (latest/highest-priority deduplicated items)
  const allInventoryAlerts = useMemo(() => {
    const byKey = new Map();
    const pushAlert = (item, kind, priority) => {
      const key = String(item.id ?? item.ingredientId ?? item.itemCode ?? item.ingredientName ?? '');
      if (!key) return;
      const prev = byKey.get(key);
      if (!prev || priority > prev.priority) {
        byKey.set(key, {
          key,
          item,
          kind,
          priority,
          ts: toMillis(item.updatedAt || item.lastRestockedAt || item.createdAt || item.expiryDate)
        });
      }
    };

    outOfStockItems.forEach((item) => pushAlert(item, 'Out of Stock', 3));
    lowStockItems.forEach((item) => pushAlert(item, 'Low Stock', 2));
    expiringItems.forEach((item) => pushAlert(item, item.urgencyTag === 'expired' ? 'Expired' : 'Expiring Soon', 1));

    return Array.from(byKey.values()).sort((a, b) => {
      if (b.ts !== a.ts) return b.ts - a.ts;
      return b.priority - a.priority;
    });
  }, [outOfStockItems, lowStockItems, expiringItems]);

  const latestInventoryAlerts = useMemo(
    () => allInventoryAlerts.slice(0, MAX_CARD_ITEMS),
    [allInventoryAlerts]
  );

  // 2. Live Order Kitchen Queue (latest active orders consistent with Kitchen Display)
  const activeKitchenQueue = useMemo(() => {
    return [...orders]
      .filter((order) => !isStatusCompleted(order.status) && !isStatusCancelled(order.status))
      .sort((a, b) => {
        const tsA = toMillis(a.updatedAt || a.prepStartedAt || a.acceptedAt || a.orderDate || a.createdAt);
        const tsB = toMillis(b.updatedAt || b.prepStartedAt || b.acceptedAt || b.orderDate || b.createdAt);
        return tsB - tsA;
      });
  }, [orders]);

  const latestKitchenQueue = useMemo(
    () => activeKitchenQueue.slice(0, MAX_CARD_ITEMS),
    [activeKitchenQueue]
  );

  // 3. Admin Requisitions (latest stock requests matching Stock Requests module)
  const sortedRequisitions = useMemo(() => {
    return [...stockRequests].sort((a, b) => {
      const tsA = toMillis(a.updatedAt || a.createdAt || a.requestDate);
      const tsB = toMillis(b.updatedAt || b.createdAt || b.requestDate);
      if (tsB !== tsA) return tsB - tsA;
      return Number(b.id || b.requestId || 0) - Number(a.id || a.requestId || 0);
    });
  }, [stockRequests]);

  const latestRequisitions = useMemo(
    () => sortedRequisitions.slice(0, MAX_CARD_ITEMS),
    [sortedRequisitions]
  );

  // 4. Expiry Tracking (urgent & tracked batches matching StaffExpiryTrackingPage)
  const expirySummaryCounts = useMemo(
    () => ({
      expired: expiringItems.filter((item) => item.urgencyTag === 'expired').length,
      today: expiringItems.filter((item) => item.urgencyTag === 'today').length,
      sevenDays: expiringItems.filter((item) => ['critical', 'soon'].includes(item.urgencyTag)).length
    }),
    [expiringItems]
  );

  const previewExpiryPool = expiringItems.length > 0 ? expiringItems : trackedExpiryItems;
  const latestExpiringItems = useMemo(() => previewExpiryPool.slice(0, 3), [previewExpiryPool]);

  // 5. My Attendance (Current Month metrics, donut breakdown, shift timing & check-in status)
  const myAttendanceSummary = useMemo(() => {
    const now = new Date();
    const targetYear = now.getFullYear();
    const targetMonthIndex = now.getMonth();
    const daysInMonth = new Date(targetYear, targetMonthIndex + 1, 0).getDate();
    let sundaysInMonth = 0;
    for (let d = 1; d <= daysInMonth; d++) {
      if (new Date(targetYear, targetMonthIndex, d).getDay() === 0) {
        sundaysInMonth += 1;
      }
    }

    let monthNonSundayHolidays = 0;
    holidays.forEach((h) => {
      const startIso = toIsoDateOnly(h.startDate || h.StartDate || h.holidayDate || h.HolidayDate || h.date);
      const endIso = toIsoDateOnly(h.endDate || h.EndDate || startIso);
      if (!startIso) return;
      const cur = new Date(`${startIso}T00:00:00`);
      const last = new Date(`${endIso || startIso}T00:00:00`);
      if (Number.isNaN(cur.getTime()) || Number.isNaN(last.getTime())) return;
      while (cur <= last) {
        if (
          cur.getFullYear() === targetYear &&
          cur.getMonth() === targetMonthIndex &&
          cur.getDay() !== 0
        ) {
          monthNonSundayHolidays += 1;
        }
        cur.setDate(cur.getDate() + 1);
      }
    });

    const calendarMonthWorkingDays = Math.max(1, daysInMonth - sundaysInMonth - monthNonSundayHolidays);
    const raw = attendanceRawMetrics || {};

    let workingDays = parseNum(raw.workingDays ?? raw.WorkingDays) ?? 0;
    let presentDays = parseNum(raw.presentDays ?? raw.PresentDays) ?? 0;
    let absentDays = parseNum(raw.absentDays ?? raw.AbsentDays) ?? 0;
    let leaves = parseNum(raw.leaves ?? raw.Leaves ?? raw.leaveDays ?? raw.LeaveDays) ?? 0;
    let holidayDays = parseNum(raw.holidays ?? raw.Holidays) ?? 0;

    if (attendanceLogs.length > 0) {
      let pCount = 0;
      let aCount = 0;
      let lCount = 0;
      let hCount = 0;
      attendanceLogs.forEach((l) => {
        const st = String(l.status || l.Status || '').toLowerCase();
        if (st.includes('present') || st.includes('late') || st.includes('admin')) pCount += 1;
        else if (st.includes('absent')) aCount += 1;
        else if (st.includes('leave')) lCount += 1;
        else if (
          st.includes('holiday') ||
          st.includes('off') ||
          st.includes('sunday') ||
          Boolean(l.holidayName || l.HolidayName)
        ) {
          hCount += 1;
        }
      });
      if (pCount > 0) presentDays = pCount;
      if (aCount > 0) absentDays = aCount;
      if (lCount > 0) leaves = lCount;
      if (hCount > 0) holidayDays = hCount;
    }

    if (holidayDays === 0 && monthNonSundayHolidays > 0) {
      holidayDays = monthNonSundayHolidays;
    }
    if (workingDays <= 0) {
      workingDays = calendarMonthWorkingDays;
    }

    const serverPct = parseNum(raw.attendancePercentage ?? raw.AttendancePercentage);
    const rate = serverPct !== null
      ? Math.round(serverPct)
      : (workingDays > 0 && presentDays > 0 ? Math.min(100, Math.round((presentDays / workingDays) * 100)) : 0);

    let leaveBalance = null;
    const bal = leaveSummary.balance;
    if (bal?.remaining != null) leaveBalance = Number(bal.remaining);
    else if (bal?.totalAvailable != null) leaveBalance = Number(bal.totalAvailable);
    else if (bal?.total != null) leaveBalance = Math.max(0, Number(bal.total) - (Number(bal.used) || 0));
    else if (leaveSummary.categories.length > 0) {
      leaveBalance = leaveSummary.categories.reduce((sum, cat) => {
        const catId = cat.leaveCategoryId ?? cat.id;
        const catName = cat.categoryName || '';
        const quota = Number(cat.annualQuota) || 0;
        const used = leaveSummary.history
          .filter((l) => {
            if (String(l.status || '').toLowerCase() !== 'approved') return false;
            if (catId && String(l.leaveCategoryId) === String(catId)) return true;
            return (
              String(l.leaveCategoryName || '').toLowerCase() === catName.toLowerCase() ||
              String(l.leaveType || '').toLowerCase() === mapCategoryToEnum(cat).toLowerCase()
            );
          })
          .reduce((acc, l) => acc + (Number(l.totalDays) || 0), 0);
        return sum + Math.max(0, quota - used);
      }, 0);
    }

    const monthLabel = new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric' }).format(now);

    const donutData = [];
    if (presentDays > 0) donutData.push({ name: 'Present', value: presentDays, color: '#22a447' });
    if (leaves > 0) donutData.push({ name: 'Leave', value: leaves, color: '#f59e0b' });
    if (holidayDays > 0) donutData.push({ name: 'Holidays', value: holidayDays, color: '#94a3b8' });
    if (absentDays > 0) donutData.push({ name: 'Absent', value: absentDays, color: '#ef4444' });
    if (donutData.length === 0) donutData.push({ name: 'No Data', value: 1, color: '#cbd5e1' });

    const rawToday = todayAttendance || {};
    const inTime = rawToday.inTime || rawToday.InTime || null;
    const outTime = rawToday.outTime || rawToday.OutTime || null;
    const shiftStart = rawToday.shiftStartTime || rawToday.ShiftStartTime || timingConfig?.workStartTime || user?.shiftStartTime || null;
    const shiftEnd = rawToday.shiftEndTime || rawToday.ShiftEndTime || timingConfig?.workEndTime || user?.shiftEndTime || null;
    const shiftLabel = shiftStart && shiftEnd
      ? `${shiftStart} – ${shiftEnd}`
      : (rawToday.shiftName || rawToday.ShiftName || user?.shift || '—');

    const statusKey = outTime ? 'punched_out' : (inTime ? 'punched_in' : 'not_punched');

    return {
      workingDays,
      presentDays,
      leaves,
      holidays: holidayDays,
      absentDays,
      leaveBalance,
      rate,
      monthLabel,
      donutData,
      inTime,
      outTime,
      shiftLabel,
      statusKey,
    };
  }, [attendanceRawMetrics, attendanceLogs, holidays, leaveSummary, todayAttendance, timingConfig, user?.shift, user?.shiftStartTime, user?.shiftEndTime]);

  // 6. Upcoming Holidays (filtered by current date, sorted chronologically)
  const upcomingHolidaysList = useMemo(() => {
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);
    const todayKey = toIsoDateOnly(todayStart);

    return holidays
      .map((item, idx) => {
        const startIso = toIsoDateOnly(item.startDate || item.StartDate || item.holidayDate || item.HolidayDate || item.date);
        const endIso = toIsoDateOnly(item.endDate || item.EndDate || startIso);
        if (!startIso) return null;
        if ((endIso || startIso) < todayKey) return null;

        const dStart = new Date(`${startIso}T00:00:00`);
        const dEnd = new Date(`${(endIso || startIso)}T00:00:00`);
        if (Number.isNaN(dStart.getTime())) return null;

        const name = item.holidayName || item.HolidayName || item.name || item.title || 'Holiday';
        const type = item.holidayType || item.HolidayType || item.type || 'Festival Holiday';
        const lowerType = String(type).toLowerCase();

        let tone = 'violet';
        if (lowerType.includes('national') || lowerType.includes('public')) tone = 'orange';
        else if (lowerType.includes('special')) tone = 'cyan';
        else if (lowerType.includes('vacation') || lowerType.includes('break')) tone = 'green';

        const dayOfWeek = dStart.toLocaleDateString('en-US', { weekday: 'short' });
        const sText = dStart.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
        const eText = !Number.isNaN(dEnd.getTime())
          ? dEnd.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
          : sText;
        const dateRangeText = (!endIso || startIso === endIso) ? sText : `${sText} - ${eText}`;
        const durationDays = !Number.isNaN(dEnd.getTime())
          ? Math.max(1, Math.round((dEnd.getTime() - dStart.getTime()) / 86400000) + 1)
          : 1;
        const durationText = `${durationDays} ${durationDays === 1 ? 'Day' : 'Days'}`;

        const daysLeft = Math.ceil((dStart.getTime() - todayStart.getTime()) / 86400000);
        let badge;
        if (daysLeft <= 0) badge = 'Today';
        else if (daysLeft === 1) badge = 'Tomorrow';
        else badge = `In ${daysLeft} Days`;

        return {
          id: item.id || item.holidayId || `${name}-${startIso}-${idx}`,
          startIso,
          name,
          type,
          tone,
          dateRangeText,
          dayOfWeek,
          durationText,
          badge,
        };
      })
      .filter(Boolean)
      .sort((a, b) => a.startIso.localeCompare(b.startIso));
  }, [holidays]);

  const refresh = () => Promise.all([refreshOrders(), refreshInventory(), loadHrSummary()]);
  const name = user?.fullName || user?.name || user?.username || 'Staff';
  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good Morning' : hour < 17 ? 'Good Afternoon' : 'Good Evening';

  const cards = [
    {
      label: 'New Orders',
      value: todayOrders.filter((order) => isStatusPlaced(order.status)).length,
      note: 'Awaiting acceptance',
      icon: Clock,
      color: '#d97706',
      bg: '#fffbeb'
    },
    {
      label: 'Accepted Orders',
      value: todayOrders.filter((order) => isStatusAccepted(order.status)).length,
      note: 'Queued to start cooking',
      icon: CheckCircle2,
      color: '#0284c7',
      bg: '#f0f9ff'
    },
    {
      label: 'Preparing',
      value: todayOrders.filter((order) => isStatusPreparing(order.status)).length,
      note: 'Cooking at kitchen stations',
      icon: ChefHat,
      color: '#7c3aed',
      bg: '#f5f3ff'
    },
    {
      label: 'Ready for Pickup',
      value: todayOrders.filter((order) => isStatusReady(order.status)).length,
      note: 'Waiting at pickup counter',
      icon: BellRing,
      color: '#059669',
      bg: '#ecfdf5'
    }
  ];

  const todayInTime = todayAttendance?.inTime || todayAttendance?.InTime || '';
  const todayOutTime = todayAttendance?.outTime || todayAttendance?.OutTime || '';

  return (
    <div className="staff-admin-dashboard">
      <header className="staff-dashboard-header">
        <div className="staff-dashboard-title">
          <h1>
            <span aria-hidden="true">{String.fromCodePoint(0x2600, 0xFE0F)}</span> {greeting}, {name}!
          </h1>
          {activeOutletName ? (
            <span className="staff-outlet-badge">
              <Store size={13} />
              {activeOutletName}
            </span>
          ) : isUnassignedOutlet ? (
            <span className="staff-outlet-badge">
              <Store size={13} />
              No canteen assigned yet
            </span>
          ) : null}
        </div>
        <div className="staff-dashboard-actions">
          <span className="staff-updated">
            <Clock size={13} /> Live kitchen data
          </span>
          <Button
            variant="secondary"
            icon={RefreshCw}
            onClick={refresh}
            loading={ordersLoading || inventoryLoading || hrLoading}
          >
            Refresh Dashboard
          </Button>
        </div>
      </header>

      {(isUnassignedOutlet || ordersError || inventoryError) && (
        <div role="alert" className="staff-dashboard-error">
          {isUnassignedOutlet
            ? 'No canteen assigned yet. Please contact an administrator to assign you to a canteen outlet.'
            : (ordersError || inventoryError)}
        </div>
      )}

      <section className="staff-dashboard-kpis" aria-label="Canteen dashboard summary">
        {cards.map((card) => {
          const Icon = card.icon;
          return (
            <article className="staff-dashboard-kpi" key={card.label}>
              <span className="staff-kpi-icon" style={{ color: card.color, background: card.bg }}>
                <Icon size={17} />
              </span>
              <div className="staff-kpi-copy">
                <span className="staff-kpi-label">{card.label}</span>
                <div className="staff-kpi-value">{formatNumber(card.value)}</div>
                <span className="staff-kpi-note">{card.note}</span>
              </div>
            </article>
          );
        })}
      </section>

      <section className={styles.dashCardsGrid} aria-label="Kitchen dashboard details">
        {/* 1. Inventory Alerts -> Inventory Management */}
        <article className={styles.dashCard}>
          <div className={styles.dashCardHeader}>
            <div className={styles.dashCardTitleGroup}>
              <span className={styles.dashCardIcon}>
                <AlertTriangle size={15} />
              </span>
              <div className={styles.dashCardTitleCopy}>
                <strong>Inventory Alerts</strong>
                <small>Items requiring kitchen attention</small>
              </div>
            </div>
            <div className={styles.dashCardHeaderRight}>
              <span className={styles.dashCardCountPill}>{allInventoryAlerts.length} alerts</span>
              <Link className={styles.dashViewAllLink} to="/canteen-staff-dashboard/inventory">
                View All <ArrowRight size={12} />
              </Link>
            </div>
          </div>

          <div className={styles.dashCardBody}>
            {inventoryLoading && allInventoryAlerts.length === 0 ? (
              <div className={styles.dashCardState}>
                <span>Loading inventory alerts...</span>
              </div>
            ) : inventoryRestricted ? (
              <div className={styles.dashCardState}>
                <AlertCircle size={18} />
                <strong>Inventory access not enabled</strong>
                <span>Contact Canteen Admin to enable kitchen inventory access.</span>
              </div>
            ) : inventoryError ? (
              <div className={`${styles.dashCardState} ${styles.dashCardStateError}`}>
                <AlertCircle size={18} />
                <strong>Unable to load alerts</strong>
                <span>{inventoryError}</span>
              </div>
            ) : latestInventoryAlerts.length === 0 ? (
              <div className={styles.dashCardState}>
                <PackageCheck size={18} style={{ color: '#059669' }} />
                <strong>All ingredients are well-stocked</strong>
                <span>No low stock, out of stock, or expiring items detected.</span>
              </div>
            ) : (
              <div className={styles.dashPreviewList}>
                {latestInventoryAlerts.map(({ key, item, kind }) => (
                  <div className={styles.dashPreviewRow} key={key}>
                    <div className={styles.dashPreviewMain}>
                      <div className={styles.dashPreviewTitle}>
                        {item.ingredientName || item.itemName || item.name || 'Ingredient'}
                      </div>
                      <div className={styles.dashPreviewSub}>
                        Available: {item.availableQuantity ?? 0} {item.unit || 'units'}
                        {item.reorderLevel ? ` • Min: ${item.reorderLevel}` : ''}
                      </div>
                    </div>
                    <span
                      className={`${styles.dashTag} ${
                        kind === 'Out of Stock' || kind === 'Expired'
                          ? styles.dashTagDanger
                          : styles.dashTagWarning
                      }`}
                    >
                      {kind}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className={styles.dashCardFooter}>
            <span>
              {allInventoryAlerts.length > MAX_CARD_ITEMS
                ? `Showing latest ${MAX_CARD_ITEMS} of ${allInventoryAlerts.length}`
                : `${allInventoryAlerts.length} active alert${allInventoryAlerts.length === 1 ? '' : 's'}`}
            </span>
            <Link className={styles.dashCardFooterLink} to="/canteen-staff-dashboard/inventory">
              Open Inventory Management <ArrowRight size={11} />
            </Link>
          </div>
        </article>

        {/* 2. Live Order Kitchen Queue -> Kitchen Display (KDS) */}
        <article className={styles.dashCard}>
          <div className={styles.dashCardHeader}>
            <div className={styles.dashCardTitleGroup}>
              <span className={styles.dashCardIcon}>
                <Flame size={15} />
              </span>
              <div className={styles.dashCardTitleCopy}>
                <strong>Live Order Kitchen Queue</strong>
                <small>Latest active orders for preparation</small>
              </div>
            </div>
            <div className={styles.dashCardHeaderRight}>
              <Link className={styles.dashViewAllLink} to="/canteen-staff-dashboard/kitchen">
                View All <ArrowRight size={12} />
              </Link>
            </div>
          </div>

          <div className={styles.dashCardBody}>
            {ordersLoading && orders.length === 0 ? (
              <div className={styles.dashCardState}>
                <span>Loading live kitchen queue...</span>
              </div>
            ) : ordersError ? (
              <div className={`${styles.dashCardState} ${styles.dashCardStateError}`}>
                <AlertCircle size={18} />
                <strong>Unable to load kitchen orders</strong>
                <span>{ordersError}</span>
              </div>
            ) : latestKitchenQueue.length === 0 ? (
              <div className={styles.dashCardState}>
                <ChefHat size={18} />
                <strong>No active orders in live queue</strong>
                <span>New incoming orders will appear here automatically.</span>
              </div>
            ) : (
              <div className={styles.dashPreviewList}>
                {latestKitchenQueue.map((ord) => (
                  <div className={styles.dashPreviewRow} key={ord.id || ord.token}>
                    <div className={styles.dashPreviewMain}>
                      <div className={styles.dashPreviewTitleRow}>
                        <span className={styles.dashPreviewToken}>{ord.token || 'T-ORD'}</span>
                        <span className={styles.dashPreviewTitle}>
                          {ord.customer?.name || ord.customerName || 'Customer'}
                        </span>
                      </div>
                      <div className={styles.dashPreviewSub}>
                        {formatOrderItemsSummary(ord)} • {formatCurrency(ord.totalAmount ?? 0)}
                      </div>
                    </div>
                    <div className={styles.dashPreviewMeta}>
                      <StatusBadge status={ord.status} size="sm" />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className={styles.dashCardFooter}>
            <span>
              {activeKitchenQueue.length > MAX_CARD_ITEMS
                ? `Showing latest ${MAX_CARD_ITEMS} of ${activeKitchenQueue.length}`
                : `${activeKitchenQueue.length} active ticket${activeKitchenQueue.length === 1 ? '' : 's'}`}
            </span>
            <Link className={styles.dashCardFooterLink} to="/canteen-staff-dashboard/kitchen">
              Open Kitchen Display (KDS) <ArrowRight size={11} />
            </Link>
          </div>
        </article>

        {/* 3. Admin Requisitions -> Admin Requisitions / Stock Requests */}
        <article className={styles.dashCard}>
          <div className={styles.dashCardHeader}>
            <div className={styles.dashCardTitleGroup}>
              <span className={styles.dashCardIcon}>
                <PackagePlus size={15} />
              </span>
              <div className={styles.dashCardTitleCopy}>
                <strong>Admin Requisitions</strong>
                <small>Recent stock requests sent to Admin</small>
              </div>
            </div>
            <div className={styles.dashCardHeaderRight}>
              <Link className={styles.dashViewAllLink} to="/canteen-staff-dashboard/stock-requests">
                View All <ArrowRight size={12} />
              </Link>
            </div>
          </div>

          <div className={styles.dashCardBody}>
            {inventoryLoading && sortedRequisitions.length === 0 ? (
              <div className={styles.dashCardState}>
                <span>Loading stock requests...</span>
              </div>
            ) : inventoryRestricted ? (
              <div className={styles.dashCardState}>
                <AlertCircle size={18} />
                <strong>Stock requisitions unavailable</strong>
                <span>Inventory permissions are not enabled for your role.</span>
              </div>
            ) : inventoryError ? (
              <div className={`${styles.dashCardState} ${styles.dashCardStateError}`}>
                <AlertCircle size={18} />
                <strong>Unable to load requisitions</strong>
                <span>{inventoryError}</span>
              </div>
            ) : latestRequisitions.length === 0 ? (
              <div className={styles.dashCardState}>
                <PackagePlus size={18} />
                <strong>No stock requests yet</strong>
                <span>Submit an ingredient requisition to Canteen Admin.</span>
              </div>
            ) : (
              <div className={styles.dashPreviewList}>
                {latestRequisitions.map((request, index) => (
                  <div className={styles.dashPreviewRow} key={request.id || request.requestId || index}>
                    <div className={styles.dashPreviewMain}>
                      <div className={styles.dashPreviewTitle}>
                        {request.ingredientName || request.itemName || request.name || 'Stock request'}
                      </div>
                      <div className={styles.dashPreviewSub}>
                        Qty: {request.quantity ?? request.requestedQuantity ?? '—'} {request.unit || ''}
                        {request.createdAt || request.requestDate
                          ? ` • ${formatDate(request.createdAt || request.requestDate)}`
                          : ''}
                      </div>
                    </div>
                    <div className={styles.dashPreviewMeta}>
                      <StatusBadge status={request.status || 'Pending'} size="sm" />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className={styles.dashCardFooter}>
            <span>
              {sortedRequisitions.length > MAX_CARD_ITEMS
                ? `Showing latest ${MAX_CARD_ITEMS} of ${sortedRequisitions.length}`
                : `${sortedRequisitions.length} request${sortedRequisitions.length === 1 ? '' : 's'}`}
            </span>
            <Link className={styles.dashCardFooterLink} to="/canteen-staff-dashboard/stock-requests">
              + Submit Stock Requisition <ArrowRight size={11} />
            </Link>
          </div>
        </article>

        {/* 4. Expiry Tracking -> Expiry Tracking */}
        <article className={styles.dashCard}>
          <div className={styles.dashCardHeader}>
            <div className={styles.dashCardTitleGroup}>
              <span className={styles.dashCardIcon}>
                <CalendarDays size={15} />
              </span>
              <div className={styles.dashCardTitleCopy}>
                <strong>Expiry Tracking</strong>
                <small>Monitor ingredients nearing expiry</small>
              </div>
            </div>
            <div className={styles.dashCardHeaderRight}>
              <Link className={styles.dashViewAllLink} to="/canteen-staff-dashboard/inventory/expiry">
                View All <ArrowRight size={12} />
              </Link>
            </div>
          </div>

          <div className={styles.dashCardBody}>
            {inventoryLoading && previewExpiryPool.length === 0 ? (
              <div className={styles.dashCardState}>
                <span>Loading expiry tracking...</span>
              </div>
            ) : inventoryRestricted ? (
              <div className={styles.dashCardState}>
                <AlertCircle size={18} />
                <strong>Expiry tracking unavailable</strong>
                <span>Inventory permissions are not enabled for your role.</span>
              </div>
            ) : inventoryError ? (
              <div className={`${styles.dashCardState} ${styles.dashCardStateError}`}>
                <AlertCircle size={18} />
                <strong>Unable to load expiry records</strong>
                <span>{inventoryError}</span>
              </div>
            ) : (
              <>
                <div className={styles.dashSummaryPills}>
                  <div className={`${styles.dashSummaryPill} ${styles.dashSummaryPillDanger}`}>
                    <span>Expired</span>
                    <strong>{expirySummaryCounts.expired}</strong>
                  </div>
                  <div className={styles.dashSummaryPill}>
                    <span>Today</span>
                    <strong>{expirySummaryCounts.today}</strong>
                  </div>
                  <div className={styles.dashSummaryPill}>
                    <span>&le; 7 Days</span>
                    <strong>{expirySummaryCounts.sevenDays}</strong>
                  </div>
                </div>

                {latestExpiringItems.length === 0 ? (
                  <div className={styles.dashCardState}>
                    <CheckCircle2 size={18} style={{ color: '#059669' }} />
                    <strong>No batches nearing expiry</strong>
                    <span>All stocked ingredients are valid beyond 7 days.</span>
                  </div>
                ) : (
                  <div className={styles.dashPreviewList}>
                    {latestExpiringItems.map((item, idx) => (
                      <div className={styles.dashPreviewRow} key={item.id || item.itemCode || idx}>
                        <div className={styles.dashPreviewMain}>
                          <div className={styles.dashPreviewTitle}>{item.ingredientName}</div>
                          <div className={styles.dashPreviewSub}>
                            {item.batchNumber ? `Batch ${item.batchNumber} • ` : ''}
                            {item.expiryDate ? formatDate(item.expiryDate) : '—'}
                          </div>
                        </div>
                        <span
                          className={`${styles.dashTag} ${
                            item.urgencyTag === 'expired' || item.urgencyTag === 'today'
                              ? styles.dashTagDanger
                              : item.daysToExpiry <= 7
                                ? styles.dashTagWarning
                                : styles.dashTagSuccess
                          }`}
                        >
                          {item.urgencyTag === 'expired'
                            ? 'Expired'
                            : item.urgencyTag === 'today'
                              ? 'Expires Today'
                              : `${item.daysToExpiry}d left`}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>

          <div className={styles.dashCardFooter}>
            <span>
              {trackedExpiryItems.length > 3
                ? `Showing top 3 of ${trackedExpiryItems.length} batches`
                : `${trackedExpiryItems.length} tracked batch${trackedExpiryItems.length === 1 ? '' : 'es'}`}
            </span>
            <Link className={styles.dashCardFooterLink} to="/canteen-staff-dashboard/inventory/expiry">
              Open Expiry Tracking <ArrowRight size={11} />
            </Link>
          </div>
        </article>

        {/* 5. My Attendance (Current Month) -> Attendance Punch Logs */}
        <article className={styles.dashCard}>
          <div className={styles.dashCardHeader}>
            <div className={styles.dashCardTitleGroup}>
              <span className={styles.dashCardIcon}>
                <CheckCheck size={15} />
              </span>
              <div className={styles.dashCardTitleCopy}>
                <strong>My Attendance ({myAttendanceSummary.monthLabel})</strong>
                <small>Monthly attendance breakdown &amp; shift status</small>
              </div>
            </div>
          </div>

          <div className={styles.dashCardBody}>
            {hrLoading && !todayAttendance && attendanceLogs.length === 0 ? (
              <div className={styles.dashCardState}>
                <span>Loading monthly attendance...</span>
              </div>
            ) : hrErrors.attendance ? (
              <div className={`${styles.dashCardState} ${styles.dashCardStateError}`}>
                <AlertCircle size={18} />
                <strong>Unable to load attendance</strong>
                <span>{hrErrors.attendance}</span>
              </div>
            ) : (
              <>
                <div className={styles.attDonutRow}>
                  <div className={styles.attDonutWrap}>
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={myAttendanceSummary.donutData}
                          dataKey="value"
                          nameKey="name"
                          innerRadius="65%"
                          outerRadius="90%"
                          paddingAngle={myAttendanceSummary.donutData.filter((d) => d.value > 0).length > 1 ? 3 : 0}
                          stroke="var(--bg-surface, #ffffff)"
                          strokeWidth={2}
                        >
                          {myAttendanceSummary.donutData.map((entry) => (
                            <Cell key={entry.name} fill={entry.color} />
                          ))}
                        </Pie>
                        <Tooltip content={renderAttendanceTooltip} />
                      </PieChart>
                    </ResponsiveContainer>
                    <div className={styles.attDonutCenter}>
                      <strong>{myAttendanceSummary.rate}%</strong>
                      <span>PRESENT</span>
                    </div>
                  </div>

                  <div className={styles.attLegendVertical}>
                    <div className={styles.attLegendItem}>
                      <span className={`${styles.attDot} ${styles.attDotPresent}`} />
                      <span>
                        Present ({myAttendanceSummary.presentDays} {myAttendanceSummary.presentDays === 1 ? 'Day' : 'Days'})
                      </span>
                    </div>
                    <div className={styles.attLegendItem}>
                      <span className={`${styles.attDot} ${styles.attDotLeave}`} />
                      <span>
                        Leave ({myAttendanceSummary.leaves} {myAttendanceSummary.leaves === 1 ? 'Day' : 'Days'})
                      </span>
                    </div>
                    <div className={styles.attLegendItem}>
                      <span className={`${styles.attDot} ${styles.attDotHoliday}`} />
                      <span>
                        Holidays ({myAttendanceSummary.holidays} {myAttendanceSummary.holidays === 1 ? 'Day' : 'Days'})
                      </span>
                    </div>
                    <div className={styles.attLegendItem}>
                      <span className={`${styles.attDot} ${styles.attDotAbsent}`} />
                      <span>
                        Absent ({myAttendanceSummary.absentDays} {myAttendanceSummary.absentDays === 1 ? 'Day' : 'Days'})
                      </span>
                    </div>
                  </div>
                </div>

                <div className={styles.attKpiWrap}>
                  <div className={styles.attKpisRow}>
                    <Link to="/canteen-staff-dashboard/attendance" className={styles.attChip} title="Working Days this month">
                      <small>Working</small>
                      <strong>{myAttendanceSummary.workingDays} Days</strong>
                    </Link>
                    <Link to="/canteen-staff-dashboard/attendance" className={`${styles.attChip} ${styles.attChipPresent}`} title="Present Days">
                      <small>Present</small>
                      <strong>{myAttendanceSummary.presentDays} {myAttendanceSummary.presentDays === 1 ? 'Day' : 'Days'}</strong>
                    </Link>
                    <Link to="/canteen-staff-dashboard/attendance" className={`${styles.attChip} ${styles.attChipLeave}`} title="Leave Days">
                      <small>Leave</small>
                      <strong>{myAttendanceSummary.leaves} {myAttendanceSummary.leaves === 1 ? 'Day' : 'Days'}</strong>
                    </Link>
                    <Link to="/canteen-staff-dashboard/holidays" className={styles.attChip} title="Holidays this month">
                      <small>Holidays</small>
                      <strong>{myAttendanceSummary.holidays} {myAttendanceSummary.holidays === 1 ? 'Day' : 'Days'}</strong>
                    </Link>
                    <Link to="/canteen-staff-dashboard/leave" className={`${styles.attChip} ${styles.attChipBalance}`} title="Leave Balance">
                      <small>Balance</small>
                      <strong>{myAttendanceSummary.leaveBalance !== null ? `${myAttendanceSummary.leaveBalance} Days` : '—'}</strong>
                    </Link>
                  </div>

                  <div className={styles.attShiftSplitNote}>
                    <span>
                      Shift: <strong>{myAttendanceSummary.shiftLabel}</strong>
                    </span>
                    <span className={styles.attSplitDivider}>|</span>
                    <span>
                      Status:{' '}
                      <strong
                        style={{
                          color:
                            myAttendanceSummary.statusKey === 'punched_in'
                              ? '#22a447'
                              : myAttendanceSummary.statusKey === 'punched_out'
                                ? '#f59e0b'
                                : 'var(--text-secondary)',
                        }}
                      >
                        {myAttendanceSummary.statusKey === 'punched_in'
                          ? `Checked In (${myAttendanceSummary.inTime || '--'})`
                          : myAttendanceSummary.statusKey === 'punched_out'
                            ? `Checked Out (${myAttendanceSummary.outTime || '--'})`
                            : 'Not Checked In'}
                      </strong>
                    </span>
                  </div>
                </div>
              </>
            )}
          </div>

          <div className={styles.dashCardFooter}>
            <span>{myAttendanceSummary.monthLabel}</span>
            <Link className={styles.dashCardFooterLink} to="/canteen-staff-dashboard/attendance">
              View Punch Logs <ChevronRight size={13} />
            </Link>
          </div>
        </article>

        {/* 6. Upcoming Holidays -> Holiday Calendar */}
        <article className={styles.dashCard}>
          <div className={styles.dashCardHeader}>
            <div className={styles.dashCardTitleGroup}>
              <span className={styles.dashCardIcon}>
                <CalendarDays size={15} />
              </span>
              <div className={styles.dashCardTitleCopy}>
                <strong>Upcoming Holidays ({upcomingHolidaysList.length})</strong>
                <small>Applicable campus holidays &amp; schedule</small>
              </div>
            </div>
          </div>

          <div className={styles.dashCardBody}>
            {hrLoading && holidays.length === 0 ? (
              <div className={styles.dashCardState}>
                <span>Loading upcoming holidays...</span>
              </div>
            ) : hrErrors.holidays ? (
              <div className={`${styles.dashCardState} ${styles.dashCardStateError}`}>
                <AlertCircle size={18} />
                <strong>Unable to load holidays</strong>
                <span>{hrErrors.holidays}</span>
              </div>
            ) : upcomingHolidaysList.length === 0 ? (
              <div className={styles.dashCardState}>
                <CalendarDays size={18} />
                <strong>No upcoming holidays scheduled</strong>
                <span>Scheduled campus holidays will appear here automatically.</span>
              </div>
            ) : (
              <div className={styles.holidayListScroll}>
                {upcomingHolidaysList.map((item) => {
                  const toneIconClass =
                    item.tone === 'orange'
                      ? styles.holidayToneOrange
                      : item.tone === 'cyan'
                        ? styles.holidayToneCyan
                        : item.tone === 'green'
                          ? styles.holidayToneGreen
                          : styles.holidayToneViolet;
                  const tonePillClass =
                    item.tone === 'orange'
                      ? styles.holidayPillOrange
                      : item.tone === 'cyan'
                        ? styles.holidayPillCyan
                        : item.tone === 'green'
                          ? styles.holidayPillGreen
                          : styles.holidayPillViolet;

                  return (
                    <div key={item.id} className={styles.holidayItem}>
                      <span className={`${styles.holidayListIcon} ${toneIconClass}`}>
                        <CalendarDays size={14} />
                      </span>
                      <div className={styles.holidayInfoContent}>
                        <div className={styles.holidayTitleRow}>
                          <strong>{item.name}</strong>
                          <span className={`${styles.holidayTypePill} ${tonePillClass}`}>{item.type}</span>
                        </div>
                        <small className={styles.holidayMeta}>
                          <span>{item.dateRangeText}</span>
                          {item.dayOfWeek ? <span>• {item.dayOfWeek}</span> : null}
                          <span className={styles.holidayDurationBadge}>{item.durationText}</span>
                        </small>
                      </div>
                      <span className={`${styles.holidayCountdownBadge} ${tonePillClass}`}>{item.badge}</span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className={styles.dashCardFooter}>
            <span>
              {upcomingHolidaysList.length > 0
                ? `${upcomingHolidaysList.length} upcoming holiday${upcomingHolidaysList.length === 1 ? '' : 's'}`
                : 'Campus holiday calendar'}
            </span>
            <Link className={styles.dashCardFooterLink} to="/canteen-staff-dashboard/holidays">
              View Holiday Calendar <ChevronRight size={13} />
            </Link>
          </div>
        </article>
      </section>
    </div>
  );
};

export default StaffDashboardPage;
