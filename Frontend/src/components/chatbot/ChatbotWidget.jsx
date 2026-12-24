import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  AlertCircle,
  AlertTriangle,
  ArrowUp,
  AudioLines,
  Check,
  CheckCircle2,
  Compass,
  Copy,
  FileText,
  Filter,
  Globe,
  Image as ImageIcon,
  ImagePlus,
  Loader2,
  Menu,
  Mic,
  MoreVertical,
  PanelLeftClose,
  PanelRightClose,
  Pencil,
  Pin,
  PinOff,
  Plus,
  Share2,
  ShieldCheck,
  Sparkles,
  Square,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { getAuthItem, getAuthToken, getAuthUser } from "@/modules/auth/authStorage.js";

const LOGIN_INTRO_PENDING_KEY = "campusai-pending-login-intro";
const LAUNCHER_STATE_STORAGE_KEY = "campusai-launcher-state";
const DOCK_SNAP_THRESHOLD = 34;

function MiniCuteRobotIcon() {
  return (
    <svg
      className="cms-chatbot-robot-svg"
      viewBox="0 0 64 68"
      width="56"
      height="60"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="emoHeadShell" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="100%" stopColor="#e8eef6" />
        </linearGradient>
        <linearGradient id="emoBezel" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#d8e1ec" />
          <stop offset="100%" stopColor="#94a3b8" />
        </linearGradient>
        <linearGradient id="emoScreen" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#0f172a" />
          <stop offset="100%" stopColor="#050811" />
        </linearGradient>
        <linearGradient id="emoCyanEye" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#7ffbff" />
          <stop offset="100%" stopColor="#22d3ee" />
        </linearGradient>
        <filter id="emoEyeGlow" x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur stdDeviation="1.4" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>

      {/* Soft ground shadow */}
      <ellipse className="robot-ground-shadow" cx="32" cy="64" rx="17" ry="3" />

      {/* Left Chunky White Leg + Boot */}
      <g className="robot-leg robot-leg-left">
        <rect
          x="19.5"
          y="45"
          width="8.5"
          height="12"
          rx="3"
          fill="url(#emoHeadShell)"
          stroke="#cbd5e1"
          strokeWidth="1.2"
        />
        <rect
          x="15.5"
          y="53.5"
          width="14.5"
          height="8"
          rx="3.8"
          fill="url(#emoHeadShell)"
          stroke="#cbd5e1"
          strokeWidth="1.2"
        />
        <rect x="16.2" y="59.8" width="13" height="2" rx="1" fill="#7dd3fc" />
        <rect x="23" y="56" width="1.6" height="2.6" rx="0.8" fill="#67e8f9" />
      </g>

      {/* Right Chunky White Leg + Boot */}
      <g className="robot-leg robot-leg-right">
        <rect
          x="36"
          y="45"
          width="8.5"
          height="12"
          rx="3"
          fill="url(#emoHeadShell)"
          stroke="#cbd5e1"
          strokeWidth="1.2"
        />
        <rect
          x="34"
          y="53.5"
          width="14.5"
          height="8"
          rx="3.8"
          fill="url(#emoHeadShell)"
          stroke="#cbd5e1"
          strokeWidth="1.2"
        />
        <rect x="34.8" y="59.8" width="13" height="2" rx="1" fill="#7dd3fc" />
        <rect x="39.4" y="56" width="1.6" height="2.6" rx="0.8" fill="#67e8f9" />
      </g>

      {/* Upper Robot Body + Head + Headphones + Waving Hand */}
      <g className="robot-upper-body">
        {/* Cute Left White Arm */}
        <g className="robot-arm robot-arm-left">
          <rect
            x="9.5"
            y="36.5"
            width="5"
            height="10.5"
            rx="2.5"
            fill="url(#emoHeadShell)"
            stroke="#cbd5e1"
            strokeWidth="1.1"
          />
          <circle cx="12" cy="47.2" r="2.6" fill="#e0f2fe" stroke="#94a3b8" strokeWidth="1" />
        </g>

        {/* Cute Right Waving Arm */}
        <g className="robot-arm robot-arm-right">
          <rect
            x="49.5"
            y="36.5"
            width="5"
            height="10.5"
            rx="2.5"
            fill="url(#emoHeadShell)"
            stroke="#cbd5e1"
            strokeWidth="1.1"
          />
          <circle cx="52" cy="47.2" r="2.6" fill="#e0f2fe" stroke="#94a3b8" strokeWidth="1" />
        </g>

        {/* Sleek Over-Ear White Headphone Arch */}
        <path
          d="M11 29 C11 10, 53 10, 53 29"
          fill="none"
          stroke="#f8fafc"
          strokeWidth="4.2"
          strokeLinecap="round"
        />
        <path
          d="M11 29 C11 10, 53 10, 53 29"
          fill="none"
          stroke="#cbd5e1"
          strokeWidth="1"
          strokeLinecap="round"
        />
        <path d="M18 14.5 Q22 12 26 11.4" fill="none" stroke="#7dd3fc" strokeWidth="1.8" strokeLinecap="round" />
        <path d="M38 11.4 Q42 12 46 14.5" fill="none" stroke="#7dd3fc" strokeWidth="1.8" strokeLinecap="round" />

        {/* Left & Right Headphone Ear Cups */}
        <rect x="7.5" y="21" width="6.5" height="14.5" rx="3.2" fill="url(#emoHeadShell)" stroke="#cbd5e1" strokeWidth="1.2" />
        <line x1="9.8" y1="23.5" x2="9.8" y2="33" stroke="#67e8f9" strokeWidth="1.4" strokeLinecap="round" />
        <rect x="50" y="21" width="6.5" height="14.5" rx="3.2" fill="url(#emoHeadShell)" stroke="#cbd5e1" strokeWidth="1.2" />
        <line x1="54.2" y1="23.5" x2="54.2" y2="33" stroke="#67e8f9" strokeWidth="1.4" strokeLinecap="round" />

        {/* Rounded-Square White Robot Head */}
        <rect
          x="12.5"
          y="13.5"
          width="39"
          height="33"
          rx="11.5"
          fill="url(#emoHeadShell)"
          stroke="#cbd5e1"
          strokeWidth="1.3"
        />

        {/* Metallic Silver Screen Bezel */}
        <rect x="15.5" y="16.5" width="33" height="25.5" rx="8.5" fill="url(#emoBezel)" />

        {/* Deep Black Curved Visor Screen */}
        <rect x="17" y="18" width="30" height="22.5" rx="7.2" fill="url(#emoScreen)" />
        {/* Subtle Glass Top Sheen */}
        <path d="M21 20.5 Q32 18.8 43 20.5" fill="none" stroke="rgba(255,255,255,0.16)" strokeWidth="1.4" strokeLinecap="round" />

        {/* Iconic Glowing Rounded-Square Cyan Eyes */}
        <g className="robot-face" filter="url(#emoEyeGlow)">
          <rect x="21.5" y="24" width="8.5" height="9.2" rx="3.4" fill="url(#emoCyanEye)" />
          <rect x="34" y="24" width="8.5" height="9.2" rx="3.4" fill="url(#emoCyanEye)" />
        </g>

        {/* Chin Speaker Slot */}
        <rect x="29.5" y="43.5" width="5" height="1.8" rx="0.9" fill="#334155" />
      </g>
    </svg>
  );
}
import {
  deleteChatSession,
  executeConfirmedChatAction,
  fetchChatbotCapabilities,
  fetchChatHistory,
  fetchChatSessions,
  pinChatSession,
  renameChatSession,
  sendChatbotMessageStreaming,
} from "@/api/chatbotApi.js";
import { useCampusContext } from "@/context/CampusContext.jsx";
import { useAcademicContext } from "@/context/AcademicContext.jsx";
import { useChatActions } from "./useChatActions.js";
import "./ChatbotWidget.css";

const PUBLIC_PATHS = new Set([
  "/",
  "/login",
  "/register",
  "/forgot-password",
  "/verify-otp",
  "/reset-password",
]);

const BOUNDS_STORAGE_KEY = "campusai-panel-bounds";
const FAB_POS_STORAGE_KEY = "campusai-fab-position";

const RESIZE_HANDLES = [
  { dir: "n", label: "Resize top edge" },
  { dir: "e", label: "Resize right edge" },
  { dir: "s", label: "Resize bottom edge" },
  { dir: "w", label: "Resize left edge" },
  { dir: "nw", label: "Resize top-left corner" },
  { dir: "ne", label: "Resize top-right corner" },
  { dir: "sw", label: "Resize bottom-left corner" },
  { dir: "se", label: "Resize bottom-right corner" },
];

const TEXT_EXTENSIONS = new Set([".txt", ".md", ".csv", ".json", ".log"]);

function getViewportSize() {
  if (typeof window === "undefined") {
    return { vw: 1280, vh: 800 };
  }
  return {
    vw: document.documentElement?.clientWidth || window.innerWidth,
    vh: document.documentElement?.clientHeight || window.innerHeight,
  };
}

function getDefaultPanelBounds() {
  const { vw, vh } = getViewportSize();
  const isCompact = vw <= 640;
  const margin = isCompact ? 10 : 20;
  const width = isCompact ? Math.max(260, vw - margin * 2) : Math.min(440, vw - margin * 2);
  const height = isCompact ? Math.min(Math.round(vh * 0.8), 600, vh - margin * 2) : Math.min(630, vh - 40);
  return {
    left: Math.max(margin, vw - width - margin),
    top: Math.max(margin, vh - height - margin),
    width,
    height,
  };
}

function clampPanelBounds(bounds) {
  const { vw, vh } = getViewportSize();
  const margin = vw <= 640 ? 6 : 8;
  const maxWidth = Math.max(240, vw - margin * 2);
  const maxHeight = Math.max(260, vh - margin * 2);
  const minWidth = Math.min(300, maxWidth);
  const minHeight = Math.min(320, maxHeight);

  const width = Math.max(minWidth, Math.min(Math.round(bounds.width), maxWidth));
  const height = Math.max(minHeight, Math.min(Math.round(bounds.height), maxHeight));
  const maxLeft = Math.max(margin, vw - width - margin);
  const maxTop = Math.max(margin, vh - height - margin);
  const left = Math.max(margin, Math.min(Math.round(bounds.left), maxLeft));
  const top = Math.max(margin, Math.min(Math.round(bounds.top), maxTop));

  return { left, top, width, height };
}

function clearLegacySavedBounds() {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(BOUNDS_STORAGE_KEY);
  } catch {
    // Ignore storage removal errors
  }
}

function clampFabPosition(pos, size = { width: 68, height: 74 }) {
  if (!pos || typeof pos.left !== "number" || typeof pos.top !== "number") return null;
  const { vw, vh } = getViewportSize();
  const margin = vw <= 640 ? 8 : 12;
  const maxLeft = Math.max(margin, vw - (size.width || 68) - margin);
  const maxTop = Math.max(margin, vh - (size.height || 74) - margin);
  return {
    left: Math.max(margin, Math.min(Math.round(pos.left), maxLeft)),
    top: Math.max(margin, Math.min(Math.round(pos.top), maxTop)),
  };
}

function getDefaultLauncherState() {
  return {
    mode: "docked", // "docked" (Quick Bar side panel) | "floating" (movable transparent container)
    dockSide: "right", // "right" | "left"
    dockTopRatio: 0.74,
    floatingPos: null,
  };
}

function loadSavedLauncherState() {
  if (typeof window === "undefined") return getDefaultLauncherState();
  try {
    const raw = window.sessionStorage.getItem(LAUNCHER_STATE_STORAGE_KEY);
    if (!raw) return getDefaultLauncherState();
    const parsed = JSON.parse(raw);
    const mode = parsed?.mode === "floating" ? "floating" : "docked";
    const dockSide = parsed?.dockSide === "left" ? "left" : "right";
    const dockTopRatio =
      typeof parsed?.dockTopRatio === "number"
        ? Math.max(0.14, Math.min(0.86, parsed.dockTopRatio))
        : 0.74;
    const floatingPos = parsed?.floatingPos ? clampFabPosition(parsed.floatingPos) : null;
    return {
      mode: mode === "floating" && floatingPos ? "floating" : "docked",
      dockSide,
      dockTopRatio,
      floatingPos,
    };
  } catch {
    return getDefaultLauncherState();
  }
}

function saveLauncherState(state) {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(LAUNCHER_STATE_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage write errors
  }
}

