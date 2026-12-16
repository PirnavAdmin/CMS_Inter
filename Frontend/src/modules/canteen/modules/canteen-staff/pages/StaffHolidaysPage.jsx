import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CalendarDays,
  Calendar,
  Flag,
  Sparkles,
  CheckCircle2,
  Clock,
  ChevronLeft,
  ChevronRight,
  Eye,
  RefreshCw,
  AlertCircle,
  List,
} from 'lucide-react';
import { useAuth } from '../../../app/providers/AuthProvider';
import { PageHeader } from '../../../components/common/PageHeader';
import { StatCard } from '../../../components/common/StatCard';
import { Card } from '../../../components/common/Card';
import { Button } from '../../../components/common/Button';
import { StatusBadge } from '../../../components/common/StatusBadge';
import { EmptyState } from '../../../components/common/EmptyState';
import { SearchInput } from '../../../components/common/SearchInput';
import { Modal } from '../../../components/modals/Modal';
import { staffHrService } from '../services/staffHrService';
import styles from '../styles/staff.module.css';

const PERIOD_FILTERS = ['All', 'Upcoming', 'Ongoing', 'Previous'];
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const getHolidayStart = (h) => String(h.startDate || h.StartDate || h.holidayDate || h.HolidayDate || '').slice(0, 10);
const getHolidayEnd = (h) => String(h.endDate || h.EndDate || getHolidayStart(h)).slice(0, 10);
const getHolidayName = (h) => h.holidayName || h.HolidayName || h.name || h.Name || 'Holiday';
const getHolidayType = (h) => h.holidayType || h.HolidayType || h.type || 'Other';

const todayIso = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
};

const getHolidayStatus = (h) => {
  const today = todayIso();
  const start = getHolidayStart(h);
  const end = getHolidayEnd(h);
  if (!start) return 'Upcoming';
  if (end < today) return 'Previous';
  if (start > today) return 'Upcoming';
  return 'Ongoing';
};

const formatDate = (iso) => {
  if (!iso) return '—';
  const d = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
};

