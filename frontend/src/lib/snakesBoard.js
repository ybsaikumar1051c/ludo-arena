// Geometry and looks of a Snakes & Ladders board. One unit is one square; (0,0) is the top-left corner.
// Boards are the plain data checked by backend/app/snakes.py; `cell` here must match `cell` there.

export const COLOURS = ["#16a34a", "#dc2626", "#2563eb", "#9333ea", "#ea580c", "#0d9488", "#db2777", "#ca8a04"];
export const SNAKE_STYLES = ["stripes", "dots", "diamonds", "plain"];
export const LADDER_STYLES = ["wood", "metal", "rope", "neon"];

const links = (pairs, styles) => pairs.map(([from, to], i) =>
  ({ from, to, color: COLOURS[i % COLOURS.length], style: styles[i % styles.length] }));

export const CLASSIC = {
  w: 10, h: 10, numbering: "zigzag", corner: "bl", theme: "classic",
  snakes: links([[27, 5], [40, 3], [43, 18], [54, 31], [66, 45], [76, 58], [89, 53], [99, 41]], SNAKE_STYLES),
  ladders: links([[4, 25], [13, 46], [33, 49], [42, 63], [50, 69], [62, 81], [74, 92]], ["wood"]),
};

// squares: repeated along the path; bg: frame and page behind; ink: numbers; night: dark squares
export const THEMES = {
  classic: { label: "Classic", squares: ["#fff6dc", "#ffd166", "#8ee3c8", "#ff9f8a", "#a5c8ff"], bg: "#24408e", ink: "#1b2a57" },
  cartoon: { label: "Cartoon", squares: ["#fff04d", "#4dd8ff", "#ff7ab8", "#9bf25c", "#ffffff"], bg: "#ff5d3a", ink: "#23124a" },
  jungle: { label: "Jungle", squares: ["#dff0b4", "#a9d66f", "#c9e48f", "#8cc356", "#f0e6b0"], bg: "#1f5a2e", ink: "#173d18" },
  fantasy: { label: "Fantasy", squares: ["#f3e3ff", "#cfa9ff", "#ffd0ee", "#b4c4ff", "#fff3c4"], bg: "#54249c", ink: "#331463" },
  space: { label: "Space", squares: ["#1c2466", "#2b3691", "#432b8a", "#1b4380", "#372062"], bg: "#080b26", ink: "#e6ebff", night: true },
  underwater: { label: "Underwater", squares: ["#d3f6ff", "#8fe0f2", "#b4f0e0", "#6fcbe8", "#e9fbf2"], bg: "#05607f", ink: "#063f58" },
  kids: { label: "Kids", squares: ["#ffffff", "#ffc2d6", "#c3e8ff", "#fff0a8", "#caf5c4"], bg: "#ff8a3d", ink: "#443062" },
  modern: { label: "Modern", squares: ["#eef1f7", "#d5dcea", "#c3cde2", "#e3e8f2", "#b5c1da"], bg: "#1d2940", ink: "#22304d" },
  festival: { label: "Festival", squares: ["#ffe7b0", "#ffb04a", "#ff7a66", "#ffd75e", "#ff9ec0"], bg: "#8d0f43", ink: "#4d0b28" },
  candy: { label: "Candy", squares: ["#fff0f7", "#ffb9d9", "#bdf3e4", "#ffe3a6", "#d9c8ff"], bg: "#e2418c", ink: "#5f1746" },
};

/** Square number -> column, row (row 0 at the top) and the centre of the square. */
export function cell(board, n) {
  const up = Math.floor((n - 1) / board.w);
  let along = (n - 1) % board.w;
  if (board.numbering === "zigzag" && up % 2) along = board.w - 1 - along;
  const corner = board.corner || "bl";
  const col = corner[1] === "l" ? along : board.w - 1 - along;
  const row = corner[0] === "b" ? board.h - 1 - up : up;
  return { col, row, x: col + 0.5, y: row + 0.5 };
}

export function numberAt(board, col, row) {
  const corner = board.corner || "bl";
  const up = corner[0] === "b" ? board.h - 1 - row : row;
  let along = corner[1] === "l" ? col : board.w - 1 - col;
  if (board.numbering === "zigzag" && up % 2) along = board.w - 1 - along;
  return up * board.w + along + 1;
}

const r3 = (v) => Math.round(v * 1000) / 1000;

export const snakeWaves = (size) => Math.max(1, Math.round(size / 2.6));
export const snakeSide = (link) => ((link.from + link.to) % 2 ? 1 : -1);

