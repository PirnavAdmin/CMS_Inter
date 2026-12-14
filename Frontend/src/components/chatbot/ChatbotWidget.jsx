import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  AlertCircle,
  ArrowUp,
  AudioLines,
  Check,
  CheckCircle2,
  Compass,
  Copy,
  FileText,
  Filter,
  Globe,
  GripVertical,
  Image as ImageIcon,
  ImagePlus,
  Loader2,
  MessageSquare,
  Mic,
  MoreVertical,
  Paperclip,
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
import {
  deleteChatSession,
  executeConfirmedChatAction,
  fetchChatbotCapabilities,
  fetchChatHistory,
  fetchChatSessions,
  pinChatSession,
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

function clampFabPosition(pos, size = { width: 140, height: 46 }) {
  if (!pos || typeof pos.left !== "number" || typeof pos.top !== "number") return null;
  const { vw, vh } = getViewportSize();
  const margin = vw <= 640 ? 8 : 12;
  const maxLeft = Math.max(margin, vw - (size.width || 140) - margin);
  const maxTop = Math.max(margin, vh - (size.height || 46) - margin);
  return {
    left: Math.max(margin, Math.min(Math.round(pos.left), maxLeft)),
    top: Math.max(margin, Math.min(Math.round(pos.top), maxTop)),
  };
}

function loadSavedFabPosition() {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(FAB_POS_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return clampFabPosition(parsed);
  } catch {
    return null;
  }
}

function saveFabPosition(pos) {
  if (typeof window === "undefined") return;
  try {
    if (!pos) {
      window.sessionStorage.removeItem(FAB_POS_STORAGE_KEY);
    } else {
      window.sessionStorage.setItem(FAB_POS_STORAGE_KEY, JSON.stringify(pos));
    }
  } catch {
    // Ignore storage write errors
  }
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

    const clone = root.cloneNode(true);
    clone.querySelectorAll?.(".cms-chatbot-panel, .cms-chatbot-fab, script, style, svg").forEach((el) => el.remove());

    const lines = [];
    clone.querySelectorAll?.("h1, h2, h3, [class*='stat'], [class*='kpi'], [class*='metric'], [class*='card-title']").forEach((el) => {
      const txt = (el.textContent || "").replace(/\s+/g, " ").trim();
      if (txt && txt.length >= 2 && txt.length <= 180) lines.push(txt);
    });

    clone.querySelectorAll?.("table tr").forEach((tr, idx) => {
      if (idx > 14) return;
      const cells = Array.from(tr.querySelectorAll("th, td"))
        .map((c) => (c.textContent || "").replace(/\s+/g, " ").trim())
        .filter(Boolean);
      if (cells.length > 0) lines.push(cells.join(" | "));
    });

    if (lines.length < 3) {
      const fallbackText = (clone.textContent || "").replace(/\s+/g, " ").trim();
      if (fallbackText) lines.push(fallbackText.slice(0, 1800));
    }

    const joined = Array.from(new Set(lines)).join("\n");
    return joined.length > 2800 ? joined.slice(0, 2800) : joined;
  } catch {
    return "";
  }
}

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
  const [showSidebar, setShowSidebar] = useState(false);
  const [isMinimized, setIsMinimized] = useState(false);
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
  const [confirmDeleteSessionId, setConfirmDeleteSessionId] = useState("");
  const [editingMsgId, setEditingMsgId] = useState("");
  const [editingText, setEditingText] = useState("");
  const [isListening, setIsListening] = useState(false);
  const [voiceMode, setVoiceMode] = useState(null); // null | "prompt" | "assistant"
  const [isVoiceSpeaking, setIsVoiceSpeaking] = useState(false);
  const [voiceStatus, setVoiceStatus] = useState("");
  const [copiedId, setCopiedId] = useState("");
  const [sharedId, setSharedId] = useState("");
  const [speakingMsgId, setSpeakingMsgId] = useState("");

  const [panelBounds, setPanelBounds] = useState(getDefaultPanelBounds);
  const [fabPosition, setFabPosition] = useState(loadSavedFabPosition);
  const [isDraggingFab, setIsDraggingFab] = useState(false);
  const [interactionMode, setInteractionMode] = useState(null);
  const [isExpanded, setIsExpanded] = useState(false);
  const [liveAnnouncement, setLiveAnnouncement] = useState("");

  const preExpandBoundsRef = useRef(null);
  const activeGestureRef = useRef(null);
  const fabGestureRef = useRef(null);
  const suppressFabClickRef = useRef(false);
  const suppressGripClickRef = useRef(false);
  const speakNextReplyRef = useRef(false);
  const voiceAbortRef = useRef(false);
  const voiceAssistantKeepAliveRef = useRef(false);
  const plusMenuRef = useRef(null);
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

  const isVisible = useMemo(() => {
    if (!token) return false;
    if (PUBLIC_PATHS.has(pathname) || pathname.startsWith("/portal/")) return false;
    return true;
  }, [token, pathname]);

  const announce = useCallback((text) => {
    setLiveAnnouncement(text);
    setTimeout(() => setLiveAnnouncement(""), 1200);
  }, []);

  const resetPanelBounds = useCallback(() => {
    preExpandBoundsRef.current = null;
    setIsExpanded(false);
    setPanelBounds(getDefaultPanelBounds());
    clearLegacySavedBounds();
  }, []);

  useEffect(() => {
    clearLegacySavedBounds();
    const handleViewportResize = () => {
      setPanelBounds((prev) => clampPanelBounds(prev));
      setFabPosition((prev) => {
        if (!prev) return null;
        const rect = fabRef.current?.getBoundingClientRect();
        const clamped = clampFabPosition(prev, rect ? { width: rect.width, height: rect.height } : undefined);
        saveFabPosition(clamped);
        return clamped;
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
      setIsMinimized(false);
      setShowSidebar(false);
      speakNextReplyRef.current = false;
      recognitionRef.current?.stop?.();
      setIsListening(false);
      setVoiceMode(null);
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
        setIsVoiceSpeaking(false);
      }
    }
  }, [isOpen, resetPanelBounds]);

  useEffect(() => {
    setCapabilities(null);
    setMessages([]);
    setSessionId("");
    setSessions([]);
    setConfirmStates({});
    setAttachments([]);
    setShowSidebar(false);
    setIsMinimized(false);
  }, [token, storedRole]);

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
    resetPanelBounds();
    setIsMinimized(false);
    setShowSidebar(false);
    setInteractionMode(null);
    activeGestureRef.current = null;
    setIsOpen(true);
  }, [resetPanelBounds]);

  const handleClose = useCallback(() => {
    setIsOpen(false);
    setIsMinimized(false);
    setShowSidebar(false);
    setInteractionMode(null);
    activeGestureRef.current = null;
    resetPanelBounds();
    setTimeout(() => fabRef.current?.focus(), 30);
  }, [resetPanelBounds]);

  const handlePanelKeyDown = (e) => {
    if (e.key === "Escape") {
      e.stopPropagation();
      handleClose();
    }
  };

  // ---------- Draggable Floating CampusAI Pill ----------
  const beginFabDrag = (event) => {
    if (event.button !== 0) return;
    const rect = event.currentTarget.getBoundingClientRect();
    fabGestureRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      startLeft: rect.left,
      startTop: rect.top,
      width: rect.width,
      height: rect.height,
      moved: false,
    };
    event.currentTarget.setPointerCapture?.(event.pointerId);
  };

  const handleFabPointerMove = (event) => {
    const g = fabGestureRef.current;
    if (!g || g.pointerId !== event.pointerId) return;
    const dx = event.clientX - g.startX;
    const dy = event.clientY - g.startY;
    if (!g.moved && Math.hypot(dx, dy) < 5) return;

    if (!g.moved) {
      g.moved = true;
      setIsDraggingFab(true);
    }

    const clamped = clampFabPosition(
      { left: g.startLeft + dx, top: g.startTop + dy },
      { width: g.width, height: g.height }
    );
    setFabPosition(clamped);
  };

  const endFabDrag = (event) => {
    const g = fabGestureRef.current;
    if (!g) return;
    if (event?.pointerId !== undefined && g.pointerId !== event.pointerId) return;
    const wasMoved = g.moved;
    fabGestureRef.current = null;
    setIsDraggingFab(false);

    if (wasMoved) {
      suppressFabClickRef.current = true;
      setTimeout(() => {
        suppressFabClickRef.current = false;
      }, 120);
      setFabPosition((prev) => {
        saveFabPosition(prev);
        return prev;
      });
      announce("CampusAI button moved");
    }
  };

  const handleFabKeyDown = (e) => {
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
    setFabPosition(next);
    saveFabPosition(next);
  };

  // ---------- Pointer Dragging ----------
  const beginDrag = (event, allowAnyHeaderChild = false) => {
    if (event.button !== 0) return;
    if (!allowAnyHeaderChild) {
      const interactiveChild = event.target.closest("button, input, select, textarea, a");
      if (interactiveChild && !interactiveChild.classList.contains("cms-chatbot-drag-handle")) {
        return;
      }
    }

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
      setIsExpanded(false);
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

    if (wasDrag) {
      suppressGripClickRef.current = true;
      setTimeout(() => {
        suppressGripClickRef.current = false;
      }, 100);
    }

    if (wasDrag || wasResize) {
      announce(wasDrag ? "CampusAI moved" : "CampusAI resized");
    }
  };

  const handleGripKeyDown = (e) => {
    const step = e.shiftKey ? 30 : 15;
    let dx = 0;
    let dy = 0;
    if (e.key === "ArrowLeft") dx = -step;
    else if (e.key === "ArrowRight") dx = step;
    else if (e.key === "ArrowUp") dy = -step;
    else if (e.key === "ArrowDown") dy = step;
    else return;

    e.preventDefault();
    e.stopPropagation();
    setIsExpanded(false);
    setPanelBounds((prev) =>
      clampPanelBounds({
        ...prev,
        left: prev.left + dx,
        top: prev.top + dy,
      })
    );
    const dirLabel = dx < 0 ? "left" : dx > 0 ? "right" : dy < 0 ? "up" : "down";
    announce(`CampusAI moved ${dirLabel}`);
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
    setIsExpanded(false);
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

  const handleToggleMinimize = () => {
    setIsMinimized((prev) => {
      const next = !prev;
      if (next) setShowSidebar(false);
      announce(next ? "CampusAI minimized" : "CampusAI restored");
      return next;
    });
  };

  const handleToggleExpand = () => {
    if (isMinimized) {
      setIsMinimized(false);
    }
    if (!isExpanded) {
      preExpandBoundsRef.current = latestBoundsRef.current;
      const { vw, vh } = getViewportSize();
      const expanded = clampPanelBounds({
        left: Math.max(12, Math.round((vw - Math.min(760, vw - 24)) / 2)),
        top: 12,
        width: Math.min(760, vw - 24),
        height: vh - 24,
      });
      setPanelBounds(expanded);
      setIsExpanded(true);
      announce("CampusAI expanded");
    } else {
      const restored = clampPanelBounds(preExpandBoundsRef.current || getDefaultPanelBounds());
      setPanelBounds(restored);
      setIsExpanded(false);
      announce("CampusAI restored");
    }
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
        setConfirmDeleteSessionId("");
      }
    };
    window.addEventListener("pointerdown", handleOutside);
    return () => window.removeEventListener("pointerdown", handleOutside);
  }, [showPlusMenu, openSessionMenuId]);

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
      const list = await fetchChatSessions(20);
      setSessions(list);
    } catch {
      // Ignore pin errors
    }
  };

  const handleShareSession = async (s) => {
    setOpenSessionMenuId("");
    const text = `CampusAI Conversation: ${s.title || "Conversation"}`;
    try {
      if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
        await navigator.share({ title: s.title || "Conversation", text });
      } else {
        await navigator.clipboard?.writeText(text);
      }
    } catch {
      // Ignore share cancellation
    }
  };

  const handleDeleteSession = async (targetSessionId) => {
    setConfirmDeleteSessionId("");
    setOpenSessionMenuId("");
    try {
      await deleteChatSession(targetSessionId);
      setSessions((prev) => prev.filter((item) => item.sessionId !== targetSessionId));
      if (sessionId === targetSessionId) {
        handleNewChat();
      }
    } catch {
      // Ignore delete errors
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

  const handleCopyMessage = async (msgId, text) => {
    try {
      await navigator.clipboard?.writeText(String(text || ""));
      setCopiedId(msgId);
      setTimeout(() => setCopiedId(""), 1600);
    } catch {
      // Ignore clipboard failures
    }
  };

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

  if (!isVisible) return null;

  const handleToggleSidebar = async () => {
    if (suppressGripClickRef.current) return;
    const next = !showSidebar;
    if (next && isMinimized) setIsMinimized(false);
    setShowSidebar(next);
    if (next) {
      setLoadingSessions(true);
      try {
        const list = await fetchChatSessions(15);
        setSessions(list);
      } finally {
        setLoadingSessions(false);
      }
    }
  };

  const handleSelectSession = async (targetSessionId) => {
    const loaded = await fetchChatHistory(targetSessionId);
    if (!loaded) return;
    handleCancelEditMessage();
    setSessionId(loaded.sessionId);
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
    if (latestBoundsRef.current.width < 500) {
      setShowSidebar(false);
    }
  };

  const handleNewChat = () => {
    handleCancelEditMessage();
    setSessionId("");
    setConfirmStates({});
    setAttachments([]);
    stopSpeakingVoice();
    if (latestBoundsRef.current.width < 500) {
      setShowSidebar(false);
    }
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

  const handleSend = async (textToSend, options = {}) => {
    const trimmed = String(textToSend ?? input).trim();
    const hasCustomBase = Array.isArray(options.baseMessages);
    const baseMessages = hasCustomBase ? options.baseMessages : messages;
    const currentAttachments = hasCustomBase ? [] : attachments;
    if ((!trimmed && currentAttachments.length === 0) || isSending) return;

    const attachmentLabel =
      currentAttachments.length > 0
        ? `\n\n_Attached: ${currentAttachments.map((a) => a.name).join(", ")}_`
        : "";

    const userMsg = {
      id: `user-${Date.now()}`,
      role: "user",
      content: `${trimmed || "Analyze attached file"}${attachmentLabel}`,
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
          sessionId: sessionId || undefined,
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
                role: "assistant",
                content: partialText,
                dataSourcesUsed: [],
                actions: [],
              },
            ];
          });
        }
      );

      if (result.sessionId && !result.rateLimited) {
        setSessionId(result.sessionId);
        if (showSidebar) {
          fetchChatSessions(20).then(setSessions).catch(() => {});
        }
      }

      const finalBotMsg = {
        id: streamMsgId,
        role: "assistant",
        content: result.reply,
        usedWebSearch: Boolean(result.usedWebSearch),
        citations: result.citations || [],
        dataSourcesUsed: result.dataSourcesUsed || [],
        actions: result.actions || [],
      };

      setMessages((prev) => {
        const exists = prev.some((m) => m.id === streamMsgId);
        if (exists) {
          return prev.map((m) => (m.id === streamMsgId ? finalBotMsg : m));
        }
        return [...prev, finalBotMsg];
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

  const headerTitle = capabilities?.personaTitle || "CampusAI Copilot";
  const portalBadge = capabilities?.role || storedRole || "Campus Portal";
  const hasComposerContent = Boolean(input.trim()) || attachments.length > 0;
  const canSend = !isSending && hasComposerContent;
  const voicePromptActive = isListening && voiceMode === "prompt";
  const voiceAssistantActive = isVoiceSpeaking || (isListening && voiceMode === "assistant");

  return (
    <>
      <div className="cms-chatbot-sr-only" aria-live="polite">
        {liveAnnouncement}
      </div>

      {!isOpen && (
        <button
          ref={fabRef}
          type="button"
          className={`cms-chatbot-fab ${isDraggingFab ? "is-dragging" : ""}`}
          style={
            fabPosition
              ? {
                  left: `${fabPosition.left}px`,
                  top: `${fabPosition.top}px`,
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
          onPointerDown={beginFabDrag}
          onPointerMove={handleFabPointerMove}
          onPointerUp={endFabDrag}
          onPointerCancel={endFabDrag}
          onLostPointerCapture={endFabDrag}
          onKeyDown={handleFabKeyDown}
          title="Click to open CampusAI • Drag to move"
          aria-label="Open CampusAI Assistant"
        >
          <span className="cms-chatbot-fab-badge" aria-hidden="true">
            <Sparkles size={14} />
          </span>
          <span>CampusAI</span>
        </button>
      )}

      {isOpen && (
        <section
          className={`cms-chatbot-panel ${interactionMode ? "is-interacting" : ""} ${
            isMinimized ? "is-minimized" : ""
          }`}
          style={{
            left: `${panelBounds.left}px`,
            top: `${panelBounds.top}px`,
            width: `${panelBounds.width}px`,
            height: isMinimized ? "auto" : `${panelBounds.height}px`,
          }}
          aria-labelledby="campus-ai-title"
          onKeyDown={handlePanelKeyDown}
        >
          {!isMinimized &&
            RESIZE_HANDLES.map(({ dir, label }) => (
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

          <header
            className={`cms-chatbot-header ${interactionMode === "drag" ? "is-dragging" : ""}`}
            onPointerDown={(e) => beginDrag(e, false)}
            onPointerMove={handleDragPointerMove}
            onPointerUp={endGesture}
            onPointerCancel={endGesture}
            onLostPointerCapture={endGesture}
            onDoubleClick={handleResetBounds}
            title="Drag header to move • Double-click to reset position and size"
          >
            <div className="cms-chatbot-header-info">
              <button
                type="button"
                className={`cms-chatbot-drag-handle ${interactionMode === "drag" ? "is-dragging" : ""} ${
                  showSidebar ? "is-open" : ""
                }`}
                aria-label="Toggle conversations sidebar or drag to move"
                aria-expanded={showSidebar}
                title="Click for conversations • Drag to move"
                onClick={(e) => {
                  e.stopPropagation();
                  handleToggleSidebar();
                }}
                onKeyDown={handleGripKeyDown}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  beginDrag(e, true);
                }}
                onPointerMove={handleDragPointerMove}
                onPointerUp={endGesture}
                onPointerCancel={endGesture}
                onLostPointerCapture={endGesture}
              >
                <GripVertical size={15} />
              </button>
              <div className="cms-chatbot-header-text">
                <h3 id="campus-ai-title" className="cms-chatbot-title">
                  {headerTitle}
                </h3>
              </div>
            </div>

            <div
              className="cms-chatbot-header-actions"
              onPointerDown={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                className={`cms-chatbot-win-btn ${isMinimized ? "is-active" : ""}`}
                onClick={handleToggleMinimize}
                title={isMinimized ? "Restore panel" : "Minimize"}
                aria-label={isMinimized ? "Restore panel" : "Minimize"}
                aria-pressed={isMinimized}
              >
                <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
                  <path
                    d="M2.5 7H11.5"
                    stroke="currentColor"
                    strokeWidth="1.45"
                    strokeLinecap="round"
                  />
                </svg>
              </button>
              <button
                type="button"
                className="cms-chatbot-win-btn"
                onClick={handleToggleExpand}
                title={isExpanded ? "Restore down" : "Maximize"}
                aria-label={isExpanded ? "Restore down" : "Maximize"}
              >
                {isExpanded ? (
                  <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
                    <path
                      d="M4.5 4.25V2.75C4.5 2.34 4.84 2 5.25 2H11.25C11.66 2 12 2.34 12 2.75V8.75C12 9.16 11.66 9.5 11.25 9.5H9.75"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.3"
                      strokeLinecap="round"
                    />
                    <rect
                      x="2"
                      y="4.5"
                      width="7.75"
                      height="7.75"
                      rx="1.1"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.3"
                    />
                  </svg>
                ) : (
                  <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
                    <rect
                      x="2.75"
                      y="2.75"
                      width="8.5"
                      height="8.5"
                      rx="1.2"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.35"
                    />
                  </svg>
                )}
              </button>
              <button
                type="button"
                className="cms-chatbot-win-btn is-close"
                onClick={handleClose}
                title="Close"
                aria-label="Close CampusAI"
              >
                <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
                  <path
                    d="M3 3L11 11M11 3L3 11"
                    stroke="currentColor"
                    strokeWidth="1.45"
                    strokeLinecap="round"
                  />
                </svg>
              </button>
            </div>
          </header>

          {!isMinimized && (
            <div className={`cms-chatbot-body ${panelBounds.width < 500 ? "is-compact" : ""}`}>
              {showSidebar && panelBounds.width < 500 && (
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
                    <Plus size={15} />
                    <span>New Conversations</span>
                  </button>

                  <div className="cms-chatbot-sidebar-section-head">
                    <span>Fast Conversations</span>
                  </div>

                  {loadingSessions ? (
                    <div className="cms-chatbot-history-empty">
                      <Loader2 size={14} className="animate-spin" style={{ display: "inline" }} /> Loading...
                    </div>
                  ) : sessions.length === 0 ? (
                    <div className="cms-chatbot-history-empty">
                      No saved conversations yet.
                    </div>
                  ) : (
                    <div className="cms-chatbot-history-list">
                      {sessions.map((s) => (
                        <div
                          key={s.sessionId}
                          className={`cms-chatbot-history-row ${s.sessionId === sessionId ? "is-active" : ""}`}
                        >
                          <button
                            type="button"
                            className="cms-chatbot-history-name-btn"
                            onClick={() => handleSelectSession(s.sessionId)}
                            tabIndex={showSidebar ? 0 : -1}
                            title={s.title}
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
                                setConfirmDeleteSessionId("");
                                setOpenSessionMenuId((prev) => (prev === s.sessionId ? "" : s.sessionId));
                              }}
                              aria-label={`Options for ${s.title}`}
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
                                {confirmDeleteSessionId === s.sessionId ? (
                                  <div className="cms-chatbot-delete-confirm">
                                    <span>Delete?</span>
                                    <button
                                      type="button"
                                      className="is-danger"
                                      onClick={() => handleDeleteSession(s.sessionId)}
                                    >
                                      Yes
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteSessionId("")}
                                    >
                                      No
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    role="menuitem"
                                    className="cms-chatbot-session-menu-item is-danger"
                                    onClick={() => setConfirmDeleteSessionId(s.sessionId)}
                                  >
                                    <Trash2 size={13} />
                                    <span>Delete</span>
                                  </button>
                                )}
                              </div>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </aside>

              <div className="cms-chatbot-main">
                <div className="cms-chatbot-messages">
                  {messages.map((msg) => (
                    <div
                      key={msg.id}
                      className={`cms-chatbot-msg ${
                        msg.role === "user" ? "cms-chatbot-msg-user" : "cms-chatbot-msg-assistant"
                      }`}
                    >
                      {msg.role === "user" && editingMsgId === msg.id ? (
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
                                handleSaveEditedMessage(msg);
                              } else if (e.key === "Escape") {
                                e.preventDefault();
                                handleCancelEditMessage();
                              }
                            }}
                            aria-label="Edit previous message"
                          />
                          <div className="cms-chatbot-edit-actions">
                            <button
                              type="button"
                              className="cms-chatbot-edit-cancel-btn"
                              onClick={handleCancelEditMessage}
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              className="cms-chatbot-edit-save-btn"
                              disabled={!editingText.trim() || isSending}
                              onClick={() => handleSaveEditedMessage(msg)}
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
                                      onClick={() => handleConfirmAction(actionKey, p)}
                                    >
                                      Confirm
                                    </button>
                                    <button
                                      type="button"
                                      className="cms-chatbot-cancel-btn"
                                      onClick={() => handleCancelAction(actionKey)}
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
                                  <div className="cms-chatbot-confirm-status is-muted">
                                    {state.message}
                                  </div>
                                )}
                              </div>
                            );
                          }
                          return renderActionBadge(act, idx);
                        })}

                      {msg.role === "user" && editingMsgId !== msg.id && (
                        <div className="cms-chatbot-msg-user-footer">
                          <button
                            type="button"
                            className="cms-chatbot-edit-btn"
                            disabled={isSending}
                            onClick={() => handleStartEditMessage(msg)}
                            title="Edit message"
                            aria-label="Edit message"
                          >
                            <Pencil size={11} />
                            <span>Edit</span>
                          </button>
                        </div>
                      )}

                      {msg.role === "assistant" && msg.id !== "welcome" && (
                        <div className="cms-chatbot-msg-footer">
                          <button
                            type="button"
                            className="cms-chatbot-msg-action-btn"
                            onClick={() => handleCopyMessage(msg.id, msg.content)}
                            title="Copy response"
                            aria-label="Copy response"
                          >
                            {copiedId === msg.id ? <Check size={12} /> : <Copy size={12} />}
                            <span>{copiedId === msg.id ? "Copied" : "Copy"}</span>
                          </button>
                          <button
                            type="button"
                            className="cms-chatbot-msg-action-btn"
                            onClick={() => handleShareMessage(msg.id, msg.content)}
                            title="Share response"
                            aria-label="Share response"
                          >
                            {sharedId === msg.id ? <Check size={12} /> : <Share2 size={12} />}
                            <span>{sharedId === msg.id ? "Shared" : "Share"}</span>
                          </button>
                          <button
                            type="button"
                            className="cms-chatbot-msg-action-btn"
                            onClick={() => handleSpeakMessage(msg.id, msg.content)}
                            title={isVoiceSpeaking && speakingMsgId === msg.id ? "Stop voice" : "Read response aloud"}
                            aria-label={isVoiceSpeaking && speakingMsgId === msg.id ? "Stop voice" : "Read response aloud"}
                          >
                            {isVoiceSpeaking && speakingMsgId === msg.id ? <VolumeX size={12} /> : <Volume2 size={12} />}
                            <span>{isVoiceSpeaking && speakingMsgId === msg.id ? "Stop" : "Voice"}</span>
                          </button>
                        </div>
                      )}
                    </div>
                  ))}

                  {isSending && !messages.some((m) => m.id?.startsWith("bot-") && m === messages[messages.length - 1]) && (
                    <div className="cms-chatbot-msg cms-chatbot-msg-assistant">
                      <Loader2 size={16} className="animate-spin" style={{ display: "inline" }} />{" "}
                      Thinking...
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

                        {voicePromptActive ? (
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
            </div>
          )}
        </section>
      )}
    </>
  );
}
