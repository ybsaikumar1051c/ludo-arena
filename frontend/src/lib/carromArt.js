// Draws the carrom board and its pieces onto offscreen canvases, once per size.
import { SIZE, POCKETS, R_COIN, R_STRIKER } from "./carromPhysics.js";

export const FRAME = 24;                      // thin dark rim: the playing surface gets all the room
export const FULL = SIZE + FRAME * 2;
const TAU = Math.PI * 2;

function canvas(size) {
  const c = document.createElement("canvas");
  c.width = c.height = Math.max(1, Math.round(size));
  return c;
}

// Repeatable "random", so the grain is the same at every size.
function seeded(n) {
  return () => {
    n = (n * 16807) % 2147483647;
    return n / 2147483647;
  };
}

function grain(g, x, y, w, h, { lines, color, seed, vertical = false, wave = 7 }) {
  const rnd = seeded(seed);
  g.save();
  g.beginPath();
  g.rect(x, y, w, h);
  g.clip();
  g.strokeStyle = color;
  const across = vertical ? w : h;
  const along = vertical ? h : w;
  for (let i = 0; i < lines; i++) {
    const a = rnd() * across;
    g.globalAlpha = 0.04 + rnd() * 0.15;
    g.lineWidth = 0.6 + rnd() * 2.6;
    g.beginPath();
    for (let t = 0; t <= 4; t++) {
      const p = (along * t) / 4;
      const q = a + (rnd() - 0.5) * wave;
      const px = vertical ? x + q : x + p;
      const py = vertical ? y + p : y + q;
      if (t) g.lineTo(px, py); else g.moveTo(px, py);
    }
    g.stroke();
  }
  g.restore();
}

const rounded = (g, x, y, w, h, r) => { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); };

// Every board: rim and surface from light to dark, grain colours, printed ink and circles, the table under it
// and the groove of the slider. `line` outlines the coins that would melt into the board.
export const BOARDS = {
  classic: { rim: ["#3a2717", "#24170d", "#150c06"], wood: ["#b5824a", "#a36d3b", "#8a532d", "#683a1f"], grain: ["#3f1f0c", "#f0c98f"],
    ink: "rgba(66,26,16,0.72)", dot: "#b0412f", base: "#8f5a32", table: "#a68a66", groove: ["#c08058", "#5a2c1a"] },
  maple: { rim: ["#8a5a30", "#6b4220", "#4a2b12"], wood: ["#f3d9a8", "#ebcb92", "#ddb577", "#c4965a"], grain: ["#9a6a35", "#fff3d6"],
    ink: "rgba(70,36,18,0.8)", dot: "#c9392f", base: "#e9c98f", table: "#8d6f50", groove: ["#d9b27a", "#6b4220"], line: { white: "rgba(110,70,30,0.7)" } },
  walnut: { rim: ["#2b1a10", "#1a0f08", "#0d0703"], wood: ["#7a5134", "#684228", "#54331e", "#3b2213"], grain: ["#1d0e05", "#b98a5e"],
    ink: "rgba(240,205,150,0.6)", dot: "#c98a3c", base: "#5a3820", table: "#6f5a48", groove: ["#7a5134", "#24140a"], line: { black: "rgba(255,225,185,0.45)" } },
  rosewood: { rim: ["#3d120f", "#270a08", "#150403"], wood: ["#a4473a", "#8f382e", "#752a23", "#531a16"], grain: ["#34090a", "#e08a6c"],
    ink: "rgba(255,214,160,0.66)", dot: "#f0b04a", base: "#7d2f27", table: "#8c6a58", groove: ["#a4473a", "#3d120f"], line: { queen: "rgba(255,225,200,0.85)" } },
  ocean: { rim: ["#16324f", "#0d2138", "#071322"], wood: ["#4aa3c7", "#3489b3", "#236c96", "#154a6e"], grain: ["#0c3854", "#a8e4f5"],
    ink: "rgba(240,252,255,0.72)", dot: "#ffb347", base: "#2b7ba5", table: "#5c7f92", groove: ["#3b8fb8", "#0f2c47"] },
  emerald: { rim: ["#3c2a14", "#281b0b", "#150d04"], wood: ["#2f9465", "#257d54", "#1b6342", "#10432c"], grain: ["#07301d", "#8fdcb2"],
    ink: "rgba(255,240,200,0.7)", dot: "#e0b43c", base: "#22724d", table: "#6f7d5e", groove: ["#2c8a5e", "#0c2f1f"] },
  royal: { rim: ["#b98a2e", "#8a6218", "#553a0a"], wood: ["#6b46b0", "#583797", "#452a7b", "#2d1a57"], grain: ["#1d0d40", "#b79bf0"],
    ink: "rgba(255,212,102,0.85)", dot: "#f3bb3a", base: "#50328a", table: "#6a5f86", groove: ["#6a46ad", "#2a1852"], line: { black: "rgba(220,205,255,0.5)" } },
  marble: { rim: ["#4b5058", "#33373e", "#1d2025"], wood: ["#fbfaf7", "#f1efeb", "#e2dfda", "#c8c4be"], veins: "#7c8490",
    ink: "rgba(52,60,74,0.78)", dot: "#b88a3a", base: "#ece9e4", table: "#7f858d", groove: ["#d9d5cf", "#494e56"], line: { white: "rgba(70,60,50,0.75)" } },
  neon: { rim: ["#2a1e5c", "#171038", "#0a0720"], wood: ["#1c2452", "#161c44", "#101534", "#090c22"], grain: ["#05071a", "#4a5bd0"],
    ink: "#35e6ff", dot: "#ff3fb4", base: "#1a2150", glow: true, table: "#2c2f55", groove: ["#26307a", "#0b0e2a"], line: { black: "rgba(140,235,255,0.75)" } },
};