const toCalendarKey = (year, monthIndex, day) =>
  `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;

export const StaffHolidaysPage = () => {
  const { user } = useAuth();

  const [holidays, setHolidays] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [viewMode, setViewMode] = useState('list'); // 'list' | 'calendar'
  const [periodFilter, setPeriodFilter] = useState('All');
  const [typeFilter, setTypeFilter] = useState('All');
  const [monthFilter, setMonthFilter] = useState('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedHoliday, setSelectedHoliday] = useState(null);

  const [calendarCursor, setCalendarCursor] = useState(() => {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() };
  });

  const loadHolidays = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const list = await staffHrService.getApplicableHolidays({
        campusId: user?.campusId || undefined,
      });
      const sorted = [...list].sort((a, b) => getHolidayStart(a).localeCompare(getHolidayStart(b)));
      setHolidays(sorted);
    } catch (err) {
      setHolidays([]);
      setError(staffHrService.getErrorMessage(err, 'Failed to load applicable holidays.'));
    } finally {
      setLoading(false);
    }
  }, [user?.campusId]);

  useEffect(() => {
    loadHolidays();
  }, [loadHolidays]);

  const typeOptions = useMemo(() => {
    const set = new Set();
    holidays.forEach((h) => {
      const t = getHolidayType(h);
      if (t) set.add(t);
    });
    return ['All', ...Array.from(set).sort()];
  }, [holidays]);

  const counts = useMemo(() => {
    const upcoming = holidays.filter((h) => ['Upcoming', 'Ongoing'].includes(getHolidayStatus(h))).length;
    const previous = holidays.filter((h) => getHolidayStatus(h) === 'Previous').length;
    const national = holidays.filter((h) => getHolidayType(h).toLowerCase().includes('national')).length;
    const festival = holidays.filter((h) => getHolidayType(h).toLowerCase().includes('festival')).length;
    return { total: holidays.length, upcoming, previous, national, festival };
  }, [holidays]);

  const filteredHolidays = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return holidays.filter((h) => {
      const st = getHolidayStatus(h);
      if (periodFilter !== 'All' && st !== periodFilter) return false;
      if (typeFilter !== 'All' && getHolidayType(h).toLowerCase() !== typeFilter.toLowerCase()) return false;
      if (monthFilter !== 'All' && getHolidayStart(h).slice(5, 7) !== monthFilter) return false;
      if (q) {
        const hay = [
          getHolidayName(h),
          getHolidayType(h),
          h.description,
          getHolidayStart(h),
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [holidays, periodFilter, typeFilter, monthFilter, searchQuery]);

  const calendarCells = useMemo(() => {
    const { year, month } = calendarCursor;
    const firstDay = new Date(year, month, 1);
    const startOffset = firstDay.getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();

    const holidaysByDate = new Map();
    filteredHolidays.forEach((h) => {
      const start = getHolidayStart(h);
      const end = getHolidayEnd(h);
      if (!start) return;
      const cur = new Date(`${start}T00:00:00`);
      const last = new Date(`${end}T00:00:00`);
      if (Number.isNaN(cur.getTime()) || Number.isNaN(last.getTime())) return;
      while (cur <= last) {
        const key = toCalendarKey(cur.getFullYear(), cur.getMonth(), cur.getDate());
        const arr = holidaysByDate.get(key) || [];
        arr.push(h);
        holidaysByDate.set(key, arr);
        cur.setDate(cur.getDate() + 1);
      }
    });

    const cells = [];
    for (let i = 0; i < startOffset; i += 1) cells.push(null);
    for (let day = 1; day <= daysInMonth; day += 1) {
      const key = toCalendarKey(year, month, day);
      cells.push({ day, key, items: holidaysByDate.get(key) || [] });
    }
    return cells;
  }, [calendarCursor, filteredHolidays]);

  const shiftMonth = (delta) => {
    setCalendarCursor((prev) => {
      const next = new Date(prev.year, prev.month + delta, 1);
      return { year: next.getFullYear(), month: next.getMonth() };
    });
  };

  const monthTitle = new Date(calendarCursor.year, calendarCursor.month, 1).toLocaleDateString('en-IN', {
    month: 'long',
    year: 'numeric',
  });

  return (
    <div className={styles.holidaysPage}>
      <PageHeader
        title="My Holidays"
        description="Review academic holidays and scheduled college closures."
        actions={
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <Button
              variant={viewMode === 'list' ? 'primary' : 'secondary'}
              size="sm"
              icon={List}
              onClick={() => setViewMode('list')}
            >
              List View
            </Button>
            <Button
              variant={viewMode === 'calendar' ? 'primary' : 'secondary'}
              size="sm"
              icon={Calendar}
              onClick={() => setViewMode('calendar')}
            >
              Calendar View
            </Button>
            <Button variant="secondary" size="sm" icon={RefreshCw} loading={loading} onClick={loadHolidays}>
              Refresh
            </Button>
          </div>
        }
      />

      <section className={styles.holidayStats} aria-label="Holiday summary">
        <StatCard title="Total Holidays" value={counts.total} icon={CalendarDays} />
        <StatCard title="National Holidays" value={counts.national} icon={Flag} />
        <StatCard title="Festival Holidays" value={counts.festival} icon={Sparkles} color="var(--color-warning)" bgColor="var(--color-warning-bg)" />
        <StatCard title="Upcoming Holidays" value={counts.upcoming} icon={Clock} color="var(--color-accent)" />
        <StatCard title="Completed Holidays" value={counts.previous} icon={CheckCircle2} color="var(--color-success)" bgColor="var(--color-success-bg)" />
      </section>
      {/* Filters & Content */}
      <Card
        title={viewMode === 'calendar' ? `Holiday Calendar - ${monthTitle}` : 'Holiday List'}
        subtitle={`${filteredHolidays.length} applicable holiday(s)`}
        actions={
          <span className={styles.holidayFilterCount}>{filteredHolidays.length} applicable holidays</span>
        }
      >
        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', marginBottom: '16px', alignItems: 'center' }}>
          <div style={{ flex: '1 1 240px' }}>
            <SearchInput
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search holiday name, type, or description..."
            />
          </div>
          <select value={monthFilter} onChange={(e) => setMonthFilter(e.target.value)} aria-label="Filter by month" style={{ padding: '8px 12px', minWidth: '170px' }}>
            <option value="All">All Months</option>
            {Array.from({ length: 12 }, (_, i) => <option key={i + 1} value={String(i + 1).padStart(2, '0')}>{new Date(2020, i, 1).toLocaleDateString('en-IN', { month: 'long' })}</option>)}
          </select>
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            aria-label="Filter by holiday type"
            style={{ padding: '8px 12px', minWidth: '170px' }}
          >
            {typeOptions.map((opt) => (
              <option key={opt} value={opt}>
                {opt === 'All' ? 'All Holiday Types' : opt}
              </option>
            ))}
          </select>
          <select value={periodFilter} onChange={(e) => setPeriodFilter(e.target.value)} aria-label="Filter by status" style={{ padding: '8px 12px', minWidth: '170px' }}>
            {PERIOD_FILTERS.map((status) => <option key={status} value={status}>{status === 'All' ? 'All Statuses' : status}</option>)}
          </select>
        </div>

        {loading ? (
          <div style={{ padding: '32px 0', textAlign: 'center', color: 'var(--text-muted)' }}>
            Loading holidays...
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
            <Button size="sm" variant="secondary" onClick={loadHolidays}>
              Retry
            </Button>
          </div>
        ) : viewMode === 'calendar' ? (
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
              <Button size="sm" variant="secondary" icon={ChevronLeft} onClick={() => shiftMonth(-1)}>
                Previous Month
              </Button>
              <strong style={{ fontSize: '15px', color: 'var(--text-primary)' }}>{monthTitle}</strong>
              <Button size="sm" variant="secondary" icon={ChevronRight} iconPosition="right" onClick={() => shiftMonth(1)}>
                Next Month
              </Button>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', gap: '6px' }}>
              {WEEKDAYS.map((wd) => (
                <div
                  key={wd}
                  style={{
                    textAlign: 'center',
                    fontSize: '11.5px',
                    fontWeight: 700,
                    color: 'var(--text-muted)',
                    padding: '6px 0',
                  }}
                >
                  {wd}
                </div>
              ))}
              {calendarCells.map((cell, idx) =>
                !cell ? (
                  <div key={`empty-${idx}`} style={{ minHeight: '76px' }} />
                ) : (
                  <div
                    key={cell.key}
                    style={{
                      minHeight: '76px',
                      padding: '6px',
                      borderRadius: 'var(--border-radius-md)',
                      border: `1px solid ${cell.key === todayIso() ? 'var(--color-primary)' : 'var(--border-color)'}`,
                      backgroundColor: cell.items.length > 0 ? 'var(--color-primary-light)' : 'var(--bg-app)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '4px',
                    }}
                  >
                    <span style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-primary)' }}>
                      {cell.day}
                    </span>
                    {cell.items.map((h, i) => (
                      <button
                        key={h.id || i}
                        type="button"
                        onClick={() => setSelectedHoliday(h)}
                        style={{
                          textAlign: 'left',
                          fontSize: '10.5px',
                          fontWeight: 600,
                          padding: '2px 5px',
                          borderRadius: '4px',
                          backgroundColor: 'var(--color-primary)',
                          color: '#ffffff',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                        title={getHolidayName(h)}
                      >
                        {getHolidayName(h)}
                      </button>
                    ))}
                  </div>
                )
              )}
            </div>
          </div>
        ) : filteredHolidays.length === 0 ? (
          <EmptyState
            icon={CalendarDays}
            title="No holidays found"
            description="No applicable holidays match your search or selected filters."
          />
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px' }}>
              <thead>
                <tr style={{ borderBottom: '1px solid var(--border-color)', textAlign: 'left', color: 'var(--text-muted)' }}>
                  <th style={{ padding: '10px 12px', fontWeight: 600 }}>Holiday Name</th>
                  <th style={{ padding: '10px 12px', fontWeight: 600 }}>Date</th>
                  <th style={{ padding: '10px 12px', fontWeight: 600 }}>Type</th>
                  <th style={{ padding: '10px 12px', fontWeight: 600 }}>Applies To</th>
                  <th style={{ padding: '10px 12px', fontWeight: 600 }}>Description</th>
                  <th style={{ padding: '10px 12px', fontWeight: 600 }}>Status</th>
                  <th style={{ padding: '10px 12px', fontWeight: 600 }}>Action</th>
                </tr>
              </thead>
              <tbody>
                {filteredHolidays.map((h, idx) => {
                  const start = getHolidayStart(h);
                  const end = getHolidayEnd(h);
                  const st = getHolidayStatus(h);
                  return (
                    <tr key={h.id || idx} style={{ borderBottom: '1px solid var(--border-color-subtle)' }}>
                      <td style={{ padding: '12px', fontWeight: 600, color: 'var(--text-primary)' }}>
                        {getHolidayName(h)}
                      </td>
                      <td style={{ padding: '12px', color: 'var(--text-secondary)', whiteSpace: 'nowrap' }}>
                        {end && end !== start ? `${formatDate(start)} – ${formatDate(end)}` : formatDate(start)}
                      </td>
                      <td style={{ padding: '12px', color: 'var(--text-secondary)' }}>{getHolidayType(h)}</td>
                      <td style={{ padding: '12px', color: 'var(--text-secondary)' }}>{h.appliesTo || h.AppliesTo || 'All Students & Staff'}</td>
                      <td style={{ padding: '12px', color: 'var(--text-secondary)', maxWidth: '280px' }}>
                        {h.description || '—'}
                      </td>
                      <td style={{ padding: '12px' }}>
                        <StatusBadge status={st === 'Previous' ? 'Completed' : st} size="sm" />
                      </td>
                      <td style={{ padding: '12px' }}>
                        <Button size="sm" variant="secondary" icon={Eye} onClick={() => setSelectedHoliday(h)}>
                          Details
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Holiday Details Modal */}
      <Modal
        isOpen={Boolean(selectedHoliday)}
        onClose={() => setSelectedHoliday(null)}
        title={selectedHoliday ? getHolidayName(selectedHoliday) : 'Holiday Details'}
        respectNavbar
      >
        {selectedHoliday && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', fontSize: '13.5px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: 'var(--text-muted)' }}>Date</span>
              <strong>
                {(() => {
                  const s = getHolidayStart(selectedHoliday);
                  const e = getHolidayEnd(selectedHoliday);
                  return e && e !== s ? `${formatDate(s)} – ${formatDate(e)}` : formatDate(s);
                })()}
              </strong>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: 'var(--text-muted)' }}>Holiday Type</span>
              <span>{getHolidayType(selectedHoliday)}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: 'var(--text-muted)' }}>Applies To</span>
              <span>{selectedHoliday.appliesTo || 'All Staff'}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ color: 'var(--text-muted)' }}>Status</span>
              <StatusBadge status={getHolidayStatus(selectedHoliday) === 'Previous' ? 'Past' : getHolidayStatus(selectedHoliday)} />
            </div>
            <div>
              <div style={{ color: 'var(--text-muted)', marginBottom: '4px' }}>Description</div>
              <div style={{ padding: '10px', borderRadius: 'var(--border-radius-md)', backgroundColor: 'var(--bg-app)', border: '1px solid var(--border-color)' }}>
                {selectedHoliday.description || 'No description provided.'}
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};

export default StaffHolidaysPage;
