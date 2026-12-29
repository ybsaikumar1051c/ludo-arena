import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { HEX, LIGHT } from "../lib/board.js";
import { Fx, reducedMotion } from "../lib/fx.js";
import { THEMES, boardBetween, cell, ladderGeometry, snakePath } from "../lib/snakesBoard.js";
import { sound } from "../lib/sound.js";
import { Pawn } from "./Art.jsx";
import "../snakes.css";

// ------------------------------------------------------------------ artwork
const f3 = (v) => v.toFixed(3);

const hex = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
/** Mix a #rrggbb colour with black (k < 0) or white (k > 0). */
function shade(c, k) {
  const to = k < 0 ? 0 : 255;
  return `rgb(${hex(c).map((v) => Math.round(v + (to - v) * Math.abs(k))).join(",")})`;
}

/** Outline of a body that is slim at the neck, full in the middle and ends in a thin tail. */
function bodyShape({ points, width }, grow = 0) {
  const n = points.length - 1;
  const left = [], right = [];
  const ribs = points.map((p, i) => {
    const a = points[Math.max(0, i - 1)], b = points[Math.min(n, i + 1)];
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const t = i / n;
    const half = (width / 2) * Math.min(1, 0.74 + t * 2, 0.12 + (1 - t) * 2.6) + grow;
    const rib = { x: p.x, y: p.y, nx: -(b.y - a.y) / len, ny: (b.x - a.x) / len, half };
    left.push(`${f3(p.x + rib.nx * half)} ${f3(p.y + rib.ny * half)}`);
    right.unshift(`${f3(p.x - rib.nx * half)} ${f3(p.y - rib.ny * half)}`);
    return rib;
  });
  return { d: `M${left.join("L")}L${right.join("L")}Z`, ribs };
}

function Pattern({ ribs, style, color }) {
  const dark = shade(color, -0.42), pale = shade(color, 0.62);
  const spots = ribs.filter((_, i) => i > 2 && i < ribs.length - 2 && i % (style === "stripes" ? 3 : 4) === 0);
  if (style === "plain") return null;
  if (style === "dots") return <g fill={pale}>{spots.map((r, i) => <circle key={i} cx={f3(r.x)} cy={f3(r.y)} r={f3(r.half * 0.5)} />)}</g>;
  if (style === "diamonds") {
    return (
      <path fill={pale} stroke={dark} strokeWidth="0.018" d={spots.map((r) => {
        const a = r.half * 0.78, b = r.half * 1.05;
        const p = (u, v) => `${f3(r.x + r.nx * u + r.ny * v)} ${f3(r.y + r.ny * u - r.nx * v)}`;
        return `M${p(a, 0)}L${p(0, b)}L${p(-a, 0)}L${p(0, -b)}Z`;
      }).join("")} />
    );
  }
  return (
    <path stroke={dark} strokeWidth="0.055" fill="none" d={spots.map((r) => {
      const w = r.half * 0.92;
      return `M${f3(r.x + r.nx * w)} ${f3(r.y + r.ny * w)}L${f3(r.x - r.nx * w)} ${f3(r.y - r.ny * w)}`;
    }).join("")} />
  );
}

/** Head looking right, centred on 0,0. */
function Head({ color, width, flip }) {
  const r = width * 0.95;
  const dark = shade(color, -0.5);
  return (
    <g>
      <path className="snk-tongue" d={`M${f3(r)} 0H${f3(r * 1.7)}M${f3(r * 1.62)} 0L${f3(r * 2)} ${f3(-r * 0.26)}M${f3(r * 1.62)} 0L${f3(r * 2)} ${f3(r * 0.26)}`}
        stroke="#ff2f4f" strokeWidth={f3(r * 0.17)} strokeLinecap="round" fill="none" />
      <path d={`M${f3(-r * 1.1)} ${f3(-r * 0.5)}C${f3(-r * 0.6)} ${f3(-r * 1.25)} ${f3(r * 1.2)} ${f3(-r * 0.95)} ${f3(r * 1.25)} 0C${f3(r * 1.2)} ${f3(r * 0.95)} ${f3(-r * 0.6)} ${f3(r * 1.25)} ${f3(-r * 1.1)} ${f3(r * 0.5)}Z`}
        fill={color} stroke={dark} strokeWidth="0.03" strokeLinejoin="round" />
      <path d={`M${f3(-r * 0.2)} ${f3(-r * 0.62)}C${f3(r * 0.3)} ${f3(-r * 0.75)} ${f3(r * 0.8)} ${f3(-r * 0.5)} ${f3(r * 0.95)} ${f3(-r * 0.2)}`}
        stroke="#fff" strokeOpacity="0.4" strokeWidth={f3(r * 0.14)} strokeLinecap="round" fill="none" />
      {[-1, 1].map((s) => (
        <g key={s} transform={`translate(${f3(r * 0.12)} ${f3(r * 0.5 * s)})`}>
          <g className="snk-eye">
            <circle r={f3(r * 0.36)} fill="#fff" stroke={dark} strokeWidth="0.018" />
            <circle cx={f3(r * 0.12)} cy={f3(r * 0.04 * (flip ? -1 : 1))} r={f3(r * 0.19)} fill="#101225" />
          </g>
        </g>
      ))}
      <circle cx={f3(r * 0.98)} cy={f3(-r * 0.2)} r={f3(r * 0.06)} fill={dark} /><circle cx={f3(r * 0.98)} cy={f3(r * 0.2)} r={f3(r * 0.06)} fill={dark} />
    </g>
  );
}

