import React, { useState, useEffect, useMemo, useCallback, useRef } from "react";
import {
  Clock,
  RefreshCw,
  Info,
  ChevronRight,
  UserCheck,
  CalendarDays,
  Users,
  Award,
  BookOpen,
  ClipboardCheck,
  CheckCircle2,
  AlertTriangle,
  ArrowUpRight,
  GraduationCap,
  Plus,
  Wallet,
} from "lucide-react";
import ThreeDIcon from "@/components/common/ThreeDIcon.jsx";
import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Tooltip,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  LabelList,
} from "recharts";
import { useFaculty } from "../FacultyContext.jsx";
import { useCampusContext } from "@/context/CampusContext.jsx";
import { useAcademicContext } from "@/context/AcademicContext.jsx";
import apiClient from "@/api/axios.js";
import { apiEndpoints } from "@/api/apiEndpoints.js";
import { attendanceService } from "@/api/attendanceService.js";
import { getAuthToken, getAuthUser } from "@/modules/auth/authStorage.js";
import totalStudentsIcon from "@/assets/dashboard-3d/total-students.png";
import teachingStaffIcon from "@/assets/dashboard-3d/teaching-staff.png";
import nonTeachingStaffIcon from "@/assets/dashboard-3d/non-teaching-staff.png";
import totalGroupsIcon from "@/assets/dashboard-3d/total-groups.png";
import totalSectionsIcon from "@/assets/dashboard-3d/total-sections.png";
import addStudentIcon from "@/assets/dashboard-3d/add-student.png";
import addStaffIcon from "@/assets/dashboard-3d/add-staff.png";
import createGroupIcon from "@/assets/dashboard-3d/create-group.png";
import createSectionIcon from "@/assets/dashboard-3d/create-section.png";
import createExamIcon from "@/assets/dashboard-3d/create-exam.png";
import markAttendanceIcon from "@/assets/dashboard-3d/mark-attendance.png";
import "../styles/FacultyDashboardHome.css";
import { Skeleton, SkeletonAvatar, SkeletonButton, SkeletonText } from "@/shared/components/Ui.jsx";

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

function parseTimeToMinutes(timeStr) {
  if (!timeStr) return null;
  const match = String(timeStr).trim().match(/^(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM)?$/i);
  if (!match) return null;
  let hours = parseInt(match[1], 10);
  const minutes = parseInt(match[2], 10);
  const ampm = match[3]?.toUpperCase();
  if (ampm === "PM" && hours < 12) hours += 12;
  if (ampm === "AM" && hours === 12) hours = 0;
  return hours * 60 + minutes;
}

function calculateDurationStr(inTime, outTime, isActive = false) {
  if (!inTime || inTime === "--") return "0h 0m";
  const inMins = parseTimeToMinutes(inTime);
  if (inMins === null) return "0h 0m";

  let targetMins;
  if (outTime && outTime !== "--") {
    targetMins = parseTimeToMinutes(outTime);
  } else if (isActive) {
    const now = new Date();
    targetMins = now.getHours() * 60 + now.getMinutes();
  } else {
    return "0h 0m";
  }

  if (targetMins === null) return "0h 0m";
  let diff = targetMins - inMins;
  if (diff < 0) diff += 24 * 60;
  const hours = Math.floor(diff / 60);
  const mins = diff % 60;
  return `${hours}h ${mins}m`;
}

function resolveFacultyId(profile, auth) {
  const candidates = [
    profile?.facultyId,
    profile?.staffId,
    auth?.facultyId,
    auth?.staffId,
    profile?.id,
    auth?.id,
  ];
  for (const c of candidates) {
    if (c != null && !isNaN(Number(c)) && Number(c) > 0) {
      return Number(c);
    }
  }
  return null;
}

function getLectureStatus(startTimeStr, endTimeStr) {
  const now = new Date();
  const currentMinutes = now.getHours() * 60 + now.getMinutes();

  const toMinutes = (timeStr) => {
    if (!timeStr) return 0;
    const [h, m] = timeStr.split(":").map(Number);
    return (h || 0) * 60 + (m || 0);
  };

  const startMin = toMinutes(startTimeStr);
  const endMin = toMinutes(endTimeStr);

  if (currentMinutes > endMin) {
    return { status: "Completed", tone: "green" };
  }
  if (currentMinutes >= startMin && currentMinutes <= endMin) {
    return { status: "In Progress", tone: "orange" };
  }
  return { status: "Upcoming", tone: "blue" };
}

function greetingForHour(hour) {
  if (hour < 12) return { message: "Good Morning", icon: "🌅" };
  if (hour < 17) return { message: "Good Afternoon", icon: "☀️" };
  return { message: "Good Evening", icon: "🌙" };
}

function formattedTimestamp(date = new Date()) {
  const dateStr = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", year: "numeric" }).format(date);
  const timeStr = new Intl.DateTimeFormat("en-US", { hour: "2-digit", minute: "2-digit", hour12: true }).format(date);
  return `${dateStr}, ${timeStr}`;
}

function evaluateStudentAttendance(student) {
  const m = student.morningStatus ?? student.morningAttendanceStatus ?? student.morningSessionStatus ?? student.morning;
  const a = student.afternoonStatus ?? student.afternoonAttendanceStatus ?? student.afternoonSessionStatus ?? student.afternoon;
  const st = student.status ?? student.attendanceStatus ?? student.studentStatus;

  const normalize = (v) => {
    if (v == null || v === "") return null;
    if (v === 1 || v === "1" || String(v).toLowerCase() === "present") return "Present";
    if (v === 2 || v === "2" || String(v).toLowerCase() === "absent" || student.isAbsent === true) return "Absent";
    if (v === 4 || v === "4" || String(v).toLowerCase().includes("half")) return "Half-day";
    if (v === 5 || v === "5" || String(v).toLowerCase() === "holiday") return "Holiday";
    return null;
  };

  const morning = normalize(m);
  const afternoon = normalize(a);
  const general = normalize(st);

  if (morning === "Half-day" || afternoon === "Half-day") return "Half-day";
  if ((morning === "Present" && afternoon === "Absent") || (morning === "Absent" && afternoon === "Present")) return "Half-day";
  if (morning === "Present" && afternoon === "Present") return "Present";
  if (morning === "Present" && !afternoon) return "Present";
  if (!morning && afternoon === "Present") return "Present";
  if (morning === "Absent" && afternoon === "Absent") return "Absent";
  if (morning === "Absent" && !afternoon) return "Absent";
  if (!morning && afternoon === "Absent") return "Absent";
  if (general) return general;

  return "Unmarked";
}

function extractSectionsFromSlots(slots, profile) {
  const sectionMap = new Map();
  (slots || []).forEach((slot) => {
    const secId = slot.sectionId ?? slot.section_id;
    const secName = slot.sectionName ?? slot.section_name ?? slot.section;
    if (secId && !sectionMap.has(Number(secId))) {
      sectionMap.set(Number(secId), {
        sectionId: Number(secId),
        sectionName: String(secName || `Section ${secId}`).trim(),
        boardId: slot.boardId,
        academicYearId: slot.academicYearId,
        academicLevelId: slot.academicLevelId,
        groupId: slot.groupId,
        programId: slot.programId,
        campusId: slot.campusId,
      });
    }
  });

  if (sectionMap.size === 0 && Array.isArray(profile?.assignedSections)) {
    profile.assignedSections.forEach((sec) => {
      const secId = sec.sectionId ?? sec.id;
      const secName = sec.sectionName ?? sec.name;
      if (secId && !sectionMap.has(Number(secId))) {
        sectionMap.set(Number(secId), {
          sectionId: Number(secId),
          sectionName: String(secName || `Section ${secId}`).trim(),
          boardId: sec.boardId,
          academicYearId: sec.academicYearId,
          academicLevelId: sec.academicLevelId,
          groupId: sec.groupId,
          programId: sec.programId,
          campusId: sec.campusId,
        });
      }
    });
  }

  return Array.from(sectionMap.values());
}

const QUICK_ACTIONS = [
  { label: "Mark Attendance", moduleId: "attendance", icon: markAttendanceIcon, tone: "green" },
  { label: "Enter Marks", moduleId: "marks", icon: createExamIcon, tone: "orange" },
  { label: "My Timetable", moduleId: "timetable", icon: createSectionIcon, tone: "blue" },
  { label: "My Attendance", moduleId: "myattendance", icon: teachingStaffIcon, tone: "green" },
  { label: "Apply Leave", moduleId: "leave", icon: addStaffIcon, tone: "violet" },
  { label: "Exam Duties", moduleId: "examduties", icon: totalGroupsIcon, tone: "cyan" },
];

function CardHeader({ title, action, children }) {
  return (
    <header className="dashboard-card-head">
      <h2>{title}</h2>
      {action || children ? <div className="dashboard-card-head-actions">{children}{action}</div> : null}
    </header>
  );
}

function CustomDonutTooltip({ active, payload }) {
  if (active && payload && payload.length) {
    const data = payload[0];
    return (
      <div className="dashboard-custom-donut-tooltip">
        <span className="tooltip-dot" style={{ backgroundColor: data.payload.color || data.color }} />
        <span className="tooltip-name">{data.name}:</span>
        <span className="tooltip-val">{data.value}</span>
      </div>
    );
  }
  return null;
}

function CustomBarTooltip({ active, payload }) {
  if (active && payload && payload.length) {
    const data = payload[0].payload;
    return (
      <div className="dashboard-custom-donut-tooltip">
        <span className="tooltip-dot" style={{ backgroundColor: data.fill }} />
        <span className="tooltip-name">{data.name}:</span>
        <span className="tooltip-val">{data.students} Students</span>
        {data.boys !== undefined && (
          <span style={{ fontSize: 9, color: "#94a3b8", marginLeft: 4 }}>
            ({data.boys} Boys, {data.girls} Girls)
          </span>
        )}
      </div>
    );
  }
  return null;
}

