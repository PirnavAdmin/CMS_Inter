import { getAuthUser } from "@/modules/auth/authStorage.js";

function getPrimaryRoleLower(user) {
  const primary = user?.role ?? user?.Role ?? user?.roleName ?? "";
  const primaryStr = String(primary).trim().toLowerCase();
  if (primaryStr) return primaryStr;
  const fallback = user?.designation ?? user?.Designation ?? user?.designationName ?? user?.staffType ?? user?.StaffType ?? "";
  return String(fallback).trim().toLowerCase();
}

function isSuperAdminRole(roleLower) {
  return roleLower === "super admin" || roleLower === "super_admin" || roleLower === "superadmin" || roleLower === "platform admin";
}

function isCanteenManagerRole(roleLower) {
  return (
    roleLower === "canteen manager" ||
    roleLower === "canteen_manager" ||
    roleLower === "canteen-manager" ||
    roleLower === "canteen admin" ||
    roleLower === "canteen_admin" ||
    roleLower === "canteen-admin"
  );
}

function isCanteenStaffRole(roleLower) {
  return (
    roleLower === "canteen chef" ||
    roleLower === "canteen_chef" ||
    roleLower === "canteen-chef" ||
    roleLower === "canteen staff" ||
    roleLower === "canteen_staff" ||
    roleLower === "canteen-staff"
  );
}

function isCashierRole(roleLower) {
  return roleLower === "cashier";
}

function isAccountantRole(roleLower) {
  return roleLower.includes("accountant") || roleLower === "accounts" || roleLower.includes("finance");
}

function isTransportManagerRole(roleLower) {
  return roleLower.includes("transport manager") || roleLower.includes("transport_manager") || roleLower.includes("transport-manager");
}

function isDriverRole(roleLower) {
  return roleLower === "driver" || roleLower === "bus driver" || roleLower === "bus_driver" || roleLower === "attendant" || roleLower === "bus attendant";
}

function isWardenRole(roleLower) {
  return roleLower.includes("warden");
}

function isInventoryRole(roleLower) {
  return roleLower.includes("inventory");
}

function isNonTeachingRole(roleLower) {
  return roleLower.includes("non-teaching") || roleLower.includes("non_teaching") || roleLower.includes("nonteaching") || roleLower.includes("reception");
}

function isExamCellRole(roleLower) {
  return roleLower.includes("exam");
}

function isAdminRole(roleLower) {
  if (isSuperAdminRole(roleLower) || isCanteenManagerRole(roleLower)) return false;
  return roleLower === "admin" || roleLower === "administrator" || roleLower === "college admin" || roleLower === "principal" || roleLower === "dean";
}

function isFacultyRole(roleLower) {
  return roleLower.includes("faculty") || roleLower.includes("teacher") || roleLower.includes("teaching") || roleLower === "hod";
}

function isStudentRole(roleLower) {
  return roleLower === "student";
}

function isParentRole(roleLower) {
  return roleLower === "parent";
}

const ROLE_ATTENDANCE_PATHS = [
  { match: isAccountantRole, path: "/accountant-dashboard/my-attendance" },
  { match: isExamCellRole, path: "/exam-cell-dashboard/check-in-out" },
  { match: isTransportManagerRole, path: "/transport-manager/my-attendance" },
  { match: isDriverRole, path: "/driver/attendance" },
  { match: isNonTeachingRole, path: "/non-teaching-dashboard/attendance" },
  { match: isWardenRole, path: "/warden-dashboard/my-attendance" },
  { match: isInventoryRole, path: "/inventory-dashboard" },
  { match: isAdminRole, path: "/admin-dashboard/attendance/staff?tab=my-attendance" },
];

const ROLE_LEAVE_PATHS = [
  { match: isAdminRole, path: "/admin-dashboard/leave-management?tab=requests" },
  { match: isAccountantRole, path: "/accountant-dashboard/leave" },
  { match: isTransportManagerRole, path: "/transport-manager/leave" },
  { match: isDriverRole, path: "/driver/leave" },
  { match: isNonTeachingRole, path: "/non-teaching-dashboard/leave" },
  { match: isInventoryRole, path: "/inventory-dashboard/leave" },
  { match: isWardenRole, path: "/warden-dashboard/my-leaves" },
];