const Snake = memo(function Snake({ board, link, index, selected, withHead }) {
  const { path, shape, outline } = useMemo(() => {
    const p = snakePath(board, link);
    return { path: p, shape: bodyShape(p), outline: bodyShape(p, 0.022) };
  }, [board, link]);
  return (
    <g data-kind="snakes" data-index={index} className={`snk-link ${selected ? "selected" : ""}`}>
      <path d={path.d} className="snk-hit" />
      <path d={shape.d} fill="#000" opacity="0.22" transform="translate(0.035 0.06)" />
      <path d={outline.d} fill={shade(link.color, -0.5)} />
      <path d={shape.d} fill={link.color} />
      <Pattern ribs={shape.ribs} style={link.style} color={link.color} />
      <path d={path.d} fill="none" stroke="#fff" strokeOpacity="0.28" strokeWidth={f3(path.width * 0.16)} transform={`translate(${f3(-path.width * 0.16)} ${f3(-path.width * 0.16)})`} />
      {withHead && <g transform={`translate(${path.head.x} ${path.head.y}) rotate(${f3(path.head.angle)})`}><Head color={link.color} width={path.width} /></g>}
    </g>
  );
});

const RAIL = { wood: 0.085, metal: 0.07, rope: 0.06, neon: 0.06 };

const Ladder = memo(function Ladder({ board, link, index, selected }) {
  const g = useMemo(() => ladderGeometry(board, link), [board, link]);
  const line = (l) => `M${f3(l.x1)} ${f3(l.y1)}L${f3(l.x2)} ${f3(l.y2)}`;
  const rails = g.rails.map(line).join("");
  const rungs = g.rungs.map(line).join("");
  const style = RAIL[link.style] ? link.style : "wood";
  const w = RAIL[style];
  // wood keeps its own brown and carries the chosen colour on the rungs
  const rail = { wood: "#b5702f", metal: "#cdd6e4", rope: "#d9b777", neon: "#fff" }[style];
  const edge = { wood: "#5d3413", metal: "#5b6780", rope: "#7b5a24", neon: link.color }[style];
  const rung = { wood: shade(link.color, 0.12), metal: link.color, rope: "#a8733a", neon: "#fff" }[style];
  const cap = style === "rope" ? "butt" : "round";
  return (
    <g data-kind="ladders" data-index={index} className={`snk-link ${selected ? "selected" : ""}`} fill="none" strokeLinecap="round">
      <path d={`M${f3(g.at(0).x)} ${f3(g.at(0).y)}L${f3(g.at(1).x)} ${f3(g.at(1).y)}`} className="snk-hit" />
      <path d={rails + rungs} stroke="#000" strokeOpacity="0.2" strokeWidth={w} transform="translate(0.05 0.07)" />
      {style === "neon" && <path d={rails + rungs} stroke={link.color} strokeOpacity="0.35" strokeWidth={w * 3} />}
      <path d={rungs} stroke={edge} strokeWidth={w * 1.05} />
      <path d={rungs} stroke={rung} strokeWidth={w * (style === "neon" ? 0.5 : 0.62)} />
      <path d={rails} stroke={edge} strokeWidth={w * 1.35} />
      <path d={rails} stroke={rail} strokeWidth={w * (style === "neon" ? 0.6 : 0.85)} />
      {style === "rope" && <path d={rails} stroke={edge} strokeWidth={w * 0.8} strokeDasharray="0.03 0.07" strokeLinecap={cap} />}
      {(style === "wood" || style === "metal") && <path d={rails} stroke="#fff" strokeOpacity="0.35" strokeWidth={w * 0.22} transform="translate(-0.015 -0.015)" />}
    </g>
  );
});

