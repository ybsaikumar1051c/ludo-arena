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
  { id: "royal", name: "Arena Night" },
  { id: "wood", name: "Wooden Table" },
  { id: "ocean", name: "Ocean" },
  { id: "forest", name: "Forest" },
  { id: "sunset", name: "Sunset" },
  { id: "galaxy", name: "Galaxy" },
  { id: "candy", name: "Candy" },
  { id: "festive", name: "Festival Lights" },
  { id: "felt", name: "Green Felt" },
];

// Carrom: what each of these looks like is in carromArt.js.
export const CARROM_BOARDS = [
  { id: "classic", name: "Classic" },
  { id: "maple", name: "Maple" },
  { id: "walnut", name: "Walnut" },
  { id: "rosewood", name: "Rosewood" },
  { id: "ocean", name: "Ocean" },
  { id: "emerald", name: "Emerald" },
  { id: "royal", name: "Royal" },
  { id: "marble", name: "Marble" },
  { id: "neon", name: "Neon" },
];
export const CARROM_COINS = [
  { id: "classic", name: "Classic" },
  { id: "wood", name: "Wooden" },
  { id: "marble", name: "Marble" },
  { id: "gold", name: "Gold" },
  { id: "ice", name: "Ice" },
  { id: "candy", name: "Candy" },
];
export const STRIKERS = [
  { id: "classic", name: "Flower" },
  { id: "star", name: "Blue star" },
  { id: "ruby", name: "Ruby" },
  { id: "heart", name: "Heart" },
  { id: "bolt", name: "Lightning" },
  { id: "lotus", name: "Lotus" },
  { id: "emerald", name: "Emerald" },
  { id: "gold", name: "Gold star" },
];

const KEY = "ludo.prefs";
const DEFAULT = { dice: "classic", theme: "royal", cboard: "classic", coins: "classic", striker: "classic", mboard: "wood", mpieces: "classic" };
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
  if (Object.keys(DEFAULT).every((k) => next[k] === prefs[k])) return;
  prefs = next;
  localStorage.setItem(KEY, JSON.stringify(prefs));
  applyTheme(prefs.theme);
  listeners.forEach((l) => l());
}

export function usePrefs() {
  return useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, getPrefs);
}
