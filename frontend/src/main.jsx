import React from "react";
import { createRoot } from "react-dom/client";
import App from "./App.jsx";
import { savedSession } from "./lib/net.js";
import { keepUpdated } from "./lib/update.js";
import "@fontsource/bungee/latin-400.css";
import "@fontsource-variable/lexend/wght.css";
import "./styles.css";

// A page opened before a deploy can ask for a file that no longer exists: load the new version once.
window.addEventListener("vite:preloadError", (e) => {
  if (Date.now() - (+sessionStorage.getItem("reloaded") || 0) < 20000) return;
  e.preventDefault();
  sessionStorage.setItem("reloaded", Date.now());
  location.reload();
});

createRoot(document.getElementById("root")).render(<App />);

// Installable app (Android APK via PWABuilder, iPhone "Add to Home Screen")
if ("serviceWorker" in navigator && import.meta.env.PROD) {
  window.addEventListener("load", () => navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" }).catch(() => {}));
}

// New deploys load by themselves, but never during a game or while someone is typing.
if (import.meta.env.PROD) {
  keepUpdated(() => !!savedSession() || !!document.activeElement?.value);
}