function veins(g, color) {
  const rnd = seeded(97);
  g.strokeStyle = color;
  g.lineJoin = "round";
  for (let i = 0; i < 26; i++) {
    let x = rnd() * SIZE, y = rnd() * SIZE, a = 0.7 + rnd() * 0.5;
    g.globalAlpha = 0.07 + rnd() * 0.2;
    g.lineWidth = 0.8 + rnd() * 3.4;
    g.beginPath(); g.moveTo(x, y);
    for (let t = 0; t < 14; t++) { a += (rnd() - 0.5) * 0.9; x += Math.cos(a) * 42; y += Math.sin(a) * 42; g.lineTo(x, y); }
    g.stroke();
  }
  g.globalAlpha = 1;
}

export function boardLayer(px, skin = "classic") {
  const look = BOARDS[skin] || BOARDS.classic;
  const c = canvas(px);
  const g = c.getContext("2d");
  const k = px / FULL;
  g.scale(k, k);

  // dark rim
  rounded(g, 0, 0, FULL, FULL, 66);
  const rim = g.createLinearGradient(0, 0, 0, FULL);
  look.rim.forEach((tone, i) => rim.addColorStop(i / 2, tone));
  g.fillStyle = rim; g.fill();
  g.strokeStyle = "rgba(255,214,160,0.2)"; g.lineWidth = 2.5;
  rounded(g, 2, 2, FULL - 4, FULL - 4, 64); g.stroke();

  // worn wood
  g.translate(FRAME, FRAME);
  rounded(g, 0, 0, SIZE, SIZE, 46);
  g.save();
  g.clip();
  const wood = g.createRadialGradient(480, 470, 120, 500, 500, 740);
  look.wood.forEach((tone, i) => wood.addColorStop([0, 0.5, 0.8, 1][i], tone));
  g.fillStyle = wood;
  g.fillRect(0, 0, SIZE, SIZE);
  if (look.veins) veins(g, look.veins);
  else {
    grain(g, 0, 0, SIZE, SIZE, { lines: 260, color: look.grain[0], seed: 77, vertical: true, wave: 12 });
    grain(g, 0, 0, SIZE, SIZE, { lines: 90, color: look.grain[1], seed: 31, vertical: true, wave: 18 });
  }
  const rnd = seeded(411);
  for (let i = 0; i < 900; i++) {             // powder and small scratches, mostly near the edges
    const a = rnd() * TAU;
    const d = 560 * Math.sqrt(0.25 + 0.75 * rnd());
    g.globalAlpha = 0.04 + rnd() * 0.1;
    g.fillStyle = rnd() > 0.4 ? "#ffe3bb" : "#2b1206";
    g.fillRect(500 + Math.cos(a) * d, 500 + Math.sin(a) * d, 1 + rnd() * 5, 1 + rnd() * 2);
  }
  g.globalAlpha = 1;
  g.shadowColor = "rgba(15,5,0,0.9)";         // the rim throws a shadow onto the board
  g.shadowBlur = 34 * k;
  g.shadowOffsetY = 6 * k;
  g.strokeStyle = look.rim[2];
  g.lineWidth = 8;
  rounded(g, -4, -4, SIZE + 8, SIZE + 8, 50); g.stroke();
  g.restore();

  // printed markings, one quarter at a time
  const ink = look.ink;
  const red = look.dot;
  if (look.glow) { g.shadowColor = ink; g.shadowBlur = 14 * k; }
  for (let q = 0; q < 4; q++) {
    g.save();
    g.translate(500, 500);
    g.rotate((q * Math.PI) / 2);
    g.translate(-500, -500);
    g.strokeStyle = ink;
    g.lineWidth = 5.5;
    g.beginPath(); g.moveTo(200, 884); g.lineTo(800, 884); g.stroke();
    g.lineWidth = 2.4;
    g.beginPath(); g.moveTo(200, 816); g.lineTo(800, 816); g.stroke();
    for (const x of [200, 800]) {
      g.beginPath(); g.arc(x, 850, 33, 0, TAU);
      g.fillStyle = look.base; g.fill();
      g.lineWidth = 5; g.stroke();
      g.beginPath(); g.arc(x, 850, 25, 0, TAU);
      g.fillStyle = red; g.fill();
    }
    g.lineWidth = 2.8;                        // line towards the pocket
    g.beginPath(); g.moveTo(290, 710); g.lineTo(122, 878); g.stroke();
    g.lineWidth = 4;
    g.beginPath(); g.arc(290, 710, 34, Math.PI * 0.86, Math.PI * 2.64); g.stroke();
    g.restore();
  }

  // centre
  g.save();
  g.translate(500, 500);
  g.strokeStyle = ink;
  g.lineWidth = 4.5; g.beginPath(); g.arc(0, 0, 174, 0, TAU); g.stroke();
  g.lineWidth = 2.2; g.globalAlpha = 0.65;
  for (let i = 0; i < 4; i++) {
    g.save(); g.rotate((i * TAU) / 4 + Math.PI / 4);
    g.beginPath(); g.arc(0, -82, 62, 0, TAU); g.stroke();
    g.restore();
  }
  g.globalAlpha = 1;
  g.lineWidth = 4; g.beginPath(); g.arc(0, 0, 66, 0, TAU); g.stroke();
  g.beginPath(); g.arc(0, 0, 38, 0, TAU); g.fillStyle = red; g.fill();
  g.restore();

  g.shadowBlur = 0;
  g.shadowColor = "transparent";

  // pockets
  for (const [x, y] of POCKETS) {
    g.beginPath(); g.arc(x, y, 51, 0, TAU);
    g.fillStyle = "rgba(30,12,3,0.75)"; g.fill();
    g.beginPath(); g.arc(x, y, 48, 0, TAU);
    const hole = g.createRadialGradient(x, y + 8, 6, x, y, 48);
    hole.addColorStop(0, "#333230"); hole.addColorStop(0.65, "#1d1c1b"); hole.addColorStop(1, "#050404");
    g.fillStyle = hole; g.fill();
    g.beginPath(); g.arc(x, y, 49.5, Math.PI * 0.1, Math.PI * 0.9);
    g.strokeStyle = "rgba(255,220,170,0.28)"; g.lineWidth = 2; g.stroke();
  }
  return c;
}

