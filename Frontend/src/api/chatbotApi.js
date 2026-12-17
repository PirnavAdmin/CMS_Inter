import * as signalR from "@microsoft/signalr";
import apiClient from "./apiClient.js";
import apiEndpoints from "./apiEndpoints.js";
import { env } from "../config/env.js";
import { getAuthToken } from "../modules/auth/authStorage.js";

/**
 * Portal-specific fallback personas (CampusAI for CMS Central).
 * Mirrors ChatbotService portal headers strictly.
 */
const LOCAL_ROLE_FALLBACKS = {
  superadmin: {
    role: "Super Admin",
    personaTitle: "Platform AI",
    welcomeMessage:
      "Hi! I'm **Platform AI** (`CampusAI`). Ask me about tenant colleges, subscriptions, audit trails, system architecture, or ask me to open any governance module.",
    routes: {
      college: { route: "/super-admin/colleges", label: "Colleges Registry" },
      subscription: { route: "/super-admin/subscriptions", label: "Subscriptions" },
      admin: { route: "/super-admin/admins", label: "College Admins" },
      enquiry: { route: "/super-admin/enquiries", label: "Demo Enquiries" },
      audit: { route: "/super-admin/platform/audit-logs", label: "Platform Audit Logs" },
      setting: { route: "/super-admin/platform/settings", label: "Global Settings" },
    },
  },
  principal: {
    role: "Principal Portal",
    personaTitle: "Executive AI",
    welcomeMessage:
      "Good day! I'm **Executive AI** (`CampusAI`). Ask for live campus KPIs, payroll, hostel or transport snapshots, upcoming exams, or ask me to stage an announcement.",
    routes: {
      student: { route: "/admin-dashboard/students", label: "Student Directory" },
      attendance: { route: "/admin-dashboard/attendance", label: "Campus Attendance" },
      exam: { route: "/admin-dashboard/examinations", label: "Examinations" },
      result: { route: "/admin-dashboard/results", label: "Exam Results" },
      report: { route: "/admin-dashboard/reports", label: "Reports & Analytics" },
      leave: { route: "/admin-dashboard/leave-management", label: "Leave Approvals" },
    },
  },
  admin: {
    role: "Admin Portal",
    personaTitle: "Operations AI",
    welcomeMessage:
      "Hello Admin! I'm **Operations AI** (`CampusAI`). Ask me for live student/staff KPIs, hostel, transport, inventory, payroll summaries, campus notices, or anything about CMS Central.",
    routes: {
      student: { route: "/admin-dashboard/students", label: "Student Management" },
      staff: { route: "/admin-dashboard/staff", label: "Staff Management" },
      attendance: { route: "/admin-dashboard/attendance", label: "Attendance" },
      exam: { route: "/admin-dashboard/examinations", label: "Examinations" },
      mark: { route: "/admin-dashboard/marks-entry", label: "Marks Entry" },
      result: { route: "/admin-dashboard/results", label: "Results" },
      fee: { route: "/admin-dashboard/fees", label: "Fee Management" },
      leave: { route: "/admin-dashboard/leave-management", label: "Leave Management" },
      report: { route: "/admin-dashboard/reports", label: "Reports & Analytics" },
      setting: { route: "/admin-dashboard/settings", label: "Settings" },
    },
  },
  faculty: {
    role: "Faculty Portal",
    personaTitle: "Faculty Co-Pilot",
    welcomeMessage:
      "Hello! I'm **Faculty Co-Pilot**. Ask me about your teaching timetable, today's classes, exam duties, attendance, leave balance, payslips, syllabus topics, or attach a file anytime.",
    routes: {
      profile: { route: "/faculty-dashboard/profile", label: "My Profile" },
      review: { route: "/faculty-dashboard/profile?step=6", label: "My Profile — Review & Submit" },
      "my attendance": { route: "/faculty-dashboard/my-attendance", label: "My Attendance" },
      timetable: { route: "/faculty-dashboard/timetable", label: "Teaching Timetable" },
      class: { route: "/faculty-dashboard/classes", label: "My Classes" },
      syllabus: { route: "/faculty-dashboard/syllabus", label: "Syllabus Management" },
      attendance: { route: "/faculty-dashboard/attendance", label: "Student Attendance" },
      mark: { route: "/faculty-dashboard/marks", label: "Marks Entry" },
      duty: { route: "/faculty-dashboard/exam-duties", label: "Exam Duties" },
      "question paper": { route: "/faculty-dashboard/question-papers", label: "Question Papers" },
      leave: { route: "/faculty-dashboard/leave", label: "Staff Leave" },
      payslip: { route: "/faculty-dashboard/payslips", label: "Salary & Payslips" },
      reimbursement: { route: "/faculty-dashboard/reimbursements", label: "Reimbursements" },
      holiday: { route: "/faculty-dashboard/holidays", label: "Holidays" },
      setting: { route: "/faculty-dashboard/settings", label: "Settings" },
      canteen: { route: "/faculty-dashboard/canteen", label: "Campus Canteen" },
    },
  },
  student: {
    role: "Student Portal",
    personaTitle: "Study Mentor",
    welcomeMessage:
      "Hi! I'm **Study Mentor** (`CampusAI`). Ask about your attendance, class timetable, fees, exams, holidays, syllabus concepts, or upload study notes for help.",
    routes: {
      timetable: { route: "/student-dashboard/timetable", label: "Class Timetable" },
      attendance: { route: "/student-dashboard/attendance", label: "My Attendance" },
      exam: { route: "/student-dashboard/examinations", label: "Examinations Schedule" },
      "question paper": { route: "/student-dashboard/question-papers", label: "Question Papers" },
      result: { route: "/student-dashboard/results", label: "Exam Results" },
      fee: { route: "/student-dashboard/fees", label: "Fee Details" },
      holiday: { route: "/student-dashboard/holidays", label: "College Holidays" },
      certificate: { route: "/student-dashboard/certificates", label: "Certificates" },
      profile: { route: "/student-dashboard/profile", label: "Student Profile" },
    },
  },
  parent: {
    role: "Parent Portal",
    personaTitle: "Parent Advisor",
    welcomeMessage:
      "Welcome! I'm **Parent Advisor** (`CampusAI`). Ask anytime about your child's live attendance, fee balances, upcoming exams, or academic calendar.",
    routes: {
      attendance: { route: "/parent-dashboard/attendance", label: "Child Attendance" },
      result: { route: "/parent-dashboard/academics", label: "Academics & Results" },
      academic: { route: "/parent-dashboard/academics", label: "Academics & Results" },
      fee: { route: "/parent-dashboard/fees", label: "Fee Payments" },
      timetable: { route: "/parent-dashboard/timetable", label: "Timetable" },
      announcement: { route: "/parent-dashboard/announcements", label: "Announcements" },
    },
  },
  accountant: {
    role: "Accountant Portal",
    personaTitle: "Finance Copilot",
    welcomeMessage:
      "Hello! I'm **Finance Copilot** (`CampusAI`). Ask for monthly payroll summaries, your personal leave/attendance/payslips, holidays, or jump straight to fee & accounts pages.",
    routes: {
      fee: { route: "/accountant-dashboard/fees", label: "Fee Management" },
      leave: { route: "/accountant-dashboard/leave", label: "Staff Leave" },
      payslip: { route: "/accountant-dashboard/payslips", label: "Payslips" },
      holiday: { route: "/accountant-dashboard/holidays", label: "Holidays" },
    },
  },
  cashier: {
    role: "Cashier Portal",
    personaTitle: "Counter Copilot",
    welcomeMessage:
      "Welcome! I'm **Counter Copilot** (`CampusAI`). Ask about orders, daily reports, your attendance/leave status, or upcoming holidays.",
    routes: {
      order: { route: "/cashier-dashboard/orders", label: "Counter Orders" },
      report: { route: "/cashier-dashboard/reports", label: "Daily Reports" },
    },
  },
  examcell: {
    role: "Exam Cell",
    personaTitle: "Exam Cell AI",
    welcomeMessage:
      "Hello! I'm **Exam Cell AI** (`CampusAI`). Ask for upcoming scheduled examinations, leave/attendance status, holidays, or jump to marks verification and results.",
    routes: {
      exam: { route: "/exam-cell-dashboard/examinations", label: "Exam Schedules" },
      mark: { route: "/exam-cell-dashboard/marks-entry", label: "Marks Verification" },
      result: { route: "/exam-cell-dashboard/results", label: "Results Publishing" },
      leave: { route: "/exam-cell-dashboard/leave", label: "Staff Leave" },
    },
  },
  warden: {
    role: "Warden Portal",
    personaTitle: "Hostel Copilot",
    welcomeMessage:
      "Hello Warden! I'm **Hostel Copilot** (`CampusAI`). Ask for live bed/room occupancy stats, leave balance, holidays, or open student allocations and leave requests.",
    routes: {
      room: { route: "/warden-dashboard/rooms", label: "Hostel Rooms" },
      allocation: { route: "/warden-dashboard/allocations", label: "Bed Allocations" },
      leave: { route: "/warden-dashboard/leave-requests", label: "Student Leave Requests" },
      attendance: { route: "/warden-dashboard/attendance", label: "Hostel Attendance" },
      profile: { route: "/warden-dashboard/profile", label: "My Profile" },
    },
  },
  driver: {
    role: "Driver Portal",
    personaTitle: "Route Companion",
    welcomeMessage:
      "Hello! I'm **Route Companion** (`CampusAI`). Ask for today's punch status, leave balance, payslips, or college holidays.",
    routes: {
      home: { route: "/driver", label: "Driver Home" },
      profile: { route: "/driver/profile", label: "My Profile" },
    },
  },
  transport: {
    role: "Transport Portal",
    personaTitle: "Fleet Copilot",
    welcomeMessage:
      "Hello! I'm **Fleet Copilot** (`CampusAI`). Ask for live vehicle/route/driver stats, your leave balance, or open fleet maintenance and assignments.",
    routes: {
      vehicle: { route: "/transport-manager/vehicles", label: "Fleet Vehicles" },
      driver: { route: "/transport-manager/drivers", label: "Drivers Directory" },
      assignment: { route: "/transport-manager/assignments", label: "Route Assignments" },
      maintenance: { route: "/transport-manager/maintenance", label: "Vehicle Maintenance" },
      profile: { route: "/transport-manager/profile", label: "My Profile" },
    },
  },
  canteen_manager: {
    role: "Canteen Manager",
    personaTitle: "Canteen Copilot",
    welcomeMessage:
      "Hello! I'm **Canteen Copilot** (`CampusAI`). Ask about canteen operations, holidays, or your personal attendance, leave balance, and payslips.",
    routes: {
      dashboard: { route: "/canteen-manager", label: "Canteen Dashboard" },
    },
  },
  canteen_staff: {
    role: "Canteen Staff",
    personaTitle: "Kitchen Desk AI",
    welcomeMessage:
      "Hello! I'm **Kitchen Desk AI** (`CampusAI`). Ask about holidays or your personal attendance, leave balance, and payslips.",
    routes: {
      dashboard: { route: "/canteen-staff-dashboard", label: "Canteen Counter" },
    },
  },
  inventory: {
    role: "Inventory Portal",
    personaTitle: "Store Copilot",
    welcomeMessage:
      "Hello! I'm **Store Copilot** (`CampusAI`). Ask for live stock counts, low-stock alerts, pending orders, or your personal leave and attendance.",
    routes: {
      inventory: { route: "/inventory-dashboard", label: "Inventory Dashboard" },
    },
  },
  general: {
    role: "Staff Portal",
    personaTitle: "Staff Companion",
    welcomeMessage:
      "Hello! I'm **Staff Companion** (`CampusAI`). Ask about your attendance, leave balance, payslips, upcoming exams and holidays, or CMS Central modules.",
    routes: {
      dashboard: { route: "/non-teaching-dashboard", label: "Staff Dashboard" },
      profile: { route: "/non-teaching-dashboard/profile", label: "My Profile" },
      leave: { route: "/non-teaching-dashboard/leave", label: "Staff Leave" },
      payslip: { route: "/non-teaching-dashboard/payslips", label: "Payslips" },
      holiday: { route: "/non-teaching-dashboard/holidays", label: "Holidays" },
    },
  },
};

