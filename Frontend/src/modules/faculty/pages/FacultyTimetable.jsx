import React, { useState, useEffect, useMemo, useCallback, useRef } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router-dom";
import {
  X,
  Calendar,
  Clock,
  MapPin,
  BookOpen,
  Users,
  AlertCircle,
  RefreshCw,
  CheckCircle2,
  ChevronRight,
  Info,
  User,
  Coffee,
  Sun,
} from "lucide-react";
import "../styles/FacultyTimetable.css";
import "@/modules/admin/AdminTimetable/TimetablePage.css";
import { useFacultySafe } from "../FacultyContext.jsx";
import { useAcademicContext } from "@/context/AcademicContext.jsx";
import { useCampusContext } from "@/context/CampusContext.jsx";
import apiClient from "@/api/axios.js";
import { apiEndpoints } from "@/api/apiEndpoints.js";
import { getAuthUser, getAuthToken } from "@/modules/auth/authStorage.js";
import { getStaffSubjectAllocations } from "@/api/staffApi.js";

// Standard College Working Days (Monday through Saturday, matching Admin Timetable)
export const COLLEGE_WORKING_DAYS = [
  { dayOfWeek: 1, key: "MON", full: "Monday" },
  { dayOfWeek: 2, key: "TUE", full: "Tuesday" },
  { dayOfWeek: 3, key: "WED", full: "Wednesday" },
  { dayOfWeek: 4, key: "THU", full: "Thursday" },
  { dayOfWeek: 5, key: "FRI", full: "Friday" },
  { dayOfWeek: 6, key: "SAT", full: "Saturday" },
];

function derivePeriodsFromSlots(slots = []) {
  const byKey = new Map();
  slots.forEach((s, idx) => {
    const pId = Number(s.periodId || 0);
    const pName = s.periodName || (s.periodNumber ? `Period ${s.periodNumber}` : `Period ${idx + 1}`);
    const key = pId > 0 ? `id-${pId}` : `name-${String(pName).toLowerCase()}-${String(s.startTime || "").slice(0, 5)}`;
    if (!byKey.has(key)) {
      const numMatch = String(pName).match(/\d+/);
      byKey.set(key, {
        id: pId > 0 ? pId : idx + 1,
        periodId: pId > 0 ? pId : idx + 1,
        periodNumber: s.periodNumber ?? (numMatch ? parseInt(numMatch[0], 10) : idx + 1),
        name: pName,
        startTime: s.startTime || "",
        endTime: s.endTime || "",
        timeRange: formatSlotTimeRange(s.startTime, s.endTime),
        isBreak: false,
      });
    }
  });
  return Array.from(byKey.values()).sort((a, b) => {
    if (a.startTime && b.startTime) return String(a.startTime).localeCompare(String(b.startTime));
    return Number(a.periodNumber || a.periodId || 0) - Number(b.periodNumber || b.periodId || 0);
  });
}

function formatTime12h(timeStr) {
  if (!timeStr) return "";
  const parts = String(timeStr).split(":");
  if (parts.length < 2) return timeStr;
  let hour = parseInt(parts[0], 10);
  const min = parts[1];
  const ampm = hour >= 12 ? "PM" : "AM";
  hour = hour % 12;
  if (hour === 0) hour = 12;
  const padHour = String(hour).padStart(2, "0");
  return `${padHour}:${min} ${ampm}`;
}

function formatSlotTimeRange(startTime, endTime) {
  if (!startTime || !endTime) return "";
  const s = String(startTime).slice(0, 5);
  const e = String(endTime).slice(0, 5);
  return `${s} - ${e}`;
}

