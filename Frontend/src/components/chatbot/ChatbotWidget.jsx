import React, { useEffect, useMemo, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { Bot, Compass, Loader2, Send, Sparkles, X } from "lucide-react";
import { getAuthItem, getAuthToken, getAuthUser } from "@/modules/auth/authStorage.js";
import { fetchChatbotCapabilities, sendChatbotMessage } from "@/api/chatbotApi.js";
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

function renderFormattedText(text) {
  const parts = String(text || "").split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, idx) => {
    if (part.startsWith("**") && part.endsWith("**")) {
      return <strong key={idx}>{part.slice(2, -2)}</strong>;
    }
    if (part.startsWith("`") && part.endsWith("`")) {
      return (
        <code
          key={idx}
          style={{
            padding: "1px 5px",
            borderRadius: 4,
            background: "rgba(148, 163, 184, 0.2)",
            fontSize: "0.9em",
          }}
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

export default function ChatbotWidget() {
  const { pathname } = useLocation();
  const { executeActions } = useChatActions();
  const [isOpen, setIsOpen] = useState(false);
  const [input, setInput] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [sessionId, setSessionId] = useState("");
  const [capabilities, setCapabilities] = useState(null);
  const [messages, setMessages] = useState([]);
  const bottomRef = useRef(null);

  const token = getAuthToken();
  const authUser = getAuthUser();
  const storedRole = getAuthItem("role") || authUser?.role || "";

  const isVisible = useMemo(() => {
    if (!token) return false;
    if (PUBLIC_PATHS.has(pathname) || pathname.startsWith("/portal/")) return false;
    return true;
  }, [token, pathname]);

  useEffect(() => {
    setCapabilities(null);
    setMessages([]);
    setSessionId("");
  }, [token, storedRole]);

  useEffect(() => {
    if (!isVisible || !isOpen || capabilities) return;
    let active = true;
    fetchChatbotCapabilities(storedRole).then((caps) => {
      if (!active) return;
      setCapabilities(caps);
      setMessages([
        {
          id: "welcome",
          role: "assistant",
          content: caps.welcomeMessage,
          actions: [],
        },
      ]);
    });
    return () => {
      active = false;
    };
  }, [isVisible, isOpen, capabilities, storedRole]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isSending, isOpen]);

  if (!isVisible) return null;

  const handleSend = async (textToSend) => {
    const trimmed = String(textToSend ?? input).trim();
    if (!trimmed || isSending) return;

    const userMsg = {
      id: `user-${Date.now()}`,
      role: "user",
      content: trimmed,
      actions: [],
    };

    const nextHistory = [...messages, userMsg]
      .filter((m) => m.id !== "welcome")
      .slice(-12)
      .map((m) => ({ role: m.role, content: m.content }));

    setMessages((prev) => [...prev, userMsg]);
    if (textToSend === undefined) setInput("");
    setIsSending(true);

    try {
      const result = await sendChatbotMessage(
        {
          message: trimmed,
          sessionId: sessionId || undefined,
          pageContext: {
            currentRoute: pathname,
            pageTitle: typeof document !== "undefined" ? document.title : "",
          },
          history: nextHistory.slice(0, -1),
        },
        storedRole
      );

      if (result.sessionId) setSessionId(result.sessionId);

      const botMsg = {
        id: `bot-${Date.now()}`,
        role: "assistant",
        content: result.reply,
        dataSourcesUsed: result.dataSourcesUsed || [],
        actions: result.actions || [],
      };
      setMessages((prev) => [...prev, botMsg]);

      if (result.actions?.length) {
        executeActions(result.actions);
      }
    } finally {
      setIsSending(false);
    }
  };

  const quickActions = capabilities?.quickActions || [];

  return (
    <>
      {!isOpen && (
        <button
          type="button"
          className="cms-chatbot-fab"
          onClick={() => setIsOpen(true)}
          aria-label="Open Role-Aware AI Assistant"
        >
          <Sparkles size={18} />
          <span>CMS Assistant</span>
        </button>
      )}

      {isOpen && (
        <section className="cms-chatbot-panel" aria-label="CMS Role-Aware Assistant">
          <header className="cms-chatbot-header">
            <div className="cms-chatbot-header-info">
              <Bot size={22} />
              <div>
                <h3 className="cms-chatbot-title">
                  {capabilities?.personaTitle || "CMS Assistant"}
                </h3>
                <span className="cms-chatbot-role-badge">
                  {capabilities?.role || storedRole || "User"} Mode
                </span>
              </div>
            </div>
            <button
              type="button"
              className="cms-chatbot-close-btn"
              onClick={() => setIsOpen(false)}
              aria-label="Close Assistant"
            >
              <X size={18} />
            </button>
          </header>

          <div className="cms-chatbot-messages">
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`cms-chatbot-msg ${
                  msg.role === "user" ? "cms-chatbot-msg-user" : "cms-chatbot-msg-assistant"
                }`}
              >
                <div>{renderFormattedText(msg.content)}</div>
                {Array.isArray(msg.dataSourcesUsed) && msg.dataSourcesUsed.length > 0 && (
                  <div className="cms-chatbot-action-pill" style={{ marginRight: 6 }}>
                    <Sparkles size={12} />
                    <span>Live CMS: {msg.dataSourcesUsed.join(", ")}</span>
                  </div>
                )}
                {Array.isArray(msg.actions) &&
                  msg.actions.map((act, idx) =>
                    act.type === "NAVIGATE" ? (
                      <div key={idx} className="cms-chatbot-action-pill">
                        <Compass size={13} />
                        <span>Opened {act.payload?.label || act.payload?.route}</span>
                      </div>
                    ) : null
                  )}
              </div>
            ))}

            {isSending && (
              <div className="cms-chatbot-msg cms-chatbot-msg-assistant">
                <Loader2 size={16} className="animate-spin" style={{ display: "inline" }} />{" "}
                Thinking...
              </div>
            )}
            <div ref={bottomRef} />
          </div>

          {quickActions.length > 0 && (
            <div className="cms-chatbot-quick-actions">
              {quickActions.map((qa, idx) => (
                <button
                  key={idx}
                  type="button"
                  className="cms-chatbot-chip"
                  disabled={isSending}
                  onClick={() => handleSend(qa.prompt)}
                >
                  {qa.label}
                </button>
              ))}
            </div>
          )}

          <form
            className="cms-chatbot-input-row"
            onSubmit={(e) => {
              e.preventDefault();
              handleSend();
            }}
          >
            <input
              type="text"
              className="cms-chatbot-input"
              placeholder="Ask a doubt, summarize a topic, or navigate..."
              value={input}
              onChange={(e) => setInput(e.target.value)}
              disabled={isSending}
            />
            <button
              type="submit"
              className="cms-chatbot-send-btn"
              disabled={isSending || !input.trim()}
              aria-label="Send message"
            >
              <Send size={16} />
            </button>
          </form>
        </section>
      )}
    </>
  );
}