function starPoints(x, y, r) {
  return Array.from({ length: 10 }, (_, i) => {
    const a = (Math.PI / 5) * i - Math.PI / 2, q = i % 2 ? r * 0.46 : r;
    return `${f3(x + q * Math.cos(a))},${f3(y + q * Math.sin(a))}`;
  }).join(" ");
}

// Squares and numbers only change with the board's shape and theme, not while its pieces move.
const sameGrid = (a, b) => ["w", "h", "numbering", "corner", "theme"].every((k) => a.board[k] === b.board[k]);
const squareFill = (theme, col, row) => theme.squares[(col + row * 2) % theme.squares.length];

const Squares = memo(function Squares({ board }) {
  const theme = THEMES[board.theme] || THEMES.classic;
  const goal = board.w * board.h;
  const squares = [];
  for (let n = 1; n <= goal; n++) {
    const { col, row } = cell(board, n);
    const last = n === goal;
    squares.push(
      <g key={n}>
        <rect x={col} y={row} width="1" height="1" fill={last ? "#ffcf3a" : squareFill(theme, col, row)}
          stroke={theme.ink} strokeOpacity={theme.night ? 0.28 : 0.2} strokeWidth="0.025" />
        {last && <polygon points={starPoints(col + 0.5, row + 0.56, 0.36)} fill="#fff" stroke="#b47a00" strokeWidth="0.035" strokeLinejoin="round" />}
      </g>);
  }
  return <g>{squares}</g>;
}, sameGrid);

/** Square numbers, drawn over the snakes and ladders with a halo in the square's own colour so they always show. */
export const Numbers = memo(function Numbers({ board }) {
  const theme = THEMES[board.theme] || THEMES.classic;
  const goal = board.w * board.h;
  const font = Math.min(0.31, 0.21 + board.w * 0.0065);      // small boards have big squares already
  const out = [];
  for (let n = 1; n <= goal; n++) {
    const { col, row } = cell(board, n);
    const last = n === goal;
    out.push(<text key={n} x={col + 0.07} y={row + 0.05 + font * 0.8} fontSize={font} fill={last ? "#5b3a00" : theme.ink}
      stroke={last ? "#ffcf3a" : squareFill(theme, col, row)} className="snk-number">{n}</text>);
  }
  return <g strokeWidth={font * 0.3} strokeLinejoin="round" paintOrder="stroke">{out}</g>;
}, sameGrid);

/**
 * Drawing of a whole board, 1 unit per square. Used by the game, the editor and thumbnails.
 * Every snake and ladder is a <g data-kind="snakes|ladders" data-index="i">; `selected` is
 * {kind, index}. `children` are drawn on top.
 */
export function SnakesArt({ board, selected, showNumbers = true, heads = true, children, svgProps }) {
  const isOn = (kind, i) => selected?.kind === kind && selected.index === i;
  return (
    <svg viewBox={`0 0 ${board.w} ${board.h}`} {...svgProps} className={`snk-svg ${svgProps?.className || ""}`}>
      <Squares board={board} />
      {board.ladders.map((l, i) => <Ladder key={`l${i}`} board={board} link={l} index={i} selected={isOn("ladders", i)} />)}
      {board.snakes.map((l, i) => <Snake key={`s${i}`} board={board} link={l} index={i} selected={isOn("snakes", i)} withHead={heads} />)}
      {showNumbers && <Numbers board={board} />}
      {children}
    </svg>
  );
}

// ------------------------------------------------------------------ the playable board
const FRAME = 0.28;                // frame around the squares, in squares
const TRAY = 1;                    // where tokens wait for their first roll
const TOKEN = 0.92;
const HOP_MS = 172;
const VIA_MS = 1060;
const PAUSE = 70;
const SHUFFLE_MS = 2700;           // the server waits SHUFFLE_SECONDS (2.9 s) before the next roll                  // a breath between landing and the snake or ladder

/** Width / height of the playable board, for whoever lays it out. */
export const boardAspect = (board) => (board.w + FRAME * 2) / (board.h + FRAME + TRAY);

// Token positions are written as a percentage of the token itself, so a rotation or resize in the
// middle of a move needs no recalculation.
const place = (p, scale = 1) =>
  `translate3d(${f3(((p.x - TOKEN / 2) / TOKEN) * 100)}%,${f3(((p.y - TOKEN / 2) / TOKEN) * 100)}%,0) scale(${f3(scale)})`;
const smooth = (t) => t * t * (3 - 2 * t);

/** Space between pawns waiting in the tray: they squeeze up when many wait. */
const trayGap = (board, count) => Math.min(0.78, (board.w - 1.6) / Math.max(1, count - 1));