const CONFIRMED_ENDPOINT_WHITELIST = new Set([
  "/api/v1/staff-attendance/leave",
  "/api/v1/dashboard/notices",
  "/api/v1/holidays",
]);

function resolveFallbackKey(role = "") {
  const lower = String(role || "").trim().toLowerCase();
  if (!lower) return "general";
  if (lower.includes("super")) return "superadmin";
  if (lower.includes("principal")) return "principal";
  if (lower.includes("canteen") && (lower.includes("manager") || lower.includes("admin"))) return "canteen_manager";
  if (lower.includes("canteen") || lower.includes("chef") || lower.includes("kitchen")) return "canteen_staff";
  if (lower.includes("cashier")) return "cashier";
  if (lower.includes("warden") || lower.includes("hostel")) return "warden";
  if (lower.includes("driver")) return "driver";
  if (lower.includes("transport")) return "transport";
  if (lower.includes("inventory") || lower.includes("store")) return "inventory";
  if (lower.includes("exam")) return "examcell";
  if (lower.includes("accountant") || lower.includes("accounts")) return "accountant";
  if (lower.includes("admin") || lower.includes("dean")) return "admin";
  if (lower.includes("non-teaching") || lower.includes("non teaching") || lower.includes("reception") || lower.includes("librarian")) return "general";
  if (lower.includes("teacher") || lower.includes("faculty") || lower.includes("lecturer") || lower.includes("professor")) return "faculty";
  if (lower.includes("parent")) return "parent";
  if (lower.includes("student")) return "student";
  return "general";
}

