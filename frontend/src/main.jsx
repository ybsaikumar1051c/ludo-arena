import React from "react";
import { createRoot } from "react-dom/client";
import App from "./App.jsx";
import "@fontsource/bungee/latin-400.css";
import "@fontsource-variable/lexend/wght.css";
import "./styles.css";

createRoot(document.getElementById("root")).render(<App />);

// Installable app (Android APK via PWABuilder, iPhone "Add to Home Screen")
if ("serviceWorker" in navigator && import.meta.env.PROD) {
  window.addEventListener("load", () => navigator.serviceWorker.register("/sw.js").catch(() => {}));
}
