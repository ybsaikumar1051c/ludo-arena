import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// In dev, Vite serves the UI on :5173 and forwards the game socket to the Python server (default :8765).
const API_PORT = process.env.LUDO_PORT || 8765;

export default defineConfig({
  plugins: [react()],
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
