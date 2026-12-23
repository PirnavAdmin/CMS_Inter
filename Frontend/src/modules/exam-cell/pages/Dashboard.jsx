import { Skeleton } from "@/shared/components/Skeleton.jsx";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  CalendarDays,
  ChevronRight,
  Clock,
  Info,
  AlertTriangle,
  RotateCcw,
} from "lucide-react";
import { ResponsiveContainer, PieChart, Pie, Cell, Tooltip } from "recharts";
import api, { getApiErrorMessage } from "@/api/axios.js";
import { apiEndpoints } from "@/api/apiEndpoints.js";
import { useAcademicContext } from "@/context/AcademicContext.jsx";
import { useCampusContext } from "@/context/CampusContext.jsx";
import DashboardLayout from "@/shared/layouts/DashboardLayout/DashboardLayout.jsx";
import { examCellBase } from "../navigation.js";
import examImage from "@/assets/dashboard-3d/create-exam.png";
import timetableImage from "@/assets/sidebar-3d/timetable.png";
import marksImage from "@/assets/sidebar-3d/marks-evaluation.png";
import resultsImage from "@/assets/sidebar-3d/results.png";
import attendanceImage from "@/assets/dashboard-3d/mark-attendance.png";
import certificateImage from "@/assets/sidebar-3d/certificates.png";
import promotionImage from "@/assets/sidebar-3d/promotion.png";
import reportsImage from "@/assets/sidebar-3d/reports-analytics.png";
import clockImage from "@/assets/settings-3d/attendance-timing.png";
import verifyImage from "@/assets/settings-3d/audit-logs.png";
import "@/modules/admin/AdminDashboard/DashboardPage.css";
import "./Dashboard.css";

export const payload = (response) => response?.data?.data ?? response?.data ?? response;
export const records = (response) => {
  const data = payload(response);
  return Array.isArray(data) ? data : data?.items || data?.records || data?.evaluations || data?.students || data?.results || [];
};
export const today = () => {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
};

function formattedTimestamp(date = new Date()) {
  const dateStr = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", year: "numeric" }).format(date);
  const timeStr = new Intl.DateTimeFormat("en-US", { hour: "2-digit", minute: "2-digit", hour12: true }).format(date);
  return `${dateStr}, ${timeStr}`;
}

function greetingForHour(hour) {
  if (hour < 12) return { message: "Good Morning", icon: "🌅" };
  if (hour < 17) return { message: "Good Afternoon", icon: "☀️" };
  return { message: "Good Evening", icon: "🌙" };
}

function displayDate(date) {
  if (!date) return "—";
  try {
    return new Date(date).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
  } catch {
    return String(date).slice(0, 10);
  }
}

function formatNumber(value) {
  if (value === undefined || value === null || value === "") return "0";
  const num = Number(value);
  if (!Number.isFinite(num)) return "0";
  return new Intl.NumberFormat("en-IN").format(num);
}

function statusTone(status) {
  const s = String(status || "").toLowerCase();
  if (/approved|ready|completed|issued|published|active/i.test(s)) return "green";
  if (/scheduled|verified/i.test(s)) return "blue";
  if (/reject|cancel|absent/i.test(s)) return "red";
  if (/draft|pending|requested/i.test(s)) return "orange";
  return "violet";
}

function normalizeStudentStatus(status) {
  if (status === null || status === undefined) return null;
  const s = String(status).trim().toLowerCase();
  if (s === "1" || s === "present" || s === "p") return "Present";
  if (s === "2" || s === "absent" || s === "a") return "Absent";
  if (s === "3" || s === "late" || s === "l") return "Late";
  if (s === "4" || s === "half day" || s === "half-day" || s === "halfday" || s === "hd") return "Half Day";
  if (s === "5" || s === "excused" || s === "e") return "Excused";
  return null;
}

function CustomDonutTooltip({ active, payload: tooltipPayload }) {
  if (active && tooltipPayload && tooltipPayload.length) {
    const item = tooltipPayload[0];
    const dotColor = item.payload?.color || item.color || "#22a447";
    return (
      <div className="dashboard-custom-donut-tooltip">
        <span className="tooltip-dot" style={{ backgroundColor: dotColor }} />
        <span className="tooltip-name">{item.name}:</span>
        <span className="tooltip-val">{formatNumber(item.value)}</span>
      </div>
    );
  }
  return null;
}

