import CampusBrandImage from "@/shared/components/CampusBrandImage.jsx";
import React, { useState } from "react";
import { ChevronDown } from "lucide-react";
import pirnavLogo from "@/assets/pirnav-colleges-logo.png";
import pirnavCollegeCrest from "@/assets/pirnav-college-crest.png";
import ThreeDIcon from "@/components/common/ThreeDIcon.jsx";
import { useEffectivePermissions } from "@/modules/admin/AdminRolesPermissions/useEffectivePermissions.js";

export default function DriverSidebar({ activeTab, onSelectTab, navOpen = true, onClose }) {
  const { canView, loading, permissions } = useEffectivePermissions();
  const [openNavGroups, setOpenNavGroups] = useState({});

  const menuSections = [
    {
      title: "DAILY OPERATIONS",
      items: [
        { id: "trips", label: "Today's Trips", icon: "transport", moduleKey: "transport" },
        { id: "route", label: "My Route & Stops", icon: "campus", moduleKey: "transport" },
        { id: "gps", label: "Live Navigation", icon: "campus", moduleKey: "transport" },
        { id: "students", label: "Student Manifest", icon: "students", moduleKey: "transport" },
      ],
    },
    {
      title: "MY WORKSPACE",
      items: [
        { id: "attendance", label: "My Attendance", icon: "staff-attendance", moduleKey: "staff-attendance", screenKey: "my-attendance" },
        { id: "leave", label: "Leave Management", icon: "staff-leave", moduleKey: "staff-leave-management", screenKey: "staff-leave" },
        { id: "payslips", label: "My Payslips", icon: "payroll", moduleKey: "payroll" },
        { id: "reports", label: "Trip Reports", icon: "reports-analytics", moduleKey: "reports-analytics" },
        { id: "holidays", label: "Holidays", icon: "holidays", moduleKey: "holiday-management" },
        { id: "academic-calendar", label: "Academic Calendar", icon: "timetable" },
      ],
    },
    {
      title: "CAMPUS SERVICES",
      items: [
        { id: "canteen", label: "Canteen", icon: "fee-management" },
      ],
    },
    {
      title: "ACCOUNT",
      items: [
        { id: "profile", label: "Driver Profile", icon: "staff", moduleKey: "profile" },
        { id: "settings", label: "Settings", icon: "settings", moduleKey: "settings" },
      ],
    },
  ];

  return (
    <aside className={`cms-sidebar ${navOpen ? "is-open" : ""}`}>
      <div className="cms-brand">
        <CampusBrandImage src={pirnavLogo} alt="Pirnav Colleges" className="cms-brand-logo" />
        <img className="cms-brand-crest" src={pirnavCollegeCrest} alt="Pirnav Colleges" />
      </div>

      <nav className="cms-nav" aria-label="Driver portal navigation">
        <button
          type="button"
          title={navOpen ? undefined : "Dashboard"}
          className={`cms-nav-link ${activeTab === "home" ? "is-active" : ""}`}
          style={{ marginTop: 4 }}
          onClick={() => {
            onSelectTab("home");
            if (onClose) onClose();
          }}
        >
          <span className="cms-nav-icon">
            <ThreeDIcon name="dashboard" size={20} />
          </span>
          <span className="cms-nav-label">Dashboard</span>
        </button>

        {menuSections.map((section) => {
          const visibleItems = section.items.filter((item) => {
            if (!item.moduleKey || item.moduleKey === "dashboard") return true;
            if (loading && (!Array.isArray(permissions) || permissions.length === 0)) return false;
            return canView(item.moduleKey, item.screenKey || null);
          });
          if (!visibleItems.length) return null;

          const hasActiveItem = visibleItems.some((item) => activeTab === item.id);
          const isGroupOpen =
            openNavGroups[section.title] !== undefined ? openNavGroups[section.title] : hasActiveItem;

          return (
            <div key={section.title}>
              <button
                type="button"
                className={`cms-nav-group ${isGroupOpen ? "is-open" : ""}`}
                aria-expanded={isGroupOpen}
                onClick={() =>
                  setOpenNavGroups((prev) => ({ ...prev, [section.title]: !isGroupOpen }))
                }
              >
                <span>{section.title}</span>
                <ChevronDown size={13} className="cms-nav-group-chevron" />
              </button>
              <div className={`cms-nav-group-panel ${isGroupOpen ? "is-open" : ""}`}>
                <div className="cms-nav-group-panel-inner">
                  {visibleItems.map((item) => {
                    const isActive = activeTab === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        title={navOpen ? undefined : item.label}
                        className={`cms-nav-link ${isActive ? "is-active" : ""}`}
                        onClick={() => {
                          onSelectTab(item.id);
                          if (onClose) onClose();
                        }}
                      >
                        <span className="cms-nav-icon">
                          <ThreeDIcon name={item.icon} size={20} />
                        </span>
                        <span className="cms-nav-label">{item.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          );
        })}
      </nav>
    </aside>
  );
}
