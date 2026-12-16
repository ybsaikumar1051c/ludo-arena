// Token movement as precomputed keyframes for the browser's animation engine. Everything is
// transform/opacity only, so it runs on the GPU thread and stays smooth even while React is busy.
// The ground position, the lift and the shadow are separate layers of one token.

export const STEP_MS = 140;
const CONTACT = 0.16;                  // share of each hop spent squashed on the ground

const at = ([x, y], s = 1) => `translate3d(${x.toFixed(2)}px,${y.toFixed(2)}px,0) scale(${s.toFixed(3)})`;
const smooth = (t) => t * t * (3 - 2 * t);

/** Hop square by square: a ballistic arc per square with squash on landing, stretch in flight. */
export function hopFrames(points, cell, fromScale) {
  const n = points.length - 1;
  const ground = [], lift = [], shadow = [];
  const SAMPLES = 6;
  for (let i = 0; i < n; i++) {
    const [ax, ay] = points[i], [bx, by] = points[i + 1];
    for (let s = i ? 1 : 0; s <= SAMPLES; s++) {
      const u = s / SAMPLES;
      const offset = (i + u) / n;
      const fly = Math.min(1, Math.max(0, (u - CONTACT / 2) / (1 - CONTACT)));
      const m = smooth(fly);
      const h = 4 * fly * (1 - fly);
      const grounded = h === 0;
      const sx = grounded ? 1.14 : 1 - 0.07 * h, sy = grounded ? 0.84 : 1 + 0.1 * h;
      const scale = i === 0 ? fromScale + (1 - fromScale) * u : 1;
      ground.push({ offset, transform: at([ax + (bx - ax) * m, ay + (by - ay) * m], scale) });
      lift.push({ offset, transform: `translate3d(0,${(-h * cell * 0.62).toFixed(2)}px,0) scale(${sx.toFixed(3)},${sy.toFixed(3)})` });
      shadow.push({ offset, transform: `scale(${(1 - h * 0.35).toFixed(3)})`, opacity: 1 - h * 0.45 });
    }
  }
  return { ground, lift, shadow, duration: n * STEP_MS };
}

/** How long a captured token takes to race back along `points`. */
export const rewindMs = (points) => Math.min(800, 380 + points.length * 14);

/** Captured token: races back over the squares it came from. Distance is measured along the
 *  route (arc length), so its speed is continuous no matter how many corners it takes. */
export function rewindFrames(points, cell, fromScale) {
  const lens = [0];
  for (let i = 1; i < points.length; i++) {
    lens.push(lens[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]));
  }
  const total = lens[lens.length - 1] || 1;
  const N = 44;
  const ground = [], lift = [], shadow = [];
  let seg = 1;
  for (let s = 0; s <= N; s++) {
    const u = s / N;
    const d = total * smooth(u);
    while (seg < points.length - 1 && lens[seg] < d) seg++;
    const k = (d - lens[seg - 1]) / (lens[seg] - lens[seg - 1] || 1);
    const [ax, ay] = points[seg - 1], [bx, by] = points[seg];
    const h = Math.sin(Math.PI * u);
    ground.push({ offset: u, transform: at([ax + (bx - ax) * k, ay + (by - ay) * k], fromScale + (1 - fromScale) * u) });
    lift.push({ offset: u, transform: `translate3d(0,${(-h * cell * 0.5).toFixed(2)}px,0) rotate(${(-720 * smooth(u)).toFixed(1)}deg) scale(${(1 - 0.22 * h).toFixed(3)})` });
    shadow.push({ offset: u, transform: `scale(${(1 - h * 0.4).toFixed(3)})`, opacity: 1 - h * 0.5 });
  }
  return { ground, lift, shadow, duration: rewindMs(points) };
}

export const restAt = at;