function generateClientSessionKey() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID().replace(/-/g, "");
  }
  return `chat_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
}

function normalizeMessageResponse(data, payload, fallbackRole) {
  return {
    sessionId: data.sessionId ?? data.SessionId ?? payload.sessionId ?? "default",
    userMessageId: data.userMessageId ?? data.UserMessageId ?? null,
    assistantMessageId: data.assistantMessageId ?? data.AssistantMessageId ?? null,
    userCreatedAt: data.userCreatedAt ?? data.UserCreatedAt ?? null,
    assistantCreatedAt: data.assistantCreatedAt ?? data.AssistantCreatedAt ?? null,
    resolvedRole: data.resolvedRole ?? data.ResolvedRole ?? fallbackRole,
    usedAiModel: Boolean(data.usedAiModel ?? data.UsedAiModel),
    usedWebSearch: Boolean(data.usedWebSearch ?? data.UsedWebSearch),
    citations: data.citations ?? data.Citations ?? [],
    dataSourcesUsed: data.dataSourcesUsed ?? data.DataSourcesUsed ?? [],
    reply: data.reply ?? data.Reply ?? "",
    actions: data.actions ?? data.Actions ?? [],
    suggestions: data.suggestions ?? data.Suggestions ?? [],
  };
}

function buildOfflineReply(message, role) {
  const key = resolveFallbackKey(role);
  const profile = LOCAL_ROLE_FALLBACKS[key] || LOCAL_ROLE_FALLBACKS.general;
  const lower = String(message || "")
    .toLowerCase()
    .replace(/\btime[\s-]+table\b/g, "timetable")
    .replace(/\battendence\b/g, "attendance")
    .replace(/\bexaminaton\b/g, "examination");

  for (const [keyword, target] of Object.entries(profile.routes)) {
    if (lower.includes(keyword)) {
      return {
        sessionId: "offline-session",
        isSyntheticSession: true,
        resolvedRole: profile.role,
        usedAiModel: false,
        reply: `Opening **${target.label}** (\`${target.route}\`) for you.`,
        actions: [{ type: "NAVIGATE", payload: target }],
        suggestions: [],
      };
    }
  }

  return {
    sessionId: "offline-session",
    isSyntheticSession: true,
    resolvedRole: profile.role,
    usedAiModel: false,
    reply:
      "CampusAI can't reach the server right now. Check your connection and try again, or ask to open a page in your portal.",
    actions: [],
    suggestions: [],
  };
}

