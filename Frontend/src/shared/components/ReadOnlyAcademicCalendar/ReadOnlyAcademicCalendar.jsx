import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  AlertCircle,
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Clock3,
  Eye,
  Lock,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Sun,
  FileText,
} from "lucide-react";
import { useLiveModuleSync } from "@/hooks/useLiveModuleSync.js";
import { getAuthUser } from "@/modules/auth/authStorage.js";
import { useAcademicContext } from "@/context/AcademicContext.jsx";
import { useCampusContext } from "@/context/CampusContext.jsx";
import ThreeDIcon from "@/components/common/ThreeDIcon.jsx";
import { Modal, Skeleton, Toast } from "@/shared/components/Ui.jsx";
import { getApiErrorMessage } from "@/api/axios.js";
import {
  AcademicCalendarEventForm,
  AcademicCalendarPagination,
  CalendarLoadingSkeleton,
  calendarEventPayload,
  CUSTOM_TYPE_COLOR,
  displayDate,
  EVENT_TYPES,
  filterEvents,
  monthCells,
  PlannerAside,
  PlannerTimeline,
  plannerDays,
  shiftDay,
  StatusBadge,
  todayKey,
  uniqueEvents,
  upcomingEvents,
  calendarRange,
  createAcademicCalendarService,
} from "@/modules/admin/AdminAcademicCalendar/AcademicCalendarPage.jsx";
import "@/modules/admin/AdminAcademicCalendar/AcademicCalendarPage.css";
import "./ReadOnlyAcademicCalendar.css";

const SCOPE_KEYS = [
  "campusId",
  "boardId",
  "academicYearId",
  "academicLevelId",
  "groupId",
  "programId",
  "sectionId",
];

const validNavigationDate = (date) =>
  /^\d{4}-\d{2}-\d{2}$/.test(date || "") && !Number.isNaN(Date.parse(date)) ? date : todayKey();

const typeKey = (label) =>
  Object.keys(EVENT_TYPES).find(
    (key) => key === label || EVENT_TYPES[key].label.toLowerCase() === String(label).toLowerCase(),
  ) || String(label || "Other");

/**
 * Normalizes any audience value returned by the backend into "student", "staff", "both", or "".
 */
export function normalizeEventAudience(event) {
  const raw =
    event?.audience ??
    event?.targetAudience ??
    event?.eventAudience ??
    event?.audienceType ??
    event?.appliesTo ??
    "";
  const text = String(raw || "").trim().toLowerCase();
  if (!text) return "";
  if (text === "both" || text === "all" || text.includes("all students & staff") || text.includes("everyone")) {
    return "both";
  }
  if (text.includes("student") || text.includes("parent")) return "student";
  if (text.includes("staff") || text.includes("faculty") || text.includes("employee")) return "staff";
  return text;
}

export function normalizeEventStaffType(event) {
  const raw = event?.staffType ?? event?.targetStaffType ?? "";
  const text = String(raw || "").trim().toLowerCase();
  if (!text || text === "all" || text === "all staff") return "all";
  if (text === "teaching" || text === "teaching staff") return "teaching";
  if (
    text === "nonteaching" ||
    text === "non-teaching" ||
    text === "non-teaching staff" ||
    text === "non teaching"
  ) {
    return "non-teaching";
  }
  return "";
}

export function inferStaffTypeGroup(user = getAuthUser()) {
  const raw = String(
    user?.staffType ?? user?.staffCategory ?? user?.employeeType ?? user?.role ?? "",
  )
    .trim()
    .toLowerCase();
  if (!raw) return "";
  if (raw.includes("non-teaching") || raw.includes("nonteaching") || raw.includes("non teaching")) {
    return "non-teaching";
  }
  if (
    ["accountant", "cashier", "librarian", "warden", "transport", "driver", "inventory", "clerk"].some(
      (role) => raw.includes(role),
    )
  ) {
    return "non-teaching";
  }
  if (["teaching", "faculty", "teacher", "lecturer", "professor"].some((role) => raw.includes(role))) {
    return "teaching";
  }
  return "";
}