const ROLE_PAYSLIP_PATHS = [
  { match: isAdminRole, path: "/admin-dashboard/payroll/payslips" },
  { match: isAccountantRole, path: "/accountant-dashboard/payroll" },
  { match: isTransportManagerRole, path: "/transport-manager/payslips" },
  { match: isDriverRole, path: "/driver/payslips" },
  { match: isNonTeachingRole, path: "/non-teaching-dashboard/payslips" },
  { match: isInventoryRole, path: "/inventory-dashboard/payslips" },
];

const ROLE_REIMBURSEMENT_PATHS = [
  { match: isAdminRole, path: "/admin-dashboard/reimbursement?tab=review&action=view" },
  { match: isAccountantRole, path: "/accountant-dashboard/reimbursement?tab=history&action=view" },
  { match: isTransportManagerRole, path: "/transport-manager/reimbursements" },
  { match: isWardenRole, path: "/warden-dashboard/expenses" },
];

function resolveFromList(list, roleLower, fallback) {
  const hit = list.find((entry) => entry.match(roleLower));
  return hit ? hit.path : fallback;
}

function appendQueryParams(baseUrl, extraParams = {}) {
  if (!baseUrl) return "/";
  const [pathname, rawSearch = ""] = String(baseUrl).split("?");
  const params = new URLSearchParams(rawSearch);
  for (const [k, v] of Object.entries(extraParams)) {
    if (v !== null && v !== undefined && String(v) !== "" && !params.has(k)) {
      params.set(k, String(v));
    }
  }
  const qs = params.toString();
  return qs ? `${pathname}?${qs}` : pathname;
}

/**
 * Resolves the exact destination route + query parameters for a clicked notification
 * using its payload (`actionUrl`, `type`, `referenceId`, `title`) and current user role.
 */