function getDockTopPx(dockTopRatio) {
  const { vh } = getViewportSize();
  const minTop = 84;
  const maxTop = Math.max(minTop, vh - 110);
  return Math.max(minTop, Math.min(Math.round(vh * (dockTopRatio ?? 0.74)), maxTop));
}

function sanitizeMarkdownUrl(uri) {
  const raw = String(uri || "").trim();
  if (!raw) return "";
  if (raw.startsWith("/") || raw.startsWith("#")) return raw;
  try {
    const parsed = new URL(raw, "https://cms.local");
    if (parsed.protocol === "https:" || parsed.protocol === "http:" || parsed.protocol === "mailto:") {
      return raw;
    }
  } catch {
    return "";
  }
  return "";
}

const MARKDOWN_COMPONENTS = {
  a: ({ href, children, ...props }) => {
    const safeHref = sanitizeMarkdownUrl(href);
    if (!safeHref) return <span>{children}</span>;
    const isExternal = safeHref.startsWith("http://") || safeHref.startsWith("https://");
    return (
      <a
        {...props}
        href={safeHref}
        target={isExternal ? "_blank" : undefined}
        rel={isExternal ? "noopener noreferrer" : undefined}
      >
        {children}
      </a>
    );
  },
  table: ({ children, ...props }) => (
    <div className="cms-chatbot-table-scroll">
      <table {...props}>{children}</table>
    </div>
  ),
};