export async function fetchChatbotCapabilities(fallbackRole = "") {
  try {
    const response = await apiClient.get(apiEndpoints.chatbot.capabilities, {
      skipGlobalLoader: true,
      silentAuth: true,
    });
    const data = response.data?.data ?? response.data?.Data ?? response.data;
    if (data?.role || data?.Role) {
      return {
        role: data.role ?? data.Role,
        personaTitle: data.personaTitle ?? data.PersonaTitle,
        welcomeMessage: data.welcomeMessage ?? data.WelcomeMessage,
        aiConfigured: Boolean(data.aiConfigured ?? data.AiConfigured),
        quickActions: data.quickActions ?? data.QuickActions ?? [],
      };
    }
  } catch {
    // Fallback below if backend is unreachable
  }

  const profile = LOCAL_ROLE_FALLBACKS[resolveFallbackKey(fallbackRole)] || LOCAL_ROLE_FALLBACKS.general;
  return {
    role: profile.role,
    personaTitle: profile.personaTitle,
    welcomeMessage: profile.welcomeMessage,
    aiConfigured: false,
    quickActions: [],
  };
}

export async function fetchChatSessions(limit = 30) {
  try {
    const response = await apiClient.get(apiEndpoints.chatbot.sessions, {
      params: { limit },
      timeout: 12000,
      skipGlobalLoader: true,
      silentAuth: true,
    });
    const list = response.data?.data ?? response.data?.Data ?? [];
    if (!Array.isArray(list)) return [];
    const seen = new Set();
    const normalized = [];
    for (const s of list) {
      const sid = String(s.sessionId ?? s.SessionId ?? "").trim();
      if (!sid || seen.has(sid)) continue;
      seen.add(sid);
      const rawTitle = String(s.title ?? s.Title ?? "").trim();
      normalized.push({
        sessionId: sid,
        title: rawTitle || "New Conversation",
        resolvedRole: s.resolvedRole ?? s.ResolvedRole ?? "",
        createdAt: s.createdAt ?? s.CreatedAt ?? null,
        lastMessageAt: s.lastMessageAt ?? s.LastMessageAt ?? null,
        messageCount: Number(s.messageCount ?? s.MessageCount ?? 0),
        isPinned: Boolean(s.isPinned ?? s.IsPinned),
        pinnedAt: s.pinnedAt ?? s.PinnedAt ?? null,
      });
    }
    return normalized;
  } catch {
    return [];
  }
}

