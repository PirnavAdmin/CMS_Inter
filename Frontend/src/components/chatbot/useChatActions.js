import { useCallback } from "react";
import { useNavigate } from "react-router-dom";

/**
 * Executes UI control actions returned by the backend ChatbotController
 * (e.g., NAVIGATE, OPEN_MODAL) safely inside the React Router tree.
 */
export function useChatActions() {
  const navigate = useNavigate();

  const executeActions = useCallback(
    (actions = []) => {
      if (!Array.isArray(actions) || actions.length === 0) return;

      for (const action of actions) {
        const type = String(action?.type || "").toUpperCase();
        const payload = action?.payload || {};

        if (type === "NAVIGATE" && typeof payload.route === "string" && payload.route.startsWith("/")) {
          navigate(payload.route);
        } else if (type === "OPEN_MODAL" && typeof window !== "undefined") {
          window.dispatchEvent(new CustomEvent("cms:chatbot-modal", { detail: payload }));
        }
      }
    },
    [navigate]
  );

  return { executeActions };
}
