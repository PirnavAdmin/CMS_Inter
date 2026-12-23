import React from "react";
import { Outlet } from "react-router-dom";
import DashboardLayout, { adminIconAssets, generatedSidebarIcons } from "@/shared/layouts/DashboardLayout/DashboardLayout.jsx";
import "../NonTeachingDashboard.css";

const nonTeachingMenu = [
  {
    section: "STAFF OVERVIEW",
    items: [
      { to: "/non-teaching-dashboard", label: "Dashboard", icon: adminIconAssets.dashboard, moduleKey: "dashboard" },
      { to: "/non-teaching-dashboard/profile", label: "My Profile", icon: adminIconAssets.profile, moduleKey: "profile", selfService: true },
    ],
  },
  {
    section: "MY WORKPLACE",
    items: [
      { to: "/non-teaching-dashboard/attendance", label: "My Attendance", icon: adminIconAssets.attendanceImpact, moduleKey: "staff-attendance", screenKey: "my-attendance", selfService: true },
      { to: "/non-teaching-dashboard/leave", label: "Leave Management", icon: generatedSidebarIcons.staffLeave, moduleKey: "staff-leave-management", screenKey: "staff-leave", selfService: true },
      { to: "/non-teaching-dashboard/tasks", label: "My Tasks", icon: generatedSidebarIcons.department, moduleKey: "dashboard", selfService: true },
      { to: "/non-teaching-dashboard/payslip", label: "Salary & Payslips", icon: generatedSidebarIcons.payroll, moduleKey: "payroll", selfService: true },
      { to: "/non-teaching-dashboard/canteen/wallet", label: "Canteen Wallet", icon: adminIconAssets.feeManagement, moduleKey: "dashboard", selfService: true },
      { to: "/non-teaching-dashboard/academic-calendar", label: "Academic Calendar", icon: generatedSidebarIcons.timetable, moduleKey: "academic-calendar", selfService: true },
      { to: "/non-teaching-dashboard/announcements", label: "Announcements", icon: adminIconAssets.financialReports, moduleKey: "reports-analytics" },
    ],
  },
  {
    section: "OPERATIONS & HELP",
    items: [
      { to: "/non-teaching-dashboard/enquiries", label: "Front Desk & Enquiries", icon: generatedSidebarIcons.admission, moduleKey: "enquiry-management" },
      { to: "/non-teaching-dashboard/department", label: "Department Portal", icon: generatedSidebarIcons.admission, moduleKey: "department-designation" },
      { to: "/non-teaching-dashboard/support", label: "Help & Support", icon: adminIconAssets.notifications, moduleKey: "settings" },
    ],
  },
];

export default function NonTeachingLayout() {
  return (
    <DashboardLayout
      menuOverride={nonTeachingMenu}
      profilePath="/non-teaching-dashboard/profile"
      settingsPath={null}
      showSettingsAction={false}
      showBoardSelector={false}
      showAcademicYearSelector={false}
    >
      <div className="non-teaching-shell">
        <Outlet />
      </div>
    </DashboardLayout>
  );
}