const WHITE = { edge: "#b59a80", base: ["#fff8ec", "#f3dfc9", "#d9bda1"], dark: "rgba(140,98,66,0.55)", light: "rgba(255,255,255,0.95)" };
const BLACK = { edge: "#0a0a0b", base: ["#4b4c50", "#2b2c2f", "#151517"], dark: "rgba(0,0,0,0.75)", light: "rgba(255,255,255,0.3)" };
const QUEEN = { edge: "#8c0710", base: ["#ff4c4f", "#ea1820", "#b90a14"], dark: "rgba(110,0,10,0.6)", light: "rgba(255,190,180,0.75)" };

// "white" is always the light one, "black" the dark one and the queen the red one, so the rules stay readable.
export const COINS = {
  classic: { white: WHITE, black: BLACK, queen: QUEEN },
  wood: {
    white: { edge: "#a8773c", base: ["#f6dca6", "#e8c283", "#cf9f5a"], dark: "rgba(120,75,25,0.6)", light: "rgba(255,244,214,0.9)", grain: "#a06a2c" },
    black: { edge: "#24110a", base: ["#6d3f26", "#512b18", "#371b0e"], dark: "rgba(20,6,0,0.75)", light: "rgba(255,200,150,0.35)", grain: "#1f0d05" },
    queen: { edge: "#7c150c", base: ["#e8553a", "#cc3420", "#a02012"], dark: "rgba(90,10,0,0.6)", light: "rgba(255,200,170,0.7)", grain: "#7d170b" },
  },
  marble: {
    white: { edge: "#a5a9b0", base: ["#ffffff", "#f2f2f2", "#d7d9dd"], dark: "rgba(100,108,122,0.5)", light: "#ffffff", vein: "#8b93a1" },
    black: { edge: "#050608", base: ["#3c4149", "#20242b", "#0e1014"], dark: "rgba(0,0,0,0.8)", light: "rgba(255,255,255,0.35)", vein: "#c9ced8" },
    queen: { edge: "#7d0a24", base: ["#f2486a", "#d31f46", "#a30e30"], dark: "rgba(95,0,25,0.6)", light: "rgba(255,205,215,0.8)", vein: "#ffd3dc" },
  },
  gold: {
    white: { edge: "#8a5c0a", base: ["#fff0a8", "#f3c53f", "#c58a14"], dark: "rgba(125,78,0,0.65)", light: "rgba(255,252,215,0.95)" },
    black: { edge: "#08070a", base: ["#4a4550", "#26222b", "#100e14"], dark: "rgba(0,0,0,0.8)", light: "rgba(255,212,110,0.75)" },
    queen: { edge: "#7c0618", base: ["#ff5a68", "#e01734", "#a50820"], dark: "rgba(105,0,15,0.6)", light: "rgba(255,220,130,0.9)" },
  },
  ice: {
    white: { edge: "#7fb3cf", base: ["#ffffff", "#daf3ff", "#a9dcf3"], dark: "rgba(70,140,180,0.5)", light: "#ffffff" },
    black: { edge: "#06122c", base: ["#31549a", "#1b3470", "#0e1d47"], dark: "rgba(0,8,35,0.75)", light: "rgba(160,205,255,0.55)" },
    queen: { edge: "#8c0c45", base: ["#ff6fa3", "#f02d72", "#bd1253"], dark: "rgba(115,0,50,0.6)", light: "rgba(255,215,230,0.85)" },
  },
  candy: {
    white: { edge: "#d58a9e", base: ["#fffafc", "#ffe1ea", "#ffc0d1"], dark: "rgba(215,110,140,0.55)", light: "#ffffff" },
    black: { edge: "#2b1150", base: ["#7a48c4", "#56299c", "#3a1774"], dark: "rgba(28,5,65,0.7)", light: "rgba(225,195,255,0.6)" },
    queen: { edge: "#a31414", base: ["#ff6a4d", "#f7342c", "#c91820"], dark: "rgba(125,0,0,0.6)", light: "rgba(255,225,205,0.85)" },
  },
};

