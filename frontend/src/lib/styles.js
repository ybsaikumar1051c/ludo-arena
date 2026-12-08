// Dice skins and board themes. Ids must match backend/app/style.py.
// The choice is saved to the account (via the "style" WebSocket message) and cached locally,
// so the theme shows instantly on the next visit, even before logging in.
import { useSyncExternalStore } from "react";

export const DICE_SKINS = [
  { id: "classic", name: "Classic" },
  { id: "gold", name: "Gold" },
  { id: "ruby", name: "Ruby" },
  { id: "ocean", name: "Ocean" },
  { id: "emerald", name: "Emerald" },
  { id: "neon", name: "Neon" },
  { id: "wood", name: "Wood" },
  { id: "galaxy", name: "Galaxy" },
  { id: "candy", name: "Candy" },
  { id: "marble", name: "Marble" },
];

export const THEMES = [
  { id: "royal", name: "Royal Night" },
  { id: "wood", name: "Wooden Table" },
  { id: "ocean", name: "Ocean" },
  { id: "forest", name: "Forest" },
  { id: "sunset", name: "Sunset" },
  { id: "galaxy", name: "Galaxy" },
  { id: "candy", name: "Candy" },
  { id: "festive", name: "Festival Lights" },
  { id: "felt", name: "Green Felt" },
];

const KEY = "ludo.prefs";
const DEFAULT = { dice: "classic", theme: "royal" };
const listeners = new Set();

function load() {
  try {
    return { ...DEFAULT, ...JSON.parse(localStorage.getItem(KEY) || "{}") };
  } catch {
    return { ...DEFAULT };
  }
}

let prefs = load();
applyTheme(prefs.theme);

function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
}

export function getPrefs() { return prefs; }

/** Update locally (instant), e.g. from the picker or from the server's saved copy. */
export function setPrefs(patch) {
  const next = { ...prefs, ...patch };
  if (next.dice === prefs.dice && next.theme === prefs.theme) return;
  prefs = next;
  localStorage.setItem(KEY, JSON.stringify(prefs));
  applyTheme(prefs.theme);
  listeners.forEach((l) => l());
}

export function usePrefs() {
  return useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, getPrefs);
}