export async function fetchChatHistory(sessionId) {
  if (!sessionId) return null;
  try {
    const response = await apiClient.get(apiEndpoints.chatbot.history, {
      params: { sessionId },
      skipGlobalLoader: true,
      silentAuth: true,
    });
    const data = response.data?.data ?? response.data?.Data;
    if (!data) return null;
    const rawMsgs = data.messages ?? data.Messages ?? [];
    return {
      sessionId: data.sessionId ?? data.SessionId ?? sessionId,
      title: String(data.title ?? data.Title ?? "").trim() || "New Conversation",
      messages: rawMsgs.map((m, idx) => {
        const messageId = m.messageId ?? m.MessageId ?? null;
        return {
          id: `hist-${messageId ?? idx}`,
          messageId,
          role: m.role ?? m.Role ?? "user",
          content: m.content ?? m.Content ?? "",
          createdAt: m.createdAt ?? m.CreatedAt ?? null,
          usedAiModel: Boolean(m.usedAiModel ?? m.UsedAiModel),
          usedWebSearch: Boolean(m.usedWebSearch ?? m.UsedWebSearch),
          citations: m.citations ?? m.Citations ?? [],
          dataSourcesUsed: m.dataSourcesUsed ?? m.DataSourcesUsed ?? [],
          actions: (m.actions ?? m.Actions ?? []).map((a) => ({
            type: a.type ?? a.Type,
            payload: a.payload ?? a.Payload ?? {},
          })),
        };
      }),
    };
  } catch {
    return null;
  }
}

