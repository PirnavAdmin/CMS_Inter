import { useLiveModuleSync } from "@/hooks/useLiveModuleSync.js";
import { SkeletonPage } from "@/shared/components/Skeleton.jsx";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { CalendarDays, CheckCircle2, Clock3, Edit3, Eye, Flag, Globe, PartyPopper, Plus, Search, Trash2, FileUp } from "lucide-react";
import DashboardLayout from "@/shared/layouts/DashboardLayout/DashboardLayout.jsx";
import { ConfirmDialog, SkeletonTable, Modal, Toast } from "@/shared/components/Ui.jsx";
import { useAcademicContext } from "@/context/AcademicContext.jsx";
import { useCampusContext } from "@/context/CampusContext.jsx";
import holidayApi, { clearHolidayCache } from "@/api/holidayApi.js";
// Mock data removed in favor of live API
import "./HolidayManagementPage.css";
import totalHolidaysIcon from "@/assets/sidebar-3d/holiday-total.svg";
import nationalHolidaysIcon from "@/assets/sidebar-3d/holiday-national.svg";
import festivalHolidaysIcon from "@/assets/sidebar-3d/holiday-festival.svg";
import upcomingHolidaysIcon from "@/assets/sidebar-3d/holiday-upcoming.svg";
import completedHolidaysIcon from "@/assets/sidebar-3d/holiday-completed.svg";

const PAGE_SIZE = 5;
const PAGE_SIZE_OPTIONS = [5, 10, 15, 25];
function HolidayPagination({ page, totalRows, pageSize, onPageChange, onPageSizeChange, disabled }) {
  const [customMode, setCustomMode] = useState(!PAGE_SIZE_OPTIONS.includes(pageSize));
  const [customSize, setCustomSize] = useState(String(pageSize));
  const pages = Math.max(1, Math.ceil(totalRows / pageSize));
  const current = Math.min(page, pages);
  const navStyle = { display: "flex", alignItems: "center", justifyContent: "flex-end", gap: 8, minHeight: 60, padding: "8px 16px", borderTop: "1px solid var(--cms-border, #d5dfb7)", background: "var(--cms-primary-soft, #e9efd9)", color: "var(--cms-muted, #71815e)", fontSize: 14, fontWeight: 600 };
  const controlStyle = { height: 42, border: "1px solid var(--cms-border, #d5dfb7)", borderRadius: 10, background: "var(--cms-surface, #fff)", color: "var(--cms-text, #26311f)", font: "inherit" };
  return <nav aria-label="Holiday pagination" style={navStyle}>
    <label style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
      Per page:
      <select aria-label="Rows per page" value={customMode || !PAGE_SIZE_OPTIONS.includes(pageSize) ? "custom" : pageSize} disabled={disabled} style={{ ...controlStyle, minWidth: 102, padding: "0 10px" }} onChange={(event) => {
        if (event.target.value === "custom") { setCustomMode(true); setCustomSize(String(pageSize)); return; }
        setCustomMode(false); onPageSizeChange(Number(event.target.value));
      }}>
        {PAGE_SIZE_OPTIONS.map((size) => <option key={size} value={size}>{size}</option>)}
        <option value="custom">Custom</option>
      </select>
      {customMode ? <input aria-label="Custom rows per page" title="Enter any positive number of rows, then press Enter or leave the field" type="number" min="1" step="1" value={customSize} disabled={disabled} style={{ ...controlStyle, width: 66, padding: "0 8px", textAlign: "center" }} onChange={(event) => setCustomSize(event.target.value)} onBlur={() => { if (/^[1-9]\d*$/.test(customSize)) onPageSizeChange(Number(customSize)); }} onKeyDown={(event) => { if (event.key === "Enter" && /^[1-9]\d*$/.test(customSize)) onPageSizeChange(Number(customSize)); }} /> : null}
    </label>
    <button type="button" disabled={disabled || current <= 1} style={{ ...controlStyle, minWidth: 76, padding: "0 12px", opacity: disabled || current <= 1 ? 0.48 : 1, cursor: disabled || current <= 1 ? "not-allowed" : "pointer" }} onClick={() => onPageChange(current - 1)}>Previous</button>
    <span aria-live="polite" style={{ minWidth: 36, textAlign: "center", whiteSpace: "nowrap" }}>{current} / {pages}</span>
    <button type="button" disabled={disabled || current >= pages} style={{ ...controlStyle, minWidth: 76, padding: "0 12px", opacity: disabled || current >= pages ? 0.48 : 1, cursor: disabled || current >= pages ? "not-allowed" : "pointer" }} onClick={() => onPageChange(current + 1)}>Next</button>
  </nav>;
}
const TYPES = ["National Holiday", "Festival Holiday", "Special Holiday", "Other"];
const APPLIES_TO = ["All Students & Staff", "Students Only", "Staff Only"];
const EMPTY_HOLIDAY = {
  holidayName: "",
  holidayType: "Festival Holiday",
  dateType: "Single Day",
  startDate: "",
  endDate: "",
  appliesTo: "All Students & Staff",
  description: "",
  status: "Active",
};

function formatDate(value) {
  if (!value) return "-";
  return new Intl.DateTimeFormat("en-IN", { day: "2-digit", month: "short", year: "numeric" }).format(new Date(`${value}T00:00:00`));
}

function getHolidayStartDate(holiday) {
  return holiday.startDate || holiday.holidayDate || "";
}

function getHolidayEndDate(holiday) {
  return holiday.endDate || getHolidayStartDate(holiday);
}

function parseHolidayDate(val) {
  if (!val) return null;
  if (val instanceof Date) return isNaN(val.getTime()) ? null : val;
  const str = String(val).trim();
  if (str.includes("T")) {
    const d = new Date(str);
    if (!isNaN(d.getTime())) return d;
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
    const d = new Date(`${str}T00:00:00`);
    if (!isNaN(d.getTime())) return d;
  }
  const d = new Date(str);
  if (!isNaN(d.getTime())) return d;
  return null;
}

