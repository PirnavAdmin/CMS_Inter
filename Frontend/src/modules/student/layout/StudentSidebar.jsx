import React, { useState } from "react";
import CampusBrandImage from "@/shared/components/CampusBrandImage.jsx";
import { NavLink, useLocation } from "react-router-dom";
import logo from "@/assets/pirnav-colleges-logo.png";
import dashboardIcon from "@/assets/sidebar-3d/dashboard.png";
import profileIcon from "@/assets/dashboard-3d/total-students.png";
import timetableIcon from "@/assets/sidebar-3d/timetable.png";
import subjectsIcon from "@/assets/sidebar-3d/subjects.png";
import attendanceIcon from "@/assets/dashboard-3d/mark-attendance.png";
import examinationIcon from "@/assets/dashboard-3d/create-exam.png";
import resultsIcon from "@/assets/sidebar-3d/results.png";
import feeIcon from "@/assets/sidebar-3d/fee-management.png";
import certificateIcon from "@/assets/sidebar-3d/certificates.png";
import holidayIcon from "@/assets/sidebar-3d/holiday-management.svg";
import transportIcon from "../assets/transport-3d.svg";
import hostelIcon from "../assets/hostel-3d.svg";
import settingsIcon from "@/assets/sidebar-3d/board-academic-year.png";
import { UtensilsCrossed, ChevronDown } from "lucide-react";
import { useStudentProfile } from "../context/StudentProfileContext.jsx";
import { useEffectivePermissions } from "@/modules/admin/AdminRolesPermissions/useEffectivePermissions.js";

// Shared by the Student sidebar and its navbar search.
export const studentMenuGroups = [
  ["OVERVIEW", [["Dashboard", "", dashboardIcon, "dashboard"]]],
  ["ACADEMICS", [
    ["My Profile", "profile", profileIcon, "profile"],
    ["My Timetable", "timetable", timetableIcon, "timetable"],
    ["Academic Calendar", "academic-calendar", timetableIcon, "academic-calendar"],
    ["My Syllabus", "syllabus", subjectsIcon, "syllabus"],
    ["My Attendance", "attendance", attendanceIcon, "attendance"],
    ["Examinations", "examinations", examinationIcon, "examinations"],
    ["Question Papers", "question-papers", examinationIcon, "examinations"],
    ["Results", "results", resultsIcon, "results"],
  ]],
  ["FINANCE", [["Fees", "fees", feeIcon, "fee-management"]]],
  ["STUDENT SERVICES", [
    ["Transport", "transport", transportIcon, "transport"],
    ["Hostel", "hostel", hostelIcon, "hostel-management"],
    ["Canteen", "canteen", UtensilsCrossed, "canteen-ordering"],
    ["Certificates", "certificates", certificateIcon, "certificates"],
  ]],
  ["INFORMATION", [
    ["Holidays", "holidays", holidayIcon, "holiday-management"],
  ]],
  ["ADMINISTRATION", [
    ["Settings", "settings", settingsIcon, "settings"],
  ]],
];