/**
 * Every piece on its way from one board to the next, `t` from 0 to 1. Pieces keep their order,
 * so each one glides to its new place; snakes slither as they go.
 */
export function boardBetween(from, to, t) {
  const e = t * t * (3 - 2 * t);
  const mix = (p, q) => ({ x: p.x + (q.x - p.x) * e, y: p.y + (q.y - p.y) * e });
  const move = (key) => to[key].map((link, i) => {
    const was = from[key][i] || link;
    const a = mix(cell(from, was.from), cell(to, link.from));
    const b = mix(cell(from, was.to), cell(to, link.to));
    if (key === "ladders") return { ...link, a, b };
    const size = (l) => Math.hypot(cell(to, l.to).x - cell(to, l.from).x, cell(to, l.to).y - cell(to, l.from).y);
    return { ...link, a, b, waves: snakeWaves(size(was)) + (snakeWaves(size(link)) - snakeWaves(size(was))) * e,
      side: snakeSide(was) + (snakeSide(link) - snakeSide(was)) * e, phase: Math.sin(t * Math.PI) * 9 };
  });
  // a new board's colours come in half way, while everything is on the move
  return { ...to, theme: t < 0.5 ? from.theme : to.theme, snakes: move("snakes"), ladders: move("ladders") };
}

/**
 * The body of a snake from head to tail: a straight line bent by a sine wave that fades at both ends.
 * Returns {points: [{x, y}], d, width, length, head: {x, y, angle}}; the angle points out of the mouth.
 */
export function snakePath(board, link) {
  const a = link.a || cell(board, link.from);       // a and b: drawn between squares while the board changes
  const b = link.b || cell(board, link.to);
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const size = Math.hypot(dx, dy) || 1;
  const nx = -dy / size;
  const ny = dx / size;
  const waves = link.waves ?? snakeWaves(size);
  const side = link.side ?? snakeSide(link);
  const swing = Math.min(0.42, 0.12 + size * 0.055) * side;
  const n = Math.max(14, Math.round(size * 9));
  const points = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const ease = Math.min(1, t * 5, (1 - t) * 4);
    const off = Math.sin(t * Math.PI * 2 * waves * 0.75 + (link.phase || 0)) * swing * ease;
    points.push({
      x: Math.min(board.w - 0.14, Math.max(0.14, a.x + dx * t + nx * off)),
      y: Math.min(board.h - 0.14, Math.max(0.14, a.y + dy * t + ny * off)),
    });
  }
  let length = 0;
  for (let i = 1; i <= n; i++) length += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
  // quadratic curves through the midpoints
  let d = `M${r3(points[0].x)} ${r3(points[0].y)}`;
  for (let i = 1; i < n; i++) {
    const p = points[i];
    const q = points[i + 1];
    d += `Q${r3(p.x)} ${r3(p.y)} ${r3((p.x + q.x) / 2)} ${r3((p.y + q.y) / 2)}`;
  }
  d += `L${r3(points[n].x)} ${r3(points[n].y)}`;
  const near = points[2];
  return {
    points, d, length, width: Math.min(0.26, 0.17 + size * 0.012),
    head: { x: a.x, y: a.y, angle: (Math.atan2(a.y - near.y, a.x - near.x) * 180) / Math.PI },
  };
}

/** Rails and rungs. `rungs` run from the bottom to the top; `at(t)` is the middle of the ladder. */
export function ladderGeometry(board, link) {
  const a = link.a || cell(board, link.from);
  const b = link.b || cell(board, link.to);
  const size = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  const ux = (b.x - a.x) / size;
  const uy = (b.y - a.y) / size;
  const half = Math.min(0.24, 0.17 + size * 0.008);
  const over = 0.16;                                   // the rails stick out a little
  const nx = -uy * half;
  const ny = ux * half;
  const from = { x: a.x - ux * over, y: a.y - uy * over };
  const to = { x: b.x + ux * over, y: b.y + uy * over };
  const count = Math.max(2, Math.round(size / 0.42));
  const rungs = Array.from({ length: count }, (_, i) => {
    const t = (i + 0.5) / count;
    const x = a.x + (b.x - a.x) * t;
    const y = a.y + (b.y - a.y) * t;
    return { x1: x + nx, y1: y + ny, x2: x - nx, y2: y - ny, x, y };
  });
  return {
    rails: [
      { x1: from.x + nx, y1: from.y + ny, x2: to.x + nx, y2: to.y + ny },
      { x1: from.x - nx, y1: from.y - ny, x2: to.x - nx, y2: to.y - ny },
    ],
    rungs, length: size, half,
    at: (t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }),
  };
}
