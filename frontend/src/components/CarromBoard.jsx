import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  SIZE, R_COIN, R_STRIKER, R_POCKET, POCKETS, DT, V_MAX, BASE_Y, BASE_MIN, BASE_MAX,
  createSim, coinBody, strikerBody, toBoard, fromBoard,
} from "../lib/carromPhysics.js";
import { FRAME, FULL, boardLayer, sprites } from "../lib/carromArt.js";
import { reducedMotion } from "../lib/fx.js";
import { sound as defaultSound } from "../lib/sound.js";
import "../styles/carrom.css";

const SIDE = { red: 0, green: 1, yellow: 2, blue: 3 };
const HEX = { red: "#ff3d52", green: "#12b76a", yellow: "#ffbf1f", blue: "#2a86ff" };
const PULL = 300;                             // board units of pull for full power
const MIN_PULL = 26;                          // letting go closer than this cancels
const SLIDE_MS = 420;
const AIM_MS = 330;
const DROP_MS = 340;
const POP_MS = 420;
const FLOAT_MS = 1150;
const TAU = Math.PI * 2;

const easeOut = (t) => 1 - (1 - t) ** 3;
const backOut = (t) => 1 + 2.7 * (t - 1) ** 3 + 1.7 * (t - 1) ** 2;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const powerColor = (p) => `hsl(${Math.round(130 - 130 * p)} 90% 50%)`;
const baseX = (pos) => BASE_MIN + pos * (BASE_MAX - BASE_MIN);
const turnBack = (x, y, side) => { for (let i = 0; i < side; i++) [x, y] = [y, -x]; return [x, y]; };   // board -> viewer
const turnOut = (x, y, side) => { for (let i = 0; i < side; i++) [x, y] = [-y, x]; return [x, y]; };    // viewer -> board
const blockedAt = (coins, x, y) => coins.some((c) => (c.x - x) ** 2 + (c.y - y) ** 2 < (R_STRIKER + R_COIN) ** 2);
const badSpot = (coins, c) =>
  coins.some((o) => o !== c && (o.x - c.x) ** 2 + (o.y - c.y) ** 2 < (2 * R_COIN + 0.5) ** 2)
  || POCKETS.some(([x, y]) => (c.x - x) ** 2 + (c.y - y) ** 2 < (R_POCKET + 5) ** 2);

/** Where the striker first touches something: {x, y, coin?, nx, ny}. */
function castRay(coins, x, y, dx, dy) {
  let best = Infinity;
  let hit = null;
  for (const c of coins) {
    const ox = c.x - x;
    const oy = c.y - y;
    const along = ox * dx + oy * dy;
    if (along <= 0) continue;
    const off = ox * ox + oy * oy - along * along;
    const reach = R_STRIKER + R_COIN;
    if (off >= reach * reach) continue;
    const t = along - Math.sqrt(reach * reach - off);
    if (t >= 0 && t < best) { best = t; hit = c; }
  }
  const wall = (p, d) => (d > 0 ? (SIZE - R_STRIKER - p) / d : d < 0 ? (R_STRIKER - p) / d : Infinity);
  const tx = wall(x, dx);
  const ty = wall(y, dy);
  const t = Math.min(best, tx, ty);
  const out = { x: x + dx * t, y: y + dy * t };
  if (hit && t === best) {
    const d = R_STRIKER + R_COIN;
    return { ...out, coin: hit, nx: (hit.x - out.x) / d, ny: (hit.y - out.y) / d };
  }
  return { ...out, nx: tx < ty ? -dx : dx, ny: tx < ty ? dy : -dy };   // bounce direction
}

