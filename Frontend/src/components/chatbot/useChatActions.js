import { useCallback } from "react";
import { useLocation, useNavigate } from "react-router-dom";

const PENDING_ACTIONS_KEY = "__cms_chatbot_pending_actions";

function storePendingAction(eventName, payload) {
  if (typeof window === "undefined") return;
  try {
    const existing = JSON.parse(sessionStorage.getItem(PENDING_ACTIONS_KEY) || "{}");
    existing[eventName] = {
      payload: payload || {},
      expiresAt: Date.now() + 10000,
    };
    sessionStorage.setItem(PENDING_ACTIONS_KEY, JSON.stringify(existing));
  } catch {
    // Ignore storage quota issues
  }
}

export function consumePendingChatAction(eventName) {
  if (typeof window === "undefined") return null;
  try {
    const existing = JSON.parse(sessionStorage.getItem(PENDING_ACTIONS_KEY) || "{}");
    const entry = existing[eventName];
    if (!entry) return null;
    delete existing[eventName];
    sessionStorage.setItem(PENDING_ACTIONS_KEY, JSON.stringify(existing));
    if (entry.expiresAt && Date.now() > entry.expiresAt) return null;
    return entry.payload || null;
  } catch {
    return null;
  }
}

/**
 * Executes UI control actions returned by ChatbotController
 * (NAVIGATE, OPEN_MODAL, APPLY_FILTER) safely inside the React Router tree.
 * CONFIRM_ACTION is rendered interactively in ChatbotWidget and never auto-executed.
 */
export function useChatActions() {
  const navigate = useNavigate();
  const { pathname } = useLocation();

  const executeActions = useCallback(
    (actions = []) => {
      if (!Array.isArray(actions) || actions.length === 0) return;

      for (const action of actions) {
        const type = String(action?.type || "").toUpperCase();
        const payload = action?.payload || {};

        if (type === "NAVIGATE" && typeof payload.route === "string" && payload.route.startsWith("/")) {
          navigate(payload.route);
        } else if (type === "OPEN_MODAL" && typeof window !== "undefined") {
          storePendingAction("cms:chatbot-modal", payload);
          if (typeof payload.route === "string" && payload.route.startsWith("/") && pathname !== payload.route) {
            navigate(payload.route);
          } else {
            consumePendingChatAction("cms:chatbot-modal");
          }
          window.dispatchEvent(new CustomEvent("cms:chatbot-modal", { detail: payload }));
        } else if (type === "APPLY_FILTER" && typeof window !== "undefined") {
          storePendingAction("cms:chatbot-filter", payload);
          if (typeof payload.route === "string" && payload.route.startsWith("/") && pathname !== payload.route) {
            navigate(payload.route);
          } else {
            consumePendingChatAction("cms:chatbot-filter");
          }
          window.dispatchEvent(new CustomEvent("cms:chatbot-filter", { detail: payload }));
        } else if (type === "EXPORT_DATA" && typeof window !== "undefined") {
          storePendingAction("cms:chatbot-export", payload);
          if (typeof payload.route === "string" && payload.route.startsWith("/") && pathname !== payload.route) {
            navigate(payload.route);
          } else {
            consumePendingChatAction("cms:chatbot-export");
          }
          window.dispatchEvent(new CustomEvent("cms:chatbot-export", { detail: payload }));
        }
      }
    },
    [navigate, pathname]
  );

  return { executeActions };
}