export const STRIKER_LOOKS = {
  classic: { edge: "#b9a795", base: ["#ffffff", "#fbf3ea", "#e6d8ca"], dark: "rgba(190,160,135,0.6)", light: "#ffffff", art: "flower", ink: "#dd7a3c" },
  star: { edge: "#93a5c2", base: ["#ffffff", "#eef4ff", "#cfdcf2"], dark: "rgba(110,140,190,0.6)", light: "#ffffff", art: "star", ink: "#2467e0" },
  ruby: { edge: "#6f0717", base: ["#ff6a72", "#dc1f38", "#9d0c22"], dark: "rgba(90,0,15,0.6)", light: "rgba(255,215,205,0.8)", art: "rings", ink: "#ffe3c4" },
  heart: { edge: "#d193a8", base: ["#ffffff", "#fff0f5", "#ffd4e1"], dark: "rgba(220,130,160,0.55)", light: "#ffffff", art: "heart", ink: "#f0316f" },
  bolt: { edge: "#08080c", base: ["#4d4f5c", "#2a2b35", "#14141b"], dark: "rgba(0,0,0,0.8)", light: "rgba(255,225,110,0.7)", art: "bolt", ink: "#ffd427" },
  lotus: { edge: "#a993c9", base: ["#ffffff", "#f6efff", "#ddcdf5"], dark: "rgba(150,115,200,0.55)", light: "#ffffff", art: "lotus", ink: "#8a3fd1" },
  emerald: { edge: "#053d27", base: ["#55d99a", "#1d9e66", "#0c6a42"], dark: "rgba(0,55,32,0.6)", light: "rgba(220,255,236,0.8)", art: "compass", ink: "#f4ffe9" },
  gold: { edge: "#875a08", base: ["#fff2b0", "#f5c842", "#c68c15"], dark: "rgba(125,78,0,0.6)", light: "rgba(255,253,222,0.95)", art: "star", ink: "#8a3c06" },
};

