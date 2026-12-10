import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  AlertCircle,
  ArrowUp,
  Bot,
  Check,
  CheckCircle2,
  Compass,
  Copy,
  FileText,
  Filter,
  GripVertical,
  History,
  Image as ImageIcon,
  Loader2,
  Maximize2,
  Mic,
  Minimize2,
  Paperclip,
  Plus,
  ShieldCheck,
  Sparkles,
  Square,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { getAuthItem, getAuthToken, getAuthUser } from "@/modules/auth/authStorage.js";
import {
  executeConfirmedChatAction,
  fetchChatbotCapabilities,
  fetchChatHistory,
  fetchChatSessions,
  sendChatbotMessageStreaming,
} from "@/api/chatbotApi.js";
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
  return null;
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
  const [isOpen, setIsOpen] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [input, setInput] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [sessionId, setSessionId] = useState("");
  const [capabilities, setCapabilities] = useState(null);
  const [messages, setMessages] = useState([]);
  const [sessions, setSessions] = useState([]);
  const [loadingSessions, setLoadingSessions] = useState(false);
  const [confirmStates, setConfirmStates] = useState({});

  const [attachments, setAttachments] = useState([]);
  const [isListening, setIsListening] = useState(false);
  const [voiceStatus, setVoiceStatus] = useState("");
  const [copiedId, setCopiedId] = useState("");
  const [speakingId, setSpeakingId] = useState("");

  const [panelBounds, setPanelBounds] = useState(getDefaultPanelBounds);
  const [interactionMode, setInteractionMode] = useState(null);
  const [isExpanded, setIsExpanded] = useState(false);
  const [liveAnnouncement, setLiveAnnouncement] = useState("");

  const preExpandBoundsRef = useRef(null);
  const activeGestureRef = useRef(null);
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
    };
    window.addEventListener("resize", handleViewportResize);
    return () => window.removeEventListener("resize", handleViewportResize);
  }, []);

  useEffect(() => {
    if (isOpen) {
      setPanelBounds((prev) => clampPanelBounds(prev));
    } else {
      resetPanelBounds();
      recognitionRef.current?.stop?.();
      setIsListening(false);
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
        setSpeakingId("");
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
    setShowHistory(false);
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
    setInteractionMode(null);
    activeGestureRef.current = null;
    setIsOpen(true);
  }, [resetPanelBounds]);

  const handleClose = useCallback(() => {
    setIsOpen(false);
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

  const handleToggleExpand = () => {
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
  const handleFileChange = async (e) => {
    const files = Array.from(e.target.files || []);
    e.target.value = "";
    if (files.length === 0) return;

    const remaining = Math.max(0, 3 - attachments.length);
    const picked = files.slice(0, remaining);
    const parsed = await Promise.all(picked.map(readAttachmentFile));
    setAttachments((prev) => [...prev, ...parsed].slice(0, 3));
  };

  const handleRemoveAttachment = (idx) => {
    setAttachments((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleToggleVoice = () => {
    if (isListening) {
      recognitionRef.current?.stop?.();
      setIsListening(false);
      setVoiceStatus("");
      return;
    }

    const SpeechRecognition =
      typeof window !== "undefined" && (window.SpeechRecognition || window.webkitSpeechRecognition);
    if (!SpeechRecognition) {
      setVoiceStatus("Voice dictation is unavailable in this browser.");
      setTimeout(() => setVoiceStatus(""), 3000);
      return;
    }

    try {
      const recognition = new SpeechRecognition();
      recognition.lang = "en-IN";
      recognition.interimResults = true;
      recognition.continuous = false;
      const baseText = input.trim();

      recognition.onresult = (event) => {
        let transcript = "";
        for (let i = 0; i < event.results.length; i++) {
          transcript += event.results[i][0].transcript;
        }
        const combined = baseText ? `${baseText} ${transcript.trim()}` : transcript.trim();
        setInput(combined);
      };

      recognition.onerror = () => {
        setIsListening(false);
        setVoiceStatus("Microphone access denied or unavailable.");
        setTimeout(() => setVoiceStatus(""), 3000);
      };

      recognition.onend = () => {
        setIsListening(false);
        setVoiceStatus("");
        inputRef.current?.focus();
      };

      recognitionRef.current = recognition;
      setIsListening(true);
      setVoiceStatus("Listening...");
      recognition.start();
    } catch {
      setIsListening(false);
      setVoiceStatus("Could not start voice capture.");
      setTimeout(() => setVoiceStatus(""), 3000);
    }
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

  const handleSpeakMessage = (msgId, text) => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    if (speakingId === msgId) {
      window.speechSynthesis.cancel();
      setSpeakingId("");
      return;
    }
    window.speechSynthesis.cancel();
    const clean = String(text || "").replace(/[#*`|>_-]/g, " ");
    const utter = new SpeechSynthesisUtterance(clean);
    utter.onend = () => setSpeakingId("");
    utter.onerror = () => setSpeakingId("");
    setSpeakingId(msgId);
    window.speechSynthesis.speak(utter);
  };

  if (!isVisible) return null;

  const handleToggleHistory = async () => {
    const next = !showHistory;
    setShowHistory(next);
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
    setShowHistory(false);
  };

  const handleNewChat = () => {
    setSessionId("");
    setConfirmStates({});
    setAttachments([]);
    setShowHistory(false);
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
        [actionKey]: { status: "confirmed", message: "Completed successfully." },
      }));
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

  const handleSend = async (textToSend) => {
    const trimmed = String(textToSend ?? input).trim();
    const currentAttachments = attachments;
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

    const nextHistory = [...messages, userMsg]
      .filter((m) => m.id !== "welcome")
      .slice(-12)
      .map((m) => ({ role: m.role, content: m.content }));

    setMessages((prev) => [...prev, userMsg]);
    if (textToSend === undefined) {
      setInput("");
      setAttachments([]);
    }
    if (isListening) {
      recognitionRef.current?.stop?.();
      setIsListening(false);
    }
    setShowHistory(false);
    setIsSending(true);

    try {
      const result = await sendChatbotMessageStreaming(
        {
          message: trimmed,
          sessionId: sessionId || undefined,
          pageContext: {
            currentRoute: pathname,
            pageTitle: typeof document !== "undefined" ? document.title : "",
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
      }

      const finalBotMsg = {
        id: streamMsgId,
        role: "assistant",
        content: result.reply,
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
  const canSend = !isSending && (Boolean(input.trim()) || attachments.length > 0);

  return (
    <>
      <div className="cms-chatbot-sr-only" aria-live="polite">
        {liveAnnouncement}
      </div>

      {!isOpen && (
        <button
          ref={fabRef}
          type="button"
          className="cms-chatbot-fab"
          onClick={handleOpen}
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
          className={`cms-chatbot-panel ${interactionMode ? "is-interacting" : ""}`}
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

          <header
            className={`cms-chatbot-header ${interactionMode === "drag" ? "is-dragging" : ""}`}
            onPointerDown={(e) => beginDrag(e, false)}
            onPointerMove={handleDragPointerMove}
            onPointerUp={endGesture}
            onPointerCancel={endGesture}
            onLostPointerCapture={endGesture}
            onDoubleClick={handleResetBounds}
            title="Drag to move • Double-click to reset position and size"
          >
            <div className="cms-chatbot-header-info">
              <button
                type="button"
                className={`cms-chatbot-drag-handle ${interactionMode === "drag" ? "is-dragging" : ""}`}
                aria-label="Move CampusAI panel. Drag or use arrow keys to reposition."
                title="Drag or use arrow keys to move"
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
              <div className="cms-chatbot-avatar" aria-hidden="true">
                <Bot size={18} />
              </div>
              <div className="cms-chatbot-header-text">
                <h3 id="campus-ai-title" className="cms-chatbot-title">
                  {headerTitle}
                </h3>
                <span className="cms-chatbot-role-badge">
                  CampusAI • {portalBadge}
                </span>
              </div>
            </div>
            <div className="cms-chatbot-header-actions">
              <button
                type="button"
                className={`cms-chatbot-icon-btn ${showHistory ? "is-active" : ""}`}
                onClick={handleToggleHistory}
                title="Saved Conversations"
                aria-label="Saved Conversations"
                aria-expanded={showHistory}
              >
                <History size={15} />
              </button>
              <button
                type="button"
                className="cms-chatbot-icon-btn"
                onClick={handleNewChat}
                title="New Conversation"
                aria-label="New Conversation"
              >
                <Plus size={15} />
              </button>
              <button
                type="button"
                className="cms-chatbot-icon-btn"
                onClick={handleToggleExpand}
                title={isExpanded ? "Restore size" : "Expand panel"}
                aria-label={isExpanded ? "Restore size" : "Expand panel"}
              >
                {isExpanded ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
              </button>
              <button
                type="button"
                className="cms-chatbot-close-btn"
                onClick={handleClose}
                aria-label="Close CampusAI"
              >
                <X size={17} />
              </button>
            </div>
          </header>

          {showHistory && (
            <div className="cms-chatbot-history-drawer">
              <div className="cms-chatbot-history-head">
                <strong>Recent Conversations</strong>
                <span>{sessions.length}</span>
              </div>
              {loadingSessions ? (
                <div className="cms-chatbot-history-empty">
                  <Loader2 size={14} className="animate-spin" style={{ display: "inline" }} /> Loading history...
                </div>
              ) : sessions.length === 0 ? (
                <div className="cms-chatbot-history-empty">
                  No saved conversations yet. Start chatting to save history automatically.
                </div>
              ) : (
                <div className="cms-chatbot-history-list">
                  {sessions.map((s) => (
                    <button
                      key={s.sessionId}
                      type="button"
                      className={`cms-chatbot-history-item ${s.sessionId === sessionId ? "is-active" : ""}`}
                      onClick={() => handleSelectSession(s.sessionId)}
                    >
                      <span className="cms-chatbot-history-title">{s.title}</span>
                      <small>{s.messageCount} msgs</small>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="cms-chatbot-messages">
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`cms-chatbot-msg ${
                  msg.role === "user" ? "cms-chatbot-msg-user" : "cms-chatbot-msg-assistant"
                }`}
              >
                <div className="cms-chatbot-markdown">
                  <ReactMarkdown
                    remarkPlugins={[remarkGfm]}
                    urlTransform={sanitizeMarkdownUrl}
                    components={MARKDOWN_COMPONENTS}
                  >
                    {String(msg.content || "")}
                  </ReactMarkdown>
                </div>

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
                      onClick={() => handleSpeakMessage(msg.id, msg.content)}
                      title={speakingId === msg.id ? "Stop reading" : "Read aloud"}
                      aria-label={speakingId === msg.id ? "Stop reading" : "Read aloud"}
                    >
                      {speakingId === msg.id ? <VolumeX size={12} /> : <Volume2 size={12} />}
                      <span>{speakingId === msg.id ? "Stop" : "Listen"}</span>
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
                <div className="cms-chatbot-composer-tools">
                  <button
                    type="button"
                    className="cms-chatbot-tool-btn"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={isSending || attachments.length >= 3}
                    title="Attach file or image (max 3)"
                    aria-label="Attach file or image"
                  >
                    <Paperclip size={16} />
                  </button>
                  <button
                    type="button"
                    className={`cms-chatbot-tool-btn ${isListening ? "is-listening" : ""}`}
                    onClick={handleToggleVoice}
                    disabled={isSending}
                    title={isListening ? "Stop voice input" : "Voice input"}
                    aria-label={isListening ? "Stop voice input" : "Voice input"}
                    aria-pressed={isListening}
                  >
                    {isListening ? <Square size={14} /> : <Mic size={16} />}
                  </button>
                  {voiceStatus && <span className="cms-chatbot-voice-note">{voiceStatus}</span>}
                </div>

                <button
                  type="submit"
                  className="cms-chatbot-send-btn"
                  disabled={!canSend}
                  aria-label="Send message"
                  title="Send message"
                >
                  <ArrowUp size={17} />
                </button>
              </div>
            </div>
          </form>
        </section>
      )}
    </>
  );
}
