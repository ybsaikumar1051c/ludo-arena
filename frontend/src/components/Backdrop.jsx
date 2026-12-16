import { useEffect, useRef } from "react";
import { COLORS, DARK, HEX, LIGHT } from "../lib/board.js";
import { reducedMotion } from "../lib/fx.js";

/** Pre-drawn pawn or die face, so each frame only copies images. */
function sprite(i) {
  const c = document.createElement("canvas");
  c.width = c.height = 96;
  const g = c.getContext("2d");
  const color = COLORS[i % 4];
  if (i % 8 < 4) {
    g.fillStyle = HEX[color];
    g.beginPath();
    g.moveTo(37, 42); g.quadraticCurveTo(36, 62, 22, 80); g.quadraticCurveTo(48, 94, 74, 80); g.quadraticCurveTo(60, 62, 59, 42);
    g.fill();
    g.fillStyle = DARK[color]; g.beginPath(); g.ellipse(48, 46, 18, 6, 0, 0, 7); g.fill();
    g.fillStyle = HEX[color]; g.beginPath(); g.arc(48, 27, 21, 0, 7); g.fill();
    g.fillStyle = LIGHT[color]; g.beginPath(); g.ellipse(40, 18, 8, 5, -0.6, 0, 7); g.fill();
  } else {
    g.fillStyle = HEX[color];
    g.beginPath(); g.roundRect(12, 12, 72, 72, 18); g.fill();
    g.fillStyle = "#fff";
    const pips = [[[48, 48]], [[32, 32], [64, 64]], [[30, 30], [48, 48], [66, 66]], [[32, 32], [64, 32], [32, 64], [64, 64]]][i % 4];
    pips.forEach(([x, y]) => { g.beginPath(); g.arc(x, y, 8, 0, 7); g.fill(); });
  }
  return c;
}

/** Wallpaper with pieces drifting on a flow field: a smooth swirling current made of layered
 *  sine waves. Pointer movement pushes pieces aside. Stops completely when `active` is false. */
export default function Backdrop({ active }) {
  const ref = useRef(null);
  useEffect(() => {
    if (!active) return undefined;
    const canvas = ref.current;
    const ctx = canvas.getContext("2d");
    let w, h, raf = 0, last = performance.now();
    const pointer = { x: -999, y: -999 };
    const size = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      w = canvas.clientWidth; h = canvas.clientHeight;
      canvas.width = w * dpr; canvas.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    size();
    const sprites = Array.from({ length: 8 }, (_, i) => sprite(i));
    const count = Math.round(Math.min(26, 10 + (w * h) / 60000));
    const items = Array.from({ length: count }, (_, i) => {
      const depth = 0.35 + (i / count) * 0.65;
      return { x: Math.random() * w, y: Math.random() * h, vx: 0, vy: 0, depth, size: 16 + depth * 34, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 0.7, img: sprites[i % 8] };
    });
    const flow = (x, y, t) =>
      Math.sin(x * 0.0042 + t * 0.11) + Math.sin(y * 0.0051 - t * 0.09) + Math.sin((x + y) * 0.0027 + t * 0.06);

    const draw = (now) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const t = now / 1000;
      ctx.clearRect(0, 0, w, h);
      for (const p of items) {
        const a = flow(p.x, p.y, t) * 1.5;
        const ease = 1 - Math.exp(-1.4 * dt);
        p.vx += (Math.cos(a) * 26 * p.depth - p.vx) * ease;
        p.vy += ((Math.sin(a) * 22 - 14) * p.depth - p.vy) * ease;
        const dx = p.x - pointer.x, dy = p.y - pointer.y, d2 = dx * dx + dy * dy;
        if (d2 < 14000) {
          const push = (1 - d2 / 14000) * 420 * dt / (Math.sqrt(d2) + 1);
          p.vx += dx * push; p.vy += dy * push;
        }
        p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt;
        const m = p.size;
        if (p.x < -m) p.x = w + m; else if (p.x > w + m) p.x = -m;
        if (p.y < -m) p.y = h + m; else if (p.y > h + m) p.y = -m;
        ctx.globalAlpha = 0.12 + p.depth * 0.4;
        ctx.save();
        ctx.translate(p.x, p.y); ctx.rotate(p.rot);
        ctx.drawImage(p.img, -p.size / 2, -p.size / 2, p.size, p.size);
        ctx.restore();
      }
      raf = reducedMotion() ? 0 : requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    const move = (e) => { pointer.x = e.clientX; pointer.y = e.clientY; };
    const resize = () => { size(); if (!raf) draw(performance.now()); };
    window.addEventListener("pointermove", move, { passive: true });
    window.addEventListener("resize", resize);
    return () => {
      cancelAnimationFrame(raf);
      ctx.clearRect(0, 0, w, h);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("resize", resize);
    };
  }, [active]);
  return <div className="bg"><canvas ref={ref} aria-hidden /></div>;
}