function starPath(g, n, out, inn) {
  g.beginPath();
  for (let i = 0; i < n * 2; i++) {
    const a = (i * Math.PI) / n - Math.PI / 2, d = i % 2 ? inn : out;
    g.lineTo(Math.cos(a) * d, Math.sin(a) * d);
  }
  g.closePath();
}

const dot = (g, r) => { g.beginPath(); g.arc(0, 0, r, 0, TAU); g.fill(); };

const EMBLEMS = {
  flower(g, r) {
    g.lineWidth = Math.max(0.7, r * 0.045);
    for (let ring = 0; ring < 2; ring++) {
      for (let i = 0; i < 8; i++) {
        g.save();
        g.rotate(((i + ring / 2) * TAU) / 8);
        g.beginPath(); g.ellipse(0, -r * (ring ? 0.27 : 0.41), r * (ring ? 0.09 : 0.12), r * (ring ? 0.15 : 0.19), 0, 0, TAU); g.stroke();
        g.restore();
      }
    }
    dot(g, r * 0.1);
  },
  star(g, r) {
    starPath(g, 5, r * 0.58, r * 0.25); g.fill();
    g.lineWidth = Math.max(0.7, r * 0.05);
    g.beginPath(); g.arc(0, 0, r * 0.67, 0, TAU); g.stroke();
  },
  rings(g, r) {
    g.lineWidth = Math.max(0.8, r * 0.075);
    for (const f of [0.62, 0.4]) { g.beginPath(); g.arc(0, 0, r * f, 0, TAU); g.stroke(); }
    dot(g, r * 0.17);
  },
  heart(g, r) {
    const s = r * 0.56;
    g.beginPath(); g.moveTo(0, s * 0.95);
    g.bezierCurveTo(-s * 1.65, -s * 0.15, -s * 0.8, -s * 1.25, 0, -s * 0.45);
    g.bezierCurveTo(s * 0.8, -s * 1.25, s * 1.65, -s * 0.15, 0, s * 0.95);
    g.fill();
  },
  bolt(g, r) {
    g.beginPath();
    [[0.16, -0.66], [-0.36, 0.1], [-0.04, 0.1], [-0.16, 0.66], [0.38, -0.14], [0.05, -0.14]].forEach(([x, y]) => g.lineTo(x * r, y * r));
    g.closePath(); g.fill();
  },
  lotus(g, r) {
    for (let i = 0; i < 6; i++) {
      g.save(); g.rotate((i * TAU) / 6);
      g.beginPath(); g.moveTo(0, -r * 0.1);
      g.quadraticCurveTo(-r * 0.27, -r * 0.4, 0, -r * 0.66); g.quadraticCurveTo(r * 0.27, -r * 0.4, 0, -r * 0.1); g.fill();
      g.restore();
    }
    dot(g, r * 0.1);
  },
  compass(g, r) {
    g.globalAlpha = 0.6; g.save(); g.rotate(Math.PI / 4); starPath(g, 4, r * 0.48, r * 0.13); g.fill(); g.restore();
    g.globalAlpha = 1; starPath(g, 4, r * 0.68, r * 0.15); g.fill();
  },
};