export default function StudentSidebar({ open, collapsed, mobile, onClose, onResizePointerDown, onResizePointerMove, onResizePointerUp, onResizePointerCancel }) {
  const { facilityAccess = { loading: true, type: null } } = useStudentProfile() || {};
  const { canView, permissions, loading } = useEffectivePermissions();
  const { pathname } = useLocation();
  const [openGroups, setOpenGroups] = useState({});

  return (
    <aside id="sp-student-sidebar" className={`sp-sidebar ${open ? "is-open" : ""}`} inert={mobile && !open ? true : undefined}>
      <div className="sp-brand">
        <CampusBrandImage src={logo} alt="Pirnav Colleges"  />
      </div>
      <nav aria-label="Student Portal pages">
        {(() => {
          const dashboardEntry = studentMenuGroups.flatMap(([, links]) => links).find(([, path]) => path === "");
          if (!dashboardEntry) return null;
          const [label, , icon] = dashboardEntry;
          return (
            <NavLink
              end
              to="/student-dashboard"
              onClick={onClose}
              aria-label={label}
              title={collapsed && !mobile ? label : undefined}
              className={({ isActive }) => isActive ? "is-active" : ""}
              style={{ marginTop: 4 }}
            >
              {typeof icon === "string" ? (
                <img className="sp-nav-3d-icon" src={icon} alt="" aria-hidden="true" />
              ) : (
                <span className="sp-nav-icon-wrap" style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", width: 22, height: 22, flexShrink: 0 }}>
                  {React.createElement(icon, { size: 18, style: { strokeWidth: 2 } })}
                </span>
              )}
              <span>{label}</span>
            </NavLink>
          );
        })()}
        {studentMenuGroups.map(([heading, links]) => {
          const visibleLinks = links.filter(([label, path, icon, moduleKey]) => {
            if (path === "") return false;
            const isFacilityItem =
              path === "transport" ||
              path === "hostel" ||
              moduleKey === "transport" ||
              moduleKey === "hostel-management";

            if (isFacilityItem) {
              if (facilityAccess.loading) return false;
              const facilityAllowed =
                (facilityAccess.type === "transport" && (path === "transport" || moduleKey === "transport")) ||
                (facilityAccess.type === "hostel" && (path === "hostel" || moduleKey === "hostel-management"));
              if (!facilityAllowed) return false;
              if (loading && (!Array.isArray(permissions) || permissions.length === 0)) return false;
              return canView(moduleKey);
            }

            if (path === "academic-calendar") return true;
            if (!moduleKey || moduleKey === "dashboard") return true;
            if (loading && (!Array.isArray(permissions) || permissions.length === 0)) return false;
            return canView(moduleKey);
          });

          if (!visibleLinks.length) return null;

          const hasActiveLink = visibleLinks.some(([, path]) => {
            const target = `/student-dashboard${path ? `/${path}` : ""}`;
            return path ? pathname.startsWith(target) : pathname === "/student-dashboard" || pathname === "/student-dashboard/";
          });
          const isGroupOpen = openGroups[heading] !== undefined ? openGroups[heading] : hasActiveLink;

          return (
            <section key={heading}>
              <button
                type="button"
                className={`sp-nav-group-btn ${isGroupOpen ? "is-open" : ""}`}
                aria-expanded={isGroupOpen}
                onClick={() => setOpenGroups((prev) => ({ ...prev, [heading]: !isGroupOpen }))}
              >
                <h2>{heading}</h2>
                <ChevronDown size={13} className="sp-nav-group-chevron" />
              </button>
              <div className={`sp-nav-group-panel ${isGroupOpen ? "is-open" : ""}`}>
                <div className="sp-nav-group-panel-inner">
              {visibleLinks.map(([label, path, icon]) => (
                <NavLink
                  key={label}
                  end={!path}
                  to={`/student-dashboard${path ? `/${path}` : ""}`}
                  onClick={onClose}
                  aria-label={label}
                  title={collapsed && !mobile ? label : undefined}
                  className={({ isActive }) => isActive ? "is-active" : ""}
                >
                  {typeof icon === "string" ? (
                    <img className="sp-nav-3d-icon" src={icon} alt="" aria-hidden="true" />
                  ) : (
                    <span className="sp-nav-icon-wrap" style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", width: 22, height: 22, flexShrink: 0 }}>
                      {React.createElement(icon, { size: 18, style: { strokeWidth: 2 } })}
                    </span>
                  )}
                  <span>{label}</span>
                </NavLink>
              ))}
                </div>
              </div>
            </section>
          );
        })}
      </nav>
      {!mobile && !collapsed ? <div
        className="sp-sidebar-resize-handle"
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize Student Portal sidebar"
        onPointerDown={onResizePointerDown}
        onPointerMove={onResizePointerMove}
        onPointerUp={onResizePointerUp}
        onPointerCancel={onResizePointerCancel}
      /> : null}
    </aside>
  );
}
