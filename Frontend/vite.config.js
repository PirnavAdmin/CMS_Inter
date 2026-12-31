import { defineConfig, loadEnv, normalizePath } from "vite";
import react from "@vitejs/plugin-react";
import fs from "node:fs";
import https from "node:https";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  const apiBaseUrl = (env.VITE_API_BASE_URL || "https://getting-iodize-mom.ngrok-free.dev").trim().replace(/\/+$/, "");
  const isHttpsApi = apiBaseUrl.startsWith("https://");

  return {
    plugins: [react()],
    resolve: {
      alias: {
        "@": normalizePath(path.resolve(__dirname, "./src")),
        ...(!fs.existsSync(path.resolve(__dirname, "node_modules/framer-motion"))
          ? { "framer-motion": normalizePath(path.resolve(__dirname, "./src/shims/framer-motion.js")) }
          : {}),
      },
    },
    optimizeDeps: {
      include: ["@microsoft/signalr"],
    },
    build: {
      chunkSizeWarningLimit: 1000,
      rolldownOptions: {
        checks: { pluginTimings: false },
        output: {
          manualChunks(id) {
            if (!id.includes("node_modules")) return;
            if (id.includes("react-dom") || id.includes("react-router-dom") || id.includes("/react/")) return "vendor-react";
            if (id.includes("recharts") || id.includes("d3-")) return "vendor-charts";
            if (id.includes("jspdf") || id.includes("html2canvas")) return "vendor-pdf";
            if (id.includes("xlsx")) return "vendor-xlsx";
            if (id.includes("leaflet")) return "vendor-maps";
            if (id.includes("framer-motion")) return "vendor-motion";
            if (id.includes("lucide-react") || id.includes("react-icons")) return "vendor-icons";
          },
        },
      },
    },
    server: {
      port: 5173,
      allowedHosts: true,
      proxy: {
        "/api": {
          target: apiBaseUrl,
          changeOrigin: true,
          secure: isHttpsApi,
          agent: isHttpsApi ? new https.Agent({ keepAlive: true }) : undefined,
          proxyTimeout: 120000,
          timeout: 120000,
          configure: (proxy) => {
            proxy.on("error", (err, req, res) => {
              if (res && !res.headersSent && typeof res.writeHead === "function") {
                try {
                  res.writeHead(502, { "Content-Type": "application/json" });
                  res.end(JSON.stringify({ success: false, message: "Backend proxy unreachable", error: err?.message }));
                } catch {
                  // ignore
                }
              }
            });
          },
        },
        "/hubs": {
          target: apiBaseUrl,
          changeOrigin: true,
          ws: true,
          secure: isHttpsApi,
          agent: isHttpsApi ? new https.Agent({ keepAlive: true }) : undefined,
          proxyTimeout: 120000,
          timeout: 120000,
          configure: (proxy) => {
            proxy.on("error", (err, req, res) => {
              if (res && !res.headersSent && typeof res.writeHead === "function") {
                try {
                  res.writeHead(502, { "Content-Type": "application/json" });
                  res.end(JSON.stringify({ success: false, message: "Hub proxy unreachable", error: err?.message }));
                } catch {
                  // ignore
                }
              }
            });
          },
        },
        "/uploads": {
          target: apiBaseUrl,
          changeOrigin: true,
          secure: isHttpsApi,
          agent: isHttpsApi ? new https.Agent({ keepAlive: true }) : undefined,
          proxyTimeout: 120000,
          timeout: 120000,
        },
      },
    },
  };
});
