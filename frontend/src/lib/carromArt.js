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

export function boardLayer(px) {
  const c = canvas(px);
  const g = c.getContext("2d");
  const k = px / FULL;
  g.scale(k, k);

  // dark rim
  rounded(g, 0, 0, FULL, FULL, 66);
  const rim = g.createLinearGradient(0, 0, 0, FULL);
  rim.addColorStop(0, "#3a2717"); rim.addColorStop(0.5, "#24170d"); rim.addColorStop(1, "#150c06");
  g.fillStyle = rim; g.fill();
  g.strokeStyle = "rgba(255,214,160,0.2)"; g.lineWidth = 2.5;
  rounded(g, 2, 2, FULL - 4, FULL - 4, 64); g.stroke();

  // worn wood
  g.translate(FRAME, FRAME);
  rounded(g, 0, 0, SIZE, SIZE, 46);
  g.save();
  g.clip();
  const wood = g.createRadialGradient(480, 470, 120, 500, 500, 740);
  wood.addColorStop(0, "#b5824a"); wood.addColorStop(0.5, "#a36d3b"); wood.addColorStop(0.8, "#8a532d"); wood.addColorStop(1, "#683a1f");
  g.fillStyle = wood;
  g.fillRect(0, 0, SIZE, SIZE);
  grain(g, 0, 0, SIZE, SIZE, { lines: 260, color: "#3f1f0c", seed: 77, vertical: true, wave: 12 });
  grain(g, 0, 0, SIZE, SIZE, { lines: 90, color: "#f0c98f", seed: 31, vertical: true, wave: 18 });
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
  g.strokeStyle = "#150c06";
  g.lineWidth = 8;
  rounded(g, -4, -4, SIZE + 8, SIZE + 8, 50); g.stroke();
  g.restore();

  // printed markings, one quarter at a time
  const ink = "rgba(66,26,16,0.72)";
  const red = "#b0412f";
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
      g.fillStyle = "#8f5a32"; g.fill();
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

const LOOK = {
  white: { edge: "#b59a80", base: ["#fff8ec", "#f3dfc9", "#d9bda1"], dark: "rgba(140,98,66,0.55)", light: "rgba(255,255,255,0.95)" },
  black: { edge: "#0a0a0b", base: ["#4b4c50", "#2b2c2f", "#151517"], dark: "rgba(0,0,0,0.75)", light: "rgba(255,255,255,0.3)" },
  queen: { edge: "#8c0710", base: ["#ff4c4f", "#ea1820", "#b90a14"], dark: "rgba(110,0,10,0.6)", light: "rgba(255,190,180,0.75)" },
  striker: { edge: "#b9a795", base: ["#ffffff", "#fbf3ea", "#e6d8ca"], dark: "rgba(190,160,135,0.6)", light: "#ffffff" },
};

function piece(kind, r) {
  const look = LOOK[kind];
  const c = canvas(r * 2 + 2);
  const g = c.getContext("2d");
  g.translate(c.width / 2, c.height / 2);
  const disc = (f, fill) => { g.beginPath(); g.arc(0, 0, r * f, 0, TAU); g.fillStyle = fill; g.fill(); };
  // a turned ridge: lit along the top on one side of the groove, dark on the other
  const ridge = (f, w) => {
    g.lineWidth = Math.max(0.6, r * w);
    const a = g.createLinearGradient(0, -r * f, 0, r * f);
    a.addColorStop(0, look.dark); a.addColorStop(1, look.light);
    g.strokeStyle = a;
    g.beginPath(); g.arc(0, 0, r * f, 0, TAU); g.stroke();
    const b = g.createLinearGradient(0, -r * f, 0, r * f);
    b.addColorStop(0, look.light); b.addColorStop(1, look.dark);
    g.strokeStyle = b;
    g.beginPath(); g.arc(0, 0, r * (f - w), 0, TAU); g.stroke();
  };
  disc(1, look.edge);
  const top = g.createLinearGradient(0, -r, 0, r);
  look.base.forEach((col, i) => top.addColorStop(i / 2, col));
  disc(0.95, top);
  ridge(0.86, 0.06);
  if (kind === "striker") {
    g.strokeStyle = "#dd7a3c";
    g.lineWidth = Math.max(0.7, r * 0.045);
    for (let ring = 0; ring < 2; ring++) {
      for (let i = 0; i < 8; i++) {
        g.save();
        g.rotate(((i + ring / 2) * TAU) / 8);
        g.beginPath(); g.ellipse(0, -r * (ring ? 0.27 : 0.41), r * (ring ? 0.09 : 0.12), r * (ring ? 0.15 : 0.19), 0, 0, TAU); g.stroke();
        g.restore();
      }
    }
    disc(0.1, "#dd7a3c");
  } else {
    ridge(0.62, 0.06);
    ridge(0.34, 0.05);
  }
  return c;
}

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

export function sprites(scale) {
  const coin = R_COIN * scale;
  return {
    white: piece("white", coin), black: piece("black", coin), queen: piece("queen", coin),
    striker: piece("striker", R_STRIKER * scale), shadow: shadow(coin),
  };
}