/** One round piece. `line` is an optional outline that keeps it visible on this board. */
function piece(look, r, line) {
  const c = canvas(r * 2 + 2);
  const g = c.getContext("2d");
  g.translate(c.width / 2, c.height / 2);
  const disc = (f, fill) => { g.fillStyle = fill; dot(g, r * f); };
  // a turned ridge: lit along the top on one side of the groove, dark on the other
  const ridge = (f, w) => {
    g.lineWidth = Math.max(0.6, r * w);
    [[f, look.dark, look.light], [f - w, look.light, look.dark]].forEach(([at, from, to]) => {
      const a = g.createLinearGradient(0, -r * f, 0, r * f);
      a.addColorStop(0, from); a.addColorStop(1, to);
      g.strokeStyle = a;
      g.beginPath(); g.arc(0, 0, r * at, 0, TAU); g.stroke();
    });
  };
  disc(1, look.edge);
  const top = g.createLinearGradient(0, -r, 0, r);
  look.base.forEach((col, i) => top.addColorStop(i / 2, col));
  disc(0.95, top);
  const streak = look.grain || look.vein;
  if (streak) {
    const rnd = seeded(look.grain ? 53 : 29);
    g.save();
    g.beginPath(); g.arc(0, 0, r * 0.95, 0, TAU); g.clip();
    g.strokeStyle = streak;
    for (let i = 0; i < (look.grain ? 13 : 5); i++) {
      const y = (rnd() * 2 - 1) * r, tilt = (rnd() - 0.5) * (look.vein ? 2.4 : 0.3) * r;
      g.globalAlpha = 0.2 + rnd() * 0.35;
      g.lineWidth = Math.max(0.5, r * (0.02 + rnd() * 0.05));
      g.beginPath(); g.moveTo(-r, y); g.quadraticCurveTo((rnd() - 0.5) * r, y + tilt, r, y + tilt * 0.6); g.stroke();
    }
    g.restore();
  }
  ridge(0.86, 0.06);
  if (look.art) {
    g.save();
    g.strokeStyle = g.fillStyle = look.ink;
    EMBLEMS[look.art](g, r);
    g.restore();
  } else {
    ridge(0.62, 0.06);
    ridge(0.34, 0.05);
  }
  if (line) {
    g.lineWidth = Math.max(0.8, r * 0.09);
    g.strokeStyle = line;
    g.beginPath(); g.arc(0, 0, r * 0.955, 0, TAU); g.stroke();
  }
  return c;
}

export const strikerArt = (id, r) => piece(STRIKER_LOOKS[id] || STRIKER_LOOKS.classic, r);

function shadow(r) {
  const c = canvas(r * 3);
  const g = c.getContext("2d");
  const m = c.width / 2;
  const s = g.createRadialGradient(m, m, r * 0.5, m, m, r * 1.4);
  s.addColorStop(0, "rgba(20,7,0,0.7)");
  s.addColorStop(1, "rgba(20,7,0,0)");
  g.fillStyle = s;
  g.fillRect(0, 0, c.width, c.width);
  return c;
}

export function sprites(scale, coins, board) {
  const r = R_COIN * scale;
  const set = COINS[coins] || COINS.classic;
  const line = BOARDS[board]?.line || {};
  return { white: piece(set.white, r, line.white), black: piece(set.black, r, line.black), queen: piece(set.queen, r, line.queen), shadow: shadow(r) };
}

// ---- small pictures for the style picker
export function boardPreview(px, board, coins, striker) {
  const c = boardLayer(px, board);
  const g = c.getContext("2d");
  const k = px / FULL;
  g.setTransform(1, 0, 0, 1, 0, 0);
  const art = sprites(k * 1.9, coins, board);
  const put = (s, x, y) => g.drawImage(s, (x + FRAME) * k - s.width / 2, (y + FRAME) * k - s.height / 2);
  put(art.queen, 500, 500); put(art.white, 400, 440); put(art.black, 600, 440); put(art.black, 400, 560); put(art.white, 600, 560);
  put(strikerArt(striker, R_STRIKER * k * 1.9), 500, 835);
  return c;
}

export function coinsPreview(px, coins) {
  const c = canvas(px);
  const g = c.getContext("2d");
  const art = sprites((px * 0.24) / R_COIN, coins);
  [["white", 0.26, 0.28], ["black", 0.74, 0.28], ["queen", 0.5, 0.71]].forEach(([kind, x, y]) =>
    g.drawImage(art[kind], x * px - art[kind].width / 2, y * px - art[kind].height / 2));
  return c;
}

/** Colours around the board (table, slider, coin dots in the scores) follow the chosen look. */
export function lookVars({ cboard, coins, striker }) {
  const b = BOARDS[cboard] || BOARDS.classic;
  const set = COINS[coins] || COINS.classic;
  return {
    "--c-table": b.table, "--c-groove": b.groove[0], "--c-groove-edge": b.groove[1],
    "--c-white": set.white.base[1], "--c-black": set.black.base[1], "--c-queen": set.queen.base[1],
    "--c-striker": `url(${strikerArt(striker, 66).toDataURL()})`,
  };
}