function getFacultyStaffId(profile, auth) {
  // 1. Check explicit StaffId from JWT token claims
  try {
    const token = getAuthToken();
    if (token) {
      const parts = token.split(".");
      if (parts.length >= 2) {
        const decoded = JSON.parse(atob(parts[1].replace(/-/g, "+").replace(/_/g, "/")));
        const claimStaffId = Number(decoded?.StaffId || decoded?.staffId);
        if (claimStaffId > 0) return claimStaffId;
      }
    }
  } catch {
    /* ignore parsing errors */
  }

  // 2. Check profile or auth staffId
  const candidate = Number(profile?.staffId || auth?.staffId || profile?.facultyId || auth?.facultyId);
  if (candidate > 0) return candidate;

  // 3. Fallback
  const fallbackId = Number(profile?.id || auth?.id);
  if (fallbackId > 0 && (auth?.role === "Faculty" || auth?.role === "Staff" || auth?.role === "Teacher")) {
    return fallbackId;
  }

  return null;
}

export default function FacultyTimetable() {
  const context = useFacultySafe();
  const profileData = context?.profileData || {};
  const authUser = getAuthUser();
  const { selectedCampusId } = useCampusContext?.() || {};
  const { selectedAcademicYearId } = useAcademicContext?.() || {};

  const [timetableSlots, setTimetableSlots] = useState([]);
  const [allocatedSubjects, setAllocatedSubjects] = useState([]);
  const [canonicalPeriods, setCanonicalPeriods] = useState([]);
  const [loading, setLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState(null);
  const [selectedSlot, setSelectedSlot] = useState(null);
  const navigate = useNavigate();

  const isFetchingRef = useRef(false);
  const hasLoadedSlotsRef = useRef(false);

  // Derive authentic StaffId strictly (e.g. 1108 for Tanjiro Kamado)
  const staffId = useMemo(() => {
    return getFacultyStaffId(profileData, authUser);
  }, [
    profileData?.staffId,
    profileData?.id,
    profileData?.facultyId,
    authUser?.staffId,
    authUser?.id,
    authUser?.facultyId,
  ]);

  // Current calendar day state: 0 = Sunday, 1 = Monday, ..., 6 = Saturday
  const currentCalendarDay = useMemo(() => new Date().getDay(), []);
  const isSundayToday = currentCalendarDay === 0;

  const currentDayName = useMemo(() => {
    const names = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
    return names[currentCalendarDay];
  }, [currentCalendarDay]);

  const fetchTimetable = useCallback(async (isManualRefresh = false) => {
    if (isFetchingRef.current) return;
    isFetchingRef.current = true;

    // Structure preservation: keep grid mounted on subsequent refreshes
    if (isManualRefresh || hasLoadedSlotsRef.current) {
      setIsRefreshing(true);
    } else {
      setLoading(true);
    }
    setError(null);
    try {
      if (!staffId) {
        setTimetableSlots([]);
        setAllocatedSubjects([]);
        setLoading(false);
        setIsRefreshing(false);
        return;
      }

      const endpoint = apiEndpoints?.timetable?.getByFaculty
        ? apiEndpoints.timetable.getByFaculty(staffId)
        : `/api/v1/timetable/faculty/${staffId}`;

      const params = {};
      if (selectedCampusId) params.campusId = selectedCampusId;
      if (selectedAcademicYearId) params.academicYearId = selectedAcademicYearId;

      // Query primary endpoint with StaffId alongside profile subject allocations
      const [res, allocRes] = await Promise.allSettled([
        apiClient.get(endpoint, { params }),
        getStaffSubjectAllocations(staffId),
      ]);

      let items = [];
      if (res.status === "fulfilled") {
        const val = res.value;
        items = Array.isArray(val?.data)
          ? val.data
          : Array.isArray(val?.data?.data)
          ? val.data.data
          : Array.isArray(val)
          ? val
          : [];
      }

      setTimetableSlots(items);
      hasLoadedSlotsRef.current = items.length > 0;

      if (allocRes.status === "fulfilled") {
        const rawAllocs = allocRes.value?.data?.data || allocRes.value?.data || [];
        setAllocatedSubjects(Array.isArray(rawAllocs) ? rawAllocs : []);
      }

      // Context parameters for period structure derived from slot items or active context
      const contextParams = { ...params };
      if (items.length > 0) {
        const first = items[0];
        if (first.boardId) contextParams.boardId = first.boardId;
        if (first.academicLevelId) contextParams.academicLevelId = first.academicLevelId;
        if (first.academicYearId) contextParams.academicYearId = first.academicYearId;
        if (first.groupId) contextParams.groupId = first.groupId;
        if (first.campusId) contextParams.campusId = first.campusId;
      }

      // Fetch dynamic period structure from context or periods endpoint
      let rawPeriods = [];
      try {
        const structRes = await apiClient.get(apiEndpoints.periodStructures.context, { params: contextParams });
        const list = Array.isArray(structRes?.data) ? structRes.data : structRes?.data?.data;
        if (Array.isArray(list) && list.length > 0) {
          rawPeriods = list;
        }
      } catch {
        // Fallback
      }

      if (!rawPeriods.length) {
        try {
          const pRes = await apiClient.get(apiEndpoints.periods.getAll, { params: contextParams });
          const list = Array.isArray(pRes?.data) ? pRes.data : pRes?.data?.data;
          if (Array.isArray(list) && list.length > 0) {
            rawPeriods = list;
          }
        } catch {
          // Fallback to ADMIN_CANONICAL_PERIODS
        }
      }

      if (rawPeriods.length > 0) {
        const sorted = [...rawPeriods].sort((a, b) => {
          const ordA = Number(a.displayOrder ?? a.DisplayOrder ?? a.periodId ?? a.PeriodId ?? 0);
          const ordB = Number(b.displayOrder ?? b.DisplayOrder ?? b.periodId ?? b.PeriodId ?? 0);
          return ordA - ordB;
        });
        const mappedPeriods = sorted.map((p, idx) => {
          const isBrk = Boolean(p.isBreak ?? p.IsBreak);
          const pName = p.periodName || p.PeriodName || p.name || p.Name;
          const sTime = p.startTime || p.StartTime;
          const eTime = p.endTime || p.EndTime;
          const numMatch = String(pName).match(/\d+/);
          const pId = Number(p.periodId ?? p.PeriodId ?? p.id ?? idx + 1);
          return {
            id: pId,
            periodId: pId,
            periodNumber: isBrk ? null : (numMatch ? parseInt(numMatch[0], 10) : idx + 1),
            name: pName,
            startTime: sTime,
            endTime: eTime,
            timeRange: formatSlotTimeRange(sTime, eTime),
            isBreak: isBrk,
          };
        });
        // Merge any periods from assigned slots (e.g. different section period structures) missing from canonicalPeriods
        const slotDerived = derivePeriodsFromSlots(items);
        slotDerived.forEach((sp) => {
          const spNameNorm = String(sp.name || "").trim().toLowerCase();
          const spStartPrefix = sp.startTime ? String(sp.startTime).slice(0, 5) : "";
          const exists = mappedPeriods.some(
            (mp) =>
              (!mp.isBreak) &&
              (Number(mp.periodId) === Number(sp.periodId) ||
                (spNameNorm && String(mp.name || "").trim().toLowerCase() === spNameNorm) ||
                (spStartPrefix && mp.startTime && String(mp.startTime).slice(0, 5) === spStartPrefix))
          );
          if (!exists) {
            mappedPeriods.push(sp);
          }
        });
        mappedPeriods.sort((a, b) => {
          if (a.startTime && b.startTime) return String(a.startTime).localeCompare(String(b.startTime));
          return Number(a.periodNumber || a.periodId || 0) - Number(b.periodNumber || b.periodId || 0);
        });
        setCanonicalPeriods(mappedPeriods);
      } else {
        setCanonicalPeriods(derivePeriodsFromSlots(items));
      }
    } catch (err) {
      console.warn("Failed to fetch faculty timetable:", err);
      setError("Unable to connect to timetable service. Please try refreshing.");
    } finally {
      setLoading(false);
      setIsRefreshing(false);
      isFetchingRef.current = false;
    }
  }, [staffId, selectedCampusId, selectedAcademicYearId]);

  useEffect(() => {
    fetchTimetable(false);
  }, [fetchTimetable]);

  // Working days matching Admin Portal Timetable
  const workingDays = COLLEGE_WORKING_DAYS;

  // Count lectures scheduled for today
  const todayLectures = useMemo(() => {
    if (!timetableSlots || !timetableSlots.length) return [];
    return timetableSlots.filter((slot) => {
      const slotDayName = String(slot.dayName || "").trim().toLowerCase();
      const slotDayNum = Number(slot.dayOfWeek);
      return (
        slotDayName === currentDayName.toLowerCase() ||
        slotDayNum === currentCalendarDay ||
        (currentCalendarDay === 0 && (slotDayNum === 7 || slotDayName === "sunday"))
      );
    });
  }, [timetableSlots, currentCalendarDay, currentDayName]);

  // Matrix lookup: Day + Period -> matching Slots (supports multiple sections/structures per faculty)
  const slotsByDayAndPeriod = useMemo(() => {
    const grid = new Map();
    if (!timetableSlots?.length || !canonicalPeriods?.length) return grid;

    const teachingPeriods = canonicalPeriods.filter((p) => !p.isBreak);
    workingDays.forEach((day) => {
      const daySlots = timetableSlots.filter((s) => {
        const slotDay = String(s.dayName || "").trim().toLowerCase();
        const slotNum = Number(s.dayOfWeek);
        return slotDay === day.full.toLowerCase() || slotNum === day.dayOfWeek;
      });

      daySlots.forEach((slot) => {
        const slotPid = Number(slot.periodId || 0);
        const slotPName = String(slot.periodName || "").trim().toLowerCase();
        const slotStart = slot.startTime ? String(slot.startTime).slice(0, 5) : "";
        const slotNumMatch = slotPName.match(/\d+/);
        const slotPNum = slot.periodNumber != null ? Number(slot.periodNumber) : (slotNumMatch ? parseInt(slotNumMatch[0], 10) : null);

        const matchedPeriod =
          teachingPeriods.find((p) => Number(p.periodId || p.id) > 0 && Number(p.periodId || p.id) === slotPid) ||
          (slotStart ? teachingPeriods.find((p) => p.startTime && String(p.startTime).slice(0, 5) === slotStart) : null) ||
          (slotPName ? teachingPeriods.find((p) => String(p.name || "").trim().toLowerCase() === slotPName) : null) ||
          (slotPNum != null ? teachingPeriods.find((p) => Number(p.periodNumber) === slotPNum) : null) ||
          teachingPeriods[0];

        if (matchedPeriod) {
          const key = `${day.dayOfWeek}|${matchedPeriod.id}`;
          if (!grid.has(key)) grid.set(key, []);
          grid.get(key).push(slot);
        }
      });
    });

    return grid;
  }, [timetableSlots, canonicalPeriods, workingDays]);

  // Close slot details modal on escape key
  useEffect(() => {
    if (!selectedSlot) return undefined;
    const handleEscape = (e) => {
      if (e.key === "Escape") setSelectedSlot(null);
    };
    document.addEventListener("keydown", handleEscape);
    return () => document.removeEventListener("keydown", handleEscape);
  }, [selectedSlot]);

  // Statistics & aggregation
  const stats = useMemo(() => {
    const sections = new Set();
    const subjects = new Set();
    const rooms = new Set();
    const subjectPeriodCounts = {};

    timetableSlots.forEach((s) => {
      if (s.sectionName) sections.add(s.sectionName);
      if (s.subjectName) {
        subjects.add(s.subjectName);
        subjectPeriodCounts[s.subjectName] = (subjectPeriodCounts[s.subjectName] || 0) + 1;
      }
      if (s.roomName || s.roomCode) rooms.add(s.roomName || s.roomCode);
    });

    return {
      totalPeriods: timetableSlots.length,
      totalSections: sections.size,
      sectionList: Array.from(sections),
      totalSubjects: subjects.size,
      subjectList: Array.from(subjects),
      subjectPeriodCounts,
      totalRooms: rooms.size,
      totalAllocatedSubjects: allocatedSubjects.length,
    };
  }, [timetableSlots, allocatedSubjects]);

  const effectiveFacultyName =
    timetableSlots[0]?.facultyName ||
    timetableSlots[0]?.staffName ||
    profileData.fullName ||
    profileData.name ||
    authUser?.name ||
    "Faculty Member";

  return (
    <div className="faculty-tt-container timetable-module">
      {/* Header Card with Stat Chips & Subtle Refresh Action */}
      <div className="faculty-tt-head-card">
        <div className="faculty-tt-head-info">
          <div className="faculty-tt-title-row">
            <div className="faculty-tt-icon-badge">
              <Calendar size={22} />
            </div>
            <div>
              <div className="faculty-tt-title-wrap">
                <h1 className="faculty-tt-title">My Timetable</h1>
                <span className="faculty-tt-status-pill">Published</span>
              </div>
              <p className="faculty-tt-subtitle">
                Weekly academic lecture schedule, assigned sections, and classroom venues.
              </p>
            </div>
          </div>
        </div>

        <div className="faculty-tt-toolbar">
          <div className="faculty-tt-stat-chips">
            <div className="faculty-tt-stat-chip chip-periods" title="Total teaching periods scheduled per week">
              <Clock size={14} />
              <span className="stat-number">{stats.totalPeriods}</span>
              <span className="stat-label">Periods / Week</span>
            </div>

            {stats.totalSections > 0 && (
              <div
                className="faculty-tt-stat-chip chip-sections"
                title={`Assigned Sections (${stats.totalSections}): ${stats.sectionList.join(", ")}`}
              >
                <Users size={14} />
                <span className="stat-number">{stats.totalSections}</span>
                <span className="stat-label">Sections</span>
              </div>
            )}

            {(stats.totalSubjects > 0 || allocatedSubjects.length > 0) && (
              <div
                className="faculty-tt-stat-chip chip-subjects"
                title={`Active in Timetable: ${stats.subjectList.join(", ") || "None"}${
                  allocatedSubjects.length
                    ? ` | Allocated: ${allocatedSubjects.map((a) => a.subjectName || a.name).join(", ")}`
                    : ""
                }`}
              >
                <BookOpen size={14} />
                <span className="stat-number">{stats.totalSubjects}</span>
                <span className="stat-label">Subjects</span>
              </div>
            )}
          </div>

          {/* Subtle, secondary Refresh action */}
          <button
            type="button"
            className={`faculty-tt-refresh-btn ${isRefreshing ? "is-refreshing" : ""}`}
            onClick={() => fetchTimetable(true)}
            disabled={loading || isRefreshing}
            title="Refresh authentic timetable data from Admin Management"
          >
            <RefreshCw size={13} className={isRefreshing ? "dashboard-spin" : ""} />
            <span>{isRefreshing ? "Refreshing..." : "Refresh"}</span>
          </button>
        </div>
      </div>

      {/* Main Timetable Card */}
      <div className={`faculty-tt-main-card ${isRefreshing ? "is-refreshing-grid" : ""}`}>
        {isRefreshing && <div className="faculty-tt-refresh-progress-bar" />}

        {/* State 1: Network / API Failure */}
        {!loading && !isRefreshing && error && timetableSlots.length === 0 ? (
          <div className="faculty-tt-empty-state state-error">
            <div className="faculty-tt-empty-icon icon-error">
              <AlertCircle size={32} />
            </div>
            <h3>Unable to Load Timetable</h3>
            <p>{error}</p>
            <button className="faculty-tt-action-btn btn-primary" onClick={() => fetchTimetable(true)}>
              <RefreshCw size={14} /> Try Again
            </button>
          </div>
        ) : !loading && !isRefreshing && timetableSlots.length === 0 ? (
          /* State 2: No Timetable Assigned / Generated Yet */
          <div className="faculty-tt-empty-state">
            <div className="faculty-tt-empty-icon">
              <Calendar size={36} />
            </div>
            <h3>Your Timetable Has Not Been Assigned Yet</h3>
            <p className="empty-desc">
              The academic timetable for your faculty profile has not been assigned or published yet by the administration.
              Once generated and published in Timetable Management, your assigned classes will automatically appear here.
            </p>
            <div className="faculty-tt-empty-note">
              <Info size={16} />
              <span>
                Timetables are centrally authored in <strong>Admin Timetable Management</strong>. Contact your department administrator if your schedule is pending.
              </span>
            </div>
            <button className="faculty-tt-action-btn btn-subtle" onClick={() => fetchTimetable(true)}>
              <RefreshCw size={13} /> Check Again
            </button>
          </div>
        ) : loading && timetableSlots.length === 0 ? (
          /* State 3: Structure-Preserving Initial Skeleton Table */
          <div className="ttm-grid-wrap faculty-tt-skeleton-table-wrap">
            <table className="ttm-grid">
              <thead>
                <tr>
                  <th>Day</th>
                  {(canonicalPeriods.length > 0
                    ? canonicalPeriods
                    : [1, 2, 3, 4, 5, 6].map((n) => ({ id: `sk-${n}`, name: `Period ${n}`, isBreak: false }))
                  ).map((period) => (
                    <th key={period.id}>
                      {period.name}
                      {period.timeRange ? <small>{period.timeRange}</small> : null}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {COLLEGE_WORKING_DAYS.map((day) => (
                  <tr key={day.key}>
                    <th>{day.full}</th>
                    {(canonicalPeriods.length > 0
                      ? canonicalPeriods
                      : [1, 2, 3, 4, 5, 6].map((n) => ({ id: `sk-${n}`, name: `Period ${n}`, isBreak: false }))
                    ).map((period) => (
                      <td key={period.id} className={period.isBreak ? "break" : "slot"}>
                        {period.isBreak ? (
                          String(period.name).toLowerCase().includes("lunch") ? "Lunch Break" : "Tea Break"
                        ) : (
                          <div className="faculty-tt-cell-skeleton" />
                        )}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          /* State 4 & 5: Timetable Available - Grid STAYS INTACT DURING REFRESH! */
          <>
            {/* Sunday / Scheduled Non-Working Day Banner */}
            {isSundayToday && (
              <div className="faculty-tt-sunday-banner">
                <div className="faculty-tt-sunday-icon">
                  <Calendar size={22} />
                </div>
                <div className="faculty-tt-sunday-content">
                  <h3 className="faculty-tt-sunday-title">No Classes Scheduled Today</h3>
                  <p className="faculty-tt-sunday-desc">
                    Enjoy your day off! Your weekly timetable is available below for the upcoming working days.
                  </p>
                </div>
                <div className="faculty-tt-sunday-badge">
                  <span>Weekly Off (Sunday)</span>
                </div>
              </div>
            )}

            {/* Regular Working Day with 0 lectures today */}
            {!isSundayToday && todayLectures.length === 0 && (
              <div className="faculty-tt-weekday-off-banner">
                <div className="faculty-tt-weekday-off-icon">
                  <Sun size={20} />
                </div>
                <div className="faculty-tt-weekday-off-content">
                  <h3 className="faculty-tt-weekday-off-title">No Lectures Scheduled Today</h3>
                  <p className="faculty-tt-weekday-off-desc">
                    No lectures are scheduled for you today ({currentDayName}). Review your complete weekly schedule below.
                  </p>
                </div>
              </div>
            )}

            {/* Admin Portal Exact Structure Timetable Grid */}
            <div className={`ttm-grid-wrap ${isRefreshing ? "is-refreshing-opacity" : ""}`}>
              <table className="ttm-grid">
                <thead>
                  <tr>
                    <th>Day</th>
                    {canonicalPeriods.map((period) => (
                      <th key={period.id}>
                        {period.name}
                        {period.timeRange ? <small>{period.timeRange}</small> : null}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {workingDays.map((day) => {
                    const isToday = currentCalendarDay === day.dayOfWeek;
                    return (
                      <tr key={day.key} className={isToday ? "is-today-row" : ""}>
                        <th>{day.full}</th>

                        {canonicalPeriods.map((period) => {
                          if (period.isBreak) {
                            const breakTitle = String(period.name).toLowerCase().includes("lunch")
                              ? "Lunch Break"
                              : "Tea Break";
                            return (
                              <td className="break" key={period.id}>
                                {breakTitle}
                              </td>
                            );
                          }

                          const cellSlots = slotsByDayAndPeriod.get(`${day.dayOfWeek}|${period.id}`) || [];
                          return (
                            <td className="slot" key={period.id}>
                              {cellSlots.length > 0 ? (
                                cellSlots.map((slot, sIdx) => (
                                  <button
                                    key={slot.id || slot.timetableId || sIdx}
                                    type="button"
                                    className="ttm-slot-btn"
                                    style={sIdx > 0 ? { marginTop: "6px" } : undefined}
                                    onClick={() => setSelectedSlot({ ...slot, dayName: day.full, periodName: slot.periodName || period.name })}
                                    title={`${slot.subjectName || slot.subjectCode} · ${slot.sectionName} · Room: ${slot.roomName || slot.roomCode || "—"}`}
                                  >
                                    <b>{slot.subjectName || slot.subjectCode}</b>
                                    <span>
                                      {slot.groupName ? `${slot.groupName} - ` : ""}
                                      {slot.sectionName || "Section"}
                                    </span>
                                    <small>
                                      {slot.roomName || slot.roomCode
                                        ? (String(slot.roomName || slot.roomCode).startsWith("Room")
                                            ? slot.roomName || slot.roomCode
                                            : `Room ${slot.roomName || slot.roomCode}`)
                                        : "Room —"}
                                    </small>
                                  </button>
                                ))
                              ) : (
                                <span className="ttm-empty-slot" aria-label="No class assigned">
                                  —
                                </span>
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {/* Authentic Lecture Details Modal Dialog (Project Structure & Aligned CSS) */}
      {selectedSlot && createPortal(
        <div
          className="faculty-tt-modal-backdrop"
          onClick={() => setSelectedSlot(null)}
          role="presentation"
        >
          <div
            className="faculty-tt-modal-card"
            role="dialog"
            aria-modal="true"
            aria-label="Lecture Details"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="faculty-tt-modal-header">
              <div className="modal-header-info">
                <div className="modal-header-icon">
                  <BookOpen size={20} />
                </div>
                <div>
                  <h3 className="modal-title">Lecture Details</h3>
                  <span className="modal-subtitle">
                    {selectedSlot.dayName} · {selectedSlot.periodName || `Period ${selectedSlot.periodNumber || ""}`} ({formatSlotTimeRange(selectedSlot.startTime, selectedSlot.endTime) || `${formatTime12h(selectedSlot.startTime)} – ${formatTime12h(selectedSlot.endTime)}`})
                  </span>
                </div>
              </div>
              <button
                type="button"
                className="modal-close-btn"
                onClick={() => setSelectedSlot(null)}
                aria-label="Close dialog"
              >
                <X size={18} />
              </button>
            </div>

            {/* Modal Body */}
            <div className="faculty-tt-modal-body">
              {/* Subject Banner */}
              <div className="modal-subject-banner">
                <div className="modal-badges-row">
                  {selectedSlot.subjectCode && (
                    <span className="modal-badge badge-code">{selectedSlot.subjectCode}</span>
                  )}
                  {selectedSlot.sectionName && (
                    <span className="modal-badge badge-section">
                      {selectedSlot.groupName ? `${selectedSlot.groupName} — ` : ""}
                      {selectedSlot.sectionName}
                    </span>
                  )}
                  <span className="modal-badge badge-status">
                    <CheckCircle2 size={12} /> Scheduled Lecture
                  </span>
                </div>
                <h4 className="modal-subject-name">{selectedSlot.subjectName || "Subject"}</h4>
                {(selectedSlot.academicLevelName || selectedSlot.programName || selectedSlot.boardName) && (
                  <div className="modal-academic-path">
                    {selectedSlot.academicLevelName && <span>{selectedSlot.academicLevelName}</span>}
                    {selectedSlot.academicLevelName && (selectedSlot.programName || selectedSlot.groupName) && (
                      <ChevronRight size={12} />
                    )}
                    {(selectedSlot.groupName || selectedSlot.programName) && (
                      <span>{selectedSlot.groupName || selectedSlot.programName}</span>
                    )}
                    {selectedSlot.boardName && <ChevronRight size={12} />}
                    {selectedSlot.boardName && <span>{selectedSlot.boardName}</span>}
                  </div>
                )}
              </div>

              {/* 2-Column Details Grid with Clean Alignments */}
              <div className="modal-details-grid">
                <div className="modal-detail-item">
                  <span className="detail-label">Classroom / Venue</span>
                  <strong className="detail-value">
                    <span className="detail-icon">📍</span>
                    <span>
                      {String(selectedSlot.roomName || selectedSlot.roomCode || "").startsWith("Room")
                        ? selectedSlot.roomName || selectedSlot.roomCode
                        : `Room ${selectedSlot.roomName || selectedSlot.roomCode || "—"}`}
                    </span>
                  </strong>
                </div>

                <div className="modal-detail-item">
                  <span className="detail-label">Period Timing</span>
                  <strong className="detail-value">
                    <span className="detail-icon">⏱️</span>
                    <span>
                      {selectedSlot.periodName || `Period ${selectedSlot.periodNumber || ""}`} (
                      {formatTime12h(selectedSlot.startTime)} – {formatTime12h(selectedSlot.endTime)})
                    </span>
                  </strong>
                </div>

                <div className="modal-detail-item">
                  <span className="detail-label">Group & Section</span>
                  <strong className="detail-value">
                    <span className="detail-icon">📚</span>
                    <span>
                      {selectedSlot.groupName ? `${selectedSlot.groupName} — ` : ""}
                      {selectedSlot.sectionName || "Section"}
                    </span>
                  </strong>
                </div>

                <div className="modal-detail-item">
                  <span className="detail-label">Academic Year</span>
                  <strong className="detail-value">
                    <span className="detail-icon">🗓️</span>
                    <span>{selectedSlot.academicYearName || "2026-2027"}</span>
                  </strong>
                </div>

                <div className="modal-detail-item">
                  <span className="detail-label">Faculty Member</span>
                  <strong className="detail-value">
                    <span className="detail-icon">👤</span>
                    <span>
                      {selectedSlot.facultyName || effectiveFacultyName}
                      {profileData.employeeId ? ` (${profileData.employeeId})` : ""}
                    </span>
                  </strong>
                </div>

                <div className="modal-detail-item">
                  <span className="detail-label">Lecture Type / Remarks</span>
                  <strong className="detail-value">
                    <span className="detail-icon">📝</span>
                    <span>{selectedSlot.remarks || "Theory Lecture"}</span>
                  </strong>
                </div>
              </div>
            </div>

            {/* Modal Footer */}
            <div className="faculty-tt-modal-footer">
              <button
                type="button"
                className="faculty-tt-modal-btn btn-primary"
                onClick={() => {
                  setSelectedSlot(null);
                  navigate("/faculty-dashboard/classes");
                }}
              >
                Go to Class →
              </button>
              <button
                type="button"
                className="faculty-tt-modal-btn btn-secondary"
                onClick={() => setSelectedSlot(null)}
              >
                Close
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
