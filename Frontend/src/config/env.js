export const env = {
  apiBaseUrl: import.meta.env.VITE_API_BASE_URL || "https://preset-handshake-lyricism.ngrok-free.dev://preset-handshake-lyricism.ngrok-free.dev",
  useDevProxy: import.meta.env.DEV && import.meta.env.VITE_USE_DEV_PROXY !== "false",
  signalrSkipNegotiation: import.meta.env.VITE_SIGNALR_SKIP_NEGOTIATION === "true",
};