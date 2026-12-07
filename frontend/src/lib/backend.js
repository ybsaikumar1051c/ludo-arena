// Where the backend lives. Empty = same address as the page (local dev via the Vite proxy,
// or the backend serving the built app). When hosting the frontend separately (Vercel),
// set VITE_BACKEND_URL=https://your-backend.onrender.com at build time.
const BASE = (import.meta.env.VITE_BACKEND_URL || "").trim().replace(/\/+$/, "");

export const apiUrl = (path) => `${BASE}/api${path}`;

export function wsUrl() {
  if (BASE) return `${BASE.replace(/^http/, "ws")}/ws`;          // https -> wss, http -> ws
  const proto = location.protocol === "https:" ? "wss" : "ws";
  return `${proto}://${location.host}/ws`;
}