function KpiCard({ label, value, subtext, badge, tone, icon, tooltip, onClick, loading }) {
  if (loading) {
    return (
      <article className={`dashboard-kpi dashboard-kpi-${tone}`} aria-hidden="true">
        <div className="dashboard-kpi-top">
          <Skeleton style={{ width: 28, height: 28, borderRadius: 6, flexShrink: 0 }} />
          <div className="dashboard-kpi-title-wrap" style={{ flex: 1, minWidth: 0 }}>
            <Skeleton style={{ width: "70%", height: 11 }} />
            <Skeleton style={{ width: "45%", height: 16, marginTop: 4 }} />
            <Skeleton style={{ width: "85%", height: 9, marginTop: 4 }} />
          </div>
        </div>
      </article>
    );
  }

  return (
    <article
      className={`dashboard-kpi dashboard-kpi-${tone}`}
      onClick={onClick}
      style={{ cursor: onClick ? "pointer" : "default" }}
    >
      <div className="dashboard-kpi-pop">
        <span>{tooltip || label}</span>
      </div>
      <div className="dashboard-kpi-top">
        <div className="dashboard-kpi-icon">
          <img src={icon} alt="" aria-hidden="true" />
        </div>
        <div className="dashboard-kpi-title-wrap">
          <span className="dashboard-kpi-label">{label}</span>
          <div className="dashboard-kpi-value-row">
            <span className="dashboard-kpi-value">{value}</span>
            {badge ? <span className="dashboard-kpi-trend">{badge}</span> : null}
          </div>
          {subtext ? <span className="dashboard-kpi-subtext">{subtext}</span> : null}
        </div>
      </div>
    </article>
  );
}

// Module-level cache for Faculty Dashboard to retain loaded cards across module navigation
const facultyDashboardCache = {
  authToken: null,
  facultyId: null,
  campusId: null,
  academicYearId: null,
  timetableSlots: null,
  sectionAttendanceMap: null,
  myAttToday: null,
  myAttMetrics: null,
  holidayData: null,
  examData: null,
  liveExamDuties: null,
  liveMarksEvals: null,
  lastUpdated: null,
  timestamp: 0,
};

const DASHBOARD_CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes cache