/** Everything that moves. Lives outside React; the frame loop stops when nothing is moving. */
class Table {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.coins = [];                          // what is shown: {id, kind, x, y, born?, fx?, fy?, moved?}
    this.drops = [];
    this.floats = [];
    this.side = 0;
    this.raf = 0;
    this.play = null;                         // the shot being replayed
    this.ui = {};
    this.frame = this.frame.bind(this);
  }

  resize() {
    const css = this.canvas.clientWidth;
    const px = Math.round(css * Math.min(window.devicePixelRatio || 1, 2));
    if (!px || px === this.px) return;
    this.px = px;
    this.canvas.width = this.canvas.height = px;
    this.k = px / FULL;
    this.layer = boardLayer(px);
    this.art = sprites(this.k);
    this.draw(performance.now());
  }

  wake() { if (!this.raf) this.raf = requestAnimationFrame(this.frame); }

  /** Show this set of coins: new ones pop in, the rest glide to their place. */
  setCoins(list) {
    const now = performance.now();
    const still = reducedMotion();
    const old = new Map(this.coins.map((c) => [c.id, c]));
    let late = 0;
    const first = !this.seen;
    this.seen = true;
    this.coins = list.map((c) => {
      const was = old.get(c.id);
      const next = { id: c.id, kind: c.kind, x: c.x, y: c.y };
      if (still) return next;
      if (!was || was.kind !== c.kind) next.born = now + (first ? 0 : Math.min(late++, 18) * 28);
      else if ((was.x - c.x) ** 2 + (was.y - c.y) ** 2 > 4) Object.assign(next, { fx: was.x, fy: was.y, moved: now });
      return next;
    });
    this.wake();
  }

  startShot({ last, gained, coins, pos, own, sound, onDone }) {
    const still = reducedMotion();
    const now = performance.now();
    const bodies = [...this.coins.map(coinBody), strikerBody(last.x, last.y, last.vx, last.vy)];
    const p = this.play = { last, gained, coins, sound, bodies, acc: 0, quiet: false, onDone, pos, t0: now,
      wait: own || still ? 0 : SLIDE_MS + AIM_MS };
    p.sim = createSim(bodies, (type, b, v) => this.hit(p, type, b, v));
    if (p.wait === 0) sound.strike?.(Math.hypot(last.vx, last.vy) / V_MAX);
    // the result always arrives, even if the tab is hidden and frames never come
    p.guard = setTimeout(() => this.finish(p), p.wait + last.steps * DT * 1000 + 1600);
    if (still) this.finish(p);
    else this.wake();
  }

  hit(p, type, b, v) {
    if (type === "pocket") {
      const now = performance.now();
      this.drops.push({ kind: b.kind, x: b.x, y: b.y, to: b.pocket, t: now });
      p.lastPocket = b.pocket;
      if (!p.quiet) { p.sound.pot?.(); try { navigator.vibrate?.(b.kind === "striker" ? [40, 40, 60] : 25); } catch { /* unsupported */ } }
      return;
    }
    if (p.quiet) return;
    const power = clamp(v / 1800, 0, 1);
    if (type === "coin") p.sound.knock?.(power);
    else p.sound.cushion?.(power * 0.8);
  }

  finish(p) {
    if (this.play !== p) return;
    clearTimeout(p.guard);
    p.quiet = true;
    while (!p.sim.done) p.sim.step();
    this.play = null;
    const { last } = p;
    const kept = p.bodies.filter((b) => b.alive && b.id !== "striker");
    this.coins = kept.map((b) => ({ id: b.id, kind: b.kind, x: b.x, y: b.y }));
    // after the last shot of a board the server already holds the next board: leave this one on show
    const pops = !last.board && p.coins.some((c) => !kept.some((k) => k.id === c.id));
    if (!last.board) this.setCoins(p.coins);
    const [x, y] = p.lastPocket || [500, 560];
    if (last.gained || last.foul) {
      this.floats.push({ text: last.foul ? `Foul${last.gained < 0 ? ` ${last.gained}` : ""}` : `+${last.gained}`,
        bad: last.foul, x, y, t: performance.now() });
      if (last.foul) p.sound.bad?.();
    }
    this.draw(performance.now());
    this.wake();
    setTimeout(p.onDone, pops && !reducedMotion() ? POP_MS : 120);
  }

  stop() {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    if (this.play) clearTimeout(this.play.guard);
    this.play = null;
  }

  frame(now) {
    this.raf = 0;
    const p = this.play;
    if (p && now - p.t0 >= p.wait) {
      if (!p.from) {
        p.from = now;
        if (p.wait) p.sound.strike?.(Math.hypot(p.last.vx, p.last.vy) / V_MAX);
      }
      const due = Math.floor((now - p.from) / 1000 / DT);
      p.quiet = due - p.sim.steps > 60;       // catching up after a hidden tab: no burst of noise
      while (!p.sim.done && p.sim.steps < due) p.sim.step();
      if (p.sim.done) {
        if (this.drops.every((d) => now - d.t > DROP_MS)) this.finish(p);
      }
    }
    const busy = this.draw(now);
    if (busy || this.play) this.wake();
  }

  view(x, y) {
    const [a, b] = fromBoard(x, y, this.side);
    return [(a + FRAME) * this.k, (b + FRAME) * this.k];
  }

  put(kind, x, y, scale = 1, alpha = 1) {
    const g = this.ctx;
    const s = this.art[kind];
    const [a, b] = this.view(x, y);
    const w = s.width * scale;
    if (alpha !== 1) g.globalAlpha = alpha;
    g.drawImage(s, a - w / 2, b - w / 2, w, w);
    if (alpha !== 1) g.globalAlpha = 1;
  }

  shade(x, y, scale = 1) {
    const s = this.art.shadow;
    const [a, b] = this.view(x, y);
    const w = s.width * scale;
    this.ctx.drawImage(s, a - w / 2 + 3.5 * this.k, b - w / 2 + 6 * this.k, w, w);
  }

  line(pts, color, width, dash) {
    const g = this.ctx;
    g.beginPath();
    pts.forEach(([x, y], i) => { const [a, b] = this.view(x, y); if (i) g.lineTo(a, b); else g.moveTo(a, b); });
    g.strokeStyle = color;
    g.lineWidth = width * this.k;
    g.lineCap = "round";
    g.setLineDash(dash ? dash.map((d) => d * this.k) : []);
    g.stroke();
    g.setLineDash([]);
  }

  ring(x, y, r, color, width) {
    const g = this.ctx;
    const [a, b] = this.view(x, y);
    g.beginPath();
    g.arc(a, b, r * this.k, 0, TAU);
    g.strokeStyle = color;
    g.lineWidth = width * this.k;
    g.stroke();
  }

  aimLine(x, y, dx, dy, power, coins, reach = 1) {
    const color = powerColor(power);
    const hit = castRay(coins, x, y, dx, dy);
    const ex = x + (hit.x - x) * reach;
    const ey = y + (hit.y - y) * reach;
    this.line([[x, y], [ex, ey]], "rgba(20,8,0,0.35)", 9);
    this.line([[x, y], [ex, ey]], color, 5, [16, 13]);
    if (reach < 1) return;
    const far = 60 + power * 190;
    if (hit.coin) {
      const { x: cx, y: cy } = hit.coin;
      this.line([[cx + hit.nx * R_COIN, cy + hit.ny * R_COIN], [cx + hit.nx * (R_COIN + far), cy + hit.ny * (R_COIN + far)]], "#fff", 5);
      this.ring(cx, cy, R_COIN + 3, "#fff", 3.5);
      const dot = dx * hit.nx + dy * hit.ny;   // what is left of the striker's way after the touch
      const sx = dx - hit.nx * dot * 0.75;
      const sy = dy - hit.ny * dot * 0.75;
      this.line([[hit.x, hit.y], [hit.x + sx * far * 0.6, hit.y + sy * far * 0.6]], "rgba(20,40,100,0.55)", 4, [9, 9]);
    } else {
      this.line([[hit.x, hit.y], [hit.x + hit.nx * far * 0.8, hit.y + hit.ny * far * 0.8]], "rgba(20,40,100,0.55)", 4, [9, 9]);
    }
    this.ring(hit.x, hit.y, R_STRIKER, "rgba(255,255,255,0.95)", 3.5);
  }

  /** Paints one frame; returns true while something is still moving. */
  draw(now) {
    if (!this.layer) return false;
    const g = this.ctx;
    const { turn, striker, aim, arranging, picked } = this.ui;
    const p = this.play;
    let busy = false;
    g.drawImage(this.layer, 0, 0);

    if (turn && !arranging) {                 // light up the side whose turn it is
      const s = SIDE[p ? p.last.color : turn];
      const a = toBoard(200, 903, s);
      const b = toBoard(800, 903, s);
      this.line([a, b], HEX[p ? p.last.color : turn], 8);
    }

    // coins: where each one is right now
    const items = p ? p.bodies.filter((b) => b.alive && b.id !== "striker").map((b) => ({ c: b, x: b.x, y: b.y, s: 1 }))
      : this.coins.map((c) => {
        let { x, y } = c;
        let s = 1;
        if (c.born !== undefined) {
          const t = (now - c.born) / POP_MS;
          if (t < 1) { busy = true; s = t <= 0 ? 0 : Math.max(0, backOut(t)); } else delete c.born;
        } else if (c.moved !== undefined) {
          const t = (now - c.moved) / 320;
          if (t < 1) { busy = true; const e = easeOut(t); x = c.fx + (x - c.fx) * e; y = c.fy + (y - c.fy) * e; } else delete c.moved;
        }
        return { c, x, y, s };
      });

    let st = null;
    let guide = null;
    if (p) {
      const body = p.bodies[p.bodies.length - 1];
      st = body.alive ? { x: body.x, y: body.y } : null;
      const t = now - p.t0;
      if (st && t < p.wait) {                 // the other player places the striker, then takes aim
        const side = SIDE[p.last.color];
        const e = easeOut(clamp(t / SLIDE_MS, 0, 1));
        const [sx, sy] = toBoard(baseX(p.pos ?? 0.5), BASE_Y, side);
        st = { x: sx + (p.last.x - sx) * e, y: sy + (p.last.y - sy) * e };
        if (t > SLIDE_MS) {
          const v = Math.hypot(p.last.vx, p.last.vy) || 1;
          guide = [p.last.vx / v, p.last.vy / v, v / V_MAX, p.bodies.slice(0, -1), easeOut((t - SLIDE_MS) / AIM_MS)];
        }
      }
    } else if (striker && !arranging) {
      st = striker;
      if (aim) guide = [aim.dx, aim.dy, aim.power, this.coins];
    }

    for (const { x, y, s } of items) if (s > 0.05) this.shade(x, y, s);
    if (st) this.shade(st.x, st.y, R_STRIKER / R_COIN);
    for (const { c, x, y, s } of items) if (s > 0.05) this.put(c.kind, x, y, s);
    if (guide) this.aimLine(st.x, st.y, ...guide);
    if (st) {
      this.put("striker", st.x, st.y, 1, st.waiting ? 0.75 : 1);
      if (st.blocked) {
        const [a, b] = this.view(st.x, st.y);
        g.beginPath(); g.arc(a, b, R_STRIKER * this.k, 0, TAU);
        g.fillStyle = "rgba(255,30,60,0.5)"; g.fill();
        this.ring(st.x, st.y, R_STRIKER + 3, "#ff1e3c", 5);
      } else if (st.mine && !p) this.ring(st.x, st.y, R_STRIKER + 6, aim ? powerColor(aim.power) : "rgba(255,255,255,0.9)", 4);
    }
    if (arranging) {
      for (const c of this.coins) {
        if (badSpot(this.coins, c)) this.ring(c.x, c.y, R_COIN + 4, "#ff1e3c", 5);
        else if (c.id === picked) this.ring(c.x, c.y, R_COIN + 5, "#1668e0", 5);
      }
    }

    this.drops = this.drops.filter((d) => {
      const t = (now - d.t) / DROP_MS;
      if (t >= 1) return false;
      const e = easeOut(Math.min(1, t * 1.6));
      this.put(d.kind, d.x + (d.to[0] - d.x) * e, d.y + (d.to[1] - d.y) * e, 1 - 0.5 * t, 1 - t * t);
      busy = true;
      return true;
    });

    this.floats = this.floats.filter((f) => {
      const t = (now - f.t) / FLOAT_MS;
      if (t >= 1) return false;
      let [a, b] = fromBoard(f.x, f.y, this.side);
      a = clamp(a, 110, SIZE - 110);
      b = clamp(b, 170, SIZE - 60) - easeOut(t) * 80;
      const size = 74 * (t < 0.2 ? backOut(t / 0.2) : 1);
      g.globalAlpha = t > 0.65 ? (1 - t) / 0.35 : 1;
      g.font = `${Math.max(1, size * this.k)}px Bungee, "Lexend Variable", sans-serif`;
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.lineJoin = "round";
      g.lineWidth = 14 * this.k;
      g.strokeStyle = f.bad ? "#4d0510" : "#3b1c0c";
      g.fillStyle = f.bad ? "#ff8b99" : "#ffd34d";
      const x = (a + FRAME) * this.k;
      const y = (b + FRAME) * this.k;
      g.strokeText(f.text, x, y);
      g.fillText(f.text, x, y);
      g.globalAlpha = 1;
      busy = true;
      return true;
    });
    return busy;
  }
}

