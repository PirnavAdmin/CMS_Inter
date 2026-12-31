import React from 'react';
import NotificationBell from '@/components/common/NotificationBell.jsx';
import WalletBalanceBadge from '@/modules/canteen/components/common/WalletBalanceBadge.jsx';
import CampusBrandImage from "@/shared/components/CampusBrandImage.jsx";
import { useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import {
  ChevronRight, ChevronDown, Settings, User, LogOut, CheckCircle2, Building, ShieldCheck,
  Building2, LayoutDashboard, Users, BarChart3, BedDouble, AlertTriangle, ArrowLeftRight,
  ReceiptIndianRupee, Boxes, KeyRound, Palette, X,
} from "lucide-react";
import ChangePasswordModal from "@/modules/exam-cell/components/ChangePasswordModal.jsx";
import reimbursementIcon from "@/assets/sidebar-3d/reimbursement.svg";
import ThemeToggle from "@/shared/components/ThemeToggle.jsx";
import ThemePalettePicker from "@/shared/components/ThemePalettePicker.jsx";
import { useTheme } from "@/hooks/useTheme.js";
import TransparentAvatar from "@/shared/components/TransparentAvatar.jsx";
import apiClient from "@/api/axios.js";
import { apiEndpoints } from "@/api/apiEndpoints.js";
import { useSidebar } from "@/hooks/useSidebar.js";
import { useAcademicContext } from "@/context/AcademicContext.jsx";
import CampusContext from "@/context/CampusContext.jsx";
import { clearAuthSession, getAuthUser, getAuthToken } from "@/modules/auth/authStorage.js";
import { env } from "@/config/env.js";
import notificationHubService from "@/services/notificationHubService.js";
import { isWardenRole, isNonTeachingRole, isCanteenManagerRole } from "@/routes/ProtectedRoute.jsx";
import { isExamCellRole } from "@/modules/exam-cell/navigation.js";
import { getHostelWardenNavigationItem, getParentNavigationItem } from "@/navigation/roleSidebarRegistry.js";
import { SHOW_HALL_TICKETS } from "@/modules/exam-cell/hallTicketsConfig.js";
import { can, hasRole } from "@/modules/admin/AdminRolesPermissions/permissionUtils.jsx";
import { ACTIONS } from "@/modules/admin/AdminRolesPermissions/rolesPermissions.constants.js";
import { reimbursementApi } from "@/api/staffApi";
import { useEffectivePermissions } from "@/modules/admin/AdminRolesPermissions/useEffectivePermissions.js";
import pirnavCollegesLogo from "@/assets/pirnav-colleges-logo.png";
import pirnavCollegeCrest from "@/assets/pirnav-college-crest.png";
import dashboardIcon from "@/assets/sidebar-3d/dashboard.png";
import holidayManagementIcon from "@/assets/sidebar-3d/holiday-management.svg";
import boardAcademicYearIcon from "@/assets/sidebar-3d/board-academic-year.png";
import subjectsIcon from "@/assets/sidebar-3d/subjects.png";
import timetableIcon from "@/assets/sidebar-3d/timetable.png";
import transportBusIcon from "@/assets/sidebar-3d/transport-bus.png";
import marksEvaluationIcon from "@/assets/sidebar-3d/marks-evaluation.png";
import resultsIcon from "@/assets/sidebar-3d/results.png";
import promotionIcon from "@/assets/sidebar-3d/promotion.png";
import feeManagementIcon from "@/assets/sidebar-3d/fee-management.png";
import certificatesIcon from "@/assets/sidebar-3d/certificates.png";
import reportsAnalyticsIcon from "@/assets/sidebar-3d/reports-analytics.png";
import sectionsIcon from "@/assets/dashboard-3d/total-sections.png";
import staffIcon from "@/assets/dashboard-3d/teaching-staff.png";
import allocateSectionIcon from "@/assets/dashboard-3d/create-section.png";
import studentsIcon from "@/assets/dashboard-3d/total-students.png";
import attendanceIcon from "@/assets/dashboard-3d/mark-attendance.png";
import examinationIcon from "@/assets/dashboard-3d/create-exam.png";
import managementIconsSprite from "@/assets/sidebar-3d/management-icons-sprite.png";
import settingsBoardAcademicYearIcon from "@/assets/settings-3d/board-academic-year.png";
import settingsNumberSeriesIcon from "@/assets/settings-3d/number-series.png";
import settingsTemplatesIcon from "@/assets/settings-3d/templates.png";
import settingsAuditLogsIcon from "@/assets/settings-3d/audit-logs.png";
import hostelManagementIcon from "@/assets/sidebar-3d/hostel-management.svg";
import navbarMenuIcon from "@/assets/navbar-3d/menu.png";
import navbarSearchIcon from "@/assets/navbar-3d/search.png";
import navbarBoardIcon from "@/assets/navbar-3d/board.png";
import navbarAcademicYearIcon from "@/assets/navbar-3d/academic-year.png";
import navbarNotificationsIcon from "@/assets/navbar-3d/notifications.png";
import "./DashboardLayout.css";

export const generatedSidebarIcons = {
  department: { src: managementIconsSprite, position: "0% 0%" },
  staffAttendance: { src: managementIconsSprite, position: "50% 0%" },
  staffLeave: { src: managementIconsSprite, position: "100% 0%" },
  payroll: { src: managementIconsSprite, position: "0% 100%" },
  admission: { src: managementIconsSprite, position: "50% 100%" },
  groups: { src: managementIconsSprite, position: "100% 100%" },
};

export const adminIconAssets = {
  dashboard: dashboardIcon,
  feeManagement: feeManagementIcon,
  paymentHistory: feeManagementIcon,
  payroll: generatedSidebarIcons.payroll,
  attendanceImpact: generatedSidebarIcons.staffAttendance,
  financialReports: reportsAnalyticsIcon,
  profile: studentsIcon,
  notifications: navbarNotificationsIcon,
  menu: navbarMenuIcon,
  search: navbarSearchIcon,
  board: navbarBoardIcon,
  academicYear: navbarAcademicYearIcon,
};

const PAGE_TITLE_ICON_OVERRIDES = Object.freeze({
  "board & academic year management": settingsBoardAcademicYearIcon,
  "id & number series": settingsNumberSeriesIcon,
  templates: settingsTemplatesIcon,
  "audit logs": settingsAuditLogsIcon,
  "faculty reimbursement": reimbursementIcon,
  reimbursement: reimbursementIcon,
  "inventory management": Boxes,
});

const PAGE_ICON_ROUTE_ALIASES = [
  { path: "/dashboard/board-academic-year", icon: settingsBoardAcademicYearIcon },
  { path: "/dashboard/settings/number-series", icon: settingsNumberSeriesIcon },
  { path: "/dashboard/settings/templates", icon: settingsTemplatesIcon },
  { path: "/dashboard/settings/audit-logs", icon: settingsAuditLogsIcon },
  { path: "/dashboard/settings/roles-permissions", icon: ShieldCheck },
  { path: "/dashboard/designations", icon: generatedSidebarIcons.department },
  { path: "/dashboard/promotions", icon: promotionIcon },
  { path: "/dashboard/payroll", icon: generatedSidebarIcons.payroll },
  { path: "/dashboard/staff-salary", icon: generatedSidebarIcons.payroll },
  { path: "/dashboard/reimbursement", icon: reimbursementIcon },
  { path: "/dashboard/finance/reimbursement", icon: reimbursementIcon },
  { path: "/dashboard/inventory-management", icon: Boxes },
  { path: "/dashboard/inventory", icon: Boxes },
  { path: "/warden-dashboard/students", icon: studentsIcon },
  { path: "/warden-dashboard/rooms", icon: sectionsIcon },
  { path: "/warden-dashboard/beds", icon: sectionsIcon },
  { path: "/warden-dashboard/allocations", icon: allocateSectionIcon },
  { path: "/warden-dashboard/leave-requests", icon: generatedSidebarIcons.staffLeave },
  { path: "/warden-dashboard/complaints", icon: settingsAuditLogsIcon },
  { path: "/warden-dashboard/attendance", icon: attendanceIcon },
  { path: "/warden-dashboard/reports", icon: reportsAnalyticsIcon },
  { path: "/warden-dashboard/profile", icon: staffIcon },
  { path: "/warden-dashboard/settings", icon: settingsBoardAcademicYearIcon },
  { path: "/warden-dashboard", icon: dashboardIcon },
  { path: "/exam-cell-dashboard/exams", icon: examinationIcon },
  { path: "/exam-cell-dashboard/exam-timetable", icon: timetableIcon },
  { path: "/exam-cell-dashboard/hall-allocation", icon: sectionsIcon },
  { path: "/exam-cell-dashboard/hall-tickets", icon: certificatesIcon },
  { path: "/exam-cell-dashboard/marks-entry", icon: marksEvaluationIcon },
  { path: "/exam-cell-dashboard/marks-verification", icon: reportsAnalyticsIcon },
  { path: "/exam-cell-dashboard/results", icon: resultsIcon },
  { path: "/exam-cell-dashboard/publish-results", icon: promotionIcon },
  { path: "/exam-cell-dashboard/attendance", icon: attendanceIcon },
  { path: "/exam-cell-dashboard/check-in-out", icon: generatedSidebarIcons.staffAttendance },
  { path: "/exam-cell-dashboard/my-attendance", icon: generatedSidebarIcons.staffAttendance },
  { path: "/exam-cell-dashboard/certificates", icon: certificatesIcon },
  { path: "/exam-cell-dashboard/promotions", icon: promotionIcon },
  { path: "/exam-cell-dashboard/holidays", icon: holidayManagementIcon },
  { path: "/exam-cell-dashboard/reports", icon: reportsAnalyticsIcon },
  { path: "/exam-cell-dashboard/profile", icon: staffIcon },
  { path: "/exam-cell-dashboard", icon: dashboardIcon },
];

function SidebarIcon({ icon, sub = false }) {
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

function PageTitleIcon({ icon }) {
  if (!icon) return null;
  if (typeof icon === "string") {
    return <img className="cms-page-title-icon" src={icon} alt="" aria-hidden="true" />;
  }

  if (icon.src) {
    return (
      <span
        className="cms-page-title-icon cms-nav-generated-icon"
        style={{ backgroundImage: `url(${icon.src})`, backgroundPosition: icon.position }}
        aria-hidden="true"
      />
    );
  }

  const IconComponent = icon;
  return <IconComponent className="cms-page-title-icon" size={24} aria-hidden="true" />;
}

function NavbarIcon({ src }) {
  return <img className="cms-navbar-3d-icon" src={src} alt="" aria-hidden="true" />;
}

export const menu = [
  {
    section: "Overview",
    items: [
      { to: "/admin-dashboard", label: "Dashboard", icon: dashboardIcon, moduleKey: "dashboard" },
    ],
  },
  {
    section: "Academic",
    items: [
      { to: "/admin-dashboard/courses", label: "Group Management", icon: generatedSidebarIcons.groups, moduleKey: "group-management", screenKey: "courses" },
      { to: "/admin-dashboard/subjects", label: "Subject Management", icon: subjectsIcon, moduleKey: "subject-management" },
      { to: "/admin-dashboard/syllabus", label: "Syllabus Management", icon: subjectsIcon, moduleKey: "subject-management" },
      { to: "/admin-dashboard/sections", label: "Section & Room", icon: sectionsIcon, moduleKey: "section-room" },
      { to: "/admin-dashboard/timetable", label: "Timetable", icon: timetableIcon, moduleKey: "timetable" },
      { to: "/admin-dashboard/academic-calendar", label: "Academic Calendar", icon: timetableIcon, moduleKey: "timetable" },
      { to: "/admin-dashboard/holidays", label: "Holiday Management", icon: holidayManagementIcon, moduleKey: "holiday-management" },
      { to: "/admin-dashboard/inventory-management", label: "Inventory Management", icon: Boxes, moduleKey: "inventory-management" },
    ],
  },
  {
    section: "Student",
    items: [
      { to: "/admin-dashboard/admission", label: "Student Admission", icon: generatedSidebarIcons.admission, moduleKey: "student-admission" },
      { to: "/admin-dashboard/students", label: "Student Management", icon: studentsIcon, moduleKey: "student-management" },
      { to: "/admin-dashboard/section-allocation", label: "Section Allocation", icon: allocateSectionIcon, moduleKey: "section-allocation" },
      { to: "/admin-dashboard/attendance/student", label: "Attendance", icon: attendanceIcon, moduleKey: "attendance" },
      { to: "/admin-dashboard/promotion", label: "Promotion", icon: promotionIcon, moduleKey: "promotion" },
      { to: "/admin-dashboard/transport", label: "Transport", icon: transportBusIcon, moduleKey: "transport" },
    ],
  },
  {
    section: "Staff",
    items: [
      { to: "/admin-dashboard/staff", label: "Staff Management", icon: staffIcon, moduleKey: "staff-management" },
      { to: "/admin-dashboard/departments", label: "Department & Designation", icon: generatedSidebarIcons.department, moduleKey: "department-designation" },
      { to: "/admin-dashboard/attendance/staff", label: "Staff Attendance", icon: generatedSidebarIcons.staffAttendance, moduleKey: "staff-attendance" },
      { to: "/admin-dashboard/leave-management?tab=staff", label: "Staff Leave Management", icon: generatedSidebarIcons.staffLeave, moduleKey: "staff-leave-management" },
    ],
  },
  {
    section: "Examinations",
    items: [
      { to: "/admin-dashboard/examinations", label: "Examination", icon: examinationIcon, moduleKey: "examination" },
      { to: "/admin-dashboard/marks-entry", label: "Marks Evaluation", icon: marksEvaluationIcon, moduleKey: "marks-evaluation" },
      { to: "/admin-dashboard/results", label: "Results", icon: resultsIcon, moduleKey: "results" },
    ],
  },
  {
    section: "Finance",
    items: [
      { to: "/admin-dashboard/fee-structure", label: "Fee Management", icon: feeManagementIcon, moduleKey: "fee-management" },
      { to: "/admin-dashboard/payroll", label: "Payroll", icon: generatedSidebarIcons.payroll, moduleKey: "payroll" },
      { to: "/admin-dashboard/reimbursement", label: "Reimbursement", icon: reimbursementIcon, moduleKey: "reimbursement" },
    ],
  },
  {
    section: "Documents & Reports",
    items: [
      { to: "/admin-dashboard/certificates", label: "Certificates", icon: certificatesIcon, moduleKey: "certificates" },
      { to: "/admin-dashboard/reports", label: "Reports & Analytics", icon: reportsAnalyticsIcon, moduleKey: "reports-analytics" },
    ],
  },
  {
    section: "Hostel Management",
    items: [
      { to: "/hostel", label: "Hostel Management", icon: hostelManagementIcon, moduleKey: "hostel-management" },
    ],
  },
  {
    section: "Campus Canteen",
    items: [
      { to: "/admin-dashboard/canteen", label: "Dashboard", icon: dashboardIcon, moduleKey: "canteen-dashboard", legacyModuleKey: "canteen-management" },
      { to: "/admin-dashboard/canteen/menu", label: "Menu", icon: subjectsIcon, moduleKey: "canteen-menu", legacyModuleKey: "canteen-management" },
      { to: "/admin-dashboard/canteen/orders", label: "Orders", icon: attendanceIcon, moduleKey: "canteen-orders", legacyModuleKey: "canteen-management" },
      { to: "/admin-dashboard/canteen/inventory", label: "Inventory", icon: Boxes, moduleKey: "canteen-inventory", legacyModuleKey: "canteen-management" },
      { to: "/admin-dashboard/canteen/outlets", label: "Outlets", icon: sectionsIcon, moduleKey: "canteen-outlets", legacyModuleKey: "canteen-management" },
      { to: "/admin-dashboard/canteen/categories", label: "Categories", icon: generatedSidebarIcons.groups, moduleKey: "canteen-categories", legacyModuleKey: "canteen-management" },
      { to: "/admin-dashboard/canteen/reports", label: "Reports", icon: reportsAnalyticsIcon, moduleKey: "canteen-reports", legacyModuleKey: "canteen-management" },
      { to: "/admin-dashboard/canteen/feedback", label: "Feedback", icon: settingsTemplatesIcon, moduleKey: "canteen-feedback", legacyModuleKey: "canteen-management" },
      { to: "/admin-dashboard/canteen/wallets", label: "Wallets", icon: feeManagementIcon, moduleKey: "canteen-wallets", legacyModuleKey: "canteen-management" },
      { to: "/admin-dashboard/canteen/settings", label: "Settings", icon: boardAcademicYearIcon, moduleKey: "canteen-settings", legacyModuleKey: "canteen-management" },
    ],
  },
  {
    section: "Administration",
    items: [
      {
        to: "/admin-dashboard/settings",
        label: "Settings",
        icon: boardAcademicYearIcon,
        moduleKey: "settings",
      },
    ],
  },
];

export const parentMenu = [
  {
    section: "Main",
    items: [
      { to: "/parent-dashboard", label: "Dashboard", icon: dashboardIcon, moduleKey: getParentNavigationItem("/parent-dashboard")?.permissionKey || getParentNavigationItem("/parent-dashboard")?.id },
    ],
  },
  {
    section: "Student & Academics",
    items: [
      { to: "/parent-dashboard/children", label: "My Children", icon: studentsIcon, moduleKey: getParentNavigationItem("/parent-dashboard/children")?.permissionKey || getParentNavigationItem("/parent-dashboard/children")?.id },
      { to: "/parent-dashboard/attendance", label: "Attendance", icon: attendanceIcon, moduleKey: getParentNavigationItem("/parent-dashboard/attendance")?.permissionKey || getParentNavigationItem("/parent-dashboard/attendance")?.id },
      { to: "/parent-dashboard/academics", label: "Academics & Results", icon: subjectsIcon, moduleKey: getParentNavigationItem("/parent-dashboard/academics")?.permissionKey || getParentNavigationItem("/parent-dashboard/academics")?.id },
      { to: "/parent-dashboard/syllabus", label: "Child Syllabus", icon: subjectsIcon, moduleKey: getParentNavigationItem("/parent-dashboard/syllabus")?.permissionKey || getParentNavigationItem("/parent-dashboard/syllabus")?.id },
      { to: "/parent-dashboard/examinations", label: "Examinations", icon: examinationIcon, moduleKey: getParentNavigationItem("/parent-dashboard/examinations")?.permissionKey || getParentNavigationItem("/parent-dashboard/examinations")?.id },
      { to: "/parent-dashboard/fees", label: "Fees & Payments", icon: feeManagementIcon, moduleKey: getParentNavigationItem("/parent-dashboard/fees")?.permissionKey || getParentNavigationItem("/parent-dashboard/fees")?.id },
      { to: "/parent-dashboard/timetable", label: "Timetable", icon: timetableIcon, moduleKey: getParentNavigationItem("/parent-dashboard/timetable")?.permissionKey || getParentNavigationItem("/parent-dashboard/timetable")?.id },
      { to: "/parent-dashboard/academic-calendar", label: "Academic Calendar", icon: timetableIcon },
      { to: "/parent-dashboard/communication", label: "Communication", icon: marksEvaluationIcon, moduleKey: getParentNavigationItem("/parent-dashboard/communication")?.permissionKey || getParentNavigationItem("/parent-dashboard/communication")?.id },
      { to: "/parent-dashboard/announcements", label: "Announcements & Events", icon: reportsAnalyticsIcon, moduleKey: getParentNavigationItem("/parent-dashboard/announcements")?.permissionKey || getParentNavigationItem("/parent-dashboard/announcements")?.id },
      { to: "/parent-dashboard/documents", label: "Documents", icon: certificatesIcon, moduleKey: getParentNavigationItem("/parent-dashboard/documents")?.permissionKey || getParentNavigationItem("/parent-dashboard/documents")?.id },
    ],
  },
  {
    section: "Settings",
    items: [
      { to: "/parent-dashboard/profile", label: "My Profile", icon: staffIcon, moduleKey: getParentNavigationItem("/parent-dashboard/profile")?.permissionKey || getParentNavigationItem("/parent-dashboard/profile")?.id || "profile" },
      { to: "/parent-dashboard/settings", label: "Settings", icon: settingsBoardAcademicYearIcon, moduleKey: getParentNavigationItem("/parent-dashboard/settings")?.permissionKey || getParentNavigationItem("/parent-dashboard/settings")?.id },
    ],
  },
];

export const wardenMenu = [
  {
    section: "Overview",
    items: [
      { to: "/warden-dashboard", label: "Dashboard", icon: dashboardIcon, moduleKey: getHostelWardenNavigationItem("/warden-dashboard")?.permissionKey || getHostelWardenNavigationItem("/warden-dashboard")?.id },
    ],
  },
  {
    section: "Hostel Operations",
    items: [
      { to: "/warden-dashboard/rooms", label: "Rooms & Beds", icon: sectionsIcon, moduleKey: getHostelWardenNavigationItem("/warden-dashboard/rooms")?.permissionKey || getHostelWardenNavigationItem("/warden-dashboard/rooms")?.id },
      { to: "/warden-dashboard/allocations", label: "Student Allocations", icon: allocateSectionIcon, moduleKey: getHostelWardenNavigationItem("/warden-dashboard/allocations")?.permissionKey || getHostelWardenNavigationItem("/warden-dashboard/allocations")?.id },
      { to: "/warden-dashboard/attendance", label: "Hostel Attendance", icon: attendanceIcon, moduleKey: getHostelWardenNavigationItem("/warden-dashboard/attendance")?.permissionKey || getHostelWardenNavigationItem("/warden-dashboard/attendance")?.id },
      { to: "/warden-dashboard/leave-requests", label: "Outpass & Leaves", icon: generatedSidebarIcons.staffLeave, moduleKey: getHostelWardenNavigationItem("/warden-dashboard/leave-requests")?.permissionKey || getHostelWardenNavigationItem("/warden-dashboard/leave-requests")?.id },
      { to: "/warden-dashboard/students", label: "Resident Students", icon: studentsIcon, moduleKey: getHostelWardenNavigationItem("/warden-dashboard/students")?.permissionKey || getHostelWardenNavigationItem("/warden-dashboard/students")?.id },
      { to: "/warden-dashboard/reports", label: "Hostel Reports", icon: reportsAnalyticsIcon, moduleKey: getHostelWardenNavigationItem("/warden-dashboard/reports")?.permissionKey || getHostelWardenNavigationItem("/warden-dashboard/reports")?.id },
    ],
  },
  {
    section: "My Workspace",
    items: [
      { to: "/warden-dashboard/my-attendance", label: "My Attendance", icon: attendanceIcon, moduleKey: getHostelWardenNavigationItem("/warden-dashboard/my-attendance")?.permissionKey || getHostelWardenNavigationItem("/warden-dashboard/my-attendance")?.id, selfService: true },
      { to: "/warden-dashboard/my-leaves", label: "Staff Leave Management", icon: generatedSidebarIcons.staffLeave, moduleKey: getHostelWardenNavigationItem("/warden-dashboard/my-leaves")?.permissionKey || getHostelWardenNavigationItem("/warden-dashboard/my-leaves")?.id, selfService: true },
      { to: "/warden-dashboard/holidays", label: "Holidays", icon: holidayManagementIcon, moduleKey: getHostelWardenNavigationItem("/warden-dashboard/holidays")?.permissionKey || getHostelWardenNavigationItem("/warden-dashboard/holidays")?.id, selfService: true },
      { to: "/warden-dashboard/academic-calendar", label: "Academic Calendar", icon: timetableIcon, selfService: true },
      { to: "/warden-dashboard/expenses", label: "Reimbursements", icon: reimbursementIcon, moduleKey: getHostelWardenNavigationItem("/warden-dashboard/expenses")?.permissionKey || getHostelWardenNavigationItem("/warden-dashboard/expenses")?.id },
    ],
  },
  {
    section: "Account",
    items: [
      { to: "/warden-dashboard/profile", label: "Profile", icon: staffIcon, moduleKey: getHostelWardenNavigationItem("/warden-dashboard/profile")?.permissionKey || getHostelWardenNavigationItem("/warden-dashboard/profile")?.id || "profile" },
      { to: "/warden-dashboard/settings", label: "Settings", icon: settingsBoardAcademicYearIcon, moduleKey: getHostelWardenNavigationItem("/warden-dashboard/settings")?.permissionKey || getHostelWardenNavigationItem("/warden-dashboard/settings")?.id || "settings" },
    ],
  },
];

export const principalMenu = menu.map((group) => {
  if (group.section === "Overview") {
    return { ...group, items: [{ ...group.items[0], to: "/principal-dashboard" }] };
  }
  if (group.section === "Academic") {
    return {
      ...group,
      items: group.items.map((item) =>
        item.to === "/admin-dashboard/academic-calendar"
          ? { ...item, to: "/principal-dashboard/academic-calendar" }
          : item,
      ),
    };
  }
  return group;
});

export const examCellMenu = [
  {
    section: "Overview",
    items: [{ to: "/exam-cell-dashboard", label: "Dashboard", icon: dashboardIcon, moduleKey: "dashboard" }],
  },
  {
    section: "Examinations",
    items: [
      { to: "/exam-cell-dashboard/exams", label: "Examination", icon: examinationIcon, moduleKey: "examinations" },
      ...(SHOW_HALL_TICKETS
        ? [{ to: "/exam-cell-dashboard/hall-tickets", label: "Hall Tickets", icon: certificatesIcon, moduleKey: "examinations", screenKey: "hall-tickets" }]
        : []),
    ],
  },
  {
    section: "Marks & Results",
    items: [
      { to: "/exam-cell-dashboard/marks-entry", label: "Marks Entry", icon: marksEvaluationIcon, moduleKey: "marks-evaluation" },
      { to: "/exam-cell-dashboard/results", label: "Results", icon: resultsIcon, moduleKey: "results" },
    ],
  },
  {
    section: "Student Operations",
    items: [
      { to: "/exam-cell-dashboard/attendance", label: "Attendance", icon: attendanceIcon, moduleKey: "attendance" },
      { to: "/exam-cell-dashboard/check-in-out", label: "My Attendance", icon: generatedSidebarIcons.staffAttendance, moduleKey: "staff-attendance", screenKey: "my-attendance", selfService: true },
      { to: "/exam-cell-dashboard/certificates", label: "Certificates", icon: certificatesIcon, moduleKey: "certificates" },
      { to: "/exam-cell-dashboard/promotions", label: "Promotions", icon: promotionIcon, moduleKey: "promotion" },
      { to: "/exam-cell-dashboard/holidays", label: "Holiday Management", icon: holidayManagementIcon, moduleKey: "holiday-management", selfService: true },
      { to: "/exam-cell-dashboard/academic-calendar", label: "Academic Calendar", icon: timetableIcon, selfService: true },
    ],
  },
  {
    section: "Reports & Account",
    items: [
      { to: "/exam-cell-dashboard/profile", label: "My Profile", icon: staffIcon, moduleKey: "profile" },
      { to: "/exam-cell-dashboard/settings", label: "Settings", icon: settingsBoardAcademicYearIcon, moduleKey: "settings" },
    ],
  },
];

export { isExamCellRole };

const SIDEBAR_SCROLL_KEY = "cms_sidebar_scroll_top";
const NOTIFICATION_REFRESH_INTERVAL = 60_000;
const EMPTY_NOTIFICATION_SOURCES = [];
const EMPTY_CAMPUS_CONTEXT = Object.freeze({
  campuses: [],
  activeCampuses: [],
  selectedCampus: null,
  setSelectedCampus: () => undefined,
});
const MOCK_NOTIFICATIONS = [
  { id: "admin-notif-1", title: "New Staff Reimbursement Request", count: 1, to: "/admin-dashboard/reimbursement", label: "reimbursements" }
];
const PARENT_NOTIFICATIONS = [
  { id: "pn-1", title: "Fee Balance Reminder", count: 1, to: "/parent-dashboard/fees", label: "fee payment" },
  { id: "pn-2", title: "Upcoming Examinations", count: 5, to: "/parent-dashboard/examinations", label: "exam timetable" },
];
const PENDING_STATUSES = new Set(["pending", "draft", "requested", "generated", "reviewed", "new", "created", "incomplete", "unpublished"]);

const unwrapNotificationPayload = (payload) => {
  let value = payload;
  const seen = new Set();
  while (value && typeof value === "object" && !Array.isArray(value) && !seen.has(value)) {
    seen.add(value);
    const next = value.data ?? value.Data ?? value.result ?? value.Result;
    if (next === undefined || next === value) break;
    value = next;
  }
  return value;
};

const notificationRows = (payload) => {
  const value = unwrapNotificationPayload(payload);
  if (Array.isArray(value)) return value;
  for (const key of ["items", "Items", "records", "Records", "results", "Results", "$values"]) {
    if (Array.isArray(value?.[key])) return value[key];
  }
  return [];
};

const notificationStatus = (item = {}) => String(item.status ?? item.Status ?? item.workflowStatus ?? item.WorkflowStatus ?? "").trim().toLowerCase();
const pendingRowCount = (payload, predicate = (item) => PENDING_STATUSES.has(notificationStatus(item))) => notificationRows(payload).filter(predicate).length;

const createSearchIndex = (items) => items.flatMap((g) =>
  g.items.flatMap((item) => [
    { to: item.to, label: item.label, section: g.section },
    ...(item.children || []).map((c) => ({ to: c.to, label: c.label, section: item.label })),
  ]),
);

const canteenManagerMenu = [
  {
    section: "Campus Canteen",
    items: [
      { to: "/canteen-manager", label: "Dashboard", icon: dashboardIcon, moduleKey: "canteen-dashboard", legacyModuleKey: "canteen-management" },
      { to: "/canteen-manager/menu", label: "Menu", icon: subjectsIcon, moduleKey: "canteen-menu", legacyModuleKey: "canteen-management" },
      { to: "/canteen-manager/orders", label: "Orders", icon: attendanceIcon, moduleKey: "canteen-orders", legacyModuleKey: "canteen-management" },
      { to: "/canteen-manager/inventory", label: "Inventory", icon: Boxes, moduleKey: "canteen-inventory", legacyModuleKey: "canteen-management" },
      { to: "/canteen-manager/outlets", label: "Outlets", icon: sectionsIcon, moduleKey: "canteen-outlets", legacyModuleKey: "canteen-management" },
      { to: "/canteen-manager/assign-staff", label: "Assign Staff", icon: staffIcon, moduleKey: "canteen-assign-staff", legacyModuleKey: "canteen-management" },
      { to: "/canteen-manager/categories", label: "Categories", icon: generatedSidebarIcons.groups, moduleKey: "canteen-categories", legacyModuleKey: "canteen-management" },
      { to: "/canteen-manager/reports", label: "Reports", icon: reportsAnalyticsIcon, moduleKey: "canteen-reports", legacyModuleKey: "canteen-management" },
      { to: "/canteen-manager/feedback", label: "Feedback", icon: settingsTemplatesIcon, moduleKey: "canteen-feedback", legacyModuleKey: "canteen-management" },
      { to: "/canteen-manager/wallets", label: "Wallets", icon: feeManagementIcon, moduleKey: "canteen-wallets", legacyModuleKey: "canteen-management" },
      { to: "/canteen-manager/settings", label: "Settings", icon: boardAcademicYearIcon, moduleKey: "canteen-settings", legacyModuleKey: "canteen-management" },
    ],
  },
  {
    section: "HR & Self Service",
    items: [
      { to: "/canteen-manager/profile", label: "My Profile", icon: staffIcon, moduleKey: "profile", legacyModuleKey: "my-profile", selfService: true },
      { to: "/canteen-manager/my-attendance", label: "My Attendance", icon: generatedSidebarIcons.staffAttendance, moduleKey: "staff-attendance", selfService: true },
      { to: "/canteen-manager/leave", label: "Staff Leave", icon: generatedSidebarIcons.staffLeave, moduleKey: "staff-leave-management", selfService: true },
      { to: "/canteen-manager/reimbursements", label: "Reimbursements", icon: reimbursementIcon, moduleKey: "reimbursement" },
      { to: "/canteen-manager/holidays", label: "Holidays", icon: holidayManagementIcon, moduleKey: "holiday-management", selfService: true },
      { to: "/canteen-manager/academic-calendar", label: "Academic Calendar", icon: timetableIcon, selfService: true },
    ],
  },
];

const inventoryMenu = [
  {
    section: "Inventory Operations",
    items: [
      { to: "/inventory-dashboard", label: "Dashboard", icon: dashboardIcon, moduleKey: "dashboard" },
      { to: "/inventory-dashboard/items", label: "Items", icon: Boxes, moduleKey: "inventory-management" },
      { to: "/inventory-dashboard/stock-in", label: "Stock In", icon: promotionIcon, moduleKey: "inventory-management" },
      { to: "/inventory-dashboard/stock-out", label: "Stock Out", icon: allocateSectionIcon, moduleKey: "inventory-management" },
      { to: "/inventory-dashboard/suppliers", label: "Suppliers", icon: transportBusIcon, moduleKey: "inventory-management" },
      { to: "/inventory-dashboard/categories", label: "Categories", icon: generatedSidebarIcons.groups, moduleKey: "inventory-management" },
      { to: "/inventory-dashboard/orders", label: "Purchase Orders", icon: feeManagementIcon, moduleKey: "inventory-management" },
      { to: "/inventory-dashboard/returns", label: "Returns", icon: ArrowLeftRight, moduleKey: "inventory-management" },
      { to: "/inventory-dashboard/reports", label: "Reports", icon: reportsAnalyticsIcon, moduleKey: "inventory-management" },
    ],
  },
  {
    section: "My Workspace",
    items: [
      { to: "/inventory-dashboard/leave", label: "Leave Management", icon: generatedSidebarIcons.staffLeave, moduleKey: "staff-leave-management" },
      { to: "/inventory-dashboard/payslips", label: "My Payslips", icon: generatedSidebarIcons.payroll, moduleKey: "payroll" },
      { to: "/inventory-dashboard/academic-calendar", label: "Academic Calendar", icon: timetableIcon },
    ],
  },
  {
    section: "Account",
    items: [
      { to: "/inventory-dashboard/profile", label: "Profile", icon: staffIcon, moduleKey: "profile" },
      { to: "/inventory-dashboard/settings", label: "Settings", icon: settingsBoardAcademicYearIcon },
    ],
  },
];

const cashierMenu = [
  {
    section: "Campus Canteen",
    items: [
      { to: "/cashier-dashboard", label: "Dashboard", icon: dashboardIcon },
      { to: "/cashier-dashboard/orders", label: "Order Management", icon: attendanceIcon },
      { to: "/cashier-dashboard/wallets", label: "Wallets", icon: feeManagementIcon },
      { to: "/cashier-dashboard/reports", label: "Reports", icon: reportsAnalyticsIcon },
    ],
  },
  {
    section: "HR & Self Service",
    items: [
      { to: "/cashier-dashboard/profile", label: "My Profile", icon: staffIcon },
      { to: "/cashier-dashboard/my-attendance", label: "My Attendance", icon: generatedSidebarIcons.staffAttendance },
      { to: "/cashier-dashboard/leave", label: "Staff Leave", icon: generatedSidebarIcons.staffLeave },
      { to: "/cashier-dashboard/reimbursements", label: "Reimbursements", icon: reimbursementIcon },
      { to: "/cashier-dashboard/holidays", label: "Holidays", icon: holidayManagementIcon },
      { to: "/cashier-dashboard/academic-calendar", label: "Academic Calendar", icon: timetableIcon },
    ],
  },
  {
    section: "Administration",
    items: [
      { to: "/cashier-dashboard/settings", label: "Settings", icon: settingsTemplatesIcon },
    ],
  },
];

const searchIndex = createSearchIndex(menu);

const parentSearchIndex = [
  ...parentMenu.flatMap((g) =>
    g.items.flatMap((item) => [
      { to: item.to, label: item.label, section: g.section },
    ]),
  ),
  { to: "/parent-dashboard/academics", label: "Results & Marks Memo", section: "Student & Academics" },
  { to: "/parent-dashboard/notifications", label: "Notifications", section: "Student & Academics" },
];

const wardenSearchIndex = [
  ...wardenMenu.flatMap((g) =>
    g.items.flatMap((item) => [
      { to: item.to, label: item.label, section: g.section },
    ]),
  ),
  { to: "/warden-dashboard/overview", label: "Overview", section: "Overview" },
  { to: "/warden-dashboard/beds", label: "Bed Allocation", section: "Hostel Operations" },
];

const examCellSearchIndex = createSearchIndex(examCellMenu);

const breadcrumbLinkForLabel = (label) =>
  searchIndex.find((item) => item.label.toLowerCase() === String(label).toLowerCase())?.to;

const normalizeBreadcrumbLabel = (value) => String(value ?? "").trim().replace(/\s+/g, " ");
const breadcrumbKey = (value) => normalizeBreadcrumbLabel(value).toLowerCase();

const menuBreadcrumbForPath = (pathname, sourceMenu = menu) => {
  let bestMatch = null;
  const consider = (to, labels, icon) => {
    const [path] = to.split("?");
    let matches = false;
    if (path === "/admin-dashboard" || path === "/dashboard") {
      matches = pathname === "/admin-dashboard" || pathname === "/dashboard";
    } else if (path === "/parent-dashboard") {
      matches = pathname === "/parent-dashboard";
    } else if (path === "/dashboard/attendance" || path === "/dashboard/attendance/student") {
      matches =
        !(pathname.startsWith("/admin-dashboard/attendance/staff") || pathname.startsWith("/dashboard/attendance/staff")) &&
        (pathname === "/dashboard/attendance" ||
          pathname === "/dashboard/attendance/student" ||
          pathname.startsWith("/dashboard/attendance/student/"));
    } else if (path === "/dashboard/attendance/staff") {
      matches =
        pathname === "/dashboard/attendance/staff" ||
        pathname.startsWith("/dashboard/attendance/staff/");
    } else {
      matches = pathname === path || pathname.startsWith(`${path}/`);
    }
    if (!matches) return;
    const score = path.length + (pathname === path ? 10_000 : 0);
    if (!bestMatch || score > bestMatch.score) bestMatch = { to, labels, icon, score };
  };

  const activeMenus = pathname.startsWith("/parent-dashboard")
    ? parentMenu
    : pathname.startsWith("/principal-dashboard")
      ? principalMenu
      : pathname.startsWith("/warden")
        ? wardenMenu
        : pathname.startsWith("/exam-cell-dashboard")
          ? examCellMenu
          : menu;
  activeMenus.forEach((group) => {
    group.items.forEach((item) => {
      consider(item.to, [group.section, item.label], item.icon);
      (item.children || []).forEach((child) => {
        if (child.to !== item.to) consider(child.to, [group.section, item.label, child.label], child.icon);
      });
    });
  });

  return bestMatch;
};

const menuIconForTitle = (title, sourceMenu = menu) => {
  const titleKey = breadcrumbKey(title);
  for (const group of sourceMenu) {
    for (const item of group.items) {
      if (breadcrumbKey(item.label) === titleKey) return item.icon;
      for (const child of item.children || []) {
        if (breadcrumbKey(child.label) === titleKey) return child.icon;
      }
    }
  }
  return undefined;
};

const pageIconForPathAlias = (pathname) => {
  let match;
  PAGE_ICON_ROUTE_ALIASES.forEach((alias) => {
    if (pathname !== alias.path && !pathname.startsWith(`${alias.path}/`)) return;
    if (!match || alias.path.length > match.path.length) match = alias;
  });
  return match?.icon;
};

const uniqueBreadcrumbLabels = (labels, currentTitle) => {
  const titleKey = breadcrumbKey(currentTitle);
  const seen = new Set();
  return labels.flatMap((label) => {
    const normalized = normalizeBreadcrumbLabel(label);
    const key = breadcrumbKey(normalized);
    if (!key || key === "home" || key === titleKey || seen.has(key)) return [];
    seen.add(key);
    return [normalized];
  });
};

function readUser() {
  return getAuthUser();
}

function isPrincipalRole(role) {
  const normalized = String(role || "").trim().toLowerCase();
  return normalized === "principal" || normalized.includes("principal");
}

function initials(name = "CMS Admin") {
  return name.split(" ").filter(Boolean).map((part) => part[0]).slice(0, 2).join("").toUpperCase();
}

// Module-level cache for broken or placeholder photo URLs to prevent 404 console errors across module switches
const BROKEN_PHOTO_URLS = new Set();
try {
  const cached = JSON.parse(sessionStorage.getItem("cms_broken_photos") || "[]");
  if (Array.isArray(cached)) cached.forEach((u) => BROKEN_PHOTO_URLS.add(u));
} catch { }

function isInvalidOrBrokenPhoto(url) {
  if (!url || typeof url !== "string") return true;
  const trimmed = url.trim().toLowerCase();
  if (!trimmed || trimmed === "null" || trimmed === "undefined") return true;
  if (
    trimmed.includes("admin_photo_1_test") ||
    trimmed.includes("photo_1_test") ||
    trimmed.endsWith("_test.png") ||
    trimmed.endsWith("_test.jpg") ||
    trimmed.includes("/test.png")
  ) {
    return true;
  }
  return BROKEN_PHOTO_URLS.has(url) || BROKEN_PHOTO_URLS.has(trimmed);
}

function markPhotoBroken(url) {
  if (!url) return;
  const raw = String(url).trim();
  const lower = raw.toLowerCase();
  BROKEN_PHOTO_URLS.add(raw);
  BROKEN_PHOTO_URLS.add(lower);
  try {
    sessionStorage.setItem("cms_broken_photos", JSON.stringify(Array.from(BROKEN_PHOTO_URLS)));
    if (localStorage.getItem("cms_admin_photo") === raw || isInvalidOrBrokenPhoto(localStorage.getItem("cms_admin_photo"))) {
      localStorage.removeItem("cms_admin_photo");
    }
    const profile = JSON.parse(localStorage.getItem("cms_admin_profile") || "null");
    if (profile && (profile.photo === raw || isInvalidOrBrokenPhoto(profile.photo))) {
      delete profile.photo;
      delete profile.photoUrl;
      delete profile.photoPath;
      localStorage.setItem("cms_admin_profile", JSON.stringify(profile));
    }
    const authUser = JSON.parse(localStorage.getItem("user") || sessionStorage.getItem("user") || "null");
    if (authUser && (authUser.photoUrl === raw || authUser.photoPath === raw || isInvalidOrBrokenPhoto(authUser.photoUrl) || isInvalidOrBrokenPhoto(authUser.photoPath))) {
      authUser.photo = null;
      authUser.photoUrl = null;
      authUser.photoPath = null;
      try { localStorage.setItem("user", JSON.stringify(authUser)); } catch { }
      try { sessionStorage.setItem("user", JSON.stringify(authUser)); } catch { }
    }
  } catch { }
}

// Initial purge of known stale/broken test photos from browser storage
try {
  const currentAdminPhoto = localStorage.getItem("cms_admin_photo");
  if (isInvalidOrBrokenPhoto(currentAdminPhoto)) {
    localStorage.removeItem("cms_admin_photo");
  }
  const currentProfile = JSON.parse(localStorage.getItem("cms_admin_profile") || "null");
  if (currentProfile && isInvalidOrBrokenPhoto(currentProfile.photo)) {
    delete currentProfile.photo;
    delete currentProfile.photoUrl;
    delete currentProfile.photoPath;
    localStorage.setItem("cms_admin_profile", JSON.stringify(currentProfile));
  }
  const authUser = JSON.parse(localStorage.getItem("user") || sessionStorage.getItem("user") || "null");
  if (authUser && (isInvalidOrBrokenPhoto(authUser.photoUrl) || isInvalidOrBrokenPhoto(authUser.photoPath) || isInvalidOrBrokenPhoto(authUser.photo))) {
    authUser.photo = null;
    authUser.photoUrl = null;
    authUser.photoPath = null;
    try { localStorage.setItem("user", JSON.stringify(authUser)); } catch { }
    try { sessionStorage.setItem("user", JSON.stringify(authUser)); } catch { }
  }
} catch { }

export default function DashboardLayout({
  title,
  subtitle,
  breadcrumb = [],
  backLink,
  backLinkPosition = "above",
  actions,
  children,
  excludeNotificationSources = EMPTY_NOTIFICATION_SOURCES,
  menuOverride,
  searchIndexOverride,
  profilePath,
  settingsPath,
  showSettingsAction = true,
  showCampusSelector = true,
  showBoardSelector = true,
  showAcademicYearSelector = true,
  hidePageHeader = false,
  contentClassName = "",
  topSelectorsSlot = null,
  extraSelectorsSlot = null,
  compactExtraSummary = null,
  compactExtraSlot = null,
}) {
  const { ready, navOpen, setNavOpen, facultyOpen, setFacultyOpen } = useSidebar();
  const {
    boards,
    boardsLoading,
    boardsError,
    academicYears,
    academicYearsLoading,
    academicYearsError,
    selectedBoard,
    selectedAcademicYear,
    setSelectedBoard,
    setSelectedAcademicYear,
  } = useAcademicContext();
  const campusContext = useContext(CampusContext) || EMPTY_CAMPUS_CONTEXT;
  const { campuses, activeCampuses, selectedCampus, setSelectedCampus } = campusContext;

  const { palette } = useTheme();
  const selectedBoardName =
    selectedBoard?.name || selectedBoard?.boardName || selectedBoard?.label || selectedBoard?.code || "No Board";
  const [attendanceOpen, setAttendanceOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [openNavGroups, setOpenNavGroups] = useState({});
  const toggleNavGroup = React.useCallback((section) => {
    setOpenNavGroups((prev) => ({ ...prev, [section]: !prev[section] }));
  }, []);
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [themePaletteOpen, setThemePaletteOpen] = useState(false);
  const [changePasswordOpen, setChangePasswordOpen] = useState(false);
  const [campusOpen, setCampusOpen] = useState(false);
  const [boardOpen, setBoardOpen] = useState(false);
  const [yearOpen, setYearOpen] = useState(false);
  const [contextModalOpen, setContextModalOpen] = useState(false);
  const [contextModalCanScrollDown, setContextModalCanScrollDown] = useState(false);
  const contextModalPanelRef = useRef(null);

  const updateContextModalScrollHint = React.useCallback(() => {
    const el = contextModalPanelRef.current;
    if (!el) {
      setContextModalCanScrollDown(false);
      return;
    }
    setContextModalCanScrollDown(el.scrollHeight - el.scrollTop - el.clientHeight > 6);
  }, []);

  useEffect(() => {
    if (!contextModalOpen) {
      setContextModalCanScrollDown(false);
      return;
    }
    const raf = requestAnimationFrame(updateContextModalScrollHint);
    return () => cancelAnimationFrame(raf);
  }, [contextModalOpen, updateContextModalScrollHint]);
  const [query, setQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const actionsRef = useRef(null);
  const searchRef = useRef(null);
  const campusRef = useRef(null);
  const boardRef = useRef(null);
  const yearRef = useRef(null);
  const contextModalRef = useRef(null);
  const sidebarNavRef = useRef(null);
  const savedScrollTopRef = useRef(0);
  const navigate = useNavigate();
  const location = useLocation();
  const pathname = location.pathname;
  const [currentUser, setCurrentUser] = useState(() => readUser());
  const user = currentUser;
  const { permissions: effectivePermissions, hasFetched: permsHasFetched } = useEffectivePermissions();

  // Live profile photo and storage synchronization across sessions and tabs
  useEffect(() => {
    let active = true;

    const fetchLiveUserPhoto = () => {
      const u = readUser();
      if (!u) return;
      const isAdminUser = u.isAdmin || String(u.role || "").toLowerCase().includes("admin") || u.roleType === "admin";
      if (isAdminUser) {
        apiClient.get("/api/Admin/profile").then(res => {
          if (!active) return;
          const dataObj = res.data?.data || res.data?.Data || res.data;
          const photo = dataObj?.photoPath || dataObj?.PhotoPath || dataObj?.photoUrl || dataObj?.PhotoUrl;
          if (photo && !isInvalidOrBrokenPhoto(photo)) {
            const current = readUser() || u;
            if (current.photoUrl !== photo) {
              const updated = { ...current, photoUrl: photo, photoPath: photo, photo: photo };
              try {
                if (localStorage.getItem("user")) localStorage.setItem("user", JSON.stringify(updated));
                if (sessionStorage.getItem("user")) sessionStorage.setItem("user", JSON.stringify(updated));
              } catch { }
              setCurrentUser(updated);
            }
          }
        }).catch(() => { });
      } else if (u.staffId) {
        apiClient.get(`/api/v1/staff/${u.staffId}`).then(res => {
          if (!active) return;
          const dataObj = res.data?.data || res.data?.Data || res.data;
          const photo = dataObj?.photoUrl || dataObj?.PhotoUrl || dataObj?.profilePhoto || dataObj?.ProfilePhoto || dataObj?.photoPath || dataObj?.PhotoPath;
          if (photo) {
            const current = readUser() || u;
            if (current.photoUrl !== photo) {
              const updated = { ...current, photoUrl: photo, photoPath: photo, photo: photo };
              try {
                if (localStorage.getItem("user")) localStorage.setItem("user", JSON.stringify(updated));
                if (sessionStorage.getItem("user")) sessionStorage.setItem("user", JSON.stringify(updated));
              } catch { }
              setCurrentUser(updated);
            }
          }
        }).catch(() => { });
      }
    };

    fetchLiveUserPhoto();

    const handleStorageUpdate = () => {
      if (!active) return;
      setCurrentUser(readUser());
    };

    window.addEventListener("storage", handleStorageUpdate);
    window.addEventListener("user-profile-updated", handleStorageUpdate);

    return () => {
      active = false;
      window.removeEventListener("storage", handleStorageUpdate);
      window.removeEventListener("user-profile-updated", handleStorageUpdate);
    };
  }, []);
  const isWarden = isWardenRole(user?.role, user) || pathname.startsWith("/warden");
  const isParent = !isWarden && (String(user?.role || "").toLowerCase() === "parent" || pathname.startsWith("/parent-dashboard"));
  const parentStudentId = isParent
    ? new URLSearchParams(location.search).get("studentId")
    : null;
  const isPrincipal = !isWarden && (isPrincipalRole(user?.role) || pathname.startsWith("/principal-dashboard"));
  const isExamCell = !isWarden && (isExamCellRole(user?.role) || pathname.startsWith("/exam-cell-dashboard"));
  const isCanteenManager = !isWarden && (isCanteenManagerRole(user?.role, user) || pathname.startsWith("/canteen-manager"));
  const isCashier = !isWarden && !isCanteenManager && (String(user?.role || "").toLowerCase() === "cashier" || pathname.startsWith("/cashier-dashboard"));
  const isInventory = !isWarden && !isParent && !isPrincipal && !isExamCell && !isCanteenManager && !isCashier && pathname.startsWith("/inventory-dashboard");
  const activeMenu = useMemo(() => {
    let base = menuOverride;
    if (!base) {
      if (isWarden) base = wardenMenu;
      else if (isParent) base = parentMenu;
      else if (isPrincipal) base = principalMenu;
      else if (isExamCell) base = examCellMenu;
      else if (isCanteenManager) base = canteenManagerMenu;
      else if (isCashier) base = cashierMenu;
      else if (isInventory) base = inventoryMenu;
      else base = menu;
    }
    let filtered = base;
    let resolvedPerms = null;
    if (user && !hasRole("SUPER_ADMIN", user) && !hasRole("ADMIN", user)) {
      resolvedPerms = permsHasFetched
        ? effectivePermissions
        : (effectivePermissions?.length ? effectivePermissions : (user.permissions ?? user.rolePermissions));
      if (Array.isArray(resolvedPerms)) {
        filtered = base
          .map((group) => ({
            ...group,
            items: (group.items || []).filter((item) => {
              // Strictly hide Roles & Permissions admin route from non-Admin/non-Super-Admin roles
              if (item.to === "/admin-dashboard/settings/roles-permissions") return false;
              if (!item.moduleKey || item.selfService) return true;
              return (
                can(item.moduleKey, ACTIONS.VIEW, resolvedPerms, user, item.screenKey) ||
                (item.legacyModuleKey && can(item.legacyModuleKey, ACTIONS.VIEW, resolvedPerms, user, item.screenKey))
              );
            }),
          }))
          .filter((group) => group.items.length > 0);
      }
    }
    // Admin and Principal sidebars expose one Canteen Management entry. The
    // individual canteen areas are available from the Canteen Management page,
    // keeping the main sidebar concise for both roles.
    if (!isCanteenManager && !isWarden && !isParent && !isExamCell && !isCashier && !isInventory && !menuOverride) {
      return filtered.map((group) =>
        group.section === "Campus Canteen"
          ? {
            ...group,
            items: [
              {
                to: "/admin-dashboard/canteen",
                label: "Canteen Management",
                icon: feeManagementIcon,
                moduleKey: "canteen-management",
              },
            ],
          }
          : group
      );
    }
    return filtered;
  }, [isWarden, isParent, isPrincipal, isExamCell, isCanteenManager, isCashier, isInventory, menuOverride, user, effectivePermissions, permsHasFetched]);
  const currentSearchIndex = useMemo(() => {
    if (searchIndexOverride) return searchIndexOverride;
    if (user && !hasRole("SUPER_ADMIN", user) && !hasRole("ADMIN", user)) {
      return createSearchIndex(activeMenu);
    }
    return menuOverride ? createSearchIndex(activeMenu) : isWarden ? wardenSearchIndex : isParent ? parentSearchIndex : isPrincipal ? createSearchIndex(activeMenu) : isExamCell ? examCellSearchIndex : createSearchIndex(activeMenu);
  }, [searchIndexOverride, user, menuOverride, activeMenu, isWarden, isParent, isPrincipal, isExamCell]);
  const resolvedProfilePath = profilePath || (isWarden ? "/warden-dashboard/profile" : isParent ? "/parent-dashboard/profile" : isExamCell ? "/exam-cell-dashboard/profile" : isCanteenManager ? "/canteen-manager/profile" : isCashier ? "/cashier-dashboard/profile" : isInventory ? "/inventory-dashboard/profile" : "/admin-dashboard/settings/my-profile");
  const resolvedSettingsPath = settingsPath === undefined ? (isWarden ? "/warden-dashboard/settings" : isParent ? "/parent-dashboard/settings" : isExamCell ? "/exam-cell-dashboard/settings" : isCanteenManager ? "/canteen-manager/settings" : isCashier ? "/cashier-dashboard/settings" : isInventory ? "/inventory-dashboard/settings" : "/dashboard/settings") : settingsPath;
  const canManageAcademicContext = !isParent && !isWarden && !isExamCell && !isCashier && !isInventory && !menuOverride;
  const pageMenuItem = useMemo(() => menuBreadcrumbForPath(pathname, activeMenu), [pathname, activeMenu]);
  const pageIcon = PAGE_TITLE_ICON_OVERRIDES[breadcrumbKey(title)] ?? pageIconForPathAlias(pathname) ?? menuIconForTitle(title, activeMenu) ?? pageMenuItem?.icon;
  const pageTitleNode = title ? <div className="cms-page-title">{pageIcon ? <PageTitleIcon icon={pageIcon} /> : null}<div className="cms-page-title-copy"><h1>{title}</h1>{subtitle ? <p>{subtitle}</p> : null}</div></div> : null;

  const navbarCampuses = useMemo(() => {
    if (Array.isArray(activeCampuses) && activeCampuses.length > 0) return activeCampuses;
    return (campuses || []).filter((c) => c && c.isActive !== false && String(c.status || "").toLowerCase() !== "inactive");
  }, [activeCampuses, campuses]);

  const resolvedBreadcrumb = useMemo(() => {
    const provided = Array.isArray(breadcrumb) ? breadcrumb : [];
    const menuLabels = pageMenuItem?.labels ?? [];
    return uniqueBreadcrumbLabels(provided.length ? provided : menuLabels, title);
  }, [breadcrumb, pageMenuItem, title]);
  const reimbursementCampusId = selectedCampus?.campusId ?? selectedCampus?.id;

  // Synchronize Campus Join dynamically without tearing down SignalR socket
  useEffect(() => {
    if (reimbursementCampusId) {
      notificationHubService.joinCampus(reimbursementCampusId);
    }
  }, [reimbursementCampusId]);

  const rawEmail = user?.email;
  const profileEmail = Array.isArray(rawEmail) ? (rawEmail[0] || "Admin@CMS.com") : (rawEmail || "Admin@CMS.com");
  const profileName = user?.name && user.name !== user?.email ? user.name : (user?.fullName || (isWarden ? "Hostel Warden" : isExamCell ? "Exam Cell" : "CMS Admin"));
  const profileRole = isWarden ? (user?.designation || "Hostel Warden") : isExamCell ? (user?.designation || "Exam Cell") : (user?.designation || user?.role || "admin");

  const [adminPhotoError, setAdminPhotoError] = useState(false);
  const activeAdminPhoto = useMemo(() => {
    const isTenantCollege = Boolean(user?.collegeId && Number(user.collegeId) > 1);
    let savedAdminProfile = null;
    if (!isTenantCollege) {
      try {
        savedAdminProfile = JSON.parse(localStorage.getItem("cms_admin_profile") || "null");
      } catch { }
    }
    const rawPhoto = (
      user?.photoUrl ||
      user?.photoPath ||
      user?.photo ||
      (!isTenantCollege ? savedAdminProfile?.photo : null) ||
      (!isTenantCollege && typeof window !== "undefined" ? localStorage.getItem("cms_admin_photo") : null) ||
      null
    );
    if (!rawPhoto || typeof rawPhoto !== "string" || isInvalidOrBrokenPhoto(rawPhoto)) return null;
    const trimmed = rawPhoto.trim();
    if (!trimmed || isInvalidOrBrokenPhoto(trimmed)) return null;
    if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
      if (env.useDevProxy && trimmed.includes("/uploads/")) {
        const uploadPath = trimmed.slice(trimmed.indexOf("/uploads/"));
        return isInvalidOrBrokenPhoto(uploadPath) ? null : uploadPath;
      }
      return isInvalidOrBrokenPhoto(trimmed) ? null : trimmed;
    }
    if (trimmed.startsWith("data:") || trimmed.startsWith("blob:")) {
      return trimmed;
    }
    const uploadPath = trimmed.startsWith("/") ? trimmed : `/${trimmed}`;
    if (env.useDevProxy && uploadPath.startsWith("/uploads/")) {
      return isInvalidOrBrokenPhoto(uploadPath) ? null : uploadPath;
    }
    const apiBase = (env.apiBaseUrl || "http://13.233.170.28:5000").replace(/\/$/, "");
    const candidate = `${apiBase}${uploadPath}`;
    return isInvalidOrBrokenPhoto(candidate) ? null : candidate;
  }, [user]);

  useEffect(() => {
    setAdminPhotoError(false);
  }, [activeAdminPhoto]);

  const rememberSidebarScroll = () => {
    const scrollTop = sidebarNavRef.current?.scrollTop || 0;
    savedScrollTopRef.current = scrollTop;
    try {
      sessionStorage.setItem(SIDEBAR_SCROLL_KEY, String(scrollTop));
    } catch {
      // Session storage can be unavailable in private browsing modes.
    }
  };

  useEffect(() => {
    let storedScrollTop = savedScrollTopRef.current;
    try {
      const stored = Number(sessionStorage.getItem(SIDEBAR_SCROLL_KEY));
      storedScrollTop = Number.isFinite(stored) ? stored : storedScrollTop;
    } catch {
      storedScrollTop = savedScrollTopRef.current;
    }
    savedScrollTopRef.current = storedScrollTop;
    const frame = requestAnimationFrame(() => {
      if (sidebarNavRef.current) sidebarNavRef.current.scrollTop = savedScrollTopRef.current;
    });
    return () => cancelAnimationFrame(frame);
  }, [pathname]);
  useEffect(() => {
    if ((pathname.startsWith("/admin-dashboard/faculty") || pathname.startsWith("/dashboard/faculty"))) setFacultyOpen(true);
  }, [pathname, setFacultyOpen]);
  useEffect(() => {
    if (
      (pathname.startsWith("/admin-dashboard/attendance/") || pathname.startsWith("/dashboard/attendance/")) ||
      pathname.startsWith("/exam-cell-dashboard/attendance") ||
      pathname.startsWith("/exam-cell-dashboard/check-in-out")
    ) {
      setAttendanceOpen(true);
    }
  }, [pathname]);
  useEffect(() => {
    if ((pathname.startsWith("/admin-dashboard/settings") || pathname.startsWith("/dashboard/settings"))) setSettingsOpen(true);
  }, [pathname]);

  useEffect(() => {
    const onPointer = (e) => {
      if (actionsRef.current && !actionsRef.current.contains(e.target)) {
        setNotifOpen(false);
        setProfileOpen(false);
      }
      if (searchRef.current && !searchRef.current.contains(e.target)) setSearchOpen(false);
      if (campusRef.current && !campusRef.current.contains(e.target)) setCampusOpen(false);
      if (boardRef.current && !boardRef.current.contains(e.target)) setBoardOpen(false);
      if (yearRef.current && !yearRef.current.contains(e.target)) setYearOpen(false);
      if (contextModalRef.current && !contextModalRef.current.contains(e.target)) setContextModalOpen(false);
    };
    const onKey = (e) => {
      if (e.key === "Escape") {
        setNotifOpen(false);
        setContextModalOpen(false);
        setProfileOpen(false);
        setSearchOpen(false);
        setCampusOpen(false);
        setBoardOpen(false);
        setYearOpen(false);
      }
    };
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("touchstart", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("touchstart", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, []);

  const suggestions = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = q ? currentSearchIndex.filter((i) => i.label.toLowerCase().includes(q)) : currentSearchIndex;
    return list.slice(0, 8);
  }, [query, currentSearchIndex]);

  const goTo = (to) => {
    rememberSidebarScroll();
    setSearchOpen(false);
    setQuery("");
    navigate(to);
  };

  const closeOnMobile = () => {
    rememberSidebarScroll();
    if (typeof window !== "undefined" && window.innerWidth <= 992) setNavOpen(false);
  };

  const logout = () => {
    notificationHubService.disconnect();
    clearAuthSession();
    setProfileOpen(false);
    navigate("/login", { replace: true });
  };

  const isActive = (to) => {
    const [basePath, searchStr] = to.split("?");
    if (basePath === "/admin-dashboard" || basePath === "/dashboard") return pathname === "/admin-dashboard" || pathname === "/dashboard";
    if (basePath === "/admin-dashboard/canteen") return pathname === "/admin-dashboard/canteen" || pathname === "/admin-dashboard/canteen/";
    if (basePath === "/canteen-manager") return pathname === "/canteen-manager" || pathname === "/canteen-manager/";
    if (basePath === "/cashier-dashboard") return pathname === "/cashier-dashboard" || pathname === "/cashier-dashboard/";
    if (basePath === "/inventory-dashboard") return pathname === "/inventory-dashboard" || pathname === "/inventory-dashboard/";
    if (basePath === "/accountant-dashboard") return pathname === "/accountant-dashboard";
    if (basePath === "/accountant-dashboard/payroll") return pathname === basePath || pathname === `${basePath}/`;
    if (basePath === "/parent-dashboard") return pathname === "/parent-dashboard";
    if (basePath === "/warden-dashboard") return pathname === "/warden-dashboard" || pathname === "/warden-dashboard/" || pathname === "/warden-dashboard/overview";
    if (basePath === "/exam-cell-dashboard") return pathname === "/exam-cell-dashboard";
    if (basePath === "/non-teaching-dashboard") return pathname === "/non-teaching-dashboard" || pathname === "/non-teaching-dashboard/";
    if (basePath === "/canteen-staff-dashboard") {
      const cleanPath = pathname.replace(/\/+$/, "") || "/";
      return cleanPath === "/canteen-staff-dashboard" || cleanPath === "/canteen-staff-dashboard/dashboard";
    }
    if (basePath === "/canteen-staff-dashboard/inventory") {
      const cleanPath = pathname.replace(/\/+$/, "") || "/";
      if (cleanPath === "/canteen-staff-dashboard/inventory/expiry" || cleanPath.startsWith("/canteen-staff-dashboard/inventory/expiry/")) {
        return false;
      }
      return cleanPath === "/canteen-staff-dashboard/inventory" || cleanPath.startsWith("/canteen-staff-dashboard/inventory/");
    }
    if (basePath === "/admin-dashboard/settings" || basePath === "/dashboard/settings") {
      return (pathname === "/admin-dashboard/settings" || pathname === "/dashboard/settings") || (pathname === "/admin-dashboard/settings/general" || pathname === "/dashboard/settings/general");
    }
    if (basePath === "/hostel" || basePath === "/admin-dashboard/hostel" || basePath === "/dashboard/hostel") {
      return pathname.startsWith("/hostel") || pathname.startsWith("/admin-dashboard/hostel") || pathname.startsWith("/dashboard/hostel");
    }
    if (to === "/exam-cell-dashboard/exams") {
      return (
        pathname === "/exam-cell-dashboard/exams" ||
        pathname.startsWith("/exam-cell-dashboard/exams/") ||
        pathname === "/exam-cell-dashboard/exam-timetable"
      );
    }
    if (to === "/exam-cell-dashboard/marks-entry") {
      return (
        pathname === "/exam-cell-dashboard/marks-entry" ||
        pathname.startsWith("/exam-cell-dashboard/marks-entry/") ||
        pathname === "/exam-cell-dashboard/marks-verification"
      );
    }
    if (to === "/exam-cell-dashboard/results") {
      return (
        pathname === "/exam-cell-dashboard/results" ||
        pathname.startsWith("/exam-cell-dashboard/results/") ||
        pathname === "/exam-cell-dashboard/publish-results"
      );
    }
    if (to === "/exam-cell-dashboard/attendance") {
      return (
        pathname === "/exam-cell-dashboard/attendance" ||
        pathname.startsWith("/exam-cell-dashboard/attendance/")
      );
    }
    if (to === "/exam-cell-dashboard/check-in-out") {
      return pathname === "/exam-cell-dashboard/check-in-out" || pathname === "/exam-cell-dashboard/my-attendance";
    }
    if (searchStr && !location.search.includes(searchStr)) return false;

    if (basePath === "/admin-dashboard/attendance" || basePath === "/dashboard/attendance" || basePath === "/admin-dashboard/attendance/student" || basePath === "/dashboard/attendance/student") {
      if ((pathname.startsWith("/admin-dashboard/attendance/staff") || pathname.startsWith("/dashboard/attendance/staff"))) return false;
      return (
        pathname === "/dashboard/attendance" ||
        pathname === "/dashboard/attendance/student" ||
        pathname.startsWith("/dashboard/attendance/student/")
      );
    }

    if (basePath === "/admin-dashboard/attendance/staff" || basePath === "/dashboard/attendance/staff") {
      return (
        pathname === "/dashboard/attendance/staff" ||
        pathname.startsWith("/dashboard/attendance/staff/")
      );
    }

    const pathMatch = pathname === basePath || pathname.startsWith(`${basePath}/`);
    if (!pathMatch) return false;
    return true;
  };

  return (
    <div
      className={`cms-shell ${isPrincipal ? "is-principal-workspace" : ""} ${ready ? "is-ready" : ""} ${navOpen ? "" : "nav-closed"}`}
      data-dashboard-palette={palette}
      style={{
        "--cms-current-sidebar-w": navOpen ? "var(--cms-sidebar-w, 218px)" : "var(--cms-sidebar-collapsed-w, 70px)",
      }}
    >
      <aside className={`cms-sidebar ${ready && navOpen ? "is-open" : ""}`}>
        <div className="cms-brand">
          <CampusBrandImage className="cms-brand-logo" src={pirnavCollegesLogo} alt="Pirnav Colleges" />
          <img className="cms-brand-crest" src={pirnavCollegeCrest} alt="Pirnav Colleges" />
        </div>
        <nav className="cms-nav" ref={sidebarNavRef} onScroll={rememberSidebarScroll}>
          {(() => {
            const isDashboardItem = (item) =>
              String(item?.label || "").trim().toLowerCase() === "dashboard";
            const standaloneDashboardItems = activeMenu.flatMap((g) => g.items.filter(isDashboardItem));
            const groupedMenu = activeMenu
              .map((g) => ({ ...g, items: g.items.filter((item) => !isDashboardItem(item)) }))
              .filter((g) => g.items.length > 0);
            return (
              <>
                {standaloneDashboardItems.map((item) => {
                  const active = isActive(item.to);
                  return (
                    <Link
                      key={item.to}
                      to={item.to}
                      title={navOpen ? undefined : item.label}
                      className={`cms-nav-link ${active ? "is-active" : ""}`}
                      style={{ marginTop: 4 }}
                      onClick={closeOnMobile}
                    >
                      <SidebarIcon icon={item.icon} />
                      <span className="cms-nav-label">{item.label}</span>
                    </Link>
                  );
                })}
                {groupedMenu.map((group) => {
            const hasActiveItem = group.items.some(
              (item) => isActive(item.to) || (Array.isArray(item.children) && item.children.some((c) => isActive(c.to)))
            );
            const isGroupOpen = openNavGroups[group.section] !== undefined ? openNavGroups[group.section] : hasActiveItem;
            return (
            <div key={group.section}>
              <button
                type="button"
                className={`cms-nav-group ${isGroupOpen ? "is-open" : ""}`}
                aria-expanded={isGroupOpen}
                onClick={() => setOpenNavGroups((prev) => ({ ...prev, [group.section]: !isGroupOpen }))}
              >
                <span>{group.section}</span>
                <ChevronDown size={13} className="cms-nav-group-chevron" />
              </button>
              <div className={`cms-nav-group-panel ${isGroupOpen ? "is-open" : ""}`}>
                <div className="cms-nav-group-panel-inner">
              {group.items.map((item) => {
                const active = isActive(item.to);
                if (item.isLogout) {
                  return (
                    <button
                      key={item.to}
                      type="button"
                      className="cms-nav-link"
                      style={{ width: "100%", background: "none", border: "none", cursor: "pointer", textAlign: "left", font: "inherit", color: "inherit" }}
                      onClick={() => {
                        closeOnMobile();
                        logout();
                      }}
                    >
                      <SidebarIcon icon={item.icon} />
                      <span className="cms-nav-label">{item.label}</span>
                    </button>
                  );
                }
                if (item.children) {
                  const isFacultyMenu = (item.to === "/admin-dashboard/faculty" || item.to === "/dashboard/faculty");
                  const isAttendanceMenu = (item.to === "/admin-dashboard/attendance" || item.to === "/admin-dashboard/attendance/student" || item.to === "/dashboard/attendance" || item.to === "/dashboard/attendance/student") || item.to === "/exam-cell-dashboard/attendance" || item.to.includes("attendance");
                  const isSettingsMenu = (item.to === "/admin-dashboard/settings" || item.to === "/dashboard/settings");
                  const isOpen = isFacultyMenu ? facultyOpen : isAttendanceMenu ? attendanceOpen : isSettingsMenu ? settingsOpen : false;
                  const setOpen = isFacultyMenu ? setFacultyOpen : isAttendanceMenu ? setAttendanceOpen : isSettingsMenu ? setSettingsOpen : () => { };
                  const childIsActive = (child) => isActive(child.to);
                  return (
                    <div key={item.to} className={isAttendanceMenu || isSettingsMenu ? "cms-nav-branch cms-attendance-branch" : "cms-nav-branch"}>
                      <div className="cms-nav-parent">
                        <Link
                          to={item.to}
                          title={navOpen ? undefined : item.label}
                          className={`cms-nav-link ${active || item.children.some(childIsActive) ? "is-active" : ""}`}
                          onClick={(event) => {
                            if (isAttendanceMenu) {
                              if ((item.to === "/admin-dashboard/attendance" || item.to === "/admin-dashboard/attendance/student" || item.to === "/dashboard/attendance" || item.to === "/dashboard/attendance/student")) {
                                event.preventDefault();
                                setOpen((v) => !v);
                              } else {
                                if (pathname === item.to) {
                                  setOpen((v) => !v);
                                } else {
                                  setOpen(true);
                                }
                              }
                            } else {
                              setAttendanceOpen(false);
                            }
                            closeOnMobile();
                          }}
                        >
                          <SidebarIcon icon={item.icon} />
                          <span className="cms-nav-label">{item.label}</span>
                        </Link>
                        <button type="button" className={`cms-nav-caret ${isOpen ? "is-open" : ""}`} aria-label={`${isOpen ? "Collapse" : "Expand"} ${item.label}`} aria-expanded={isOpen} onClick={() => { if (!isAttendanceMenu) setAttendanceOpen(false); setOpen((v) => !v); }}>
                          <ChevronDown size={15} />
                        </button>
                      </div>
                      {isOpen
                        ? item.children.map((child) => {
                          return (
                            <Link
                              key={child.to}
                              to={child.to}
                              title={navOpen ? undefined : child.label}
                              className={`cms-nav-link cms-nav-sub ${childIsActive(child) ? "is-active" : ""}`}
                              onClick={closeOnMobile}
                            >
                              <SidebarIcon icon={child.icon} sub />
                              <span className="cms-nav-label">{child.label}</span>
                            </Link>
                          );
                        })
                        : null}
                    </div>
                  );
                }
                const linkTarget = (isParent && item.to.startsWith("/parent-dashboard") && parentStudentId)
                  ? `${item.to}?studentId=${encodeURIComponent(parentStudentId)}`
                  : item.to;

                return (
                  <Link
                    key={item.to}
                    to={linkTarget}
                    title={navOpen ? undefined : item.label}
                    className={`cms-nav-link ${active ? "is-active" : ""}`}
                    onClick={() => { setAttendanceOpen(false); closeOnMobile(); }}
                  >
                    <SidebarIcon icon={item.icon} />
                    <span className="cms-nav-label">
                      {(item.to === "/admin-dashboard/board-academic-year" || item.to === "/dashboard/board-academic-year") ? <>Board &amp; Academic Year<br />Management</> : item.label}
                    </span>
                  </Link>
                );
              })}
                </div>
              </div>
            </div>
            );
          })}
              </>
            );
          })()}
        </nav>
      </aside>

      <div className={`cms-backdrop-mobile ${ready && navOpen ? "is-open" : ""}`} onClick={() => setNavOpen(false)} />

      <div className="cms-main">
        <header className="cms-topbar">
          <button
            className="cms-icon-btn cms-menu-toggle"
            type="button"
            onClick={() => setNavOpen((open) => !open)}
            aria-label={navOpen ? "Close sidebar" : "Open sidebar"}
            aria-expanded={navOpen}
          >
            <NavbarIcon src={navbarMenuIcon} />
          </button>
          <div className="cms-search-wrap" ref={searchRef}>
            <div className="cms-search-top">
              <NavbarIcon src={navbarSearchIcon} />
              <input placeholder="Search pages and modules..." value={query} onChange={(e) => { setQuery(e.target.value); setSearchOpen(true); }} onFocus={() => setSearchOpen(true)} aria-label="Search pages" />
            </div>
            {searchOpen ? (
              <div className="cms-search-panel">
                {suggestions.length ? suggestions.map((s) => (
                  <button key={s.to} type="button" className="cms-search-item" onMouseDown={(e) => e.preventDefault()} onClick={() => goTo(s.to)}>
                    <span>{s.label}</span><small>{s.section}</small>
                  </button>
                )) : <div className="cms-search-empty">No matching pages</div>}
              </div>
            ) : null}
          </div>

          <div className="cms-top-actions" ref={actionsRef}>
            {topSelectorsSlot !== null ? (
              topSelectorsSlot
            ) : (
              <>
                <div className="cms-academic-dropdown-wrap cms-context-compact-wrap" ref={contextModalRef}>
                  <button
                    type="button"
                    className={`cms-academic-btn cms-context-compact-btn ${contextModalOpen ? "is-open" : ""}`}
                    onClick={() => {
                      setContextModalOpen((v) => !v);
                      setCampusOpen(false);
                      setBoardOpen(false);
                      setYearOpen(false);
                      setNotifOpen(false);
                      setProfileOpen(false);
                    }}
                    aria-label="Select Campus, Board and Academic Year"
                    aria-expanded={contextModalOpen}
                  >
                    <div className="cms-academic-btn-icon">
                      <Building2 size={15} color="var(--cms-primary)" />
                    </div>
                    <div className="cms-academic-btn-text">
                      <span className="cms-academic-btn-label">{compactExtraSummary ? "Context" : "Campus & Year"}</span>
                      <span className="cms-academic-btn-value">
                        {(selectedCampus?.code || selectedCampus?.name || "Campus")} • {(selectedAcademicYear?.name || selectedAcademicYear?.label || selectedAcademicYear?.code || "Year")}{compactExtraSummary}
                      </span>
                    </div>
                    <ChevronDown size={12} className="cms-academic-btn-arrow" />
                  </button>

                  {contextModalOpen && (
                    <div
                      ref={contextModalPanelRef}
                      onScroll={updateContextModalScrollHint}
                      className="cms-academic-dropdown-panel cms-context-modal"
                      role="dialog"
                      aria-label="Select Campus, Board and Academic Year"
                    >
                      <div className="cms-context-modal-sections">
                        {/* Campus Section */}
                        <div className="cms-context-modal-section">
                          <div className="cms-academic-panel-header">Select Campus Branch</div>
                          <div className="cms-academic-panel-list">
                            {!navbarCampuses?.length ? (
                              <div className="cms-academic-panel-empty">No active campuses available</div>
                            ) : (
                              navbarCampuses.map((c) => {
                                const isSelected =
                                  String(selectedCampus?.id) === String(c.id) ||
                                  String(selectedCampus?.campusId) === String(c.campusId) ||
                                  (selectedCampus?.code && selectedCampus.code === c.code);
                                return (
                                  <button
                                    key={c.id ?? c.campusId}
                                    type="button"
                                    className={`cms-academic-panel-item ${isSelected ? "is-selected" : ""}`}
                                    onClick={() => setSelectedCampus(c)}
                                  >
                                    <div style={{ display: "flex", flexDirection: "column", gap: "1px", textAlign: "left" }}>
                                      <span className="cms-academic-item-name" title={c.name}>{c.name}</span>
                                      {c.code && <span style={{ fontSize: "10.5px", color: "var(--cms-muted)" }}>{c.code}</span>}
                                    </div>
                                    {isSelected && <CheckCircle2 size={15} className="cms-academic-check" />}
                                  </button>
                                );
                              })
                            )}
                          </div>
                          {canManageAcademicContext && (
                            <div className="cms-academic-panel-footer">
                              <button
                                type="button"
                                className="cms-academic-manage-btn"
                                onClick={() => {
                                  setContextModalOpen(false);
                                  navigate("/admin-dashboard/settings/campus-configuration");
                                }}
                              >
                                <Settings size={13} /> Manage Campuses
                              </button>
                            </div>
                          )}
                        </div>

                        {/* Board Section */}
                        {showBoardSelector && (
                          <div className="cms-context-modal-section">
                            <div className="cms-academic-panel-header">Select Board</div>
                            <div className="cms-academic-panel-list">
                              {boardsLoading ? (
                                <div className="cms-academic-panel-empty">Loading boards...</div>
                              ) : !boards?.length ? (
                                <div className="cms-academic-panel-empty">{boardsError ? "Failed to load boards" : "No boards available"}</div>
                              ) : (
                                boards.map((b) => {
                                  const normalize = (val) => String(val ?? "").trim().toLowerCase();
                                  const selectedBoardId = selectedBoard?.boardId ?? selectedBoard?.BoardId ?? selectedBoard?.id;
                                  const optionBoardId = b.boardId ?? b.BoardId ?? b.id;
                                  const isSelected =
                                    selectedBoardId != null && optionBoardId != null ? String(selectedBoardId) === String(optionBoardId) :
                                      normalize(selectedBoard?.code) === normalize(b.code) ||
                                      normalize(selectedBoard?.name) === normalize(b.name) ||
                                      normalize(selectedBoard?.boardName) === normalize(b.boardName);
                                  return (
                                    <button
                                      key={b.id || b.code}
                                      type="button"
                                      disabled={isParent || isWarden}
                                      className={`cms-academic-panel-item ${isSelected ? "is-selected" : ""}`}
                                      onClick={() => setSelectedBoard(b)}
                                    >
                                      <span className="cms-academic-item-name cms-board-option-name" title={b.name || b.boardName || b.label || b.code}>
                                        {b.name || b.boardName || b.label || b.code}
                                      </span>
                                      {isSelected && <CheckCircle2 size={15} className="cms-academic-check" />}
                                    </button>
                                  );
                                })
                              )}
                            </div>
                            {canManageAcademicContext && (
                              <div className="cms-academic-panel-footer">
                                <button
                                  type="button"
                                  className="cms-academic-manage-btn"
                                  onClick={() => {
                                    setContextModalOpen(false);
                                    navigate("/admin-dashboard/board-academic-year?tab=boards");
                                  }}
                                >
                                  <Settings size={13} /> Manage Boards
                                </button>
                              </div>
                            )}
                          </div>
                        )}

                        {/* Academic Year Section */}
                        <div className="cms-context-modal-section">
                          <div className="cms-academic-panel-header">Select Academic Year</div>
                          <div className="cms-academic-panel-list">
                            {academicYearsLoading ? (
                              <div className="cms-academic-panel-empty">Loading years...</div>
                            ) : !academicYears?.length ? (
                              <div className="cms-academic-panel-empty">{academicYearsError ? "Failed to load years" : "No academic years"}</div>
                            ) : (
                              academicYears.map((y) => {
                                const normalize = (val) => String(val ?? "").trim().toLowerCase();
                                const selectedYearId = selectedAcademicYear?.academicYearId ?? selectedAcademicYear?.AcademicYearId ?? selectedAcademicYear?.id;
                                const optionYearId = y.academicYearId ?? y.AcademicYearId ?? y.id;
                                const isSelected =
                                  selectedYearId != null && optionYearId != null ? String(selectedYearId) === String(optionYearId) :
                                    normalize(selectedAcademicYear?.code) === normalize(y.code) ||
                                    normalize(selectedAcademicYear?.name) === normalize(y.name) ||
                                    normalize(selectedAcademicYear?.label) === normalize(y.label);
                                return (
                                  <button
                                    key={y.id || y.code}
                                    type="button"
                                    disabled={isParent || isWarden}
                                    className={`cms-academic-panel-item ${isSelected ? "is-selected" : ""}`}
                                    onClick={() => setSelectedAcademicYear(y)}
                                  >
                                    <span className="cms-academic-item-name">{y.name || y.label || y.code}</span>
                                    {isSelected && <CheckCircle2 size={15} className="cms-academic-check" />}
                                  </button>
                                );
                              })
                            )}
                          </div>
                          {canManageAcademicContext && (
                            <div className="cms-academic-panel-footer">
                              <button
                                type="button"
                                className="cms-academic-manage-btn"
                                onClick={() => {
                                  setContextModalOpen(false);
                                  navigate("/admin-dashboard/board-academic-year?tab=academic-years");
                                }}
                              >
                                <Settings size={13} /> Manage Academic Years
                              </button>
                            </div>
                          )}
                        </div>
                        {typeof compactExtraSlot === "function" ? compactExtraSlot(() => setContextModalOpen(false)) : compactExtraSlot}
                      </div>
                      {contextModalCanScrollDown && (
                        <button
                          type="button"
                          className="cms-context-scroll-hint"
                          aria-label="Scroll down for more options"
                          onClick={() => {
                            contextModalPanelRef.current?.scrollBy({ top: 120, behavior: "smooth" });
                          }}
                        >
                          <ChevronDown size={14} />
                        </button>
                      )}
                    </div>
                  )}
                </div>
                <div className="cms-academic-selectors">
                  {/* Campus Selector */}
                  <div className="cms-academic-dropdown-wrap" ref={campusRef}>
                    <button
                      type="button"
                      className={`cms-academic-btn ${campusOpen ? "is-open" : ""}`}
                      onClick={() => {
                        setCampusOpen((v) => !v);
                        setBoardOpen(false);
                        setYearOpen(false);
                        setNotifOpen(false);
                        setProfileOpen(false);
                      }}
                      disabled={!navbarCampuses?.length}
                      aria-label="Select Campus"
                      aria-expanded={campusOpen}
                    >
                      <div className="cms-academic-btn-icon">
                        {pathname.startsWith("/admin-dashboard") && !isCanteenManager ? <NavbarIcon src={sectionsIcon} /> : <Building2 size={16} color="var(--cms-primary)" />}
                      </div>
                      <div className="cms-academic-btn-text">
                        <span className="cms-academic-btn-label">Campus</span>
                        <span className="cms-academic-btn-value" title={selectedCampus?.name || selectedCampus?.code || "No Campus"}>
                          {selectedCampus?.name || selectedCampus?.code || "No Campus"}
                        </span>
                      </div>
                      <ChevronDown size={12} className="cms-academic-btn-arrow" />
                    </button>

                    {campusOpen && (
                      <div className="cms-academic-dropdown-panel">
                        <div className="cms-academic-panel-header">Select Campus Branch</div>
                        <div className="cms-academic-panel-list">
                          {!navbarCampuses?.length ? (
                            <div className="cms-academic-panel-empty">No active campuses available</div>
                          ) : (
                            navbarCampuses.map((c) => {
                              const isSelected =
                                String(selectedCampus?.id) === String(c.id) ||
                                String(selectedCampus?.campusId) === String(c.campusId) ||
                                (selectedCampus?.code && selectedCampus.code === c.code);
                              return (
                                <button
                                  key={c.id}
                                  type="button"
                                  className={`cms-academic-panel-item ${isSelected ? "is-selected" : ""}`}
                                  onClick={() => {
                                    setSelectedCampus(c);
                                    setCampusOpen(false);
                                  }}
                                >
                                  <div style={{ display: "flex", flexDirection: "column", gap: "2px", textAlign: "left" }}>
                                    <span className="cms-academic-item-name" title={c.name}>{c.name}</span>
                                    <span style={{ fontSize: "11px", color: "var(--cms-muted)" }}>{c.code}</span>
                                  </div>
                                  {isSelected && <CheckCircle2 size={16} className="cms-academic-check" />}
                                </button>
                              );
                            })
                          )}
                        </div>
                        {canManageAcademicContext ? <div className="cms-academic-panel-footer">
                          <button
                            type="button"
                            className="cms-academic-manage-btn"
                            onClick={() => {
                              setCampusOpen(false);
                              navigate("/admin-dashboard/settings/campus-configuration");
                            }}
                          >
                            <Settings size={14} /> Manage Campuses
                          </button>
                        </div> : null}
                      </div>
                    )}
                  </div>

                  {/* Board Selector */}
                  {showBoardSelector && (
                    <div className="cms-academic-dropdown-wrap" ref={boardRef}>
                      {isParent || isWarden ? (
                        <div
                          className="cms-academic-btn cms-board-selector-btn"
                          style={{ cursor: "default", userSelect: "none" }}
                          aria-label="Board"
                          title={selectedBoardName}
                        >
                          <div className="cms-academic-btn-icon">
                            <NavbarIcon src={navbarBoardIcon} />
                          </div>
                          <div className="cms-academic-btn-text">
                            <span className="cms-academic-btn-label">Board</span>
                            <span
                              className="cms-academic-btn-value"
                              title={selectedBoardName}
                            >
                              {selectedBoardName}
                            </span>
                          </div>
                        </div>
                      ) : (
                        <button
                          type="button"
                          className={`cms-academic-btn cms-board-selector-btn ${boardOpen ? "is-open" : ""}`}
                          onClick={() => {
                            setBoardOpen((v) => !v);
                            setYearOpen(false);
                            setNotifOpen(false);
                            setProfileOpen(false);
                          }}
                          disabled={boardsLoading || !boards.length}
                          aria-label="Select Board"
                          aria-expanded={boardOpen}
                          title={selectedBoardName}
                        >
                          <div className="cms-academic-btn-icon">
                            <NavbarIcon src={navbarBoardIcon} />
                          </div>
                          <div className="cms-academic-btn-text">
                            <span className="cms-academic-btn-label">Board</span>
                            <span className="cms-academic-btn-value" title={selectedBoardName}>
                              {selectedBoard?.name || selectedBoard?.boardName || selectedBoard?.label || selectedBoard?.code || (boardsLoading ? "Loading boards..." : boardsError ? "Unable to load boards" : "No Board")}
                            </span>
                          </div>
                          <ChevronDown size={12} className="cms-academic-btn-arrow" />
                        </button>
                      )}

                      {!isParent && !isWarden && boardOpen && (
                        <div className="cms-academic-dropdown-panel">
                          <div className="cms-academic-panel-header">Select Board</div>
                          <div className="cms-academic-panel-list">
                            {boardsLoading ? <div className="cms-academic-panel-empty">Loading boards...</div> : !boards.length ? <div className="cms-academic-panel-empty">{boardsError || "No active boards available"}</div> : boards.map((b) => {
                              const isSelected =
                                selectedBoard?.code === b.code || selectedBoard?.id === b.id || selectedBoard?.name === b.name || selectedBoard?.boardName === b.boardName;
                              return (
                                <button
                                  key={b.id || b.code}
                                  type="button"
                                  className={`cms-academic-panel-item ${isSelected ? "is-selected" : ""}`}
                                  onClick={() => {
                                    setSelectedBoard(b);
                                    setBoardOpen(false);
                                  }}
                                >
                                  <span className="cms-academic-item-name cms-board-option-name" title={b.name || b.boardName || b.label || b.code}>
                                    {b.name || b.boardName || b.label || b.code}
                                  </span>
                                  {isSelected && <CheckCircle2 size={16} className="cms-academic-check" />}
                                </button>
                              );
                            })}
                          </div>
                          {canManageAcademicContext ? <div className="cms-academic-panel-footer">
                            <button
                              type="button"
                              className="cms-academic-manage-btn"
                              onClick={() => {
                                setBoardOpen(false);
                                navigate("/admin-dashboard/board-academic-year?tab=boards");
                              }}
                            >
                              <Settings size={14} /> Manage Boards
                            </button>
                          </div> : null}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Academic Year Selector */}
                  <div className="cms-academic-dropdown-wrap" ref={yearRef}>
                    <button
                      type="button"
                      className={`cms-academic-btn ${yearOpen ? "is-open" : ""}`}
                      onClick={() => {
                        setYearOpen((v) => !v);
                        setBoardOpen(false);
                        setNotifOpen(false);
                        setProfileOpen(false);
                      }}
                      disabled={academicYearsLoading || !academicYears.length}
                      aria-label="Select Academic Year"
                      aria-expanded={yearOpen}
                    >
                      <div className="cms-academic-btn-icon">
                        <NavbarIcon src={navbarAcademicYearIcon} />
                      </div>
                      <div className="cms-academic-btn-text">
                        <span className="cms-academic-btn-label">Academic Year</span>
                        <span className="cms-academic-btn-value">{selectedAcademicYear?.name || selectedAcademicYear?.label || selectedAcademicYear?.code || (academicYearsLoading ? "Loading years..." : academicYearsError ? "Unable to load years" : "No Active Academic Year")}</span>
                      </div>
                      <ChevronDown size={12} className="cms-academic-btn-arrow" />
                    </button>

                    {yearOpen && (
                      <div className="cms-academic-dropdown-panel">
                        <div className="cms-academic-panel-header">Select Academic Year</div>
                        <div className="cms-academic-panel-list">
                          {academicYearsLoading ? <div className="cms-academic-panel-empty">Loading academic years...</div> : !academicYears.length ? <div className="cms-academic-panel-empty">{academicYearsError || "No active academic years available"}</div> : academicYears.map((y) => {
                            const normalize = (s) => String(s || "").trim().replace(/[–—]/g, "-").replace(/\s+/g, "");
                            const selectedYearId = selectedAcademicYear?.academicYearId ?? selectedAcademicYear?.AcademicYearId ?? selectedAcademicYear?.id;
                            const optionYearId = y.academicYearId ?? y.AcademicYearId ?? y.id;
                            const isSelected =
                              selectedYearId != null && optionYearId != null ? String(selectedYearId) === String(optionYearId) :
                                normalize(selectedAcademicYear?.code) === normalize(y.code) ||
                                normalize(selectedAcademicYear?.name) === normalize(y.name) ||
                                normalize(selectedAcademicYear?.label) === normalize(y.label);
                            return (
                              <button
                                key={y.id || y.code}
                                type="button"
                                className={`cms-academic-panel-item ${isSelected ? "is-selected" : ""}`}
                                onClick={() => {
                                  setSelectedAcademicYear(y);
                                  setYearOpen(false);
                                }}
                              >
                                <span className="cms-academic-item-name">{y.name || y.label || y.code}</span>
                                {isSelected && <CheckCircle2 size={16} className="cms-academic-check" />}
                              </button>
                            );
                          })}
                        </div>
                        {canManageAcademicContext && (
                          <div className="cms-academic-panel-footer">
                            <button
                              type="button"
                              className="cms-academic-manage-btn"
                              onClick={() => {
                                setYearOpen(false);
                                navigate("/admin-dashboard/board-academic-year?tab=academic-years");
                              }}
                            >
                              <Settings size={14} /> Manage Academic Years
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                  {extraSelectorsSlot}
                </div>
              </>
            )}
            <ThemeToggle variant="dashboard" />
            {pathname.startsWith("/non-teaching-dashboard") && (
              <WalletBalanceBadge to="/non-teaching-dashboard/canteen/wallet" compact />
            )}
            <NotificationBell />
            <button
              type="button"
              className="cms-profile-btn"
              aria-label={profileName || "Profile"}
              title={profileName}
              onClick={() => { setProfileOpen((v) => !v); setNotifOpen(false); }}
            >
              {activeAdminPhoto && !adminPhotoError && !isInvalidOrBrokenPhoto(activeAdminPhoto) ? (
                <img
                  src={activeAdminPhoto}
                  alt={profileName}
                  className="cms-avatar"
                  style={{ objectFit: 'cover' }}
                  onError={() => {
                    markPhotoBroken(activeAdminPhoto);
                    setAdminPhotoError(true);
                  }}
                />
              ) : (
                <TransparentAvatar size={32} className="cms-avatar" />
              )}
            </button>

            {/* Universal NotificationBell active */}

            {profileOpen ? (
              <div className="cms-dropdown">
                <div className="cms-dropdown-head"><strong title={profileName}>{profileName}</strong><div style={{ fontSize: 12, color: "var(--cms-muted)" }}>{profileEmail}</div><div style={{ fontSize: 12, color: "var(--cms-muted)", marginTop: 3 }}>{profileRole}</div></div>
                <button
                  type="button"
                  className="cms-dropdown-item"
                  onClick={() => {
                    setProfileOpen(false);
                    closeOnMobile();
                    navigate(resolvedProfilePath);
                  }}
                >
                  <User size={15} /> My Profile
                </button>
                <button
                  type="button"
                  className="cms-dropdown-item"
                  onClick={() => {
                    setProfileOpen(false);
                    closeOnMobile();
                    setThemePaletteOpen(true);
                  }}
                >
                  <Palette size={15} /> Theme Appearance
                </button>
                {isExamCell ? (
                  <button
                    type="button"
                    className="cms-dropdown-item"
                    onClick={() => {
                      setProfileOpen(false);
                      closeOnMobile();
                      setChangePasswordOpen(true);
                    }}
                  >
                    <KeyRound size={15} /> Change Password
                  </button>
                ) : null}
                {showSettingsAction && resolvedSettingsPath ? <button
                  type="button"
                  className="cms-dropdown-item"
                  onClick={() => {
                    setProfileOpen(false);
                    closeOnMobile();
                    navigate(resolvedSettingsPath);
                  }}
                >
                  <Settings size={15} /> Settings
                </button> : null}
                <button
                  type="button"
                  className="cms-dropdown-item danger"
                  onClick={() => {
                    setProfileOpen(false);
                    closeOnMobile();
                    logout();
                  }}
                >
                  <LogOut size={15} /> Logout
                </button>
              </div>
            ) : null}
          </div>
        </header>

        <main className={`cms-content ${contentClassName}`.trim()}>
          {!hidePageHeader && (title || actions || backLink) ? <div className="cms-page-head">
            {backLink ? (
              <div className="cms-page-heading-with-back">
                {backLinkPosition === "below" ? <>{pageTitleNode}{backLink}</> : <>{backLink}{pageTitleNode}</>}
              </div>
            ) : pageTitleNode}
            {actions ? <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>{actions}</div> : null}
          </div> : null}

          {children}
        </main>
      </div>

      {changePasswordOpen && (
        <ChangePasswordModal
          isOpen={changePasswordOpen}
          onClose={() => setChangePasswordOpen(false)}
        />
      )}

      <ThemePalettePicker
        open={themePaletteOpen}
        onOpenChange={setThemePaletteOpen}
        hideTrigger={true}
      />
    </div>
  );
}