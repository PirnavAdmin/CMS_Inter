import { ACTIONS } from "@/modules/admin/AdminRolesPermissions/rolesPermissions.constants.js";
import { studentMenuGroups } from "@/modules/student/layout/StudentSidebar.jsx";
import { NAV_GROUPS as transportManagerNavGroups } from "@/modules/transport-manager/layout/TransportManagerSidebar.jsx";
import { NAV_ITEMS as facultyNavItems } from "@/modules/faculty/layout/FacultySidebar.jsx";

const STUDENT_PERMISSION_KEY_ALIASES = Object.freeze({
  examinations: "examination",
  syllabus: "subject-management",
});

// The Student portal shows either Transport or Hostel according to a student's
// active facility allocation in StudentSidebar. Both modules remain configurable
// in the Student role matrix so administrators can govern access to either.
export const STUDENT_SIDEBAR_NAVIGATION = Object.freeze(
  studentMenuGroups.flatMap(([section, links]) =>
    links.map(([label, path, , moduleKey]) => {
      const id = path === "question-papers"
        ? "student-question-papers"
        : path === "syllabus"
          ? "syllabus"
          : (STUDENT_PERMISSION_KEY_ALIASES[moduleKey] || moduleKey);
      const permissionKey = STUDENT_PERMISSION_KEY_ALIASES[moduleKey] || moduleKey;
      return {
        id,
        permissionKey,
        sidebarModuleKey: moduleKey,
        legacyPermissionKeys: path === "syllabus"
          ? ["subject-management", "syllabus"]
          : path === "question-papers"
            ? ["examination", "question-papers"]
            : [],
        label,
        route: `/student-dashboard${path ? `/${path}` : ""}`,
        section,
        availableActions: moduleKey === "syllabus" || path === "question-papers"
          ? [ACTIONS.VIEW]
          : [ACTIONS.VIEW, ACTIONS.CREATE, ACTIONS.EDIT, ACTIONS.DELETE],
      };
    }),
  ),
);

// Canonical Parent portal navigation. The parent dashboard and permission
// matrix use these stable IDs rather than generic administration labels.
export const PARENT_SIDEBAR_NAVIGATION = Object.freeze([
  { id: "parent-dashboard", permissionKey: "dashboard", label: "Dashboard", route: "/parent-dashboard", section: "Main", legacyPermissionKeys: ["dashboard"], availableActions: [ACTIONS.VIEW, ACTIONS.CREATE, ACTIONS.EDIT, ACTIONS.DELETE] },
  { id: "parent-children", permissionKey: "student-management", label: "My Children", route: "/parent-dashboard/children", section: "Student & Academics", legacyPermissionKeys: ["student-management"], availableActions: [ACTIONS.VIEW, ACTIONS.CREATE, ACTIONS.EDIT, ACTIONS.DELETE] },
  { id: "parent-attendance", permissionKey: "attendance", label: "Attendance", route: "/parent-dashboard/attendance", section: "Student & Academics", legacyPermissionKeys: ["attendance"], availableActions: [ACTIONS.VIEW, ACTIONS.CREATE, ACTIONS.EDIT, ACTIONS.DELETE] },
  { id: "parent-academics-results", permissionKey: "results", label: "Academics & Results", route: "/parent-dashboard/academics", section: "Student & Academics", legacyPermissionKeys: ["results"], availableActions: [ACTIONS.VIEW, ACTIONS.CREATE, ACTIONS.EDIT, ACTIONS.DELETE] },
  { id: "parent-syllabus", permissionKey: "subject-management", label: "Child Syllabus", route: "/parent-dashboard/syllabus", section: "Student & Academics", legacyPermissionKeys: ["subject-management"], availableActions: [ACTIONS.VIEW] },
  { id: "parent-examinations", permissionKey: "examination", label: "Examinations", route: "/parent-dashboard/examinations", section: "Student & Academics", legacyPermissionKeys: ["examination"], availableActions: [ACTIONS.VIEW, ACTIONS.CREATE, ACTIONS.EDIT, ACTIONS.DELETE] },
  { id: "parent-fees-payments", permissionKey: "fee-management", label: "Fees & Payments", route: "/parent-dashboard/fees", section: "Student & Academics", legacyPermissionKeys: ["fee-management"], availableActions: [ACTIONS.VIEW, ACTIONS.CREATE, ACTIONS.EDIT, ACTIONS.DELETE] },
  { id: "parent-timetable", permissionKey: "timetable", label: "Timetable", route: "/parent-dashboard/timetable", section: "Student & Academics", legacyPermissionKeys: ["timetable"], availableActions: [ACTIONS.VIEW, ACTIONS.CREATE, ACTIONS.EDIT, ACTIONS.DELETE] },
  { id: "parent-academic-calendar", permissionKey: "academic-calendar", label: "Academic Calendar", route: "/parent-dashboard/academic-calendar", section: "Student & Academics", availableActions: [ACTIONS.VIEW] },
  { id: "parent-communication", permissionKey: "reports-analytics", label: "Communication", route: "/parent-dashboard/communication", section: "Student & Academics", availableActions: [ACTIONS.VIEW, ACTIONS.CREATE, ACTIONS.EDIT, ACTIONS.DELETE] },
  { id: "parent-announcements-events", permissionKey: "reports-analytics", label: "Announcements & Events", route: "/parent-dashboard/announcements", section: "Student & Academics", legacyPermissionKeys: ["reports-analytics"], availableActions: [ACTIONS.VIEW, ACTIONS.CREATE, ACTIONS.EDIT, ACTIONS.DELETE] },
  { id: "parent-documents", permissionKey: "certificates", label: "Documents", route: "/parent-dashboard/documents", section: "Student & Academics", legacyPermissionKeys: ["certificates"], availableActions: [ACTIONS.VIEW, ACTIONS.CREATE, ACTIONS.EDIT, ACTIONS.DELETE] },
  { id: "parent-profile", permissionKey: "profile", label: "My Profile", route: "/parent-dashboard/profile", section: "Settings", legacyPermissionKeys: ["profile", "my-profile"], availableActions: [ACTIONS.VIEW, ACTIONS.EDIT] },
  { id: "parent-settings", permissionKey: "settings", label: "Settings", route: "/parent-dashboard/settings", section: "Settings", legacyPermissionKeys: ["settings"], availableActions: [ACTIONS.VIEW, ACTIONS.CREATE, ACTIONS.EDIT, ACTIONS.DELETE] },
]);

