export const env = {
  apiBaseUrl: (import.meta.env.VITE_API_BASE_URL || (import.meta.env.DEV ? "http://13.233.170.28:5000" : "")).trim(),
  useDevProxy: import.meta.env.DEV && import.meta.env.VITE_USE_DEV_PROXY !== "false",
  signalrSkipNegotiation: import.meta.env.VITE_SIGNALR_SKIP_NEGOTIATION === "true",
};