export default function CarromBoard({
  game, shot, onShotDone, players, turn, side = 0, canShoot = false, onShoot,
  practice = false, onArrange, sound = defaultSound,
}) {
  const canvasRef = useRef(null);
  const table = useRef(null);
  const live = useRef({});
  const played = useRef(shot ? null : game?.version);
  const drag = useRef(null);
  const sentAt = useRef(0);
  const [pos, setPos] = useState(0.5);
  const [aim, setAim] = useState(null);       // {dx, dy, power} in the shooter's view
  const [sent, setSent] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [plan, setPlan] = useState(null);     // coins while arranging
  const [picked, setPicked] = useState(null);

  live.current = { game, onShotDone, onShoot, sound };
  const seat = SIDE[turn] ?? 0;
  const [sx, sy] = toBoard(baseX(pos), BASE_Y, seat);
  const ready = canShoot && !playing && !sent && !plan;
  const coins = game?.coins;
  const blocked = useMemo(() => canShoot && blockedAt(coins || [], sx, sy), [coins, canShoot, sx, sy]);

  // one table per mounted canvas
  useEffect(() => {
    const t = table.current = new Table(canvasRef.current);
    t.resize();
    const ro = new ResizeObserver(() => t.resize());
    ro.observe(canvasRef.current);
    return () => { ro.disconnect(); t.stop(); table.current = null; };
  }, []);

  // what the canvas shows besides coins
  useEffect(() => {
    const t = table.current;
    let dir = null;
    if (aim && ready && !blocked) {
      const [dx, dy] = turnOut(aim.dx, aim.dy, seat);
      dir = { dx, dy, power: aim.power };
    }
    t.side = side;
    t.ui = { turn: game?.over ? null : turn, aim: dir, arranging: !!plan, picked,
      striker: game?.over || !turn ? null : { x: sx, y: sy, blocked, mine: ready, waiting: !canShoot } };
    t.wake();
  }, [aim, ready, blocked, seat, side, turn, sx, sy, plan, picked, canShoot, game?.over]);

  // settled state -> coins (a replay in progress finishes first)
  useEffect(() => {
    if (plan || !coins || table.current.play) return;
    if (shot && shot.version !== played.current) return;
    table.current.setCoins(coins);
  }, [coins, plan, playing]);                                   // eslint-disable-line

  // replay a new shot
  useEffect(() => {
    const t = table.current;
    if (!shot || shot.last?.type !== "shot" || shot.version === played.current) return undefined;
    const { version } = shot;
    played.current = version;
    if (!t.seen && live.current.game?.coins) t.setCoins(live.current.game.coins);
    t.coins.forEach((c) => { delete c.born; delete c.moved; });
    setPlaying(true);
    setAim(null);
    setPlan(null);
    drag.current = null;
    let over = false;
    const done = () => {
      if (over) return;
      over = true;
      setPlaying(false);
      setSent(false);
      live.current.onShotDone?.(version);
    };
    try {
      t.startShot({ last: shot.last, coins: shot.coins, pos: 0.5, sound: live.current.sound,
        own: performance.now() - sentAt.current < 8000, onDone: done });
      sentAt.current = 0;
    } catch (e) {
      console.error("carrom replay failed", e);
      t.play = null;
      t.setCoins(shot.coins);
      done();
    }
    return undefined;
  }, [shot?.version]);                                          // eslint-disable-line

  // nothing came back (the server refused the shot): let the player try again
  useEffect(() => {
    if (!sent) return undefined;
    const id = setTimeout(() => { setSent(false); sentAt.current = 0; }, 3000);
    return () => clearTimeout(id);
  }, [sent]);
  useEffect(() => { if (!canShoot) { setAim(null); drag.current = null; } }, [canShoot, turn]);

  const shoot = useCallback((a) => {
    setAim(null);
    drag.current = null;
    if (!a || a.dy > -0.08) return;
    sentAt.current = performance.now();
    setSent(true);
    live.current.onShoot?.({ pos, dx: a.dx, dy: a.dy, power: a.power });
  }, [pos]);

  const point = (e) => {                      // pointer -> board units, as the viewer sees them
    const r = canvasRef.current.getBoundingClientRect();
    const k = FULL / r.width;
    return [(e.clientX - r.left) * k - FRAME, (e.clientY - r.top) * k - FRAME];
  };

  const down = (e) => {
    if (e.button) return;
    const [x, y] = point(e);
    if (plan) {
      const [bx, by] = toBoard(x, y, side);
      const near = plan.map((c) => ({ c, d: Math.hypot(c.x - bx, c.y - by) })).sort((a, b) => a.d - b.d)[0];
      setPicked(near && near.d < 62 ? near.c.id : null);
      if (!near || near.d >= 62) return;
      drag.current = { coin: near.c.id, ox: near.c.x - bx, oy: near.c.y - by };
    } else {
      if (!ready || blocked || drag.current) return;
      drag.current = { x, y, id: e.pointerId };
    }
    e.currentTarget.setPointerCapture?.(e.pointerId);
    e.preventDefault();
  };

  const pull = (e) => {
    const d = drag.current;
    const [x, y] = point(e);
    const vx = d.x - x;
    const vy = d.y - y;
    const len = Math.hypot(vx, vy);
    if (len < MIN_PULL) return null;
    const [bx, by] = turnOut(vx / len, vy / len, side);
    const [dx, dy] = turnBack(bx, by, seat);
    return { dx, dy, power: clamp((len - MIN_PULL) / (PULL - MIN_PULL), 0.06, 1) };
  };

  const move = (e) => {
    const d = drag.current;
    if (!d) return;
    if (d.coin !== undefined) {
      const [bx, by] = toBoard(...point(e), side);
      const x = clamp(bx + d.ox, R_COIN, SIZE - R_COIN);
      const y = clamp(by + d.oy, R_COIN, SIZE - R_COIN);
      setPlan((list) => list && list.map((c) => (c.id === d.coin ? { ...c, x, y } : c)));
      return;
    }
    if (d.id !== e.pointerId) return;
    const a = pull(e);
    setAim(a && a.dy <= -0.08 ? a : null);
  };

  const up = (e) => {
    const d = drag.current;
    if (!d) return;
    if (d.coin !== undefined) { drag.current = null; return; }
    if (d.id !== e.pointerId) return;
    const a = pull(e);
    drag.current = null;
    if (a && a.dy <= -0.08 && ready && !blocked) shoot(a);
    else setAim(null);
  };

  const cancel = () => { drag.current = null; setAim(null); };

  useEffect(() => {
    const esc = (e) => { if (e.key === "Escape" && (drag.current || aim)) cancel(); };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [aim]);

  const keys = (e) => {
    const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key];
    if (plan) {
      if (picked === null) return;
      if (step) {
        e.preventDefault();
        const [dx, dy] = turnOut(step[0] * 10, -step[1] * 10, side);
        setPlan((l) => l.map((c) => (c.id === picked
          ? { ...c, x: clamp(c.x + dx, R_COIN, SIZE - R_COIN), y: clamp(c.y + dy, R_COIN, SIZE - R_COIN) } : c)));
      } else if (e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); remove(); }
      return;
    }
    if (!ready || blocked) return;
    const a = aim || { dx: 0, dy: -1, power: 0.5 };
    if (step) {
      e.preventDefault();
      const angle = clamp(Math.atan2(a.dx, -a.dy) + step[0] * (e.shiftKey ? 0.005 : 0.03), -1.48, 1.48);
      setAim({ dx: Math.sin(angle), dy: -Math.cos(angle), power: clamp(a.power + step[1] * 0.05, 0.06, 1) });
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      e.stopPropagation();
      shoot(a);
    }
  };

  // practice: arrange the coins yourself
  useEffect(() => { if (plan && table.current) { table.current.coins = plan; table.current.seen = true; table.current.wake(); } }, [plan]);
  const add = (kind) => {
    const id = Math.max(0, ...plan.map((c) => c.id)) + 1;
    for (let d = 0; d < 460; d += 23) {
      for (let a = 0; a < 16; a++) {
        const c = { id, kind, x: 500 + d * Math.cos((a * TAU) / 16), y: 500 + d * Math.sin((a * TAU) / 16) };
        if (!badSpot(plan, c)) { setPlan([...plan, c]); setPicked(id); return; }
      }
    }
  };
  const remove = () => { setPlan((l) => l.filter((c) => c.id !== picked)); setPicked(null); };
  const badPlan = plan && plan.some((c) => badSpot(plan, c));

  const name = players?.find?.((p) => p.color === turn)?.name;
  let hint = "";
  if (plan) hint = badPlan ? "Coins in red overlap or sit in a pocket." : "Drag coins where you want them.";
  else if (game?.over || playing) hint = "";
  else if (canShoot) hint = blocked ? "A coin is in the way. Slide the striker." : aim ? "Let go to shoot. Pull back less to cancel." : "Slide to place. Pull back and let go to shoot.";
  else if (name) hint = `${name} is aiming`;

  return (
    <div className="cb">
      <div className={`cb-board${ready && !blocked ? " ready" : ""}${plan ? " arranging" : ""}`}>
        <canvas ref={canvasRef} tabIndex={canShoot || plan ? 0 : -1} role="application"
          aria-label={plan ? "Carrom board. Pick a coin and move it with the arrow keys."
            : "Carrom board. Left and right arrows aim, up and down set the power, Enter shoots."}
          onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={cancel}
          onKeyDown={keys} onContextMenu={(e) => e.preventDefault()} />
        {aim && ready && !blocked && (
          <div className="cb-power" style={{ boxShadow: `inset 0 0 0 2px ${powerColor(aim.power)}` }}>Power {Math.round(aim.power * 100)}%</div>
        )}
      </div>
      <p className={`cb-hint${(canShoot && blocked && !playing) || badPlan ? " bad" : ""}`} aria-live="polite">{hint}</p>
      {!plan && (
        <div className={`cb-slider${ready ? " on" : ""}${blocked && ready ? " blocked" : ""}`}>
          <input type="range" min="0" max="1" step="0.005" value={pos} disabled={!ready} aria-label="Striker position"
            onChange={(e) => setPos(Number(e.target.value))} />
        </div>
      )}
      {practice && (
        <div className="cb-tools">
          {!plan ? (
            <button type="button" disabled={playing || sent}
              onClick={() => { setAim(null); setPicked(null); setPlan((coins || []).map((c) => ({ ...c }))); }}>Arrange coins</button>
          ) : (
            <>
              <button type="button" disabled={plan.length >= 19} onClick={() => add("white")}><i className="white" />Add white</button>
              <button type="button" disabled={plan.length >= 19} onClick={() => add("black")}><i className="black" />Add black</button>
              <button type="button" disabled={plan.length >= 19 || plan.some((c) => c.kind === "queen")} onClick={() => add("queen")}><i className="queen" />Add queen</button>
              <button type="button" disabled={picked === null} onClick={remove}>Remove</button>
              <button type="button" onClick={() => setPlan(null)}>Cancel</button>
              <button type="button" className="go" disabled={badPlan || !plan.length}
                onClick={() => { onArrange?.(plan.map(({ kind, x, y }) => ({ kind, x, y }))); setPlan(null); }}>Done</button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