export const getParentNavigationItem = (route) =>
  PARENT_SIDEBAR_NAVIGATION.find((item) => item.route === route);

const TRANSPORT_MANAGER_LEGACY_KEYS = Object.freeze({
  "transport-manager-setup": ["transport"],
  "transport-manager-operations": ["transport"],
});

// Derived from the live Transport Manager sidebar. Setup and Operations have
// distinct navigation IDs while retaining the legacy `transport` grant as a
// read-compatible source for already saved permissions.
export const TRANSPORT_MANAGER_SIDEBAR_NAVIGATION = Object.freeze(
  transportManagerNavGroups.flatMap((group) =>
    group.items.map((item) => ({
      id: item.moduleKey,
      label: item.label,
      route: item.to,
      section: group.label,
      legacyPermissionKeys: TRANSPORT_MANAGER_LEGACY_KEYS[item.moduleKey] || [],
      availableActions: item.moduleKey === "transport-manager-setup" || item.moduleKey === "transport-manager-operations"
        ? [ACTIONS.VIEW, ACTIONS.CREATE, ACTIONS.EDIT, ACTIONS.DELETE]
        : [ACTIONS.VIEW],
    })),
  ),
);

const FACULTY_LEGACY_KEYS = Object.freeze({
  classes: ["subject-management"],
  syllabus: ["subject-management"],
  marks: ["marks-evaluation"],
  examduties: ["examination"],
  questionpapers: ["examination"],
  myattendance: ["staff-attendance"],
  leave: ["staff-leave-management"],
  salary: ["payroll"],
  reimbursements: ["reimbursement"],
  canteen: ["canteen-ordering", "canteen"],
  holidays: ["holiday-management"],
  profile: ["my-profile"],
});

const FACULTY_ROUTE_SEGMENTS = Object.freeze({
  examduties: "exam-duties",
  questionpapers: "question-papers",
  myattendance: "my-attendance",
});

// Derived from the live Faculty sidebar so labels, groups, and display order
// remain aligned with the Faculty dashboard.
const FACULTY_PERMISSION_KEYS = Object.freeze({
  dashboard: "dashboard",
  profile: "profile",
  timetable: "timetable",
  classes: "subject-management",
  syllabus: "subject-management",
  attendance: "attendance",
  marks: "marks-evaluation",
  examduties: "examination",
  questionpapers: "examination",
  myattendance: "staff-attendance",
  leave: "staff-leave-management",
  salary: "payroll",
  reimbursements: "reimbursement",
  canteen: "canteen-ordering",
  holidays: "holiday-management",
  settings: "settings",
});

export const FACULTY_SIDEBAR_NAVIGATION = Object.freeze(
  facultyNavItems.map((item) => ({
    id: item.id,
    permissionKey: FACULTY_PERMISSION_KEYS[item.id] || item.id,
    label: item.label,
    route: `/faculty-dashboard${item.id === "dashboard" ? "" : `/${FACULTY_ROUTE_SEGMENTS[item.id] || item.id}`}`,
    section: item.group,
    legacyPermissionKeys: FACULTY_LEGACY_KEYS[item.id] || [],
    availableActions: ["attendance", "marks", "syllabus"].includes(item.id)
      ? [ACTIONS.VIEW, ACTIONS.CREATE, ACTIONS.EDIT]
      : [ACTIONS.VIEW],
  })),
);

