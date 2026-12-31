export const env = {
  apiBaseUrl: (import.meta.env.VITE_API_BASE_URL || (import.meta.env.DEV ? "https://getting-iodize-mom.ngrok-free.dev" : "")).trim(),
  useDevProxy: import.meta.env.DEV && import.meta.env.VITE_USE_DEV_PROXY !== "false",
  signalrSkipNegotiation: import.meta.env.VITE_SIGNALR_SKIP_NEGOTIATION === "true",
};
