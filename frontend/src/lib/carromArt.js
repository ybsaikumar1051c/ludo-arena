// Draws the carrom board and its pieces onto offscreen canvases, once per size.
import { SIZE, POCKETS, R_COIN, R_STRIKER } from "./carromPhysics.js";

export const FRAME = 74;                      // wooden frame around the 1000-unit playing surface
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

export function boardLayer(px) {
  const c = canvas(px);
  const g = c.getContext("2d");
  g.scale(px / FULL, px / FULL);

  // frame: four mitred planks
  const planks = [[0, 0, FULL, 0], [FULL, 0, FULL, FULL], [FULL, FULL, 0, FULL], [0, FULL, 0, 0]];
  planks.forEach(([ax, ay, bx, by], i) => {
    const inner = ([x, y]) => [x ? FULL - FRAME : FRAME, y ? FULL - FRAME : FRAME];
    const [cx, cy] = inner([bx, by]);
    const [dx, dy] = inner([ax, ay]);
    g.save();
    g.beginPath();
    g.moveTo(ax, ay); g.lineTo(bx, by); g.lineTo(cx, cy); g.lineTo(dx, dy);
    g.closePath();
    g.clip();
    const flat = i % 2 === 0;
    const far = i === 1 || i === 2;
    const at = far ? FULL : 0;
    const to = far ? FULL - FRAME : FRAME;
    const shade = flat ? g.createLinearGradient(0, at, 0, to) : g.createLinearGradient(at, 0, to, 0);
    shade.addColorStop(0, "#3a1a0c");
    shade.addColorStop(0.22, i === 0 ? "#8f4d27" : "#743a1b");
    shade.addColorStop(0.75, "#5d2c14");
    shade.addColorStop(1, "#2b1207");
    g.fillStyle = shade;
    g.fillRect(0, 0, FULL, FULL);
    if (flat) grain(g, 0, i ? FULL - FRAME : 0, FULL, FRAME, { lines: 46, color: "#1d0a03", seed: 11 + i });
    else grain(g, i === 1 ? FULL - FRAME : 0, 0, FRAME, FULL, { lines: 46, color: "#1d0a03", seed: 11 + i, vertical: true });
    g.restore();
  });
  g.strokeStyle = "rgba(20,7,2,0.55)";
  g.lineWidth = 2;
  for (const [x, y] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
    g.beginPath();
    g.moveTo(x * FULL, y * FULL);
    g.lineTo(x ? FULL - FRAME : FRAME, y ? FULL - FRAME : FRAME);
    g.stroke();
  }

  // playing surface
  g.translate(FRAME, FRAME);
  const wood = g.createRadialGradient(430, 380, 60, 500, 500, 760);
  wood.addColorStop(0, "#f3d49a");
  wood.addColorStop(0.6, "#e6bd7b");
  wood.addColorStop(1, "#cf9c58");
  g.fillStyle = wood;
  g.fillRect(0, 0, SIZE, SIZE);
  grain(g, 0, 0, SIZE, SIZE, { lines: 230, color: "#8d5521", seed: 77, wave: 16 });
  g.save();                                   // cushions throw a shadow onto the board
  g.beginPath();
  g.rect(0, 0, SIZE, SIZE);
  g.clip();
  g.shadowColor = "rgba(40,15,0,0.75)";
  g.shadowBlur = 26 * (px / FULL);
  g.shadowOffsetX = g.shadowOffsetY = 7 * (px / FULL);
  g.strokeStyle = "#2b1207";
  g.lineWidth = 6;
  g.strokeRect(-3, -3, SIZE + 6, SIZE + 6);
  g.restore();

  // markings, one quarter at a time
  const ink = "#3b1c0c";
  const red = "#b3202f";
  for (let q = 0; q < 4; q++) {
    g.save();
    g.translate(500, 500);
    g.rotate((q * Math.PI) / 2);
    g.translate(-500, -500);
    g.strokeStyle = ink;
    g.lineWidth = 5;
    g.beginPath(); g.moveTo(200, 877); g.lineTo(800, 877); g.stroke();
    g.lineWidth = 2.4;
    g.beginPath(); g.moveTo(200, 823); g.lineTo(800, 823); g.stroke();
    for (const x of [200, 800]) {
      g.beginPath(); g.arc(x, 850, 27, 0, TAU);
      g.fillStyle = "#edc98a"; g.fill();
      g.lineWidth = 2.6; g.stroke();
      g.beginPath(); g.arc(x, 850, 19, 0, TAU);
      g.fillStyle = red; g.fill();
      g.lineWidth = 1.4; g.stroke();
    }
    g.lineWidth = 2.6;                        // arrow to the pocket
    g.beginPath(); g.moveTo(330, 670); g.lineTo(108, 892); g.stroke();
    g.fillStyle = ink;
    g.beginPath(); g.moveTo(92, 908); g.lineTo(104, 876); g.lineTo(124, 896); g.closePath(); g.fill();
    g.beginPath(); g.arc(346, 654, 23, Math.PI * 0.83, Math.PI * 2.67); g.stroke();
    g.beginPath(); g.arc(346, 654, 7, 0, TAU); g.fillStyle = red; g.fill();
    g.restore();
  }

  // centre rose
  g.save();
  g.translate(500, 500);
  g.strokeStyle = ink;
  g.lineWidth = 4; g.beginPath(); g.arc(0, 0, 120, 0, TAU); g.stroke();
  g.lineWidth = 1.6; g.beginPath(); g.arc(0, 0, 111, 0, TAU); g.stroke();
  for (let i = 0; i < 8; i++) {
    g.save();
    g.rotate((i * TAU) / 8);
    g.beginPath();
    g.moveTo(0, -24);
    g.quadraticCurveTo(30, -62, 0, -108);
    g.quadraticCurveTo(-30, -62, 0, -24);
    g.fillStyle = i % 2 ? red : "#5a2a12";
    g.globalAlpha = 0.85;
    g.fill();
    g.globalAlpha = 1;
    g.lineWidth = 1.5;
    g.stroke();
    g.restore();
  }
  g.beginPath(); g.arc(0, 0, 23, 0, TAU); g.fillStyle = red; g.fill(); g.lineWidth = 2; g.stroke();
  g.restore();

  // pockets
  for (const [x, y] of POCKETS) {
    g.beginPath(); g.arc(x, y, 45, 0, TAU);
    const rim = g.createLinearGradient(x - 45, y - 45, x + 45, y + 45);
    rim.addColorStop(0, "#f1cf7a"); rim.addColorStop(0.5, "#9a6a22"); rim.addColorStop(1, "#5a380d");
    g.fillStyle = rim; g.fill();
    g.beginPath(); g.arc(x, y, 38.5, 0, TAU);
    const hole = g.createRadialGradient(x + 7, y + 9, 3, x, y, 39);
    hole.addColorStop(0, "#2c211c"); hole.addColorStop(0.7, "#120b08"); hole.addColorStop(1, "#000");
    g.fillStyle = hole; g.fill();
    g.save();
    g.clip();
    g.strokeStyle = "rgba(235,215,180,0.13)";
    g.lineWidth = 1.6;
    for (let k = -80; k <= 80; k += 13) {
      g.beginPath(); g.moveTo(x + k - 40, y - 40); g.lineTo(x + k + 40, y + 40); g.stroke();
      g.beginPath(); g.moveTo(x + k + 40, y - 40); g.lineTo(x + k - 40, y + 40); g.stroke();
    }
    g.restore();
  }
  return c;
}