// Canonical navigable Warden entries. Both the dashboard sidebar and the
// Roles & Permissions matrix use these stable IDs instead of display labels.
export const HOSTEL_WARDEN_NAVIGATION = Object.freeze([
  { id: "warden-dashboard", permissionKey: "dashboard", label: "Dashboard", route: "/warden-dashboard", section: "Overview", availableActions: [ACTIONS.VIEW, ACTIONS.CREATE, ACTIONS.EDIT, ACTIONS.DELETE] },
  { id: "warden-rooms-beds", permissionKey: "hostel-management", label: "Rooms & Beds", route: "/warden-dashboard/rooms", section: "Hostel Operations", availableActions: [ACTIONS.VIEW, ACTIONS.CREATE, ACTIONS.EDIT, ACTIONS.DELETE] },
  { id: "warden-student-allocations", permissionKey: "hostel-management", label: "Student Allocations", route: "/warden-dashboard/allocations", section: "Hostel Operations", availableActions: [ACTIONS.VIEW, ACTIONS.CREATE, ACTIONS.EDIT, ACTIONS.DELETE] },
  { id: "warden-hostel-attendance", permissionKey: "hostel-management", label: "Hostel Attendance", route: "/warden-dashboard/attendance", section: "Hostel Operations", availableActions: [ACTIONS.VIEW, ACTIONS.CREATE, ACTIONS.EDIT] },
  { id: "warden-outpass-leaves", permissionKey: "hostel-management", label: "Outpass & Leaves", route: "/warden-dashboard/leave-requests", section: "Hostel Operations", availableActions: [ACTIONS.VIEW, ACTIONS.CREATE, ACTIONS.EDIT] },
  { id: "warden-resident-students", permissionKey: "hostel-management", label: "Resident Students", route: "/warden-dashboard/students", section: "Hostel Operations", availableActions: [ACTIONS.VIEW, ACTIONS.CREATE, ACTIONS.EDIT, ACTIONS.DELETE] },
  { id: "warden-hostel-reports", permissionKey: "hostel-management", label: "Hostel Reports", route: "/warden-dashboard/reports", section: "Hostel Operations", availableActions: [ACTIONS.VIEW, ACTIONS.CREATE, ACTIONS.EDIT, ACTIONS.DELETE] },
  { id: "warden-my-attendance", permissionKey: "staff-attendance", label: "My Attendance", route: "/warden-dashboard/my-attendance", section: "My Workspace", availableActions: [ACTIONS.VIEW, ACTIONS.CREATE, ACTIONS.EDIT, ACTIONS.DELETE] },
  { id: "warden-staff-leave", permissionKey: "staff-leave-management", label: "Staff Leave Management", route: "/warden-dashboard/my-leaves", section: "My Workspace", availableActions: [ACTIONS.VIEW, ACTIONS.CREATE, ACTIONS.EDIT] },
  { id: "warden-holidays", permissionKey: "holiday-management", label: "Holidays", route: "/warden-dashboard/holidays", section: "My Workspace", availableActions: [ACTIONS.VIEW, ACTIONS.CREATE, ACTIONS.EDIT, ACTIONS.DELETE] },
  { id: "warden-academic-calendar", permissionKey: "academic-calendar", label: "Academic Calendar", route: "/warden-dashboard/academic-calendar", section: "My Workspace", availableActions: [ACTIONS.VIEW] },
  { id: "warden-reimbursements", permissionKey: "reimbursement", label: "Reimbursements", route: "/warden-dashboard/expenses", section: "My Workspace", availableActions: [ACTIONS.VIEW, ACTIONS.CREATE] },
  { id: "warden-profile", permissionKey: "profile", label: "Profile", route: "/warden-dashboard/profile", section: "Account", legacyPermissionKeys: ["my-profile"], availableActions: [ACTIONS.VIEW, ACTIONS.CREATE, ACTIONS.EDIT, ACTIONS.DELETE] },
  { id: "warden-settings", permissionKey: "settings", label: "Settings", route: "/warden-dashboard/settings", section: "Account", availableActions: [ACTIONS.VIEW, ACTIONS.CREATE, ACTIONS.EDIT, ACTIONS.DELETE] },
]);

export const getHostelWardenNavigationItem = (route) =>
  HOSTEL_WARDEN_NAVIGATION.find((item) => item.route === route);

// Keep the Accountant permission matrix in the same order and grouping as the
// Accountant portal sidebar.  A few sidebar entries share a backend permission
// module; `permissionKey` preserves that real permission when a row is edited.
export const ACCOUNTANT_SIDEBAR_NAVIGATION = Object.freeze([
  { id: "accountant-dashboard", permissionKey: "dashboard", label: "Dashboard", route: "/accountant-dashboard", section: "Accountant Portal", availableActions: [ACTIONS.VIEW, ACTIONS.CREATE, ACTIONS.EDIT, ACTIONS.DELETE] },
  { id: "accountant-fee-management", permissionKey: "fee-management", label: "Fee Management", route: "/accountant-dashboard/fees", section: "Finance", availableActions: [ACTIONS.VIEW, ACTIONS.CREATE, ACTIONS.EDIT, ACTIONS.DELETE] },
  { id: "accountant-payment-history", permissionKey: "fee-management", label: "Payment History", route: "/accountant-dashboard/payments", section: "Finance", availableActions: [ACTIONS.VIEW, ACTIONS.CREATE, ACTIONS.EDIT, ACTIONS.DELETE] },
  { id: "accountant-reimbursements", permissionKey: "reimbursement", label: "Reimbursements", route: "/accountant-dashboard/reimbursements", section: "Finance", availableActions: [ACTIONS.VIEW, ACTIONS.CREATE, ACTIONS.EDIT, ACTIONS.DELETE] },
  { id: "accountant-payroll", permissionKey: "payroll", label: "Payroll", route: "/accountant-dashboard/payroll", section: "Finance", availableActions: [ACTIONS.VIEW, ACTIONS.CREATE, ACTIONS.EDIT, ACTIONS.DELETE] },
  { id: "accountant-attendance-impact", permissionKey: "payroll", label: "Attendance Impact", route: "/accountant-dashboard/payroll/attendance-impact", section: "Finance", availableActions: [ACTIONS.VIEW, ACTIONS.CREATE, ACTIONS.EDIT] },
  { id: "accountant-financial-reports", permissionKey: "reports-analytics", label: "Financial Reports", route: "/accountant-dashboard/reports", section: "Finance", availableActions: [ACTIONS.VIEW, ACTIONS.CREATE, ACTIONS.EDIT, ACTIONS.DELETE] },
  { id: "accountant-my-attendance", permissionKey: "staff-attendance", label: "My Attendance", route: "/accountant-dashboard/my-attendance", section: "Account", availableActions: [ACTIONS.VIEW, ACTIONS.CREATE, ACTIONS.EDIT, ACTIONS.DELETE] },
  { id: "accountant-staff-leave", permissionKey: "staff-leave-management", label: "Staff Leave", route: "/accountant-dashboard/leave", section: "Account", availableActions: [ACTIONS.VIEW, ACTIONS.CREATE, ACTIONS.EDIT] },
  { id: "accountant-holidays", permissionKey: "holiday-management", label: "Holidays", route: "/accountant-dashboard/holidays", section: "Account", availableActions: [ACTIONS.VIEW, ACTIONS.CREATE, ACTIONS.EDIT, ACTIONS.DELETE] },
  { id: "accountant-academic-calendar", permissionKey: "academic-calendar", label: "Academic Calendar", route: "/accountant-dashboard/academic-calendar", section: "Account", availableActions: [ACTIONS.VIEW] },
  { id: "accountant-profile", permissionKey: "profile", label: "My Profile", route: "/accountant-dashboard/profile", section: "Account", legacyPermissionKeys: ["my-profile"], availableActions: [ACTIONS.VIEW, ACTIONS.CREATE, ACTIONS.EDIT, ACTIONS.DELETE] },
  { id: "accountant-settings", permissionKey: "settings", label: "Settings", route: "/accountant-dashboard/settings", section: "Account", availableActions: [ACTIONS.VIEW, ACTIONS.CREATE, ACTIONS.EDIT] },
]);