/** Where a pawn stands: on a square, or in the tray next to square 1. */
function standing(board, score, slot = 0, gap = 0.78) {
  if (score > 0) return cell(board, Math.min(score, board.w * board.h));
  const one = cell(board, 1);
  const bottom = (board.corner || "bl")[0] === "b";
  const dir = (board.corner || "bl")[1] === "l" ? 1 : -1;
  return { x: one.x + dir * slot * gap, y: bottom ? board.h + TRAY / 2 - 0.03 : -TRAY / 2 + 0.12 };
}

/** Where a pawn would land with `dice`, before any snake or ladder; null if it can't move. */
function landing(goal, from, dice, finish) {
  if (from >= goal) return null;
  const land = from + dice;
  if (land <= goal) return land;
  return finish === "pass" ? goal : finish === "bounce" ? goal - (land - goal) : null;
}

/** Hops square by square: {ground, lift, shadow} keyframes with times in ms. */
function hops(board, from, squares, slot, gap) {
  const points = [standing(board, from, slot, gap), ...squares.map((n) => cell(board, n))];
  const ground = [], lift = [], shadow = [];
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i], b = points[i + 1];
    for (let s = i ? 1 : 0; s <= 6; s++) {
      const u = s / 6, t = (i + u) * HOP_MS;
      const fly = Math.min(1, Math.max(0, (u - 0.08) / 0.84));
      const h = 4 * fly * (1 - fly), m = smooth(fly);
      ground.push({ t, transform: place({ x: a.x + (b.x - a.x) * m, y: a.y + (b.y - a.y) * m }) });
      lift.push({ t, transform: `translate3d(0,${f3(-h * 58)}%,0) scale(${h ? f3(1 - 0.07 * h) : 1.14},${h ? f3(1 + 0.1 * h) : 0.84})` });
      shadow.push({ t, transform: `scale(${f3(1 - h * 0.35)})`, opacity: 1 - h * 0.45 });
    }
  }
  return { ground, lift, shadow, ms: (points.length - 1) * HOP_MS };
}

/** Up a ladder: one rung at a time, leaning left and right. */
function climb(board, link, start) {
  const g = ladderGeometry(board, link);
  const n = Math.min(g.rungs.length + 1, 14);
  const ground = [], lift = [], shadow = [{ t: start, opacity: 1, transform: "none" }, { t: start + 60, opacity: 0, transform: "none" }];
  const ms = VIA_MS - 90;
  for (let i = 0; i <= n * 3; i++) {
    const u = i / (n * 3), k = Math.floor(i / 3), f = (i % 3) / 3;
    const t = start + u * ms;
    ground.push({ t, transform: place(g.at(Math.min(1, (k + smooth(f)) / n)), 0.94) });
    const lean = (k % 2 ? 1 : -1) * Math.sin(f * Math.PI) * 13;
    lift.push({ t, transform: `translate3d(0,${f3(-10 - Math.sin(f * Math.PI) * 14)}%,0) rotate(${f3(lean)}deg) scale(1,${f3(1 + Math.sin(f * Math.PI) * 0.1)})` });
  }
  const end = start + VIA_MS;
  ground.push({ t: end, transform: place(g.at(1)) });
  lift.push({ t: end - 45, transform: "translate3d(0,-34%,0) scale(0.96,1.08)" }, { t: end, transform: "none" });
  shadow.push({ t: end - 60, opacity: 0, transform: "none" }, { t: end, opacity: 1, transform: "none" });
  return { ground, lift, shadow, ms: VIA_MS, rungs: n };
}

/** Down a snake along its own curve, measured by distance so the speed has no jumps. */
function slide(board, link, start) {
  const { points, length } = snakePath(board, link);
  const ground = [], lift = [], shadow = [{ t: start, opacity: 1, transform: "none" }, { t: start + 80, opacity: 0, transform: "none" }];
  const bite = 190, ms = VIA_MS - bite;
  ground.push({ t: start, transform: place(points[0]) });
  lift.push({ t: start, transform: "none" }, { t: start + 90, transform: "translate3d(0,-46%,0) scale(0.9,1.15)" });
  const N = 34;
  let seg = 1, before = 0;
  for (let i = 0; i <= N; i++) {
    const u = i / N;
    const d = length * (u < 0.15 ? u * u * 2.2 : smooth(u) * 0.5 + u * 0.5 - 0.027 * (1 - u));
    let step = Math.hypot(points[seg].x - points[seg - 1].x, points[seg].y - points[seg - 1].y);
    while (seg < points.length - 1 && before + step < d) {
      before += step;
      seg++;
      step = Math.hypot(points[seg].x - points[seg - 1].x, points[seg].y - points[seg - 1].y);
    }
    const k = Math.max(0, Math.min(1, (d - before) / (step || 1)));
    const a = points[seg - 1], b = points[seg];
    const t = start + bite + u * ms;
    ground.push({ t, transform: place({ x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k }, 0.82 + 0.18 * u * u) });
    if (i < N) lift.push({ t, transform: `rotate(${f3(Math.sin(u * 15) * 24 * (1 - u * 0.6))}deg) scale(${f3(1.04 + Math.sin(u * 22) * 0.06)},${f3(0.96 - Math.sin(u * 22) * 0.06)})` });
  }
  const end = start + VIA_MS;
  lift.push({ t: end, transform: "none" });
  shadow.push({ t: end - 90, opacity: 0, transform: "none" }, { t: end, opacity: 1, transform: "none" });
  return { ground, lift, shadow, ms: VIA_MS, points };
}