function KpiCard({ label, value, icon, tone, loading, error, subtext = "View details", to, trend = "Active" }) {
  const isError = Boolean(error);
  const displayTrend = isError ? "Restricted" : trend;
  const displaySubtext = isError
    ? (String(error).includes("403") || /permission|denied|restrict/i.test(String(error)) ? "Access restricted" : "Unable to load")
    : subtext;

  const content = (
    <article className={`dashboard-kpi dashboard-kpi-${tone} ${to ? "dashboard-kpi-clickable" : ""}`} style={to ? { cursor: "pointer" } : {}}>
      <div className="dashboard-kpi-top">
        <span className="dashboard-kpi-icon">
          <img src={icon} alt="" aria-hidden="true" />
        </span>
        <div className="dashboard-kpi-title-wrap">
          <span className="dashboard-kpi-label">{label}</span>
          <div className="dashboard-kpi-value-row">
            <strong className="dashboard-kpi-value">{loading ? <Skeleton style={{ width: 72, height: 28 }} /> : isError ? "—" : formatNumber(value)}</strong>
            <span className="dashboard-kpi-trend">{displayTrend}</span>
          </div>
          <span className="dashboard-kpi-subtext">{displaySubtext}</span>
        </div>
      </div>
    </article>
  );

  if (to) {
    return (
      <Link to={to} style={{ textDecoration: "none", color: "inherit", display: "block" }}>
        {content}
      </Link>
    );
  }
  return content;
}