// The Examination Cell matrix mirrors the portal sidebar. `permissionKey`
// retains the module used by route guards while the matrix uses the sidebar
// label that an Examination Cell user actually sees.
export const EXAMINATION_CELL_SIDEBAR_NAVIGATION = Object.freeze([
  { id: "exam-cell-dashboard", permissionKey: "dashboard", label: "Dashboard", route: "/exam-cell-dashboard", section: "Overview", availableActions: [ACTIONS.VIEW, ACTIONS.CREATE, ACTIONS.EDIT, ACTIONS.DELETE] },
  { id: "exam-cell-examination", permissionKey: "examination", label: "Examination", route: "/exam-cell-dashboard/exams", section: "Examinations", availableActions: [ACTIONS.VIEW, ACTIONS.CREATE, ACTIONS.EDIT, ACTIONS.DELETE] },
  { id: "exam-cell-marks-entry", permissionKey: "marks-evaluation", label: "Marks Entry", route: "/exam-cell-dashboard/marks-entry", section: "Marks & Results", availableActions: [ACTIONS.VIEW, ACTIONS.CREATE, ACTIONS.EDIT] },
  { id: "exam-cell-results", permissionKey: "results", label: "Results", route: "/exam-cell-dashboard/results", section: "Marks & Results", availableActions: [ACTIONS.VIEW, ACTIONS.CREATE, ACTIONS.EDIT] },
  { id: "exam-cell-attendance", permissionKey: "attendance", label: "Attendance", route: "/exam-cell-dashboard/attendance", section: "Student Operations", availableActions: [ACTIONS.VIEW, ACTIONS.CREATE, ACTIONS.EDIT] },
  { id: "exam-cell-my-attendance", permissionKey: "staff-attendance", label: "My Attendance", route: "/exam-cell-dashboard/check-in-out", section: "Student Operations", availableActions: [ACTIONS.VIEW, ACTIONS.CREATE, ACTIONS.EDIT, ACTIONS.DELETE] },
  { id: "exam-cell-certificates", permissionKey: "certificates", label: "Certificates", route: "/exam-cell-dashboard/certificates", section: "Student Operations", availableActions: [ACTIONS.VIEW, ACTIONS.CREATE, ACTIONS.EDIT] },
  { id: "exam-cell-promotions", permissionKey: "promotion", label: "Promotions", route: "/exam-cell-dashboard/promotions", section: "Student Operations", availableActions: [ACTIONS.VIEW, ACTIONS.CREATE, ACTIONS.EDIT] },
  { id: "exam-cell-holiday-management", permissionKey: "holiday-management", label: "Holiday Management", route: "/exam-cell-dashboard/holidays", section: "Student Operations", availableActions: [ACTIONS.VIEW, ACTIONS.CREATE, ACTIONS.EDIT, ACTIONS.DELETE] },
  { id: "exam-cell-academic-calendar", permissionKey: "academic-calendar", label: "Academic Calendar", route: "/exam-cell-dashboard/academic-calendar", section: "Student Operations", availableActions: [ACTIONS.VIEW] },
  { id: "exam-cell-profile", permissionKey: "profile", label: "My Profile", route: "/exam-cell-dashboard/profile", section: "Reports & Account", legacyPermissionKeys: ["my-profile"], availableActions: [ACTIONS.VIEW, ACTIONS.CREATE, ACTIONS.EDIT, ACTIONS.DELETE] },
  { id: "exam-cell-settings", permissionKey: "settings", label: "Settings", route: "/exam-cell-dashboard/settings", section: "Reports & Account", availableActions: [ACTIONS.VIEW, ACTIONS.CREATE, ACTIONS.EDIT] },
]);

// Driver dashboard navigation is tab-based rather than route-based. These
// rows intentionally mirror those tabs so the permission matrix speaks the
// same language as the Driver portal.
export const DRIVER_SIDEBAR_NAVIGATION = Object.freeze([
  { id: "driver-dashboard", permissionKey: "dashboard", label: "Dashboard", section: "Daily Operations", availableActions: [ACTIONS.VIEW, ACTIONS.CREATE, ACTIONS.EDIT, ACTIONS.DELETE] },
  { id: "driver-todays-trips", permissionKey: "transport", label: "Today's Trips", section: "Daily Operations", availableActions: [ACTIONS.VIEW, ACTIONS.CREATE, ACTIONS.EDIT] },
  { id: "driver-route-stops", permissionKey: "transport", label: "My Route & Stops", section: "Daily Operations", availableActions: [ACTIONS.VIEW, ACTIONS.CREATE, ACTIONS.EDIT, ACTIONS.DELETE] },
  { id: "driver-live-navigation", permissionKey: "transport", label: "Live Navigation", section: "Daily Operations", availableActions: [ACTIONS.VIEW, ACTIONS.CREATE, ACTIONS.EDIT, ACTIONS.DELETE] },
  { id: "driver-student-manifest", permissionKey: "transport", label: "Student Manifest", section: "Daily Operations", availableActions: [ACTIONS.VIEW, ACTIONS.CREATE, ACTIONS.EDIT, ACTIONS.DELETE] },
  { id: "driver-my-attendance", permissionKey: "staff-attendance", label: "My Attendance", section: "My Workspace", availableActions: [ACTIONS.VIEW, ACTIONS.CREATE, ACTIONS.EDIT, ACTIONS.DELETE] },
  { id: "driver-leave-management", permissionKey: "staff-leave-management", label: "Leave Management", section: "My Workspace", availableActions: [ACTIONS.VIEW, ACTIONS.CREATE, ACTIONS.EDIT] },
  { id: "driver-my-payslips", permissionKey: "payroll", label: "My Payslips", section: "My Workspace", availableActions: [ACTIONS.VIEW, ACTIONS.CREATE, ACTIONS.EDIT, ACTIONS.DELETE] },
  { id: "driver-trip-reports", permissionKey: "reports-analytics", label: "Trip Reports", section: "My Workspace", availableActions: [ACTIONS.VIEW, ACTIONS.CREATE, ACTIONS.EDIT, ACTIONS.DELETE] },
  { id: "driver-holidays", permissionKey: "holiday-management", label: "Holidays", section: "My Workspace", availableActions: [ACTIONS.VIEW, ACTIONS.CREATE, ACTIONS.EDIT, ACTIONS.DELETE] },
  { id: "driver-academic-calendar", permissionKey: "academic-calendar", label: "Academic Calendar", section: "My Workspace", availableActions: [ACTIONS.VIEW] },
  { id: "driver-profile", permissionKey: "profile", label: "Driver Profile", section: "Account", legacyPermissionKeys: ["my-profile"], availableActions: [ACTIONS.VIEW, ACTIONS.CREATE, ACTIONS.EDIT, ACTIONS.DELETE] },
  { id: "driver-settings", permissionKey: "settings", label: "Settings", section: "Account", availableActions: [ACTIONS.VIEW, ACTIONS.CREATE, ACTIONS.EDIT] },
]);

