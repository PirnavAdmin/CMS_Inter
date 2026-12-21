import React, { useState } from "react";
import { NavLink, useLocation } from "react-router-dom";
import CampusBrandImage from "@/shared/components/CampusBrandImage.jsx";
import pirnavCollegesLogo from "@/assets/pirnav-colleges-logo.png";
import dashboardIcon from "@/assets/sidebar-3d/dashboard.png";
import staffIcon from "@/assets/dashboard-3d/teaching-staff.png";
import transportBusIcon from "@/assets/sidebar-3d/transport-bus.png";
import reportsAnalyticsIcon from "@/assets/sidebar-3d/reports-analytics.png";
import holidayManagementIcon from "@/assets/sidebar-3d/holiday-management.svg";
import reimbursementIcon from "@/assets/sidebar-3d/reimbursement.svg";
import managementIconsSprite from "@/assets/sidebar-3d/management-icons-sprite.png";
import generalSettingsIcon from "@/assets/sidebar-3d/general-settings.svg";
import { Route as RouteIcon, ChevronDown } from "lucide-react";
import { useTransportManager } from "../TransportManagerContext.jsx";
import { useEffectivePermissions } from "@/modules/admin/AdminRolesPermissions/useEffectivePermissions.js";

export const generatedSidebarIcons = {
  staffAttendance: { src: managementIconsSprite, position: "50% 0%" },
  staffLeave: { src: managementIconsSprite, position: "100% 0%" },
  payroll: { src: managementIconsSprite, position: "0% 100%" },
  maintenance: { src: managementIconsSprite, position: "0% 0%" },
};

export function SidebarIcon({ icon, sub = false }) {
  if (!icon) return null;
  if (typeof icon === "string") {
    return <img className={`cms-nav-3d-icon${sub ? " cms-nav-3d-icon-sub" : ""}`} src={icon} alt="" aria-hidden="true" />;
  }
  if (icon.src) {
    return (
      <span
        className={`cms-nav-3d-icon cms-nav-generated-icon${sub ? " cms-nav-3d-icon-sub" : ""}`}
        style={{ backgroundImage: `url(${icon.src})`, backgroundPosition: icon.position }}
        aria-hidden="true"
      />
    );
  }
  const IconComponent = icon;
  return <IconComponent className={`cms-nav-3d-icon${sub ? " cms-nav-3d-icon-sub" : ""}`} size={sub ? 15 : 18} aria-hidden="true" />;
}

export const NAV_GROUPS = [
  {
    label: "MAIN",
    items: [
      {
        to: "/transport-manager/overview",
        label: "Dashboard",
        icon: dashboardIcon,
        moduleKey: "dashboard",
      },
      {
        to: "/transport-manager/profile",
        label: "My Profile",
        icon: staffIcon,
        moduleKey: "profile",
      },
    ],
  },
  {
    label: "TRANSPORT OPERATIONS",
    items: [
      {
        to: "/transport-manager/setup",
        label: "Setup",
        icon: RouteIcon,
        moduleKey: "transport-manager-setup",
      },
      {
        to: "/transport-manager/operations",
        label: "Operations",
        icon: transportBusIcon,
        moduleKey: "transport-manager-operations",
      },
      {
        to: "/transport-manager/reports",
        label: "Reports",
        icon: reportsAnalyticsIcon,
        moduleKey: "reports-analytics",
      },
    ],
  },
  {
    label: "HR & FINANCE",
    items: [
      {
        to: "/transport-manager/my-attendance",
        label: "My Attendance",
        icon: generatedSidebarIcons.staffAttendance,
        moduleKey: "staff-attendance",
      },
      {
        to: "/transport-manager/leave",
        label: "Staff Leave",
        icon: generatedSidebarIcons.staffLeave,
        moduleKey: "staff-leave-management",
      },
      {
        to: "/transport-manager/payslips",
        label: "Salary & Payslips",
        icon: generatedSidebarIcons.payroll,
        moduleKey: "payroll",
      },
      {
        to: "/transport-manager/reimbursements",
        label: "Reimbursements",
        icon: reimbursementIcon,
        moduleKey: "reimbursement",
      },
      {
        to: "/transport-manager/holidays",
        label: "Holidays",
        icon: holidayManagementIcon,
        moduleKey: "holiday-management",
      },
      {
        to: "/transport-manager/academic-calendar",
        label: "Academic Calendar",
        icon: holidayManagementIcon,
      },
    ],
  },
  {
    label: "ADMINISTRATION",
    items: [
      {
        to: "/transport-manager/settings",
        label: "Settings",
        icon: generalSettingsIcon,
        moduleKey: "settings",
      },
    ],
  },
];

