import React, { useState, useEffect, useRef } from "react";
import {
  Route as RouteIcon,
  Bus,
  Truck,
  Users,
  Sun,
  Moon,
  Navigation,
  AlertTriangle,
  Play,
  Clock,
  MapPin,
  CheckCircle2,
  ChevronRight,
  ShieldCheck,
  Calendar,
} from "lucide-react";
import DriverStatCard from "../components/DriverStatCard.jsx";
import DriverStatusBadge from "../components/DriverStatusBadge.jsx";
import { getDashboard, getRoute, getTrips } from "../../../api/transportDriverApi.js";
import apiClient from "../../../api/apiClient.js";
import { attendanceService } from "@/api/attendanceService.js";
import { Skeleton } from "../../../shared/components/Skeleton.jsx";
import { useCampusContext } from "../../../context/CampusContext.jsx";
import { useAcademicContext } from "../../../context/AcademicContext.jsx";
import { useDriverData } from "../DriverDataContext.jsx";
import { unwrapDriverData, formatTime12Hour } from "../data/driverData.js";

export default function DriverHomePage({
  onNavigateTab,
  activeTripState,
  studentsList = [],
}) {
  const [dashboardData, setDashboardData] = useState(null);
  const [tripsData, setTripsData] = useState(null);
  const [routeInfo, setRouteInfo] = useState(null);
  const { driverProfile } = useDriverData();
  const { selectedCampus } = useCampusContext();
  const { selectedAcademicYear } = useAcademicContext();
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(null);
  const hasLoadedOnce = useRef(false);

  const [attendanceSummary, setAttendanceSummary] = useState({
    workingDays: 0,
    presentDays: 0,
    leaves: 0,
    holidays: 0,
    absentDays: 0,
    leaveBalance: 0,
    monthLabel: new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric" }).format(new Date()),
    rate: 0,
  });
  const [attendanceLoading, setAttendanceLoading] = useState(true);
  const [upcomingHolidays, setUpcomingHolidays] = useState([]);
  const [holidaysLoading, setHolidaysLoading] = useState(true);

  useEffect(() => {
    let isMounted = true;
    const fetchDashboard = async () => {
      try {
        if (!hasLoadedOnce.current) {
          setIsLoading(true);
        }
        const [dashRes, routeRes, tripsRes] = await Promise.allSettled([
          getDashboard().then(unwrapDriverData),
          getRoute().then(unwrapDriverData),
          getTrips().then(unwrapDriverData),
        ]);

        if (!isMounted) return;

        if (dashRes.status === "fulfilled") {
          setDashboardData(dashRes.value);
        }
        if (tripsRes && tripsRes.status === "fulfilled") {
          const tVal = tripsRes.value?.trips || tripsRes.value || {};
          setTripsData(tVal);
        }
        if (routeRes.status === "fulfilled") {
          const rVal = routeRes.value || {};
          const rObj = rVal.route || rVal;
          const stops = rVal.stops || rVal.pickupPoints || rObj.stops || rObj.pickupPoints || [];
          setRouteInfo({
            ...rObj,
            stops,
            pickupPoints: stops,
          });
        }
        setError(null);
      } catch (err) {
        if (isMounted) {
          setError(err?.response?.data?.message || err.message || "Failed to load dashboard data");
        }
      } finally {
        if (isMounted) {
          setIsLoading(false);
          hasLoadedOnce.current = true;
        }
      }
    };
    fetchDashboard();
    return () => {
      isMounted = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    setAttendanceLoading(true);
    Promise.all([
      attendanceService.getMyAttendanceHistory("month").catch(() => null),
      attendanceService.getMyLeaveHistory().catch(() => null),
    ])
      .then(([histRes, leaveRes]) => {
        if (!active) return;
        const histPayload = histRes?.data || histRes?.Data || (histRes?.status ? histRes : null) || {};
        const rawMetrics = histPayload?.metrics || histPayload?.Metrics || {};
        const rawLogs = Array.isArray(histPayload?.logs || histPayload?.Logs)
          ? (histPayload?.logs || histPayload?.Logs)
          : [];

        const workingDays = parseInt(rawMetrics.workingDays || rawMetrics.WorkingDays, 10) || 0;
        const presentDays = parseInt(rawMetrics.presentDays || rawMetrics.PresentDays, 10) || 0;
        const leaves = parseInt(rawMetrics.leaves || rawMetrics.Leaves, 10) || 0;
        const absentDays = parseInt(rawMetrics.absentDays || rawMetrics.AbsentDays, 10) || 0;
        const holidays =
          rawLogs.length > 0
            ? rawLogs.filter((l) => {
                const st = String(l?.status ?? l?.Status ?? "").toLowerCase();
                return (
                  st.includes("holiday") ||
                  st.includes("off") ||
                  st.includes("sunday") ||
                  Boolean(l?.holidayName || l?.HolidayName)
                );
              }).length
            : parseInt(rawMetrics.holidays ?? rawMetrics.Holidays, 10) || 0;

        let monthLabel = String(rawMetrics.workingDaysSub || rawMetrics.WorkingDaysSub || "");
        if (monthLabel) monthLabel = monthLabel.replace(/\s*Total\s*$/i, "").trim();
        if (!monthLabel) {
          monthLabel = new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric" }).format(new Date());
        }

        const apiRateRaw = rawMetrics.attendancePercentage ?? rawMetrics.AttendancePercentage;
        const apiRateParsed =
          apiRateRaw !== undefined && apiRateRaw !== null && apiRateRaw !== "" ? Number(apiRateRaw) : NaN;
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

        setAttendanceSummary({
          workingDays,
          presentDays,
          leaves,
          holidays,
          absentDays,
          leaveBalance,
          monthLabel,
          rate,
        });
      })
      .finally(() => {
        if (active) setAttendanceLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const now = new Date();
    const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;

    setHolidaysLoading(true);
    apiClient
      .get("/api/v1/holidays", {
        params: {
          campusId: selectedCampus?.id ?? selectedCampus?.campusId ?? undefined,
          academicYearId: selectedAcademicYear?.id ?? selectedAcademicYear?.academicYearId ?? undefined,
        },
        signal: controller.signal,
      })
      .then((res) => {
        if (controller.signal.aborted) return;
        const payload = res?.data;
        const raw = Array.isArray(payload) ? payload : Array.isArray(payload?.data) ? payload.data : [];
        const filtered = raw
          .filter((h) => {
            const start = String(h?.startDate || h?.holidayDate || "").slice(0, 10);
            const end = String(h?.endDate || h?.startDate || h?.holidayDate || "").slice(0, 10);
            if (!start || end < todayStr) return false;
            if (start === end) {
              const d = new Date(`${start}T00:00:00`);
              if (!Number.isNaN(d.getTime()) && d.getDay() === 0) return false;
            }
            return true;
          })
          .sort((a, b) =>
            String(a?.startDate || a?.holidayDate || "").localeCompare(String(b?.startDate || b?.holidayDate || ""))
          );
        setUpcomingHolidays(filtered);
      })
      .catch(() => {
        if (!controller.signal.aborted) setUpcomingHolidays([]);
      })
      .finally(() => {
        if (!controller.signal.aborted) setHolidaysLoading(false);
      });

    return () => controller.abort();
  }, [selectedCampus?.id, selectedCampus?.campusId, selectedAcademicYear?.id, selectedAcademicYear?.academicYearId]);

  const assignedVeh = dashboardData?.assignedVehicle || dashboardData?.assignment || {};
  const assignedRoute = dashboardData?.route || dashboardData?.assignment || {};
  const assignedAtt = dashboardData?.attendant || dashboardData?.assignment || {};

  const busNumber = assignedVeh.vehicleNumber || driverProfile?.assignedVehicle || "AP39AU2653";
  const vehicleModel = assignedVeh.vehicleType || driverProfile?.vehicleModel || "Ashok Leyland 45-Seater";
  const vehicleReg = assignedVeh.registrationNumber || busNumber || "AP39AU2653";
  const routeName = assignedRoute.routeName || routeInfo?.routeName || driverProfile?.assignedRoute || "32 Habsiguda";
  const routeCode = assignedRoute.routeCode || routeInfo?.routeCode || "HABSIGUDA_1";
  const routeDistance = routeInfo?.DistanceKm || routeInfo?.distanceKm || "21.0";
  const attendantName = assignedAtt.attendantName || driverProfile?.assignedAttendant || "Ramesh K";
  const shiftName = dashboardData?.shift || dashboardData?.assignment?.shift || driverProfile?.shift || "Morning";

  const totalAssignedStudents =
    dashboardData?.assignedStudents ??
    dashboardData?.assignment?.assignedStudents ??
    studentsList.length ??
    2;

  const pickedUpCount = studentsList.filter((s) => s.status === "Picked Up" || s.status === "Boarded").length;
  const pendingCount = Math.max(0, totalAssignedStudents - pickedUpCount);

  const morningTripObj = tripsData?.morningTrip;
  const eveningTripObj = tripsData?.eveningTrip;

  const morningTripStatus = activeTripState?.morningTripStatus || morningTripObj?.status || "Scheduled";
  const eveningTripStatus = activeTripState?.eveningTripStatus || eveningTripObj?.status || "Scheduled";

  const isAllTripsCompleted = morningTripStatus === "Completed" && eveningTripStatus === "Completed";
  const isTripInProgress = morningTripStatus === "In Progress" || eveningTripStatus === "In Progress";

  const morningTripTime = dashboardData?.morningTripTime || dashboardData?.assignment?.morningTripTime || "07:35 AM";
  const eveningTripTime = dashboardData?.eveningTripTime || dashboardData?.assignment?.eveningTripTime || "04:45 PM";

  if (isLoading) {
    return (
      <div className="dp-page-container">
        <div className="dp-page-header">
          <div className="dp-header-main">
            <Skeleton style={{ width: 180, height: 24, borderRadius: 6 }} />
            <Skeleton style={{ width: 220, height: 14, borderRadius: 4, marginTop: 6 }} />
          </div>
          <div className="dp-header-actions">
            <Skeleton style={{ width: 130, height: 36, borderRadius: 8 }} />
            <Skeleton style={{ width: 145, height: 36, borderRadius: 8 }} />
          </div>
        </div>
        <div className="dp-driver-hero-card">
          <Skeleton style={{ width: 48, height: 48, borderRadius: "50%", flexShrink: 0 }} />
          <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 8 }}>
            <Skeleton style={{ width: "45%", height: 18, borderRadius: 6 }} />
            <Skeleton style={{ width: "65%", height: 13, borderRadius: 4 }} />
          </div>
        </div>
        <div className="dp-stat-grid-8">
          {Array.from({ length: 8 }).map((_, idx) => (
            <div key={idx} className="dp-stat-card" aria-hidden="true">
              <Skeleton style={{ width: 34, height: 34, borderRadius: 9, flexShrink: 0 }} />
              <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 6 }}>
                <Skeleton style={{ width: "60%", height: 10, borderRadius: 4 }} />
                <Skeleton style={{ width: "80%", height: 15, borderRadius: 4 }} />
                <Skeleton style={{ width: "50%", height: 10, borderRadius: 4 }} />
              </div>
            </div>
          ))}
        </div>
        <div className="dp-dashboard-dual-grid">
          {Array.from({ length: 2 }).map((_, idx) => (
            <div key={idx} className="dp-card" aria-hidden="true">
              <div className="dp-card-head">
                <Skeleton style={{ width: 170, height: 16, borderRadius: 4 }} />
              </div>
              <div className="dp-card-body" style={{ padding: 16, display: "flex", flexDirection: "column", gap: 10 }}>
                <Skeleton style={{ width: "100%", height: 120, borderRadius: 10 }} />
                <Skeleton style={{ width: "100%", height: 38, borderRadius: 8 }} />
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="dp-page-container">
        <div className="dp-page-header">
          <div className="dp-header-main">
            <h1 className="dp-page-title text-red-500">Error Loading Data</h1>
            <p className="dp-page-subtitle">{error}</p>
          </div>
        </div>
      </div>
    );
  }

  const toTitleCase = (str) => {
    if (!str || typeof str !== "string") return "";
    return str.replace(/\b\w/g, (c) => c.toUpperCase());
  };

  const DEFAULT_ROUTE_STOPS = [
    { id: 1, stopName: "Tarnaka Metro", landmark: "Metro Pillar 1042 / St. Ann's", pickupTime: "07:35 AM", dropTime: "04:35 PM", studentCount: 1, stopOrder: 1 },
    { id: 2, stopName: "Habsiguda Crossroads", landmark: "Opp. Indian Oil Petrol Pump", pickupTime: "07:50 AM", dropTime: "04:20 PM", studentCount: 1, stopOrder: 2 },
    { id: 3, stopName: "Nacharam IDA", landmark: "Industrial Area Entrance", pickupTime: "08:05 AM", dropTime: "04:05 PM", studentCount: 0, stopOrder: 3 },
    { id: 4, stopName: "Campus Main Gate", landmark: "College Arrival Bay", pickupTime: "08:25 AM", dropTime: "03:45 PM", studentCount: 0, stopOrder: 4 },
  ];

  const rawStops = (routeInfo?.stops && routeInfo.stops.length > 0)
    ? routeInfo.stops
    : (routeInfo?.pickupPoints && routeInfo.pickupPoints.length > 0)
    ? routeInfo.pickupPoints
    : (dashboardData?.routeDetails?.stops && dashboardData.routeDetails.stops.length > 0)
    ? dashboardData.routeDetails.stops
    : DEFAULT_ROUTE_STOPS;

  const stopsList = rawStops.map((s, idx) => ({
    id: s.pickupPointId || s.id || idx + 1,
    name: toTitleCase(s.stopName || s.name || `Stop ${idx + 1}`),
    pickupTime: formatTime12Hour(s.pickupTime) || "07:35 AM",
    studentCount: s.studentCount != null ? Number(s.studentCount) : 0,
    status: isAllTripsCompleted ? "Completed" : (s.status || "Scheduled"),
    stopNumber: s.stopOrder || s.sequenceNo || idx + 1,
  }));

  const todaySchedule = [
    {
      id: "m-trip-1",
      time: morningTripObj?.time || `${formatTime12Hour(morningTripTime)} - 08:30 AM`,
      title: "Morning Pickup Operation",
      route: routeName,
      stops: `${stopsList.length || 2} Stops`,
      students: totalAssignedStudents,
      status: morningTripStatus,
      statusTone: morningTripStatus === "Completed" ? "success" : morningTripStatus === "In Progress" ? "warning" : "primary",
    },
    {
      id: "e-trip-2",
      time: eveningTripObj?.time || `${formatTime12Hour(eveningTripTime)} - 05:30 PM`,
      title: "Evening Drop Operation",
      route: routeName,
      stops: `${stopsList.length || 2} Stops`,
      students: totalAssignedStudents,
      status: eveningTripStatus,
      statusTone: eveningTripStatus === "Completed" ? "success" : eveningTripStatus === "In Progress" ? "warning" : "primary",
    },
  ];

  return (
    <div className="dp-page-container">
      {/* Page Header */}
      <div className="dp-page-header">
        <div className="dp-header-main">
          <h1 className="dp-page-title">Driver Dashboard</h1>
          <p className="dp-page-subtitle">Safe Students, Smooth Journeys</p>
        </div>
        <div className="dp-header-actions">
          <button type="button" className="dp-btn dp-btn-outline" onClick={() => onNavigateTab("route")}>
            <RouteIcon size={16} /> View Route Map
          </button>
          <button type="button" className="dp-btn dp-btn-primary" onClick={() => onNavigateTab("trips")}>
            <Play size={16} /> Trips Management
          </button>
        </div>
      </div>

      {/* Driver Welcome Hero Strip */}
      <div className="dp-driver-hero-card">
        <div className="dp-hero-avatar">{driverProfile?.initials || "PR"}</div>
        <div className="dp-hero-text">
          <div className="dp-hero-greeting">
            <h3>Welcome back, {driverProfile?.name || "Driver"}!</h3>
            <span className="dp-hero-role-tag">
              {driverProfile?.role || "Bus Driver"} • {driverProfile?.employeeId || "MNT0030"}
            </span>
          </div>
          <p className="dp-hero-desc">
            You are assigned to <strong>{busNumber}</strong> ({vehicleModel}) on <strong>{routeName}</strong> today.
          </p>
        </div>
        <div className="dp-hero-stats">
          <div className="dp-hs-item">
            <small>Attendant</small>
            <strong>{attendantName}</strong>
          </div>
          <div className="dp-hs-item">
            <small>Shift</small>
            <strong>{shiftName}</strong>
          </div>
        </div>
      </div>

      {/* 8 KPI Cards Grid */}
      <div className="dp-stat-grid-8">
        <DriverStatCard
          icon={RouteIcon}
          title="Today's Route"
          value={routeName}
          subtitle={`Code: ${routeCode} • ${routeDistance} km`}
          tone="primary"
          onClick={() => onNavigateTab("route")}
        />
        <DriverStatCard
          icon={Bus}
          title="Bus Number"
          value={busNumber}
          subtitle={`Registration: ${vehicleReg}`}
          tone="blue"
          onClick={() => onNavigateTab("profile")}
        />
        <DriverStatCard
          icon={Truck}
          title="Assigned Vehicle"
          value={vehicleModel}
          subtitle={`${assignedVeh.capacity || 45}-Seater • Commercial Fleet`}
          tone="purple"
          onClick={() => onNavigateTab("profile")}
        />
        <DriverStatCard
          icon={Users}
          title="Students Assigned"
          value={`${totalAssignedStudents}`}
          subtitle={`${pickedUpCount} Picked Up • ${pendingCount} Pending`}
          tone="success"
          onClick={() => onNavigateTab("students")}
        />
        <DriverStatCard
          icon={Sun}
          title="Morning Trip"
          value={morningTripStatus}
          subtitle={morningTripObj?.time || formatTime12Hour(morningTripTime)}
          tone={morningTripStatus === "Completed" ? "success" : morningTripStatus === "In Progress" ? "warning" : "primary"}
          badge={morningTripStatus === "In Progress" ? "Live" : undefined}
          onClick={() => onNavigateTab("trips")}
        />
        <DriverStatCard
          icon={Moon}
          title="Evening Trip"
          value={eveningTripStatus}
          subtitle={eveningTripObj?.time || formatTime12Hour(eveningTripTime)}
          tone={eveningTripStatus === "Completed" ? "success" : eveningTripStatus === "In Progress" ? "warning" : "purple"}
          badge={eveningTripStatus === "In Progress" ? "Live" : undefined}
          onClick={() => onNavigateTab("trips")}
        />
        <DriverStatCard
          icon={Navigation}
          title="GPS Status"
          value={isAllTripsCompleted ? "Standby" : isTripInProgress ? "Active" : "Online"}
          subtitle={isAllTripsCompleted ? "Parked • Campus Depot" : "Active • Telemetry Synced"}
          tone={isAllTripsCompleted ? "primary" : "success"}
          badge={isTripInProgress ? "Live" : undefined}
          onClick={() => onNavigateTab("gps")}
        />
        <DriverStatCard
          icon={AlertTriangle}
          title="Active Alerts"
          value="0"
          subtitle="Route clear & on schedule"
          tone="primary"
        />
      </div>

      {/* 2-Column Section: Today's Schedule & Upcoming Stops */}
      <div className="dp-dashboard-dual-grid">
        {/* Today's Schedule */}
        <div className="dp-card">
          <div className="dp-card-head">
            <div className="dp-flex-col">
              <h3>Today's Schedule</h3>
              <p>Daily planned run timings and stops</p>
            </div>
            <span className="dp-date-badge">
              <Calendar size={13} /> Today
            </span>
          </div>
          <div className="dp-card-body p-0">
            <div className="dp-schedule-list">
              {todaySchedule.map((item) => (
                <div key={item.id} className="dp-schedule-item">
                  <div className="dp-sched-time">
                    <Clock size={15} />
                    <span>{item.time}</span>
                  </div>
                  <div className="dp-sched-info">
                    <h4>{item.title}</h4>
                    <p>
                      {item.route} • {item.stops} {item.students > 0 && `• ${item.students} Students`}
                    </p>
                  </div>
                  <div className="dp-sched-status">
                    <DriverStatusBadge status={item.status} tone={item.statusTone} />
                  </div>
                </div>
              ))}
            </div>
          </div>
          <div className="dp-card-footer">
            <button type="button" className="dp-link-btn" onClick={() => onNavigateTab("trips")}>
              Open Trip Operation Deck <ChevronRight size={14} />
            </button>
          </div>
        </div>

        {/* Upcoming Stops Progress */}
        <div className="dp-card">
          <div className="dp-card-head">
            <div className="dp-flex-col">
              <h3>Upcoming Stops & Route Flow</h3>
              <p>Real-time progress for {routeName}</p>
            </div>
            <button type="button" className="dp-link-btn" onClick={() => onNavigateTab("route")}>
              Full Route Details
            </button>
          </div>
          <div className="dp-card-body dp-stops-body">
            <div className="dp-stops-timeline">
              {stopsList.length > 0 ? (
                stopsList.map((stop, idx) => (
                  <div
                    key={stop.id || idx}
                    className={`dp-timeline-step ${
                      stop.status === "Completed"
                        ? "is-completed"
                        : stop.status === "In Progress"
                        ? "is-current"
                        : "is-upcoming"
                    }`}
                  >
                    <div className="dp-step-marker">
                      {stop.status === "Completed" ? (
                        <CheckCircle2 size={16} />
                      ) : (
                        <span>{stop.stopNumber || idx + 1}</span>
                      )}
                    </div>
                    <div className="dp-step-body">
                      <div className="dp-step-top">
                        <strong>{stop.name}</strong>
                        <span className="dp-step-time">{stop.pickupTime}</span>
                      </div>
                      <div className="dp-step-bottom">
                        <span className="dp-step-students">
                          <Users size={12} /> {stop.studentCount} {stop.studentCount === 1 ? "Student" : "Students"}
                        </span>
                        <DriverStatusBadge status={stop.status} />
                      </div>
                    </div>
                  </div>
                ))
              ) : (
                <div className="text-center text-gray-500 py-4">
                  <p>No stops available.</p>
                </div>
              )}
            </div>
          </div>
          <div className="dp-card-footer">
            <button type="button" className="dp-link-btn" onClick={() => onNavigateTab("students")}>
              Manage Student Pickup List <ChevronRight size={14} />
            </button>
          </div>
        </div>
      </div>

      {/* 2-Column Section: My Attendance & Upcoming Holidays */}
      <div className="dp-dashboard-dual-grid">
        {/* My Attendance Card */}
        <div
          className="dp-card dp-card-interactive"
          role="button"
          tabIndex={0}
          onClick={() => onNavigateTab("attendance")}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              onNavigateTab("attendance");
            }
          }}
        >
          <div className="dp-card-head">
            <div className="dp-flex-col">
              <h3>My Attendance ({attendanceSummary.monthLabel})</h3>
            </div>
          </div>
          <div className="dp-card-body p-0">
            {attendanceLoading ? (
              <div style={{ padding: 16, display: "flex", flexDirection: "column", gap: 12 }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 24 }}>
                  <Skeleton style={{ width: 124, height: 124, borderRadius: "50%" }} />
                  <div style={{ display: "flex", flexDirection: "column", gap: 8, width: 140 }}>
                    <Skeleton style={{ width: "100%", height: 12, borderRadius: 4 }} />
                    <Skeleton style={{ width: "85%", height: 12, borderRadius: 4 }} />
                    <Skeleton style={{ width: "90%", height: 12, borderRadius: 4 }} />
                    <Skeleton style={{ width: "80%", height: 12, borderRadius: 4 }} />
                  </div>
                </div>
                <Skeleton style={{ width: "100%", height: 48, borderRadius: 10 }} />
              </div>
            ) : (
              <div className="dp-attendance-overview">
                {(() => {
                  const totalSeg =
                    attendanceSummary.presentDays +
                    attendanceSummary.leaves +
                    attendanceSummary.holidays +
                    attendanceSummary.absentDays;
                  const r = 46;
                  const c = 2 * Math.PI * r;
                  const pLen = totalSeg > 0 ? (attendanceSummary.presentDays / totalSeg) * c : 0;
                  const lLen = totalSeg > 0 ? (attendanceSummary.leaves / totalSeg) * c : 0;
                  const hLen = totalSeg > 0 ? (attendanceSummary.holidays / totalSeg) * c : 0;
                  const aLen = totalSeg > 0 ? (attendanceSummary.absentDays / totalSeg) * c : 0;
                  const fmtDays = (n) => `${n} ${n === 1 ? "Day" : "Days"}`;

                  return (
                    <>
                      <div className="dp-attendance-donut-row">
                        <div className="dp-attendance-donut">
                          <svg viewBox="0 0 120 120" width="126" height="126">
                            <circle cx="60" cy="60" r={r} fill="none" stroke="var(--dp-border)" strokeWidth="14" />
                            {totalSeg > 0 && (
                              <>
                                <circle
                                  cx="60" cy="60" r={r} fill="none" stroke="#16a34a" strokeWidth="14"
                                  strokeDasharray={`${pLen} ${c - pLen}`}
                                  transform="rotate(-90 60 60)"
                                />
                                <circle
                                  cx="60" cy="60" r={r} fill="none" stroke="#f59e0b" strokeWidth="14"
                                  strokeDasharray={`${lLen} ${c - lLen}`}
                                  strokeDashoffset={-pLen}
                                  transform="rotate(-90 60 60)"
                                />
                                <circle
                                  cx="60" cy="60" r={r} fill="none" stroke="#94a3b8" strokeWidth="14"
                                  strokeDasharray={`${hLen} ${c - hLen}`}
                                  strokeDashoffset={-(pLen + lLen)}
                                  transform="rotate(-90 60 60)"
                                />
                                <circle
                                  cx="60" cy="60" r={r} fill="none" stroke="#ef4444" strokeWidth="14"
                                  strokeDasharray={`${aLen} ${c - aLen}`}
                                  strokeDashoffset={-(pLen + lLen + hLen)}
                                  transform="rotate(-90 60 60)"
                                />
                              </>
                            )}
                          </svg>
                          <div className="dp-attendance-donut-center">
                            <strong>{attendanceSummary.rate}%</strong>
                            <span>ATTENDANCE</span>
                          </div>
                        </div>

                        <div className="dp-attendance-legend">
                          <div className="dp-attendance-legend-row">
                            <span className="dp-attendance-legend-label">
                              <span className="dp-attendance-dot" style={{ background: "#16a34a" }} /> Present ({fmtDays(attendanceSummary.presentDays)})
                            </span>
                          </div>
                          <div className="dp-attendance-legend-row">
                            <span className="dp-attendance-legend-label">
                              <span className="dp-attendance-dot" style={{ background: "#f59e0b" }} /> Leave ({fmtDays(attendanceSummary.leaves)})
                            </span>
                          </div>
                          <div className="dp-attendance-legend-row">
                            <span className="dp-attendance-legend-label">
                              <span className="dp-attendance-dot" style={{ background: "#94a3b8" }} /> Holidays ({fmtDays(attendanceSummary.holidays)})
                            </span>
                          </div>
                          <div className="dp-attendance-legend-row">
                            <span className="dp-attendance-legend-label">
                              <span className="dp-attendance-dot" style={{ background: "#ef4444" }} /> Absent ({fmtDays(attendanceSummary.absentDays)})
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="dp-attendance-pills">
                        <div className="dp-attendance-pill" onClick={() => onNavigateTab("attendance")}>
                          <span>Working</span>
                          <strong>{fmtDays(attendanceSummary.workingDays)}</strong>
                        </div>
                        <div className="dp-attendance-pill" onClick={() => onNavigateTab("attendance")}>
                          <span>Present</span>
                          <strong style={{ color: "#16a34a" }}>{fmtDays(attendanceSummary.presentDays)}</strong>
                        </div>
                        <div className="dp-attendance-pill" onClick={() => onNavigateTab("attendance")}>
                          <span>Leave</span>
                          <strong style={{ color: "#f59e0b" }}>{fmtDays(attendanceSummary.leaves)}</strong>
                        </div>
                        <div className="dp-attendance-pill" onClick={() => onNavigateTab("attendance")}>
                          <span>Holidays</span>
                          <strong>{fmtDays(attendanceSummary.holidays)}</strong>
                        </div>
                        <div className="dp-attendance-pill" onClick={() => onNavigateTab("attendance")}>
                          <span>Balance</span>
                          <strong style={{ color: "#7c3aed" }}>{fmtDays(attendanceSummary.leaveBalance)}</strong>
                        </div>
                      </div>
                    </>
                  );
                })()}
              </div>
            )}
          </div>
        </div>

        {/* Upcoming Holidays Card */}
        <div
          className="dp-card dp-card-interactive"
          role="button"
          tabIndex={0}
          onClick={() => onNavigateTab("holidays")}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              onNavigateTab("holidays");
            }
          }}
        >
          <div className="dp-card-head">
            <div className="dp-flex-col">
              <h3>Upcoming Holidays ({holidaysLoading ? "..." : upcomingHolidays.length})</h3>
              <p>Scheduled non-Sunday institutional holidays</p>
            </div>
          </div>
          <div className="dp-card-body p-0">
            {holidaysLoading ? (
              <div style={{ padding: 14, display: "flex", flexDirection: "column", gap: 10 }}>
                {Array.from({ length: 4 }).map((_, idx) => (
                  <div key={idx} className="dp-holiday-row" aria-hidden="true">
                    <div className="dp-holiday-row-left" style={{ flex: 1 }}>
                      <Skeleton style={{ width: 30, height: 30, borderRadius: 8 }} />
                      <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 5 }}>
                        <Skeleton style={{ width: "55%", height: 12, borderRadius: 4 }} />
                        <Skeleton style={{ width: "70%", height: 10, borderRadius: 4 }} />
                      </div>
                    </div>
                    <Skeleton style={{ width: 58, height: 24, borderRadius: 8 }} />
                  </div>
                ))}
              </div>
            ) : upcomingHolidays.length > 0 ? (
              <div className="dp-holiday-scroll">
                {upcomingHolidays.map((holiday, idx) => {
                  const start = String(holiday.startDate || holiday.holidayDate || "").slice(0, 10);
                  const end = String(holiday.endDate || start).slice(0, 10);
                  const startDateObj = new Date(`${start}T00:00:00`);
                  const endDateObj = new Date(`${end}T00:00:00`);
                  const todayObj = new Date();
                  todayObj.setHours(0, 0, 0, 0);
                  const diffDays = Number.isNaN(startDateObj.getTime())
                    ? null
                    : Math.round((startDateObj.getTime() - todayObj.getTime()) / (1000 * 60 * 60 * 24));
                  const spanDays =
                    !Number.isNaN(startDateObj.getTime()) && !Number.isNaN(endDateObj.getTime())
                      ? Math.max(1, Math.round((endDateObj.getTime() - startDateObj.getTime()) / (1000 * 60 * 60 * 24)) + 1)
                      : 1;
                  const formattedStart = Number.isNaN(startDateObj.getTime())
                    ? start
                    : startDateObj.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
                  const weekday = Number.isNaN(startDateObj.getTime())
                    ? ""
                    : startDateObj.toLocaleDateString("en-IN", { weekday: "short" });

                  return (
                    <div key={holiday.id ?? `${start}-${idx}`} className="dp-holiday-row">
                      <div className="dp-holiday-row-left">
                        <div className="dp-holiday-icon-box">
                          <Calendar size={15} />
                        </div>
                        <div className="dp-holiday-copy">
                          <div className="dp-holiday-title-row">
                            <strong>{holiday.holidayName || holiday.name || "Holiday"}</strong>
                            {holiday.holidayType && (
                              <span className="dp-holiday-type-pill">{holiday.holidayType}</span>
                            )}
                          </div>
                          <span className="dp-holiday-date-sub">
                            {formattedStart}{weekday ? ` • ${weekday}` : ""} • {spanDays} {spanDays === 1 ? "Day" : "Days"}
                          </span>
                        </div>
                      </div>
                      <span className="dp-holiday-days-badge">
                        {diffDays === 0 ? "Today" : diffDays === 1 ? "Tomorrow" : diffDays > 0 ? `In ${diffDays} Days` : "Ongoing"}
                      </span>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div style={{ padding: "36px 16px", textAlign: "center", color: "var(--dp-muted)", fontSize: 13 }}>
                No upcoming holidays found.
              </div>
            )}
          </div>
          <div className="dp-card-footer">
            <button type="button" className="dp-link-btn" onClick={() => onNavigateTab("holidays")}>
              View Holiday Calendar <ChevronRight size={14} />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
