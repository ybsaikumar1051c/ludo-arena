// 8-Ball Pool table: draws the table and balls on a canvas, lets the shooter aim, set power and spin,
// place the cue ball in hand, and replays the shots the server simulated (frames + events for sounds).
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useAnimationControls } from "framer-motion";
import { Fx, reducedMotion } from "../lib/fx.js";
import { poolSound } from "../lib/poolSound.js";
import "../pool.css";

const M = 52;                                   // rail + frame around the playing surface, in table units
const COLORS = {
  0: "#f6f3ea", 1: "#f4c20d", 2: "#1d4fd8", 3: "#d7262b", 4: "#6d28a8", 5: "#f2731b", 6: "#168246", 7: "#7c1d22", 8: "#121212",
};
const ballColor = (n) => COLORS[n > 8 ? n - 8 : n];
const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
/** Table units -> canvas pixels at scale k. Vertical: rotated so the head string (small x) is at the bottom. */
const mat = (T, vert, k) => (vert ? [0, -k, k, 0, M * k, (T.w + M) * k] : [k, 0, 0, k, M * k, M * k]);
const toScr = (T, vert, s, x, y) => (vert ? [(y + M) * s, (T.w - x + M) * s] : [(x + M) * s, (y + M) * s]);

function sprite(n, r) {
  const size = Math.ceil(r * 2 + 6);
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d");
  g.translate(size / 2, size / 2);
  g.save();
  g.beginPath(); g.arc(0, 0, r, 0, TAU); g.clip();
  if (n === 0) {
    g.fillStyle = "#fffef8"; g.fillRect(-r, -r, 2 * r, 2 * r);
  } else if (n > 8) {
    g.fillStyle = "#fbf9f1"; g.fillRect(-r, -r, 2 * r, 2 * r);
    g.fillStyle = ballColor(n); g.fillRect(-r, -r * 0.62, 2 * r, r * 1.24);
  } else {
    g.fillStyle = ballColor(n); g.fillRect(-r, -r, 2 * r, 2 * r);
  }
  if (n > 0) {
    g.fillStyle = "#ffffff";
    g.beginPath(); g.arc(0, 0, r * 0.52, 0, TAU); g.fill();
    g.fillStyle = "#111";
    g.font = `900 ${r * (n > 9 ? 0.6 : 0.74)}px system-ui, -apple-system, "Segoe UI", Arial, sans-serif`;
    g.textAlign = "center"; g.textBaseline = "middle";
    g.fillText(String(n), 0, r * 0.06);
  } else {
    g.fillStyle = "rgba(210,30,30,0.75)";
    g.beginPath(); g.arc(r * 0.32, r * 0.28, r * 0.11, 0, TAU); g.fill();
  }
  const shade = g.createRadialGradient(-r * 0.35, -r * 0.4, r * 0.15, -r * 0.1, -r * 0.1, r * 1.35);
  shade.addColorStop(0, "rgba(255,255,255,0.06)");
  shade.addColorStop(0.65, "rgba(0,0,0,0.03)");
  shade.addColorStop(1, "rgba(0,0,0,0.45)");
  g.fillStyle = shade; g.fillRect(-r, -r, 2 * r, 2 * r);
  const hi = g.createRadialGradient(-r * 0.4, -r * 0.48, 0, -r * 0.4, -r * 0.48, r * 0.4);
  hi.addColorStop(0, "rgba(255,255,255,0.9)");
  hi.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = hi; g.fillRect(-r, -r, 2 * r, 2 * r);
  g.restore();
  g.strokeStyle = n === 0 ? "rgba(0,0,0,0.55)" : "rgba(0,0,0,0.4)";
  g.lineWidth = Math.max(1, r * 0.07);
  g.beginPath(); g.arc(0, 0, r - g.lineWidth / 2, 0, TAU); g.stroke();
  return c;
}