// Inventory Manager has a single, compact sidebar. Keep each item visible in
// the matrix while mapping related stock workflows to their shared inventory
// permission module.
export const INVENTORY_MANAGER_SIDEBAR_NAVIGATION = Object.freeze([
  { id: "inventory-dashboard", permissionKey: "dashboard", label: "Dashboard", section: "Inventory Portal", availableActions: [ACTIONS.VIEW, ACTIONS.CREATE, ACTIONS.EDIT, ACTIONS.DELETE] },
  { id: "inventory-items", permissionKey: "inventory-management", label: "Items", section: "Inventory Portal", availableActions: [ACTIONS.VIEW, ACTIONS.CREATE, ACTIONS.EDIT, ACTIONS.DELETE] },
  { id: "inventory-stock-in", permissionKey: "inventory-management", label: "Stock In", section: "Inventory Portal", availableActions: [ACTIONS.VIEW, ACTIONS.CREATE, ACTIONS.EDIT, ACTIONS.DELETE] },
  { id: "inventory-stock-out", permissionKey: "inventory-management", label: "Stock Out", section: "Inventory Portal", availableActions: [ACTIONS.VIEW, ACTIONS.CREATE, ACTIONS.EDIT, ACTIONS.DELETE] },
  { id: "inventory-suppliers", permissionKey: "inventory-management", label: "Suppliers", section: "Inventory Portal", availableActions: [ACTIONS.VIEW, ACTIONS.CREATE, ACTIONS.EDIT, ACTIONS.DELETE] },
  { id: "inventory-categories", permissionKey: "inventory-management", label: "Categories", section: "Inventory Portal", availableActions: [ACTIONS.VIEW, ACTIONS.CREATE, ACTIONS.EDIT, ACTIONS.DELETE] },
  { id: "inventory-purchase-orders", permissionKey: "inventory-management", label: "Purchase Orders", section: "Inventory Portal", availableActions: [ACTIONS.VIEW, ACTIONS.CREATE, ACTIONS.EDIT, ACTIONS.DELETE] },
  { id: "inventory-returns", permissionKey: "inventory-management", label: "Returns", section: "Inventory Portal", availableActions: [ACTIONS.VIEW, ACTIONS.CREATE, ACTIONS.EDIT, ACTIONS.DELETE] },
  { id: "inventory-reports", permissionKey: "inventory-management", label: "Reports", section: "Inventory Portal", availableActions: [ACTIONS.VIEW, ACTIONS.CREATE, ACTIONS.EDIT, ACTIONS.DELETE] },
  { id: "inventory-leave-management", permissionKey: "staff-leave-management", label: "Leave Management", section: "Inventory Portal", availableActions: [ACTIONS.VIEW, ACTIONS.CREATE, ACTIONS.EDIT, ACTIONS.DELETE] },
  { id: "inventory-my-payslips", permissionKey: "payroll", label: "My Payslips", section: "Inventory Portal", availableActions: [ACTIONS.VIEW, ACTIONS.CREATE, ACTIONS.EDIT, ACTIONS.DELETE] },
  { id: "inventory-academic-calendar", permissionKey: "academic-calendar", label: "Academic Calendar", route: "/inventory-dashboard/academic-calendar", section: "Inventory Portal", availableActions: [ACTIONS.VIEW] },
  { id: "inventory-notifications", permissionKey: "dashboard", label: "Notifications", section: "Inventory Portal", availableActions: [ACTIONS.VIEW, ACTIONS.CREATE, ACTIONS.EDIT, ACTIONS.DELETE] },
  { id: "inventory-profile", permissionKey: "profile", label: "Profile", section: "Inventory Portal", legacyPermissionKeys: ["my-profile"], availableActions: [ACTIONS.VIEW, ACTIONS.CREATE, ACTIONS.EDIT, ACTIONS.DELETE] },
  { id: "inventory-settings", permissionKey: "settings", label: "Settings", section: "Inventory Portal", availableActions: [ACTIONS.VIEW, ACTIONS.CREATE, ACTIONS.EDIT, ACTIONS.DELETE] },
]);

