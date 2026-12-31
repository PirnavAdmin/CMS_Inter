/**
 * PIRNAV COLLEGE MANAGEMENT SYSTEM — Non-Teaching Staff Service
 * 
 * Provides centralized data access, role-based workflows, remote API integration,
 * and seamless offline/localStorage fallback.
 */

import apiClient from "@/api/apiClient.js";
import { getAuthUser } from "@/modules/auth/authStorage.js";
import { announcementService } from "@/services/announcementService.js";
import { attendanceService } from "@/api/attendanceService.js";

const STORAGE_PREFIX = "cms_nonteaching_v2_";

function getStored(key, fallback) {
  try {
    if (typeof window === "undefined") return fallback;
    const raw = window.localStorage.getItem(STORAGE_PREFIX + key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function setStored(key, value) {
  try {
    if (typeof window === "undefined") return;
    window.localStorage.setItem(STORAGE_PREFIX + key, JSON.stringify(value));
  } catch {
    /* storage unavailable */
  }
}

export const getEmptyNtsUser = () => {
  const authUser = getAuthUser() || {};
  const name = String(authUser.name || authUser.fullName || authUser.username || "").trim();
  return {
    id: authUser.staffId || authUser.id || "",
    staffId: authUser.staffId || authUser.id || null,
    employeeId: authUser.employeeId || authUser.empId || "",
    name,
    fullName: name,
    displayName: name,
    email: authUser.email || "",
    role: authUser.role || "",
    department: authUser.department || authUser.departmentName || "",
    designation: authUser.designation || authUser.designationName || "",
    departmentName: authUser.departmentName || authUser.department || "",
    designationName: authUser.designationName || authUser.designation || "",
    staffType: authUser.staffType || "",
    mobile: authUser.mobile || authUser.phone || "",
    phone: authUser.phone || authUser.mobile || "",
    joiningDate: authUser.joiningDate || authUser.dateOfJoining || "",
    campusName: authUser.campusName || "",
    bloodGroup: authUser.bloodGroup || "",
    gender: authUser.gender || "",
    dob: authUser.dob || "",
    address: authUser.address || "",
    emergencyContact: authUser.emergencyContact || authUser.altMobile || "",
    qualification: authUser.qualification || "",
    reportingManager: authUser.reportingManager || "",
    shift: authUser.shift || "",
    employmentType: authUser.employmentType || "",
    status: authUser.status || "",
  };
};

export const DEFAULT_NTS_USER = getEmptyNtsUser();
export const DEFAULT_LEAVE_BALANCES = [];
export const INITIAL_LEAVE_HISTORY = [];
export const INITIAL_TASKS = [];
export const INITIAL_ANNOUNCEMENTS = [];
export const INITIAL_SUPPORT_TICKETS = [];

export function generateOctoberAttendanceLogs() {
  return [];
}

// ──────────────────────────────────────────────────────────────────────────
// Service API Methods
// ──────────────────────────────────────────────────────────────────────────

export const nonTeachingService = {
  // Profile (Live DB integration via /api/v1/staff/me)
  fetchProfile: async () => {
    try {
      const res = await apiClient.get("/api/v1/staff/me");
      const d = res?.data || res;
      if (d && (d.id || d.employeeId || d.email)) {
        const base = nonTeachingService.getProfile();
        const fullName = `${d.firstName || ""} ${d.middleName || ""} ${d.lastName || ""}`.trim() || d.fullName || base.name;

        let ecStr = "+91 98765 00112 (Spouse)";
        if (d.emergencyContact) {
          if (typeof d.emergencyContact === "object") {
            const p = d.emergencyContact.mobile || d.emergencyContact.alternateMobile || "";
            const r = d.emergencyContact.relationship || d.emergencyContact.contactName || "";
            ecStr = p && r ? `${p} (${r})` : p || r || ecStr;
          } else {
            ecStr = String(d.emergencyContact);
          }
        } else if (d.alternateMobile) {
          ecStr = d.alternateMobile;
        }

        let addrStr = "";
        if (d.currentAddress) {
          if (typeof d.currentAddress === "object") {
            const parts = [
              d.currentAddress.street || d.currentAddress.currentAddress,
              d.currentAddress.city,
              d.currentAddress.state,
              d.currentAddress.pincode,
            ].filter(Boolean);
            addrStr = parts.length > 0 ? parts.join(", ") : addrStr;
          } else {
            addrStr = String(d.currentAddress);
          }
        }

        const updated = {
          ...base,
          id: d.id || base.id,
          staffId: d.id || base.staffId,
          employeeId: d.employeeId || base.employeeId || "",
          name: fullName,
          fullName: fullName,
          displayName: fullName,
          email: d.email || base.email,
          department: d.departmentName || d.department || base.department,
          designation: d.designationName || d.designation || base.designation,
          departmentName: d.departmentName || d.department || base.departmentName,
          designationName: d.designationName || d.designation || base.designationName,
          mobile: d.mobile || d.phone || base.mobile,
          emergencyContact: ecStr,
          address: addrStr,
          qualification: d.highestQualification || d.qualification || base.qualification,
          gender: d.gender || base.gender,
          bloodGroup: d.bloodGroup || base.bloodGroup,
          dob: d.dob || (d.dateOfBirth ? String(d.dateOfBirth).split("T")[0] : base.dob),
          joiningDate: d.joiningDate || (d.dateOfJoining ? String(d.dateOfJoining).split("T")[0] : base.joiningDate),
          reportingManager: d.reportingManager || base.reportingManager,
          shift: d.shift || base.shift,
          status: d.status || base.status,
          employmentType: d.employmentType || base.employmentType,
          campusName: d.campusName || base.campusName,
        };
        nonTeachingService.updateProfile(updated);
        return updated;
      }
    } catch {
      /* Fallback gracefully */
    }
    return nonTeachingService.getProfile();
  },

  getProfile: () => {
    const base = getEmptyNtsUser();
    const stored = getStored("profile", null);
    const merged = {
      ...base,
      ...(stored || {}),
    };
    const cleanName = String(merged.displayName || merged.name || merged.fullName || "").trim();
    return {
      ...merged,
      name: cleanName,
      fullName: cleanName,
      displayName: cleanName,
    };
  },

  updateProfile: (updates) => {
    const current = nonTeachingService.getProfile();
    const updated = { ...current, ...updates };
    setStored("profile", updated);
    return updated;
  },

  // Attendance
  getAttendanceLogs: () => {
    return getStored("attendance_logs", []);
  },

  getAttendanceSummary: () => null,

  recordPunch: (action) => {
    const now = new Date();
    const timeStr = now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: true });
    return { success: true, action, timeStr };
  },

  // Leave Balances & History
  getLeaveBalances: () => {
    return getStored("leave_balances", DEFAULT_LEAVE_BALANCES);
  },

  getLeaveHistory: () => {
    return getStored("leave_history", INITIAL_LEAVE_HISTORY);
  },

  fetchLeaveData: async () => {
    try {
      const [histRes, catRes] = await Promise.allSettled([
        apiClient.get("/api/v1/staff-attendance/leave/my-history"),
        apiClient.get("/api/v1/leave-categories"),
      ]);

      let balances = [];
      let history = [];

      if (histRes.status === "fulfilled") {
        const d = histRes.value?.data?.data || histRes.value?.data?.Data;
        if (d) {
          if (Array.isArray(d.history)) history = d.history;
          if (Array.isArray(d.balances)) {
            balances = d.balances;
          } else if (d.balance && typeof d.balance === "object" && !Array.isArray(d.balance)) {
            const b = d.balance;
            const tones = ["blue", "green", "purple", "amber"];
            if (Array.isArray(b.categories) && b.categories.length > 0) {
              balances = b.categories.map((c, idx) => ({
                code: c.categoryCode || c.code || "LEAVE",
                categoryCode: c.categoryCode || c.code || "LEAVE",
                type: c.categoryName || c.name || "Leave",
                categoryName: c.categoryName || c.name || "Leave",
                title: c.categoryName || c.name || "Leave",
                total: Number(c.total ?? c.annualQuota ?? 0),
                remaining: Number(c.remaining ?? c.balance ?? 0),
                used: Number(c.used ?? 0),
                tone: tones[idx % tones.length],
              }));
            }
          }
        }
      }

      if (catRes.status === "fulfilled") {
        const catList = catRes.value?.data?.data || catRes.value?.data?.Data || catRes.value?.data || [];
        if (Array.isArray(catList) && catList.length > 0 && balances.length === 0) {
          const tones = ["blue", "green", "purple", "amber"];
          balances = catList.map((c, idx) => ({
            code: c.categoryCode || c.code || "LEAVE",
            categoryCode: c.categoryCode || c.code || "LEAVE",
            type: c.categoryName || c.name || "Leave",
            categoryName: c.categoryName || c.name || "Leave",
            title: c.categoryName || c.name || "Leave",
            total: Number(c.annualQuota) || 0,
            remaining: Number(c.remaining ?? c.annualQuota) || 0,
            used: Number(c.used) || 0,
            tone: tones[idx % tones.length],
          }));
        }
      }

      setStored("leave_balances", balances);
      setStored("leave_history", history);

      return { balances, history };
    } catch {
      /* fallback */
    }
    return {
      balances: nonTeachingService.getLeaveBalances(),
      history: nonTeachingService.getLeaveHistory(),
    };
  },

  fetchAttendanceSummary: async () => {
    const res = await apiClient.get("/api/v1/staff-attendance/my-history?period=month");
    const payload = res?.data?.data || res?.data?.Data || res?.data;
    const metrics = payload?.metrics || payload?.Metrics || payload?.summary || payload?.Summary;
    if (!metrics) return null;
    const workingDays = parseInt(String(metrics.workingDays ?? metrics.WorkingDays ?? "0"), 10) || 0;
    const presentDays = parseInt(String(metrics.presentDays ?? metrics.PresentDays ?? "0"), 10) || 0;
    const approvedLeaves = parseInt(String(metrics.leaves ?? metrics.Leaves ?? metrics.approvedLeaves ?? metrics.ApprovedLeaves ?? "0"), 10) || 0;
    const absentDays = parseInt(String(metrics.absentDays ?? metrics.AbsentDays ?? "0"), 10) || 0;
    const rawPct = metrics.attendancePercentage ?? metrics.AttendancePercentage ?? metrics.attendanceRate ?? metrics.AttendanceRate;
    const attendanceRate = rawPct != null && Number.isFinite(Number(rawPct))
      ? Math.round(Number(rawPct) * 10) / 10
      : (workingDays > 0 ? Math.round((presentDays / workingDays) * 1000) / 10 : 0);
    return {
      attendanceRate,
      workingDays,
      presentDays,
      approvedLeaves,
      absentDays,
    };
  },

  // Tasks (Connected to /api/v1/staff-tasks)
  fetchTasks: async () => {
    try {
      const res = await apiClient.get("/api/v1/staff-tasks/my");
      const list = res?.data?.data || res?.data || [];
      if (Array.isArray(list)) {
        setStored("tasks", list);
        return list;
      }
    } catch {
      /* fallback */
    }
    return nonTeachingService.getTasks();
  },

  getTasks: () => {
    return getStored("tasks", []);
  },

  updateTaskStatus: async (taskId, newStatus) => {
    await apiClient.put(`/api/v1/staff-tasks/${taskId}/status`, { status: newStatus });
    const tasks = nonTeachingService.getTasks();
    const updated = tasks.map((t) => (t.id === taskId ? { ...t, status: newStatus } : t));
    setStored("tasks", updated);
    return updated;
  },

  addTask: async (task) => {
    const res = await apiClient.post("/api/v1/staff-tasks", task);
    const createdTask = res?.data?.data ?? res?.data;
    if (!createdTask) throw new Error("Failed to create task on server.");
    const tasks = nonTeachingService.getTasks();
    const updated = [createdTask, ...tasks.filter((t) => t.id !== createdTask.id)];
    setStored("tasks", updated);
    return createdTask;
  },

  // Announcements
  getAnnouncements: () => {
    return announcementService.getNonTeachingAnnouncements();
  },

  addAnnouncement: (announcement) => {
    return announcementService.createAnnouncement({
      ...announcement,
      targetAudience: announcement.targetAudience || "Non-Teaching Staff",
    });
  },

  deleteAnnouncement: (id) => {
    return announcementService.deleteAnnouncement(id);
  },

  // Support Tickets (Connected to /api/v1/support-tickets)
  fetchSupportTickets: async () => {
    try {
      const res = await apiClient.get("/api/v1/support-tickets/my");
      const list = res?.data?.data || res?.data || [];
      if (Array.isArray(list)) {
        setStored("support_tickets", list);
        return list;
      }
    } catch {
      /* fallback */
    }
    return nonTeachingService.getSupportTickets();
  },

  getSupportTickets: () => {
    return getStored("support_tickets", []);
  },

  createSupportTicket: async (ticket) => {
    const res = await apiClient.post("/api/v1/support-tickets", ticket);
    const created = res?.data?.data ?? res?.data;
    if (!created) throw new Error("Failed to create support ticket on server.");
    const tickets = nonTeachingService.getSupportTickets();
    const updated = [created, ...tickets.filter((t) => t.id !== created.id)];
    setStored("support_tickets", updated);
    return created;
  },
};