function drawTable(T, s, dpr, vert, cw, ch) {
  const W = T.w, H = T.h;
  const c = document.createElement("canvas");
  c.width = cw; c.height = ch;
  const g = c.getContext("2d");
  g.setTransform(...mat(T, vert, s * dpr));
  // wooden frame
  const wood = g.createLinearGradient(0, -M, 0, H + M);
  wood.addColorStop(0, "#7a3b17"); wood.addColorStop(0.5, "#5a2a10"); wood.addColorStop(1, "#3f1d0b");
  g.fillStyle = wood;
  g.beginPath(); g.roundRect(-M, -M, W + 2 * M, H + 2 * M, 26); g.fill();
  g.strokeStyle = "rgba(255,210,150,0.25)"; g.lineWidth = 2;
  g.beginPath(); g.roundRect(-M + 4, -M + 4, W + 2 * M - 8, H + 2 * M - 8, 22); g.stroke();
  for (let k = 0; k < 120; k++) {           // grain
    g.strokeStyle = `rgba(0,0,0,${0.03 + Math.random() * 0.05})`;
    g.lineWidth = 0.6 + Math.random();
    const y = -M + Math.random() * (H + 2 * M);
    g.beginPath(); g.moveTo(-M, y); g.bezierCurveTo(W * 0.3, y + 6, W * 0.7, y - 6, W + M, y + 2); g.stroke();
  }
  // diamonds
  g.fillStyle = "#f3e2b8";
  for (let i = 1; i < 8; i++) {
    if (i === 4) continue;
    for (const y of [-M / 2 - 4, H + M / 2 + 4]) {
      g.beginPath(); g.moveTo(i * W / 8, y - 4); g.lineTo(i * W / 8 + 3, y); g.lineTo(i * W / 8, y + 4); g.lineTo(i * W / 8 - 3, y); g.fill();
    }
  }
  for (let i = 1; i < 4; i++) {
    for (const x of [-M / 2 - 4, W + M / 2 + 4]) {
      g.beginPath(); g.moveTo(x - 4, i * H / 4); g.lineTo(x, i * H / 4 + 3); g.lineTo(x + 4, i * H / 4); g.lineTo(x, i * H / 4 - 3); g.fill();
    }
  }
  // cushions, then the cloth and the pocket mouths
  g.fillStyle = "#0d6a3f";
  g.fillRect(-26, -26, W + 52, H + 52);
  const felt = g.createRadialGradient(W / 2, H / 2, 40, W / 2, H / 2, W * 0.62);
  felt.addColorStop(0, "#2cc072"); felt.addColorStop(1, "#16884e");
  g.fillStyle = felt;
  g.fillRect(0, 0, W, H);
  const mouth = (pts) => { g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.fill(); };
  const segs = T.segments;
  for (let k = 6; k < segs.length; k += 2) {
    const [ax, ay, bx, by] = segs[k];
    const [cx, cy, dx, dy] = segs[k + 1];
    mouth([[ax, ay], [bx, by], [dx, dy], [cx, cy]]);
  }
  // cushion lip highlight
  g.strokeStyle = "rgba(160,255,200,0.22)"; g.lineWidth = 2;
  for (const [ax, ay, bx, by] of segs) { g.beginPath(); g.moveTo(ax, ay); g.lineTo(bx, by); g.stroke(); }
  // pockets
  T.pockets.forEach(([x, y], i) => {
    const r = i === 1 || i === 4 ? 23 : 25;
    const hole = g.createRadialGradient(x, y, 2, x, y, r + 4);
    hole.addColorStop(0, "#000"); hole.addColorStop(0.75, "#060606"); hole.addColorStop(1, "rgba(0,0,0,0.0)");
    g.fillStyle = hole;
    g.beginPath(); g.arc(x, y, r + 4, 0, TAU); g.fill();
    g.strokeStyle = "rgba(190,150,90,0.5)"; g.lineWidth = 2.5;
    g.beginPath(); g.arc(x, y, r + 1, 0, TAU); g.stroke();
  });
  // head string and spots
  g.strokeStyle = "rgba(255,255,255,0.22)"; g.lineWidth = 1.5 / s;
  g.beginPath(); g.moveTo(T.kitchen, 0); g.lineTo(T.kitchen, H); g.stroke();
  g.fillStyle = "rgba(255,255,255,0.35)";
  for (const x of [T.kitchen, W * 0.75]) { g.beginPath(); g.arc(x, H / 2, 2.6, 0, TAU); g.fill(); }
  return c;
}