// Canonical Receptionist / Non-Teaching Staff portal navigation matching NonTeachingLayout.
export const RECEPTIONIST_SIDEBAR_NAVIGATION = Object.freeze([
  { id: "receptionist-dashboard", permissionKey: "dashboard", label: "Dashboard", route: "/non-teaching-dashboard", section: "Staff Overview", legacyPermissionKeys: ["dashboard"], availableActions: [ACTIONS.VIEW] },
  { id: "receptionist-profile", permissionKey: "profile", label: "My Profile", route: "/non-teaching-dashboard/profile", section: "Staff Overview", legacyPermissionKeys: ["profile", "my-profile"], availableActions: [ACTIONS.VIEW, ACTIONS.EDIT] },
  { id: "receptionist-my-attendance", permissionKey: "staff-attendance", screenKey: "my-attendance", label: "My Attendance", route: "/non-teaching-dashboard/attendance", section: "My Workplace", legacyPermissionKeys: ["staff-attendance"], availableActions: [ACTIONS.VIEW, ACTIONS.CREATE] },
  { id: "receptionist-leave-management", permissionKey: "staff-leave-management", screenKey: "staff-leave", label: "Leave Management", route: "/non-teaching-dashboard/leave", section: "My Workplace", legacyPermissionKeys: ["staff-leave-management"], availableActions: [ACTIONS.VIEW, ACTIONS.CREATE, ACTIONS.EDIT, ACTIONS.DELETE] },
  { id: "receptionist-my-tasks", permissionKey: "dashboard", label: "My Tasks", route: "/non-teaching-dashboard/tasks", section: "My Workplace", legacyPermissionKeys: ["dashboard"], availableActions: [ACTIONS.VIEW, ACTIONS.EDIT] },
  { id: "receptionist-payslips", permissionKey: "payroll", label: "Salary & Payslips", route: "/non-teaching-dashboard/payslip", section: "My Workplace", legacyPermissionKeys: ["payroll"], availableActions: [ACTIONS.VIEW] },
  { id: "receptionist-academic-calendar", permissionKey: "academic-calendar", label: "Academic Calendar", route: "/non-teaching-dashboard/academic-calendar", section: "My Workplace", availableActions: [ACTIONS.VIEW] },
  { id: "receptionist-announcements", permissionKey: "reports-analytics", label: "Announcements", route: "/non-teaching-dashboard/announcements", section: "My Workplace", legacyPermissionKeys: ["reports-analytics"], availableActions: [ACTIONS.VIEW] },
  { id: "receptionist-department-portal", permissionKey: "department-designation", label: "Department Portal", route: "/non-teaching-dashboard/department", section: "Operations & Help", legacyPermissionKeys: ["department-designation"], availableActions: [ACTIONS.VIEW] },
  { id: "receptionist-help-support", permissionKey: "settings", label: "Help & Support", route: "/non-teaching-dashboard/support", section: "Operations & Help", legacyPermissionKeys: ["settings"], availableActions: [ACTIONS.VIEW] },
]);

export const CANTEEN_MANAGER_SIDEBAR_NAVIGATION = Object.freeze([
  { id: "canteen-manager-dashboard", permissionKey: "canteen-dashboard", label: "Dashboard", route: "/canteen-manager", section: "Campus Canteen", legacyPermissionKeys: ["canteen-management", "dashboard"], availableActions: [ACTIONS.VIEW] },
  { id: "canteen-manager-menu", permissionKey: "canteen-menu", label: "Menu", route: "/canteen-manager/menu", section: "Campus Canteen", legacyPermissionKeys: ["canteen-management"], availableActions: [ACTIONS.VIEW, ACTIONS.CREATE, ACTIONS.EDIT, ACTIONS.DELETE] },
  { id: "canteen-manager-orders", permissionKey: "canteen-orders", label: "Orders", route: "/canteen-manager/orders", section: "Campus Canteen", legacyPermissionKeys: ["canteen-management"], availableActions: [ACTIONS.VIEW, ACTIONS.CREATE, ACTIONS.EDIT, ACTIONS.DELETE] },
  { id: "canteen-manager-inventory", permissionKey: "canteen-inventory", label: "Inventory", route: "/canteen-manager/inventory", section: "Campus Canteen", legacyPermissionKeys: ["canteen-management"], availableActions: [ACTIONS.VIEW, ACTIONS.CREATE, ACTIONS.EDIT, ACTIONS.DELETE] },
  { id: "canteen-manager-outlets", permissionKey: "canteen-outlets", label: "Outlets", route: "/canteen-manager/outlets", section: "Campus Canteen", legacyPermissionKeys: ["canteen-management"], availableActions: [ACTIONS.VIEW, ACTIONS.CREATE, ACTIONS.EDIT, ACTIONS.DELETE] },
  { id: "canteen-manager-assign-staff", permissionKey: "staff-management", label: "Assign Staff", route: "/canteen-manager/assign-staff", section: "Campus Canteen", legacyPermissionKeys: ["canteen-management"], availableActions: [ACTIONS.VIEW, ACTIONS.CREATE, ACTIONS.EDIT, ACTIONS.DELETE] },
  { id: "canteen-manager-categories", permissionKey: "canteen-categories", label: "Categories", route: "/canteen-manager/categories", section: "Campus Canteen", legacyPermissionKeys: ["canteen-management"], availableActions: [ACTIONS.VIEW, ACTIONS.CREATE, ACTIONS.EDIT, ACTIONS.DELETE] },
  { id: "canteen-manager-reports", permissionKey: "canteen-reports", label: "Reports", route: "/canteen-manager/reports", section: "Campus Canteen", legacyPermissionKeys: ["canteen-management"], availableActions: [ACTIONS.VIEW, ACTIONS.EXPORT] },
  { id: "canteen-manager-feedback", permissionKey: "canteen-feedback", label: "Feedback", route: "/canteen-manager/feedback", section: "Campus Canteen", legacyPermissionKeys: ["canteen-management"], availableActions: [ACTIONS.VIEW, ACTIONS.CREATE, ACTIONS.EDIT] },
  { id: "canteen-manager-wallets", permissionKey: "canteen-wallets", label: "Wallets", route: "/canteen-manager/wallets", section: "Campus Canteen", legacyPermissionKeys: ["canteen-management"], availableActions: [ACTIONS.VIEW, ACTIONS.CREATE, ACTIONS.EDIT] },
  { id: "canteen-manager-settings", permissionKey: "canteen-settings", label: "Settings", route: "/canteen-manager/settings", section: "Campus Canteen", legacyPermissionKeys: ["canteen-management"], availableActions: [ACTIONS.VIEW, ACTIONS.EDIT] },
  { id: "canteen-manager-profile", permissionKey: "profile", label: "My Profile", route: "/canteen-manager/profile", section: "HR & Self Service", legacyPermissionKeys: ["my-profile"], availableActions: [ACTIONS.VIEW, ACTIONS.EDIT] },
  { id: "canteen-manager-my-attendance", permissionKey: "staff-attendance", label: "My Attendance", route: "/canteen-manager/my-attendance", section: "HR & Self Service", availableActions: [ACTIONS.VIEW, ACTIONS.CREATE] },
  { id: "canteen-manager-leave", permissionKey: "staff-leave-management", label: "Staff Leave", route: "/canteen-manager/leave", section: "HR & Self Service", availableActions: [ACTIONS.VIEW, ACTIONS.CREATE, ACTIONS.EDIT] },
  { id: "canteen-manager-reimbursements", permissionKey: "reimbursement", label: "Reimbursements", route: "/canteen-manager/reimbursements", section: "HR & Self Service", availableActions: [ACTIONS.VIEW, ACTIONS.CREATE] },
  { id: "canteen-manager-holidays", permissionKey: "holiday-management", label: "Holidays", route: "/canteen-manager/holidays", section: "HR & Self Service", availableActions: [ACTIONS.VIEW] },
  { id: "canteen-manager-academic-calendar", permissionKey: "academic-calendar", label: "Academic Calendar", route: "/canteen-manager/academic-calendar", section: "HR & Self Service", availableActions: [ACTIONS.VIEW] },
]);