export async function sendChatbotMessage(payload, fallbackRole = "", signal = null) {
  if (signal?.aborted) {
    return {
      sessionId: payload?.sessionId || "cancelled",
      isSyntheticSession: !payload?.sessionId,
      resolvedRole: fallbackRole || "User",
      usedAiModel: false,
      aborted: true,
      reply: "",
      actions: [],
      suggestions: [],
    };
  }

  try {
    const response = await apiClient.post(apiEndpoints.chatbot.message, payload, {
      timeout: 45000,
      skipGlobalLoader: true,
      silentAuth: true,
      signal: signal || undefined,
    });
    const data = response.data?.data ?? response.data?.Data ?? response.data;
    if (data?.reply !== undefined || data?.Reply !== undefined) {
      return normalizeMessageResponse(data, payload, fallbackRole);
    }
  } catch (err) {
    if (signal?.aborted || err?.name === "CanceledError" || err?.code === "ERR_CANCELED") {
      return {
        sessionId: payload?.sessionId || "cancelled",
        isSyntheticSession: !payload?.sessionId,
        resolvedRole: fallbackRole || "User",
        usedAiModel: false,
        aborted: true,
        reply: "",
        actions: [],
        suggestions: [],
      };
    }
    if (err?.response?.status === 429) {
      return {
        sessionId: payload.sessionId || "rate-limited",
        isSyntheticSession: !payload.sessionId,
        resolvedRole: fallbackRole || "User",
        usedAiModel: false,
        rateLimited: true,
        reply:
          err.response?.data?.message ||
          "Rate limit exceeded (20 requests/minute). Please wait a moment and try again.",
        actions: [],
        suggestions: [],
      };
    }
  }

  return buildOfflineReply(payload.message, fallbackRole);
}

let sharedChatbotHub = {
  connection: null,
  token: "",
  hubUrl: "",
  startPromise: null,
};

async function acquireSharedChatbotHub(hubUrl, token) {
  const existing = sharedChatbotHub.connection;
  if (
    existing &&
    sharedChatbotHub.token === token &&
    sharedChatbotHub.hubUrl === hubUrl
  ) {
    if (existing.state === signalR.HubConnectionState.Connected) {
      return existing;
    }
    if (sharedChatbotHub.startPromise) {
      await sharedChatbotHub.startPromise;
      if (existing.state === signalR.HubConnectionState.Connected) {
        return existing;
      }
    }
  }

  if (existing) {
    await existing.stop().catch(() => {});
  }

  const connection = new signalR.HubConnectionBuilder()
    .withUrl(hubUrl, {
      accessTokenFactory: () => token,
    })
    .withAutomaticReconnect([0, 2000, 5000])
    .configureLogging(signalR.LogLevel.None)
    .build();

  connection.onclose(() => {
    if (sharedChatbotHub.connection === connection) {
      sharedChatbotHub.connection = null;
      sharedChatbotHub.startPromise = null;
    }
  });

  const startPromise = connection.start();
  sharedChatbotHub = { connection, token, hubUrl, startPromise };
  try {
    await startPromise;
    return connection;
  } catch (err) {
    if (sharedChatbotHub.connection === connection) {
      sharedChatbotHub.connection = null;
      sharedChatbotHub.startPromise = null;
    }
    throw err;
  }
}