/** Where the aim line meets the first ball or cushion. */
function traceAim(balls, cx, cy, a, T) {
  const dx = Math.cos(a), dy = Math.sin(a), R = T.r;
  let best = null;
  for (const [n, [x, y]] of balls) {
    if (n === 0) continue;
    const px = x - cx, py = y - cy;
    const along = px * dx + py * dy;
    if (along <= 0) continue;
    const perp2 = px * px + py * py - along * along;
    if (perp2 >= 4 * R * R) continue;
    const t = along - Math.sqrt(4 * R * R - perp2);
    if (!best || t < best.t) best = { t, n, x, y };
  }
  const tx = dx > 0 ? (T.w - R - cx) / dx : dx < 0 ? (R - cx) / dx : Infinity;
  const ty = dy > 0 ? (T.h - R - cy) / dy : dy < 0 ? (R - cy) / dy : Infinity;
  const tw = Math.max(0, Math.min(tx, ty));
  if (best && best.t < tw) return { ...best, gx: cx + dx * best.t, gy: cy + dy * best.t, dx, dy };
  return { t: tw, gx: cx + dx * tw, gy: cy + dy * tw, dx, dy, wall: tx < ty ? "x" : "y" };
}

export default function PoolBoard({ game, step, onStepDone, canPlay, local, you, onShoot }) {
  const T = game.table;
  const wrap = useRef(null);
  const cv = useRef(null);
  const fxc = useRef(null);
  const S = useRef({ balls: new Map(), sinking: [], angle: 0, power: 0.5, spin: [0, 0], place: null, dirty: true });
  const live = useRef({});
  live.current = { game, step, onStepDone, canPlay, onShoot };
  const [power, setPower] = useState(0.5);
  const [spin, setSpin] = useState([0, 0]);
  const [banner, setBanner] = useState(null);
  const [shake, setShake] = useState(0);
  const shaker = useAnimationControls();
  const [view, setView] = useState(null);          // { vert, w, h } of the table on screen, in CSS px
  const box = useRef(null);
  const aiming = canPlay && !step && !game.over;

  // ------------------------------------------------------------ size, orientation, sprites, table art
  useEffect(() => {
    const el = box.current;
    const fx = new Fx(fxc.current);
    S.current.fx = fx;
    let key = "";
    const fit = () => {
      const cw = el.clientWidth;
      if (!cw) return;                              // not laid out yet
      const vh = window.innerHeight || 800;
      const vert = cw < 700 || vh > (window.innerWidth || cw);
      const Wu = (vert ? T.h : T.w) + 2 * M, Hu = (vert ? T.w : T.h) + 2 * M;
      const maxH = vert ? Math.max(300, vh - 280) : Math.max(260, vh - 200);
      const s = Math.min(cw / Wu, maxH / Hu);
      const w = Math.floor(Wu * s), h = Math.floor(Hu * s);
      if (w < 2 || h < 2) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 3);
      const k2 = `${vert}|${w}|${h}|${dpr}`;
      if (k2 === key) return;
      key = k2;
      const c = cv.current;
      c.width = Math.round(w * dpr);
      c.height = Math.round(h * dpr);
      Object.assign(S.current, { s, dpr, vert, table: drawTable(T, s, dpr, vert, c.width, c.height), sprites: {}, dirty: true });
      for (let n = 0; n <= 15; n++) S.current.sprites[n] = sprite(n, T.r * s * dpr);
      setView({ vert, w, h });
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    window.addEventListener("resize", fit);
    window.addEventListener("orientationchange", fit);
    let raf = 0;
    const loop = (now) => { raf = requestAnimationFrame(loop); frame(now); };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf); ro.disconnect(); fx.destroy();
      window.removeEventListener("resize", fit);
      window.removeEventListener("orientationchange", fit);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {                                 // shake without remounting the canvases
    if (shake) shaker.start({ x: [0, -7, 6, -4, 3, 0], transition: { duration: 0.4 } });
  }, [shake, shaker]);

  useLayoutEffect(() => {                           // the effects canvas follows the table's CSS size
    if (view && fxc.current?.clientWidth) S.current.fx?.resize();
    S.current.dirty = true;
  }, [view]);

  // ------------------------------------------------------------ the resting position, a fresh aim each turn
  useEffect(() => {
    const st = S.current;
    if (step && st.replay?.key === step.key) return;
    if (step) return startReplay(step);
    if (st.replay && !st.replay.done) return;
    st.balls = new Map(game.balls.map((b) => [b.n, [b.x, b.y]]));
    st.place = null;
    st.dirty = true;
    if (st.aimFor !== game.version) {
      st.aimFor = game.version;
      const cue = st.balls.get(0);
      const targets = (game.targets || []).map((n) => st.balls.get(n)).filter(Boolean);
      if (cue && targets.length) {
        const [x, y] = targets.reduce((a, b) => (Math.hypot(a[0] - cue[0], a[1] - cue[1]) < Math.hypot(b[0] - cue[0], b[1] - cue[1]) ? a : b));
        st.angle = Math.atan2(y - cue[1], x - cue[0]);
      }
      st.spin = [0, 0];
      setSpin([0, 0]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game, step]);

  function startReplay({ key, last }) {
    const st = S.current;
    if (!last || last.type !== "pool" || !last.frames?.length) {
      st.replay = { key, done: true };
      live.current.onStepDone?.(key);
      return;
    }
    const cur = new Map();
    const f0 = last.frames[0];
    for (let i = 0; i < f0.length; i += 3) cur.set(f0[i], [f0[i + 1], f0[i + 2]]);
    const pots = new Map();
    for (const e of last.events) if (e[1] === "pot") pots.set(e[0], [...(pots.get(e[0]) || []), e[2]]);
    const states = [];
    last.frames.forEach((f, k) => {
      for (let i = 0; i < f.length; i += 3) cur.set(f[i], [f[i + 1], f[i + 2]]);
      states.push(new Map(cur));
      for (const n of pots.get(k + 1) || []) cur.delete(n);   // gone from the next frame on
    });
    st.balls = new Map(states[0]);
    st.place = null;
    st.replay = { key, last, states, ev: 0, t0: performance.now() + 380, done: false, ended: 0 };
    st.angle = last.angle;
    st.stroke = { t0: performance.now(), power: last.power, hit: false };
    st.dirty = true;
  }

  function finishReplay() {
    const st = S.current;
    const { key, last } = st.replay;
    st.replay.done = true;
    const g = live.current.game;
    st.balls = new Map(g.balls.map((b) => [b.n, [b.x, b.y]]));
    st.dirty = true;
    if (last.won) {
      poolSound.win();
      if (!reducedMotion()) st.fx.confetti(["#f4c20d", "#d7262b", "#1d4fd8", "#168246", "#fff"], 80);
      setBanner({ text: last.result, kind: "win" });
    } else if (last.foul) {
      poolSound.foul();
      setShake((k) => k + 1);
      setBanner({ text: last.foul, kind: "foul" });
    } else if (last.group) {
      setBanner({ text: `${last.group === "solids" ? "Solids" : "Stripes"} for this player`, kind: "info" });
    } else if (last.respot) {
      setBanner({ text: "8 on the break: back on the spot", kind: "info" });
    }
    live.current.onStepDone?.(key);
  }

  useEffect(() => {
    if (!banner) return undefined;
    const t = setTimeout(() => setBanner(null), 1900);
    return () => clearTimeout(t);
  }, [banner]);

  // ------------------------------------------------------------ animation + drawing
  function frame(now) {
    const st = S.current;
    const rp = st.replay;
    const FD = T.sample * T.dt;
    let busy = st.sinking.length > 0 || (st.stroke && now - st.stroke.t0 < 420);
    if (rp && !rp.done) {
      busy = true;
      if (st.stroke && !st.stroke.hit && now >= rp.t0) {
        st.stroke.hit = true;
        poolSound.cue(rp.last.power);
      }
      const f = Math.max(0, (now - rp.t0) / 1000 / FD);
      const i = Math.floor(f), u = f - i;
      const n = rp.states.length;
      if (i >= n - 1) {
        st.balls = new Map(rp.states[n - 1]);
        if (!rp.ended) rp.ended = now;
        if (now - rp.ended > 350 && !st.sinking.length) finishReplay();
      } else {
        const a = rp.states[i], b = rp.states[i + 1];
        const m = new Map();
        for (const [k, p] of a) {
          const q = b.get(k);
          m.set(k, q ? [p[0] + (q[0] - p[0]) * u, p[1] + (q[1] - p[1]) * u] : p);
        }
        st.balls = m;
      }
      let sounds = 0;
      const evs = rp.last.events;
      while (rp.ev < evs.length && evs[rp.ev][0] <= f) {
        const e = evs[rp.ev++];
        const s = st.s, at = (p) => toScr(T, st.vert, s, p[0], p[1]);
        if (e[1] === "hit") {
          if (sounds++ < 4) poolSound.ball(e[4]);
          const p = rp.states[Math.min(e[0], n - 1)].get(e[2]);
          if (p && e[4] > 1400 && !reducedMotion()) st.fx.ring(...at(p), "rgba(255,255,255,0.7)", T.r * s * 1.6, 0.25, 2);
        } else if (e[1] === "rail") {
          if (sounds++ < 4) poolSound.cushion(e[3]);
        } else if (e[1] === "pot") {
          poolSound.pocket();
          const p = rp.states[Math.max(0, Math.min(e[0], n) - 1)].get(e[2]) || T.pockets[e[3]];
          st.sinking.push({ n: e[2], x: p[0], y: p[1], to: T.pockets[e[3]], t0: now });
          if (!reducedMotion()) {
            const [px, py] = at(T.pockets[e[3]]);
            st.fx.dust(px, py, ballColor(e[2]), 14 * s * 2);
            st.fx.ring(px, py, ballColor(e[2]), 30 * s, 0.45, 3);
          }
        }
      }
    }
    if (!busy && !st.dirty) return;
    st.dirty = false;
    draw(now);
  }

  function draw(now) {
    const st = S.current;
    const c = cv.current;
    if (!c || !st.table || !c.width || !c.height || !st.table.width || !st.table.height) return;
    const g = c.getContext("2d");
    const { s, dpr, vert } = st;
    const k = s * dpr, R = T.r;
    const px = (v) => v / s;                        // CSS px -> table units, for lines that stay crisp at any size
    const tableT = () => g.setTransform(...mat(T, vert, k));
    const dev = (x, y) => { const [X, Y] = toScr(T, vert, s, x, y); return [X * dpr, Y * dpr]; };
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.drawImage(st.table, 0, 0);
    tableT();
    const G = live.current.game;
    const playing = live.current.canPlay && !live.current.step && !G.over;
    const balls = new Map(st.balls);
    if (st.place && playing) balls.set(0, st.place.p);
    // kitchen while breaking with the ball in hand
    if (playing && G.in_hand && G.breaking) {
      g.fillStyle = "rgba(255,255,255,0.08)";
      g.fillRect(0, 0, T.kitchen, T.h);
    }
    // balls are drawn upright in screen space so the numbers always read the right way up
    g.setTransform(1, 0, 0, 1, 0, 0);
    const rd = R * k;
    st.sinking = st.sinking.filter((b) => {
      const t = Math.min(1, (now - b.t0) / 320);
      const [X, Y] = dev(b.x + (b.to[0] - b.x) * t, b.y + (b.to[1] - b.y) * t);
      const sc = 1 - t * 0.45;
      g.globalAlpha = 1 - t * 0.85;
      const sp = st.sprites[b.n];
      const w = sp.width * sc;
      if (w > 0) g.drawImage(sp, X - w / 2, Y - w / 2, w, w);
      g.globalAlpha = 1;
      return t < 1;
    });
    g.fillStyle = "rgba(0,0,0,0.38)";
    for (const [, [x, y]] of balls) {
      const [X, Y] = dev(x, y);
      g.beginPath(); g.ellipse(X + rd * 0.22, Y + rd * 0.32, rd * 1.05, rd * 0.92, 0, 0, TAU); g.fill();
    }
    for (const [n, [x, y]] of balls) {
      const sp = st.sprites[n];
      if (!sp?.width) continue;
      const [X, Y] = dev(x, y);
      g.drawImage(sp, X - sp.width / 2, Y - sp.height / 2);
    }
    tableT();
    const cue = balls.get(0);
    if (!cue) return;
    // ball in hand
    if (playing && G.in_hand) {
      const pulse = 1 + 0.12 * Math.sin(now / 180);
      g.setLineDash([px(5), px(5)]);
      g.strokeStyle = "rgba(0,0,0,0.5)"; g.lineWidth = px(4);
      g.beginPath(); g.arc(cue[0], cue[1], R * 1.9 * pulse, 0, TAU); g.stroke();
      g.strokeStyle = st.place && !st.place.ok ? "#ff5a5a" : "#fff"; g.lineWidth = px(2);
      g.beginPath(); g.arc(cue[0], cue[1], R * 1.9 * pulse, 0, TAU); g.stroke();
      g.setLineDash([]);
      st.dirty = true;
    }
    // aim guide: white dotted line with a dark outline, ghost ball, and where both balls go
    const line = (x1, y1, x2, y2, color, w, dash) => {
      g.lineCap = "round";
      g.setLineDash(dash || []);
      g.strokeStyle = "rgba(0,0,0,0.55)"; g.lineWidth = px(w + 2);
      g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke();
      g.strokeStyle = color; g.lineWidth = px(w);
      g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke();
      g.setLineDash([]);
      g.lineCap = "butt";
    };
    if (playing && !st.dragPlaceActive) {
      const a = st.angle;
      const hit = traceAim(balls, cue[0], cue[1], a, T);
      line(cue[0], cue[1], hit.gx, hit.gy, "#fff", 2.2, [px(0.1), px(7)]);
      const bad = hit.n !== undefined && !(G.targets || []).includes(hit.n);
      g.strokeStyle = "rgba(0,0,0,0.55)"; g.lineWidth = px(4);
      g.beginPath(); g.arc(hit.gx, hit.gy, R, 0, TAU); g.stroke();
      g.strokeStyle = bad ? "#ff5a5a" : "#fff"; g.lineWidth = px(2);
      g.beginPath(); g.arc(hit.gx, hit.gy, R, 0, TAU); g.stroke();
      if (hit.n !== undefined) {
        let nx = hit.x - hit.gx, ny = hit.y - hit.gy;
        const d = Math.hypot(nx, ny) || 1; nx /= d; ny /= d;
        const along = hit.dx * nx + hit.dy * ny;
        line(hit.x, hit.y, hit.x + nx * (40 + 110 * along), hit.y + ny * (40 + 110 * along), bad ? "#ff6b6b" : "#fff", 2.4);
        const tx = hit.dx - along * nx, ty = hit.dy - along * ny;
        line(hit.gx, hit.gy, hit.gx + tx * 70, hit.gy + ty * 70, "#a8dcff", 1.8);
      } else {
        const rx = hit.wall === "x" ? -hit.dx : hit.dx, ry = hit.wall === "y" ? -hit.dy : hit.dy;
        line(hit.gx, hit.gy, hit.gx + rx * 70, hit.gy + ry * 70, "rgba(255,255,255,0.7)", 1.6);
      }
    }
    // the cue stick
    let pull = null;
    if (st.stroke && st.replay && !st.replay.done) {
      const t = (now - st.stroke.t0) / 380;
      if (t < 1) pull = t < 0.6 ? 10 + 60 * st.stroke.power * (t / 0.6) : (10 + 60 * st.stroke.power) * (1 - (t - 0.6) / 0.4);
      else if (t < 1.4) pull = -(t - 1) * 30;
    } else if (playing && !st.dragPlaceActive) pull = 8 + 60 * st.power;
    if (pull !== null) drawCue(g, cue[0], cue[1], st.angle, pull, R);
  }

  function drawCue(g, x, y, a, pull, R) {
    const L = 560;
    g.save();
    g.translate(x, y);
    g.rotate(a + Math.PI);
    g.translate(R + 3 + pull, 0);
    g.fillStyle = "rgba(0,0,0,0.25)";
    g.beginPath(); g.moveTo(4, 6); g.lineTo(L, 10); g.lineTo(L, 22); g.lineTo(4, 10); g.fill();
    const wood = g.createLinearGradient(0, -6, 0, 6);
    wood.addColorStop(0, "#f2d39a"); wood.addColorStop(0.5, "#c98d48"); wood.addColorStop(1, "#7d4b1f");
    g.fillStyle = wood;
    g.beginPath(); g.moveTo(0, -2.6); g.lineTo(L, -6.5); g.lineTo(L, 6.5); g.lineTo(0, 2.6); g.closePath(); g.fill();
    g.fillStyle = "#2a1a10";
    g.beginPath(); g.moveTo(L * 0.62, -5); g.lineTo(L, -6.5); g.lineTo(L, 6.5); g.lineTo(L * 0.62, 5); g.closePath(); g.fill();
    g.fillStyle = "#f4f1e8"; g.fillRect(0, -2.6, 9, 5.2);
    g.fillStyle = "#3b7bd6"; g.fillRect(-2.5, -2.4, 3, 4.8);
    g.restore();
  }

  // ------------------------------------------------------------ input
  const world = (e) => {                           // screen -> table units (inverse of the view transform)
    const r = wrap.current.getBoundingClientRect();
    const { s, vert } = S.current;
    const X = (e.clientX - r.left) / s, Y = (e.clientY - r.top) / s;
    return vert ? [T.w + M - Y, X - M] : [X - M, Y - M];
  };
  const placeOk = ([x, y]) => {
    const R = T.r;
    if (x < R || x > T.w - R || y < R || y > T.h - R) return false;
    if (game.breaking && x > T.kitchen) return false;
    for (const [n, [bx, by]] of S.current.balls) if (n !== 0 && Math.hypot(bx - x, by - y) < 2 * R + 0.6) return false;
    return true;
  };
  const down = (e) => {
    if (!aiming) return;
    const st = S.current;
    const p = world(e);
    const cue = st.place?.p || st.balls.get(0);
    e.currentTarget.setPointerCapture?.(e.pointerId);
    if (game.in_hand && cue && Math.hypot(p[0] - cue[0], p[1] - cue[1]) < Math.max(T.r * 3, 26 / (st.s || 1))) {
      st.drag = "place";
      st.dragPlaceActive = true;
      st.lastGood = st.place;
    } else {
      st.drag = "aim";
      if (cue) st.angle = Math.atan2(p[1] - cue[1], p[0] - cue[0]);
    }
    st.dirty = true;
  };
  const move = (e) => {
    const st = S.current;
    if (!st.drag || !aiming) return;
    const p = world(e);
    if (st.drag === "place") {
      const q = [clamp(p[0], T.r, game.breaking ? T.kitchen : T.w - T.r), clamp(p[1], T.r, T.h - T.r)];
      st.place = { p: q, ok: placeOk(q) };
    } else {
      const cue = st.place?.p || st.balls.get(0);
      if (cue && Math.hypot(p[0] - cue[0], p[1] - cue[1]) > 4) st.angle = Math.atan2(p[1] - cue[1], p[0] - cue[0]);
    }
    st.dirty = true;
  };
  const up = () => {
    const st = S.current;
    if (st.drag === "place" && st.place && !st.place.ok) st.place = st.lastGood || null;
    st.drag = null;
    st.dragPlaceActive = false;
    st.dirty = true;
  };
  const nudge = (d) => { S.current.angle += d; S.current.dirty = true; };
  const shoot = () => {
    const st = S.current;
    if (!aiming) return;
    onShoot?.({ angle: st.angle, power: st.power, spin_x: st.spin[0], spin_y: -st.spin[1], place: st.place?.ok ? st.place.p.map((v) => Math.round(v * 10) / 10) : null });
  };
  const setPow = (v) => { S.current.power = v; S.current.dirty = true; setPower(v); };
  const spinAt = (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    let x = ((e.clientX - r.left) / r.width) * 2 - 1, y = ((e.clientY - r.top) / r.height) * 2 - 1;
    const d = Math.hypot(x, y);
    if (d > 0.8) { x *= 0.8 / d; y *= 0.8 / d; }
    const v = [Math.round(x / 0.8 * 100) / 100, Math.round(y / 0.8 * 100) / 100];
    S.current.spin = v;
    setSpin(v);
  };

  useEffect(() => {
    if (!aiming) return undefined;
    const key = (e) => {
      if (e.target.closest?.("input, textarea, select")) return;
      if (e.key === "ArrowLeft") nudge(e.shiftKey ? -0.02 : -0.003);
      else if (e.key === "ArrowRight") nudge(e.shiftKey ? 0.02 : 0.003);
      else if (e.key === " " || e.key === "Enter") { e.preventDefault(); shoot(); } else return;
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });

  return (
    <div ref={box} className={`pool ${aiming ? "pool-aiming" : ""} ${view?.vert ? "pool-vert" : ""}`}>
      <motion.div className="pool-table" ref={wrap}
        style={view ? { width: view.w, height: view.h } : { aspectRatio: `${T.w + 2 * M} / ${T.h + 2 * M}` }}
        animate={shaker}
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
        <canvas ref={cv} className="pool-cv" />
        <canvas ref={fxc} className="pool-fx" />
        <AnimatePresence>
          {banner && (
            <motion.div key={banner.text} className={`pool-banner ${banner.kind}`}
              initial={{ opacity: 0, y: -14, scale: 0.9 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -10 }}>
              {banner.text}
            </motion.div>
          )}
        </AnimatePresence>
        {aiming && game.in_hand && <div className="pool-hint">{game.breaking ? "Break! Drag the cue ball behind the line to move it" : "Ball in hand: drag the cue ball anywhere"}</div>}
      </motion.div>
      <AnimatePresence>
        {aiming && (
          <motion.div className="pool-ctrl" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 10 }}>
            <div className="pool-spin" title="Spin: tap where the cue hits the ball" onPointerDown={(e) => { e.currentTarget.setPointerCapture?.(e.pointerId); spinAt(e); }}
              onPointerMove={(e) => e.buttons && spinAt(e)} onDoubleClick={() => { S.current.spin = [0, 0]; setSpin([0, 0]); }}>
              <span style={{ left: `${50 + spin[0] * 40}%`, top: `${50 + spin[1] * 40}%` }} />
            </div>
            <div className="pool-nudge">
              <button type="button" onClick={() => nudge(-0.004)} aria-label="Aim left">&#8634;</button>
              <button type="button" onClick={() => nudge(0.004)} aria-label="Aim right">&#8635;</button>
            </div>
            <label className="pool-power">
              <small>Power {Math.round(power * 100)}%</small>
              <input type="range" min="3" max="100" value={Math.round(power * 100)} onChange={(e) => setPow(+e.target.value / 100)}
                style={{ "--p": `${power * 100}%` }} />
            </label>
            <motion.button type="button" className="pool-shoot" whileTap={{ scale: 0.92 }} whileHover={{ scale: 1.05 }} onClick={shoot}>
              Shoot
            </motion.button>
          </motion.div>
        )}
      </AnimatePresence>
      {!aiming && !step && !game.over && !local && you && <div className="pool-wait muted">Waiting for the other player…</div>}
    </div>
  );
}