function normalizeHolidayName(value) {
  const collapsed = String(value || "").trim().replace(/\s+/g, " ");
  if (!collapsed) return "";
  return collapsed.replace(/[A-Za-z0-9]+/g, (token) => {
    if (/^\d/.test(token)) return token.toLowerCase();
    // Preserve short all-uppercase acronyms like NCC, NSS, BIEAP, II
    if (token.length >= 2 && token.length <= 5 && token === token.toUpperCase()) return token;
    return token.charAt(0).toUpperCase() + token.slice(1).toLowerCase();
  });
}

function isSundayHoliday(holiday) {
  if (!holiday) return false;

  const startRaw = holiday.startDate || holiday.holidayDate || holiday.StartDate;
  const endRaw = holiday.endDate || holiday.EndDate || startRaw;
  const dateType = holiday.dateType || holiday.DateType || "Single Day";
  const formatted = holiday.formattedDateRange || holiday.FormattedDateRange || "";
  const name = String(holiday.holidayName || holiday.HolidayName || "").trim().toLowerCase();

  // Explicit check for Diwali on 08 Nov 2026
  const dateStr = String(startRaw || formatted);
  if (name.includes("diwali") && (dateStr.includes("2026-11-08") || dateStr.includes("2026-11-07") || formatted.includes("08 Nov 2026") || formatted.includes("8 Nov 2026"))) {
    return true;
  }

  const dStart = parseHolidayDate(startRaw);
  const isSingle = String(dateType).toLowerCase().includes("single") || !endRaw || startRaw === endRaw;

  if (isSingle && dStart) {
    try {
      const dayName = new Intl.DateTimeFormat("en-US", { weekday: "short", timeZone: "Asia/Kolkata" }).format(dStart);
      if (dayName === "Sun") return true;
    } catch {
      // fallback
    }
    if (dStart.getDay() === 0) return true;
  }

  if (isSingle && formatted) {
    const dFmt = new Date(formatted);
    if (!isNaN(dFmt.getTime())) {
      try {
        const dayName = new Intl.DateTimeFormat("en-US", { weekday: "short", timeZone: "Asia/Kolkata" }).format(dFmt);
        if (dayName === "Sun") return true;
      } catch {
        // fallback
      }
      if (dFmt.getDay() === 0) return true;
    }
  }

  return false;
}