/**
 * Streams chatbot reply chunks over a reusable SignalR connection (/hubs/chatbot),
 * seamlessly falling back to POST /api/v1/chatbot/message only on transport errors.
 */
export async function sendChatbotMessageStreaming(payload, fallbackRole = "", onChunk = null, signal = null) {
  if (signal?.aborted) {
    return {
      sessionId: payload?.sessionId || "cancelled",
      isSyntheticSession: !payload?.sessionId,
      resolvedRole: fallbackRole || "User",
      usedAiModel: false,
      aborted: true,
      reply: "",
      actions: [],
      suggestions: [],
    };
  }

  // Always ensure a deterministic client-side sessionId before streaming/fallback so retries never spawn duplicate sessions
  const effectivePayload = payload?.sessionId
    ? payload
    : { ...payload, sessionId: generateClientSessionKey() };

  const token = String(getAuthToken() || "").replace(/^Bearer\s+/i, "").trim();
  if (!token || typeof onChunk !== "function") {
    return sendChatbotMessage(effectivePayload, fallbackRole, signal);
  }

  const hubUrl = env.useDevProxy
    ? "/hubs/chatbot"
    : `${String(env.apiBaseUrl || "").replace(/\/$/, "")}/hubs/chatbot`;

  let connection = null;
  let serverValidationOrRateLimit = null;
  let streamedText = "";
  let abortHandler = null;
  let onReceiveChunk = null;
  let onStreamCompleted = null;
  let onStreamError = null;

  try {
    connection = await acquireSharedChatbotHub(hubUrl, token);
    if (signal?.aborted) {
      throw new Error("Request aborted by user");
    }

    const completedPromise = new Promise((resolve, reject) => {
      const timeoutId = setTimeout(() => {
        reject(new Error("SignalR stream timed out"));
      }, 60000);

      if (signal) {
        abortHandler = () => {
          clearTimeout(timeoutId);
          connection.stop().catch(() => {});
          if (sharedChatbotHub.connection === connection) {
            sharedChatbotHub.connection = null;
            sharedChatbotHub.startPromise = null;
          }
          reject(new Error("Request aborted by user"));
        };
        signal.addEventListener("abort", abortHandler, { once: true });
      }

      onReceiveChunk = (targetSessionKey, chunk) => {
        if (signal?.aborted) return;
        if (targetSessionKey && targetSessionKey !== effectivePayload.sessionId) return;
        streamedText += chunk || "";
        onChunk(streamedText);
      };

      onStreamCompleted = (rawResult) => {
        const resSid = rawResult?.sessionId ?? rawResult?.SessionId;
        if (resSid && resSid !== effectivePayload.sessionId) return;
        clearTimeout(timeoutId);
        resolve(normalizeMessageResponse(rawResult || {}, effectivePayload, fallbackRole));
      };

      onStreamError = (msg) => {
        clearTimeout(timeoutId);
        serverValidationOrRateLimit = String(msg || "Request rejected.");
        reject(new Error(serverValidationOrRateLimit));
      };

      connection.on("ReceiveChunk", onReceiveChunk);
      connection.on("StreamCompleted", onStreamCompleted);
      connection.on("StreamError", onStreamError);
    });

    await connection.invoke("StreamMessage", effectivePayload);
    const result = await completedPromise;
    return result;
  } catch {
    if (signal?.aborted) {
      return {
        sessionId: effectivePayload.sessionId,
        isSyntheticSession: !payload?.sessionId,
        resolvedRole: fallbackRole || "User",
        usedAiModel: false,
        aborted: true,
        reply: streamedText || "",
        actions: [],
        suggestions: [],
      };
    }
    if (serverValidationOrRateLimit) {
      const isRateLimited = serverValidationOrRateLimit.toLowerCase().includes("too many");
      return {
        sessionId: effectivePayload.sessionId || "rejected",
        isSyntheticSession: !payload?.sessionId,
        resolvedRole: fallbackRole || "User",
        usedAiModel: false,
        rateLimited: isRateLimited,
        rejected: !isRateLimited,
        reply: serverValidationOrRateLimit,
        actions: [],
        suggestions: [],
      };
    }
    if (streamedText) {
      return {
        sessionId: effectivePayload.sessionId,
        resolvedRole: fallbackRole || "User",
        usedAiModel: false,
        reply: streamedText,
        actions: [],
        suggestions: [],
      };
    }
    return sendChatbotMessage(effectivePayload, fallbackRole, signal);
  } finally {
    if (connection) {
      if (onReceiveChunk) connection.off("ReceiveChunk", onReceiveChunk);
      if (onStreamCompleted) connection.off("StreamCompleted", onStreamCompleted);
      if (onStreamError) connection.off("StreamError", onStreamError);
    }
    if (signal && abortHandler) {
      signal.removeEventListener("abort", abortHandler);
    }
  }
}

