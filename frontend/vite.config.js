import { readFileSync, writeFileSync } from "node:fs";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// In dev, Vite serves the UI on :5173 and forwards the game socket to the Python server (default :8765).
const API_PORT = process.env.LUDO_PORT || 8765;

// A new id for every build: names the service worker's cache and tells open pages about new deploys.
const BUILD = Date.now().toString(36);

const stampBuild = () => ({
  name: "stamp-build",
  apply: "build",
  closeBundle() {
    writeFileSync("dist/version.json", JSON.stringify({ build: BUILD }));
    writeFileSync("dist/sw.js", readFileSync("dist/sw.js", "utf8").replace("__BUILD__", BUILD));
  },
});

export default defineConfig({
  plugins: [react(), stampBuild()],
  define: { __BUILD__: JSON.stringify(BUILD) },
  server: {
    port: 5173,
    host: true,
    proxy: {
      "/api": { target: `http://127.0.0.1:${API_PORT}` },
      "/ws": { target: `ws://127.0.0.1:${API_PORT}`, ws: true },
    },
  },
  build: { outDir: "dist", emptyOutDir: true },
});