/**
 * Enforces the required audience visibility matrix:
 * - Student audience -> Student & Parent portals ("student" audienceGroup)
 * - Staff audience -> Teaching & Non-Teaching Staff portals ("staff" audienceGroup)
 * - Both (or unspecified by legacy DTO) -> All applicable portals
 * - When staffTypeGroup ("teaching" | "non-teaching") is known for staff portals,
 *   also respects Teaching Staff vs Non-Teaching Staff targeting.
 */
export function isEventVisibleForAudience(event, audienceGroup, staffTypeGroup = "") {
  const normalized = normalizeEventAudience(event);
  if (audienceGroup === "student") {
    return !normalized || normalized === "both" || normalized === "student";
  }
  if (audienceGroup === "staff") {
    if (normalized && normalized !== "both" && normalized !== "staff") return false;
    if (staffTypeGroup === "teaching" || staffTypeGroup === "non-teaching") {
      const eventStaffType = normalizeEventStaffType(event);
      if (eventStaffType && eventStaffType !== "all") {
        return eventStaffType === staffTypeGroup;
      }
    }
    return true;
  }
  return true;
}

/**
 * Ensures only published / active events are visible in user-side portals.
 */
export function isPublishedCalendarEvent(event) {
  if (!event) return false;
  if (event.isDeleted === true || event.isActive === false) return false;
  if (event.source === "calendar") {
    if (event.isPublished === false) return false;
    return /^published$/i.test(String(event.status || ""));
  }
  return !/^(draft|inactive|cancelled|deleted)$/i.test(String(event.status || ""));
}

const isForbiddenOrUnauthorized = (error) => {
  const status = Number(error?.response?.status);
  return status === 401 || status === 403;
};

/**
 * Reusable strictly read-only Academic Calendar component for all user-side portals
 * (Student, Parent, Teaching Staff, Non-Teaching Staff).
 */
