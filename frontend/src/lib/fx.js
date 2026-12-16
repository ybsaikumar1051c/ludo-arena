// Canvas particle engine. One fixed pool of particles is reused forever, so effects create no
// garbage and no React renders. Motion is semi-implicit Euler with drag and gravity, stepped by
// real elapsed time, and the loop stops completely when nothing is alive.

export const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const TAU = Math.PI * 2;
const rand = (a, b) => a + Math.random() * (b - a);
const pick = (list) => list[(Math.random() * list.length) | 0];

export class Fx {
  constructor(canvas, { pool = 420 } = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.pool = Array.from({ length: pool }, () => ({ life: 0 }));
    this.next = 0;
    this.raf = 0;
    this.last = 0;
    this.timers = new Set();
    this.frame = this.frame.bind(this);
    this.resize();
  }

  /** Match the canvas to its CSS size. Pixel density is capped so big phones stay fast. */
  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.w = this.canvas.clientWidth;
    this.h = this.canvas.clientHeight;
    this.canvas.width = Math.round(this.w * dpr);
    this.canvas.height = Math.round(this.h * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  spawn(p) {
    const o = this.pool[this.next];              // ring buffer: the oldest particle is recycled
    this.next = (this.next + 1) % this.pool.length;
    o.shape = "dot"; o.x = 0; o.y = 0; o.vx = 0; o.vy = 0; o.g = 0; o.drag = 0;
    o.size = 4; o.grow = 0; o.rot = 0; o.vr = 0; o.life = 0.6; o.color = "#fff"; o.alpha = 1; o.flip = 0;
    Object.assign(o, p);
    o.max = o.life;
    if (!this.raf) { this.last = performance.now(); this.raf = requestAnimationFrame(this.frame); }
  }

  frame(now) {
    const dt = Math.min(0.034, (now - this.last) / 1000);
    this.last = now;
    const { ctx } = this;
    ctx.clearRect(0, 0, this.w, this.h);
    let alive = 0;
    for (const p of this.pool) {
      if (p.life <= 0) continue;
      p.life -= dt;
      if (p.life <= 0) continue;
      alive++;
      const k = Math.exp(-p.drag * dt);
      p.vx *= k; p.vy = p.vy * k + p.g * dt;
      p.x += p.vx * dt; p.y += p.vy * dt;
      p.rot += p.vr * dt; p.size += p.grow * dt;
      draw(ctx, p, p.life / p.max);
    }
    ctx.globalAlpha = 1;
    this.raf = alive ? requestAnimationFrame(this.frame) : 0;
  }

  later(ms, fn) {
    const id = setTimeout(() => { this.timers.delete(id); fn(); }, ms);
    this.timers.add(id);
  }

  destroy() {
    cancelAnimationFrame(this.raf);
    this.timers.forEach(clearTimeout);
    this.pool.forEach((p) => { p.life = 0; });
  }

  // ------------------------------------------------------------- effects
  ring(x, y, color, radius, life = 0.5, width = 4) {
    this.spawn({ shape: "ring", x, y, color, size: radius * 0.15, grow: radius / life, life, width });
  }

  /** A tile lighting up as a token lands on it. */
  tile(x, y, color, size) {
    this.spawn({ shape: "tile", x, y, color, size: size * 0.46, grow: size * 0.22, life: 0.38, alpha: 0.75 });
  }

  dust(x, y, color, unit) {
    for (let i = 0; i < 5; i++) {
      const a = rand(Math.PI * 1.05, Math.PI * 1.95);
      const v = rand(1.2, 3.2) * unit;
      this.spawn({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, g: 9 * unit, drag: 2, color, size: rand(0.05, 0.1) * unit, life: rand(0.25, 0.42) });
    }
  }

  burst(x, y, colors, unit, n = 34, power = 9) {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + rand(-0.1, 0.1);
      const v = rand(0.35, 1) * power * unit;
      const streak = i % 3 === 0;
      this.spawn({
        shape: streak ? "streak" : i % 3 === 1 ? "chip" : "dot",
        x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, g: streak ? 0 : 12 * unit, drag: streak ? 5 : 3,
        rot: rand(0, TAU), vr: rand(-12, 12), color: pick(colors),
        size: (streak ? 0.05 : rand(0.07, 0.15)) * unit, life: rand(0.45, 0.9),
      });
    }
  }