const LOOK = {
  white: { edge: "#b98d4c", top: ["#fff6df", "#f0d8a6", "#d5b070"], line: "rgba(130,88,35,0.55)" },
  black: { edge: "#0d0a09", top: ["#6b5d55", "#342b27", "#171210"], line: "rgba(255,235,215,0.22)" },
  queen: { edge: "#7c0a1e", top: ["#ff7d8d", "#e0213f", "#a90f2b"], line: "rgba(255,225,200,0.6)" },
  striker: { edge: "#a97a22", top: ["#ffffff", "#eaf0fb", "#b8c5de"], line: "rgba(38,84,170,0.75)" },
};

function piece(kind, r) {
  const look = LOOK[kind];
  const c = canvas(r * 2 + 2);
  const g = c.getContext("2d");
  g.translate(c.width / 2, c.height / 2);
  g.beginPath(); g.arc(0, 0, r, 0, TAU); g.fillStyle = look.edge; g.fill();
  const top = g.createRadialGradient(-r * 0.35, -r * 0.4, r * 0.05, 0, 0, r);
  look.top.forEach((col, i) => top.addColorStop(i / 2, col));
  g.beginPath(); g.arc(0, 0, r * 0.91, 0, TAU); g.fillStyle = top; g.fill();
  g.strokeStyle = look.line;
  g.lineWidth = Math.max(0.7, r * 0.055);
  for (const k of kind === "striker" ? [0.72, 0.3] : [0.72, 0.55, 0.2]) {
    g.beginPath(); g.arc(0, 0, r * k, 0, TAU); g.stroke();
  }
  if (kind === "striker" || kind === "queen") {
    g.fillStyle = look.line;
    for (let i = 0; i < 6; i++) {
      g.save();
      g.rotate((i * TAU) / 6);
      g.beginPath(); g.ellipse(0, -r * 0.5, r * 0.09, r * 0.17, 0, 0, TAU); g.fill();
      g.restore();
    }
  }
  g.beginPath();                              // light catching the upper edge
  g.arc(0, 0, r * 0.84, Math.PI * 1.08, Math.PI * 1.62);
  g.strokeStyle = kind === "black" ? "rgba(255,255,255,0.35)" : "rgba(255,255,255,0.8)";
  g.lineWidth = Math.max(0.8, r * 0.09);
  g.lineCap = "round";
  g.stroke();
  return c;
}

function shadow(r) {
  const c = canvas(r * 3);
  const g = c.getContext("2d");
  const m = c.width / 2;
  const s = g.createRadialGradient(m, m, r * 0.5, m, m, r * 1.4);
  s.addColorStop(0, "rgba(45,18,0,0.6)");
  s.addColorStop(1, "rgba(45,18,0,0)");
  g.fillStyle = s;
  g.fillRect(0, 0, c.width, c.width);
  return c;
}

export function sprites(scale) {
  const coin = R_COIN * scale;
  return {
    white: piece("white", coin), black: piece("black", coin), queen: piece("queen", coin),
    striker: piece("striker", R_STRIKER * scale), shadow: shadow(coin),
  };
}
