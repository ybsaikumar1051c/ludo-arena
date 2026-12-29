// Chess looks: board styles, piece sets and view options. Saved in localStorage ("chess.style").
import { useSyncExternalStore } from "react";

// tex: the texture drawn over the squares (see BoardSurface in ChessStyles.jsx)
export const BOARDS = [
  { id: "walnut", name: "Walnut", tex: "wood", light: "#e6c597", dark: "#8b5a33",
    frame: "linear-gradient(135deg, #5a3418 0%, #2c170a 45%, #4b2a13 70%, #24130a 100%)",
    coordL: "#8b5a33", coordD: "#f3ddb8", last: "rgba(255, 204, 64, 0.42)", sel: "rgba(255, 226, 90, 0.58)", move: "rgba(45, 22, 6, 0.34)" },
  { id: "maple", name: "Maple", tex: "wood", light: "#f7e6c6", dark: "#d3a66c",
    frame: "linear-gradient(135deg, #b98a52 0%, #8d6233 50%, #a77a45 100%)",
    coordL: "#b98a52", coordD: "#fff3dc", last: "rgba(255, 196, 40, 0.42)", sel: "rgba(255, 222, 80, 0.6)", move: "rgba(90, 55, 15, 0.32)" },
  { id: "marble", name: "Green marble", tex: "marble", light: "#f1f0eb", dark: "#2f6a57",
    frame: "linear-gradient(135deg, #e9e7e1 0%, #a9a69d 40%, #d8d5cd 70%, #8f8c84 100%)",
    coordL: "#2f6a57", coordD: "#e6f1ec", last: "rgba(255, 210, 80, 0.45)", sel: "rgba(255, 236, 120, 0.6)", move: "rgba(10, 40, 30, 0.3)" },
  { id: "onyx", name: "Black marble", tex: "marble", light: "#ecebe7", dark: "#36363b",
    frame: "linear-gradient(135deg, #3d3d42 0%, #141416 50%, #2c2c31 100%)",
    coordL: "#36363b", coordD: "#ecebe7", last: "rgba(255, 200, 70, 0.42)", sel: "rgba(255, 228, 110, 0.55)", move: "rgba(0, 0, 0, 0.3)" },
  { id: "tournament", name: "Tournament", tex: "vinyl", light: "#eeeed2", dark: "#769656",
    frame: "linear-gradient(135deg, #3d4a31 0%, #262f1e 100%)",
    coordL: "#769656", coordD: "#eeeed2", last: "rgba(246, 246, 105, 0.55)", sel: "rgba(186, 202, 68, 0.8)", move: "rgba(20, 40, 10, 0.25)" },
  { id: "ocean", name: "Blue ocean", tex: "vinyl", light: "#dee7f0", dark: "#5a82a8",
    frame: "linear-gradient(135deg, #2b4d70 0%, #142a42 100%)",
    coordL: "#5a82a8", coordD: "#e8f0f8", last: "rgba(120, 220, 255, 0.45)", sel: "rgba(150, 235, 255, 0.6)", move: "rgba(10, 30, 60, 0.3)" },
  { id: "ice", name: "Glass ice", tex: "glass", light: "#eaf7ff", dark: "#86b9dd",
    frame: "linear-gradient(135deg, rgba(220,245,255,0.9) 0%, rgba(120,175,215,0.85) 50%, rgba(200,235,255,0.9) 100%)",
    coordL: "#4f88b3", coordD: "#ffffff", last: "rgba(255, 255, 255, 0.55)", sel: "rgba(120, 230, 255, 0.6)", move: "rgba(20, 70, 120, 0.32)" },
  { id: "neon", name: "Neon night", tex: "neon", light: "#24213f", dark: "#100e22",
    frame: "linear-gradient(135deg, #1a0f33 0%, #05040d 100%)",
    coordL: "#ff4fd8", coordD: "#3ff3ff", last: "rgba(255, 79, 216, 0.32)", sel: "rgba(63, 243, 255, 0.4)", move: "rgba(63, 243, 255, 0.55)" },
  { id: "classic", name: "Classic", tex: "none", light: "#f0d9b5", dark: "#b58863",
    frame: "linear-gradient(135deg, #6b4426, #3f2615 60%, #5a381f)",
    coordL: "#b58863", coordD: "#f0d9b5", last: "rgba(255, 214, 51, 0.42)", sel: "rgba(255, 236, 88, 0.6)", move: "rgba(30, 20, 10, 0.28)" },
  { id: "stone", name: "Stone", tex: "stone", light: "#d3d0c8", dark: "#7b7870",
    frame: "linear-gradient(135deg, #5f5c56 0%, #3a3834 50%, #55524c 100%)",
    coordL: "#6b6862", coordD: "#e9e6de", last: "rgba(255, 200, 80, 0.4)", sel: "rgba(255, 226, 120, 0.55)", move: "rgba(20, 18, 14, 0.32)" },
];

export const PIECE_SETS = [
  { id: "staunton", name: "Staunton 3D" },
  { id: "wood", name: "Wood" },
  { id: "metal", name: "Gold & silver" },
  { id: "flat", name: "Flat" },
  { id: "classic", name: "Classic" },
];

const KEY = "chess.style";
const DEFAULT = { board: "walnut", pieces: "staunton", tilt: false, coords: true, arrows: true };

function load() {
  try { return { ...DEFAULT, ...JSON.parse(localStorage.getItem(KEY) || "{}") }; } catch { return { ...DEFAULT }; }
}

let state = load();
const subs = new Set();

export function setChessLook(patch) {
  state = { ...state, ...patch };
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* private mode */ }
  subs.forEach((f) => f());
}

export function useChessLook() {
  const look = useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => state);
  const board = BOARDS.find((b) => b.id === look.board) || BOARDS[0];
  const pieces = PIECE_SETS.some((p) => p.id === look.pieces) ? look.pieces : DEFAULT.pieces;
  return { ...look, board, pieces };
}