  stars(x, y, colors, unit, n = 18) {
    for (let i = 0; i < n; i++) {
      const a = -Math.PI / 2 + rand(-0.75, 0.75);
      const v = rand(5, 11) * unit;
      this.spawn({
        shape: "star", x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, g: 14 * unit, drag: 0.8,
        rot: rand(0, TAU), vr: rand(-7, 7), color: pick(colors), size: rand(0.13, 0.26) * unit, life: rand(0.8, 1.35),
      });
    }
  }

  /** One firework: an even shell of sparks slowed by air drag, so it blooms and then droops. */
  firework(x, y, colors, unit = 22) {
    const c = pick(colors);
    const n = 40;
    this.ring(x, y, c, unit * 4, 0.45, 3);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU;
      const v = (i % 2 ? 11 : 17) * unit * rand(0.85, 1);
      this.spawn({
        shape: "streak", x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, g: 6 * unit, drag: 2.6,
        color: i % 4 === 0 ? "#fff" : c, size: 0.11 * unit, life: rand(0.9, 1.4),
      });
    }
  }

  confetti(colors, n = 60) {
    for (let i = 0; i < n; i++) {
      this.spawn({
        shape: "paper", x: rand(0, this.w), y: rand(-this.h * 0.35, -10), vx: rand(-30, 30), vy: rand(60, 160),
        g: 130, drag: 0.9, rot: rand(0, TAU), vr: rand(-5, 5), flip: rand(4, 10),
        color: pick(colors), size: rand(5, 9), life: rand(3, 5),
      });
    }
  }
}

function draw(ctx, p, t) {
  ctx.globalAlpha = p.alpha * Math.min(1, t * 2);
  ctx.fillStyle = p.color;
  switch (p.shape) {
    case "ring":
      ctx.strokeStyle = p.color;
      ctx.lineWidth = p.width * t;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, TAU); ctx.stroke();
      return;
    case "tile":
      ctx.globalAlpha = p.alpha * t;
      ctx.fillRect(p.x - p.size, p.y - p.size, p.size * 2, p.size * 2);
      return;
    case "streak": {
      ctx.strokeStyle = p.color;
      ctx.lineWidth = p.size * 2 * t;
      ctx.lineCap = "round";
      ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x - p.vx * 0.045, p.y - p.vy * 0.045); ctx.stroke();
      return;
    }
    case "chip":
    case "paper":
    case "star": {
      ctx.save();
      ctx.translate(p.x, p.y); ctx.rotate(p.rot);
      if (p.shape === "star") starPath(ctx, p.size);
      else {
        const s = p.size;
        const squash = p.flip ? Math.cos(p.life * p.flip) : 1;    // paper turning over as it falls
        ctx.beginPath(); ctx.rect(-s / 2, (-s * 0.8) * squash, s, s * 1.6 * squash);
      }
      ctx.fill();
      ctx.restore();
      return;
    }
    default:
      ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(0, p.size * (0.4 + 0.6 * t)), 0, TAU); ctx.fill();
  }
}

function starPath(ctx, r) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = (Math.PI / 5) * i - Math.PI / 2;
    const rr = i % 2 ? r * 0.48 : r;
    ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
  }
  ctx.closePath();
}

// ------------------------------------------------------------------ event bus
// The animation queue announces what happened on the board; the board draws it.
// This skips React state entirely, so an effect never re-renders the game.
const listeners = new Set();
export const boardFx = {
  emit(e) { listeners.forEach((l) => l(e)); },
  on(l) { listeners.add(l); return () => listeners.delete(l); },
};