export default function Dashboard() {
  const { selectedCampus, selectedCampusId } = useCampusContext();
  const {
    selectedBoard,
    selectedAcademicYear,
    selectedBoardId,
    selectedAcademicYearId,
    academicYears,
    setSelectedAcademicYear,
  } = useAcademicContext();

  const [data, setData] = useState({});
  const [errors, setErrors] = useState({});
  const [loading, setLoading] = useState(true);
  const [refresh, setRefresh] = useState(0);
  const [lastUpdated, setLastUpdated] = useState(() => formattedTimestamp());
  const [currentHour, setCurrentHour] = useState(() => new Date().getHours());
  const dashboardPageRef = useRef(null);

  // Support PageDown/PageUp/Home/End/Space/Arrow scrolling inside .cms-content even before clicking inside main content
  useEffect(() => {
    const handleKeyScroll = (e) => {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
      if (!["PageDown", "PageUp", "Home", "End", "ArrowDown", "ArrowUp", " "].includes(e.key)) return;
      const active = document.activeElement;
      const isNeutralFocus =
        !active ||
        active === document.body ||
        active === document.documentElement ||
        active === dashboardPageRef.current;
      if (!isNeutralFocus) return;
      if (document.querySelector(".cms-modal-backdrop")) return;
      const scrollContainer = dashboardPageRef.current?.closest(".cms-content");
      if (!scrollContainer || scrollContainer.scrollHeight <= scrollContainer.clientHeight) return;

      e.preventDefault();
      const pageStep = Math.max(120, Math.round(scrollContainer.clientHeight * 0.85));
      if (e.key === "PageDown" || (e.key === " " && !e.shiftKey)) {
        scrollContainer.scrollBy({ top: pageStep, behavior: "smooth" });
      } else if (e.key === "PageUp" || (e.key === " " && e.shiftKey)) {
        scrollContainer.scrollBy({ top: -pageStep, behavior: "smooth" });
      } else if (e.key === "ArrowDown") {
        scrollContainer.scrollBy({ top: 72, behavior: "auto" });
      } else if (e.key === "ArrowUp") {
        scrollContainer.scrollBy({ top: -72, behavior: "auto" });
      } else if (e.key === "Home") {
        scrollContainer.scrollTo({ top: 0, behavior: "smooth" });
      } else if (e.key === "End") {
        scrollContainer.scrollTo({ top: scrollContainer.scrollHeight, behavior: "smooth" });
      }
    };
    window.addEventListener("keydown", handleKeyScroll);
    return () => window.removeEventListener("keydown", handleKeyScroll);
  }, []);

  // Resolve matching active academic year for the selected board
  const effectiveAcademicYear = useMemo(() => {
    const boardYears = (academicYears || []).filter((y) => {
      const yBoard = y.boardId ?? y.BoardId;
      return !yBoard || !selectedBoardId || String(yBoard) === String(selectedBoardId);
    });

    const currentId = String(
      selectedAcademicYearId ?? selectedAcademicYear?.id ?? selectedAcademicYear?.academicYearId ?? ""
    );

    if (currentId) {
      const match = boardYears.find((y) => String(y.id || y.academicYearId) === currentId);
      if (match) return match;
    }

    const currentName = String(
      selectedAcademicYear?.name ||
      selectedAcademicYear?.academicYearName ||
      selectedAcademicYear?.label ||
      selectedAcademicYear?.code ||
      ""
    ).trim().toLowerCase();

    if (currentName) {
      const match = boardYears.find(
        (y) => String(y.name || y.code || "").trim().toLowerCase() === currentName
      );
      if (match) return match;
    }

    const active = boardYears.find((y) => y.isActive !== false);
    if (active) return active;

    if (boardYears.length > 0) return boardYears[0];

    return selectedAcademicYear || null;
  }, [academicYears, selectedBoardId, selectedAcademicYearId, selectedAcademicYear]);

  // Synchronize AcademicContext if selectedAcademicYear was unassigned or stale
  useEffect(() => {
    if (
      effectiveAcademicYear &&
      typeof setSelectedAcademicYear === "function" &&
      String(selectedAcademicYearId) !== String(effectiveAcademicYear.id || effectiveAcademicYear.academicYearId)
    ) {
      setSelectedAcademicYear(effectiveAcademicYear);
    }
  }, [effectiveAcademicYear, selectedAcademicYearId, setSelectedAcademicYear]);

  useEffect(() => {
    const timer = setInterval(() => setCurrentHour(new Date().getHours()), 60_000);
    return () => clearInterval(timer);
  }, []);

  const effectiveYearId = Number(
    effectiveAcademicYear?.id || effectiveAcademicYear?.academicYearId || selectedAcademicYearId || 0
  ) || undefined;

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const campusKey = Number(selectedCampusId) || undefined;
    const boardKey = Number(selectedBoardId) || undefined;
    const yearKey = effectiveYearId;

    setLoading(true);

    const params = {
      ...(campusKey ? { campusId: campusKey } : {}),
      ...(boardKey ? { boardId: boardKey } : {}),
      ...(yearKey ? { academicYearId: yearKey } : {}),
      pageNumber: 1,
      pageSize: 1000,
    };

    const requests = {
      exams: () => api.get(apiEndpoints.examinations.getAll, { params }),
      evaluations: () => api.post(apiEndpoints.evaluations.search, params),
      results: () => api.get("/api/v1/results/dashboard", { params }),
      attendance: async () => {
        const attParams = {
          ...(params.campusId ? { campusId: params.campusId } : {}),
          ...(params.boardId ? { boardId: params.boardId } : {}),
          ...(params.academicYearId ? { academicYearId: params.academicYearId } : {}),
          date: today(),
        };

        const res = await api.get(apiEndpoints.attendance.studentAdminDaily, { params: attParams });
        const raw = payload(res);
        const rows = Array.isArray(raw) ? raw : (raw?.items || raw?.$values || []);

        if (!Array.isArray(rows) || rows.length === 0) {
          return {
            total: 0,
            totalStudents: 0,
            present: 0,
            absent: 0,
            halfDay: 0,
            marked: 0,
            markedStudents: 0,
            percentage: 0,
            hasMarked: false,
          };
        }

        const totalEnrolled = rows.length;
        let present = 0;
        let absent = 0;
        let halfDay = 0;
        let markedCount = 0;

        rows.forEach((row) => {
          const morning = normalizeStudentStatus(row.morningStatus ?? row.status);
          const afternoon = normalizeStudentStatus(row.afternoonStatus ?? row.status);
          const isMarked =
            Boolean(row.isAttendanceMarked) ||
            (morning !== null && morning !== undefined) ||
            (afternoon !== null && afternoon !== undefined);

          if (isMarked) {
            markedCount++;
            if (
              morning === "Half Day" ||
              afternoon === "Half Day" ||
              (morning === "Present" && afternoon === "Absent") ||
              (afternoon === "Present" && morning === "Absent") ||
              Number(row.status) === 4
            ) {
              halfDay++;
            } else if (morning === "Present" || afternoon === "Present" || Number(row.status) === 1) {
              present++;
            } else if (morning === "Absent" || afternoon === "Absent" || Number(row.status) === 2) {
              absent++;
            }
          }
        });

        const percentage =
          markedCount > 0 && totalEnrolled > 0
            ? Number((((present + 0.5 * halfDay) / totalEnrolled) * 100).toFixed(1))
            : 0;

        return {
          total: totalEnrolled,
          totalStudents: totalEnrolled,
          present,
          absent,
          halfDay,
          marked: markedCount,
          markedStudents: markedCount,
          percentage,
          hasMarked: markedCount > 0,
        };
      },
      certificates: () => api.get("/api/v1/certificates", { params: { ...params, status: "Requested" } }),
      certificateStats: () => api.get("/api/v1/certificates/workflow-stats", { params }),
      promotions: () => api.get(apiEndpoints.promotions.eligible, { params, silent: true, skipErrorLog: true }),
    };

    Promise.all(
      Object.entries(requests).map(async ([key, request]) => {
        try {
          const response = await request();
          return [key, payload(response), null];
        } catch (error) {
          return [key, null, getApiErrorMessage(error) || "Unable to load this section."];
        }
      })
    ).then(async (responses) => {
      if (!active) return;

      const values = Object.fromEntries(responses.map(([key, value]) => [key, value]));
      const failures = Object.fromEntries(responses.filter(([, , error]) => error).map(([key, , error]) => [key, error]));

      const completed = records(values.exams).filter((exam) => /completed/i.test(String(exam.status || "")));
      const readiness = await Promise.all(
        completed.map(async (exam) => {
          if (!active) return null;
          try {
            const response = await api.get("/api/v1/results/readiness", {
              signal: controller.signal,
              params: {
                ...params,
                examId: exam.examinationId || exam.id,
                academicLevelId: exam.academicLevelId,
                groupId: exam.groupId,
                programId: exam.programId,
              },
            });
            return { ...exam, ...payload(response) };
          } catch {
            if (active) {
              failures.readiness = "Readiness could not be loaded for all completed examinations.";
            }
            return null;
          }
        })
      );

      if (!active) return;

      values.readyExams = readiness.filter((exam) => exam?.canGenerateResults === true);

      setData(values);
      setErrors(failures);
      setLoading(false);
      setLastUpdated(formattedTimestamp());
    });

    return () => {
      active = false;
      controller.abort();
    };
  }, [selectedCampusId, selectedBoardId, effectiveYearId, refresh]);

  const exams = records(data.exams)
    .filter((exam) => !/cancel/i.test(exam.status || ""))
    .sort((a, b) => String(b.startDate || "").localeCompare(String(a.startDate || "")));

  const evaluations = records(data.evaluations);
  const evaluationStatus = (row) =>
    row.evaluationStatus ||
    ({ 1: "SUBMITTED", 2: "VERIFIED", 3: "APPROVED", 4: "REJECTED" }[row.status] ?? row.status ?? "SUBMITTED");
  const pending = evaluations.filter((row) =>
    /draft|submitted|verified|not started|rejected/i.test(String(evaluationStatus(row) || ""))
  );

  const studentAttData = useMemo(() => {
    const raw = payload(data.attendance) || {};
    const total = Number(raw.total ?? raw.totalStudents ?? raw.totalCount ?? 0);
    const present = Number(raw.present ?? raw.presentCount ?? 0);
    const absent = Number(raw.absent ?? raw.absentCount ?? 0);
    const halfDay = Number(raw.halfDay ?? raw.halfDayCount ?? raw.late ?? 0);
    const marked = Number(raw.marked ?? raw.markedStudents ?? (present + absent + halfDay));
    const hasMarkedRecords = marked > 0 || (present + absent + halfDay > 0);

    let percentage = raw.percentage ?? raw.attendancePercentage;
    if (percentage === undefined || percentage === null) {
      percentage = hasMarkedRecords && total > 0
        ? Number((((present + 0.5 * halfDay) / total) * 100).toFixed(1))
        : 0;
    } else {
      percentage = Number(Number(percentage).toFixed(1));
    }

    const chartData = hasMarkedRecords
      ? [
          { name: "Present", value: present, color: "#22a447" },
          { name: "Absent", value: absent, color: "#ef4444" },
          { name: "Half-day", value: halfDay, color: "#f59e0b" },
        ]
      : [{ name: "Not marked today", value: total || 1, color: "#cbd5e1" }];

    return {
      total,
      present,
      absent,
      halfDay,
      marked,
      percentage,
      hasMarkedRecords,
      chartData,
    };
  }, [data.attendance]);

  const attendanceCount = studentAttData.present;
  const totalStudentsToday = studentAttData.total;

  const certificates = records(data.certificates).filter((row) => /^requested$/i.test(String(row.status || "")));
  const readyExams = data.readyExams || [];
  const certCount = errors.certificates ? null : (certificates.length || data.certificateStats?.generatedCount || 0);
  const promoCount = data.promotions?.totalCount ?? records(data.promotions).length;

  const kpis = [
    {
      label: "Upcoming Exams",
      value: errors.exams ? null : exams.length,
      error: errors.exams,
      icon: examImage,
      tone: "orange",
      trend: "Active",
      subtext: "Scheduled examinations",
      to: `${examCellBase}/exams`,
    },
    {
      label: "Marks Pending",
      value: errors.evaluations ? null : pending.length,
      error: errors.evaluations,
      icon: marksImage,
      tone: "violet",
      trend: pending.length > 0 ? "Pending" : "Active",
      subtext: pending.length > 0 ? `${pending.length} pending evaluations` : "All marks up to date",
      to: `${examCellBase}/marks-entry`,
    },
    {
      label: "Results Ready",
      value: errors.readiness || errors.exams ? null : readyExams.length,
      error: errors.readiness || errors.exams,
      icon: resultsImage,
      tone: "blue",
      trend: "Ready",
      subtext: "Ready for publication",
      to: `${examCellBase}/results`,
    },
    {
      label: "Today's Attendance",
      value: attendanceCount,
      error: errors.attendance,
      icon: attendanceImage,
      tone: "green",
      trend: totalStudentsToday > 0 ? `${Math.round(studentAttData.percentage)}% Marked` : "Active",
      subtext: attendanceCount > 0 ? `${attendanceCount} students present` : "Attendance records active",
      to: `${examCellBase}/attendance`,
    },
    {
      label: "Pending Certificates",
      value: certCount,
      error: errors.certificates,
      icon: certificateImage,
      tone: "cyan",
      trend: "Requested",
      subtext: "Student requests",
      to: `${examCellBase}/certificates`,
    },
    {
      label: "Promotion Pending",
      value: errors.promotions ? null : promoCount,
      error: errors.promotions,
      icon: promotionImage,
      tone: "violet",
      trend: errors.promotions ? "Restricted" : "Eligible",
      subtext: errors.promotions ? "Access restricted" : "Next level promotions",
      to: `${examCellBase}/promotions`,
    },
  ];

  const quickActions = [
    { label: "Examination", to: `${examCellBase}/exams`, icon: examImage, tone: "orange" },
    { label: "Marks Entry", to: `${examCellBase}/marks-entry`, icon: marksImage, tone: "violet" },
    { label: "Marks Verification", to: `${examCellBase}/marks-verification`, icon: verifyImage, tone: "blue" },
    { label: "Results", to: `${examCellBase}/results`, icon: resultsImage, tone: "emerald" },
    { label: "My Attendance", to: `${examCellBase}/check-in-out`, icon: attendanceImage, tone: "green" },
    { label: "Certificates", to: `${examCellBase}/certificates`, icon: certificateImage, tone: "orange" },
    { label: "Promotions", to: `${examCellBase}/promotions`, icon: promotionImage, tone: "violet" },
    { label: "Exam Reports", to: `${examCellBase}/reports`, icon: reportsImage, tone: "cyan" },
  ];

  const greeting = greetingForHour(currentHour);

  return (
    <DashboardLayout contentClassName="ec-dashboard-content" title={null} subtitle={null} actions={null} breadcrumb={["Overview"]}>
      <div ref={dashboardPageRef} tabIndex={-1} className="ec-dashboard-page">
        {/* Top Header Bar & Control Panel (Exact Admin Styling) */}
        <div className="dashboard-header-bar">
          <div className="dashboard-greeting-wrap">
            <h1 className="dashboard-greeting-title">
              <span className="dashboard-greeting-emoji">{greeting.icon}</span> {greeting.message}, Exam Cell!
            </h1>
            <p className="dashboard-greeting-sub">Manage examinations, marks, results and student operations.</p>
          </div>
          <div className="dashboard-header-controls">
            <div className="dashboard-last-updated-badge">
              <Clock size={14} />
              <span>
                Last updated <strong>{lastUpdated}</strong>
              </span>
            </div>
          </div>
        </div>

        {/* Global Context Viewing Banner (Exact Admin Styling) */}
        <div className="dashboard-viewing-banner">
          <Info size={16} className="dashboard-banner-icon" />
          <span>
            You are viewing data for {selectedCampus?.name ? <><strong>{selectedCampus.name}</strong> • </> : null}
            {selectedBoard?.name || selectedBoard?.code ? <><strong>{selectedBoard.name || selectedBoard.code}</strong> • </> : null}
            {effectiveAcademicYear?.name || effectiveAcademicYear?.label || effectiveAcademicYear?.code || selectedAcademicYear?.name || selectedAcademicYear?.label || selectedAcademicYear?.code ? (
              <strong>
                Academic Year{" "}
                {effectiveAcademicYear?.name ||
                  effectiveAcademicYear?.label ||
                  effectiveAcademicYear?.code ||
                  selectedAcademicYear?.name ||
                  selectedAcademicYear?.label ||
                  selectedAcademicYear?.code}
              </strong>
            ) : (
              <strong>Current Selection</strong>
            )}
            . Change Campus, Board or Academic Year to view corresponding records.
          </span>
        </div>

        {/* 6 Exam Cell KPI Metric Cards in Admin Card Dimensions & Styles */}
        <section className="dashboard-kpi-grid ec-dashboard-kpi-grid" aria-label="Exam Cell metrics">
          {kpis.map((item) => (
            <KpiCard key={item.label} {...item} loading={loading} />
          ))}
        </section>

        {/* Quick Actions Row with 3D Icons & Admin Tones */}
        <nav className="dashboard-quick-actions" aria-label="Quick Actions">
          <h2>Quick Actions</h2>
          <div className="dashboard-quick-actions-list" style={{ display: "flex", flexWrap: "wrap", gap: "6px", width: "100%", alignItems: "center" }}>
            {quickActions.map(({ label, to, icon, tone }) => (
              <Link key={label} to={to} className={`dashboard-quick-action tone-${tone}`} style={{ flex: "1 1 auto", minWidth: "max-content", padding: "5px 12px" }}>
                <span className="dashboard-quick-action-icon">
                  <img src={icon} alt="" aria-hidden="true" />
                </span>
                <span>{label}</span>
              </Link>
            ))}
          </div>
        </nav>

        {/* 4 Authentic Exam Cell Data Cards in 2x2 Grid (Exact Admin Card Style) */}
        <section
          className="dashboard-grid-row ec-dashboard-ops-grid"
          aria-label="Operations Overview"
        >
          {/* Card 1: Upcoming Examinations */}
          <article className="dashboard-card">
            <header className="dashboard-card-head">
              <h3 style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                <img src={examImage} alt="" style={{ width: 22, height: 22, objectFit: "contain" }} />
                Upcoming Examinations ({exams.length})
              </h3>
              <Link to={`${examCellBase}/exams`} className="dashboard-view-link">
                View All <ChevronRight size={14} />
              </Link>
            </header>
            <div className="dashboard-card-body" style={{ padding: 0 }}>
              {errors.exams ? (
                <div className="dashboard-card-error">
                  <AlertTriangle size={18} className="dashboard-error-icon" />
                  <span>{errors.exams}</span>
                  <button type="button" className="dashboard-retry-btn" onClick={() => setRefresh((r) => r + 1)}>
                    <RotateCcw size={13} /> Retry
                  </button>
                </div>
              ) : exams.length === 0 ? (
                <div className="dashboard-card-empty">
                  <Info size={18} className="dashboard-empty-icon" />
                  <span>{loading ? <Skeleton style={{ width: "100%", maxWidth: 180, height: 16 }} /> : "No upcoming examinations scheduled."}</span>
                </div>
              ) : (
                <div className="cms-table-wrap">
                  <table className="cms-table" style={{ fontSize: "12px" }}>
                    <thead>
                      <tr>
                        <th>Exam</th>
                        <th>Academic Level</th>
                        <th>Group</th>
                        <th>Start Date</th>
                        <th>End Date</th>
                        <th>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {exams.slice(0, 5).map((row, idx) => {
                        const tone = statusTone(row.status);
                        return (
                          <tr key={row.id || row.examinationId || idx}>
                            <td className="cms-strong">{row.examName || row.name}</td>
                            <td>{row.academicLevelName || row.academicLevel || "—"}</td>
                            <td>{row.groupName || row.group || "—"}</td>
                            <td>{displayDate(row.startDate)}</td>
                            <td>{displayDate(row.endDate)}</td>
                              <td>
                                <span className={`exam-type-pill pill-${tone}`}>
                                  {row.status || "—"}
                                </span>
                              </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </article>

          {/* Card 2: Marks Entry Progress */}
          <article className="dashboard-card">
            <header className="dashboard-card-head">
              <h3 style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                <img src={marksImage} alt="" style={{ width: 22, height: 22, objectFit: "contain" }} />
                Marks Entry Progress ({evaluations.length})
              </h3>
              <Link to={`${examCellBase}/marks-verification`} className="dashboard-view-link">
                View All <ChevronRight size={14} />
              </Link>
            </header>
            <div className="dashboard-card-body" style={{ padding: 0 }}>
              {errors.evaluations ? (
                <div className="dashboard-card-error">
                  <AlertTriangle size={18} className="dashboard-error-icon" />
                  <span>{errors.evaluations}</span>
                  <button type="button" className="dashboard-retry-btn" onClick={() => setRefresh((r) => r + 1)}>
                    <RotateCcw size={13} /> Retry
                  </button>
                </div>
              ) : evaluations.length === 0 ? (
                <div className="dashboard-card-empty">
                  <Info size={18} className="dashboard-empty-icon" />
                  <span>{loading ? <Skeleton style={{ width: "100%", maxWidth: 180, height: 16 }} /> : "No marks evaluations pending."}</span>
                </div>
              ) : (
                <div className="cms-table-wrap">
                  <table className="cms-table" style={{ fontSize: "12px" }}>
                    <thead>
                      <tr>
                        <th>Exam</th>
                        <th>Subject</th>
                        <th>Section</th>
                        <th>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {evaluations.slice(0, 5).map((row, idx) => {
                        const st = evaluationStatus(row);
                        const tone = statusTone(st);
                        return (
                          <tr key={row.id || row.evaluationId || idx}>
                            <td className="cms-strong">{row.examName || row.examinationName || "—"}</td>
                            <td>{row.subjectName || "—"}</td>
                            <td>{row.sectionName || "—"}</td>
                            <td>
                              <span className={`exam-type-pill pill-${tone}`}>
                                {st}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </article>

          {/* Card 3: Students Attendance Overview (Today) */}
          <article className="dashboard-card dashboard-attendance-today-card">
            <header className="dashboard-card-head">
              <h2>Students Attendance Overview (Today)</h2>
            </header>

            {loading ? (
              <div className="dashboard-card-loading" style={{ padding: "24px 16px" }}>
                <Skeleton style={{ width: "100%", height: 160 }} />
              </div>
            ) : errors.attendance ? (
              <div className="dashboard-card-error">
                <AlertTriangle size={18} className="dashboard-error-icon" />
                <span>{errors.attendance}</span>
                <button type="button" className="dashboard-retry-btn" onClick={() => setRefresh((r) => r + 1)}>
                  <RotateCcw size={13} /> Retry
                </button>
              </div>
            ) : (
              <div className="dashboard-card-body dashboard-attendance-body">
                {studentAttData.total === 0 && !studentAttData.hasMarkedRecords ? (
                  <div className="dashboard-card-empty">
                    <Info size={18} className="dashboard-empty-icon" />
                    <span>No student attendance data available for today.</span>
                  </div>
                ) : (
                  <>
                    {/* Donut Chart & Side Status Legend (Centered Together) */}
                    <div className="dashboard-attendance-donut-row">
                      <div className="dashboard-donut-chart-wrap">
                        <ResponsiveContainer width="100%" height="100%">
                          <PieChart>
                            <Pie
                              data={
                                studentAttData.chartData.some((d) => d.value > 0)
                                  ? studentAttData.chartData.filter((d) => d.value > 0)
                                  : [{ name: "Not marked today", value: 1, color: "#cbd5e1" }]
                              }
                              dataKey="value"
                              nameKey="name"
                              innerRadius="65%"
                              outerRadius="90%"
                              paddingAngle={studentAttData.chartData.filter((d) => d.value > 0).length > 1 ? 3 : 0}
                              stroke="var(--cms-surface)"
                              strokeWidth={2}
                            >
                              {(studentAttData.chartData.some((d) => d.value > 0)
                                ? studentAttData.chartData.filter((d) => d.value > 0)
                                : [{ name: "Not marked today", value: 1, color: "#cbd5e1" }]
                              ).map((entry) => (
                                <Cell key={entry.name} fill={entry.color} />
                              ))}
                            </Pie>
                            <Tooltip
                              content={studentAttData.total > 0 ? <CustomDonutTooltip /> : () => null}
                              wrapperStyle={{ pointerEvents: "none", zIndex: 100 }}
                              allowEscapeViewBox={{ x: true, y: true }}
                            />
                          </PieChart>
                        </ResponsiveContainer>
                        <div className="dashboard-donut-center">
                          <strong>{studentAttData.percentage ?? 0}%</strong>
                          <span>{studentAttData.hasMarkedRecords ? "Attendance" : "Not Marked"}</span>
                        </div>
                      </div>

                      <div className="dashboard-attendance-legend-vertical">
                        <div className="legend-item">
                          <span className="legend-label">
                            <span className="dot dot-present" /> Present
                          </span>
                        </div>
                        <div className="legend-item">
                          <span className="legend-label">
                            <span className="dot dot-absent" /> Absent
                          </span>
                        </div>
                        <div className="legend-item">
                          <span className="legend-label">
                            <span className="dot dot-halfday" /> Half-day
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* 5 Summary KPI Chips */}
                    <div className="dashboard-attendance-kpi-row">
                      <Link to={`${examCellBase}/attendance`} className="att-kpi-chip">
                        <small>Total Students</small>
                        <strong>{formatNumber(studentAttData.total)}</strong>
                      </Link>
                      <Link to={`${examCellBase}/attendance`} className="att-kpi-chip text-present">
                        <small>Present</small>
                        <strong>{formatNumber(studentAttData.present)}</strong>
                      </Link>
                      <Link to={`${examCellBase}/attendance`} className="att-kpi-chip text-absent">
                        <small>Absent</small>
                        <strong>{formatNumber(studentAttData.absent)}</strong>
                      </Link>
                      <Link to={`${examCellBase}/attendance`} className="att-kpi-chip text-halfday text-late">
                        <small>Half-day</small>
                        <strong>{formatNumber(studentAttData.halfDay)}</strong>
                      </Link>
                      <Link to={`${examCellBase}/attendance`} className="att-kpi-chip">
                        <small>Attendance</small>
                        <strong>{formatNumber(studentAttData.percentage)}%</strong>
                      </Link>
                    </div>
                  </>
                )}

                {/* Footer */}
                <div className="dashboard-card-footer">
                  <Link to={`${examCellBase}/attendance`} className="dashboard-footer-btn">
                    View Attendance Details <ChevronRight size={14} />
                  </Link>
                </div>
              </div>
            )}
          </article>

          {/* Card 4: Pending Certificate Requests */}
          <article className="dashboard-card">
            <header className="dashboard-card-head">
              <h3 style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                <img src={certificateImage} alt="" style={{ width: 22, height: 22, objectFit: "contain" }} />
                Pending Certificate Requests ({certificates.length})
              </h3>
              <Link to={`${examCellBase}/certificates`} className="dashboard-view-link">
                View All <ChevronRight size={14} />
              </Link>
            </header>
            <div className="dashboard-card-body" style={{ padding: 0 }}>
              {errors.certificates ? (
                <div className="dashboard-card-error">
                  <AlertTriangle size={18} className="dashboard-error-icon" />
                  <span>{errors.certificates}</span>
                  <button type="button" className="dashboard-retry-btn" onClick={() => setRefresh((r) => r + 1)}>
                    <RotateCcw size={13} /> Retry
                  </button>
                </div>
              ) : certificates.length === 0 ? (
                <div className="dashboard-card-empty">
                  <Info size={18} className="dashboard-empty-icon" />
                  <span>{loading ? <Skeleton style={{ width: "100%", maxWidth: 180, height: 16 }} /> : "No pending certificate requests."}</span>
                </div>
              ) : (
                <div className="cms-table-wrap">
                  <table className="cms-table" style={{ fontSize: "12px" }}>
                    <thead>
                      <tr>
                        <th>Student</th>
                        <th>Certificate Type</th>
                        <th>Requested Date</th>
                        <th>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {certificates.slice(0, 5).map((row, idx) => {
                        const tone = statusTone(row.status);
                        return (
                          <tr key={row.id || row.certificateId || idx}>
                            <td className="cms-strong">{row.studentName || "—"}</td>
                            <td>{row.certificateType || row.type || "—"}</td>
                            <td>{displayDate(row.requestDate || row.requestedDate)}</td>
                            <td>
                              <span className={`exam-type-pill pill-${tone}`}>
                                {row.status || "—"}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </article>
        </section>
      </div>
    </DashboardLayout>
  );
}