export async function executeConfirmedChatAction({ endpoint, method = "POST", body = {} }) {
  const normalizedEndpoint = String(endpoint || "").trim();
  if (!CONFIRMED_ENDPOINT_WHITELIST.has(normalizedEndpoint)) {
    throw new Error("This action endpoint is not permitted for direct chatbot execution.");
  }

  const response = await apiClient.request({
    url: normalizedEndpoint,
    method: String(method || "POST").toUpperCase(),
    data: body,
    skipGlobalLoader: true,
  });

  return response.data;
}

export async function pinChatSession(sessionId, isPinned) {
  const response = await apiClient.patch(
    apiEndpoints.chatbot.pinSession(sessionId),
    { isPinned: Boolean(isPinned) },
    { skipGlobalLoader: true }
  );
  return response.data;
}

export async function renameChatSession(sessionId, title) {
  const response = await apiClient.patch(
    apiEndpoints.chatbot.renameSession(sessionId),
    { title },
    { skipGlobalLoader: true }
  );
  return response.data?.data ?? response.data?.Data ?? response.data;
}

export async function deleteChatSession(sessionId) {
  const response = await apiClient.delete(apiEndpoints.chatbot.deleteSession(sessionId), {
    skipGlobalLoader: true,
  });
  return response.data;
}

export async function deleteChatMessage(sessionId, messageId) {
  const response = await apiClient.delete(
    apiEndpoints.chatbot.deleteMessage(sessionId, messageId),
    { skipGlobalLoader: true }
  );
  return response.data;
}

export async function fetchImageQuota() {
  const response = await apiClient.get(apiEndpoints.chatbot.imageQuota, {
    skipGlobalLoader: true,
  });
  return response.data?.data ?? response.data?.Data ?? { dailyLimit: 5, usedToday: 0, remainingToday: 5 };
}

export async function enhanceImagePrompt(prompt) {
  const response = await apiClient.post(
    apiEndpoints.chatbot.enhanceImagePrompt,
    { prompt },
    { skipGlobalLoader: true }
  );
  return response.data?.data ?? response.data?.Data;
}

export async function generateChatbotImages({ prompt, quantity = 1, sessionId = null }) {
  const response = await apiClient.post(
    apiEndpoints.chatbot.generateImages,
    { prompt, quantity, sessionId },
    { skipGlobalLoader: true }
  );
  return response.data?.data ?? response.data?.Data;
}
