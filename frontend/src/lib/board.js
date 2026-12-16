// Board geometry on a 15x15 grid. (col, row), row 0 at the top.
// Clockwise turn order; bases: red bottom-left, green top-left, yellow top-right, blue bottom-right.

export const COLORS = ["red", "green", "yellow", "blue"];
export const HEX = { red: "#ff3d52", green: "#12b76a", yellow: "#ffbf1f", blue: "#2a86ff" };
export const LIGHT = { red: "#ffb3ba", green: "#9df0c6", yellow: "#ffe9a6", blue: "#b3d4ff" };
export const DARK = { red: "#b3142b", green: "#067647", yellow: "#c27f00", blue: "#0f4fb8" };
export const START = { red: 0, green: 13, yellow: 26, blue: 39 };
export const HOME = 56;
export const QUAD_INDEX = { red: 0, green: 1, yellow: 2, blue: 3 }; // 0 BL, 1 TL, 2 TR, 3 BR

const seg = (pts) => pts;
// 52 shared squares, index 0 = red's start square.
export const TRACK = seg([
  [6, 13], [6, 12], [6, 11], [6, 10], [6, 9],
  [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8],
  [0, 7],
  [0, 6], [1, 6], [2, 6], [3, 6], [4, 6], [5, 6],
  [6, 5], [6, 4], [6, 3], [6, 2], [6, 1], [6, 0],
  [7, 0],
  [8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5],
  [9, 6], [10, 6], [11, 6], [12, 6], [13, 6], [14, 6],
  [14, 7],
  [14, 8], [13, 8], [12, 8], [11, 8], [10, 8], [9, 8],
  [8, 9], [8, 10], [8, 11], [8, 12], [8, 13], [8, 14],
  [7, 14],
  [6, 14],
]);

export const HOME_COL = {
  red: [[7, 13], [7, 12], [7, 11], [7, 10], [7, 9]],
  green: [[1, 7], [2, 7], [3, 7], [4, 7], [5, 7]],
  yellow: [[7, 1], [7, 2], [7, 3], [7, 4], [7, 5]],
  blue: [[13, 7], [12, 7], [11, 7], [10, 7], [9, 7]],
};

export const QUAD_ORIGIN = { red: [0, 9], green: [0, 0], yellow: [9, 0], blue: [9, 9] };
export const SAFE = new Set([0, 8, 13, 21, 26, 34, 39, 47]);
export const STARS = new Set([8, 21, 34, 47]);

const FINISH = { red: [7.5, 8.5], green: [6.5, 7.5], yellow: [7.5, 6.5], blue: [8.5, 7.5] };
const FINISH_SPREAD = [-0.6, -0.2, 0.2, 0.6];

export function baseSlot(color, idx) {
  const [ox, oy] = QUAD_ORIGIN[color];
  return [ox + (idx % 2 ? 4 : 2), oy + (idx < 2 ? 2 : 4)];
}

/** Continuous board coordinate (centre of the token) for a relative position. */
export function posToPoint(color, pos, idx) {
  if (pos < 0) return baseSlot(color, idx);
  if (pos >= HOME) {
    const [x, y] = FINISH[color];
    const d = FINISH_SPREAD[idx];
    return color === "red" || color === "yellow" ? [x + d, y] : [x, y + d];
  }
  const [c, r] = pos <= 50 ? TRACK[(START[color] + pos) % 52] : HOME_COL[color][pos - 51];
  return [c + 0.5, r + 0.5];
}

/** Every intermediate point a token visits going from `from` to `to`. */
export function pathPoints(color, from, to, idx) {
  if (from < 0) return [posToPoint(color, from, idx), posToPoint(color, 0, idx)];
  if (to < 0) {                          // captured: back over every square it came from
    const back = [];
    for (let p = from; p >= 0; p--) back.push(posToPoint(color, p, idx));
    return [...back, posToPoint(color, -1, idx)];
  }
  const pts = [];
  for (let p = from; p <= to; p++) pts.push(posToPoint(color, p, idx));
  return pts;
}

/** Rotate a continuous point by k quarter-turns counter-clockwise (so player k sits bottom-left). */
export function rotate([u, v], k) {
  let x = u, y = v;
  for (let i = 0; i < ((k % 4) + 4) % 4; i++) [x, y] = [y, 15 - x];
  return [x, y];
}

export const cellKey = (color, pos, idx) => {
  if (pos < 0) return `base-${color}-${idx}`;
  if (pos >= HOME) return `home-${color}-${idx}`;
  if (pos <= 50) return `t${(START[color] + pos) % 52}`;
  return `h-${color}-${pos}`;
};
