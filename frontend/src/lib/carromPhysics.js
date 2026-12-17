// The browser's copy of `simulate` in backend/app/carrom.py. Keep the two line-for-line equal: only
// + - * / and sqrt in the same order, so both give exactly the same shot. A backend test compares them.
export const SIZE = 1000;
export const R_COIN = 21;
export const R_STRIKER = 27;
export const M_STRIKER = 2.4;
export const R_POCKET = 37;
export const POCKETS = [[32, 32], [968, 32], [32, 968], [968, 968]];
export const DT = 1 / 240;
export const V_MAX = 2900;
export const BASE_Y = 850;
export const BASE_MIN = 200;
export const BASE_MAX = 800;
const FRICTION = 4.2;
const BOUNCE_WALL = 0.72;
const BOUNCE_COIN = 0.93;
const MAX_STEPS = 1800;

const keep = (v, r) => Math.min(SIZE - r, Math.max(r, v));

// One shot that can be advanced a few steps per animation frame. Bodies: {x, y, vx, vy, r, m, alive}.
// `onHit(type, body, strength)` reports 'coin' | 'wall' | 'pocket' for sound and effects.
export function createSim(bodies, onHit = () => {}) {
  let steps = 0;
  let done = false;

  function step() {
    if (done || steps >= MAX_STEPS) { done = true; return; }
    steps += 1;
    let moving = false;
    for (const b of bodies) {
      if (!b.alive || (b.vx === 0 && b.vy === 0)) continue;
      moving = true;
      b.x += b.vx * DT;
      b.y += b.vy * DT;
      const speed = Math.sqrt(b.vx * b.vx + b.vy * b.vy);
      if (speed <= FRICTION) {
        b.vx = 0;
        b.vy = 0;
      } else {
        const k = (speed - FRICTION) / speed;
        b.vx *= k;
        b.vy *= k;
      }
      for (const [px, py] of POCKETS) {
        const dx = b.x - px;
        const dy = b.y - py;
        if (dx * dx + dy * dy < R_POCKET * R_POCKET) {
          b.alive = false;
          b.vx = 0;
          b.vy = 0;
          b.pocket = [px, py];
          onHit('pocket', b, speed);
          break;
        }
      }
      if (!b.alive) continue;
      const r = b.r;
      if (b.x < r) {
        b.x = r;
        b.vx = -b.vx * BOUNCE_WALL;
        onHit('wall', b, Math.abs(b.vx));
      } else if (b.x > SIZE - r) {
        b.x = SIZE - r;
        b.vx = -b.vx * BOUNCE_WALL;
        onHit('wall', b, Math.abs(b.vx));
      }
      if (b.y < r) {
        b.y = r;
        b.vy = -b.vy * BOUNCE_WALL;
        onHit('wall', b, Math.abs(b.vy));
      } else if (b.y > SIZE - r) {
        b.y = SIZE - r;
        b.vy = -b.vy * BOUNCE_WALL;
        onHit('wall', b, Math.abs(b.vy));
      }
    }
    if (!moving) { done = true; return; }
    const n = bodies.length;
    for (let i = 0; i < n; i++) {
      const a = bodies[i];
      if (!a.alive) continue;
      for (let j = i + 1; j < n; j++) {
        const b = bodies[j];
        if (!b.alive || (a.vx === 0 && a.vy === 0 && b.vx === 0 && b.vy === 0)) continue;
        let dx = b.x - a.x;
        const dy = b.y - a.y;
        const reach = a.r + b.r;
        const d2 = dx * dx + dy * dy;
        if (d2 >= reach * reach) continue;
        let d = Math.sqrt(d2);
        if (d === 0) {
          d = 1;
          dx = 1;
        }
        const nx = dx / d;
        const ny = dy / d;
        const total = a.m + b.m;
        const push = reach - d;
        a.x = keep(a.x - nx * push * (b.m / total), a.r);
        a.y = keep(a.y - ny * push * (b.m / total), a.r);
        b.x = keep(b.x + nx * push * (a.m / total), b.r);
        b.y = keep(b.y + ny * push * (a.m / total), b.r);
        const rel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
        if (rel < 0) {
          const imp = -(1 + BOUNCE_COIN) * rel / (1 / a.m + 1 / b.m);
          a.vx -= imp / a.m * nx;
          a.vy -= imp / a.m * ny;
          b.vx += imp / b.m * nx;
          b.vy += imp / b.m * ny;
          onHit('coin', b, -rel);
        }
      }
    }
  }

  return { step, get done() { return done; }, get steps() { return steps; } };
}

export const coinBody = (c) => ({ id: c.id, kind: c.kind, x: c.x, y: c.y, vx: 0, vy: 0, r: R_COIN, m: 1, alive: true });
export const strikerBody = (x, y, vx = 0, vy = 0) =>
  ({ id: 'striker', kind: 'striker', x, y, vx, vy, r: R_STRIKER, m: M_STRIKER, alive: true });

// `side` is how many quarter turns the player sits from the bottom edge.
export function toBoard(x, y, side) {
  for (let i = 0; i < side; i++) [x, y] = [SIZE - y, x];
  return [x, y];
}
export function fromBoard(x, y, side) {
  for (let i = 0; i < side; i++) [x, y] = [y, SIZE - x];
  return [x, y];
}