export const CANTEEN_ADMIN_SIDEBAR_NAVIGATION = CANTEEN_MANAGER_SIDEBAR_NAVIGATION;

export const CASHIER_SIDEBAR_NAVIGATION = Object.freeze([
  { id: "cashier-dashboard", permissionKey: "dashboard", label: "Dashboard", route: "/cashier-dashboard", section: "Campus Canteen", legacyPermissionKeys: ["canteen-pos"], availableActions: [ACTIONS.VIEW] },
  { id: "cashier-orders", permissionKey: "canteen-orders", label: "Order Management", route: "/cashier-dashboard/orders", section: "Campus Canteen", legacyPermissionKeys: ["canteen-pos"], availableActions: [ACTIONS.VIEW, ACTIONS.CREATE, ACTIONS.EDIT, ACTIONS.DELETE] },
  { id: "cashier-wallets", permissionKey: "canteen-wallets", label: "Wallets", route: "/cashier-dashboard/wallets", section: "Campus Canteen", legacyPermissionKeys: ["canteen-pos"], availableActions: [ACTIONS.VIEW, ACTIONS.CREATE, ACTIONS.EDIT] },
  { id: "cashier-reports", permissionKey: "canteen-reports", label: "Reports", route: "/cashier-dashboard/reports", section: "Campus Canteen", legacyPermissionKeys: ["canteen-pos"], availableActions: [ACTIONS.VIEW, ACTIONS.EXPORT] },
  { id: "cashier-profile", permissionKey: "profile", label: "My Profile", route: "/cashier-dashboard/profile", section: "HR & Self Service", legacyPermissionKeys: ["my-profile"], availableActions: [ACTIONS.VIEW, ACTIONS.EDIT] },
  { id: "cashier-my-attendance", permissionKey: "staff-attendance", label: "My Attendance", route: "/cashier-dashboard/my-attendance", section: "HR & Self Service", availableActions: [ACTIONS.VIEW, ACTIONS.CREATE] },
  { id: "cashier-leave", permissionKey: "staff-leave-management", label: "Staff Leave", route: "/cashier-dashboard/leave", section: "HR & Self Service", availableActions: [ACTIONS.VIEW, ACTIONS.CREATE, ACTIONS.EDIT] },
  { id: "cashier-reimbursements", permissionKey: "reimbursement", label: "Reimbursements", route: "/cashier-dashboard/reimbursements", section: "HR & Self Service", availableActions: [ACTIONS.VIEW, ACTIONS.CREATE] },
  { id: "cashier-holidays", permissionKey: "holiday-management", label: "Holidays", route: "/cashier-dashboard/holidays", section: "HR & Self Service", availableActions: [ACTIONS.VIEW] },
  { id: "cashier-academic-calendar", permissionKey: "academic-calendar", label: "Academic Calendar", route: "/cashier-dashboard/academic-calendar", section: "HR & Self Service", availableActions: [ACTIONS.VIEW] },
  { id: "cashier-settings", permissionKey: "settings", label: "Settings", route: "/cashier-dashboard/settings", section: "Administration", availableActions: [ACTIONS.VIEW, ACTIONS.EDIT] },
]);

