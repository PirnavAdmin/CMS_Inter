import apiClient from "./apiClient.js";
import apiEndpoints from "./apiEndpoints.js";

/**
 * Role-aware fallback profiles used only when the backend API is unreachable
 * or the user is in offline/mock session mode.
 */
const LOCAL_ROLE_FALLBACKS = {
  student: {
    role: "Student",
    personaTitle: "Student Study & Campus Assistant",
    welcomeMessage:
      "Hi! I can summarize your study topics, clear subject doubts, or navigate your student portal.",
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
    quickActions: [
      { label: "Open my timetable", prompt: "Open my class timetable" },
      { label: "Check attendance", prompt: "Take me to my attendance page" },
      { label: "View exam results", prompt: "Open exam results" },
      { label: "Summarize a topic", prompt: "Summarize Newton's Laws of Motion in simple bullet points" },
    ],
  },
  faculty: {
    role: "Faculty",
    personaTitle: "Faculty Teaching Assistant",
    welcomeMessage:
      "Hello! I can help you draft lesson outlines, practice quizzes, or jump directly to attendance and marks entry.",
    routes: {
      timetable: { route: "/faculty-dashboard/timetable", label: "Teaching Timetable" },
      class: { route: "/faculty-dashboard/classes", label: "My Classes" },
      attendance: { route: "/faculty-dashboard/attendance", label: "Student Attendance" },
      mark: { route: "/faculty-dashboard/marks", label: "Marks Entry" },
      exam: { route: "/faculty-dashboard/exam-duties", label: "Exam Duties" },
      leave: { route: "/faculty-dashboard/leave", label: "Leave Management" },
      payslip: { route: "/faculty-dashboard/payslips", label: "Payslips" },
    },
    quickActions: [
      { label: "Mark attendance", prompt: "Open student attendance page" },
      { label: "Enter marks", prompt: "Open marks entry" },
      { label: "View timetable", prompt: "Open my teaching timetable" },
    ],
  },
  parent: {
    role: "Parent",
    personaTitle: "Parent Portal Assistant",
    welcomeMessage:
      "Welcome! I can help you check your child's attendance, academic results, fee payments, and announcements.",
    routes: {
      attendance: { route: "/parent-dashboard/attendance", label: "Child Attendance" },
      result: { route: "/parent-dashboard/academics", label: "Academics & Results" },
      academic: { route: "/parent-dashboard/academics", label: "Academics & Results" },
      fee: { route: "/parent-dashboard/fees", label: "Fee Payments" },
      timetable: { route: "/parent-dashboard/timetable", label: "Timetable" },
      announcement: { route: "/parent-dashboard/announcements", label: "Announcements" },
    },
    quickActions: [
      { label: "View attendance", prompt: "Open attendance page" },
      { label: "Check fees", prompt: "Open fee payments" },
      { label: "Academic results", prompt: "Open academics and results" },
    ],
  },
  admin: {
    role: "Admin",
    personaTitle: "CMS Operations Assistant",
    welcomeMessage:
      "Hello Admin! I can help summarize operational workflows, draft notices, or navigate directly to any CMS module.",
    routes: {
      student: { route: "/admin-dashboard/students", label: "Student Management" },
      faculty: { route: "/admin-dashboard/faculty", label: "Faculty Management" },
      attendance: { route: "/admin-dashboard/attendance", label: "Attendance" },
      exam: { route: "/admin-dashboard/examinations", label: "Examinations" },
      mark: { route: "/admin-dashboard/marks-entry", label: "Marks Entry" },
      result: { route: "/admin-dashboard/results", label: "Results" },
      fee: { route: "/admin-dashboard/fees", label: "Fee Management" },
      report: { route: "/admin-dashboard/reports", label: "Reports & Analytics" },
      setting: { route: "/admin-dashboard/settings", label: "Settings" },
    },
    quickActions: [
      { label: "Open students", prompt: "Go to student management" },
      { label: "Fee management", prompt: "Open fee management" },
      { label: "Reports", prompt: "Open reports and analytics" },
    ],
  },
};

function resolveFallbackKey(role = "") {
  const lower = String(role || "").toLowerCase();
  if (lower.includes("student")) return "student";
  if (lower.includes("parent")) return "parent";
  if (lower.includes("teacher") || lower.includes("faculty") || lower.includes("lecturer")) return "faculty";
  return "admin";
}

function buildOfflineReply(message, role) {
  const key = resolveFallbackKey(role);
  const profile = LOCAL_ROLE_FALLBACKS[key];
  const lower = String(message || "").toLowerCase();

  for (const [keyword, target] of Object.entries(profile.routes)) {
    if (lower.includes(keyword)) {
      return {
        sessionId: "offline-session",
        resolvedRole: profile.role,
        usedAiModel: false,
        reply: `Opening **${target.label}** (\`${target.route}\`) for you.`,
        actions: [{ type: "NAVIGATE", payload: target }],
        suggestions: profile.quickActions,
      };
    }
  }

  return {
    sessionId: "offline-session",
    resolvedRole: profile.role,
    usedAiModel: false,
    reply:
      "Backend AI service is offline or not configured yet. I can still navigate you around your portal—try clicking one of the quick actions below!",
    actions: [],
    suggestions: profile.quickActions,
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

  const profile = LOCAL_ROLE_FALLBACKS[resolveFallbackKey(fallbackRole)];
  return {
    role: profile.role,
    personaTitle: profile.personaTitle,
    welcomeMessage: profile.welcomeMessage,
    aiConfigured: false,
    quickActions: profile.quickActions,
  };
}

export async function sendChatbotMessage(payload, fallbackRole = "") {
  try {
    const response = await apiClient.post(apiEndpoints.chatbot.message, payload, {
      skipGlobalLoader: true,
      silentAuth: true,
    });
    const data = response.data?.data ?? response.data?.Data ?? response.data;
    if (data?.reply !== undefined || data?.Reply !== undefined) {
      return {
        sessionId: data.sessionId ?? data.SessionId ?? payload.sessionId ?? "default",
        resolvedRole: data.resolvedRole ?? data.ResolvedRole ?? fallbackRole,
        usedAiModel: Boolean(data.usedAiModel ?? data.UsedAiModel),
        dataSourcesUsed: data.dataSourcesUsed ?? data.DataSourcesUsed ?? [],
        reply: data.reply ?? data.Reply,
        actions: data.actions ?? data.Actions ?? [],
        suggestions: data.suggestions ?? data.Suggestions ?? [],
      };
    }
  } catch {
    // Graceful offline navigation fallback
  }

  return buildOfflineReply(payload.message, fallbackRole);
}