const stopTimer = (id) => (id < 0 ? cancelAnimationFrame(-id) : clearTimeout(id));

function play(el, frames, total, opts) {
  return el.animate(frames.map(({ t, ...f }) => ({ ...f, offset: Math.min(1, Math.max(0, t / total)) })), { duration: total, fill: "forwards", ...opts });
}

const BoardToken = memo(function BoardToken({ id, color, name, x, y, scale, z, turn, pick, onPick, els }) {
  const root = useRef(null), lift = useRef(null), shadow = useRef(null);
  useEffect(() => {
    els[id] = { root: root.current, lift: lift.current, shadow: shadow.current, rest: els[id]?.rest };
    return () => { delete els[id]; };
  }, [id, els]);
  useLayoutEffect(() => {
    const me = (els[id] ||= {});
    const to = place({ x, y }, scale);
    // the board writes the spot where a move ended here, so tokens glide on from there
    const from = me.rest;
    me.rest = to;
    for (const el of [root.current, lift.current, shadow.current]) el.getAnimations().forEach((a) => a.cancel());
    root.current.style.transform = to;
    if (from && from !== to && !reducedMotion()) {
      root.current.animate([{ transform: from }, { transform: to }], { duration: 260, easing: "cubic-bezier(0.3,1.5,0.5,1)" });
    }
  }, [x, y, scale, id, els]);
  return (
    <div ref={root} className={`token snk-token ${pick ? "pick" : ""}`} title={name} style={{ zIndex: z, "--tc": HEX[color], "--d": "120ms" }}
      onPointerDown={pick ? (e) => { e.stopPropagation(); onPick(id); } : undefined} role={pick ? "button" : undefined}
      aria-label={pick ? `Move this pawn of ${name}` : undefined}>
      {(turn || pick) && <span className="snk-turn" />}
      <span ref={shadow} className="token-shadow" />
      <span ref={lift} className="token-lift"><span className="token-body"><Pawn color={color} /></span></span>
    </div>
  );
});

/**
 * Playable board. `players`: [{color, name, score, left}]. Give `step` = {key, last} once the dice
 * have settled; the move is played and `onStepDone(key)` is always called exactly once per key.
 */
sound.loadCarrom?.();                // the wooden taps are shared with carrom

const pawnsOf = (p) => p.pieces || [p.score];
const squaresOf = (players) => Object.fromEntries(players.flatMap((p) => pawnsOf(p).map((n, i) => [`${p.color}:${i}`, n])));

/**
 * `players`: [{color, name, left, pieces: [square per pawn]}]. `pick` = {color, dice, options, finish} while the
 * player whose pawns these are must choose one; `onPick(index)` sends the choice.
 */