export function resolveNotificationTarget(notif, authUser = null) {
  const user = authUser || getAuthUser() || {};
  const roleLower = getPrimaryRoleLower(user);
  const rawUrl = String(notif?.actionUrl || "").trim();
  const [rawPathRaw, rawSearch = ""] = rawUrl.split("?");
  const rawPath = rawPathRaw.toLowerCase();
  const existingParams = new URLSearchParams(rawSearch);
  const typeLower = String(notif?.type || "").toLowerCase();
  const titleLower = String(notif?.title || "").toLowerCase();
  const isGroupedMultiple = Boolean(notif?.isGrouped || Number(notif?.groupCount || 1) > 1);
  const refId = !isGroupedMultiple && notif?.referenceId != null && Number(notif.referenceId) > 0 ? Number(notif.referenceId) : null;
  const existingQueryObj = Object.fromEntries(existingParams.entries());

  // 0. Super Admin Portal routing
  if (isSuperAdminRole(roleLower)) {
    if (typeLower.includes("enquir") || rawPath.includes("enquir") || titleLower.includes("enquiry")) {
      return appendQueryParams("/super-admin/enquiries", {
        ...existingQueryObj,
        ...(refId ? { enquiryId: refId } : {}),
      });
    }
    if (rawPath.includes("landing")) return "/super-admin/landing-config";
    if (rawPath.includes("college")) return "/super-admin/colleges";
    if (rawPath.includes("subscription") || rawPath.includes("renewal")) return "/super-admin/subscriptions";
    if (rawPath.startsWith("/super-admin")) return rawUrl;
    return "/super-admin/dashboard";
  }

  // Non-SuperAdmin users cannot access Enquiry Management
  if (typeLower.includes("enquir") || rawPath.includes("enquir") || titleLower.includes("enquiry")) {
    return null;
  }

  // 0b. Canteen Wallet Top-Up / Ledger routing
  if (typeLower.includes("wallet") || rawPath.includes("/wallet")) {
    if (isStudentRole(roleLower)) return "/student-dashboard/canteen/wallet";
    if (isNonTeachingRole(roleLower)) return "/non-teaching-dashboard/canteen/wallet";
    if (isFacultyRole(roleLower)) return "/faculty-dashboard/canteen/wallet";
    if (isCashierRole(roleLower)) return "/cashier-dashboard/wallets?tab=pending";
    if (isCanteenManagerRole(roleLower)) return "/canteen-manager/wallets?tab=pending";
    if (isAdminRole(roleLower)) return "/admin-dashboard/canteen/wallets?tab=pending";
  }

  // 1. Canteen Orders
  if (typeLower.includes("canteen") || typeLower === "order" || rawPath.includes("/canteen") || rawPath.includes("/cashier") || rawPath.startsWith("/staff/board")) {
    if (isStudentRole(roleLower)) return "/student-dashboard/canteen/orders";
    if (isFacultyRole(roleLower)) return "/faculty-dashboard/canteen/orders";
    if (isCashierRole(roleLower)) return "/cashier-dashboard/orders";
    if (isCanteenStaffRole(roleLower, user) || rawPath.startsWith("/staff/board") || rawPath.startsWith("/canteen-staff-dashboard")) {
      return rawPath.includes("board") ? "/canteen-staff-dashboard/board" : "/canteen-staff-dashboard/kitchen";
    }
    if (isCanteenManagerRole(roleLower)) {
      return "/canteen-manager/orders";
    }
    if (isAdminRole(roleLower)) {
      return "/admin-dashboard/canteen/orders";
    }
  }

  // 2. Certificates (Student <-> Admin / Principal / Exam Cell <-> Parent)
  if (rawPath.includes("certificate") || typeLower.includes("certif")) {
    if (isStudentRole(roleLower)) {
      return appendQueryParams("/student-dashboard/certificates", {
        ...existingQueryObj,
        ...(refId ? { certificateId: refId } : {}),
      });
    }
    if (isParentRole(roleLower)) {
      return appendQueryParams("/parent-dashboard/documents", {
        ...existingQueryObj,
        ...(refId ? { certificateId: refId } : {}),
      });
    }
    const certBase = isExamCellRole(roleLower) ? "/exam-cell-dashboard/certificates" : "/admin-dashboard/certificates";
    return appendQueryParams(certBase, {
      tab: existingQueryObj.tab || "actions",
      ...existingQueryObj,
      ...(refId ? { requestId: existingQueryObj.requestId || refId, certificateId: refId } : {}),
    });
  }

  // 3. Staff Attendance Regularization / My Attendance / Student Attendance
  if (
    rawPath.includes("/attendance") ||
    rawPath.includes("/my-attendance") ||
    rawPath.includes("/check-in-out") ||
    typeLower.includes("attend")
  ) {
    // Admin review notification for staff regularization request
    if (
      isAdminRole(roleLower) &&
      (rawUrl.includes("view=regularize") || rawPath.includes("/attendance/staff") || titleLower.includes("regularization request"))
    ) {
      return appendQueryParams("/admin-dashboard/attendance/staff", {
        ...existingQueryObj,
        tab: "staff-attendance",
        view: "regularize",
        regScreen: existingQueryObj.regScreen || "pending",
        ...(refId ? { regId: refId } : {}),
      });
    }

    if (isStudentRole(roleLower)) {
      return appendQueryParams("/student-dashboard/attendance", existingQueryObj);
    }
    if (isParentRole(roleLower)) {
      return appendQueryParams("/parent-dashboard/attendance", existingQueryObj);
    }

    const staffBase = resolveFromList(ROLE_ATTENDANCE_PATHS, roleLower, "/faculty-dashboard/my-attendance");
    return appendQueryParams(staffBase, {
      ...existingQueryObj,
      ...(refId ? { regId: refId } : {}),
    });
  }

  // 4. Student Admissions
  if (rawPath.includes("/admission") || typeLower === "admission") {
    if (isAccountantRole(roleLower)) {
      return "/accountant-dashboard/fees";
    }
    if (refId) {
      return appendQueryParams("/admin-dashboard/admission", {
        ...existingQueryObj,
        view: existingQueryObj.view || "preview",
        admissionId: existingQueryObj.admissionId || refId,
      });
    }
    return appendQueryParams("/admin-dashboard/admission", {
      ...existingQueryObj,
      view: existingQueryObj.view || "requests",
    });
  }

  // 5. Leave Management
  if (rawPath.includes("/leave") || typeLower === "leave") {
    if (isParentRole(roleLower)) {
      return "/parent-dashboard";
    }
    const leaveBase = resolveFromList(ROLE_LEAVE_PATHS, roleLower, "/faculty-dashboard/leave");
    const extraIdParams = isAdminRole(roleLower)
      ? (refId ? { view: existingQueryObj.leaveId || existingQueryObj.view || refId } : {})
      : (refId ? { leaveId: existingQueryObj.leaveId || refId } : {});
    return appendQueryParams(leaveBase, {
      ...existingQueryObj,
      ...extraIdParams,
    });
  }

  // 6. Marks & Results
  if (rawPath.includes("/marks") || rawPath.includes("/results") || typeLower === "marks" || typeLower === "results") {
    if (isStudentRole(roleLower)) {
      return appendQueryParams("/student-dashboard/results", { ...existingQueryObj, ...(refId ? { examinationId: refId } : {}) });
    }
    if (isParentRole(roleLower)) {
      return appendQueryParams("/parent-dashboard/academics", {
        tab: "results",
        ...existingQueryObj,
        ...(refId ? { exam: existingQueryObj.exam || refId, examinationId: refId } : {}),
      });
    }
    if (isExamCellRole(roleLower)) {
      const target = rawPath.includes("/marks") && !rawPath.includes("/results")
        ? "/exam-cell-dashboard/marks-entry"
        : "/exam-cell-dashboard/results";
      return appendQueryParams(target, { ...existingQueryObj, ...(refId ? { examinationId: refId } : {}) });
    }
    if (isAdminRole(roleLower)) {
      return appendQueryParams("/admin-dashboard/results", { ...existingQueryObj, ...(refId ? { examinationId: refId } : {}) });
    }
    return appendQueryParams("/faculty-dashboard/marks", { ...existingQueryObj, ...(refId ? { examinationId: refId } : {}) });
  }

  // 7. Examinations & Invigilation Duties
  if (rawPath.includes("duties") || titleLower.includes("duty") || titleLower.includes("invigilation")) {
    const dutyBase = isExamCellRole(roleLower) ? "/exam-cell-dashboard/duties" : "/faculty-dashboard/exam-duties";
    return appendQueryParams(dutyBase, { ...existingQueryObj, ...(refId ? { examinationId: refId } : {}) });
  }
  if (rawPath.includes("examinations") || typeLower.includes("exam")) {
    if (isParentRole(roleLower)) {
      return appendQueryParams("/parent-dashboard/examinations", {
        ...existingQueryObj,
        ...(refId ? { examId: existingQueryObj.examId || refId, examinationId: refId } : {}),
      });
    }
    if (isStudentRole(roleLower)) {
      return appendQueryParams("/student-dashboard/examinations", { ...existingQueryObj, ...(refId ? { examinationId: refId } : {}) });
    }
    if (isExamCellRole(roleLower)) {
      return appendQueryParams("/exam-cell-dashboard/exams", { ...existingQueryObj, ...(refId ? { examinationId: refId } : {}) });
    }
    if (isAdminRole(roleLower)) {
      return appendQueryParams("/admin-dashboard/examinations", { ...existingQueryObj, ...(refId ? { examinationId: refId } : {}) });
    }
    return appendQueryParams("/faculty-dashboard/exam-duties", { ...existingQueryObj, ...(refId ? { examinationId: refId } : {}) });
  }

  // 8. Reimbursements
  if (rawPath.includes("reimburse") || typeLower.includes("reimburse")) {
    const reimbBase = resolveFromList(ROLE_REIMBURSEMENT_PATHS, roleLower, "/faculty-dashboard/reimbursements");
    return appendQueryParams(reimbBase, { ...existingQueryObj, ...(refId ? { claimId: refId } : {}) });
  }

  // 9. Payroll / Payslips
  if (rawPath.includes("payroll") || rawPath.includes("payslip") || typeLower === "payroll") {
    if (isAdminRole(roleLower) && (rawPath.endsWith("/payroll") || titleLower.includes("revision"))) {
      return "/admin-dashboard/payroll/revisions";
    }
    const payslipBase = resolveFromList(ROLE_PAYSLIP_PATHS, roleLower, "/faculty-dashboard/payslips");
    return appendQueryParams(payslipBase, { ...existingQueryObj, ...(refId ? { payslipId: refId } : {}) });
  }

  // 10. Fee Management / Fee Alerts
  if (typeLower === "fee" || rawPath.includes("fee")) {
    if (isStudentRole(roleLower)) return "/student-dashboard/fees";
    if (isParentRole(roleLower)) return "/parent-dashboard/fees";
    if (isAccountantRole(roleLower)) return "/accountant-dashboard/fees";
    if (isAdminRole(roleLower)) return "/admin-dashboard/fee-structure";
  }

  // 11. Holidays & Academic Calendar
  if (typeLower === "holiday" || typeLower === "academiccalendar" || rawPath.includes("holiday") || rawPath.includes("academic-calendar")) {
    if (isStudentRole(roleLower)) return "/student-dashboard/holidays";
    if (isParentRole(roleLower)) return "/parent-dashboard/announcements?tab=events";
    if (isFacultyRole(roleLower)) return "/faculty-dashboard/holidays";
    if (isAccountantRole(roleLower)) return "/accountant-dashboard/holidays";
    if (isExamCellRole(roleLower)) return "/exam-cell-dashboard/holidays";
    if (isTransportManagerRole(roleLower)) return "/transport-manager/holidays";
    if (isDriverRole(roleLower)) return "/driver/holidays";
    if (isWardenRole(roleLower)) return "/warden-dashboard/holidays";
    if (isAdminRole(roleLower)) {
      return (typeLower === "academiccalendar" || rawPath.includes("academic-calendar"))
        ? "/admin-dashboard/academic-calendar"
        : "/admin-dashboard/holidays";
    }
  }

  // 12. Timetable
  if (typeLower === "timetable" || rawPath.includes("timetable")) {
    if (isStudentRole(roleLower)) return "/student-dashboard/timetable";
    if (isParentRole(roleLower)) return "/parent-dashboard/timetable";
    if (isFacultyRole(roleLower)) return "/faculty-dashboard/timetable";
    if (isAdminRole(roleLower)) return "/admin-dashboard/timetable";
  }

  // 13. Hostel
  if (typeLower === "hostel" || rawPath.includes("hostel")) {
    if (isStudentRole(roleLower)) return "/student-dashboard/hostel";
    if (isParentRole(roleLower)) return "/parent-dashboard/children";
    if (isWardenRole(roleLower)) return "/warden-dashboard/leave-requests";
    if (isAdminRole(roleLower)) return "/admin-dashboard/hostel";
  }

  // 14. Transport
  if (typeLower === "transport" || rawPath.includes("transport")) {
    if (isStudentRole(roleLower)) return "/student-dashboard/transport";
    if (isTransportManagerRole(roleLower)) return "/transport-manager/operations";
    if (isDriverRole(roleLower)) return "/driver";
    if (isAdminRole(roleLower)) return "/admin-dashboard/transport";
  }

  // 15. Promotions
  if (typeLower === "promotion" || rawPath.includes("promotion")) {
    if (isStudentRole(roleLower)) return "/student-dashboard/profile";
    if (isParentRole(roleLower)) return "/parent-dashboard/academics?tab=results";
    if (isExamCellRole(roleLower)) return "/exam-cell-dashboard/promotions";
    if (isAdminRole(roleLower)) return "/admin-dashboard/promotion";
  }

  // 16. Offer Letter / Staff Onboarding
  if (typeLower === "offerletter" || rawPath === "/faculty-dashboard/profile") {
    return appendQueryParams(isAdminRole(roleLower) ? "/admin-dashboard/faculty" : "/faculty-dashboard/profile", existingQueryObj);
  }

  // 17. Legacy prefix normalization
  if (rawPath.startsWith("/dashboard/")) {
    return rawUrl.replace(/^\/dashboard\//i, "/admin-dashboard/");
  }

  if (rawPath.startsWith("/student/")) {
    const mapped = rawPathRaw
      .replace(/^\/student\/fees\/receipt\/.+$/i, "/student-dashboard/fees")
      .replace(/^\/student\/halltickets\/.+$/i, "/student-dashboard/examinations")
      .replace(/^\/student\/dashboard$/i, typeLower.includes("holiday") ? "/student-dashboard/holidays" : "/student-dashboard")
      .replace(/^\/student\//i, "/student-dashboard/");
    return appendQueryParams(mapped, { ...existingQueryObj, ...(refId ? { referenceId: refId } : {}) });
  }

  if (rawPath.startsWith("/parent/")) {
    const mapped = rawPathRaw
      .replace(/^\/parent\/dashboard$/i, "/parent-dashboard")
      .replace(/^\/parent\/results$/i, "/parent-dashboard/academics?tab=results")
      .replace(/^\/parent\/hostel$/i, "/parent-dashboard/children")
      .replace(/^\/parent\/certificates$/i, "/parent-dashboard/documents")
      .replace(/^\/parent\//i, "/parent-dashboard/");
    return appendQueryParams(mapped, { ...existingQueryObj, ...(refId ? { referenceId: refId } : {}) });
  }

  if (rawUrl) {
    return rawUrl;
  }

  // Safe portal landing fallback if ActionUrl was null on old/manual test notifications
  if (isStudentRole(roleLower)) return "/student-dashboard";
  if (isParentRole(roleLower)) return "/parent-dashboard";
  if (isAccountantRole(roleLower)) return "/accountant-dashboard";
  if (isExamCellRole(roleLower)) return "/exam-cell-dashboard";
  if (isTransportManagerRole(roleLower)) return "/transport-manager/overview";
  if (isDriverRole(roleLower)) return "/driver";
  if (isWardenRole(roleLower)) return "/warden-dashboard";
  if (isInventoryRole(roleLower)) return "/inventory-dashboard";
  if (isCashierRole(roleLower)) return "/cashier-dashboard";
  if (isCanteenManagerRole(roleLower)) return "/canteen-manager";
  if (isCanteenStaffRole(roleLower, user)) return "/canteen-staff-dashboard";
  if (isNonTeachingRole(roleLower)) return "/non-teaching-dashboard";
  if (isAdminRole(roleLower)) return roleLower === "principal" ? "/principal-dashboard" : "/admin-dashboard";
  return "/faculty-dashboard";
}

const GENERIC_PORTAL_ROOTS = new Set([
  "/",
  "/admin-dashboard",
  "/principal-dashboard",
  "/faculty-dashboard",
  "/non-teaching-dashboard",
  "/student-dashboard",
  "/parent-dashboard",
  "/accountant-dashboard",
  "/cashier-dashboard",
  "/exam-cell-dashboard",
  "/warden-dashboard",
  "/driver",
  "/inventory-dashboard",
  "/transport-manager",
  "/transport-manager/overview",
  "/canteen-manager",
  "/canteen-staff-dashboard",
  "/super-admin/dashboard",
]);

function normalizeRoutePath(path) {
  const cleaned = String(path || "")
    .trim()
    .toLowerCase()
    .replace(/\/+$/, "");
  if (!cleaned) return "/";
  // Harmonize singular/plural route variants used across sidebars
  if (cleaned === "/non-teaching-dashboard/payslip") return "/non-teaching-dashboard/payslips";
  return cleaned;
}

/**
 * Returns true if directly navigating to `(currentPathname, currentSearch)` opens
 * the target screen for `notif`, so it can be auto-marked read and moved to History.
 */
export function doesRouteMatchNotification(currentPathname, currentSearch, notif, authUser = null) {
  if (!notif || notif.isRead) return false;
  const resolvedTarget = resolveNotificationTarget(notif, authUser);
  if (!resolvedTarget) return false;

  const [rawTargetPath, rawTargetSearch = ""] = String(resolvedTarget).split("?");
  const targetPath = normalizeRoutePath(rawTargetPath);
  const currentPath = normalizeRoutePath(currentPathname);
  if (!targetPath || targetPath !== currentPath) return false;

  // Never auto-dismiss notifications on a generic portal dashboard home unless
  // the notification's explicit ActionUrl intentionally pointed to that root route.
  if (GENERIC_PORTAL_ROOTS.has(targetPath)) {
    const [rawActionPath] = String(notif?.actionUrl || "").trim().split("?");
    const normActionPath = normalizeRoutePath(rawActionPath);
    if (!rawActionPath || normActionPath !== targetPath) {
      return false;
    }
  }

  const targetParams = new URLSearchParams(rawTargetSearch);
  const currentParams = new URLSearchParams(String(currentSearch || "").replace(/^\?/, ""));

  for (const paramKey of ["tab", "regScreen", "action"]) {
    const targetVal = targetParams.get(paramKey);
    const currentVal = currentParams.get(paramKey);
    if (targetVal && currentVal && targetVal.toLowerCase() !== currentVal.toLowerCase()) {
      return false;
    }
  }

  const targetView = targetParams.get("view");
  const currentView = currentParams.get("view");
  if (targetView && currentView && !/^\d+$/.test(targetView) && targetView.toLowerCase() !== currentView.toLowerCase()) {
    return false;
  }

  return true;
}