export default function ReadOnlyAcademicCalendar({
  audienceGroup = "staff",
  staffTypeGroup = "",
  allowCreateEvent = false,
  scope = {},
  contextLabel = "",
  title = "Academic Calendar",
  subtitle = "View published academic events, holidays, and examination schedules.",
  includeHolidays = true,
  includeExaminations = true,
  refreshKey = 0,
  headerSlot = null,
}) {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigationParams = useRef(searchParams);
  navigationParams.current = searchParams;

  const updateNavigation = useCallback(
    (changes) => {
      const params = new URLSearchParams(navigationParams.current);
      Object.entries(changes).forEach(([key, value]) => {
        if (value == null || value === "") params.delete(key);
        else params.set(key, String(value));
      });
      if (params.toString() !== navigationParams.current.toString()) {
        navigationParams.current = params;
        setSearchParams(params);
      }
    },
    [setSearchParams],
  );

  const [service] = useState(createAcademicCalendarService);
  const [reload, setReload] = useState(0);
  const [addOpen, setAddOpen] = useState(false);
  const { boards, academicYears, selectedBoardId, selectedAcademicYearId } = useAcademicContext();
  const { selectedCampusId } = useCampusContext();
  const [events, setEvents] = useState([]);
  const [rangeEvents, setRangeEvents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [rangeLoading, setRangeLoading] = useState(false);
  const [error, setError] = useState("");
  const [authBlocked, setAuthBlocked] = useState(false);
  const [warnings, setWarnings] = useState([]);
  const [appliedCategories, setAppliedCategories] = useState(null);
  const [pendingCategories, setPendingCategories] = useState([]);
  const [catDropdownOpen, setCatDropdownOpen] = useState(false);
  const catDropdownRef = useRef(null);
  const [listSearch, setListSearch] = useState("");
  const [sortKey, setSortKey] = useState("start");
  const [ascending, setAscending] = useState(true);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(5);
  const [detail, setDetail] = useState(null);
  const [toast, setToast] = useState(null);

  const view = ["month", "week", "list"].includes(searchParams.get("view")) ? searchParams.get("view") : "month";
  const anchor = validNavigationDate(searchParams.get("date"));
  const selectedDate = anchor;
  const upcomingOnly = searchParams.get("upcoming") === "true";

  const normalizedScope = useMemo(
    () =>
      Object.fromEntries(
        SCOPE_KEYS.map((key) => [key, scope?.[key] != null && scope[key] !== "" ? String(scope[key]) : ""]),
      ),
    [scope],
  );

  const scopeKey = JSON.stringify(normalizedScope);

  useLiveModuleSync({
    moduleName: "Calendar",
    campusId: normalizedScope.campusId || undefined,
    onRefresh: () => setReload((value) => value + 1),
  });

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    setLoading(true);
    setError("");
    setAuthBlocked(false);
    setWarnings([]);
    setEvents([]);
    setRangeEvents([]);
    setPage(1);

    const parsedScope = JSON.parse(scopeKey);
    const queryScope = Object.fromEntries(
      ["campusId", "boardId", "academicYearId"]
        .filter((key) => parsedScope[key] && /^\d+$/.test(parsedScope[key]))
        .map((key) => [key[0].toUpperCase() + key.slice(1), Number(parsedScope[key])]),
    );

    const tasks = [
      service.getCalendarEvents({ ...queryScope, Status: "Published" }, controller.signal),
      includeHolidays ? service.getHolidays(queryScope, controller.signal) : Promise.resolve([]),
      includeExaminations
        ? service.getExaminations(queryScope, controller.signal)
        : Promise.resolve({ events: [], errors: [] }),
    ];

    Promise.allSettled(tasks).then((results) => {
      if (!active) return;
      const [calendarRes, holidayRes, examRes] = results;
      const combined = [];
      const nextWarnings = [];
      let primaryError = "";
      let isUnauthorized = false;

      if (calendarRes.status === "fulfilled") {
        combined.push(...calendarRes.value);
      } else if (isForbiddenOrUnauthorized(calendarRes.reason)) {
        isUnauthorized = true;
        primaryError = getApiErrorMessage(
          calendarRes.reason,
          "You do not have permission to view Academic Calendar events.",
        );
      } else {
        primaryError = getApiErrorMessage(calendarRes.reason, "Unable to load Academic Calendar events.");
      }

      if (includeHolidays) {
        if (holidayRes.status === "fulfilled") {
          combined.push(...holidayRes.value);
        } else if (!isForbiddenOrUnauthorized(holidayRes.reason)) {
          nextWarnings.push(`Holidays: ${getApiErrorMessage(holidayRes.reason)}`);
        }
      }

      if (includeExaminations) {
        if (examRes.status === "fulfilled") {
          combined.push(...(examRes.value?.events || []));
          if (Array.isArray(examRes.value?.errors) && examRes.value.errors.length) {
            nextWarnings.push(...examRes.value.errors);
          }
        } else if (!isForbiddenOrUnauthorized(examRes.reason)) {
          nextWarnings.push(`Examinations: ${getApiErrorMessage(examRes.reason)}`);
        }
      }

      setEvents(uniqueEvents(combined));
      setAuthBlocked(isUnauthorized);
      setError(primaryError);
      setWarnings(nextWarnings);
      setLoading(false);
    });

    return () => {
      active = false;
      controller.abort();
    };
  }, [service, scopeKey, includeHolidays, includeExaminations, reload, refreshKey]);

  useEffect(() => {
    if (view === "list") return undefined;
    const controller = new AbortController();
    let active = true;
    const range = calendarRange(anchor, view);
    const cells = view === "month" ? monthCells(anchor, []) : null;
    const parsedScope = JSON.parse(scopeKey);
    const rangeScope = Object.fromEntries(
      ["campusId", "boardId", "academicYearId", "academicLevelId", "groupId"]
        .filter((key) => parsedScope[key] && /^\d+$/.test(parsedScope[key]))
        .map((key) => [key, Number(parsedScope[key])]),
    );

    setRangeLoading(true);
    setRangeEvents([]);
    service
      .getRange(
        {
          ...rangeScope,
          start: `${cells ? cells[0].date : range.start}T00:00:00`,
          end: `${cells ? cells[cells.length - 1].date : range.end}T23:59:59`,
        },
        controller.signal,
      )
      .then((data) => {
        if (active) setRangeEvents(data);
      })
      .catch((err) => {
        if (!active || isForbiddenOrUnauthorized(err)) return;
        setToast({ message: getApiErrorMessage(err, "Unable to refresh calendar range."), type: "error" });
      })
      .finally(() => {
        if (active) setRangeLoading(false);
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [service, scopeKey, anchor, view, reload, refreshKey]);

  const scopeFilters = useMemo(
    () => ({
      ...normalizedScope,
      type: "",
      status: "",
      search: "",
      from: "",
      to: "",
    }),
    [normalizedScope],
  );

  const resolvedStaffTypeGroup = staffTypeGroup || (audienceGroup === "staff" ? inferStaffTypeGroup() : "");

  const authorizedEvents = useMemo(
    () =>
      events
        .filter(isPublishedCalendarEvent)
        .filter((event) => isEventVisibleForAudience(event, audienceGroup, resolvedStaffTypeGroup)),
    [events, audienceGroup, resolvedStaffTypeGroup],
  );

  const authorizedRangeEvents = useMemo(
    () =>
      uniqueEvents([...events, ...rangeEvents])
        .filter(isPublishedCalendarEvent)
        .filter((event) => isEventVisibleForAudience(event, audienceGroup, resolvedStaffTypeGroup)),
    [events, rangeEvents, audienceGroup, resolvedStaffTypeGroup],
  );

  const eventTypes = useMemo(() => {
    const types = { ...EVENT_TYPES };
    authorizedRangeEvents.forEach((event) => {
      if (!types[event.type]) {
        types[event.type] = { label: event.apiEventType || event.type, color: CUSTOM_TYPE_COLOR };
      }
    });
    return types;
  }, [authorizedRangeEvents]);

  const allCategoryKeys = useMemo(() => Object.keys(eventTypes), [eventTypes]);
  const effectiveAppliedCategories = useMemo(
    () =>
      appliedCategories === null
        ? allCategoryKeys
        : appliedCategories.filter((key) => allCategoryKeys.includes(key)),
    [appliedCategories, allCategoryKeys],
  );

  useEffect(() => {
    if (!catDropdownOpen) return undefined;
    const handleOutside = (event) => {
      if (catDropdownRef.current && !catDropdownRef.current.contains(event.target)) {
        setCatDropdownOpen(false);
      }
    };
    const handleEscape = (event) => {
      if (event.key === "Escape") setCatDropdownOpen(false);
    };
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [catDropdownOpen]);

  const toggleCategoryDropdown = () => {
    if (!catDropdownOpen) {
      setPendingCategories(effectiveAppliedCategories);
      setCatDropdownOpen(true);
    } else {
      setCatDropdownOpen(false);
    }
  };

  const togglePendingCategory = (key) => {
    setPendingCategories((current) =>
      current.includes(key) ? current.filter((item) => item !== key) : [...current, key],
    );
  };

  const applyPendingCategories = () => {
    const next = pendingCategories.filter((key) => allCategoryKeys.includes(key));
    setAppliedCategories(next.length === allCategoryKeys.length ? null : next);
    setCatDropdownOpen(false);
    setPage(1);
  };

  const contextFilteredEvents = useMemo(
    () => filterEvents(authorizedEvents, scopeFilters),
    [authorizedEvents, scopeFilters],
  );
  const contextUpcomingEvents = useMemo(
    () => upcomingEvents(contextFilteredEvents),
    [contextFilteredEvents],
  );

  const filtered = useMemo(
    () => contextFilteredEvents.filter((event) => effectiveAppliedCategories.includes(event.type)),
    [contextFilteredEvents, effectiveAppliedCategories],
  );
  const range = calendarRange(anchor, view);
  const categoryFilteredRangeEvents = useMemo(
    () =>
      filterEvents(authorizedRangeEvents, scopeFilters).filter((event) =>
        effectiveAppliedCategories.includes(event.type),
      ),
    [authorizedRangeEvents, scopeFilters, effectiveAppliedCategories],
  );
  const periodEvents = useMemo(
    () => categoryFilteredRangeEvents.filter((event) => event.start <= range.end && event.end >= range.start),
    [categoryFilteredRangeEvents, range.start, range.end],
  );

  const upcoming = useMemo(() => upcomingEvents(filtered), [filtered]);
  const visible = view === "list" ? (upcomingOnly ? upcoming : filtered) : periodEvents;
  const timeline = useMemo(() => plannerDays(periodEvents, range, true), [periodEvents, range]);

  const listEvents = useMemo(
    () => visible.filter((event) => event.title.toLowerCase().includes(listSearch.trim().toLowerCase())),
    [visible, listSearch],
  );

  const sorted = useMemo(() => {
    const sortValue = (event) => {
      if (sortKey === "type") return eventTypes[event.type]?.label || event.type;
      if (sortKey === "level") return String(event.academicLevelName || event.academicLevel || "");
      if (sortKey === "group") return String(event.groupName || "");
      return String(event[sortKey] || "");
    };
    return [...listEvents].sort(
      (a, b) =>
        (sortValue(a).localeCompare(sortValue(b)) || a.start.localeCompare(b.start) || a.title.localeCompare(b.title)) *
        (ascending ? 1 : -1),
    );
  }, [listEvents, sortKey, ascending, eventTypes]);

  const pages = Math.max(1, Math.ceil(sorted.length / pageSize));
  const currentPage = Math.min(page, pages);
  const periodLabel =
    view === "list"
      ? upcomingOnly
        ? "Upcoming events"
        : "All events"
      : view === "week"
        ? `${displayDate(range.start)} – ${displayDate(range.end)}`
        : new Date(`${anchor}T12:00:00`).toLocaleDateString("en-IN", { month: "long", year: "numeric" });

  const selectDate = (date) => updateNavigation({ date });
  const move = (amount) => {
    if (view === "week") {
      selectDate(shiftDay(anchor, amount * 7));
      return;
    }
    const date = new Date(`${anchor}T12:00:00`);
    date.setDate(1);
    date.setMonth(date.getMonth() + amount);
    selectDate(`${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-01`);
  };

  const refresh = () => setReload((value) => value + 1);
  const handleCreateEvent = async (payload) => {
    await service.createCalendarEvent(calendarEventPayload(payload, eventTypes));
    setAddOpen(false);
    setReload((value) => value + 1);
    if (payload.start) updateNavigation({ date: payload.start });
    setToast({ message: `Event created as ${String(payload.status || "Draft").toLowerCase()}.` });
  };

  const eventButton = (event) => (
    <button
      key={event.id}
      type="button"
      className={`academic-planner-event is-${String(event.status || "published").toLowerCase()}`}
      style={{ "--event-color": eventTypes[event.type]?.color || CUSTOM_TYPE_COLOR }}
      onClick={() => setDetail(event)}
    >
      <span className="academic-planner-event-title">{event.title}</span>
      <span className="academic-planner-event-meta">
        <span className="academic-planner-category">
          <i />
          {eventTypes[event.type]?.label || event.type}
        </span>
        <span>
          <Clock3 size={13} />
          {event.allDay ? "All day" : [event.startTime, event.endTime].filter(Boolean).join(" – ") || "Scheduled"}
        </span>
      </span>
      <StatusBadge status={event.status || "Published"} />
    </button>
  );

  const actions = (event) => (
    <div className="academic-calendar-row-actions">
      <button type="button" aria-label={`View ${event.title}`} title="View details" onClick={() => setDetail(event)}>
        <Eye size={15} />
      </button>
    </div>
  );

  return (
    <div className="academic-calendar ro-calendar-shell">
      <header className="academic-calendar-page-heading">
        <span className="academic-calendar-heading-icon ro-calendar-heading-icon">
          <ThreeDIcon name="academic-calendar" size={40} />
        </span>
        <div>
          <h1>{title}</h1>
          <p>{subtitle}</p>
        </div>
      </header>

      {headerSlot}

      <div className="academic-planner-topline">
        <span className="academic-planner-context-label">
          Academic Calendar{contextLabel ? ` · ${contextLabel}` : ""}
        </span>
        <div className="ro-calendar-topline-actions">
          {allowCreateEvent ? (
            <button type="button" className="cms-btn cms-btn-primary" onClick={() => setAddOpen(true)}>
              <Plus size={15} /> Add Event
            </button>
          ) : null}
          <button type="button" className="cms-btn cms-btn-ghost" onClick={() => selectDate(todayKey())}>
            Today
          </button>
          <input
            type="month"
            aria-label="Jump to month and year"
            className="ro-calendar-month-picker"
            value={anchor.slice(0, 7)}
            onChange={(e) => {
              if (e.target.value) selectDate(`${e.target.value}-01`);
            }}
          />
          <button type="button" className="cms-btn cms-btn-ghost" disabled={loading} onClick={refresh}>
            <RotateCcw size={15} /> Refresh
          </button>
        </div>
      </div>

      <div className="academic-calendar-summary">
        {[
          ["Total Events", contextFilteredEvents.length, CalendarDays, "green"],
          ["Upcoming Events", contextUpcomingEvents.length, Clock3, "amber"],
          [
            "Examinations",
            contextFilteredEvents.filter((event) => ["examinations", "practical"].includes(event.type)).length,
            FileText,
            "blue",
          ],
          ["Holidays", contextFilteredEvents.filter((event) => event.type === "holidays").length, Sun, "red"],
        ].map(([label, count, Icon, color]) => (
          <div key={label}>
            <span className={`academic-planner-summary-icon is-${color}`}>
              <Icon size={24} />
            </span>
            <div>
              <span>{label}</span>
              <strong>{loading ? <Skeleton style={{ width: 48, height: 28 }} /> : count}</strong>
            </div>
            <span className="academic-summary-bars" aria-hidden="true">
              <i />
              <i />
              <i />
              <i />
              <i />
            </span>
          </div>
        ))}
      </div>

      {error ? (
        <div className={`ro-calendar-state-banner ${authBlocked ? "is-warning" : "is-error"}`} role="alert">
          <span className="ro-calendar-state-copy">
            {authBlocked ? <Lock size={18} /> : <AlertCircle size={18} />}
            <span>{error}</span>
          </span>
          {!authBlocked ? (
            <button type="button" className="cms-btn cms-btn-ghost" onClick={refresh}>
              Retry
            </button>
          ) : null}
        </div>
      ) : null}

      {!error && warnings.length > 0 ? (
        <div className="ro-calendar-state-banner is-warning" role="status">
          <span className="ro-calendar-state-copy">
            <AlertCircle size={18} />
            <span>{warnings.join(" ")}</span>
          </span>
        </div>
      ) : null}

      <div className="academic-planner-layout">
        <section className="academic-planner-main" aria-label="Academic event planner">
          <div className="academic-calendar-toolbar">
            <div className="academic-planner-period">
              {view !== "list" && (
                <button
                  type="button"
                  className="academic-planner-nav"
                  aria-label="Previous period"
                  onClick={() => move(-1)}
                >
                  <ChevronLeft size={18} />
                </button>
              )}
              <h2>{periodLabel}</h2>
              {view !== "list" && (
                <button
                  type="button"
                  className="academic-planner-nav"
                  aria-label="Next period"
                  onClick={() => move(1)}
                >
                  <ChevronRight size={18} />
                </button>
              )}
            </div>
            <div className="ro-calendar-toolbar-controls">
              <div className="academic-planner-view-switch" aria-label="Planner view">
                {["month", "week", "list"].map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    aria-pressed={view === mode}
                    className={view === mode ? "is-active" : ""}
                    onClick={() => {
                      updateNavigation({ view: mode, upcoming: null });
                      setPage(1);
                    }}
                  >
                    {mode[0].toUpperCase() + mode.slice(1)}
                  </button>
                ))}
              </div>
              <div className="ro-cat-dropdown-wrap" ref={catDropdownRef}>
                <button
                  type="button"
                  className={`ro-cat-trigger${catDropdownOpen ? " is-open" : ""}`}
                  aria-expanded={catDropdownOpen}
                  aria-haspopup="dialog"
                  onClick={toggleCategoryDropdown}
                >
                  <SlidersHorizontal size={15} aria-hidden="true" />
                  <span>Categories ({effectiveAppliedCategories.length})</span>
                  {catDropdownOpen ? (
                    <ChevronUp size={15} aria-hidden="true" />
                  ) : (
                    <ChevronDown size={15} aria-hidden="true" />
                  )}
                </button>
                {catDropdownOpen ? (
                  <div className="ro-cat-popover" role="dialog" aria-label="Event Categories">
                    <div className="ro-cat-popover-head">
                      <span>Event Categories</span>
                      <button
                        type="button"
                        className="ro-cat-select-all"
                        onClick={() => setPendingCategories(allCategoryKeys)}
                      >
                        Select all
                      </button>
                    </div>
                    <div className="ro-cat-popover-list">
                      {allCategoryKeys.length ? (
                        Object.entries(eventTypes).map(([key, cat]) => (
                          <label key={key} className="ro-cat-option">
                            <input
                              type="checkbox"
                              checked={pendingCategories.includes(key)}
                              onChange={() => togglePendingCategory(key)}
                            />
                            <span
                              className="ro-cat-dot"
                              style={{ "--event-color": cat.color || CUSTOM_TYPE_COLOR }}
                              aria-hidden="true"
                            />
                            <span className="ro-cat-label">{cat.label}</span>
                          </label>
                        ))
                      ) : (
                        <p className="ro-cat-popover-empty">No categories available.</p>
                      )}
                    </div>
                    <div className="ro-cat-popover-foot">
                      <button
                        type="button"
                        className="cms-btn cms-btn-ghost"
                        onClick={() => setPendingCategories([])}
                      >
                        Clear
                      </button>
                      <button type="button" className="cms-btn cms-btn-primary" onClick={applyPendingCategories}>
                        Apply
                      </button>
                    </div>
                  </div>
                ) : null}
              </div>
            </div>
          </div>

          {loading || (view !== "list" && rangeLoading) ? (
            <CalendarLoadingSkeleton view={view} />
          ) : (
            <>
              {!visible.length ? (
                <div className="ro-calendar-empty-state" role="status">
                  <CalendarDays size={32} aria-hidden="true" />
                  <p>No events scheduled for this period.</p>
                </div>
              ) : null}

              {view === "list" ? (
                <>
                  <div className="academic-calendar-list-toolbar">
                    <label className="academic-calendar-list-search">
                      <span>Search events</span>
                      <input
                        type="search"
                        value={listSearch}
                        placeholder="Search event name..."
                        onChange={(e) => {
                          setListSearch(e.target.value);
                          setPage(1);
                        }}
                      />
                    </label>
                    <span>{listEvents.length} events</span>
                  </div>
                  <div className="academic-calendar-table-wrap">
                    <table className="cms-table academic-calendar-table">
                      <thead>
                        <tr>
                          {[
                            ["title", "Event Name"],
                            ["type", "Event Type"],
                            ["start", "Start Date"],
                            ["end", "End Date"],
                            ["level", "Academic Level"],
                            ["group", "Group"],
                            ["status", "Status"],
                          ].map(([key, label]) => (
                            <th
                              key={key}
                              aria-sort={sortKey === key ? (ascending ? "ascending" : "descending") : "none"}
                            >
                              <button
                                type="button"
                                onClick={() => {
                                  setSortKey(key);
                                  setAscending(sortKey === key ? !ascending : true);
                                  setPage(1);
                                }}
                              >
                                {label}
                              </button>
                            </th>
                          ))}
                          <th>Details</th>
                        </tr>
                      </thead>
                      <tbody>
                        {sorted.slice((currentPage - 1) * pageSize, currentPage * pageSize).map((event) => (
                          <tr key={event.id}>
                            <td data-label="Event Name">
                              <button
                                type="button"
                                className="academic-calendar-title-button"
                                onClick={() => setDetail(event)}
                              >
                                {event.title}
                              </button>
                            </td>
                            <td data-label="Event Type">
                              <span
                                className="academic-list-category"
                                style={{ "--event-color": eventTypes[event.type]?.color || CUSTOM_TYPE_COLOR }}
                              >
                                <i aria-hidden="true" />
                                {eventTypes[event.type]?.label || event.type}
                              </span>
                            </td>
                            <td data-label="Start Date">{displayDate(event.start)}</td>
                            <td data-label="End Date">{displayDate(event.end)}</td>
                            <td data-label="Academic Level">
                              {event.academicLevelName || event.academicLevel || "All"}
                            </td>
                            <td data-label="Group">{event.groupName || "All"}</td>
                            <td data-label="Status">
                              <StatusBadge status={event.status || "Published"} />
                            </td>
                            <td data-label="Details">{actions(event)}</td>
                          </tr>
                        ))}
                        {!sorted.length ? (
                          <tr>
                            <td colSpan={8}>No events match your search.</td>
                          </tr>
                        ) : null}
                      </tbody>
                    </table>
                  </div>
                  <AcademicCalendarPagination
                    page={currentPage}
                    totalRows={sorted.length}
                    pageSize={pageSize}
                    onPageChange={setPage}
                    onPageSizeChange={(size) => {
                      setPageSize(size);
                      setPage(1);
                    }}
                  />
                </>
              ) : (
                <PlannerTimeline
                  readOnly
                  timeline={timeline}
                  view={view}
                  eventButton={eventButton}
                  anchor={anchor}
                  events={categoryFilteredRangeEvents}
                  selectedDate={selectedDate}
                  onSelectDate={selectDate}
                  onEvent={setDetail}
                  eventTypes={eventTypes}
                  actions={actions}
                />
              )}
            </>
          )}
        </section>

        <PlannerAside
          filtered={filtered}
          upcoming={upcoming}
          loading={loading}
          busy={false}
          setDetail={setDetail}
          viewAll={() => {
            updateNavigation({ view: "list", upcoming: "true" });
            setPage(1);
          }}
          reset={refresh}
          eventTypes={eventTypes}
          metrics={null}
        />
      </div>

      {detail ? (
        <Modal
          className="academic-calendar-modal"
          title={detail.title}
          onClose={() => setDetail(null)}
          footer={
            <button type="button" className="cms-btn cms-btn-ghost" onClick={() => setDetail(null)}>
              Close
            </button>
          }
        >
          <dl className="academic-calendar-details">
            {[
              [
                "Source",
                detail.source === "calendar"
                  ? "Academic Calendar"
                  : detail.source === "holidays"
                    ? "Holiday Management"
                    : "Examination Management",
              ],
              ["Holiday Type", detail.holidayType],
              ["Subject", detail.subjectName],
              ["Event Type", eventTypes[detail.type]?.label || detail.type],
              ["Audience", detail.audience || detail.targetAudience || detail.eventAudience],
              ["Status", detail.status],
              ["Description", detail.description || detail.reason],
              ["Remarks", detail.remarks],
              ["Start Date", displayDate(detail.start)],
              ["End Date", displayDate(detail.end)],
              [
                "Time",
                detail.allDay
                  ? "All day"
                  : [detail.startTime, detail.endTime].filter(Boolean).join(" – ") || "Scheduled",
              ],
              ["Campus", detail.campusName],
              ["Board", detail.boardName],
              ["Academic Year", detail.academicYearName],
              ["Academic Level", detail.academicLevelName || detail.academicLevel],
              ["Group", detail.groupName],
              ["Programme", detail.programName],
              ["Section", detail.sectionName],
              ["Location", detail.location],
            ]
              .filter(([, value]) => value)
              .map(([label, value]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{label === "Status" ? <StatusBadge status={value} /> : value}</dd>
                </div>
              ))}
          </dl>
        </Modal>
      ) : null}

      {allowCreateEvent && addOpen ? (
        <AcademicCalendarEventForm
          event={null}
          defaults={{
            campusId: String(normalizedScope.campusId || selectedCampusId || ""),
            boardId: String(normalizedScope.boardId || selectedBoardId || ""),
            academicYearId: String(normalizedScope.academicYearId || selectedAcademicYearId || ""),
            start: anchor,
            end: anchor,
          }}
          onClose={() => setAddOpen(false)}
          onSave={handleCreateEvent}
          eventTypes={eventTypes}
          masters={{ boards, years: academicYears }}
        />
      ) : null}

      {toast ? <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} /> : null}
    </div>
  );
}