export const CANTEEN_STAFF_SIDEBAR_NAVIGATION = Object.freeze([
  { id: "canteen-staff-dashboard", permissionKey: "dashboard", label: "Dashboard", route: "/canteen-staff-dashboard", section: "Overview", legacyPermissionKeys: ["canteen-kitchen"], availableActions: [ACTIONS.VIEW] },
  { id: "canteen-staff-orders", permissionKey: "canteen-orders", label: "Order Management", route: "/canteen-staff-dashboard/board", section: "Operations", legacyPermissionKeys: ["canteen-kitchen"], availableActions: [ACTIONS.VIEW, ACTIONS.CREATE, ACTIONS.EDIT] },
  { id: "canteen-staff-kds", permissionKey: "canteen-kitchen", label: "Kitchen Display (KDS)", route: "/canteen-staff-dashboard/kitchen", section: "Operations", availableActions: [ACTIONS.VIEW, ACTIONS.CREATE, ACTIONS.EDIT] },
  { id: "canteen-staff-menu", permissionKey: "canteen-menu", label: "Menu Management", route: "/canteen-staff-dashboard/menu", section: "Operations", legacyPermissionKeys: ["canteen-management", "canteen-kitchen"], availableActions: [ACTIONS.VIEW, ACTIONS.CREATE, ACTIONS.EDIT, ACTIONS.DELETE] },
  { id: "canteen-staff-inventory", permissionKey: "canteen-inventory", label: "Inventory Management", route: "/canteen-staff-dashboard/inventory", section: "Inventory & Stock", legacyPermissionKeys: ["canteen-kitchen"], availableActions: [ACTIONS.VIEW, ACTIONS.CREATE, ACTIONS.EDIT] },
  { id: "canteen-staff-expiry", permissionKey: "canteen-inventory", label: "Expiry Tracking", route: "/canteen-staff-dashboard/inventory/expiry", section: "Inventory & Stock", legacyPermissionKeys: ["canteen-kitchen"], availableActions: [ACTIONS.VIEW, ACTIONS.EDIT] },
  { id: "canteen-staff-attendance", permissionKey: "staff-attendance", label: "Attendance", route: "/canteen-staff-dashboard/attendance", section: "Workplace & HR", availableActions: [ACTIONS.VIEW, ACTIONS.CREATE] },
  { id: "canteen-staff-leave", permissionKey: "staff-leave-management", label: "Leave Management", route: "/canteen-staff-dashboard/leave", section: "Workplace & HR", availableActions: [ACTIONS.VIEW, ACTIONS.CREATE, ACTIONS.EDIT] },
  { id: "canteen-staff-reimbursement", permissionKey: "reimbursement", label: "Reimbursement", route: "/canteen-staff-dashboard/reimbursement", section: "Workplace & HR", availableActions: [ACTIONS.VIEW, ACTIONS.CREATE] },
  { id: "canteen-staff-holidays", permissionKey: "holiday-management", label: "Holidays", route: "/canteen-staff-dashboard/holidays", section: "Workplace & HR", availableActions: [ACTIONS.VIEW] },
  { id: "canteen-staff-academic-calendar", permissionKey: "academic-calendar", label: "Academic Calendar", route: "/canteen-staff-dashboard/academic-calendar", section: "Workplace & HR", availableActions: [ACTIONS.VIEW] },
  { id: "canteen-staff-profile", permissionKey: "profile", label: "My Profile", route: "/canteen-staff-dashboard/profile", section: "Account", legacyPermissionKeys: ["my-profile"], availableActions: [ACTIONS.VIEW, ACTIONS.EDIT] },
  { id: "canteen-staff-settings", permissionKey: "settings", label: "Settings", route: "/canteen-staff-dashboard/settings", section: "Account", availableActions: [ACTIONS.VIEW, ACTIONS.EDIT] },
]);

// Permission-matrix catalog selection for every role supported by the CMS.
// `null` means the role uses the complete main dashboard menu; an empty list
// means that role has no configurable dashboard navigation.
export const ROLE_SIDEBAR_MODULE_KEYS = Object.freeze({
  SUPER_ADMIN: null,
  ADMIN: null,
  PRINCIPAL: null,
  DEAN: null,
  HOD: ["dashboard", "profile", "timetable", "subject-management", "attendance", "marks-evaluation", "examination", "staff-attendance", "staff-leave-management", "payroll", "reimbursement", "holiday-management", "settings"],
  FACULTY: FACULTY_SIDEBAR_NAVIGATION.map((item) => item.id),
  STUDENT: STUDENT_SIDEBAR_NAVIGATION.map((item) => item.id),
  PARENT: PARENT_SIDEBAR_NAVIGATION.map((item) => item.id),
  ACCOUNTANT: ACCOUNTANT_SIDEBAR_NAVIGATION.map((item) => item.id),
  EXAMINATION_CELL: EXAMINATION_CELL_SIDEBAR_NAVIGATION.map((item) => item.id),
  HOSTEL_WARDEN: HOSTEL_WARDEN_NAVIGATION.map((item) => item.id),
  BUS_DRIVER: DRIVER_SIDEBAR_NAVIGATION.map((item) => item.id),
  OFFICE_STAFF: ["dashboard", "student-management", "staff-management", "certificates", "reports-analytics", "profile", "settings"],
  ADMISSION_STAFF: ["dashboard", "student-admission", "student-management", "certificates", "profile", "settings"],
  TRANSPORT_MANAGER: TRANSPORT_MANAGER_SIDEBAR_NAVIGATION.map((item) => item.id),
  LAB_ASSISTANT: ["dashboard", "inventory-management", "profile", "staff-attendance", "staff-leave-management", "holiday-management", "settings"],
  INVENTORY_MANAGER: INVENTORY_MANAGER_SIDEBAR_NAVIGATION.map((item) => item.id),
  RECEPTIONIST: RECEPTIONIST_SIDEBAR_NAVIGATION.map((item) => item.id),
  NON_TEACHING: RECEPTIONIST_SIDEBAR_NAVIGATION.map((item) => item.id),
  NON_TEACHING_STAFF: RECEPTIONIST_SIDEBAR_NAVIGATION.map((item) => item.id),
  CANTEEN_MANAGER: CANTEEN_MANAGER_SIDEBAR_NAVIGATION.map((item) => item.id),
  CANTEEN_ADMIN: CANTEEN_MANAGER_SIDEBAR_NAVIGATION.map((item) => item.id),
  CANTEEN_STAFF: CANTEEN_STAFF_SIDEBAR_NAVIGATION.map((item) => item.id),
  CANTEEN_CHEF: CANTEEN_STAFF_SIDEBAR_NAVIGATION.map((item) => item.id),
  CHEF: CANTEEN_STAFF_SIDEBAR_NAVIGATION.map((item) => item.id),
  CASHIER: CASHIER_SIDEBAR_NAVIGATION.map((item) => item.id),
  UNASSIGNED: [],
});