export default function FacultyDashboardHome() {
  const { profileData, punchState, setPunchState, setActiveModule, notify } = useFaculty();
  const authUser = getAuthUser();
  const currentAuthToken = getAuthToken();
  const { selectedCampus, selectedCampusId, loading: campusLoading } = useCampusContext?.() || {};
  const { selectedBoard, selectedAcademicYear, selectedAcademicYearId, academicYearsLoading } = useAcademicContext?.() || {};

  const campusId = selectedCampus?.id ?? selectedCampus?.campusId ?? selectedCampusId;
  const boardId = selectedBoard?.id ?? selectedBoard?.boardId;
  const academicYearId = selectedAcademicYear?.id ?? selectedAcademicYear?.academicYearId ?? selectedAcademicYearId;

  const facultyId = useMemo(() => resolveFacultyId(profileData, authUser), [profileData, authUser]);

  const isCacheValid = Boolean(
    currentAuthToken &&
    facultyDashboardCache.authToken === currentAuthToken &&
    facultyDashboardCache.facultyId === facultyId &&
    String(facultyDashboardCache.campusId ?? "") === String(campusId ?? "") &&
    String(facultyDashboardCache.academicYearId ?? "") === String(academicYearId ?? "") &&
    facultyDashboardCache.timetableSlots !== null &&
    facultyDashboardCache.sectionAttendanceMap !== null &&
    facultyDashboardCache.myAttMetrics !== null &&
    (Date.now() - facultyDashboardCache.timestamp < DASHBOARD_CACHE_TTL_MS)
  );

  const [studentAttView, setStudentAttView] = useState("all");
  const [isInitialLoading, setIsInitialLoading] = useState(() => !isCacheValid);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const showSkeleton = isInitialLoading || isRefreshing;
  const [lastUpdated, setLastUpdated] = useState(() =>
    isCacheValid && facultyDashboardCache.lastUpdated ? facultyDashboardCache.lastUpdated : formattedTimestamp()
  );
  const [timetableSlots, setTimetableSlots] = useState(() =>
    isCacheValid && facultyDashboardCache.timetableSlots ? facultyDashboardCache.timetableSlots : []
  );
  const [timetableLoading, setTimetableLoading] = useState(() => !isCacheValid);

  // Live Upcoming Holidays & Examinations States
  const [holidayState, setHolidayState] = useState(() => ({
    loading: !isCacheValid,
    error: null,
    data: isCacheValid ? facultyDashboardCache.holidayData : null,
  }));
  const [examState, setExamState] = useState(() => ({
    loading: !isCacheValid,
    error: null,
    data: isCacheValid ? facultyDashboardCache.examData : null,
  }));
  const holidaySeq = useRef(0);
  const examSeq = useRef(0);

  // Chart scroll and horizontal drag refs
  const chartScrollRef = useRef(null);
  const isDraggingChartRef = useRef(false);
  const chartStartXRef = useRef(0);
  const chartScrollStartRef = useRef(0);

  const handleChartMouseDown = (e) => {
    if (!chartScrollRef.current) return;
    isDraggingChartRef.current = true;
    chartStartXRef.current = e.pageX - chartScrollRef.current.offsetLeft;
    chartScrollStartRef.current = chartScrollRef.current.scrollLeft;
  };

  const handleChartMouseMove = (e) => {
    if (!isDraggingChartRef.current || !chartScrollRef.current) return;
    e.preventDefault();
    const x = e.pageX - chartScrollRef.current.offsetLeft;
    const walk = (x - chartStartXRef.current) * 1.2;
    chartScrollRef.current.scrollLeft = chartScrollStartRef.current - walk;
  };

  const handleChartMouseUp = () => {
    isDraggingChartRef.current = false;
  };

  const handleChartMouseLeave = () => {
    isDraggingChartRef.current = false;
  };

  const handleChartWheel = (e) => {
    if (!chartScrollRef.current) return;
    if (e.deltaY !== 0) {
      chartScrollRef.current.scrollLeft += e.deltaY;
    }
  };

  const fetchUpcomingHolidays = useCallback(async () => {
    const seq = ++holidaySeq.current;
    setHolidayState((prev) => ({ ...prev, loading: true, error: null }));
    try {
      const params = {
        ...(academicYearId ? { academicYearId } : {}),
        ...(boardId ? { boardId } : {}),
        ...(campusId ? { campusId } : {}),
        limit: 20,
      };
      let res;
      try {
        res = await apiClient.get("/api/v1/dashboard/upcoming-holidays", { params });
      } catch {
        res = await apiClient.get("/api/v1/holidays", { params: { ...params, pageSize: 20, status: "Active" } });
      }
      if (holidaySeq.current === seq) {
        const payload = res?.data?.data !== undefined ? res.data.data : res?.data;
        setHolidayState({ loading: false, error: null, data: payload });
        facultyDashboardCache.holidayData = payload;
      }
    } catch (err) {
      if (holidaySeq.current === seq) {
        setHolidayState({ loading: false, error: "Failed to load upcoming holidays", data: null });
      }
    }
  }, [campusId, boardId, academicYearId]);

  const fetchUpcomingExaminations = useCallback(async () => {
    const seq = ++examSeq.current;
    setExamState((prev) => ({ ...prev, loading: true, error: null }));
    try {
      const params = {
        ...(academicYearId ? { academicYearId } : {}),
        ...(boardId ? { boardId } : {}),
        ...(campusId ? { campusId } : {}),
      };
      const res = await apiClient.get("/api/v1/dashboard/upcoming-examinations", { params });
      if (examSeq.current === seq) {
        const payload = res?.data?.data !== undefined ? res.data.data : res?.data;
        setExamState({ loading: false, error: null, data: payload });
        facultyDashboardCache.examData = payload;
      }
    } catch (err) {
      if (examSeq.current === seq) {
        setExamState({ loading: false, error: "Failed to load upcoming examinations", data: null });
      }
    }
  }, [campusId, boardId, academicYearId]);

  // Live Faculty My Attendance State
  const [myAttLoading, setMyAttLoading] = useState(() => !isCacheValid);
  const [myAttToday, setMyAttToday] = useState(() =>
    isCacheValid && facultyDashboardCache.myAttToday
      ? facultyDashboardCache.myAttToday
      : {
          status: "not_punched",
          inTime: null,
          outTime: null,
          shiftStartTime: "--",
          shiftEndTime: "--",
          shiftName: "--",
        }
  );
  const [myAttMetrics, setMyAttMetrics] = useState(() =>
    isCacheValid && facultyDashboardCache.myAttMetrics
      ? facultyDashboardCache.myAttMetrics
      : {
          workingDays: 0,
          presentDays: 0,
          leaves: 0,
          holidays: 0,
          absentDays: 0,
          leaveBalance: 0,
          monthLabel: "",
          rate: 0,
        }
  );
  const myAttSeq = useRef(0);
  const myAttHasCompletedRef = useRef(Boolean(isCacheValid && facultyDashboardCache.myAttMetrics));
  const selfUpdatingPunchRef = useRef(false);
  const punchStateRef = useRef(punchState);
  punchStateRef.current = punchState;

  const fetchMyAttendanceData = useCallback(async () => {
    const seq = ++myAttSeq.current;
    setMyAttLoading(true);
    try {
      const todayPromise = attendanceService.getMyTodayStatus().catch((err) => {
        console.warn("Could not fetch today punch status:", err);
        return null;
      });

      const historyPromise = attendanceService.getMyAttendanceHistory("month").catch((err) => {
        console.warn("Could not fetch monthly attendance history:", err);
        return null;
      });

      const leavePromise = attendanceService.getMyLeaveHistory().catch(() => null);

      let [todayRes, histRes, leaveRes] = await Promise.all([
        todayPromise,
        historyPromise,
        leavePromise,
      ]);

      // Retry once if today/history failed transiently on login burst
      if ((!todayRes || !histRes) && myAttSeq.current === seq) {
        await new Promise((resolve) => setTimeout(resolve, 400));
        if (myAttSeq.current !== seq) return;
        const [retryToday, retryHist] = await Promise.all([
          todayRes ? Promise.resolve(todayRes) : attendanceService.getMyTodayStatus().catch(() => null),
          histRes ? Promise.resolve(histRes) : attendanceService.getMyAttendanceHistory("month").catch(() => null),
        ]);
        todayRes = retryToday;
        histRes = retryHist;
      }

      if (myAttSeq.current !== seq) return;

      const histPayload = histRes?.data || histRes?.Data || (histRes?.status ? histRes : null);
      const rawMetrics = histPayload?.metrics || histPayload?.Metrics || {};
      const rawLogs = Array.isArray(histPayload?.logs || histPayload?.Logs) ? (histPayload?.logs || histPayload?.Logs) : [];

      let normalizedToday = {
        status: "not_punched",
        inTime: null,
        outTime: null,
        shiftStartTime: "--",
        shiftEndTime: "--",
        shiftName: "--",
      };

      const todayPayload = todayRes?.data || todayRes?.Data || (todayRes?.status ? todayRes : null);
      if (todayPayload) {
        normalizedToday = {
          status: todayPayload.status || todayPayload.Status || "not_punched",
          inTime: todayPayload.inTime || todayPayload.InTime || null,
          outTime: todayPayload.outTime || todayPayload.OutTime || null,
          isMissedCheckout: Boolean(todayPayload.isMissedCheckout ?? todayPayload.IsMissedCheckout),
          shiftStartTime: todayPayload.shiftStartTime || todayPayload.ShiftStartTime || "--",
          shiftEndTime: todayPayload.shiftEndTime || todayPayload.ShiftEndTime || "--",
          shiftName: todayPayload.shiftName || todayPayload.ShiftName || "--",
        };
        setMyAttToday(normalizedToday);

        if (setPunchState) {
          const isPunched = normalizedToday.status === "punched_in";
          const hoursWorked = normalizedToday.inTime
            ? calculateDurationStr(normalizedToday.inTime, normalizedToday.outTime, isPunched)
            : "--";
          setPunchState((prev) => {
            if (
              prev &&
              Boolean(prev.isPunchedIn) === isPunched &&
              prev.inTime === normalizedToday.inTime &&
              prev.outTime === normalizedToday.outTime
            ) {
              return prev;
            }
            selfUpdatingPunchRef.current = true;
            return {
              isPunchedIn: isPunched,
              inTime: normalizedToday.inTime,
              outTime: normalizedToday.outTime,
              hoursWorked: hoursWorked,
            };
          });
        }
      } else {
        setMyAttToday(normalizedToday);
      }

      const workingDays = parseInt(rawMetrics.workingDays || rawMetrics.WorkingDays, 10) || 0;
      const presentDays = parseInt(rawMetrics.presentDays || rawMetrics.PresentDays, 10) || 0;
      const leaves = parseInt(rawMetrics.leaves || rawMetrics.Leaves, 10) || 0;
      const absentDays = parseInt(rawMetrics.absentDays || rawMetrics.AbsentDays, 10) || 0;

      const holidays = rawLogs.length > 0
        ? rawLogs.filter((l) => {
            const st = String(l?.status ?? l?.Status ?? "").toLowerCase();
            return st.includes("holiday") || st.includes("off") || st.includes("sunday") || Boolean(l?.holidayName || l?.HolidayName);
          }).length
        : (parseInt(rawMetrics.holidays ?? rawMetrics.Holidays, 10) || 0);

      let monthLabel = String(rawMetrics.workingDaysSub || rawMetrics.WorkingDaysSub || "");
      if (monthLabel) {
        monthLabel = monthLabel.replace(/\s*Total\s*$/i, "").trim();
      }
      if (!monthLabel) {
        monthLabel = new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric" }).format(new Date());
      }

      const apiRateRaw = rawMetrics.attendancePercentage ?? rawMetrics.AttendancePercentage;
      const apiRateParsed =
        apiRateRaw !== undefined && apiRateRaw !== null && apiRateRaw !== ""
          ? Number(apiRateRaw)
          : NaN;
      const rate = Number.isFinite(apiRateParsed)
        ? Math.min(100, Math.max(0, Math.round(apiRateParsed * 10) / 10))
        : workingDays > 0
        ? Math.min(100, Math.round((presentDays / workingDays) * 1000) / 10)
        : 0;

      let leaveBalance = 0;
      const leaveData = leaveRes?.data?.data || leaveRes?.data?.Data || leaveRes?.data || leaveRes?.Data;
      const balObj = leaveData?.balance || leaveData?.Balance;
      if ((balObj?.remaining ?? balObj?.Remaining) != null) {
        leaveBalance = Number(balObj.remaining ?? balObj.Remaining);
      } else if ((balObj?.totalAvailable ?? balObj?.TotalAvailable) != null) {
        leaveBalance = Number(balObj.totalAvailable ?? balObj.TotalAvailable);
      } else if ((balObj?.total ?? balObj?.Total) != null) {
        leaveBalance = Math.max(
          0,
          Number(balObj.total ?? balObj.Total) - (Number(balObj.used ?? balObj.Used) || 0)
        );
      } else if ((leaveData?.remaining ?? leaveData?.Remaining) != null) {
        leaveBalance = Number(leaveData.remaining ?? leaveData.Remaining);
      }

      const metricsObj = {
        workingDays,
        presentDays,
        leaves,
        holidays,
        absentDays,
        leaveBalance,
        monthLabel,
        rate,
      };
      setMyAttMetrics(metricsObj);
      myAttHasCompletedRef.current = true;

      if (todayPayload || histPayload) {
        facultyDashboardCache.myAttToday = normalizedToday;
        facultyDashboardCache.myAttMetrics = metricsObj;
      } else {
        facultyDashboardCache.myAttMetrics = null;
      }
    } catch (err) {
      console.warn("Failed to load my attendance data for dashboard:", err);
    } finally {
      if (myAttSeq.current === seq) {
        setMyAttLoading(false);
      }
    }
  }, [facultyId, setPunchState]);

  // Live reactive synchronization: whenever punchState updates in FacultyContext, immediately reflect status & inTime without refresh
  useEffect(() => {
    if (!punchState) return;
    const isPunchedIn = Boolean(punchState.isPunchedIn);
    const inTime = punchState.inTime || null;
    const outTime = punchState.outTime || null;
    const newStatus = isPunchedIn ? "punched_in" : outTime ? "punched_out" : "not_punched";

    setMyAttToday((prev) => {
      if (prev.status === newStatus && prev.inTime === inTime && prev.outTime === outTime) {
        return prev;
      }
      const updated = {
        ...prev,
        status: newStatus,
        inTime: inTime ?? prev.inTime,
        outTime: outTime ?? prev.outTime,
      };
      if (facultyDashboardCache) {
        facultyDashboardCache.myAttToday = updated;
      }
      return updated;
    });
  }, [punchState]);

  // Background refresh of monthly attendance metrics only on genuine subsequent punch-in transitions
  const prevPunchedInRef = useRef(punchState?.isPunchedIn);
  useEffect(() => {
    if (selfUpdatingPunchRef.current) {
      selfUpdatingPunchRef.current = false;
      prevPunchedInRef.current = punchState?.isPunchedIn;
      return;
    }
    if (myAttHasCompletedRef.current && punchState?.isPunchedIn && !prevPunchedInRef.current) {
      fetchMyAttendanceData();
    }
    prevPunchedInRef.current = punchState?.isPunchedIn;
  }, [punchState?.isPunchedIn, fetchMyAttendanceData]);

  const facultyDonutData = useMemo(() => {
    const p = myAttMetrics.presentDays || 0;
    const l = myAttMetrics.leaves || 0;
    const h = myAttMetrics.holidays || 0;
    const a = myAttMetrics.absentDays || 0;

    const items = [];
    if (p > 0) items.push({ name: "Present", value: p, color: "#22a447" });
    if (l > 0) items.push({ name: "Leave", value: l, color: "#f59e0b" });
    if (h > 0) items.push({ name: "Holidays / Sundays", value: h, color: "#94a3b8" });
    if (a > 0) items.push({ name: "Absent", value: a, color: "#ef4444" });

    if (items.length === 0) {
      return [{ name: "No Data", value: 1, color: "#cbd5e1" }];
    }
    return items;
  }, [myAttMetrics]);

  // Normalized Upcoming Holidays List matching Admin Dashboard
  const holidaysList = useMemo(() => {
    const raw = holidayState.data?.items || holidayState.data?.holidays || (Array.isArray(holidayState.data) ? holidayState.data : []);
    if (!Array.isArray(raw)) return [];
    return raw.map((item, idx) => {
      const name = item.holidayName || item.name || item.title || "College Holiday";
      const type = item.holidayType || item.type || "Festival Holiday";
      const dateRangeText = item.formattedDateRange || item.dateRange || item.startDate || "Scheduled";
      const dayOfWeek = item.dayOfWeek || (item.startDate ? new Intl.DateTimeFormat("en-IN", { weekday: "short" }).format(new Date(`${String(item.startDate).split("T")[0]}T00:00:00`)) : "");
      const durationText = item.durationText || (item.totalDays ? (item.totalDays > 1 ? `${item.totalDays} Days` : "1 Day") : "1 Day");
      const badge = item.countdownText || item.badge || item.lifecycleStatus || "Upcoming";

      let tone = "violet";
      const lowerType = String(type).toLowerCase();
      if (lowerType.includes("national") || lowerType.includes("public") || lowerType.includes("gazetted")) tone = "orange";
      else if (lowerType.includes("festival") || lowerType.includes("religious") || lowerType.includes("cultural")) tone = "violet";
      else if (lowerType.includes("special") || lowerType.includes("institutional") || lowerType.includes("state") || lowerType.includes("restricted")) tone = "cyan";
      else if (lowerType.includes("vacation") || lowerType.includes("break") || lowerType.includes("term") || lowerType.includes("semester")) tone = "green";
      else tone = "blue";

      return {
        id: item.id || item.holidayCode || idx,
        name,
        type,
        dateRangeText,
        dayOfWeek,
        durationText,
        badge,
        tone,
      };
    });
  }, [holidayState.data]);

  // Normalized Upcoming Examinations List matching Admin Dashboard
  const examsList = useMemo(() => {
    const raw = examState.data?.items || examState.data?.examinations || (Array.isArray(examState.data) ? examState.data : []);
    if (!Array.isArray(raw)) return [];
    return raw.map((item, idx) => {
      const name = item.examName || item.name || item.title || "Examination";
      const examCode = item.examCode || item.code || "";
      const groupName = item.groupName || item.academicLevelName || "";
      const dateText = item.formattedDate || item.dateRange || item.date || item.startDate || "";
      const badgeRaw = item.daysRemainingText || item.badge || item.daysLeft || item.status || "Upcoming";
      
      const badge = String(badgeRaw).replace(/(\d+)\s+days/i, "$1 Days");
      const isOngoing = String(badge).toLowerCase().includes("ongoing");
      const isToday = String(badge).toLowerCase().includes("today");

      let tone = "blue";
      if (isOngoing || isToday) tone = "green";
      else if (idx % 2 === 1) tone = "violet";
      else tone = "blue";

      const typeTag = isOngoing ? "ONGOING EXAM" : (examCode ? examCode : "EXAM");
      const context = item.context || (groupName && dateText ? `${groupName} • ${dateText}` : dateText || groupName || "Scheduled");

      return {
        id: item.id || item.examId || idx,
        name,
        examCode,
        typeTag,
        groupName,
        dateText,
        context,
        badge,
        tone,
      };
    });
  }, [examState.data]);

  const fetchTimetableData = useCallback(async () => {
    if (!facultyId) return;
    setTimetableLoading(true);
    try {
      const endpoint = apiEndpoints?.timetable?.getByFaculty
        ? apiEndpoints.timetable.getByFaculty(facultyId)
        : `/api/v1/timetable/faculty/${facultyId}`;

      const params = {};
      if (campusId) params.campusId = campusId;
      if (academicYearId) params.academicYearId = academicYearId;

      let res = await apiClient.get(endpoint, { params }).catch(() => null);

      const data = Array.isArray(res?.data)
        ? res.data
        : Array.isArray(res?.data?.data)
        ? res.data.data
        : Array.isArray(res)
        ? res
        : [];

      setTimetableSlots(data);
      facultyDashboardCache.timetableSlots = data;
      facultyDashboardCache.authToken = getAuthToken();
      facultyDashboardCache.facultyId = facultyId;
      facultyDashboardCache.campusId = campusId ?? null;
      facultyDashboardCache.academicYearId = academicYearId ?? null;
      facultyDashboardCache.timestamp = Date.now();
      facultyDashboardCache.lastUpdated = formattedTimestamp();
      return data;
    } catch (err) {
      console.warn("Failed to load today timetable in dashboard:", err);
      return [];
    } finally {
      setTimetableLoading(false);
    }
  }, [facultyId, campusId, academicYearId]);

  const [liveExamDuties, setLiveExamDuties] = useState(() =>
    isCacheValid && facultyDashboardCache.liveExamDuties ? facultyDashboardCache.liveExamDuties : []
  );
  const [liveMarksEvals, setLiveMarksEvals] = useState(() =>
    isCacheValid && facultyDashboardCache.liveMarksEvals ? facultyDashboardCache.liveMarksEvals : []
  );

  const fetchDutiesAndEvals = useCallback(async () => {
    if (!facultyId) return;
    try {
      const dutyParams = { staffId: facultyId };
      if (selectedCampusId) dutyParams.campusId = selectedCampusId;
      if (selectedAcademicYearId) dutyParams.academicYearId = selectedAcademicYearId;
      const [dutiesRes, evalsRes] = await Promise.allSettled([
        apiClient.get("/api/v1/examinations/duties", { params: dutyParams }),
        apiClient.get(`/api/v1/faculty/evaluations?facultyId=${facultyId}`),
      ]);
      if (dutiesRes.status === "fulfilled" && dutiesRes.value?.data) {
        const raw = dutiesRes.value.data?.data || dutiesRes.value.data || [];
        const duties = Array.isArray(raw) ? raw : [];
        setLiveExamDuties(duties);
        facultyDashboardCache.liveExamDuties = duties;
      }
      if (evalsRes.status === "fulfilled" && evalsRes.value?.data) {
        const raw = evalsRes.value.data?.data || evalsRes.value.data || [];
        const evals = Array.isArray(raw) ? raw : [];
        setLiveMarksEvals(evals);
        facultyDashboardCache.liveMarksEvals = evals;
      }
    } catch {}
  }, [facultyId, selectedCampusId, selectedAcademicYearId]);

  const todayDayIndex = new Date().getDay(); // 0: Sunday, 1..6: Mon..Sat
  const dayNames = useMemo(
    () => ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"],
    []
  );
  const todayDayName = dayNames[todayDayIndex];

  const todayLectures = useMemo(() => {
    if (!timetableSlots || !timetableSlots.length) return [];
    return timetableSlots
      .filter((slot) => {
        const slotDayName = String(slot.dayName || "").trim().toLowerCase();
        return (
          slotDayName === todayDayName.toLowerCase() ||
          slot.dayOfWeek === todayDayIndex
        );
      })
      .sort((a, b) => {
        if (a.startTime && b.startTime) return a.startTime.localeCompare(b.startTime);
        return (a.periodNumber || 0) - (b.periodNumber || 0);
      });
  }, [timetableSlots, todayDayIndex, todayDayName]);

  const lectureCounts = useMemo(() => {
    let completed = 0;
    let inProgress = 0;
    todayLectures.forEach((item) => {
      const { status } = getLectureStatus(item.startTime, item.endTime);
      if (status === "Completed") completed++;
      else if (status === "In Progress") inProgress++;
    });
    const remaining = todayLectures.length - completed;
    return { completed, inProgress, remaining };
  }, [todayLectures]);

  const currentHour = new Date().getHours();
  const greeting = greetingForHour(currentHour);

  const facultySections = useMemo(() => {
    return extractSectionsFromSlots(timetableSlots, profileData);
  }, [timetableSlots, profileData]);

  const [sectionAttendanceMap, setSectionAttendanceMap] = useState(() =>
    isCacheValid && facultyDashboardCache.sectionAttendanceMap ? facultyDashboardCache.sectionAttendanceMap : {}
  );
  const [attendanceLoading, setAttendanceLoading] = useState(false);

  const fetchSectionAttendance = useCallback(async (targetSections) => {
    const sectionsToUse = targetSections && targetSections.length ? targetSections : facultySections;
    if (!sectionsToUse || !sectionsToUse.length) {
      setSectionAttendanceMap({});
      return;
    }
    setAttendanceLoading(true);
    const nowDate = new Date();
    const todayIso = `${nowDate.getFullYear()}-${String(nowDate.getMonth() + 1).padStart(2, "0")}-${String(nowDate.getDate()).padStart(2, "0")}`;

    const fetchOneSection = async (sec) => {
      const params = {
        sectionId: sec.sectionId,
        date: todayIso,
        attendanceDate: todayIso,
        ...(campusId ? { campusId } : {}),
        ...(academicYearId ? { academicYearId } : {}),
      };

      const unwrapList = (res) => {
        const payload = res?.data?.data ?? res?.data?.Data ?? res?.data ?? [];
        return Array.isArray(payload) ? payload : (payload?.items ?? payload?.Items ?? payload?.records ?? []);
      };

      let [attRes, rosterRes] = await Promise.all([
        apiClient.get("/api/v1/attendance/admin/students", { params }).catch(() => null),
        apiClient.get(`/api/v1/students/section/${sec.sectionId}`).catch(() => null),
      ]);

      if (!attRes) {
        attRes = await apiClient.get("/api/v1/attendance/students", { params }).catch(() => null);
      }

      if (!attRes || !rosterRes) {
        await new Promise((resolve) => setTimeout(resolve, 400));
        const [retryAtt, retryRoster] = await Promise.all([
          attRes
            ? Promise.resolve(attRes)
            : apiClient.get("/api/v1/attendance/admin/students", { params })
                .catch(() => apiClient.get("/api/v1/attendance/students", { params }))
                .catch(() => null),
          rosterRes
            ? Promise.resolve(rosterRes)
            : apiClient.get(`/api/v1/students/section/${sec.sectionId}`).catch(() => null),
        ]);
        attRes = retryAtt;
        rosterRes = retryRoster;
      }

      const attList = attRes ? unwrapList(attRes) : [];
      const rosterList = rosterRes ? unwrapList(rosterRes) : [];

      const genderById = new Map();
      let rosterBoys = 0;
      let rosterGirls = 0;
      rosterList.forEach((r) => {
        const sid = r.studentId ?? r.StudentId ?? r.id ?? r.Id;
        const g = String(r.gender || r.Gender || r.sex || "").toLowerCase();
        if (sid != null && g) genderById.set(String(sid), g);
        if (g.startsWith("m")) rosterBoys++;
        else if (g.startsWith("f")) rosterGirls++;
      });

      const studentList = attList.length ? attList : rosterList;

      let present = 0;
      let absent = 0;
      let halfDay = 0;
      let boys = 0;
      let girls = 0;

      studentList.forEach((s) => {
        const sid = s.studentId ?? s.StudentId ?? s.id ?? s.Id;
        const g = String(s.gender || s.Gender || s.sex || (sid != null ? genderById.get(String(sid)) : "") || "").toLowerCase();
        if (g.startsWith("m")) boys++;
        else if (g.startsWith("f")) girls++;

        const status = evaluateStudentAttendance(s);
        if (status === "Half-day") {
          halfDay++;
        } else if (status === "Present") {
          present++;
        } else if (status === "Absent") {
          absent++;
        }
      });

      const total = Math.max(studentList.length, rosterList.length);
      const finalBoys = boys || rosterBoys || (total > 0 ? Math.round(total * 0.55) : 0);
      const finalGirls = girls || rosterGirls || (total > 0 ? Math.max(0, total - finalBoys) : 0);
      const percentage = total > 0 ? Number(((present / total) * 100).toFixed(1)) : 0;

      return {
        sectionId: sec.sectionId,
        sectionName: sec.sectionName,
        total,
        present,
        absent,
        halfDay,
        boys: finalBoys,
        girls: finalGirls,
        percentage,
        _hasAttendance: Boolean(attRes),
      };
    };

    try {
      const results = await Promise.all(
        sectionsToUse.map(async (sec) => {
          try {
            return await fetchOneSection(sec);
          } catch (secErr) {
            console.warn(`Could not load attendance for section ${sec.sectionId}:`, secErr);
            return {
              sectionId: sec.sectionId,
              sectionName: sec.sectionName,
              total: 0,
              present: 0,
              absent: 0,
              halfDay: 0,
              boys: 0,
              girls: 0,
              percentage: 0,
              _hasAttendance: false,
            };
          }
        })
      );

      const allFetched = results.length > 0 && results.every((r) => r && r._hasAttendance);
      const map = {};
      results.forEach((r) => {
        if (r) {
          const { _hasAttendance, ...clean } = r;
          map[clean.sectionId] = clean;
        }
      });
      setSectionAttendanceMap(map);
      if (allFetched) {
        facultyDashboardCache.sectionAttendanceMap = map;
      } else {
        facultyDashboardCache.sectionAttendanceMap = null;
      }
    } catch (err) {
      console.warn("Failed to fetch section attendance in faculty dashboard:", err);
    } finally {
      setAttendanceLoading(false);
    }
  }, [facultySections, campusId, academicYearId]);

  const overallAttendance = useMemo(() => {
    const sections = Object.values(sectionAttendanceMap);
    if (!sections.length) {
      return {
        label: "Overall",
        total: 0,
        present: 0,
        absent: 0,
        halfDay: 0,
        percentage: 0,
        chartData: [
          { name: "Present", value: 0, color: "#22a447" },
          { name: "Absent", value: 0, color: "#ef4444" },
          { name: "Not Recorded", value: 1, color: "#e2e8f0" },
        ],
      };
    }

    const total = sections.reduce((sum, s) => sum + (s.total || 0), 0);
    const present = sections.reduce((sum, s) => sum + (s.present || 0), 0);
    const absent = sections.reduce((sum, s) => sum + (s.absent || 0), 0);
    const halfDay = sections.reduce((sum, s) => sum + (s.halfDay || 0), 0);
    const percentage = total > 0 ? Number(((present / total) * 100).toFixed(1)) : 0;

    const chartData = (present > 0 || absent > 0 || halfDay > 0)
      ? [
          { name: "Present", value: present, color: "#22a447" },
          ...(halfDay > 0 ? [{ name: "Half-day", value: halfDay, color: "#f59e0b" }] : []),
          { name: "Absent", value: absent, color: "#ef4444" },
        ]
      : [
          { name: "Present", value: 0, color: "#22a447" },
          { name: "Absent", value: 0, color: "#ef4444" },
          { name: "Not Recorded", value: total > 0 ? total : 1, color: "#e2e8f0" },
        ];

    return {
      label: "Overall",
      total,
      present,
      absent,
      halfDay,
      percentage,
      chartData,
    };
  }, [sectionAttendanceMap]);

  const currentAttData = useMemo(() => {
    if (studentAttView === "all" || !studentAttView) {
      return overallAttendance;
    }

    const secData = sectionAttendanceMap[studentAttView] || sectionAttendanceMap[Number(studentAttView)];
    if (!secData) {
      return overallAttendance;
    }

    const chartData = (secData.present > 0 || secData.absent > 0 || secData.halfDay > 0)
      ? [
          { name: "Present", value: secData.present, color: "#22a447" },
          ...(secData.halfDay > 0 ? [{ name: "Half-day", value: secData.halfDay, color: "#f59e0b" }] : []),
          { name: "Absent", value: secData.absent, color: "#ef4444" },
        ]
      : [
          { name: "Present", value: 0, color: "#22a447" },
          { name: "Absent", value: 0, color: "#ef4444" },
          { name: "Not Recorded", value: secData.total > 0 ? secData.total : 1, color: "#e2e8f0" },
        ];

    return {
      label: secData.sectionName,
      total: secData.total,
      present: secData.present,
      absent: secData.absent,
      halfDay: secData.halfDay,
      percentage: secData.percentage,
      chartData,
    };
  }, [studentAttView, overallAttendance, sectionAttendanceMap]);

  const sectionBreakdownList = useMemo(() => {
    const colors = ["#22a447", "#2563eb", "#7c3aed", "#f59e0b", "#06b6d4"];
    return facultySections.map((sec, idx) => {
      const data = sectionAttendanceMap[sec.sectionId] || { total: 0, present: 0, absent: 0, halfDay: 0, percentage: 0 };
      return {
        id: sec.sectionId,
        name: sec.sectionName,
        total: data.total,
        present: data.present,
        absent: data.absent,
        halfDay: data.halfDay,
        percentage: data.percentage,
        color: colors[idx % colors.length],
      };
    });
  }, [facultySections, sectionAttendanceMap]);

  const sectionStudentsData = useMemo(() => {
    const colors = ["#2563eb", "#7c3aed", "#16a34a", "#ea580c", "#0284c7"];
    if (!facultySections.length) {
      return [{ name: "No Sections", students: 0, boys: 0, girls: 0, fill: "#94a3b8" }];
    }
    return facultySections.map((sec, idx) => {
      const data = sectionAttendanceMap[sec.sectionId] || { total: 0, boys: 0, girls: 0 };
      return {
        name: sec.sectionName,
        students: data.total,
        boys: data.boys,
        girls: data.girls,
        fill: colors[idx % colors.length],
      };
    });
  }, [facultySections, sectionAttendanceMap]);

  const totalBoys = useMemo(() => {
    return Object.values(sectionAttendanceMap).reduce((sum, s) => sum + (s.boys || 0), 0);
  }, [sectionAttendanceMap]);

  const totalGirls = useMemo(() => {
    return Object.values(sectionAttendanceMap).reduce((sum, s) => sum + (s.girls || 0), 0);
  }, [sectionAttendanceMap]);

  // Dynamic Y-Axis scale calculation based on assigned student numbers (Admin Dashboard reference)
  const { sectionYMax, sectionYTicks } = useMemo(() => {
    if (!sectionStudentsData || sectionStudentsData.length === 0) {
      return { sectionYMax: 5, sectionYTicks: [0, 1, 2, 3, 4, 5] };
    }

    const maxCount = Math.max(...sectionStudentsData.map((d) => Number(d.students) || 0), 0);

    if (maxCount <= 5) {
      return { sectionYMax: 5, sectionYTicks: [0, 1, 2, 3, 4, 5] };
    }
    if (maxCount <= 12) {
      return { sectionYMax: 15, sectionYTicks: [0, 3, 6, 9, 12, 15] };
    }
    if (maxCount <= 25) {
      const ceilMax = Math.ceil((maxCount + 2) / 5) * 5;
      const ticks = [];
      for (let i = 0; i <= ceilMax; i += 5) ticks.push(i);
      return { sectionYMax: ceilMax, sectionYTicks: ticks };
    }
    if (maxCount <= 60) {
      const ceilMax = maxCount % 10 === 0 ? maxCount + 10 : Math.ceil(maxCount / 10) * 10;
      const ticks = [];
      for (let i = 0; i <= ceilMax; i += 10) ticks.push(i);
      return { sectionYMax: ceilMax, sectionYTicks: ticks };
    }
    if (maxCount <= 120) {
      const ceilMax = maxCount % 20 === 0 ? maxCount + 20 : Math.ceil(maxCount / 20) * 20;
      const ticks = [];
      for (let i = 0; i <= ceilMax; i += 20) ticks.push(i);
      return { sectionYMax: ceilMax, sectionYTicks: ticks };
    }

    // Larger counts (> 120)
    const roughStep = maxCount / 5;
    const magnitude = Math.pow(10, Math.floor(Math.log10(roughStep)));
    const normalizedStep = roughStep / magnitude;
    let step = 1;
    if (normalizedStep <= 1) step = 1 * magnitude;
    else if (normalizedStep <= 2) step = 2 * magnitude;
    else if (normalizedStep <= 5) step = 5 * magnitude;
    else step = 10 * magnitude;

    const ceilMax = Math.ceil((maxCount + step * 0.7) / step) * step;
    const ticks = [];
    for (let i = 0; i <= ceilMax; i += step) ticks.push(i);
    return { sectionYMax: ceilMax, sectionYTicks: ticks };
  }, [sectionStudentsData]);

  const loadAllDashboardData = useCallback(
    async (isManualRefresh = false) => {
      if (isManualRefresh) {
        facultyDashboardCache.timestamp = 0;
        setIsRefreshing(true);
      } else {
        setIsInitialLoading(true);
      }

      const startTime = Date.now();
      const MIN_LOADING_TIME_MS = 600;

      try {
        // Kick off all independent fetch operations concurrently from time 0
        const dutiesPromise = fetchDutiesAndEvals();
        const holidaysPromise = fetchUpcomingHolidays();
        const examsPromise = fetchUpcomingExaminations();
        const myAttPromise = fetchMyAttendanceData();

        // Concurrently fetch timetable slots and derive section student attendance
        const timetablePromise = (async () => {
          const slots = await fetchTimetableData();
          const derivedSections = extractSectionsFromSlots(slots, profileData);
          await fetchSectionAttendance(derivedSections);
          return slots;
        })();

        // Concurrently wait for ALL dashboard modules to complete together
        await Promise.allSettled([
          timetablePromise,
          myAttPromise,
          dutiesPromise,
          holidaysPromise,
          examsPromise,
        ]);

        // Smooth transition duration to avoid visual jarring
        const elapsed = Date.now() - startTime;
        if (elapsed < MIN_LOADING_TIME_MS) {
          await new Promise((resolve) => setTimeout(resolve, MIN_LOADING_TIME_MS - elapsed));
        }
      } catch (err) {
        console.warn("Failed during synchronized faculty dashboard data fetch:", err);
      } finally {
        setIsInitialLoading(false);
        setIsRefreshing(false);
        setAttendanceLoading(false);
        setTimetableLoading(false);
        setMyAttLoading(false);
        const nowStr = formattedTimestamp();
        setLastUpdated(nowStr);
        facultyDashboardCache.lastUpdated = nowStr;
        facultyDashboardCache.timestamp = Date.now();
        if (isManualRefresh && notify) {
          notify(`Faculty dashboard refreshed with latest data (${nowStr})`);
        }
      }
    },
    [
      profileData,
      fetchTimetableData,
      fetchSectionAttendance,
      fetchDutiesAndEvals,
      fetchUpcomingHolidays,
      fetchUpcomingExaminations,
      fetchMyAttendanceData,
      notify,
    ]
  );

  const handleRefresh = useCallback(() => {
    loadAllDashboardData(true);
  }, [loadAllDashboardData]);

  // Master initial loader: wait for campus/academic year contexts so Dashboard matches other modules, and refresh on scope change
  const lastLoadedScopeRef = useRef(null);
  useEffect(() => {
    if (isCacheValid) {
      setIsInitialLoading(false);
      return;
    }
    if (!facultyId) return;
    if ((campusLoading && !campusId) || (academicYearsLoading && !academicYearId)) {
      return;
    }
    const scopeKey = `${facultyId}|${campusId ?? ""}|${academicYearId ?? ""}`;
    if (lastLoadedScopeRef.current !== scopeKey) {
      lastLoadedScopeRef.current = scopeKey;
      loadAllDashboardData(false);
    }
  }, [facultyId, campusId, academicYearId, campusLoading, academicYearsLoading, isCacheValid, loadAllDashboardData]);

  const kpis = [
    {
      label: "My Classes",
      value: String(overallAttendance.total || 0),
      badge: `${facultySections.length} SECTION${facultySections.length === 1 ? "" : "S"}`,
      subtext: facultySections.map((s) => s.sectionName).join(", ") || "No assigned sections",
      tone: "green",
      icon: totalStudentsIcon,
      tooltip: `View your ${facultySections.length} assigned sections and ${overallAttendance.total || 0} enrolled students`,
      onClick: () => setActiveModule("classes"),
    },
    {
      label: "Today's Lectures",
      value: String(todayLectures.length),
      badge:
        todayLectures.length === 0
          ? "NO SESSIONS"
          : lectureCounts.completed > 0
          ? `${lectureCounts.completed} COMPLETED`
          : "SCHEDULED",
      subtext:
        todayLectures.length === 0
          ? "No lectures scheduled today"
          : lectureCounts.remaining === 0
          ? "All lectures completed today"
          : `${lectureCounts.remaining} remaining lecture${lectureCounts.remaining === 1 ? "" : "s"} today`,
      tone: "blue",
      icon: teachingStaffIcon,
      tooltip: `${todayLectures.length} lecture period${todayLectures.length === 1 ? "" : "s"} scheduled on today's timetable`,
      onClick: () => setActiveModule("timetable"),
    },
    {
      label: "Student Attendance",
      value: `${overallAttendance.percentage || 0}%`,
      badge: "TODAY",
      subtext: `${overallAttendance.present || 0} / ${overallAttendance.total || 0} students present`,
      tone: "green",
      icon: markAttendanceIcon,
      tooltip: "Overall attendance rate across your taught sections today",
      onClick: () => setActiveModule("attendance"),
    },
    {
      label: "Marks Evaluation",
      value: String(liveMarksEvals.length),
      badge: liveMarksEvals.length > 0 ? "LIVE" : "NONE",
      subtext: liveMarksEvals[0]?.examName || liveMarksEvals[0]?.subjectName || "No evaluations assigned",
      tone: "orange",
      icon: createExamIcon,
      tooltip: `${liveMarksEvals.length} examination marks evaluations`,
      onClick: () => setActiveModule("marks"),
    },
    {
      label: "Exam Duties",
      value: String(liveExamDuties.length),
      badge: liveExamDuties.length > 0 ? "ASSIGNED" : "NONE",
      subtext: liveExamDuties.length > 0
        ? `Next: ${liveExamDuties[0].subjectName || liveExamDuties[0].examName} (${liveExamDuties[0].dutyDate ? String(liveExamDuties[0].dutyDate).split("T")[0] : "Assigned"})`
        : "No upcoming invigilation duties",
      tone: "violet",
      icon: totalSectionsIcon,
      tooltip: `${liveExamDuties.length} upcoming invigilation duties assigned in database`,
      onClick: () => setActiveModule("examduties"),
    },
  ];

  return (
    <div className="faculty-dashboard-page">
      {/* Top Header Bar & Control Panel */}
      <div className="dashboard-header-bar">
        <div className="dashboard-greeting-wrap">
          <h1 className="dashboard-greeting-title">
            <span className="dashboard-greeting-emoji">{greeting.icon}</span> {greeting.message}, {profileData?.firstName || "Faculty"}!
          </h1>
          <p className="dashboard-greeting-sub">
            Here's what's happening with your classes and teaching schedule today.
          </p>
        </div>
        <div className="dashboard-header-controls">
          <div className="dashboard-last-updated-badge">
            <Clock size={13} />
            <span>Last updated <strong>{lastUpdated}</strong></span>
          </div>
          <button
            type="button"
            className="cms-btn cms-btn-primary dashboard-refresh-btn"
            disabled={isRefreshing}
            onClick={handleRefresh}
            title="Click to refresh latest faculty dashboard metrics"
          >
            <RefreshCw size={13} className={isRefreshing ? "dashboard-spin" : ""} />
            <span>{isRefreshing ? "Refreshing..." : "Refresh Dashboard"}</span>
          </button>
        </div>
      </div>

      {/* 5 KPI Cards Row with 3D Icons */}
      <section className="dashboard-kpi-grid" aria-label="Faculty Metrics">
        {kpis.map((item) => (
          <KpiCard key={item.label} {...item} loading={showSkeleton} />
        ))}
      </section>

      {/* Quick Actions Bar directly below KPI cards (matching reference 3) */}
      <nav className="dashboard-quick-actions" aria-label="Quick Actions">
        <h2>Quick Actions</h2>
        <div className="dashboard-quick-actions-list">
          {QUICK_ACTIONS.map(({ label, moduleId, icon, tone }) => (
            <div
              key={label}
              className={`dashboard-quick-action tone-${tone}`}
              onClick={() => setActiveModule(moduleId)}
            >
              <span className="dashboard-quick-action-icon">
                <img src={icon} alt="" aria-hidden="true" />
              </span>
              <span>{label}</span>
            </div>
          ))}
        </div>
      </nav>

      {/* Row 1 Grid (3 Cards): Section-wise Student Attendance | Students by Section | Today's Lecture Schedule */}
      <section className="dashboard-grid-row dashboard-row-three" aria-label="Academic Analytics">
        {/* Card 1: Students Attendance Overview (Today) with Section-wise View */}
        <article className={`dashboard-card dashboard-attendance-today-card ${showSkeleton ? "is-refreshing" : ""}`}>
          <CardHeader title="Student Attendance (Today)" />
          <div className="dashboard-card-body dashboard-attendance-body">
            {showSkeleton ? (
              <>
                <Skeleton className="dashboard-skeleton-donut" />
                <div className="dashboard-skeleton-chips">
                  {Array.from({ length: 5 }, (_, index) => (
                    <Skeleton key={index} />
                  ))}
                </div>
              </>
            ) : studentAttView === "breakdown" ? (
              <div className="dashboard-attendance-breakdown-list">
                {sectionBreakdownList.map((sec) => (
                  <div key={sec.id || sec.name} className="att-breakdown-item">
                    <div className="att-breakdown-head">
                      <span className="att-breakdown-name">{sec.name}</span>
                      <span className="att-breakdown-pct">{sec.percentage}%</span>
                    </div>
                    <div className="att-progress-bar">
                      <div
                        className="att-progress-fill"
                        style={{ width: `${sec.percentage}%`, backgroundColor: sec.color }}
                      />
                    </div>
                    <div className="att-breakdown-meta">
                      <span>Present: <strong>{sec.present}</strong> / {sec.total}</span>
                      <span>Absent: <strong>{sec.absent}</strong></span>
                      <span>Half-day: <strong>{sec.halfDay}</strong></span>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <>
                {/* Donut Chart & Side Status Legend */}
                <div className="dashboard-attendance-donut-row">
                  <div className="dashboard-donut-chart-wrap">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={currentAttData.chartData}
                          dataKey="value"
                          nameKey="name"
                          innerRadius="65%"
                          outerRadius="90%"
                          startAngle={90}
                          endAngle={-270}
                          paddingAngle={currentAttData.chartData.length > 1 ? 3 : 0}
                          stroke="var(--cms-surface, #ffffff)"
                          strokeWidth={2}
                        >
                          {currentAttData.chartData.map((entry) => (
                            <Cell key={entry.name} fill={entry.color} />
                          ))}
                        </Pie>
                        <Tooltip content={<CustomDonutTooltip />} />
                      </PieChart>
                    </ResponsiveContainer>
                    <div className="dashboard-donut-center">
                      <strong>{currentAttData.percentage}%</strong>
                      <span>ATTENDANCE</span>
                    </div>
                  </div>

                  <div className="dashboard-attendance-legend-vertical">
                    <div className="legend-item">
                      <span className="legend-label">
                        <span className="dot dot-present" /> Present ({currentAttData.present})
                      </span>
                    </div>
                    <div className="legend-item">
                      <span className="legend-label">
                        <span className="dot dot-absent" /> Absent ({currentAttData.absent})
                      </span>
                    </div>
                    <div className="legend-item">
                      <span className="legend-label">
                        <span className="dot dot-halfday" /> Half-day ({currentAttData.halfDay})
                      </span>
                    </div>
                  </div>
                </div>

                {/* 5 Summary KPI Chips */}
                <div className="dashboard-attendance-kpi-row">
                  <div
                    className="att-kpi-chip"
                    role="button"
                    tabIndex={0}
                    onClick={() => setActiveModule("attendance")}
                    onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && setActiveModule("attendance")}
                    title="Click to view student attendance"
                  >
                    <small>Total</small>
                    <strong>{currentAttData.total}</strong>
                  </div>
                  <div
                    className="att-kpi-chip text-present"
                    role="button"
                    tabIndex={0}
                    onClick={() => setActiveModule("attendance")}
                    onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && setActiveModule("attendance")}
                    title="Click to view student attendance"
                  >
                    <small>Present</small>
                    <strong>{currentAttData.present}</strong>
                  </div>
                  <div
                    className="att-kpi-chip text-absent"
                    role="button"
                    tabIndex={0}
                    onClick={() => setActiveModule("attendance")}
                    onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && setActiveModule("attendance")}
                    title="Click to view student attendance"
                  >
                    <small>Absent</small>
                    <strong>{currentAttData.absent}</strong>
                  </div>
                  <div
                    className="att-kpi-chip text-halfday text-late"
                    role="button"
                    tabIndex={0}
                    onClick={() => setActiveModule("attendance")}
                    onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && setActiveModule("attendance")}
                    title="Click to view student attendance"
                  >
                    <small>Half-day</small>
                    <strong>{currentAttData.halfDay}</strong>
                  </div>
                  <div
                    className="att-kpi-chip"
                    role="button"
                    tabIndex={0}
                    onClick={() => setActiveModule("attendance")}
                    onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && setActiveModule("attendance")}
                    title="Click to view student attendance"
                  >
                    <small>Rate</small>
                    <strong>{currentAttData.percentage}%</strong>
                  </div>
                </div>
              </>
            )}

            {/* Footer */}
            <div className="dashboard-card-footer">
              {isRefreshing ? (
                <Skeleton style={{ width: 140, height: 14, margin: "2px 0" }} />
              ) : (
                <button
                  type="button"
                  className="dashboard-footer-btn"
                  onClick={() => setActiveModule("attendance")}
                >
                  View Attendance Details <ChevronRight size={13} />
                </button>
              )}
            </div>
          </div>
        </article>

        {/* Card 2: Student Strength by Section (Bar Chart) */}
        <article className={`dashboard-card dashboard-group-card ${showSkeleton ? "is-refreshing" : ""}`}>
          <CardHeader
            title="Student Strength by Section"
          />
          <div className="dashboard-card-body">
            {showSkeleton ? (
              <>
                <Skeleton className="dashboard-skeleton-chart" style={{ height: "100%", minHeight: 140, marginBottom: 4 }} />
                <div className="dashboard-students-chips">
                  {Array.from({ length: 3 }, (_, index) => (
                    <Skeleton key={index} style={{ height: 34, borderRadius: 6 }} />
                  ))}
                </div>
              </>
            ) : (
              <>
                <div className="faculty-section-chart-container">
                  <div
                    ref={chartScrollRef}
                    className="faculty-section-chart-wrap"
                    onMouseDown={handleChartMouseDown}
                    onMouseMove={handleChartMouseMove}
                    onMouseUp={handleChartMouseUp}
                    onMouseLeave={handleChartMouseLeave}
                    onWheel={handleChartWheel}
                  >
                    <div
                      style={{
                        width:
                          sectionStudentsData.length > 5
                            ? `${Math.max(100, Math.round((sectionStudentsData.length / 5) * 100))}%`
                            : "100%",
                        minWidth: "100%",
                        height: "100%",
                        minHeight: 140,
                        position: "relative",
                      }}
                    >
                      <ResponsiveContainer width="100%" height="100%" minHeight={140}>
                        <BarChart
                          data={sectionStudentsData}
                          margin={{ top: 16, right: 10, left: -6, bottom: 2 }}
                        >
                          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--cms-border, #e2e8f0)" />
                          <XAxis
                            dataKey="name"
                            tickLine={false}
                            axisLine={{ stroke: "var(--cms-border, #cbd5e1)", strokeWidth: 1 }}
                            height={20}
                            tick={{ fontSize: 10.5, fontWeight: 700, fill: "#334155" }}
                            interval={0}
                          />
                          <YAxis
                            domain={[0, sectionYMax]}
                            ticks={sectionYTicks}
                            interval={0}
                            allowDecimals={false}
                            width={26}
                            tickLine={false}
                            axisLine={{ stroke: "var(--cms-border, #cbd5e1)", strokeWidth: 1 }}
                            tick={{ fontSize: 9.5, fill: "#64748b" }}
                          />
                          <Tooltip content={<CustomBarTooltip />} />
                          <Bar dataKey="students" maxBarSize={38} radius={[4, 4, 0, 0]}>
                            <LabelList
                              dataKey="students"
                              position="top"
                              formatter={(val) => (val > 0 ? val : "0")}
                              style={{ fontSize: 10.5, fontWeight: 800, fill: "#334155" }}
                              offset={4}
                            />
                            {sectionStudentsData.map((entry) => (
                              <Cell key={entry.name} fill={entry.fill} />
                            ))}
                          </Bar>
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                </div>
                <div className="dashboard-students-chips">
                  <div className="dashboard-student-chip chip-total">
                    <span className="chip-icon"><ThreeDIcon name="students" size={16} /></span>
                    <div>
                      <strong>{overallAttendance.total || 0}</strong>
                      <small>Total Students</small>
                    </div>
                  </div>
                  <div className="dashboard-student-chip chip-boys">
                    <span className="chip-icon"><ThreeDIcon name="students" size={16} /></span>
                    <div>
                      <strong>{totalBoys}</strong>
                      <small>Boys</small>
                    </div>
                  </div>
                  <div className="dashboard-student-chip chip-girls">
                    <span className="chip-icon"><ThreeDIcon name="students" size={16} /></span>
                    <div>
                      <strong>{totalGirls}</strong>
                      <small>Girls</small>
                    </div>
                  </div>
                </div>
              </>
            )}
            <div className="dashboard-card-footer">
              {isRefreshing ? (
                <Skeleton style={{ width: 130, height: 14, margin: "2px 0" }} />
              ) : (
                <button
                  type="button"
                  className="dashboard-footer-btn"
                  onClick={() => setActiveModule("classes")}
                >
                  View Section Details <ChevronRight size={13} />
                </button>
              )}
            </div>
          </div>
        </article>

        {/* Card 3: Today's Lecture Schedule */}
        <article className={`dashboard-card dashboard-schedule-card ${showSkeleton ? "is-refreshing" : ""}`}>
          <CardHeader
            title={`Today's Lecture Schedule (${todayLectures.length})`}
          />
          <div className="dashboard-card-body">
            {showSkeleton ? (
              <>
                <div className="dashboard-skeleton-list">
                  {Array.from({ length: 3 }, (_, index) => (
                    <div key={index}>
                      <Skeleton className="dashboard-skeleton-list-icon" />
                      <SkeletonText lines={2} widths={["75%", "50%"]} />
                    </div>
                  ))}
                </div>
                <div className="dashboard-card-footer">
                  <Skeleton style={{ width: 130, height: 14, margin: "2px 0" }} />
                </div>
              </>
            ) : todayLectures.length === 0 ? (
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  justifyContent: "center",
                  textAlign: "center",
                  padding: "16px 12px",
                  flex: 1,
                  minHeight: 140,
                  background: "var(--cms-subtle, #f8fafc)",
                  borderRadius: 8,
                  border: "1px dashed var(--cms-border, #e2e8f0)",
                }}
              >
                <div
                  style={{
                    width: 36,
                    height: 36,
                    borderRadius: "50%",
                    background: "rgba(111, 132, 0, 0.1)",
                    color: "var(--cms-primary, #6F8400)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    marginBottom: 8,
                  }}
                >
                  <CalendarDays size={18} />
                </div>
                <strong
                  style={{
                    fontSize: 12,
                    fontWeight: 750,
                    color: "var(--cms-text, #1e293b)",
                    marginBottom: 3,
                  }}
                >
                  No Lectures Scheduled Today
                </strong>
                <p
                  style={{
                    fontSize: 10.5,
                    color: "var(--cms-muted, #64748b)",
                    lineHeight: 1.35,
                    margin: "0 0 10px 0",
                    maxWidth: 220,
                  }}
                >
                  You have no teaching periods scheduled for {todayDayName}. Use this free time to prepare course material or review your schedule.
                </p>
                <button
                  type="button"
                  className="dashboard-footer-btn"
                  style={{ fontSize: 10.5, padding: "3px 8px" }}
                  onClick={() => setActiveModule("timetable")}
                >
                  View Weekly Timetable <ChevronRight size={12} />
                </button>
              </div>
            ) : (
              <>
                <div className="dashboard-schedule-list">
                  {todayLectures.map((item) => {
                    const { status, tone } = getLectureStatus(item.startTime, item.endTime);
                    const timeFormatted = `${formatTime12h(item.startTime)} – ${formatTime12h(item.endTime)}`;
                    const sectionLabel = [item.groupName, item.sectionName].filter(Boolean).join(" ") || "General";
                    const roomLabel = item.roomCode || item.roomName ? `Room ${item.roomCode || item.roomName}` : "Classroom TBA";
                    const periodLabel = item.periodName || (item.periodNumber ? `Period ${item.periodNumber}` : "");

                    return (
                      <div key={item.id || `${item.periodId}-${item.startTime}`} className={`schedule-item schedule-${tone}`}>
                        <div className="schedule-item-head">
                          <span className="schedule-time">{timeFormatted}</span>
                          <span className={`schedule-status-pill pill-${tone}`}>
                            {status}
                          </span>
                        </div>
                        <div className="schedule-subject-row">
                          <strong title={item.subjectName || item.subjectCode}>
                            {item.subjectName || item.subjectCode || "Subject"}
                          </strong>
                          <span className="schedule-section-tag">{sectionLabel}</span>
                        </div>
                        <div className="schedule-item-meta">
                          <span>📍 {roomLabel}</span>
                          {item.academicLevelName && (
                            <>
                              <span className="meta-sep">•</span>
                              <span>{item.academicLevelName}</span>
                            </>
                          )}
                          <span className="meta-sep">•</span>
                          <span className="schedule-note">{item.remarks || periodLabel || "Scheduled"}</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
                <div className="dashboard-card-footer">
                  <button
                    type="button"
                    className="dashboard-footer-btn"
                    onClick={() => setActiveModule("timetable")}
                  >
                    View Full Timetable <ChevronRight size={13} />
                  </button>
                </div>
              </>
            )}
          </div>
        </article>
      </section>

      {/* Row 2 Grid (3 Cards): Faculty Biometric Attendance | Upcoming Holidays | Upcoming Examinations */}
      <section className="dashboard-grid-row dashboard-row-three" aria-label="Operations and Schedule">
        {/* Card 4: My Attendance Overview */}
        <article className={`dashboard-card dashboard-staff-attendance-card ${showSkeleton ? "is-refreshing" : ""}`}>
          <CardHeader
            title={`My Attendance (${myAttMetrics.monthLabel || new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric" }).format(new Date())})`}
          />
          <div className="dashboard-card-body dashboard-attendance-body">
            {showSkeleton ? (
              <>
                <Skeleton className="dashboard-skeleton-donut" />
                <div className="dashboard-skeleton-chips" style={{ gridTemplateColumns: "repeat(5, minmax(0, 1fr))" }}>
                  {Array.from({ length: 5 }, (_, index) => (
                    <Skeleton key={index} />
                  ))}
                </div>
                <div className="dashboard-card-footer">
                  <Skeleton style={{ width: 120, height: 14, margin: "2px 0" }} />
                </div>
              </>
            ) : (
              <>
                {/* Donut Chart & Side Status Legend */}
                <div className="dashboard-attendance-donut-row">
                  <div className="dashboard-donut-chart-wrap">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={facultyDonutData}
                          dataKey="value"
                          nameKey="name"
                          innerRadius="65%"
                          outerRadius="90%"
                          paddingAngle={facultyDonutData.filter((d) => d.value > 0).length > 1 ? 3 : 0}
                          stroke="var(--cms-surface, #ffffff)"
                          strokeWidth={2}
                        >
                          {facultyDonutData.map((entry) => (
                            <Cell key={entry.name} fill={entry.color} />
                          ))}
                        </Pie>
                        <Tooltip content={<CustomDonutTooltip />} />
                      </PieChart>
                    </ResponsiveContainer>
                    <div className="dashboard-donut-center">
                      <strong>{myAttMetrics.rate}%</strong>
                      <span>Attendance</span>
                    </div>
                  </div>

                  <div className="dashboard-attendance-legend-vertical">
                    <div className="legend-item">
                      <span className="legend-label">
                        <span className="dot dot-present" /> Present ({myAttMetrics.presentDays} {myAttMetrics.presentDays === 1 ? "Day" : "Days"})
                      </span>
                    </div>
                    <div className="legend-item">
                      <span className="legend-label">
                        <span className="dot dot-late" /> Leave ({myAttMetrics.leaves} {myAttMetrics.leaves === 1 ? "Day" : "Days"})
                      </span>
                    </div>
                    <div className="legend-item">
                      <span className="legend-label">
                        <span className="dot" style={{ background: "#94a3b8" }} /> Holidays ({myAttMetrics.holidays} {myAttMetrics.holidays === 1 ? "Day" : "Days"})
                      </span>
                    </div>
                    {myAttMetrics.absentDays > 0 && (
                      <div className="legend-item">
                        <span className="legend-label">
                          <span className="dot dot-absent" /> Absent ({myAttMetrics.absentDays} {myAttMetrics.absentDays === 1 ? "Day" : "Days"})
                        </span>
                      </div>
                    )}
                  </div>
                </div>

                {/* Summary Chips */}
                <div className="dashboard-staff-kpi-wrap">
                  <div className="dashboard-staff-kpis">
                    <div
                      className="staff-chip"
                      role="button"
                      tabIndex={0}
                      onClick={() => setActiveModule("myattendance")}
                      onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && setActiveModule("myattendance")}
                      title="Click to view My Attendance"
                    >
                      <small>Working</small>
                      <strong>{myAttMetrics.workingDays} {myAttMetrics.workingDays === 1 ? "Day" : "Days"}</strong>
                    </div>
                    <div
                      className="staff-chip text-present"
                      role="button"
                      tabIndex={0}
                      onClick={() => setActiveModule("myattendance")}
                      onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && setActiveModule("myattendance")}
                      title="Click to view My Attendance"
                    >
                      <small>Present</small>
                      <strong>{myAttMetrics.presentDays} {myAttMetrics.presentDays === 1 ? "Day" : "Days"}</strong>
                    </div>
                    <div
                      className="staff-chip text-late"
                      role="button"
                      tabIndex={0}
                      onClick={() => setActiveModule("myattendance")}
                      onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && setActiveModule("myattendance")}
                      title="Click to view My Attendance"
                    >
                      <small>Leave</small>
                      <strong>{myAttMetrics.leaves} {myAttMetrics.leaves === 1 ? "Day" : "Days"}</strong>
                    </div>
                    <div
                      className="staff-chip"
                      role="button"
                      tabIndex={0}
                      onClick={() => setActiveModule("myattendance")}
                      onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && setActiveModule("myattendance")}
                      title="Click to view My Attendance"
                    >
                      <small>Holidays</small>
                      <strong>{myAttMetrics.holidays} {myAttMetrics.holidays === 1 ? "Day" : "Days"}</strong>
                    </div>
                    <div
                      className="staff-chip text-leave"
                      role="button"
                      tabIndex={0}
                      onClick={() => setActiveModule("myattendance")}
                      onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && setActiveModule("myattendance")}
                      title="Click to view My Attendance"
                    >
                      <small>Balance</small>
                      <strong>{myAttMetrics.leaveBalance} {myAttMetrics.leaveBalance === 1 ? "Day" : "Days"}</strong>
                    </div>
                  </div>
                  <div className="dashboard-staff-split-note">
                    <span>
                      Shift: <strong>{myAttToday.shiftStartTime} – {myAttToday.shiftEndTime}</strong>
                    </span>
                    <span className="split-divider">|</span>
                    <span>
                      Status:{" "}
                      <strong
                        style={{
                          color:
                            myAttToday.status === "punched_in"
                              ? "#22a447"
                              : myAttToday.status === "punched_out"
                              ? "#f59e0b"
                              : "#64748b",
                        }}
                      >
                        {myAttToday.status === "punched_in"
                          ? `Checked In (${myAttToday.inTime || "--"})`
                          : myAttToday.status === "punched_out"
                          ? `Checked Out (${myAttToday.outTime || "--"})`
                          : "Not Checked In"}
                      </strong>
                    </span>
                  </div>
                </div>

                {/* Footer */}
                <div className="dashboard-card-footer">
                  <button
                    type="button"
                    className="dashboard-footer-btn"
                    onClick={() => setActiveModule("myattendance")}
                  >
                    View Punch Logs <ChevronRight size={13} />
                  </button>
                </div>
              </>
            )}
          </div>
        </article>

        {/* Card 5: Upcoming Holidays */}
        <article className={`dashboard-card dashboard-holiday-card ${showSkeleton ? "is-refreshing" : ""}`}>
          <CardHeader
            title={`Upcoming Holidays (${holidaysList.length})`}
          />
          {showSkeleton ? (
            <div className="dashboard-card-body">
              <div className="dashboard-skeleton-list">
                {Array.from({ length: 4 }, (_, index) => (
                  <div key={index}>
                    <Skeleton className="dashboard-skeleton-list-icon" />
                    <SkeletonText lines={2} widths={["72%", "48%"]} />
                  </div>
                ))}
              </div>
              <div className="dashboard-card-footer">
                <Skeleton style={{ width: 140, height: 14, margin: "2px 0" }} />
              </div>
            </div>
          ) : holidayState.error ? (
            <div className="dashboard-card-error">
              <AlertTriangle size={18} className="dashboard-error-icon" />
              <span>{holidayState.error}</span>
              <button type="button" className="dashboard-retry-btn" onClick={fetchUpcomingHolidays}>
                <RefreshCw size={12} /> Retry
              </button>
            </div>
          ) : holidaysList.length === 0 ? (
            <div className="dashboard-card-empty">
              <Info size={18} className="dashboard-empty-icon" />
              <span>No upcoming holidays scheduled.</span>
            </div>
          ) : (
            <div className="dashboard-card-body">
              <div className="dashboard-info-list">
                {holidaysList.map((item, index) => (
                  <div key={`holiday-${item.id}-${index}`} className="dashboard-info-item dashboard-holiday-item">
                    <span className={`dashboard-list-icon tone-${item.tone}`}>
                      <ThreeDIcon name="holiday" size={16} />
                    </span>
                    <div className="dashboard-info-content">
                      <div className="dashboard-holiday-title-row">
                        <strong>{item.name}</strong>
                        <span className={`holiday-type-pill pill-${item.tone}`}>{item.type}</span>
                      </div>
                      <small className="dashboard-holiday-meta">
                        <span>{item.dateRangeText}</span>
                        {item.dayOfWeek ? <span className="holiday-meta-dot">• {item.dayOfWeek}</span> : null}
                        <span className="holiday-duration-badge">{item.durationText}</span>
                      </small>
                    </div>
                    <span className={`dashboard-days-badge holiday-badge badge-${item.tone}`}>{item.badge}</span>
                  </div>
                ))}
              </div>
              <div className="dashboard-card-footer">
                <button
                  type="button"
                  className="dashboard-footer-btn"
                  onClick={() => setActiveModule("holidays")}
                >
                  View Holiday Calendar <ChevronRight size={13} />
                </button>
              </div>
            </div>
          )}
        </article>

        {/* Card 6: Upcoming Examinations */}
        <article className={`dashboard-card dashboard-exams-card ${showSkeleton ? "is-refreshing" : ""}`}>
          <CardHeader
            title={`Upcoming Examinations (${examsList.length})`}
          />
          {showSkeleton ? (
            <div className="dashboard-card-body">
              <div className="dashboard-skeleton-list">
                {Array.from({ length: 4 }, (_, index) => (
                  <div key={index}>
                    <Skeleton className="dashboard-skeleton-list-icon" />
                    <SkeletonText lines={2} widths={["72%", "48%"]} />
                  </div>
                ))}
              </div>
              <div className="dashboard-card-footer">
                <Skeleton style={{ width: 130, height: 14, margin: "2px 0" }} />
              </div>
            </div>
          ) : examState.error ? (
            <div className="dashboard-card-error">
              <AlertTriangle size={18} className="dashboard-error-icon" />
              <span>{examState.error}</span>
              <button type="button" className="dashboard-retry-btn" onClick={fetchUpcomingExaminations}>
                <RefreshCw size={12} /> Retry
              </button>
            </div>
          ) : examsList.length === 0 ? (
            <div className="dashboard-card-empty">
              <Info size={18} className="dashboard-empty-icon" />
              <span>No upcoming examinations scheduled.</span>
            </div>
          ) : (
            <div className="dashboard-card-body">
              <div className="dashboard-info-list">
                {examsList.map((item, index) => (
                  <div key={`exam-${item.id}-${index}`} className="dashboard-info-item dashboard-exam-item">
                    <span className={`dashboard-list-icon tone-${item.tone}`}>
                      <ThreeDIcon name="exam" size={16} />
                    </span>
                    <div className="dashboard-info-content">
                      <div className="dashboard-exam-title-row">
                        <strong>{item.name}</strong>
                        <span className={`exam-type-pill pill-${item.tone}`}>{item.typeTag}</span>
                      </div>
                      <small className="dashboard-exam-meta">
                        <span>{item.context}</span>
                      </small>
                    </div>
                    <span className={`dashboard-days-badge exam-badge badge-${item.tone}`}>{item.badge}</span>
                  </div>
                ))}
              </div>
              <div className="dashboard-card-footer">
                <button
                  type="button"
                  className="dashboard-footer-btn"
                  onClick={() => setActiveModule("examduties")}
                >
                  View Exam Duties <ChevronRight size={13} />
                </button>
              </div>
            </div>
          )}
        </article>
      </section>
    </div>
  );
}