export default function SnakesBoard({ board: settled, players, step, onStepDone, turn, pick, onPick }) {
  const [between, setBetween] = useState(null);          // the board while its pieces move
  const board = between || settled;
  const stage = useRef(null), canvas = useRef(null), fx = useRef(null), bulge = useRef(null), heads = useRef([]);
  const els = useRef({}).current;
  const timers = useRef(new Set()).current;
  const lastKey = useRef(null);
  const [shown, setShown] = useState(() => squaresOf(players));
  const [moving, setMoving] = useState(null);
  const done = useRef(onStepDone);
  done.current = onStepDone;

  // Follow the server's positions whenever nothing is being played.
  const scores = players.map((p) => `${p.color}:${pawnsOf(p).join("/")}`).join();
  useEffect(() => {
    if (!moving) setShown(squaresOf(players));
  }, [scores]);                                                      // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    fx.current = new Fx(canvas.current, { pool: 260 });
    const ro = new ResizeObserver(() => fx.current.resize());
    ro.observe(canvas.current);
    return () => { ro.disconnect(); fx.current.destroy(); timers.forEach(stopTimer); timers.clear(); };
  }, [timers]);

  useEffect(() => {
    if (!step || step.key === lastKey.current) return;
    lastKey.current = step.key;
    const { key, last } = step;
    const id = last?.type === "step" ? `${last.color}:${last.piece ?? 0}` : null;
    const finish = () => {
      if (id) setShown((s) => ({ ...s, [id]: last.to }));
      setMoving(null);
      done.current?.(key);
    };
    timers.forEach(stopTimer);                                        // a newer step replaces an unfinished one
    setBetween(null);
    timers.clear();
    const at = (ms, fn) => {
      const id = setTimeout(() => { timers.delete(id); fn(); }, ms);
      timers.add(id);
    };
    let total = 0;
    if (last?.type === "shuffle") {
      total = document.hidden || reducedMotion() ? 0 : reshuffle(last, at);
      at(total, () => { setBetween(null); done.current?.(key); });
      return;
    }
    try {
      const me = id ? els[id] : null;
      if (me?.root && !document.hidden && !reducedMotion()) total = run(last, me, at, id);
    } catch (e) {
      console.error(e);                                              // a broken effect must not stop the game
      total = 0;
    }
    if (total) setMoving(id);
    else if (last?.via === "snake") sound.snakes.bite();          // no animation, but the snake is still heard
    at(total, finish);
  }, [step]);                                                         // eslint-disable-line react-hooks/exhaustive-deps

  const view = THEMES[board.theme] || THEMES.classic;
  const bottom = (board.corner || "bl")[0] === "b";

  /** Every snake and ladder slides to its new place. Returns how long it takes. */
  function reshuffle(last, at) {
    const start = performance.now();
    const px = (p) => {
      const unit = fx.current.w / (board.w + FRAME * 2);
      return [(p.x + FRAME) * unit, (p.y + (bottom ? FRAME : TRAY)) * unit, unit];
    };
    const glow = (b, colorOf) => [...b.snakes, ...b.ladders].forEach((l, i) => {
      const [x, y, u] = px(cell(b, l.from));
      fx.current.ring(x, y, colorOf(l), u * 1.3, 0.4, 3);
      if (i % 2 === 0) fx.current.stars(x, y, ["#fff", "#ffd34d", l.color], u * 0.5, 4);
    });
    sound.snakes.shuffle(SHUFFLE_MS / 1000);
    if (last.board.theme !== last.old.theme) {
      at(SHUFFLE_MS * 0.45, () => {
        stage.current?.animate([{ filter: "brightness(1)" }, { filter: "brightness(1.6)" }, { filter: "brightness(1)" }], { duration: 520, easing: "ease-in-out" });
      });
    }
    glow(last.old, (l) => l.color);
    stage.current?.animate([0, -4, 4, -3, 3, 0].map((d) => ({ transform: `translate3d(${d}px,0,0)` })), { duration: 360 });
    const frame = (now) => {
      const t = Math.min(1, (now - start) / (SHUFFLE_MS - 200));
      setBetween(boardBetween(last.old, last.board, Math.max(0, (t - 0.08) / 0.92)));
      if (t < 1) timers.add(requestAnimationFrame(frame) * -1);
    };
    timers.add(requestAnimationFrame(frame) * -1);
    at(SHUFFLE_MS - 150, () => glow(last.board, () => "#ffd34d"));
    return SHUFFLE_MS;
  }

  /** Starts everything for one step and returns how long it takes. */
  function run(last, me, at, id) {
    const goal = board.w * board.h;
    const px = (p) => {
      const unit = fx.current.w / (board.w + FRAME * 2);
      return [(p.x + FRAME) * unit, (p.y + (bottom ? FRAME : TRAY)) * unit, unit];
    };
    if (last.stuck || last.cancelled) {
      me.lift.animate([0, -9, 8, -6, 4, 0].map((d) => ({ transform: `translate3d(${d}%,0,0) rotate(${d * 0.7}deg)` })), { duration: 420, easing: "ease-out" });
      sound.snakes.stuck();
      return 240;                                        // the shake itself may run on into the next turn
    }
    const squares = [];
    if (last.bounce) {
      for (let n = last.from + 1; n <= goal; n++) squares.push(n);
      for (let n = goal - 1; n >= last.land; n--) squares.push(n);
    } else for (let n = last.from + 1; n <= last.land; n++) squares.push(n);
    const slot = waiting.indexOf(id);
    const walk = squares.length ? hops(board, last.from, squares, Math.max(0, slot), gap) : { ground: [], lift: [], shadow: [], ms: 0 };
    let via = null, link = null, index = -1;
    if (last.via) {
      const list = last.via === "snake" ? board.snakes : board.ladders;
      index = list.findIndex((l) => l.from === last.land);
      link = list[index];
      if (link) via = (last.via === "snake" ? slide : climb)(board, link, walk.ms + PAUSE);
    }
    const total = walk.ms + (via ? PAUSE + via.ms : 0);
    if (!total) return 0;
    for (const part of ["ground", "lift", "shadow"]) {
      const frames = [...walk[part], ...(via?.[part] || [])];
      play(part === "ground" ? me.root : me[part], frames, total);
    }
    const end = cell(board, last.to);
    me.rest = place(end);

    squares.forEach((n, i) => at((i + 0.92) * HOP_MS, () => {
      const [x, y, u] = px(cell(board, n));
      sound.snakes.hop();
      fx.current.dust(x, y + u * 0.3, LIGHT[last.color], u);
      if (i === squares.length - 1) fx.current.tile(x, y, HEX[last.color], u);
      if (last.bounce && n === goal) fx.current.ring(x, y, "#ffd34d", u * 1.4, 0.35, 3);
    }));

    if (via && last.via === "ladder") {
      at(walk.ms + PAUSE, () => {
        sound.snakes.climb(via.rungs, (VIA_MS - 90) / 1000);
      });
      const g = ladderGeometry(board, link);
      for (let i = 1; i <= 4; i++) {
        at(walk.ms + PAUSE + (i / 4.4) * VIA_MS, () => {
          const [x, y, u] = px(g.at(i / 4));
          fx.current.stars(x, y, ["#ffd34d", "#fff", link.color], u * 0.55, 4);
        });
      }
      at(total - 40, () => { const [x, y, u] = px(end); fx.current.ring(x, y, "#ffd34d", u * 1.7, 0.45, 4); });
    } else if (via) {
      const head = heads.current[index];
      const bite = walk.ms + PAUSE;
      head?.animate([
        { transform: "scale(1)" }, { transform: "scale(1.75)", offset: 0.35 }, { transform: "scale(0.9,1.3)", offset: 0.6 }, { transform: "scale(1)" },
      ], { delay: bite - 90, duration: 460, easing: "ease-out" });
      // the lump travelling through the body, just under the token
      const lump = bulge.current;
      lump.style.setProperty("--c", link.color);
      play(lump, [{ t: 0, transform: via.ground[0].transform }, ...via.ground].map((f, i, all) => ({
        ...f, transform: f.transform.replace(/scale\(.*\)/, `scale(${f3(i < 3 || i > all.length - 3 ? 0 : 0.56)})`),
      })), total, { fill: "none" });
      at(bite, () => {
        const [x, y, u] = px(cell(board, last.land));
        sound.snakes.bite();
        sound.snakes.slide((VIA_MS - 190) / 1000);
        fx.current.ring(x, y, link.color, u * 2, 0.4, 5);
        fx.current.burst(x, y, [link.color, "#fff", HEX[last.color]], u, 26, 8);
        stage.current?.animate([0, -6, 5, -3, 2, 0].map((d, i) => ({ transform: `translate3d(${d}px,${i % 2 ? d / 2 : -d / 2}px,0)` })), { duration: 280, easing: "ease-out" });
      });
      at(total - 30, () => { const [x, y, u] = px(end); fx.current.dust(x, y + u * 0.25, link.color, u); fx.current.ring(x, y, link.color, u, 0.3, 3); });
    }
    if (last.home && !last.finished) {
      at(total - 20, () => {
        const [x, y, u] = px(end);
        sound.snakes.home();
        fx.current.ring(x, y, "#ffd34d", u * 2, 0.5, 4);
        fx.current.stars(x, y, ["#ffd34d", "#fff", HEX[last.color]], u, 12);
      });
    }
    if (last.finished) {
      at(total - 20, () => {
        const [x, y, u] = px(end);
        const gold = ["#ffd34d", "#fff", HEX[last.color]];
        sound.snakes.finish();
        fx.current.ring(x, y, "#ffd34d", u * 3, 0.6, 5);
        fx.current.stars(x, y, gold, u, 22);
        fx.current.later(220, () => fx.current.firework(x, y, gold, Math.min(20, u * 0.5)));
      });
    }
    return total;
  }

  const live = players.filter((p) => !p.left);
  const pawns = live.flatMap((p) => pawnsOf(p).map((n, i) => {
    const id = `${p.color}:${i}`;
    return { id, i, color: p.color, name: p.name, square: shown[id] ?? n };
  }));
  const waiting = pawns.filter((t) => !(t.square > 0)).map((t) => t.id);
  const gap = trayGap(board, waiting.length);
  const groups = {};
  for (const t of pawns) if (t.square > 0 && moving !== t.id) (groups[t.square] ||= []).push(t.id);
  const goal = board.w * board.h;
  const picks = pick && !moving ? pick.options : [];
  const targets = picks.map((i) => {
    const t = pawns.find((x) => x.id === `${pick.color}:${i}`);
    const land = t && landing(goal, t.square, pick.dice, pick.finish);
    return land ? { i, land, ...cell(board, land) } : null;
  }).filter((t, k, all) => t && all.findIndex((o) => o?.land === t.land) === k);
  const pad = { left: `${(FRAME / (board.w + FRAME * 2)) * 100}%`, top: `${((bottom ? FRAME : TRAY) / (board.h + FRAME + TRAY)) * 100}%`,
    width: `${(board.w / (board.w + FRAME * 2)) * 100}%`, height: `${(board.h / (board.h + FRAME + TRAY)) * 100}%` };
  const snakeHeads = useMemo(() => board.snakes.map((l) => ({ ...snakePath(board, l), color: l.color })), [board]);
  const trayRow = standing(board, 0);
  const startLeft = (board.corner || "bl")[1] === "l";

  return (
    <div ref={stage} className="snk-stage" style={{ "--snk-bg": view.bg, "--snk-w": board.w, aspectRatio: boardAspect(board) }}>
      <div className="snk-squares" style={pad}>
        <SnakesArt board={board} heads={false} showNumbers={false} svgProps={{ role: "img", "aria-label": "Snakes and ladders board" }} />
        <svg className="snk-tray" viewBox={`0 0 ${board.w} ${board.h}`} aria-hidden>
          {waiting.length * gap < board.w - 2.4 && (
            <text x={startLeft ? waiting.length * gap + 0.25 : board.w - waiting.length * gap - 0.25} y={trayRow.y + 0.18}
              textAnchor={startLeft ? "start" : "end"}>{bottom ? "▲" : "▼"} START</text>)}
        </svg>
        {snakeHeads.map((s, i) => (
          <div key={i} className="snk-head" style={{ left: `${((s.head.x - 0.75) / board.w) * 100}%`, top: `${((s.head.y - 0.75) / board.h) * 100}%`, width: `${(1.5 / board.w) * 100}%` }}>
            <div ref={(el) => { heads.current[i] = el; }}>
              <div style={{ transform: `rotate(${f3(s.head.angle)}deg)` }}>
                <svg viewBox="-0.75 -0.75 1.5 1.5" className={i < 14 ? "idle" : ""} style={{ "--i": i }} aria-hidden><Head color={s.color} width={s.width} /></svg>
              </div>
            </div>
          </div>
        ))}
        <svg className="snk-numbers" viewBox={`0 0 ${board.w} ${board.h}`} aria-hidden><Numbers board={board} /></svg>
        {targets.map((t) => (
          <button key={t.land} type="button" className="snk-target" aria-label={`Move a pawn to square ${t.land}`}
            style={{ left: `${(t.col / board.w) * 100}%`, top: `${(t.row / board.h) * 100}%`, width: `${100 / board.w}%`, "--tc": HEX[pick.color] }}
            onClick={() => onPick?.(t.i)}><span /></button>
        ))}
        <div ref={bulge} className="snk-bulge" />
        {pawns.map((t) => {
          const group = groups[t.square] || [];
          const n = moving === t.id ? 1 : group.length;
          const at = standing(board, t.square, Math.max(0, waiting.indexOf(t.id)), gap);
          let { x, y } = at, scale = t.square > 0 ? 1 : gap < 0.6 ? 0.7 : 0.86;
          if (t.square > 0 && n > 1) {
            const a = (group.indexOf(t.id) / n) * Math.PI * 2 + Math.PI / 4;
            const r = n > 4 ? 0.27 : n > 2 ? 0.22 : 0.18;
            x += Math.cos(a) * r;
            y += Math.sin(a) * r;
            scale = n > 4 ? 0.5 : n > 2 ? 0.62 : 0.74;
          }
          const canPick = picks.includes(t.i) && t.color === pick.color;
          return <BoardToken key={t.id} id={t.id} color={t.color} name={t.name} x={x} y={y} scale={scale} els={els}
            z={moving === t.id ? 50 : canPick ? 40 : 12 + Math.round(y)} turn={turn === t.color && !moving && !pick}
            pick={canPick} onPick={(id) => onPick?.(Number(id.split(":")[1]))} />;
        })}
      </div>
      <canvas ref={canvas} className="fx-layer snk-fx" />
    </div>
  );
}