function generateSessionKey() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID().replace(/-/g, "");
  }
  return `chat_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
}

function parseUtcDate(value) {
  if (!value) return null;
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value;
  }
  const raw = String(value).trim();
  if (!raw) return null;
  const hasTz = /[zZ]|[+-]\d{2}:?\d{2}$/.test(raw);
  const isoLike = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/.test(raw);
  const normalized = isoLike && !hasTz ? `${raw.replace(" ", "T")}Z` : raw;
  const dt = new Date(normalized);
  return Number.isNaN(dt.getTime()) ? null : dt;
}

function formatMessageTimestamp(isoValue) {
  const dt = parseUtcDate(isoValue);
  if (!dt) return "";

  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const targetStart = new Date(dt.getFullYear(), dt.getMonth(), dt.getDate());
  const diffDays = Math.round((todayStart.getTime() - targetStart.getTime()) / 86400000);

  const timePart = new Intl.DateTimeFormat(undefined, {
    hour: "numeric",
    minute: "2-digit",
  }).format(dt);

  if (diffDays === 0) return `Today, ${timePart}`;
  if (diffDays === 1) return `Yesterday, ${timePart}`;

  const datePart = new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(dt);
  return `${datePart}, ${timePart}`;
}

function formatMessageClockTime(isoValue) {
  const dt = parseUtcDate(isoValue);
  if (!dt) return "";
  return new Intl.DateTimeFormat(undefined, {
    hour: "numeric",
    minute: "2-digit",
  }).format(dt);
}

function getLocalDateKey(isoValue) {
  const dt = parseUtcDate(isoValue);
  if (!dt) return "";
  return `${dt.getFullYear()}-${dt.getMonth() + 1}-${dt.getDate()}`;
}

function formatDateSeparatorLabel(isoValue) {
  const dt = parseUtcDate(isoValue);
  if (!dt) return "";

  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const targetStart = new Date(dt.getFullYear(), dt.getMonth(), dt.getDate());
  const diffDays = Math.round((todayStart.getTime() - targetStart.getTime()) / 86400000);

  if (diffDays === 0) return "Today";
  if (diffDays === 1) return "Yesterday";

  if (dt.getFullYear() === now.getFullYear()) {
    return new Intl.DateTimeFormat(undefined, {
      weekday: "long",
      month: "long",
      day: "numeric",
    }).format(dt);
  }

  return new Intl.DateTimeFormat(undefined, {
    month: "long",
    day: "numeric",
    year: "numeric",
  }).format(dt);
}

const SESSION_GROUP_ORDER = ["Pinned", "Today", "Yesterday", "Previous 7 Days", "Previous 30 Days", "Older"];

function getSessionDateGroup(isoValue) {
  const dt = parseUtcDate(isoValue);
  if (!dt) return "Older";
  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const targetStart = new Date(dt.getFullYear(), dt.getMonth(), dt.getDate());
  const diffDays = Math.round((todayStart.getTime() - targetStart.getTime()) / 86400000);

  if (diffDays <= 0) return "Today";
  if (diffDays === 1) return "Yesterday";
  if (diffDays <= 6) return "Previous 7 Days";
  if (diffDays <= 29) return "Previous 30 Days";
  return "Older";
}

function groupSessionsForSidebar(sessionList = []) {
  const buckets = new Map(SESSION_GROUP_ORDER.map((label) => [label, []]));
  const seen = new Set();

  for (const s of sessionList) {
    if (!s?.sessionId || seen.has(s.sessionId)) continue;
    seen.add(s.sessionId);
    if (s.isPinned) {
      buckets.get("Pinned").push(s);
    } else {
      const group = getSessionDateGroup(s.lastMessageAt || s.createdAt);
      buckets.get(group).push(s);
    }
  }

  return SESSION_GROUP_ORDER
    .map((label) => ({ label, items: buckets.get(label) || [] }))
    .filter((g) => g.items.length > 0);
}

function renderActionBadge(act, idx) {
  if (act.type === "NAVIGATE") {
    return (
      <div key={idx} className="cms-chatbot-action-pill">
        <Compass size={13} />
        <span>Opened {act.payload?.label || act.payload?.route}</span>
      </div>
    );
  }
  if (act.type === "OPEN_MODAL") {
    return (
      <div key={idx} className="cms-chatbot-action-pill">
        <Sparkles size={13} />
        <span>Opened {act.payload?.label || act.payload?.modal || "Modal"}</span>
      </div>
    );
  }
  if (act.type === "APPLY_FILTER") {
    return (
      <div key={idx} className="cms-chatbot-action-pill">
        <Filter size={13} />
        <span>Filtered: {act.payload?.tab || act.payload?.search || "Updated View"}</span>
      </div>
    );
  }
  if (act.type === "EXPORT_DATA") {
    return (
      <div key={idx} className="cms-chatbot-action-pill">
        <FileText size={13} />
        <span>{act.payload?.label || "Export Triggered"}</span>
      </div>
    );
  }
  return null;
}

function captureActiveScreenSummary() {
  if (typeof document === "undefined") return "";
  try {
    const root =
      document.querySelector(".cms-page-content") ||
      document.querySelector("main") ||
      document.querySelector("[role='main']") ||
      document.body;
    if (!root) return "";

    const isInsideWidget = (el) => Boolean(el?.closest?.(".cms-chatbot-panel, .cms-chatbot-fab"));
    const lines = [];
    const headings = root.querySelectorAll(
      "h1, h2, h3, [class*='stat'], [class*='kpi'], [class*='metric'], [class*='card-title']"
    );
    for (let i = 0; i < headings.length && lines.length < 24; i++) {
      const el = headings[i];
      if (isInsideWidget(el)) continue;
      const txt = (el.textContent || "").replace(/\s+/g, " ").trim();
      if (txt && txt.length >= 2 && txt.length <= 180) lines.push(txt);
    }

    const rows = root.querySelectorAll("table tr");
    for (let i = 0; i < rows.length && i < 15; i++) {
      const tr = rows[i];
      if (isInsideWidget(tr)) continue;
      const cells = Array.from(tr.querySelectorAll("th, td"))
        .map((c) => (c.textContent || "").replace(/\s+/g, " ").trim())
        .filter(Boolean);
      if (cells.length > 0) lines.push(cells.join(" | "));
    }

    if (lines.length < 3) {
      const paragraphs = root.querySelectorAll("p, .cms-card-title, .cms-stat-value");
      for (let i = 0; i < paragraphs.length && lines.length < 18; i++) {
        const el = paragraphs[i];
        if (isInsideWidget(el)) continue;
        const txt = (el.textContent || "").replace(/\s+/g, " ").trim();
        if (txt && txt.length >= 2 && txt.length <= 180) lines.push(txt);
      }
    }

    const joined = Array.from(new Set(lines)).join("\n");
    return joined.length > 2800 ? joined.slice(0, 2800) : joined;
  } catch {
    return "";
  }
}

const ChatMessageItem = React.memo(function ChatMessageItem({
  msg,
  isWelcomeMsg,
  isEditing,
  editingText,
  setEditingText,
  isCopied,
  isShared,
  isSpeakingThis,
  isTouchActionsOpen,
  isSending,
  confirmStates,
  onToggleTouch,
  onStartEdit,
  onCancelEdit,
  onSaveEdit,
  onCopy,
  onShare,
  onSpeak,
  onConfirmAction,
  onCancelAction,
}) {
  const isUser = msg.role === "user";

  return (
    <div
      className={`cms-chatbot-msg-group ${isUser ? "is-user" : "is-assistant"} ${
        isTouchActionsOpen ? "is-actions-open" : ""
      }`}
      onClick={(e) => {
        if (isWelcomeMsg || isEditing) return;
        if (e.target.closest("button, a, input, textarea")) return;
        onToggleTouch(msg.id);
      }}
    >
      <div className={`cms-chatbot-msg ${isUser ? "cms-chatbot-msg-user" : "cms-chatbot-msg-assistant"}`}>
        {isUser && isEditing ? (
          <div className="cms-chatbot-edit-box">
            <textarea
              className="cms-chatbot-edit-textarea"
              value={editingText}
              onChange={(e) => setEditingText(e.target.value)}
              rows={Math.min(6, Math.max(2, editingText.split("\n").length))}
              autoFocus
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  onSaveEdit(msg);
                } else if (e.key === "Escape") {
                  e.preventDefault();
                  onCancelEdit();
                }
              }}
              aria-label="Edit previous message"
            />
            <div className="cms-chatbot-edit-actions">
              <button
                type="button"
                className="cms-chatbot-edit-cancel-btn"
                onClick={onCancelEdit}
              >
                Cancel
              </button>
              <button
                type="button"
                className="cms-chatbot-edit-save-btn"
                disabled={!editingText.trim() || isSending}
                onClick={() => onSaveEdit(msg)}
              >
                Save &amp; Send
              </button>
            </div>
          </div>
        ) : (
          <div className="cms-chatbot-markdown">
            <ReactMarkdown
              remarkPlugins={[remarkGfm]}
              urlTransform={sanitizeMarkdownUrl}
              components={MARKDOWN_COMPONENTS}
            >
              {String(msg.content || "")}
            </ReactMarkdown>
          </div>
        )}

        {msg.usedWebSearch && (
          <div className="cms-chatbot-action-pill" style={{ marginRight: 6 }}>
            <Globe size={12} />
            <span>Web Grounded</span>
          </div>
        )}

        {Array.isArray(msg.citations) && msg.citations.length > 0 && (
          <div className="cms-chatbot-citations" aria-label="Web sources">
            {msg.citations.map((c, cIdx) => (
              <a
                key={cIdx}
                href={c.url}
                target="_blank"
                rel="noopener noreferrer"
                className="cms-chatbot-citation-link"
                title={c.publishedDate ? `${c.source} • ${c.publishedDate}` : c.source}
              >
                <Globe size={11} />
                <span>{c.title || c.source}</span>
              </a>
            ))}
          </div>
        )}

        {Array.isArray(msg.dataSourcesUsed) && msg.dataSourcesUsed.length > 0 && (
          <div className="cms-chatbot-action-pill" style={{ marginRight: 6 }}>
            <Sparkles size={12} />
            <span>Live CMS: {msg.dataSourcesUsed.join(", ")}</span>
          </div>
        )}

        {Array.isArray(msg.actions) &&
          msg.actions.map((act, idx) => {
            if (act.type === "CONFIRM_ACTION") {
              const p = act.payload || {};
              const actionKey = `${msg.id}-${p.actionId || idx}`;
              const state = confirmStates[actionKey] || { status: "pending", message: "" };
              return (
                <div key={actionKey} className="cms-chatbot-confirm-card">
                  <div className="cms-chatbot-confirm-head">
                    <ShieldCheck size={15} />
                    <strong>{p.title || "Confirm Action"}</strong>
                  </div>
                  {p.summary && <p className="cms-chatbot-confirm-summary">{p.summary}</p>}
                  {Array.isArray(p.details) && p.details.length > 0 && (
                    <ul className="cms-chatbot-confirm-details">
                      {p.details.map((line, dIdx) => (
                        <li key={dIdx}>{line}</li>
                      ))}
                    </ul>
                  )}
                  {state.status === "pending" && (
                    <div className="cms-chatbot-confirm-buttons">
                      <button
                        type="button"
                        className="cms-chatbot-confirm-btn"
                        onClick={() => onConfirmAction(actionKey, p)}
                      >
                        Confirm
                      </button>
                      <button
                        type="button"
                        className="cms-chatbot-cancel-btn"
                        onClick={() => onCancelAction(actionKey)}
                      >
                        Cancel
                      </button>
                    </div>
                  )}
                  {state.status === "executing" && (
                    <div className="cms-chatbot-confirm-status">
                      <Loader2 size={14} className="animate-spin" /> Submitting...
                    </div>
                  )}
                  {state.status === "confirmed" && (
                    <div className="cms-chatbot-confirm-status is-success">
                      <CheckCircle2 size={14} /> {state.message}
                    </div>
                  )}
                  {state.status === "failed" && (
                    <div className="cms-chatbot-confirm-status is-error">
                      <AlertCircle size={14} /> {state.message}
                    </div>
                  )}
                  {state.status === "cancelled" && (
                    <div className="cms-chatbot-confirm-status is-muted">{state.message}</div>
                  )}
                </div>
              );
            }
            return renderActionBadge(act, idx);
          })}
      </div>

      {!isWelcomeMsg && !isEditing && (() => {
        const clockTime = formatMessageClockTime(msg.createdAt);
        return (
          <div className="cms-chatbot-msg-footer">
            {clockTime && (
              <time
                className="cms-chatbot-msg-clock"
                dateTime={String(msg.createdAt)}
                title={formatMessageTimestamp(msg.createdAt)}
              >
                {clockTime}
              </time>
            )}
            <div className="cms-chatbot-msg-actions" role="toolbar" aria-label="Message actions">
              <button
                type="button"
                className="cms-chatbot-msg-action-btn"
                onClick={() => onCopy(msg.id, msg.content)}
                title={isCopied ? "Copied" : isUser ? "Copy message" : "Copy response"}
                aria-label={isCopied ? "Copied" : isUser ? "Copy message" : "Copy response"}
                data-tooltip={isCopied ? "Copied!" : "Copy"}
              >
                {isCopied ? <Check size={14} /> : <Copy size={14} />}
              </button>

              {isUser ? (
                <button
                  type="button"
                  className="cms-chatbot-msg-action-btn"
                  disabled={isSending}
                  onClick={() => onStartEdit(msg)}
                  title="Edit message"
                  aria-label="Edit message"
                  data-tooltip="Edit"
                >
                  <Pencil size={14} />
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    className="cms-chatbot-msg-action-btn"
                    onClick={() => onShare(`${msg.id}-share`, msg.content)}
                    title={isShared ? "Shared" : "Share response"}
                    aria-label={isShared ? "Shared" : "Share response"}
                    data-tooltip={isShared ? "Shared!" : "Share"}
                  >
                    {isShared ? <Check size={14} /> : <Share2 size={14} />}
                  </button>

                  <button
                    type="button"
                    className={`cms-chatbot-msg-action-btn ${isSpeakingThis ? "is-active" : ""}`}
                    onClick={() => onSpeak(msg.id, msg.content)}
                    title={isSpeakingThis ? "Stop reading" : "Read aloud"}
                    aria-label={isSpeakingThis ? "Stop reading" : "Read aloud"}
                    data-tooltip={isSpeakingThis ? "Stop" : "Voice"}
                  >
                    {isSpeakingThis ? <VolumeX size={14} /> : <Volume2 size={14} />}
                  </button>
                </>
              )}
            </div>
          </div>
        );
      })()}
    </div>
  );
});

function readAttachmentFile(file) {
  return new Promise((resolve) => {
    const name = file.name || "attachment";
    const type = file.type || "application/octet-stream";
    const dotIdx = name.lastIndexOf(".");
    const ext = dotIdx >= 0 ? name.slice(dotIdx).toLowerCase() : "";

    if (type.startsWith("image/") && file.size <= 1_400_000) {
      const reader = new FileReader();
      reader.onload = () => {
        const dataUrl = String(reader.result || "");
        const comma = dataUrl.indexOf(",");
        resolve({
          name,
          contentType: type,
          sizeBytes: file.size,
          imageBase64: comma >= 0 ? dataUrl.slice(comma + 1) : "",
        });
      };
      reader.onerror = () => resolve({ name, contentType: type, sizeBytes: file.size });
      reader.readAsDataURL(file);
      return;
    }

    if ((type.startsWith("text/") || type === "application/json" || TEXT_EXTENSIONS.has(ext)) && file.size <= 300_000) {
      const reader = new FileReader();
      reader.onload = () => {
        resolve({
          name,
          contentType: type || "text/plain",
          sizeBytes: file.size,
          textContent: String(reader.result || "").slice(0, 10000),
        });
      };
      reader.onerror = () => resolve({ name, contentType: type, sizeBytes: file.size });
      reader.readAsText(file);
      return;
    }

    resolve({ name, contentType: type, sizeBytes: file.size });
  });
}

export default function ChatbotWidget() {
  const { pathname } = useLocation();
  const { executeActions } = useChatActions();
  const { selectedCampus, selectedCampusId } = useCampusContext();
  const { selectedAcademicYear, selectedAcademicYearId, selectedBoard } = useAcademicContext();
  const [isOpen, setIsOpen] = useState(false);
  const [panelPhase, setPanelPhase] = useState("closed"); // "closed" | "opening" | "open" | "closing"
  const [conversationAnimKey, setConversationAnimKey] = useState(0);
  const [showSidebar, setShowSidebar] = useState(false);
  const [input, setInput] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [sessionId, setSessionId] = useState("");
  const [capabilities, setCapabilities] = useState(null);
  const [messages, setMessages] = useState([]);
  const [sessions, setSessions] = useState([]);
  const [loadingSessions, setLoadingSessions] = useState(false);
  const [confirmStates, setConfirmStates] = useState({});

  const [attachments, setAttachments] = useState([]);
  const [showPlusMenu, setShowPlusMenu] = useState(false);
  const [isWebSearchActive, setIsWebSearchActive] = useState(false);
  const [openSessionMenuId, setOpenSessionMenuId] = useState("");
  const [renamingSessionId, setRenamingSessionId] = useState("");
  const [renameInput, setRenameInput] = useState("");
  const [renameError, setRenameError] = useState("");
  const [isRenamingSession, setIsRenamingSession] = useState(false);
  const [deleteConfirmTarget, setDeleteConfirmTarget] = useState(null); // null | { kind: "session", session } | { kind: "message", message }
  const [isDeletingConfirm, setIsDeletingConfirm] = useState(false);
  const [editingMsgId, setEditingMsgId] = useState("");
  const [editingText, setEditingText] = useState("");
  const [activeTouchMsgId, setActiveTouchMsgId] = useState("");
  const [isListening, setIsListening] = useState(false);
  const [voiceMode, setVoiceMode] = useState(null); // null | "prompt" | "assistant"
  const [isVoiceSpeaking, setIsVoiceSpeaking] = useState(false);
  const [voiceStatus, setVoiceStatus] = useState("");
  const [copiedId, setCopiedId] = useState("");
  const [sharedId, setSharedId] = useState("");
  const [sharedSessionTitle, setSharedSessionTitle] = useState("");
  const [speakingMsgId, setSpeakingMsgId] = useState("");

  const [panelBounds, setPanelBounds] = useState(getDefaultPanelBounds);
  const [launcherState, setLauncherState] = useState(loadSavedLauncherState);
  const [isDraggingFab, setIsDraggingFab] = useState(false);
  const [dockDropTarget, setDockDropTarget] = useState(null); // null | "right" | "left"
  const [fabTooltipAlign, setFabTooltipAlign] = useState({ vertical: "top", horizontal: "right" });
  const [introPhase, setIntroPhase] = useState("idle"); // "idle" | "walking" | "waving" | "docking"
  const [popOutWave, setPopOutWave] = useState(false);
  const [interactionMode, setInteractionMode] = useState(null);
  const [liveAnnouncement, setLiveAnnouncement] = useState("");

  const activeGestureRef = useRef(null);
  const fabGestureRef = useRef(null);
  const activeSessionIdRef = useRef("");
  const abortControllerRef = useRef(null);
  const isSendingRef = useRef(false);
  const suppressFabClickRef = useRef(false);
  const speakNextReplyRef = useRef(false);
  const voiceAbortRef = useRef(false);
  const voiceAssistantKeepAliveRef = useRef(false);
  const plusMenuRef = useRef(null);
  const renameInputRef = useRef(null);
  const sessionsReqIdRef = useRef(0);
  const prevIdentityRef = useRef("");
  const closePanelTimerRef = useRef(null);
  const restoringSessionRef = useRef(false);
  const latestBoundsRef = useRef(panelBounds);
  latestBoundsRef.current = panelBounds;

  const bottomRef = useRef(null);
  const inputRef = useRef(null);
  const fileInputRef = useRef(null);
  const recognitionRef = useRef(null);
  const fabRef = useRef(null);
  const lastCompositionEndRef = useRef(null);

  const token = getAuthToken();
  const authUser = getAuthUser();
  const storedRole = getAuthItem("role") || authUser?.role || "";
  const userIdentityKey = token
    ? `${authUser?.id ?? authUser?.userId ?? authUser?.email ?? "user"}::${storedRole}`
    : "";
  const activeSessionStorageKey = userIdentityKey
    ? `campusai-active-session:${userIdentityKey}`
    : "";

  const isVisible = useMemo(() => {
    if (!token) return false;
    if (PUBLIC_PATHS.has(pathname) || pathname.startsWith("/portal/")) return false;
    return true;
  }, [token, pathname]);

  // Play walk-from-corner & wave-hand intro ONLY on login / re-login (never on page refresh)
  const triggerLoginIntro = useCallback(() => {
    try {
      const pending = window.sessionStorage.getItem(LOGIN_INTRO_PENDING_KEY);
      if (pending !== "1") return;
      window.sessionStorage.removeItem(LOGIN_INTRO_PENDING_KEY);
      if (activeSessionStorageKey) {
        window.sessionStorage.removeItem(activeSessionStorageKey);
      }
      restoringSessionRef.current = false;
    } catch {
      return;
    }

    const defaultDock = getDefaultLauncherState();
    setLauncherState(defaultDock);
    saveLauncherState(defaultDock);

    setIntroPhase("walking");
    window.clearTimeout(fabGestureRef.current?.introWaveTimer);
    window.clearTimeout(fabGestureRef.current?.introDockTimer);
    window.clearTimeout(fabGestureRef.current?.introEndTimer);

    const waveTimer = window.setTimeout(() => setIntroPhase("waving"), 1450);
    const dockTimer = window.setTimeout(() => setIntroPhase("docking"), 3050);
    const endTimer = window.setTimeout(() => setIntroPhase("idle"), 3650);

    fabGestureRef.current = {
      ...(fabGestureRef.current || {}),
      introWaveTimer: waveTimer,
      introDockTimer: dockTimer,
      introEndTimer: endTimer,
    };
  }, []);

  useEffect(() => {
    if (!token || !isVisible) return undefined;
    triggerLoginIntro();
    window.addEventListener("cms-auth-login", triggerLoginIntro);
    return () => window.removeEventListener("cms-auth-login", triggerLoginIntro);
  }, [token, isVisible, triggerLoginIntro, activeSessionStorageKey]);

  const announce = useCallback((text) => {
    setLiveAnnouncement(text);
    setTimeout(() => setLiveAnnouncement(""), 1200);
  }, []);

  const resetPanelBounds = useCallback(() => {
    setPanelBounds(getDefaultPanelBounds());
    clearLegacySavedBounds();
  }, []);

  useEffect(() => {
    clearLegacySavedBounds();
    const handleViewportResize = () => {
      setPanelBounds((prev) => clampPanelBounds(prev));
      setLauncherState((prev) => {
        if (prev.mode !== "floating" || !prev.floatingPos) return prev;
        const next = { ...prev, floatingPos: clampFabPosition(prev.floatingPos) };
        saveLauncherState(next);
        return next;
      });
    };
    window.addEventListener("resize", handleViewportResize);
    return () => window.removeEventListener("resize", handleViewportResize);
  }, []);

  useEffect(() => {
    if (isOpen) {
      setPanelBounds((prev) => clampPanelBounds(prev));
    } else {
      resetPanelBounds();
      sessionsReqIdRef.current += 1;
      setLoadingSessions(false);
      setShowSidebar(false);
      setDeleteConfirmTarget(null);
      setRenamingSessionId("");
      setRenameError("");
      speakNextReplyRef.current = false;
      voiceAbortRef.current = true;
      voiceAssistantKeepAliveRef.current = false;
      try {
        recognitionRef.current?.abort?.();
      } catch {
        recognitionRef.current?.stop?.();
      }
      setIsListening(false);
      setVoiceMode(null);
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
        setIsVoiceSpeaking(false);
      }
    }
  }, [isOpen, resetPanelBounds]);

  useEffect(() => {
    if (panelPhase !== "opening") return undefined;
    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
    const timer = window.setTimeout(() => setPanelPhase("open"), prefersReduced ? 0 : 240);
    return () => window.clearTimeout(timer);
  }, [panelPhase]);

  useEffect(() => {
    return () => {
      if (closePanelTimerRef.current) {
        window.clearTimeout(closePanelTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    const prev = prevIdentityRef.current;
    prevIdentityRef.current = userIdentityKey;
    if (userIdentityKey && (!prev || prev === userIdentityKey)) {
      return;
    }
    restoringSessionRef.current = false;
    setCapabilities(null);
    setMessages([]);
    activeSessionIdRef.current = "";
    setSessionId("");
    setSessions([]);
    setConfirmStates({});
    setAttachments([]);
    setShowSidebar(false);
    setDeleteConfirmTarget(null);
    setRenamingSessionId("");
    setRenameError("");
  }, [userIdentityKey]);

  useEffect(() => {
    if (!isVisible || !isOpen || capabilities) return;
    let active = true;
    fetchChatbotCapabilities(storedRole).then((caps) => {
      if (!active) return;
      setCapabilities(caps);
      setMessages((prev) =>
        prev.length > 0
          ? prev
          : [
              {
                id: "welcome",
                role: "assistant",
                content: caps.welcomeMessage,
                actions: [],
              },
            ]
      );
    });
    return () => {
      active = false;
    };
  }, [isVisible, isOpen, capabilities, storedRole]);

  useEffect(() => {
    if (!isVisible || !isOpen || !activeSessionStorageKey) return undefined;
    if (activeSessionIdRef.current || restoringSessionRef.current) return undefined;

    let savedSid = "";
    try {
      savedSid = window.sessionStorage.getItem(activeSessionStorageKey) || "";
    } catch {
      savedSid = "";
    }
    if (!savedSid || ["offline-session", "rate-limited", "rejected", "cancelled"].includes(savedSid)) {
      return undefined;
    }

    restoringSessionRef.current = true;
    let cancelled = false;
    fetchChatHistory(savedSid)
      .then((loaded) => {
        if (cancelled) return;
        if (!loaded) {
          try {
            window.sessionStorage.removeItem(activeSessionStorageKey);
          } catch {
            // Ignore storage errors
          }
          return;
        }
        if (activeSessionIdRef.current) return;
        activeSessionIdRef.current = loaded.sessionId;
        setSessionId(loaded.sessionId);
        if (loaded.messages.length > 0) {
          setMessages(loaded.messages);
          setConversationAnimKey((k) => k + 1);
        }
      })
      .catch(() => {
        // Ignore transient restore failures
      });

    return () => {
      cancelled = true;
    };
  }, [isVisible, isOpen, activeSessionStorageKey]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isSending, isOpen]);

  useEffect(() => {
    if (isOpen) {
      const timer = setTimeout(() => inputRef.current?.focus(), 60);
      return () => clearTimeout(timer);
    }
    return undefined;
  }, [isOpen]);

  // Progressive JS fallback for textarea height when CSS `field-sizing: content` isn't supported
  useEffect(() => {
    const el = inputRef.current;
    if (!el || (typeof CSS !== "undefined" && CSS.supports?.("field-sizing", "content"))) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 120)}px`;
  }, [input, isOpen]);

  const handleOpen = useCallback(() => {
    if (closePanelTimerRef.current) {
      window.clearTimeout(closePanelTimerRef.current);
      closePanelTimerRef.current = null;
    }
    resetPanelBounds();
    setShowSidebar(false);
    setInteractionMode(null);
    activeGestureRef.current = null;
    setPanelPhase("opening");
    setIsOpen(true);
  }, [resetPanelBounds]);

  const handleClose = useCallback(() => {
    if (!isOpen || panelPhase === "closing") return;
    if (closePanelTimerRef.current) {
      window.clearTimeout(closePanelTimerRef.current);
      closePanelTimerRef.current = null;
    }
    voiceAbortRef.current = true;
    voiceAssistantKeepAliveRef.current = false;
    try {
      recognitionRef.current?.abort?.();
    } catch {
      recognitionRef.current?.stop?.();
    }
    setIsListening(false);
    setVoiceMode(null);
    setInteractionMode(null);
    activeGestureRef.current = null;

    const finalizeClose = () => {
      closePanelTimerRef.current = null;
      setIsOpen(false);
      setPanelPhase("closed");
      setShowSidebar(false);
      setDeleteConfirmTarget(null);
      setRenamingSessionId("");
      setRenameError("");
      resetPanelBounds();
      setTimeout(() => fabRef.current?.focus(), 30);
    };

    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
    if (prefersReduced) {
      finalizeClose();
      return;
    }

    setPanelPhase("closing");
    closePanelTimerRef.current = window.setTimeout(finalizeClose, 190);
  }, [isOpen, panelPhase, resetPanelBounds]);

  const handlePanelKeyDown = (e) => {
    if (e.key === "Escape") {
      e.stopPropagation();
      if (deleteConfirmTarget) {
        if (!isDeletingConfirm) setDeleteConfirmTarget(null);
        return;
      }
      if (renamingSessionId) {
        setRenamingSessionId("");
        setRenameInput("");
        setRenameError("");
        return;
      }
      handleClose();
    }
  };

  const syncFabTooltipAlign = useCallback(() => {
    const rect = fabRef.current?.getBoundingClientRect();
    if (!rect) return;
    const { vw } = getViewportSize();
    const vertical = rect.top < 56 ? "bottom" : "top";
    let horizontal = "center";
    if (vw - rect.right < 54) horizontal = "right";
    else if (rect.left < 54) horizontal = "left";
    setFabTooltipAlign((prev) =>
      prev.vertical === vertical && prev.horizontal === horizontal ? prev : { vertical, horizontal }
    );
  }, []);

  // ---------- Draggable Robot Container <-> Side Quick Bar Panel ----------
  const beginFabDrag = (event) => {
    if (event.button !== 0) return;
    if (event.target.closest(".cms-chatbot-dock-toggle-btn")) return;
    setIntroPhase("idle");
    const targetEl = fabRef.current || event.currentTarget;
    const rect = targetEl.getBoundingClientRect();
    fabGestureRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      startLeft: rect.left,
      startTop: rect.top,
      width: Math.max(rect.width, 68),
      height: Math.max(rect.height, 74),
      startedMode: launcherState.mode,
      moved: false,
    };
    event.currentTarget.setPointerCapture?.(event.pointerId);
  };

  const handleFabPointerMove = (event) => {
    const g = fabGestureRef.current;
    if (!g || g.pointerId !== event.pointerId) return;
    const dx = event.clientX - g.startX;
    const dy = event.clientY - g.startY;
    if (!g.moved && Math.hypot(dx, dy) < 6) return;

    if (!g.moved) {
      g.moved = true;
      setIsDraggingFab(true);
    }

    const { vw, vh } = getViewportSize();
    const nextPos = clampFabPosition(
      { left: g.startLeft + dx, top: g.startTop + dy },
      { width: g.width, height: g.height }
    );

    const distRight = vw - (nextPos.left + g.width);
    const distLeft = nextPos.left;
    const nearEdgeSide =
      distRight <= DOCK_SNAP_THRESHOLD
        ? "right"
        : distLeft <= DOCK_SNAP_THRESHOLD
        ? "left"
        : null;

    setDockDropTarget(nearEdgeSide);

    // Stay in floating mode while actively dragging so user sees the transparent robot move smoothly
    setLauncherState((prev) => ({
      ...prev,
      mode: "floating",
      floatingPos: nextPos,
      dockTopRatio: Math.max(0.14, Math.min(0.86, nextPos.top / Math.max(vh, 1))),
    }));
  };

  const endFabDrag = (event) => {
    const g = fabGestureRef.current;
    if (!g || (event?.pointerId !== undefined && g.pointerId !== event.pointerId)) return;
    const wasMoved = g.moved;
    fabGestureRef.current = null;
    setIsDraggingFab(false);

    if (wasMoved) {
      suppressFabClickRef.current = true;
      setTimeout(() => {
        suppressFabClickRef.current = false;
      }, 140);

      const { vw, vh } = getViewportSize();
      setLauncherState((prev) => {
        const pos = prev.floatingPos || { left: g.startLeft, top: g.startTop };
        const distRight = vw - (pos.left + g.width);
        const distLeft = pos.left;
        const snapSide =
          distRight <= DOCK_SNAP_THRESHOLD
            ? "right"
            : distLeft <= DOCK_SNAP_THRESHOLD
            ? "left"
            : null;
        const dockTopRatio = Math.max(0.14, Math.min(0.86, pos.top / Math.max(vh, 1)));

        const nextState = snapSide
          ? {
              mode: "docked",
              dockSide: snapSide,
              dockTopRatio,
              floatingPos: null,
            }
          : {
              ...prev,
              mode: "floating",
              floatingPos: pos,
              dockTopRatio,
            };
        saveLauncherState(nextState);
        announce(
          snapSide
            ? `CampusAI docked to ${snapSide} quick bar`
            : "CampusAI moved to custom floating spot"
        );
        return nextState;
      });
      setDockDropTarget(null);
      syncFabTooltipAlign();
    }
  };

  const handleUndockFromQuickBar = () => {
    const { vw } = getViewportSize();
    const dockTop = getDockTopPx(launcherState.dockTopRatio);
    const pos = clampFabPosition({
      left: launcherState.dockSide === "left" ? 18 : vw - 86,
      top: dockTop,
    });
    const nextState = {
      ...launcherState,
      mode: "floating",
      floatingPos: pos,
    };
    setLauncherState(nextState);
    saveLauncherState(nextState);
    setPopOutWave(true);
    window.clearTimeout(fabGestureRef.current?.popOutWaveTimer);
    fabGestureRef.current = {
      ...(fabGestureRef.current || {}),
      popOutWaveTimer: window.setTimeout(() => setPopOutWave(false), 1600),
    };
    announce("CampusAI icon popped out");
  };

  const handleDockToSideBar = (e) => {
    e?.stopPropagation?.();
    const rect = fabRef.current?.getBoundingClientRect();
    const { vw, vh } = getViewportSize();
    const targetSide =
      rect && rect.left + rect.width / 2 < vw / 2 ? "left" : "right";
    const dockTopRatio = rect
      ? Math.max(0.14, Math.min(0.86, rect.top / Math.max(vh, 1)))
      : launcherState.dockTopRatio;
    const nextState = {
      mode: "docked",
      dockSide: targetSide,
      dockTopRatio,
      floatingPos: null,
    };
    setLauncherState(nextState);
    saveLauncherState(nextState);
    announce(`CampusAI moved to ${targetSide} quick bar`);
  };

  const handleFabKeyDown = (e) => {
    if (launcherState.mode !== "floating") return;
    const step = e.shiftKey ? 30 : 15;
    let dx = 0;
    let dy = 0;
    if (e.key === "ArrowLeft") dx = -step;
    else if (e.key === "ArrowRight") dx = step;
    else if (e.key === "ArrowUp") dy = -step;
    else if (e.key === "ArrowDown") dy = step;
    else return;

    e.preventDefault();
    const rect = fabRef.current?.getBoundingClientRect();
    if (!rect) return;
    const next = clampFabPosition(
      { left: rect.left + dx, top: rect.top + dy },
      { width: rect.width, height: rect.height }
    );
    setLauncherState((prev) => {
      const nextState = { ...prev, mode: "floating", floatingPos: next };
      saveLauncherState(nextState);
      return nextState;
    });
  };

  // ---------- Pointer Dragging (Middle Header Area Only) ----------
  const beginDrag = (event) => {
    if (event.button !== 0) return;

    const startBounds = clampPanelBounds(latestBoundsRef.current);
    activeGestureRef.current = {
      type: "drag",
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      startBounds,
      moved: false,
    };
    event.currentTarget.setPointerCapture?.(event.pointerId);
  };

  const handleDragPointerMove = (event) => {
    const g = activeGestureRef.current;
    if (!g || g.type !== "drag" || g.pointerId !== event.pointerId) return;

    const dx = event.clientX - g.startX;
    const dy = event.clientY - g.startY;
    if (!g.moved && Math.hypot(dx, dy) < 4) return;

    if (!g.moved) {
      g.moved = true;
      setInteractionMode("drag");
    }

    const next = clampPanelBounds({
      ...g.startBounds,
      left: g.startBounds.left + dx,
      top: g.startBounds.top + dy,
    });
    setPanelBounds(next);
  };

  const endGesture = (event) => {
    const g = activeGestureRef.current;
    if (!g) return;
    if (event?.pointerId !== undefined && g.pointerId !== event.pointerId) return;

    const wasDrag = g.type === "drag" && g.moved;
    const wasResize = g.type === "resize" && g.moved;
    activeGestureRef.current = null;
    setInteractionMode(null);

    if (wasDrag || wasResize) {
      announce(wasDrag ? "CampusAI moved" : "CampusAI resized");
    }
  };

  // ---------- 4-Side + 4-Corner Resizing ----------
  const beginResize = (dir, event) => {
    if (event.button !== 0) return;
    event.stopPropagation();

    const startBounds = clampPanelBounds(latestBoundsRef.current);
    activeGestureRef.current = {
      type: "resize",
      dir,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      startBounds,
      moved: false,
    };
    setInteractionMode("resize");
    event.currentTarget.setPointerCapture?.(event.pointerId);
  };

  const handleResizePointerMove = (event) => {
    const g = activeGestureRef.current;
    if (!g || g.type !== "resize" || g.pointerId !== event.pointerId) return;

    const dx = event.clientX - g.startX;
    const dy = event.clientY - g.startY;
    if (!g.moved && Math.hypot(dx, dy) < 2) return;
    g.moved = true;

    const { vw, vh } = getViewportSize();
    const margin = vw <= 640 ? 6 : 8;
    const maxW = Math.max(240, vw - margin * 2);
    const maxH = Math.max(260, vh - margin * 2);
    const minW = Math.min(300, maxW);
    const minH = Math.min(320, maxH);

    const sb = g.startBounds;
    let left = sb.left;
    let top = sb.top;
    let width = sb.width;
    let height = sb.height;

    const dir = g.dir;
    if (dir.includes("e")) {
      const maxAllowedRight = vw - margin - sb.left;
      width = Math.max(minW, Math.min(sb.width + dx, maxAllowedRight));
    }
    if (dir.includes("s")) {
      const maxAllowedBottom = vh - margin - sb.top;
      height = Math.max(minH, Math.min(sb.height + dy, maxAllowedBottom));
    }
    if (dir.includes("w")) {
      const rightEdge = sb.left + sb.width;
      const desiredLeft = sb.left + dx;
      const clampedLeft = Math.max(margin, Math.min(desiredLeft, rightEdge - minW));
      left = clampedLeft;
      width = rightEdge - clampedLeft;
    }
    if (dir.includes("n")) {
      const bottomEdge = sb.top + sb.height;
      const desiredTop = sb.top + dy;
      const clampedTop = Math.max(margin, Math.min(desiredTop, bottomEdge - minH));
      top = clampedTop;
      height = bottomEdge - clampedTop;
    }

    setPanelBounds(clampPanelBounds({ left, top, width, height }));
  };

  const handleResetBounds = () => {
    resetPanelBounds();
    announce("CampusAI restored to default corner");
  };

  // ---------- File Attachments & Voice Dictation ----------
  useEffect(() => {
    if (!showPlusMenu && !openSessionMenuId) return undefined;
    const handleOutside = (e) => {
      if (showPlusMenu && plusMenuRef.current && !plusMenuRef.current.contains(e.target)) {
        setShowPlusMenu(false);
      }
      if (openSessionMenuId && !e.target.closest?.(".cms-chatbot-session-menu-wrap")) {
        setOpenSessionMenuId("");
      }
    };
    window.addEventListener("pointerdown", handleOutside);
    return () => window.removeEventListener("pointerdown", handleOutside);
  }, [showPlusMenu, openSessionMenuId]);

  useEffect(() => {
    if (renamingSessionId) {
      const t = setTimeout(() => {
        renameInputRef.current?.focus();
        renameInputRef.current?.select();
      }, 20);
      return () => clearTimeout(t);
    }
    return undefined;
  }, [renamingSessionId]);

  const handleFileChange = async (e) => {
    const files = Array.from(e.target.files || []);
    e.target.value = "";
    if (files.length === 0) return;

    const remaining = Math.max(0, 5 - attachments.length);
    const picked = files.slice(0, remaining);
    const parsed = await Promise.all(picked.map(readAttachmentFile));
    setAttachments((prev) => [...prev, ...parsed].slice(0, 5));
  };

  const handlePinSession = async (s) => {
    setOpenSessionMenuId("");
    try {
      await pinChatSession(s.sessionId, !s.isPinned);
      const list = await fetchChatSessions(30);
      setSessions(list);
    } catch {
      // Ignore pin errors
    }
  };

  const handleStartRenameSession = (s) => {
    setOpenSessionMenuId("");
    setRenamingSessionId(s.sessionId);
    setRenameInput(s.title || "");
    setRenameError("");
  };

  const handleCancelRenameSession = () => {
    setRenamingSessionId("");
    setRenameInput("");
    setRenameError("");
  };

  const handleSaveRenameSession = async (targetSession) => {
    if (isRenamingSession || !targetSession) return;
    const cleanTitle = String(renameInput || "").replace(/\s+/g, " ").trim();
    if (!cleanTitle) {
      setRenameError("Conversation title cannot be empty.");
      renameInputRef.current?.focus();
      return;
    }
    if (cleanTitle === targetSession.title) {
      handleCancelRenameSession();
      return;
    }

    setIsRenamingSession(true);
    setRenameError("");
    try {
      const res = await renameChatSession(targetSession.sessionId, cleanTitle);
      const updatedTitle = res?.title ?? res?.Title ?? cleanTitle;
      setSessions((prev) =>
        prev.map((item) =>
          item.sessionId === targetSession.sessionId ? { ...item, title: updatedTitle } : item
        )
      );
      setRenamingSessionId("");
      setRenameInput("");
      fetchChatSessions(30).then(setSessions).catch(() => {});
      announce(`Renamed conversation to ${updatedTitle}`);
    } catch {
      setRenameError("Could not rename conversation.");
    } finally {
      setIsRenamingSession(false);
    }
  };

  const handleShareSession = async (s) => {
    setOpenSessionMenuId("");
    const title = s.title || "Conversation";
    const text = `CampusAI Conversation: ${title}`;
    try {
      if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
        await navigator.share({ title, text });
      } else {
        await navigator.clipboard?.writeText(text);
      }
      setSharedSessionTitle(`Shared "${title}"`);
      announce(`Shared conversation ${title}`);
      setTimeout(() => setSharedSessionTitle(""), 2200);
    } catch {
      // Ignore share cancellation
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteConfirmTarget || isDeletingConfirm) return;
    setIsDeletingConfirm(true);
    try {
      const targetSessionId = deleteConfirmTarget.session?.sessionId;
      if (targetSessionId) {
        await deleteChatSession(targetSessionId);
        setSessions((prev) => prev.filter((item) => item.sessionId !== targetSessionId));
        if (activeSessionIdRef.current === targetSessionId || sessionId === targetSessionId) {
          handleNewChat();
        }
        announce("Conversation deleted");
      }
      setDeleteConfirmTarget(null);
    } catch {
      // Keep dialog open only on unexpected error; user can retry or cancel
    } finally {
      setIsDeletingConfirm(false);
    }
  };

  const handleRemoveAttachment = (idx) => {
    setAttachments((prev) => prev.filter((_, i) => i !== idx));
  };

  const stopSpeakingVoice = useCallback(() => {
    speakNextReplyRef.current = false;
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    setIsVoiceSpeaking(false);
    setSpeakingMsgId("");
    setVoiceMode((prev) => (prev === "assistant" ? null : prev));
    setVoiceStatus("");
  }, []);

  const speakAssistantReply = useCallback((text, msgId = "") => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const clean = String(text || "").replace(/[#*`|>_-]/g, " ").trim();
    if (!clean) return;
    const utter = new SpeechSynthesisUtterance(clean);
    utter.onend = () => {
      setIsVoiceSpeaking(false);
      setSpeakingMsgId("");
      setVoiceMode((prev) => (prev === "assistant" ? null : prev));
      setVoiceStatus("");
    };
    utter.onerror = () => {
      setIsVoiceSpeaking(false);
      setSpeakingMsgId("");
      setVoiceMode((prev) => (prev === "assistant" ? null : prev));
      setVoiceStatus("");
    };
    if (!msgId) {
      setVoiceMode("assistant");
      setVoiceStatus("Speaking reply...");
    }
    setSpeakingMsgId(msgId);
    setIsVoiceSpeaking(true);
    window.speechSynthesis.speak(utter);
  }, []);

  const startSpeechCapture = (mode) => {
    const SpeechRecognition =
      typeof window !== "undefined" && (window.SpeechRecognition || window.webkitSpeechRecognition);
    if (!SpeechRecognition) {
      setVoiceStatus(
        mode === "prompt"
          ? "Voice prompt is unavailable in this browser."
          : "Voice Assistant is unavailable in this browser."
      );
      setTimeout(() => setVoiceStatus(""), 3000);
      return;
    }

    try {
      voiceAbortRef.current = false;
      const recognition = new SpeechRecognition();
      recognition.lang = "en-IN";
      recognition.interimResults = true;
      recognition.continuous = true;
      const baseText = mode === "prompt" ? input.trim() : "";
      let finalTranscript = "";
      let latestTranscript = "";

      recognition.onresult = (event) => {
        if (voiceAbortRef.current) return;
        let transcript = "";
        for (let i = 0; i < event.results.length; i++) {
          transcript += event.results[i][0].transcript;
          if (event.results[i].isFinal) {
            finalTranscript = transcript.trim();
          }
        }
        latestTranscript = transcript.trim();
        const combined = baseText ? `${baseText} ${latestTranscript}`.trim() : latestTranscript;
        setInput(combined);
      };

      recognition.onerror = () => {
        setIsListening(false);
        setVoiceMode(null);
        speakNextReplyRef.current = false;
        if (!voiceAbortRef.current) {
          setVoiceStatus("Microphone access denied or unavailable.");
          setTimeout(() => setVoiceStatus(""), 3000);
        }
      };

      recognition.onend = () => {
        setIsListening(false);
        if (voiceAbortRef.current) {
          voiceAbortRef.current = false;
          setVoiceMode(null);
          setVoiceStatus("");
          return;
        }
        const transcriptText = finalTranscript || latestTranscript;
        const combined = baseText ? `${baseText} ${transcriptText}`.trim() : transcriptText;

        if (mode === "assistant") {
          if (transcriptText) {
            speakNextReplyRef.current = true;
            setVoiceStatus("Sending voice message...");
            handleSend(transcriptText);
          } else if (voiceAssistantKeepAliveRef.current) {
            // Keep Voice Assistant open across silence pauses until user explicitly closes it
            setTimeout(() => {
              if (voiceAssistantKeepAliveRef.current) {
                startSpeechCapture("assistant");
              }
            }, 150);
          } else {
            setVoiceMode(null);
            setVoiceStatus("");
            inputRef.current?.focus();
          }
        } else {
          // Voice prompt mode: keep transcribed prompt in input box so user can edit or press Send
          setVoiceMode(null);
          setVoiceStatus("");
          if (combined) {
            setInput(combined);
          }
          inputRef.current?.focus();
        }
      };

      recognitionRef.current = recognition;
      setVoiceMode(mode);
      setIsListening(true);
      setVoiceStatus(mode === "prompt" ? "Dictating prompt..." : "Listening...");
      recognition.start();
    } catch {
      setIsListening(false);
      setVoiceMode(null);
      setVoiceStatus(
        mode === "prompt" ? "Could not start Voice Prompt." : "Could not start Voice Assistant."
      );
      setTimeout(() => setVoiceStatus(""), 3000);
    }
  };

  const handleToggleVoicePrompt = () => {
    if (isVoiceSpeaking) {
      stopSpeakingVoice();
    }
    if (isListening) {
      const wasPrompt = voiceMode === "prompt";
      recognitionRef.current?.stop?.();
      setIsListening(false);
      setVoiceMode(null);
      setVoiceStatus("");
      if (wasPrompt) return;
    }
    startSpeechCapture("prompt");
  };

  const handleToggleVoiceAssistant = () => {
    if (isVoiceSpeaking || (isListening && voiceMode === "assistant") || voiceMode === "assistant") {
      voiceAssistantKeepAliveRef.current = false;
      voiceAbortRef.current = true;
      recognitionRef.current?.abort?.();
      setIsListening(false);
      stopSpeakingVoice();
      setVoiceMode(null);
      setVoiceStatus("");
      return;
    }
    if (isListening) {
      voiceAbortRef.current = true;
      recognitionRef.current?.abort?.();
      setIsListening(false);
    }
    voiceAssistantKeepAliveRef.current = true;
    startSpeechCapture("assistant");
  };

  const handleCopyMessage = useCallback(async (msgId, text) => {
    const plain = String(text || "");
    let copied = false;
    try {
      if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(plain);
        copied = true;
      }
    } catch {
      // Fallback below
    }

    if (!copied && typeof document !== "undefined") {
      try {
        const ta = document.createElement("textarea");
        ta.value = plain;
        ta.setAttribute("readonly", "");
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        copied = document.execCommand("copy");
        document.body.removeChild(ta);
      } catch {
        // Ignore fallback failure
      }
    }

    if (copied || plain) {
      setCopiedId(msgId);
      setTimeout(() => setCopiedId((prev) => (prev === msgId ? "" : prev)), 1600);
    }
  }, []);

  const handleShareMessage = async (msgId, text) => {
    const content = String(text || "").trim();
    if (!content) return;
    try {
      if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
        await navigator.share({
          title: capabilities?.personaTitle || "CampusAI Response",
          text: content,
        });
      } else {
        await navigator.clipboard?.writeText(content);
      }
      setSharedId(msgId);
      setTimeout(() => setSharedId(""), 1600);
    } catch {
      // Ignore share cancellation
    }
  };

  const handleSpeakMessage = (msgId, text) => {
    if (isVoiceSpeaking && speakingMsgId === msgId) {
      stopSpeakingVoice();
      return;
    }
    speakAssistantReply(text, msgId);
  };

  const groupedSessions = useMemo(() => groupSessionsForSidebar(sessions), [sessions]);

  const handleToggleSidebar = async () => {
    const next = !showSidebar;
    setShowSidebar(next);
    if (!next) {
      sessionsReqIdRef.current += 1;
      setLoadingSessions(false);
      return;
    }

    const reqId = ++sessionsReqIdRef.current;
    setLoadingSessions(true);
    try {
      const list = await fetchChatSessions(30);
      if (sessionsReqIdRef.current === reqId) {
        setSessions(list);
      }
    } finally {
      if (sessionsReqIdRef.current === reqId) {
        setLoadingSessions(false);
      }
    }
  };

  const handleSelectSession = async (targetSessionId) => {
    const loaded = await fetchChatHistory(targetSessionId);
    if (!loaded) return;
    handleCancelEditMessage();
    handleCancelRenameSession();
    setActiveTouchMsgId("");
    activeSessionIdRef.current = loaded.sessionId;
    setSessionId(loaded.sessionId);
    if (activeSessionStorageKey) {
      try {
        window.sessionStorage.setItem(activeSessionStorageKey, loaded.sessionId);
      } catch {
        // Ignore storage errors
      }
    }
    setConversationAnimKey((k) => k + 1);
    setMessages(
      loaded.messages.length > 0
        ? loaded.messages
        : [
            {
              id: "welcome",
              role: "assistant",
              content: capabilities?.welcomeMessage || "Conversation loaded.",
              actions: [],
            },
          ]
    );
    if (latestBoundsRef.current.width < 540) {
      setShowSidebar(false);
    }
  };

  const handleNewChat = () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    isSendingRef.current = false;
    setIsSending(false);
    handleCancelEditMessage();
    handleCancelRenameSession();
    setActiveTouchMsgId("");
    activeSessionIdRef.current = "";
    setSessionId("");
    restoringSessionRef.current = true;
    if (activeSessionStorageKey) {
      try {
        window.sessionStorage.removeItem(activeSessionStorageKey);
      } catch {
        // Ignore storage errors
      }
    }
    setConfirmStates({});
    setAttachments([]);
    stopSpeakingVoice();
    if (latestBoundsRef.current.width < 540) {
      setShowSidebar(false);
    }
    setConversationAnimKey((k) => k + 1);
    setMessages([
      {
        id: "welcome",
        role: "assistant",
        content: capabilities?.welcomeMessage || "Started a new conversation.",
        actions: [],
      },
    ]);
  };

  const handleConfirmAction = async (actionKey, payload) => {
    const current = confirmStates[actionKey];
    if (current && current.status !== "pending") {
      return;
    }

    setConfirmStates((prev) => ({
      ...prev,
      [actionKey]: { status: "executing", message: "" },
    }));

    try {
      await executeConfirmedChatAction({
        endpoint: payload.endpoint,
        method: payload.method || "POST",
        body: payload.body || {},
      });
      setConfirmStates((prev) => ({
        ...prev,
        [actionKey]: { status: "confirmed", message: "Completed successfully & updated in CMS." },
      }));
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("cms:chatbot-refresh", { detail: payload }));
      }
      if (typeof payload.redirectRoute === "string" && payload.redirectRoute.startsWith("/")) {
        executeActions([{ type: "NAVIGATE", payload: { route: payload.redirectRoute, label: payload.title || "Updated Page" } }]);
      }
    } catch (err) {
      const msg =
        err?.response?.data?.message ||
        err?.response?.data?.Message ||
        err?.message ||
        "Action could not be completed.";
      setConfirmStates((prev) => ({
        ...prev,
        [actionKey]: { status: "failed", message: msg },
      }));
    }
  };

  const handleCancelAction = (actionKey) => {
    setConfirmStates((prev) => ({
      ...prev,
      [actionKey]: { status: "cancelled", message: "Cancelled by user." },
    }));
  };

  const handleStartEditMessage = (msg) => {
    if (isSending || !msg) return;
    const raw = String(msg.content || "").replace(/\n\n_Attached:[\s\S]*_$/i, "").trim();
    setEditingMsgId(msg.id);
    setEditingText(raw);
  };

  const handleCancelEditMessage = () => {
    setEditingMsgId("");
    setEditingText("");
  };

  const handleSaveEditedMessage = async (msg) => {
    const trimmed = String(editingText || "").trim();
    if (!trimmed || isSending) return;

    const msgIndex = messages.findIndex((m) => m.id === msg.id);
    if (msgIndex < 0) {
      handleCancelEditMessage();
      return;
    }

    const baseMessages = messages.slice(0, msgIndex);
    const userTurnIndex = baseMessages.filter((m) => m.role === "user" && m.id !== "welcome").length;
    handleCancelEditMessage();
    await handleSend(trimmed, { editUserTurnIndex: userTurnIndex, baseMessages });
  };

  const handleStopGeneration = useCallback(() => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    isSendingRef.current = false;
    setIsSending(false);
    announce("Response generation cancelled");
  }, [announce]);

  const handleToggleTouchMessage = useCallback((msgId) => {
    setActiveTouchMsgId((prev) => (prev === msgId ? "" : msgId));
  }, []);

  const handleSend = async (textToSend, options = {}) => {
    const trimmed = String(textToSend ?? input).trim();
    const hasCustomBase = Array.isArray(options.baseMessages);
    const baseMessages = hasCustomBase ? options.baseMessages : messages;
    const currentAttachments = hasCustomBase ? [] : attachments;
    if ((!trimmed && currentAttachments.length === 0) || isSendingRef.current || isSending) return;

    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    const controller = new AbortController();
    abortControllerRef.current = controller;

    isSendingRef.current = true;
    const wasNewConversation = !activeSessionIdRef.current && !sessionId;
    const targetSessionId = activeSessionIdRef.current || sessionId || generateSessionKey();
    activeSessionIdRef.current = targetSessionId;
    if (!sessionId) {
      setSessionId(targetSessionId);
    }

    const attachmentLabel =
      currentAttachments.length > 0
        ? `\n\n_Attached: ${currentAttachments.map((a) => a.name).join(", ")}_`
        : "";

    const tempUserId = `user-${Date.now()}`;
    const userMsg = {
      id: tempUserId,
      messageId: null,
      role: "user",
      content: `${trimmed || "Analyze attached file"}${attachmentLabel}`,
      createdAt: null,
      actions: [],
    };
    const streamMsgId = `bot-${Date.now() + 1}`;

    const nextHistory = [...baseMessages, userMsg]
      .filter((m) => m.id !== "welcome")
      .slice(-12)
      .map((m) => ({ role: m.role, content: m.content }));

    if (isListening) {
      voiceAbortRef.current = true;
      recognitionRef.current?.abort?.();
      setIsListening(false);
    }
    setMessages([...baseMessages, userMsg]);
    if (!hasCustomBase) {
      setInput("");
      setAttachments([]);
    }
    setIsSending(true);

    try {
      const result = await sendChatbotMessageStreaming(
        {
          message: trimmed,
          sessionId: targetSessionId,
          webSearch: isWebSearchActive,
          editUserTurnIndex:
            typeof options.editUserTurnIndex === "number" ? options.editUserTurnIndex : undefined,
          pageContext: {
            currentRoute: pathname,
            pageTitle: typeof document !== "undefined" ? document.title : "",
            campusId: Number(selectedCampus?.id ?? selectedCampus?.campusId ?? selectedCampusId) || undefined,
            campusName: selectedCampus?.name || selectedCampus?.campusName || undefined,
            academicYearId: Number(selectedAcademicYear?.id ?? selectedAcademicYear?.academicYearId ?? selectedAcademicYearId) || undefined,
            academicYearName: selectedAcademicYear?.name || selectedAcademicYear?.yearName || selectedAcademicYear?.label || undefined,
            boardId: Number(selectedBoard?.id ?? selectedBoard?.boardId) || undefined,
            boardName: selectedBoard?.name || selectedBoard?.boardName || undefined,
            screenSummary: captureActiveScreenSummary() || undefined,
          },
          history: nextHistory.slice(0, -1),
          attachments: currentAttachments,
        },
        storedRole,
        (partialText) => {
          setMessages((prev) => {
            const exists = prev.some((m) => m.id === streamMsgId);
            if (exists) {
              return prev.map((m) =>
                m.id === streamMsgId ? { ...m, content: partialText } : m
              );
            }
            return [
              ...prev,
              {
                id: streamMsgId,
                messageId: null,
                role: "assistant",
                content: partialText,
                createdAt: null,
                dataSourcesUsed: [],
                actions: [],
              },
            ];
          });
        },
        controller.signal
      );

      if (result?.aborted) {
        return;
      }

      const isValidServerSession =
        Boolean(result.sessionId) &&
        !result.isSyntheticSession &&
        !result.rateLimited &&
        !result.rejected &&
        !["offline-session", "rate-limited", "rejected", "cancelled"].includes(result.sessionId);

      if (isValidServerSession) {
        activeSessionIdRef.current = result.sessionId;
        setSessionId(result.sessionId);
        if (activeSessionStorageKey) {
          try {
            window.sessionStorage.setItem(activeSessionStorageKey, result.sessionId);
          } catch {
            // Ignore storage errors
          }
        }
        if (showSidebar || wasNewConversation) {
          fetchChatSessions(30).then(setSessions).catch(() => {});
        }
      } else if (wasNewConversation) {
        activeSessionIdRef.current = "";
        setSessionId("");
      }

      const finalBotMsg = {
        id: streamMsgId,
        messageId: result.assistantMessageId ?? null,
        role: "assistant",
        content: result.reply,
        createdAt: result.assistantCreatedAt ?? null,
        usedWebSearch: Boolean(result.usedWebSearch),
        citations: result.citations || [],
        dataSourcesUsed: result.dataSourcesUsed || [],
        actions: result.actions || [],
      };

      setMessages((prev) => {
        const withUserMeta = prev.map((m) =>
          m.id === tempUserId
            ? {
                ...m,
                messageId: result.userMessageId ?? m.messageId,
                createdAt: result.userCreatedAt ?? m.createdAt,
              }
            : m
        );
        const exists = withUserMeta.some((m) => m.id === streamMsgId);
        if (exists) {
          return withUserMeta.map((m) => (m.id === streamMsgId ? finalBotMsg : m));
        }
        return [...withUserMeta, finalBotMsg];
      });

      if (result.actions?.length) {
        executeActions(result.actions);
      }
      if (speakNextReplyRef.current && result.reply) {
        speakNextReplyRef.current = false;
        speakAssistantReply(result.reply);
      } else {
        setVoiceStatus("");
      }
    } finally {
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
      }
      isSendingRef.current = false;
      setIsSending(false);
    }
  };

  // IME-safe Enter-to-submit per modern-web-guidance
  const handleTextareaKeyDown = (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      if (e.nativeEvent?.isComposing || e.keyCode === 229) {
        return;
      }
      if (
        lastCompositionEndRef.current !== null &&
        Math.abs(e.timeStamp - lastCompositionEndRef.current) < 50
      ) {
        return;
      }
      handleSend();
    }
  };

  if (!isVisible) return null;

  const headerTitle = capabilities?.personaTitle || "CampusAI Copilot";
  const hasComposerContent = Boolean(input.trim()) || attachments.length > 0;
  const canSend = !isSending && hasComposerContent;
  const voicePromptActive = isListening && voiceMode === "prompt";
  const voiceAssistantActive = isVoiceSpeaking || (isListening && voiceMode === "assistant");

  return (
    <>
      <div className="cms-chatbot-sr-only" aria-live="polite">
        {liveAnnouncement}
      </div>

      {!isOpen && dockDropTarget && (
        <div
          className={`cms-chatbot-dock-dropzone is-${dockDropTarget}`}
          aria-hidden="true"
        >
          <span>Release to dock in Quick Bar</span>
        </div>
      )}

      {!isOpen && introPhase !== "idle" && (
        <button
          ref={fabRef}
          type="button"
          className={`cms-chatbot-fab is-transparent-stage ${
            introPhase === "walking"
              ? "is-intro-walking"
              : introPhase === "waving"
              ? "is-intro-waving"
              : "is-intro-docking"
          } tooltip-v-top tooltip-h-right`}
          onClick={handleOpen}
          aria-label="Open CampusAI Assistant"
        >
          <MiniCuteRobotIcon />
          <span className="cms-chatbot-fab-tooltip" role="tooltip" aria-hidden="true">
            <span className="cms-chatbot-fab-tooltip-dot" />
            <span>{introPhase === "waving" ? "Hi! 👋" : "CampusAI"}</span>
          </span>
        </button>
      )}

      {!isOpen && introPhase === "idle" && launcherState.mode === "docked" && (
        <button
          ref={fabRef}
          type="button"
          className={`cms-chatbot-quickbar-rail is-${launcherState.dockSide}`}
          style={{ top: `${getDockTopPx(launcherState.dockTopRatio)}px` }}
          onClick={handleUndockFromQuickBar}
          aria-label="Reveal CampusAI robot icon from Quick Bar"
        >
          <span className="cms-chatbot-quickbar-eyes" aria-hidden="true">
            <span />
            <span />
          </span>
        </button>
      )}

      {!isOpen && introPhase === "idle" && launcherState.mode === "floating" && (
        <div
          ref={fabRef}
          role="button"
          tabIndex={0}
          className={`cms-chatbot-fab is-transparent-stage ${
            isDraggingFab ? "is-dragging" : ""
          } ${popOutWave ? "is-intro-waving" : ""} tooltip-v-${fabTooltipAlign.vertical} tooltip-h-${fabTooltipAlign.horizontal}`}
          style={
            launcherState.floatingPos
              ? {
                  left: `${launcherState.floatingPos.left}px`,
                  top: `${launcherState.floatingPos.top}px`,
                  right: "auto",
                  bottom: "auto",
                  insetBlockEnd: "auto",
                  insetInlineEnd: "auto",
                }
              : undefined
          }
          onClick={() => {
            if (suppressFabClickRef.current) return;
            handleOpen();
          }}
          onMouseEnter={syncFabTooltipAlign}
          onFocus={syncFabTooltipAlign}
          onPointerDown={beginFabDrag}
          onPointerMove={handleFabPointerMove}
          onPointerUp={endFabDrag}
          onPointerCancel={endFabDrag}
          onLostPointerCapture={endFabDrag}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              handleOpen();
              return;
            }
            handleFabKeyDown(e);
          }}
          aria-label="Open CampusAI Assistant"
        >
          <MiniCuteRobotIcon />
          <button
            type="button"
            className="cms-chatbot-dock-toggle-btn"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={handleDockToSideBar}
            aria-label="Move CampusAI back to Quick Bar side panel"
            title="Move to Quick Bar"
          >
            {launcherState.dockSide === "left" ? (
              <PanelLeftClose size={13} aria-hidden="true" />
            ) : (
              <PanelRightClose size={13} aria-hidden="true" />
            )}
          </button>
          <span className="cms-chatbot-fab-tooltip" role="tooltip" aria-hidden="true">
            <span className="cms-chatbot-fab-tooltip-dot" />
            <span>{popOutWave ? "Hi! 👋" : "CampusAI"}</span>
          </span>
        </div>
      )}

      {isOpen && (
        <section
          className={`cms-chatbot-panel ${interactionMode ? "is-interacting" : ""} ${
            panelPhase === "opening" ? "is-opening" : panelPhase === "closing" ? "is-closing" : ""
          }`}
          style={{
            left: `${panelBounds.left}px`,
            top: `${panelBounds.top}px`,
            width: `${panelBounds.width}px`,
            height: `${panelBounds.height}px`,
          }}
          aria-labelledby="campus-ai-title"
          onKeyDown={handlePanelKeyDown}
        >
          {RESIZE_HANDLES.map(({ dir, label }) => (
            <div
              key={dir}
              role="presentation"
              aria-label={label}
              className={`cms-chatbot-resize cms-chatbot-resize-${dir}`}
              onPointerDown={(e) => beginResize(dir, e)}
              onPointerMove={handleResizePointerMove}
              onPointerUp={endGesture}
              onPointerCancel={endGesture}
              onLostPointerCapture={endGesture}
            />
          ))}

          <header className="cms-chatbot-header">
            <div className="cms-chatbot-header-left">
              <button
                type="button"
                className={`cms-chatbot-sidebar-toggle-btn ${showSidebar ? "is-open" : ""}`}
                aria-label={showSidebar ? "Hide previous conversations" : "Show previous conversations"}
                aria-expanded={showSidebar}
                title={showSidebar ? "Hide previous conversations" : "Previous conversations"}
                onClick={handleToggleSidebar}
              >
                <Menu size={16} aria-hidden="true" />
              </button>
              <h3 id="campus-ai-title" className="cms-chatbot-title">
                {headerTitle}
              </h3>
            </div>

            <div
              className={`cms-chatbot-header-drag-zone ${interactionMode === "drag" ? "is-dragging" : ""}`}
              onPointerDown={beginDrag}
              onPointerMove={handleDragPointerMove}
              onPointerUp={endGesture}
              onPointerCancel={endGesture}
              onLostPointerCapture={endGesture}
              onDoubleClick={handleResetBounds}
              title="Drag here to move • Double-click to reset position"
              aria-label="Drag empty header space to move window"
            />

            <div className="cms-chatbot-header-actions">
              <button
                type="button"
                className="cms-chatbot-win-btn is-close"
                onClick={handleClose}
                title="Close"
                aria-label="Close CampusAI"
              >
                <X size={15} aria-hidden="true" />
              </button>
            </div>
          </header>

          <div className={`cms-chatbot-body ${panelBounds.width < 540 ? "is-compact" : ""}`}>
            {showSidebar && panelBounds.width < 540 && (
              <div
                className="cms-chatbot-sidebar-backdrop"
                aria-hidden="true"
                onClick={() => setShowSidebar(false)}
              />
            )}

            <aside
              className={`cms-chatbot-sidebar ${showSidebar ? "is-open" : ""}`}
              aria-hidden={!showSidebar}
              aria-label="Conversation navigation"
            >
              <div className="cms-chatbot-sidebar-inner">
                <button
                  type="button"
                  className="cms-chatbot-new-chat-btn"
                  onClick={handleNewChat}
                  tabIndex={showSidebar ? 0 : -1}
                >
                  <Plus size={15} aria-hidden="true" />
                  <span>New Conversation</span>
                </button>

                <div className="cms-chatbot-sidebar-section-head">
                  <span>Previous Conversations</span>
                </div>

                {sharedSessionTitle && (
                  <div className="cms-chatbot-sidebar-toast" role="status">
                    <Check size={12} aria-hidden="true" />
                    <span>{sharedSessionTitle}</span>
                  </div>
                )}

                {loadingSessions && groupedSessions.length === 0 ? (
                  <div className="cms-chatbot-history-loading" role="status" aria-live="polite">
                    <Loader2 size={14} className="cms-chatbot-spinner" aria-hidden="true" />
                    <span>Loading...</span>
                  </div>
                ) : groupedSessions.length === 0 ? (
                  <div className="cms-chatbot-history-empty">
                    No saved conversations yet.
                  </div>
                ) : (
                  <div className="cms-chatbot-history-list">
                    {groupedSessions.map((group) => (
                      <div key={group.label} className="cms-chatbot-history-group">
                        <div className="cms-chatbot-history-group-label">{group.label}</div>
                        {group.items.map((s) => (
                          <div
                            key={s.sessionId}
                            className={`cms-chatbot-history-row ${s.sessionId === sessionId ? "is-active" : ""}`}
                          >
                            {renamingSessionId === s.sessionId ? (
                              <form
                                className="cms-chatbot-rename-form"
                                onSubmit={(e) => {
                                  e.preventDefault();
                                  handleSaveRenameSession(s);
                                }}
                              >
                                <input
                                  ref={renameInputRef}
                                  type="text"
                                  maxLength={160}
                                  className="cms-chatbot-rename-input"
                                  value={renameInput}
                                  onChange={(e) => {
                                    setRenameInput(e.target.value);
                                    if (renameError) setRenameError("");
                                  }}
                                  onKeyDown={(e) => {
                                    if (e.key === "Escape") {
                                      e.preventDefault();
                                      e.stopPropagation();
                                      handleCancelRenameSession();
                                    }
                                  }}
                                  aria-label="Rename conversation"
                                  disabled={isRenamingSession}
                                />
                                <button
                                  type="submit"
                                  className="cms-chatbot-rename-action is-save"
                                  title="Save title"
                                  aria-label="Save conversation title"
                                  disabled={isRenamingSession}
                                >
                                  <Check size={13} />
                                </button>
                                <button
                                  type="button"
                                  className="cms-chatbot-rename-action"
                                  onClick={handleCancelRenameSession}
                                  title="Cancel rename"
                                  aria-label="Cancel rename"
                                  disabled={isRenamingSession}
                                >
                                  <X size={13} />
                                </button>
                                {renameError && (
                                  <span className="cms-chatbot-rename-error" role="alert">
                                    {renameError}
                                  </span>
                                )}
                              </form>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  className="cms-chatbot-history-name-btn"
                                  onClick={() => handleSelectSession(s.sessionId)}
                                  tabIndex={showSidebar ? 0 : -1}
                                  title={
                                    s.lastMessageAt
                                      ? `${s.title} (${formatMessageTimestamp(s.lastMessageAt)})`
                                      : s.title
                                  }
                                >
                                  {s.isPinned && <Pin size={11} className="cms-chatbot-pin-dot" aria-label="Pinned" />}
                                  <span className="cms-chatbot-history-title">{s.title}</span>
                                </button>

                                <div className="cms-chatbot-session-menu-wrap">
                                  <button
                                    type="button"
                                    className="cms-chatbot-session-dots-btn"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setOpenSessionMenuId((prev) => (prev === s.sessionId ? "" : s.sessionId));
                                    }}
                                    aria-label={`Options for ${s.title}`}
                                    aria-expanded={openSessionMenuId === s.sessionId}
                                    tabIndex={showSidebar ? 0 : -1}
                                  >
                                    <MoreVertical size={14} />
                                  </button>

                                  {openSessionMenuId === s.sessionId && (
                                    <div className="cms-chatbot-session-menu" role="menu">
                                      <button
                                        type="button"
                                        role="menuitem"
                                        className="cms-chatbot-session-menu-item"
                                        onClick={() => handleStartRenameSession(s)}
                                      >
                                        <Pencil size={13} />
                                        <span>Rename</span>
                                      </button>
                                      <button
                                        type="button"
                                        role="menuitem"
                                        className="cms-chatbot-session-menu-item"
                                        onClick={() => handlePinSession(s)}
                                      >
                                        {s.isPinned ? <PinOff size={13} /> : <Pin size={13} />}
                                        <span>{s.isPinned ? "Unpin" : "Pin"}</span>
                                      </button>
                                      <button
                                        type="button"
                                        role="menuitem"
                                        className="cms-chatbot-session-menu-item"
                                        onClick={() => handleShareSession(s)}
                                      >
                                        <Share2 size={13} />
                                        <span>Share</span>
                                      </button>
                                      <button
                                        type="button"
                                        role="menuitem"
                                        className="cms-chatbot-session-menu-item is-danger"
                                        onClick={() => {
                                          setOpenSessionMenuId("");
                                          setDeleteConfirmTarget({ kind: "session", session: s });
                                        }}
                                      >
                                        <Trash2 size={13} />
                                        <span>Delete</span>
                                      </button>
                                    </div>
                                  )}
                                </div>
                              </>
                            )}
                          </div>
                        ))}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </aside>

            <div className="cms-chatbot-main">
              <div key={conversationAnimKey} className="cms-chatbot-messages cms-chatbot-conv-enter">
                {(() => {
                  let lastDateKey = "";
                  return messages.map((msg) => {
                    const isWelcomeMsg = msg.id === "welcome";
                    const dateKey = !isWelcomeMsg ? getLocalDateKey(msg.createdAt) : "";
                    const dateLabel =
                      dateKey && dateKey !== lastDateKey ? formatDateSeparatorLabel(msg.createdAt) : "";
                    if (dateKey) {
                      lastDateKey = dateKey;
                    }

                    return (
                      <React.Fragment key={msg.id}>
                        {dateLabel && (
                          <div
                            className="cms-chatbot-date-separator"
                            role="separator"
                            aria-label={dateLabel}
                          >
                            <span>{dateLabel}</span>
                          </div>
                        )}
                        <ChatMessageItem
                          msg={msg}
                          isWelcomeMsg={isWelcomeMsg}
                          isEditing={msg.role === "user" && editingMsgId === msg.id}
                          editingText={editingMsgId === msg.id ? editingText : ""}
                          setEditingText={setEditingText}
                          isCopied={copiedId === msg.id}
                          isShared={sharedId === `${msg.id}-share`}
                          isSpeakingThis={isVoiceSpeaking && speakingMsgId === msg.id}
                          isTouchActionsOpen={activeTouchMsgId === msg.id}
                          isSending={isSending}
                          confirmStates={confirmStates}
                          onToggleTouch={handleToggleTouchMessage}
                          onStartEdit={handleStartEditMessage}
                          onCancelEdit={handleCancelEditMessage}
                          onSaveEdit={handleSaveEditedMessage}
                          onCopy={handleCopyMessage}
                          onShare={handleShareMessage}
                          onSpeak={handleSpeakMessage}
                          onConfirmAction={handleConfirmAction}
                          onCancelAction={handleCancelAction}
                        />
                      </React.Fragment>
                    );
                  });
                })()}

                {isSending && !messages.some((m) => m.id?.startsWith("bot-") && m === messages[messages.length - 1]) && (
                  <div className="cms-chatbot-msg cms-chatbot-msg-assistant cms-chatbot-thinking-bubble" role="status" aria-live="polite">
                    <Loader2 size={16} className="cms-chatbot-spinner" aria-hidden="true" />
                    <span>Thinking...</span>
                  </div>
                )}
                <div ref={bottomRef} />
              </div>

                {voiceMode === "assistant" && (
                  <div className="cms-chatbot-jarvis-bar" role="status" aria-live="polite">
                    <div
                      className={`cms-chatbot-jarvis-orb ${isListening ? "is-listening" : ""} ${
                        isVoiceSpeaking ? "is-speaking" : ""
                      }`}
                      aria-hidden="true"
                    >
                      <span className="cms-chatbot-jarvis-ring" />
                      <span className="cms-chatbot-jarvis-core">
                        <AudioLines size={16} />
                      </span>
                    </div>
                    <div className="cms-chatbot-jarvis-meta">
                      <strong>CampusAI Voice</strong>
                      <span>
                        {isListening
                          ? "Listening to your voice..."
                          : isVoiceSpeaking
                            ? "Speaking response..."
                            : "Processing..."}
                      </span>
                    </div>
                    <button
                      type="button"
                      className="cms-chatbot-jarvis-stop"
                      onClick={handleToggleVoiceAssistant}
                      title="Stop Voice Assistant"
                      aria-label="Stop Voice Assistant"
                    >
                      <X size={14} />
                    </button>
                  </div>
                )}

                <form
                  className="cms-chatbot-composer-wrap"
                  onSubmit={(e) => {
                    e.preventDefault();
                    handleSend();
                  }}
                >
                  <input
                    ref={fileInputRef}
                    type="file"
                    multiple
                    accept=".txt,.md,.csv,.json,.log,.pdf,image/png,image/jpeg,image/webp"
                    style={{ display: "none" }}
                    onChange={handleFileChange}
                  />

                  {isWebSearchActive && (
                    <div className="cms-chatbot-websearch-pill" role="status">
                      <Globe size={13} />
                      <span>Web Search active</span>
                      <button
                        type="button"
                        className="cms-chatbot-attachment-remove"
                        onClick={() => setIsWebSearchActive(false)}
                        aria-label="Turn off Web Search"
                      >
                        <X size={12} />
                      </button>
                    </div>
                  )}

                  <div className="cms-chatbot-composer">
                    {attachments.length > 0 && (
                      <div className="cms-chatbot-attachments">
                        {attachments.map((att, idx) => (
                          <span key={`${att.name}-${idx}`} className="cms-chatbot-attachment-chip">
                            {att.contentType?.startsWith("image/") ? <ImageIcon size={12} /> : <FileText size={12} />}
                            <span className="cms-chatbot-attachment-name">{att.name}</span>
                            <button
                              type="button"
                              className="cms-chatbot-attachment-remove"
                              onClick={() => handleRemoveAttachment(idx)}
                              aria-label={`Remove ${att.name}`}
                            >
                              <X size={12} />
                            </button>
                          </span>
                        ))}
                      </div>
                    )}

                    <label htmlFor="campusai-composer-input" className="cms-chatbot-sr-only">
                      Message CampusAI
                    </label>
                    <textarea
                      id="campusai-composer-input"
                      ref={inputRef}
                      rows={1}
                      maxLength={4000}
                      className="cms-chatbot-textarea"
                      placeholder="Ask CampusAI anything..."
                      value={input}
                      onChange={(e) => setInput(e.target.value)}
                      onCompositionEnd={(e) => {
                        lastCompositionEndRef.current = e.timeStamp;
                      }}
                      onKeyDown={handleTextareaKeyDown}
                      disabled={isSending}
                    />

                    <div className="cms-chatbot-composer-bar">
                      <div className="cms-chatbot-composer-tools" ref={plusMenuRef}>
                        <button
                          type="button"
                          className={`cms-chatbot-tool-btn ${showPlusMenu ? "is-open" : ""}`}
                          onClick={() => setShowPlusMenu((v) => !v)}
                          disabled={isSending}
                          title="Add photos, files, or tools"
                          aria-label="Add attachments or tools"
                          aria-expanded={showPlusMenu}
                        >
                          <Plus size={17} />
                        </button>

                        {showPlusMenu && (
                          <div className="cms-chatbot-plus-menu" role="menu" aria-label="Attachment and search options">
                            <button
                              type="button"
                              role="menuitem"
                              className="cms-chatbot-plus-item"
                              disabled={attachments.length >= 5}
                              onClick={() => {
                                setShowPlusMenu(false);
                                fileInputRef.current?.click();
                              }}
                            >
                              <ImagePlus size={15} />
                              <span>Add Photos and Files</span>
                            </button>
                            <button
                              type="button"
                              role="menuitem"
                              className="cms-chatbot-plus-item"
                              onClick={() => {
                                setShowPlusMenu(false);
                                setIsWebSearchActive((v) => !v);
                                setTimeout(() => inputRef.current?.focus(), 40);
                              }}
                            >
                              <Globe size={15} />
                              <span>Web Search</span>
                            </button>
                          </div>
                        )}

                        {voiceStatus && <span className="cms-chatbot-voice-note">{voiceStatus}</span>}
                      </div>

                      <div className="cms-chatbot-composer-right">
                        <button
                          type="button"
                          className={`cms-chatbot-tool-btn ${voicePromptActive ? "is-listening" : ""}`}
                          onClick={handleToggleVoicePrompt}
                          disabled={isSending}
                          title={voicePromptActive ? "Stop voice prompt" : "Voice prompt"}
                          aria-label={voicePromptActive ? "Stop voice prompt" : "Voice prompt"}
                          aria-pressed={voicePromptActive}
                        >
                          <Mic size={16} />
                        </button>

                        {isSending ? (
                          <button
                            type="button"
                            className="cms-chatbot-stop-btn"
                            onClick={handleStopGeneration}
                            title="Stop generating"
                            aria-label="Stop generating"
                          >
                            <Square size={12} fill="currentColor" />
                          </button>
                        ) : voicePromptActive ? (
                          <button
                            type="button"
                            className="cms-chatbot-voice-btn is-active"
                            onClick={handleToggleVoicePrompt}
                            title="Stop voice prompt"
                            aria-label="Stop voice prompt"
                            aria-pressed="true"
                          >
                            <Square size={13} />
                          </button>
                        ) : voiceAssistantActive ? (
                          <button
                            type="button"
                            className="cms-chatbot-voice-btn is-active"
                            onClick={handleToggleVoiceAssistant}
                            title="Stop voice assistant"
                            aria-label="Stop voice assistant"
                            aria-pressed="true"
                          >
                            <Square size={13} />
                          </button>
                        ) : hasComposerContent ? (
                          <button
                            type="submit"
                            className="cms-chatbot-send-btn"
                            disabled={!canSend}
                            aria-label="Send message"
                            title="Send message"
                          >
                            <ArrowUp size={17} />
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="cms-chatbot-voice-btn"
                            onClick={handleToggleVoiceAssistant}
                            disabled={isSending}
                            title="Voice Assistant"
                            aria-label="Voice Assistant"
                            aria-pressed="false"
                          >
                            <AudioLines size={16} />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </form>
              </div>

            {deleteConfirmTarget && (
              <div
                className="cms-chatbot-dialog-backdrop"
                onClick={() => {
                  if (!isDeletingConfirm) setDeleteConfirmTarget(null);
                }}
              >
                <div
                  className="cms-chatbot-dialog"
                  role="alertdialog"
                  aria-modal="true"
                  aria-labelledby="cms-chatbot-delete-dialog-title"
                  aria-describedby="cms-chatbot-delete-dialog-desc"
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="cms-chatbot-dialog-head">
                    <span className="cms-chatbot-dialog-warn-icon" aria-hidden="true">
                      <AlertTriangle size={18} />
                    </span>
                    <div className="cms-chatbot-dialog-heading">
                      <h4 id="cms-chatbot-delete-dialog-title">Delete conversation?</h4>
                      <p id="cms-chatbot-delete-dialog-desc">
                        {`This will permanently delete "${deleteConfirmTarget.session?.title || "this conversation"}" and all of its messages.`}
                      </p>
                    </div>
                  </div>

                  <div className="cms-chatbot-dialog-actions">
                    <button
                      type="button"
                      className="cms-chatbot-dialog-cancel"
                      onClick={() => setDeleteConfirmTarget(null)}
                      disabled={isDeletingConfirm}
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      className="cms-chatbot-dialog-delete"
                      onClick={handleConfirmDelete}
                      disabled={isDeletingConfirm}
                    >
                      {isDeletingConfirm ? (
                        <>
                          <Loader2 size={14} className="animate-spin" />
                          <span>Deleting...</span>
                        </>
                      ) : (
                        <>
                          <Trash2 size={14} />
                          <span>Delete</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </section>
      )}
    </>
  );
}