export default function TransportManagerSidebar() {
  const [openNavGroups, setOpenNavGroups] = useState({});
  const { sidebarOpen, sidebarCollapsed, closeSidebar } = useTransportManager();
  const { canView, loading, permissions } = useEffectivePermissions();
  const location = useLocation();

  const visibleGroups = NAV_GROUPS.map((group) => ({
    ...group,
    items: group.items.filter((item) => {
      if (!item.moduleKey || item.moduleKey === "dashboard") return true;
      if (loading && (!Array.isArray(permissions) || permissions.length === 0)) return false;
      return canView(item.moduleKey);
    }),
  })).filter((group) => group.items.length > 0);

  return (
    <>
      <aside
        className={`cms-sidebar tm-sidebar ${sidebarOpen ? "open is-open" : ""} ${
          sidebarCollapsed ? "collapsed is-collapsed" : ""
        }`}
      >
        {/* Brand Header — In collapsed mode shows only crest icon matching Image 2 */}
        <div className="cms-brand">
          <CampusBrandImage className="cms-brand-logo" src={pirnavCollegesLogo} alt="Pirnav Colleges" />
          <span className="tm-sidebar-tooltip">Pirnav Colleges</span>
        </div>

        {/* Navigation List */}
        <nav className="cms-nav">
          {(() => {
            const dashboardItem = visibleGroups.flatMap((g) => g.items).find((item) => item.to === "/transport-manager/overview");
            if (!dashboardItem) return null;
            const isActive = location.pathname === "/transport-manager" || location.pathname === "/transport-manager/overview";
            return (
              <NavLink
                to={dashboardItem.to}
                onClick={() => {
                  if (window.innerWidth <= 1024) closeSidebar();
                }}
                className={`cms-nav-link ${isActive ? "is-active" : ""}`}
                style={{ marginTop: 4 }}
              >
                <SidebarIcon icon={dashboardItem.icon} />
                <span className="cms-nav-label">{dashboardItem.label}</span>
                <span className="tm-sidebar-tooltip">{dashboardItem.label}</span>
              </NavLink>
            );
          })()}
          {visibleGroups.map((group) => {
            const groupItems = group.items.filter((item) => item.to !== "/transport-manager/overview");
            if (!groupItems.length) return null;
            const hasActiveItem = groupItems.some((item) =>
              item.to === "/transport-manager/overview"
                ? location.pathname === "/transport-manager" || location.pathname === "/transport-manager/overview"
                : location.pathname.startsWith(item.to)
            );
            const isGroupOpen = openNavGroups[group.label] !== undefined ? openNavGroups[group.label] : hasActiveItem;
            return (
            <div key={group.label} className="cms-nav-group-wrap">
              <button
                type="button"
                className={`cms-nav-group ${isGroupOpen ? "is-open" : ""}`}
                aria-expanded={isGroupOpen}
                onClick={() => setOpenNavGroups((prev) => ({ ...prev, [group.label]: !isGroupOpen }))}
              >
                <span>{group.label}</span>
                <ChevronDown size={13} className="cms-nav-group-chevron" />
              </button>
              <div className={`cms-nav-group-panel ${isGroupOpen ? "is-open" : ""}`}>
                <div className="cms-nav-group-panel-inner">
              {groupItems.map((item) => {
                const isActive =
                  item.to === "/transport-manager/overview"
                    ? location.pathname === "/transport-manager" ||
                      location.pathname === "/transport-manager/overview"
                    : location.pathname.startsWith(item.to);

                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    onClick={() => {
                      if (window.innerWidth <= 1024) closeSidebar();
                    }}
                    className={`cms-nav-link ${isActive ? "is-active" : ""}`}
                  >
                    <SidebarIcon icon={item.icon} />
                    <span className="cms-nav-label">{item.label}</span>
                    <span className="tm-sidebar-tooltip">{item.label}</span>
                  </NavLink>
                );
              })}
                </div>
              </div>
            </div>
            );
          })}
        </nav>

      </aside>
    </>
  );
}