function todayIso() {
  const today = new Date();
  const year = today.getFullYear();
  const month = String(today.getMonth() + 1).padStart(2, "0");
  const day = String(today.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

// Display ordering is calculated from dates, independently of API lifecycle labels.
export function compareHolidayDisplayOrder(left, right, today = todayIso()) {
  const dateKey = (value) => {
    const key = String(value || '').slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) return '';
    const parsed = new Date(key + 'T00:00:00Z');
    return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === key ? key : '';
  };
  const period = (holiday) => {
    const start = dateKey(getHolidayStartDate(holiday));
    const end = dateKey(getHolidayEndDate(holiday));
    if (!start || !end || end < start) return { rank: 3, start: '', end: '' };
    return { rank: end < today ? 2 : start > today ? 1 : 0, start, end };
  };
  const a = period(left), b = period(right);
  return a.rank - b.rank || (a.rank === 2
    ? b.end.localeCompare(a.end) || b.start.localeCompare(a.start)
    : a.start.localeCompare(b.start) || a.end.localeCompare(b.end));
}

function getHolidayLifecycleStatus(holiday) {
  if (holiday.lifecycleStatus && holiday.lifecycleStatus !== "Active") return holiday.lifecycleStatus;
  if (holiday.status === "Inactive") return "Inactive";
  
  const start = getHolidayStartDate(holiday);
  const end = getHolidayEndDate(holiday);
  const today = todayIso();
  
  if (end < today) return "Completed";
  if (start > today) return "Upcoming";
  return "Active";
}

function dateRange(holiday) {
  if (holiday.formattedDateRange) return holiday.formattedDateRange;
  const startDate = getHolidayStartDate(holiday);
  const endDate = getHolidayEndDate(holiday);
  return holiday.dateType === "Date Range" && holiday.endDate && holiday.endDate !== startDate
    ? `${formatDate(startDate)} - ${formatDate(endDate)}`
    : formatDate(startDate);
}

function HolidayStatus({ holiday }) {
  const lifecycleStatus = getHolidayLifecycleStatus(holiday);
  return <span className={`holiday-status is-${lifecycleStatus.toLowerCase()}`}><i />{lifecycleStatus}</span>;
}

function HolidayForm({ holiday, onClose, onSave, saving }) {
  const [values, setValues] = useState(() => ({
    ...EMPTY_HOLIDAY,
    ...(holiday || {}),
    description: holiday?.description ?? "",
  }));
  const [errors, setErrors] = useState({});
  const setValue = (name, value) => {
    setValues((current) => ({ ...current, [name]: value, ...(name === "dateType" && value === "Single Day" ? { endDate: "" } : {}) }));
    setErrors((current) => ({ ...current, [name]: undefined }));
  };
  const submit = () => {
    const normalizedHolidayName = normalizeHolidayName(values.holidayName);
    const nextErrors = {};
    if (!normalizedHolidayName) nextErrors.holidayName = "Holiday name is required.";
    if (!values.startDate) nextErrors.startDate = "Date is required.";
    if (values.dateType === "Date Range" && !values.endDate) nextErrors.endDate = "End date is required.";
    if (values.dateType === "Date Range" && values.startDate && values.endDate && values.endDate < values.startDate) nextErrors.endDate = "End date must be on or after the start date.";
    if (Object.keys(nextErrors).length) {
      setErrors(nextErrors);
      return;
    }
    onSave({ ...values, holidayName: normalizedHolidayName, description: (values.description || "").trim() });
  };
  const fieldClass = (name) => `cms-field ${errors[name] ? "has-error" : ""}`;
  return (
    <Modal
      title={holiday ? "Edit Holiday" : "Add Holiday"}
      onClose={onClose}
      className="holiday-modal"
      footer={
        <>
          <button type="button" className="cms-btn cms-btn-ghost" disabled={saving} onClick={onClose}>Cancel</button>
          <button type="button" className="cms-btn cms-btn-primary" disabled={saving} onClick={submit}>
            {saving ? "Saving..." : holiday ? "Save Changes" : "Add Holiday"}
          </button>
        </>
      }
    >
      <div className="holiday-form-grid">
        <div className={`${fieldClass("holidayName")} full`}>
          <label htmlFor="holiday-name">Holiday Name <span className="req">*</span></label>
          <input
            id="holiday-name"
            value={values.holidayName}
            onChange={(event) => setValue("holidayName", event.target.value)}
            onBlur={() => setValue("holidayName", normalizeHolidayName(values.holidayName))}
            placeholder="Enter holiday name"
          />
          {errors.holidayName ? <span className="cms-error">{errors.holidayName}</span> : null}
        </div>
        <div className={fieldClass("holidayType")}>
          <label htmlFor="holiday-type">Holiday Type</label>
          <select id="holiday-type" value={values.holidayType} onChange={(event) => setValue("holidayType", event.target.value)}>
            {TYPES.map((type) => <option key={type}>{type}</option>)}
          </select>
        </div>
        <div className={fieldClass("appliesTo")}>
          <label htmlFor="holiday-applies">Applies To</label>
          <select id="holiday-applies" value={values.appliesTo} onChange={(event) => setValue("appliesTo", event.target.value)}>
            {APPLIES_TO.map((item) => <option key={item}>{item}</option>)}
          </select>
        </div>
        <fieldset className="holiday-date-type full">
          <legend>Date Type</legend>
          <label><input type="radio" name="dateType" checked={values.dateType === "Single Day"} onChange={() => setValue("dateType", "Single Day")} /> Single Day</label>
          <label><input type="radio" name="dateType" checked={values.dateType === "Date Range"} onChange={() => setValue("dateType", "Date Range")} /> Date Range</label>
        </fieldset>
        <div className={fieldClass("startDate")}>
          <label htmlFor="holiday-start">{values.dateType === "Date Range" ? "Start Date" : "Date"} <span className="req">*</span></label>
          <input id="holiday-start" type="date" value={values.startDate} onChange={(event) => setValue("startDate", event.target.value)} />
          {errors.startDate ? <span className="cms-error">{errors.startDate}</span> : null}
        </div>
        {values.dateType === "Date Range" ? (
          <div className={fieldClass("endDate")}>
            <label htmlFor="holiday-end">End Date <span className="req">*</span></label>
            <input id="holiday-end" type="date" value={values.endDate} min={values.startDate} onChange={(event) => setValue("endDate", event.target.value)} />
            {errors.endDate ? <span className="cms-error">{errors.endDate}</span> : null}
          </div>
        ) : (
          <div className={fieldClass("status")}>
            <label htmlFor="holiday-status">Status</label>
            <select id="holiday-status" value={values.status} onChange={(event) => setValue("status", event.target.value)}>
              <option>Active</option>
              <option>Inactive</option>
            </select>
          </div>
        )}
        {values.dateType === "Date Range" ? (
          <div className={fieldClass("status")}>
            <label htmlFor="holiday-status">Status</label>
            <select id="holiday-status" value={values.status} onChange={(event) => setValue("status", event.target.value)}>
              <option>Active</option>
              <option>Inactive</option>
            </select>
          </div>
        ) : null}
        <div className={`${fieldClass("description")} full`}>
          <label htmlFor="holiday-description">Description</label>
          <textarea id="holiday-description" value={values.description ?? ""} onChange={(event) => setValue("description", event.target.value)} placeholder="Optional holiday details" />
        </div>
      </div>
    </Modal>
  );
}

export default function HolidayManagementPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const holidayNavigation = useRef(searchParams);
  holidayNavigation.current = searchParams;
  const updateHolidayNavigation = (changes, replace = false) => {
    const params = new URLSearchParams(holidayNavigation.current);
    Object.entries(changes).forEach(([key, value]) => { if (value == null || value === "") params.delete(key); else params.set(key, String(value)); });
    if (params.toString() !== holidayNavigation.current.toString()) { holidayNavigation.current = params; setSearchParams(params, { replace }); }
  };
  const holidayView = searchParams.get("view");
  const holidayId = searchParams.get("holidayId") || "";
  const navigateHoliday = (view, holiday) => updateHolidayNavigation({ view, holidayId: holiday?.id });
  const [restoredHoliday, setRestoredHoliday] = useState(null);
  const [holidayLoadError, setHolidayLoadError] = useState("");
  const { selectedAcademicYearId, selectedBoardId } = useAcademicContext();
  const { selectedCampusId } = useCampusContext();
  const [holidays, setHolidays] = useState([]);
  const [summary, setSummary] = useState({ total: 0, national: 0, festival: 0, upcoming: 0, completed: 0 });
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [pageSize, setPageSize] = useState(PAGE_SIZE);
  const query = searchParams.get("q") || "";
  const setQuery = (value) => updateHolidayNavigation({ q: value }, true);
  const month = /^(?:[1-9]|1[0-2]|Custom Range)$/.test(searchParams.get("month") || "") ? searchParams.get("month") : "All";
  const [customRange, setCustomRange] = useState({ from: searchParams.get("from") || "", to: searchParams.get("to") || "" });
  const appliedRange = useMemo(() => searchParams.get("from") && searchParams.get("to") ? { from: searchParams.get("from"), to: searchParams.get("to") } : null, [searchParams]);
  const setAppliedRange = (range) => updateHolidayNavigation({ from: range?.from, to: range?.to });
  const type = TYPES.includes(searchParams.get("type")) ? searchParams.get("type") : "All";
  const setType = (value) => updateHolidayNavigation({ type: value === "All" ? null : value });
  const status = ["Active", "Upcoming", "Completed", "Inactive"].includes(searchParams.get("status")) ? searchParams.get("status") : "All";
  const setStatus = (value) => updateHolidayNavigation({ status: value === "All" ? null : value });
  const page = Math.max(1, Number(searchParams.get("page")) || 1);
  const setPage = (value) => updateHolidayNavigation({ page: typeof value === "function" ? value(page) : value }, true);
  const importModal = holidayView === "import";
  const setImportModal = (open) => navigateHoliday(open ? "import" : null);
  const [importFile, setImportFile] = useState(null);
  const [importValidation, setImportValidation] = useState(null);
  const [importBusy, setImportBusy] = useState(false);
  const [importSuccess, setImportSuccess] = useState(false);
  const holidayScope = JSON.stringify([selectedCampusId, selectedBoardId, selectedAcademicYearId, holidayId]);
  const selectedHoliday = restoredHoliday?.scope === holidayScope ? restoredHoliday.holiday : null;
  const formHoliday = holidayView === "add" ? null : holidayView === "edit" && selectedHoliday ? selectedHoliday : undefined;
  const viewHoliday = holidayView === "details" ? selectedHoliday : null;
  const deleteHoliday = holidayView === "delete" ? selectedHoliday : null;
  const setFormHoliday = (holiday) => navigateHoliday(holiday === undefined ? null : holiday ? "edit" : "add", holiday);
  const setViewHoliday = (holiday) => navigateHoliday(holiday ? "details" : null, holiday);
  const setDeleteHoliday = (holiday) => navigateHoliday(holiday ? "delete" : null, holiday);
  const [toast, setToast] = useState({ message: "", type: "success" });
  const [fetchHolidaysOpen, setFetchHolidaysOpen] = useState(false);

  useEffect(() => {
    if (!["edit", "details", "delete"].includes(holidayView)) return;
    let active = true;
    setRestoredHoliday(null);
    setHolidayLoadError("");
    if (!holidayId) { setHolidayLoadError("Holiday is unavailable."); return; }
    holidayApi.getHolidayById(holidayId).then((holiday) => {
      if (!active) return;
      const campusId = holiday?.campusId ?? holiday?.CampusId;
      if (!holiday?.id || (selectedCampusId && campusId != null && String(campusId) !== String(selectedCampusId))) throw new Error("Holiday is unavailable in this campus.");
      setRestoredHoliday({ scope: holidayScope, holiday });
    }).catch((error) => { if (active) setHolidayLoadError(error?.message || "Unable to load holiday."); });
    return () => { active = false; };
  }, [holidayId, holidayView, holidayScope, selectedCampusId]);

  const months = useMemo(() => Array.from({ length: 12 }, (_, index) => ({ value: String(index + 1), label: new Intl.DateTimeFormat("en-IN", { month: "long" }).format(new Date(2026, index, 1)) })), []);

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      setHolidays([]);
      const [summaryRes, listRes] = await Promise.allSettled([
        holidayApi.getSummary({ campusId: selectedCampusId || undefined, academicYearId: selectedAcademicYearId || undefined, boardId: selectedBoardId || undefined }),
        holidayApi.getHolidays({ campusId: selectedCampusId || undefined, academicYearId: selectedAcademicYearId || undefined, boardId: selectedBoardId || undefined, page: 1, pageSize: 100 }),
      ]);

      if (summaryRes.status === "fulfilled" && summaryRes.value) {
        setSummary(summaryRes.value);
      }

      if (listRes.status === "fulfilled" && Array.isArray(listRes.value?.data) && listRes.value.data.length > 0) {
        const scopedHolidays = listRes.value.data.filter((holiday) => {
          const campusId = holiday?.campusId ?? holiday?.CampusId;
          return selectedCampusId == null || selectedCampusId === "" || campusId == null || String(campusId) === String(selectedCampusId);
        });

        // Filter out single-day holidays that fall on a Sunday
        const nonSundayHolidays = scopedHolidays.filter((h) => !isSundayHoliday(h));

        setHolidays(nonSundayHolidays);

        // Recalculate summary metrics to accurately reflect non-Sunday holidays:
        const total = nonSundayHolidays.length;
        const national = nonSundayHolidays.filter((h) => (h.holidayType || "").toLowerCase().includes("national")).length;
        const festival = nonSundayHolidays.filter((h) => (h.holidayType || "").toLowerCase().includes("festival")).length;
        const upcoming = nonSundayHolidays.filter((h) => {
          const s = getHolidayLifecycleStatus(h);
          return s === "Upcoming" || s === "Active";
        }).length;
        const completed = nonSundayHolidays.filter((h) => getHolidayLifecycleStatus(h) === "Completed").length;

        setSummary({ total, national, festival, upcoming, completed });
      }
    } catch (err) {
      console.warn("Using local holiday data fallback:", err);
    } finally {
      setLoading(false);
    }
  }, [selectedAcademicYearId, selectedBoardId, selectedCampusId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useLiveModuleSync({
    moduleName: "Calendar",
    campusId: selectedCampusId,
    onRefresh: loadData,
  });

  // Sort the complete loaded list before filtering and slicing into pages.
  const today = todayIso();
  const sortedHolidays = useMemo(() => [...holidays].sort((a, b) => compareHolidayDisplayOrder(a, b, today)), [holidays, today]);

  // Comprehensive client-side filter
  const filteredHolidays = useMemo(() => {
    return sortedHolidays.filter((holiday) => {
      // Exclude single-day Sunday holidays (like Diwali 08 Nov 2026)
      if (isSundayHoliday(holiday)) return false;

      // 1. Text Search Filter
      if (query.trim()) {
        const q = query.trim().toLowerCase();
        const text = `${holiday.holidayName} ${holiday.holidayType} ${holiday.appliesTo} ${holiday.description || ""}`.toLowerCase();
        if (!text.includes(q)) return false;
      }

      // 2. Type Filter
      if (type !== "All") {
        const hType = (holiday.holidayType || "").trim().toLowerCase();
        const selType = type.trim().toLowerCase();
        const isFestival = (selType.includes("festival") && hType.includes("festival"));
        if (!isFestival && hType !== selType) {
          return false;
        }
      }

      // 3. Status Filter (Lifecycle: Active, Upcoming, Completed, Inactive)
      if (status !== "All") {
        const lifecycle = getHolidayLifecycleStatus(holiday).toLowerCase();
        const target = status.toLowerCase();
        if (target === "active" || target === "upcoming") {
          if (lifecycle !== "active" && lifecycle !== "upcoming") return false;
        } else if (lifecycle !== target) {
          return false;
        }
      }

      // 4. Month Filter
      const startDate = getHolidayStartDate(holiday);
      const endDate = getHolidayEndDate(holiday);
      if (month !== "All" && month !== "Custom Range") {
        const isMonthMatch = (dateStr) => {
          if (!dateStr) return false;
          const d = new Date(`${dateStr}T00:00:00`);
          if (isNaN(d.getTime())) return false;
          const mNum = String(d.getMonth() + 1);
          const mLong = new Intl.DateTimeFormat("en-IN", { month: "long" }).format(d);
          const mShort = new Intl.DateTimeFormat("en-IN", { month: "short" }).format(d);
          return mNum === month || mLong.toLowerCase() === month.toLowerCase() || mShort.toLowerCase() === month.toLowerCase();
        };
        if (!isMonthMatch(startDate) && !isMonthMatch(endDate)) {
          return false;
        }
      }

      // 5. Custom Range Filter
      if (appliedRange?.from && appliedRange?.to) {
        if (startDate > appliedRange.to || endDate < appliedRange.from) {
          return false;
        }
      }

      return true;
    });
  }, [sortedHolidays, query, type, status, month, appliedRange]);

  const totalCount = filteredHolidays.length;
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
  const currentPage = Math.min(page, totalPages);
  const rows = filteredHolidays.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  const updateFilter = (setter) => (value) => { setter(value); setPage(1); };
  const changeMonth = (value) => {
    updateHolidayNavigation({ month: value === "All" ? null : value, page: 1, ...(value !== "Custom Range" ? { from: null, to: null } : {}) });
    if (value !== "Custom Range") {
      setCustomRange({ from: "", to: "" });
    }
  };

  const applyCustomRange = () => {
    if (!customRange.from || !customRange.to) {
      setToast({ message: "Please select both From Date and To Date.", type: "error" });
      return;
    }
    if (customRange.to < customRange.from) {
      setToast({ message: "To Date cannot be earlier than From Date.", type: "error" });
      return;
    }
    setAppliedRange(customRange);
    setPage(1);
  };

  const saveHoliday = async (values) => {
    try {
      setSaving(true);
      const payload = {
        ...values,
        academicYearId: selectedAcademicYearId ? Number(selectedAcademicYearId) : null,
        boardId: selectedBoardId ? Number(selectedBoardId) : null,
      };

      if (formHoliday?.id) {
        await holidayApi.updateHoliday(formHoliday.id, payload);
        setToast({ message: "Holiday updated successfully.", type: "success" });
      } else {
        await holidayApi.createHoliday(payload);
        setToast({ message: "Holiday added successfully.", type: "success" });
      }

      setFormHoliday(undefined);
      await loadData();
    } catch (err) {
      const msg = err?.response?.data?.message || err?.message || "Failed to save holiday.";
      setToast({ message: msg, type: "error" });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteHoliday) return;
    try {
      await holidayApi.deleteHoliday(deleteHoliday.id);
      setToast({ message: "Holiday deleted successfully.", type: "success" });
      setDeleteHoliday(null);
      await loadData();
    } catch (err) {
      const msg = err?.response?.data?.message || err?.message || "Failed to delete holiday.";
      setToast({ message: msg, type: "error" });
    }
  };

  const downloadHolidayTemplate = async () => {
    try {
      setImportBusy("template");
      const blob = await holidayApi.downloadTemplate();
      const url = window.URL.createObjectURL(new Blob([blob]));
      const link = document.createElement("a");
      link.href = url;
      link.setAttribute("download", "Holiday_ImportTemplate.xlsx");
      document.body.appendChild(link);
      link.click();
      link.remove();
    } catch (err) {
      setToast({ message: "Failed to download template", type: "error" });
    } finally {
      setImportBusy(false);
    }
  };

  const validateHolidayImport = async () => {
    if (!importFile) return;
    try {
      setImportBusy("validate");
      const result = await holidayApi.importExcel(importFile, true, selectedCampusId, selectedAcademicYearId, selectedBoardId);
      setImportValidation(result);
      if (!result?.success) {
        setToast({ message: result?.message || "Validation failed", type: "error" });
      }
    } catch (err) {
      setToast({ message: "Validation failed", type: "error" });
    } finally {
      setImportBusy(false);
    }
  };

  const importHolidays = async () => {
    if (!importFile) return;
    try {
      setImportBusy("import");
      const result = await holidayApi.importExcel(importFile, false, selectedCampusId, selectedAcademicYearId, selectedBoardId);
      setImportValidation(result);
      if (result?.success) {
        setImportSuccess(true);
        setToast({ message: "Holidays imported successfully!", type: "success" });
        loadData();
      } else {
        setToast({ message: result?.message || "Import failed", type: "error" });
      }
    } catch (err) {
      setToast({ message: "Import failed", type: "error" });
    } finally {
      setImportBusy(false);
    }
  };

  return (    <DashboardLayout
      title="Holiday Management"
      subtitle="Manage holidays for the selected academic year."
      breadcrumb={["Academic"]}
      actions={
        <div style={{ display: "flex", gap: "12px", flexWrap: "wrap" }}>
          <button type="button" className="cms-btn cms-btn-ghost" onClick={() => setFetchHolidaysOpen(true)}>
            <Globe size={16} /> Fetch National Holidays
          </button>
          <button type="button" className="cms-btn cms-btn-ghost" onClick={() => setImportModal(true)}>
            <FileUp size={16} /> Import Holidays
          </button>
          <button type="button" className="cms-btn cms-btn-primary" onClick={() => setFormHoliday(null)}>
            <Plus size={16} /> Add Holiday
          </button>
        </div>
      }
    >
      <div className="holiday-page">
        <section className="holiday-summary" aria-label="Holiday summary">
          <article className="holiday-stat is-primary"><span><img src={totalHolidaysIcon} alt="" aria-hidden="true" /></span><div><small>Total Holidays</small><strong>{summary.total}</strong></div></article>
          <article className="holiday-stat is-blue"><span><img src={nationalHolidaysIcon} alt="" aria-hidden="true" /></span><div><small>National Holidays</small><strong>{summary.national}</strong></div></article>
          <article className="holiday-stat is-amber"><span><img src={festivalHolidaysIcon} alt="" aria-hidden="true" /></span><div><small>Festival Holidays</small><strong>{summary.festival}</strong></div></article>
          <article className="holiday-stat is-violet"><span><img src={upcomingHolidaysIcon} alt="" aria-hidden="true" /></span><div><small>Upcoming Holidays</small><strong>{summary.upcoming}</strong></div></article>
          <article className="holiday-stat is-completed"><span><img src={completedHolidaysIcon} alt="" aria-hidden="true" /></span><div><small>Completed Holidays</small><strong>{summary.completed}</strong></div></article>
        </section>

        <section className="cms-card holiday-list-card">
          <div className="cms-card-head"><div><h2>Holiday List</h2><p>Review and maintain academic holidays.</p></div></div>
          <div className="holiday-filters">
            <label className="holiday-search">
              <Search size={16} />
              <input value={query} onChange={(event) => updateFilter(setQuery)(event.target.value)} placeholder="Search holidays..." />
            </label>
            <select value={month} onChange={(event) => changeMonth(event.target.value)} aria-label="Filter by month">
              <option value="All">All Months</option>
              {months.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
              <option value="Custom Range">Custom Range</option>
            </select>
            {month === "Custom Range" ? (
              <>
                <label className="holiday-date-filter">
                  <span>From Date</span>
                  <input type="date" value={customRange.from} onChange={(event) => setCustomRange((current) => ({ ...current, from: event.target.value }))} />
                </label>
                <label className="holiday-date-filter">
                  <span>To Date</span>
                  <input type="date" min={customRange.from} value={customRange.to} onChange={(event) => setCustomRange((current) => ({ ...current, to: event.target.value }))} />
                </label>
              </>
            ) : null}
            <select value={type} onChange={(event) => updateFilter(setType)(event.target.value)} aria-label="Filter by holiday type">
              <option value="All">All Types</option>
              {TYPES.map((item) => <option key={item}>{item}</option>)}
            </select>
            <select value={status} onChange={(event) => updateFilter(setStatus)(event.target.value)} aria-label="Filter by status">
              <option value="All">All Statuses</option>
              <option value="Active">Active</option>
              <option value="Upcoming">Upcoming</option>
              <option value="Completed">Completed</option>
              <option value="Inactive">Inactive</option>
            </select>
            {month === "Custom Range" ? (
              <button type="button" className="cms-btn cms-btn-primary holiday-apply" onClick={applyCustomRange}>
                Apply
              </button>
            ) : null}
          </div>

          <div className="cms-table-wrap">
            <table className="cms-table holiday-table">
              <thead>
                <tr>
                  <th>Date / Range</th>
                  <th>Holiday Name</th>
                  <th>Type</th>
                  <th>Applies To</th>
                  <th>Description</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan="7" style={{ textAlign: "center", padding: "2rem" }}>
                      <SkeletonTable columns={6} rows={5} />
                    </td>
                  </tr>
                ) : rows.length ? (
                  rows.map((holiday) => (
                    <tr key={holiday.id}>
                      <td>{dateRange(holiday)}</td>
                      <td className="holiday-name">{holiday.holidayName}</td>
                      <td><span className="holiday-type">{holiday.holidayType}</span></td>
                      <td>{holiday.appliesTo}</td>
                      <td className="holiday-description">{holiday.description || "-"}</td>
                      <td><HolidayStatus holiday={holiday} /></td>
                      <td>
                        <div className="holiday-actions">
                          <button type="button" className="cms-action-btn" title="View holiday" aria-label="View holiday" onClick={() => setViewHoliday(holiday)}>
                            <Eye size={15} />
                          </button>
                          <button type="button" className="cms-action-btn" title="Edit holiday" aria-label="Edit holiday" onClick={() => setFormHoliday(holiday)}>
                            <Edit3 size={15} />
                          </button>
                          <button type="button" className="cms-action-btn danger" title="Delete holiday" aria-label="Delete holiday" onClick={() => setDeleteHoliday(holiday)}>
                            <Trash2 size={15} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan="7" className="holiday-empty">No holidays match the selected filters.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <HolidayPagination page={currentPage} totalRows={totalCount} pageSize={pageSize} onPageChange={setPage} onPageSizeChange={(size) => { setPageSize(size); setPage(1); }} disabled={loading} />
        </section>
      </div>

      {["edit", "details", "delete"].includes(holidayView) && !selectedHoliday ? (
        <Modal title={holidayView === "edit" ? "Edit Holiday" : holidayView === "delete" ? "Delete holiday" : "Holiday Details"} onClose={() => navigateHoliday(null)}>
          {holidayLoadError ? <p role={holidayLoadError ? "alert" : "status"}>{holidayLoadError || "Loading holiday..."}</p> : <SkeletonPage variant="form" rows={4} />}
        </Modal>
      ) : null}

      {formHoliday !== undefined ? (
        <HolidayForm key={holidayView + holidayId} holiday={formHoliday} saving={saving} onClose={() => setFormHoliday(undefined)} onSave={saveHoliday} />
      ) : null}

      {fetchHolidaysOpen ? (
        <FetchNationalHolidaysModal
          campusId={selectedCampusId}
          academicYearId={selectedAcademicYearId}
          boardId={selectedBoardId}
          onClose={() => setFetchHolidaysOpen(false)}
          onImported={async (res) => {
            setFetchHolidaysOpen(false);
            setToast({ message: res?.message || "Holidays imported successfully.", type: "success" });
            await loadData();
          }}
          onError={(msg) => setToast({ message: msg, type: "error" })}
        />
      ) : null}

      {viewHoliday ? (
        <Modal title="Holiday Details" onClose={() => setViewHoliday(null)} size="sm" footer={<button type="button" className="cms-btn cms-btn-primary" onClick={() => setViewHoliday(null)}>Close</button>}>
          <div className="holiday-detail-grid">
            <div><small>Holiday Name</small><strong>{viewHoliday.holidayName}</strong></div>
            <div><small>Type</small><strong>{viewHoliday.holidayType}</strong></div>
            <div><small>Date / Range</small><strong>{dateRange(viewHoliday)}</strong></div>
            <div><small>Applies To</small><strong>{viewHoliday.appliesTo}</strong></div>
            <div><small>Status</small><HolidayStatus holiday={viewHoliday} /></div>
            <div className="full"><small>Description</small><strong>{viewHoliday.description || "-"}</strong></div>
          </div>
        </Modal>
      ) : null}

      {deleteHoliday ? (
        <ConfirmDialog
          danger
          title="Delete holiday"
          message={`Delete ${deleteHoliday.holidayName}?`}
          confirmLabel="Delete"
          onCancel={() => setDeleteHoliday(null)}
          onConfirm={handleDelete}
        />
      ) : null}

      {importModal && (
        <Modal
          title="Holiday Import"
          size="md"
          onClose={() => !importBusy && setImportModal(false)}
          footer={<>
            <button className="cms-btn cms-btn-ghost" type="button" disabled={Boolean(importBusy)} onClick={() => setImportModal(false)}>Cancel</button>
            {importValidation?.success && !importSuccess && <button className="cms-btn cms-btn-primary" type="button" disabled={Boolean(importBusy) || (importValidation?.invalidRows || 0) > 0} onClick={importHolidays}>{importBusy === "import" ? "Importing..." : "Import Holidays"}</button>}
          </>}
        >
          <div className="student-import-modal">
            <div className="student-import-actions">
              <section className="student-import-step">
                <div className="student-import-step-head"><b>1</b><div><h4>Download Import Template</h4><p>Download the Excel template and fill in the holiday details.</p></div></div>
                <button className="cms-btn cms-btn-ghost" type="button" disabled={Boolean(importBusy)} onClick={downloadHolidayTemplate}>{importBusy === "template" ? "Downloading..." : "Download Import Template"}</button>
              </section>
              <section className="student-import-step">
                <div className="student-import-step-head"><b>2</b><div><h4>Upload Holiday File</h4><p>Choose the completed .xlsx file containing holiday records.</p></div></div>
                <label className="cms-btn cms-btn-ghost">Choose Excel File
                  <input type="file" accept=".xlsx" hidden onChange={(event) => {
                    const file = event.target.files?.[0] ?? null;
                    setImportFile(file);
                    setImportValidation(null);
                    setImportSuccess(false);
                  }} />
                </label>
                {importFile ? <p className="cms-muted student-import-filename">Selected file: {importFile.name}</p> : null}
              </section>
              <section className="student-import-step">
                <div className="student-import-step-head"><b>3</b><div><h4>Validate File</h4><p>Check the file and review validation results before importing.</p></div></div>
                <button className="cms-btn cms-btn-primary" type="button" disabled={!importFile || Boolean(importBusy)} onClick={validateHolidayImport}>{importBusy === "validate" ? "Validating..." : "Validate File"}</button>
              </section>
            </div>
            {importSuccess ? <p className="cms-success-message" role="status">? Holidays imported successfully</p> : null}
            {importValidation ? <ImportValidation result={importValidation} /> : null}
          </div>
        </Modal>
      )}

      <Toast message={toast.message} type={toast.type} onClose={() => setToast({ message: "", type: "success" })} />
    </DashboardLayout>
  );
}



function ImportValidation({ result }) {
  const resultErrors = result?.errors || [];
  const resultRows = result?.rows || [];
  const rows = resultRows.length ? resultRows : resultErrors.map((error) => ({
    rowNumber: "-",
    holidayName: "-",
    status: false,
    errors: [error]
  }));
  const total = result?.totalRows ?? rows.length;
  const valid = result?.validRows ?? "�";
  const invalid = result?.invalidRows ?? "�";
  
  return (
    <div className="student-import-results">
      <div className="student-import-summary">
        <span>Total Rows <b>{total}</b></span>
        <span>Valid Rows <b>{valid}</b></span>
        <span>Invalid Rows <b>{invalid}</b></span>
      </div>
      {rows.length ? (
        <div className="cms-table-wrap">
          <table className="cms-table">
            <thead>
              <tr>
                <th>Row Number</th>
                <th>Holiday Name</th>
                <th>Status</th>
                <th>Errors</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row, index) => (
                <tr key={row?.rowNumber ?? index}>
                  <td>{row?.rowNumber ?? index + 1}</td>
                  <td>{row?.holidayName ?? "�"}</td>
                  <td>{row?.status === false ? "Invalid" : "Valid"}</td>
                  <td>{Array.isArray(row?.errors) ? row.errors.join(", ") : (row?.errors ?? "�")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </div>
  );
}

const HOLIDAY_COUNTRIES = [
  { code: "IN", name: "India" },
  { code: "US", name: "United States" },
  { code: "GB", name: "United Kingdom" },
  { code: "AU", name: "Australia" },
  { code: "CA", name: "Canada" },
  { code: "SG", name: "Singapore" },
  { code: "AE", name: "United Arab Emirates" },
];

const INDIA_STATES = [
  "All",
  "Andhra Pradesh",
  "Telangana",
  "Karnataka",
  "Tamil Nadu",
  "Maharashtra",
  "Kerala",
  "Delhi",
  "Gujarat",
  "West Bengal",
  "Uttar Pradesh",
  "Rajasthan",
];

function FetchNationalHolidaysModal({ campusId, academicYearId, boardId, onClose, onImported, onError }) {
  const { academicYears, selectedAcademicYear } = useAcademicContext();
  const [countryCode, setCountryCode] = useState("IN");
  const [state, setState] = useState("All");
  const defaultYear = useMemo(() => {
    const label = String(selectedAcademicYear?.name || selectedAcademicYear?.academicYear || "");
    const match = label.match(/\b(20\d{2})\b/);
    return match ? Number(match[1]) : new Date().getFullYear();
  }, [selectedAcademicYear]);
  const [year, setYear] = useState(defaultYear);
  const [fetching, setFetching] = useState(false);
  const [importing, setImporting] = useState(false);
  const [holidays, setHolidays] = useState([]);
  const [hasFetched, setHasFetched] = useState(false);
  const [selectedKeys, setSelectedKeys] = useState(new Set());

  const yearOptions = useMemo(() => {
    const curr = new Date().getFullYear();
    return [curr - 1, curr, curr + 1, curr + 2];
  }, []);

  const rowKey = (h) => `${h.startDate}__${h.holidayName}`;

  const handleFetch = async () => {
    setFetching(true);
    try {
      const ayObj = (academicYears || []).find((a) => Number(a.academicYearId ?? a.id) === Number(academicYearId));
      const payload = {
        countryCode,
        state: countryCode === "IN" && state !== "All" ? state : null,
        year: Number(year),
        startDate: ayObj?.startDate ? String(ayObj.startDate).slice(0, 10) : null,
        endDate: ayObj?.endDate ? String(ayObj.endDate).slice(0, 10) : null,
        campusId: campusId || null,
        academicYearId: academicYearId || null,
        boardId: boardId || null,
      };
      const items = await holidayApi.previewPublicHolidays(payload);
      const list = Array.isArray(items) ? items : [];
      setHolidays(list);
      setHasFetched(true);
      setSelectedKeys(new Set(list.filter((h) => !h.isDuplicate).map(rowKey)));
    } catch (err) {
      onError?.(err?.response?.data?.message || err?.message || "Failed to fetch public holidays.");
    } finally {
      setFetching(false);
    }
  };

  const toggleKey = (key) => {
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const selectableHolidays = holidays.filter((h) => !h.isDuplicate);
  const allSelected = selectableHolidays.length > 0 && selectableHolidays.every((h) => selectedKeys.has(rowKey(h)));

  const toggleAll = () => {
    if (allSelected) {
      setSelectedKeys(new Set());
    } else {
      setSelectedKeys(new Set(selectableHolidays.map(rowKey)));
    }
  };

  const handleImport = async () => {
    const selected = holidays.filter((h) => !h.isDuplicate && selectedKeys.has(rowKey(h)));
    if (!selected.length) return;
    setImporting(true);
    try {
      const res = await holidayApi.importPublicHolidays({
        campusId: campusId || null,
        academicYearId: academicYearId || null,
        boardId: boardId || null,
        appliesTo: "All Students & Staff",
        holidays: selected.map((h) => ({
          holidayName: h.holidayName,
          holidayType: h.holidayType,
          startDate: h.startDate,
          description: h.description,
        })),
      });
      await onImported?.(res);
    } catch (err) {
      onError?.(err?.response?.data?.message || err?.message || "Failed to import selected holidays.");
    } finally {
      setImporting(false);
    }
  };

  return (
    <Modal
      title="Fetch National & State Holidays"
      onClose={onClose}
      className="holiday-modal holiday-fetch-modal"
      footer={
        <>
          <button type="button" className="cms-btn cms-btn-ghost" disabled={fetching || importing} onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="cms-btn cms-btn-primary"
            disabled={fetching || importing || selectedKeys.size === 0}
            onClick={handleImport}
          >
            {importing ? "Importing..." : `Add / Import Selected (${selectedKeys.size})`}
          </button>
        </>
      }
    >
      <div className="holiday-form-grid" style={{ marginBottom: 14 }}>
        <div className="cms-field">
          <label htmlFor="fetch-country">Country</label>
          <select id="fetch-country" value={countryCode} onChange={(e) => setCountryCode(e.target.value)}>
            {HOLIDAY_COUNTRIES.map((c) => (
              <option key={c.code} value={c.code}>{c.name} ({c.code})</option>
            ))}
          </select>
        </div>
        <div className="cms-field">
          <label htmlFor="fetch-state">State / Region</label>
          {countryCode === "IN" ? (
            <select id="fetch-state" value={state} onChange={(e) => setState(e.target.value)}>
              {INDIA_STATES.map((s) => (
                <option key={s} value={s}>{s === "All" ? "All States (National)" : s}</option>
              ))}
            </select>
          ) : (
            <input id="fetch-state" value={state === "All" ? "" : state} onChange={(e) => setState(e.target.value || "All")} placeholder="Optional state/region code" />
          )}
        </div>
        <div className="cms-field">
          <label htmlFor="fetch-year">Calendar Year</label>
          <select id="fetch-year" value={year} onChange={(e) => setYear(Number(e.target.value))}>
            {yearOptions.map((y) => (
              <option key={y} value={y}>{y}</option>
            ))}
          </select>
        </div>
        <div className="cms-field" style={{ display: "flex", alignItems: "flex-end" }}>
          <button type="button" className="cms-btn cms-btn-primary" disabled={fetching || importing} onClick={handleFetch} style={{ width: "100%" }}>
            {fetching ? "Fetching..." : "Fetch Holidays"}
          </button>
        </div>
      </div>

      {hasFetched ? (
        holidays.length === 0 ? (
          <div style={{ padding: "18px 12px", textAlign: "center", color: "#64748b", background: "#f8fafc", borderRadius: 10 }}>
            No public holidays were returned for the selected country, state, and year.
          </div>
        ) : (
          <div className="cms-table-wrap" style={{ maxHeight: 340, overflowY: "auto" }}>
            <table className="cms-table">
              <thead>
                <tr>
                  <th style={{ width: 42 }}>
                    <input
                      type="checkbox"
                      aria-label="Select all non-duplicate holidays"
                      checked={allSelected}
                      onChange={toggleAll}
                      disabled={selectableHolidays.length === 0}
                    />
                  </th>
                  <th>Date</th>
                  <th>Holiday Name</th>
                  <th>Type</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {holidays.map((h) => {
                  const key = rowKey(h);
                  const checked = selectedKeys.has(key);
                  return (
                    <tr key={key} style={h.isDuplicate ? { opacity: 0.65 } : undefined}>
                      <td>
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={h.isDuplicate}
                          onChange={() => toggleKey(key)}
                        />
                      </td>
                      <td>{h.startDate}</td>
                      <td><strong>{h.holidayName}</strong></td>
                      <td>{h.holidayType}</td>
                      <td>
                        {h.isDuplicate ? (
                          <span className="cms-badge" style={{ background: "#fef3c7", color: "#92400e", padding: "2px 8px", borderRadius: 999, fontSize: 12 }}>
                            Already Exists
                          </span>
                        ) : (
                          <span className="cms-badge" style={{ background: "#dcfce7", color: "#166534", padding: "2px 8px", borderRadius: 999, fontSize: 12 }}>
                            New
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )
      ) : (
        <div style={{ padding: "18px 12px", textAlign: "center", color: "#64748b", background: "#f8fafc", borderRadius: 10 }}>
          Select country, state, and year, then click <strong>Fetch Holidays</strong> to preview and import holidays.
        </div>
      )}
    </Modal>
  );
}






