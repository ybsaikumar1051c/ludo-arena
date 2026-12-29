import { useEffect, useId, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Fx, reducedMotion } from "../lib/fx.js";
import { HEX } from "../lib/board.js";
import { battleSound as bs } from "../lib/battleSound.js";
import "../battleship.css";

const C = 10;                                   // one cell, in svg units
const LETTERS = "ABCDEFGHIJKL";
const SHIP_NAMES = { 6: "Dreadnought", 5: "Carrier", 4: "Battleship", 3: "Cruiser", 2: "Destroyer" };
const WEAPONS = [
  { id: "shot", name: "Shell", tip: "One cell" },
  { id: "bomb", name: "Bomb", tip: "A 3×3 area" },
  { id: "torpedo", name: "Torpedo", tip: "Runs along a line until it hits a ship" },
  { id: "radar", name: "Sonar", tip: "Counts ship cells in a 3×3, no damage" },
];
const DIRS = [["right", "→"], ["left", "←"], ["down", "↓"], ["up", "↑"]];
const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : "");
const k = (x, y) => `${x},${y}`;
const sleepy = () => reducedMotion() || document.hidden;

// ------------------------------------------------------------------ fleet helpers
export function shipCells(s) {
  return Array.from({ length: s.len }, (_, i) => (s.dir === "h" ? [s.x + i, s.y] : [s.x, s.y + i]));
}

function fits(ships, i, cand, n) {
  const cells = shipCells(cand);
  if (cells.some(([x, y]) => x < 0 || y < 0 || x >= n || y >= n)) return false;
  const taken = new Set(ships.flatMap((s, j) => (j === i ? [] : shipCells(s).map(([x, y]) => k(x, y)))));
  return !cells.some(([x, y]) => taken.has(k(x, y)));
}

export function randomFleet(n, lengths) {
  for (let attempt = 0; attempt < 400; attempt++) {
    const ships = [];
    const near = new Set();
    for (const len of [...lengths].sort((a, b) => b - a)) {
      let ok = false;
      for (let t = 0; t < 200 && !ok; t++) {
        const dir = Math.random() < 0.5 ? "h" : "v";
        const s = { x: Math.floor(Math.random() * (n - (dir === "h" ? len - 1 : 0))), y: Math.floor(Math.random() * (n - (dir === "v" ? len - 1 : 0))), len, dir };
        const cells = shipCells(s);
        if (cells.some(([x, y]) => near.has(k(x, y)) && (attempt < 200 || ships.some((o) => shipCells(o).some(([a, b]) => a === x && b === y))))) continue;
        cells.forEach(([x, y]) => { for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) near.add(k(x + i, y + j)); });
        ships.push(s);
        ok = true;
      }
      if (!ok) break;
    }
    if (ships.length === lengths.length) return ships;
  }
  return [];
}

/** The parts of the state the board draws, so a step's results can be shown as they land. */
function fromGame(g) {
  const boards = {};
  for (const [c, b] of Object.entries(g.boards || {})) {
    boards[c] = {
      ships: b.ships.map((s) => ({ ...s })),
      shots: Object.fromEntries(b.shots.map(([x, y, hit]) => [k(x, y), hit])),
      radars: [...b.radars],
      left: [...b.left],
    };
  }
  return { boards };
}

function applyLast(m, last) {
  const b = m.boards[last?.target];
  if (!b || last.type !== "fire") return;
  for (const c of last.cells || []) b.shots[k(c.x, c.y)] = c.hit;
  if (last.weapon === "radar") b.radars.push({ x: last.x, y: last.y, count: last.radar });
  for (const s of last.sunk || []) {
    const own = b.ships.find((o) => o.x === s.x && o.y === s.y && o.len === s.len && o.dir === s.dir);
    if (own) own.sunk = true;
    else b.ships.push({ ...s, sunk: true });
    const i = b.left.indexOf(s.len);
    if (i >= 0) b.left.splice(i, 1);
  }
}

// ------------------------------------------------------------------ art
function hullPath(len) {
  const w = len * C;
  return `M1.2 5 C1.2 2.4 4 1.3 7 1.3 L${w - 10} 1.3 C${w - 4} 1.3 ${w - 1.2} 3.4 ${w - 0.5} 5 C${w - 1.2} 6.6 ${w - 4} 8.7 ${w - 10} 8.7 L7 8.7 C4 8.7 1.2 7.6 1.2 5 Z`;
}

function Ship({ s, cls = "", ghost }) {
  const w = s.len * C;
  const tf = s.dir === "h" ? `translate(${s.x * C} ${s.y * C})` : `translate(${s.x * C + C} ${s.y * C}) rotate(90)`;
  const turrets = s.len >= 3 ? [1, s.len - 2] : [0];
  const bridge = Math.floor(s.len / 2) * C - (s.len % 2 ? 0 : 5);
  return (
    <g transform={tf} className={`bs-ship ${s.sunk ? "sunk" : ""} ${ghost ? "ghost" : ""} ${cls}`}>
      <g className="bs-ship-body">
        <path d={hullPath(s.len)} className="bs-hull" />
        <path d={`M5 3.2 L${w - 11} 3.2 C${w - 6} 3.2 ${w - 3.6} 4.2 ${w - 3} 5 C${w - 3.6} 5.8 ${w - 6} 6.8 ${w - 11} 6.8 L5 6.8 C3.6 6.8 3 6 3 5 C3 4 3.6 3.2 5 3.2Z`} className="bs-deck" />
        <rect x={bridge + 1.5} y="3" width="6.5" height="4" rx="0.8" className="bs-bridge" />
        {turrets.map((t, i) => (
          <g key={i} transform={`translate(${t * C + 5} 5)`}>
            <path d={i === 0 && s.len >= 3 ? "M0 0 L-4.2 0" : "M0 0 L4.2 0"} className="bs-barrel" />
            <circle r="1.7" className="bs-turret" />
          </g>
        ))}
      </g>
    </g>
  );
}

function Hit({ x, y, fresh }) {
  return (
    <g transform={`translate(${x * C + 5} ${y * C + 5})`} className={`bs-hit ${fresh ? "fresh" : ""}`}>
      <circle r="4.4" className="bs-scorch" />
      <g className="bs-flame">
        <path d="M0 -3.8 C2.4 -1.6 2.6 0.4 2 1.8 C1.4 3 0.8 3.2 0 3.2 C-0.8 3.2 -1.6 3 -2 1.8 C-2.6 0.4 -1.8 -1.2 0 -3.8Z" fill="#ff7a1a" />
        <path d="M0 -1.4 C1.2 -0.2 1.2 1 0.9 1.8 C0.6 2.4 -0.6 2.4 -0.9 1.8 C-1.2 1 -1 0 0 -1.4Z" fill="#ffe27a" />
      </g>
    </g>
  );
}

function Miss({ x, y, fresh }) {
  return (
    <g transform={`translate(${x * C + 5} ${y * C + 5})`} className={`bs-miss ${fresh ? "fresh" : ""}`}>
      <circle r="2.6" className="bs-miss-ring" />
      <circle r="1.3" className="bs-miss-dot" />
    </g>
  );
}

function Shell({ innerRef }) {
  return (
    <g ref={innerRef} style={{ display: "none" }} className="bs-shell">
      <ellipse className="bs-shell-shadow" rx="2.4" ry="1.2" />
      <g className="bs-shell-body">
        <path d="M-6 0 L-1 -1.2 L2.4 -1.2 C3.6 -1.2 4.6 -0.5 5 0 C4.6 0.5 3.6 1.2 2.4 1.2 L-1 1.2 Z" fill="#3d4550" />
        <path d="M-9 0 L-5 -0.9 L-5 0.9Z" fill="#ffb347" opacity="0.9" />
      </g>
    </g>
  );
}

function Torpedo({ innerRef }) {
  return (
    <g ref={innerRef} style={{ display: "none" }} className="bs-torp">
      <path d="M-14 0 L-3 -1" className="bs-wake" />
      <path d="M-14 0 L-3 1" className="bs-wake" />
      <rect x="-4" y="-1.2" width="8" height="2.4" rx="1.2" fill="#2b323b" />
      <circle cx="4" r="1.2" fill="#e0263f" />
    </g>
  );
}

// ------------------------------------------------------------------ one grid
function Grid({ n, board, mine, big, landed, sinking, reveal, aim, preview, onCell, onShipDown, drag, svgRef, shellRef, torpRef, sweep, place, dimmed }) {
  const id = useId().replace(/:/g, "");
  const W = n * C;
  const ships = board?.ships || [];
  const shots = { ...(board?.shots || {}), ...(landed || {}) };
  const lastFresh = landed || {};
  return (
    <svg ref={svgRef} className={`bs-grid ${big ? "big" : "small"} ${mine ? "mine" : "foe"} ${dimmed ? "dimmed" : ""}`} viewBox={`-7 -7 ${W + 9} ${W + 9}`}
      onPointerDown={place?.down} onPointerMove={place?.move} onPointerUp={place?.up} onPointerCancel={place?.up}>
      <defs>
        <linearGradient id={`sea${id}`} x1="0" y1="0" x2="0.4" y2="1">
          <stop offset="0" stopColor={mine ? "#2d8fd6" : "#1f5f9f"} />
          <stop offset="1" stopColor={mine ? "#155ea6" : "#0d3567"} />
        </linearGradient>
        <pattern id={`wave${id}`} width="20" height="12" patternUnits="userSpaceOnUse">
          <path d="M0 6 Q5 3 10 6 T20 6" fill="none" stroke="#fff" strokeOpacity="0.12" strokeWidth="0.7" />
        </pattern>
        <clipPath id={`clip${id}`}><rect width={W} height={W} rx="2" /></clipPath>
      </defs>
      {Array.from({ length: n }, (_, i) => (
        <g key={i} className="bs-label">
          <text x={i * C + 5} y="-2.2" textAnchor="middle">{LETTERS[i]}</text>
          <text x="-2.6" y={i * C + 6.4} textAnchor="end">{i + 1}</text>
        </g>
      ))}
      <rect width={W} height={W} rx="2" fill={`url(#sea${id})`} />
      <g clipPath={`url(#clip${id})`}>
        <rect x={-40} y={-24} width={W + 80} height={W + 48} fill={`url(#wave${id})`} className="bs-waves" />
        <rect x={-40} y={-18} width={W + 80} height={W + 48} fill={`url(#wave${id})`} className="bs-waves b" />
      </g>
      <g className="bs-lines">
        {Array.from({ length: n + 1 }, (_, i) => <path key={i} d={`M${i * C} 0V${W}M0 ${i * C}H${W}`} />)}
      </g>
      {(board?.radars || []).map((r, i) => (
        <g key={`r${i}`} className={`bs-radar-mark ${r.count ? "warm" : ""}`}>
          <rect x={(r.x - 1) * C + 0.6} y={(r.y - 1) * C + 0.6} width={3 * C - 1.2} height={3 * C - 1.2} rx="2" />
          <circle cx={r.x * C + 5} cy={r.y * C + 5} r="3.4" />
          <text x={r.x * C + 5} y={r.y * C + 6.6} textAnchor="middle">{r.count}</text>
        </g>
      ))}
      {reveal?.filter((s) => !s.sunk).map((s, i) => <Ship key={`rv${i}`} s={s} cls="revealed" />)}
      {ships.map((s, i) => (
        <g key={`s${i}`} onPointerDown={onShipDown ? (e) => onShipDown(e, i) : undefined} className={onShipDown ? "bs-drag" : ""}>
          <Ship s={drag?.i === i ? { ...s, x: drag.x, y: drag.y, dir: drag.dir || s.dir } : s}
            cls={`${drag?.i === i ? (drag.ok ? "lifted" : "lifted bad") : ""} ${sinking?.has(`${s.x},${s.y},${s.len},${s.dir}`) ? "sinking" : ""}`} />
        </g>
      ))}
      {Object.entries(shots).map(([key, hit]) => {
        const [x, y] = key.split(",").map(Number);
        return hit ? <Hit key={key} x={x} y={y} fresh={key in lastFresh} /> : <Miss key={key} x={x} y={y} fresh={key in lastFresh} />;
      })}
      {preview}
      {sweep && (
        <g className="bs-sweep" transform={`translate(${sweep.x * C + 5} ${sweep.y * C + 5})`}>
          <rect x={-15} y={-15} width={30} height={30} rx="2" className="bs-sweep-box" />
          <circle r="15" className="bs-sweep-ring" />
          <g className="bs-sweep-beam"><path d="M0 0 L16 -6 A17 17 0 0 1 16 6 Z" /></g>
        </g>
      )}
      {onCell && Array.from({ length: n * n }, (_, i) => {
        const x = i % n; const y = Math.floor(i / n);
        return <rect key={`h${i}`} x={x * C} y={y * C} width={C} height={C} className={`bs-cell ${aim && aim.x === x && aim.y === y ? "aimed" : ""}`} onClick={() => onCell(x, y)} />;
      })}
      {shellRef && <Shell innerRef={shellRef} />}
      {torpRef && <Torpedo innerRef={torpRef} />}
    </svg>
  );
}

function FleetStatus({ fleet, left, label, color }) {
  const remaining = [...left];
  const items = [...fleet].sort((a, b) => b - a).map((len) => {
    const i = remaining.indexOf(len);
    if (i >= 0) { remaining.splice(i, 1); return { len, sunk: false }; }
    return { len, sunk: true };
  });
  return (
    <div className="bs-status">
      <b style={{ "--c": color }}>{label}</b>
      <div className="bs-status-ships">
        {items.map((s, i) => (
          <span key={i} className={s.sunk ? "sunk" : ""} title={SHIP_NAMES[s.len]}>
            {Array.from({ length: s.len }, (_, j) => <i key={j} />)}
          </span>
        ))}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ the board
export default function BattleshipBoard({ game: g, step, onStepDone, canPlay, local, you = [], turnName, names, onPlace, onFire }) {
  const n = g.size;
  const order = Object.keys(g.placed || g.boards || {});
  const mineAll = you.filter((c) => order.includes(c));
  const both = local && mineAll.length > 1;
  const phase = step ? "fire" : g.phase;
  const nameOf = (c) => names?.[c] || (c === g.turn && turnName) || cap(c);

  // who is looking at the screen right now
  let viewer;
  if (phase === "place") viewer = both ? order.find((c) => !g.placed[c]) || mineAll[0] : mineAll[0] || order[0];
  else if (phase === "fire") viewer = both ? (step ? step.last.color : g.turn) : mineAll[0] || order[0];
  else viewer = mineAll[0] || order[0];
  const foe = order.find((c) => c !== viewer);

  // a copy of the boards that a step's results are added to as they land
  const model = useRef(null);
  if (!step || !model.current) model.current = fromGame(g);
  const m = model.current;

  const [revealed, setRevealed] = useState(null);           // pass & play: whose eyes the screen is for
  const curtain = both && !step && phase !== "done" && viewer && revealed !== viewer;
  useEffect(() => { if (!both) setRevealed(null); }, [both]);

  // ---------------------------------------------------------------- placing
  const [ships, setShips] = useState(() => randomFleet(n, g.fleet));
  const [drag, setDrag] = useState(null);
  const placeSvg = useRef(null);
  const dragRef = useRef(null);
  const placing = phase === "place" && mineAll.includes(viewer) && !g.placed[viewer];
  useEffect(() => { if (placing) setShips(randomFleet(n, g.fleet)); }, [placing, viewer, g.round, n]);   // eslint-disable-line

  const toCell = (e) => {
    const svg = placeSvg.current;
    const mtx = svg?.getScreenCTM();
    if (!mtx) return null;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(mtx.inverse());
    return [p.x / C, p.y / C];
  };
  const onShipDown = (e, i) => {
    if (!placing) return;
    e.stopPropagation();
    const at = toCell(e);
    if (!at) return;
    placeSvg.current.setPointerCapture?.(e.pointerId);
    const s = ships[i];
    dragRef.current = { i, ox: at[0] - s.x, oy: at[1] - s.y, x: s.x, y: s.y, moved: false, ok: true, sx: e.clientX, sy: e.clientY };
    setDrag({ ...dragRef.current });
  };
  const place = {
    move: (e) => {
      const d = dragRef.current;
      if (!d) return;
      const at = toCell(e);
      if (!at) return;
      if (Math.hypot(e.clientX - d.sx, e.clientY - d.sy) > 6) d.moved = true;
      if (!d.moved) return;
      const s = ships[d.i];
      const x = Math.max(0, Math.min(n - (s.dir === "h" ? s.len : 1), Math.round(at[0] - d.ox)));
      const y = Math.max(0, Math.min(n - (s.dir === "v" ? s.len : 1), Math.round(at[1] - d.oy)));
      if (x !== d.x || y !== d.y) {
        d.x = x; d.y = y; d.ok = fits(ships, d.i, { ...s, x, y }, n);
        bs.click();
        setDrag({ ...d });
      }
    },
    up: () => {
      const d = dragRef.current;
      if (!d) return;
      dragRef.current = null;
      setDrag(null);
      const s = ships[d.i];
      if (!d.moved) {
        // a tap turns the ship; nudged back inside the grid if it would stick out
        const dir = s.dir === "h" ? "v" : "h";
        let cand = { ...s, dir };
        cand.x = Math.min(cand.x, n - (dir === "h" ? s.len : 1));
        cand.y = Math.min(cand.y, n - (dir === "v" ? s.len : 1));
        if (fits(ships, d.i, cand, n)) { bs.rotate(); setShips(ships.map((o, j) => (j === d.i ? cand : o))); } else bs.click();
        return;
      }
      if (d.ok) { bs.place(); setShips(ships.map((o, j) => (j === d.i ? { ...o, x: d.x, y: d.y } : o))); }
    },
  };
  const ready = () => {
    bs.place();
    onPlace?.(ships.map(({ x, y, len, dir }) => ({ x, y, len, dir })), viewer);
  };

  // ---------------------------------------------------------------- aiming
  const [weapon, setWeapon] = useState("shot");
  const [tdir, setTdir] = useState("right");
  const [aim, setAim] = useState(null);
  const sent = useRef(-1);
  const uses = g.uses?.[viewer] || {};
  const myTurn = phase === "fire" && !step && g.turn === viewer && mineAll.includes(g.turn) && canPlay !== false && !curtain;
  useEffect(() => { setAim(null); if (weapon !== "shot" && !(g.uses?.[g.turn]?.[weapon] > 0)) setWeapon("shot"); }, [g.version]);   // eslint-disable-line

  const foeShots = m.boards[foe]?.shots || {};
  const usable = (x, y) => {
    if (weapon === "shot") return !(k(x, y) in foeShots);
    return true;
  };
  const fire = (x, y) => {
    if (!myTurn || sent.current === g.version) return;
    sent.current = g.version;
    setAim(null);
    onFire?.(weapon === "torpedo" ? { x, y, weapon, dir: tdir } : { x, y, weapon });
  };
  const onCell = (x, y) => {
    if (!myTurn) return;
    if (!usable(x, y)) { bs.click(); return; }
    if (aim && aim.x === x && aim.y === y) { fire(x, y); return; }
    bs.click();
    setAim({ x, y });
  };

  const preview = useMemo(() => {
    if (!aim || !myTurn) return null;
    const { x, y } = aim;
    if (weapon === "bomb" || weapon === "radar") {
      return <rect className={`bs-aim area ${weapon}`} x={(x - 1) * C} y={(y - 1) * C} width={3 * C} height={3 * C} rx="2" />;
    }
    if (weapon === "torpedo") {
      const horiz = tdir === "right" || tdir === "left";
      return (
        <g className="bs-aim line">
          <rect x={horiz ? 0 : x * C + 1} y={horiz ? y * C + 1 : 0} width={horiz ? n * C : C - 2} height={horiz ? C - 2 : n * C} rx="2" />
          <text x={horiz ? (tdir === "right" ? 4 : n * C - 4) : x * C + 5} y={horiz ? y * C + 7 : (tdir === "down" ? 7 : n * C - 3)} textAnchor="middle">
            {DIRS.find(([d]) => d === tdir)[1]}
          </text>
        </g>
      );
    }
    return (
      <g className="bs-aim cross" transform={`translate(${x * C + 5} ${y * C + 5})`}>
        <circle r="4" /><path d="M-6 0H-2M2 0H6M0 -6V-2M0 2V6" />
      </g>
    );
  }, [aim, weapon, tdir, myTurn, n]);

  // ---------------------------------------------------------------- the show
  const [landed, setLanded] = useState(null);       // cells of the playing step that have landed
  const [sinking, setSinking] = useState(null);
  const [sweep, setSweep] = useState(null);
  const [banner, setBanner] = useState(null);
  const [reveal, setReveal] = useState(null);
  const bigSvg = useRef(null);
  const shellRef = useRef(null);
  const torpRef = useRef(null);
  const canvas = useRef(null);
  const wrap = useRef(null);
  const fx = useRef(null);
  const doneKey = useRef(null);
  const raf = useRef(0);

  useEffect(() => {
    if (!canvas.current) return undefined;
    fx.current = new Fx(canvas.current, { pool: 360 });
    const ro = new ResizeObserver(() => fx.current?.resize());
    ro.observe(canvas.current);
    return () => { ro.disconnect(); fx.current?.destroy(); fx.current = null; };
  }, [phase === "place"]);     // eslint-disable-line

  // where a cell of the big grid is, in canvas pixels
  const px = (x, y) => {
    const svg = bigSvg.current; const cv = canvas.current;
    const mtx = svg?.getScreenCTM();
    if (!mtx || !cv) return [0, 0, 10];
    const p = new DOMPoint(x * C + 5, y * C + 5).matrixTransform(mtx);
    const r = cv.getBoundingClientRect();
    return [p.x - r.left, p.y - r.top, mtx.a * C * 0.45];
  };
  const boom = (x, y, big) => {
    const f = fx.current; if (!f) return;
    const [X, Y, u] = px(x, y);
    f.ring(X, Y, "#ffe0a0", u * (big ? 3 : 2.2), 0.45, 4);
    f.burst(X, Y, ["#ffb347", "#ff5a1f", "#ffd34d", "#fff3c4", "#c2381b"], u, big ? 40 : 28, big ? 9 : 7);
    for (let i = 0; i < 9; i++) {
      f.spawn({ x: X + (Math.random() - 0.5) * u, y: Y, vx: (Math.random() - 0.5) * u * 2, vy: -u * (1.5 + Math.random() * 2), drag: 1.2,
        color: i % 3 ? "#3b3b40" : "#6b6b70", size: u * 0.35, grow: u * 0.9, life: 1 + Math.random() * 0.6, alpha: 0.45 });
    }
    const el = wrap.current;
    if (el) { el.classList.remove("shake", "shake-big"); void el.offsetWidth; el.classList.add(big ? "shake-big" : "shake"); }
  };
  const splashFx = (x, y) => {
    const f = fx.current; if (!f) return;
    const [X, Y, u] = px(x, y);
    f.ring(X, Y, "#e8f7ff", u * 1.8, 0.55, 3);
    f.ring(X, Y, "#9fd8ff", u * 2.8, 0.8, 2);
    for (let i = 0; i < 16; i++) {
      const a = -Math.PI / 2 + (Math.random() - 0.5) * 1.6;
      const v = u * (3 + Math.random() * 5);
      f.spawn({ x: X, y: Y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, g: 20 * u, drag: 1, color: i % 2 ? "#ffffff" : "#bfe6ff", size: u * (0.08 + Math.random() * 0.1), life: 0.5 + Math.random() * 0.3 });
    }
  };

  useEffect(() => {
    if (!step) return undefined;
    const { key, last } = step;
    const timers = [];
    let dead = false;
    const at = (ms, fn) => timers.push(setTimeout(() => { if (!dead) fn(); }, ms));
    const land = (cells) => setLanded((o) => ({ ...(o || {}), ...Object.fromEntries(cells.map((c) => [k(c.x, c.y), c.hit])) }));
    const finish = () => {
      applyLast(model.current, last);
      setLanded(null); setSinking(null); setSweep(null); setBanner(null); setReveal(null);
      if (shellRef.current) shellRef.current.style.display = "none";
      if (torpRef.current) torpRef.current.style.display = "none";
      if (doneKey.current !== key) { doneKey.current = key; onStepDone?.(key); }
    };
    if (last?.type !== "fire" || sleepy()) { finish(); return undefined; }

    const animate = (el, dur, fn, done) => {
      if (!el) { done(); return; }
      const t0 = performance.now();
      el.style.display = "";
      const tick = (now) => {
        if (dead) return;
        const t = Math.min(1, (now - t0) / dur);
        fn(el, t);
        if (t < 1) raf.current = requestAnimationFrame(tick);
        else { el.style.display = "none"; done(); }
      };
      raf.current = requestAnimationFrame(tick);
    };
    const W = n * C;
    const lob = (tx, ty, dur, done) => {
      const sx = W / 2; const sy = W + 26;
      const ex = tx * C + 5; const ey = ty * C + 5;
      const peak = Math.min(sy, ey) - 30 - W * 0.15;
      bs.launch();
      bs.whistle(dur / 1000);
      animate(shellRef.current, dur, (el, t) => {
        const x = sx + (ex - sx) * t;
        const yGround = sy + (ey - sy) * t;
        const y = (1 - t) * (1 - t) * sy + 2 * (1 - t) * t * peak + t * t * ey;
        const s = 1.6 - 0.6 * t + Math.sin(Math.PI * t) * 0.6;
        const ang = Math.atan2(2 * (1 - t) * (peak - sy) + 2 * t * (ey - peak), ex - sx) * 180 / Math.PI;
        el.firstChild.setAttribute("transform", `translate(${x} ${yGround}) scale(${0.6 + t * 0.5})`);
        el.firstChild.setAttribute("opacity", `${0.15 + 0.35 * t}`);
        el.lastChild.setAttribute("transform", `translate(${x} ${y}) rotate(${ang}) scale(${s})`);
      }, done);
    };
    const hitOrSplash = (c, big) => { if (c.hit) { boom(c.x, c.y, big); bs.explosion(big); } else { splashFx(c.x, c.y); bs.splash(); } };

    const afterImpact = (t0) => {
      let t = t0;
      if (last.sunk?.length) {
        at(t, () => {
          bs.sink();
          setSinking(new Set(last.sunk.map((s) => `${s.x},${s.y},${s.len},${s.dir}`)));
          // an enemy ship nobody could see before: it surfaces as it sinks
          const b = model.current.boards[last.target];
          for (const s of last.sunk) if (!b.ships.some((o) => o.x === s.x && o.y === s.y && o.len === s.len && o.dir === s.dir)) b.ships.push({ ...s, sunk: false });
          setBanner({ kind: "sunk", text: `${last.sunk.map((s) => SHIP_NAMES[s.len] || "Ship").join(" & ")} sunk!` });
          last.sunk.forEach((s) => shipCells(s).forEach(([x, y], i) => setTimeout(() => !dead && boom(x, y, false), i * 90)));
        });
        t += 1000;
      }
      if (last.win) {
        at(t, () => {
          const iWon = mineAll.includes(last.win) && !both;
          (iWon || both || !mineAll.length ? bs.win : bs.lose)();
          setReveal(last.reveal?.[last.target] || null);
          const r = last.round;
          setBanner({ kind: "win", text: r ? `${nameOf(last.win)} wins round ${r.n}` : both || !mineAll.length ? `${nameOf(last.win)} wins!` : iWon ? "Victory!" : "Defeat" });
          if (iWon || both) fx.current?.confetti(["#ffd34d", "#ff5a1f", "#5ad1ff", "#fff"], 70);
        });
        t += 2000;
      }
      at(t, finish);
    };

    const cells = last.cells || [];
    if (last.weapon === "shot") {
      lob(last.x, last.y, 800, () => { land(cells); cells.forEach((c) => hitOrSplash(c, false)); });
      afterImpact(1400);
    } else if (last.weapon === "bomb") {
      lob(last.x, last.y, 900, () => {
        bs.explosion(true);
        cells.forEach((c, i) => setTimeout(() => {
          if (dead) return;
          land([c]);
          if (c.hit) boom(c.x, c.y, i === 0); else splashFx(c.x, c.y);
          if (i % 3 === 0) (c.hit ? bs.explosion(false) : bs.splash());
        }, i * 70));
      });
      afterImpact(900 + cells.length * 70 + 700);
    } else if (last.weapon === "torpedo") {
      const [fx0, fy0] = last.from; const [tx, ty] = last.to;
      const steps = Math.max(1, Math.abs(tx - fx0) + Math.abs(ty - fy0));
      const dur = 260 + steps * 70;
      const ang = Math.atan2(ty - fy0, tx - fx0) * 180 / Math.PI;
      bs.splash();
      const seen = new Set();
      animate(torpRef.current, dur, (el, t) => {
        const cx = fx0 + (tx - fx0) * t; const cy = fy0 + (ty - fy0) * t;
        el.setAttribute("transform", `translate(${cx * C + 5} ${cy * C + 5}) rotate(${ang})`);
        const passed = cells.filter((c) => !seen.has(k(c.x, c.y)) && !c.hit && Math.abs(c.x - cx) + Math.abs(c.y - cy) < 0.5);
        if (passed.length) { passed.forEach((c) => seen.add(k(c.x, c.y))); land(passed); }
      }, () => {
        land(cells);
        const end = cells[cells.length - 1];
        if (end?.hit) { boom(end.x, end.y, true); bs.explosion(true); } else if (end) { splashFx(end.x, end.y); bs.splash(); }
      });
      afterImpact(dur + 600);
    } else {
      setSweep({ x: last.x, y: last.y });
      bs.radar();
      at(1600, () => {
        setSweep(null);
        model.current.boards[last.target]?.radars.push({ x: last.x, y: last.y, count: last.radar });
        setBanner({ kind: "radar", text: last.radar ? `Sonar: ${last.radar} ship ${last.radar === 1 ? "cell" : "cells"} nearby` : "Sonar: nothing there" });
      });
      // the sweep's mark is put on the model above, so take it back off before the step is applied for real
      at(2000, () => { model.current.boards[last.target]?.radars.pop(); finish(); });
    }
    return () => { dead = true; timers.forEach(clearTimeout); cancelAnimationFrame(raf.current); };
  }, [step?.key]);   // eslint-disable-line

  // ---------------------------------------------------------------- layout
  const target = step ? step.last.target : null;
  let bigColor;
  if (phase === "fire") bigColor = target || (g.turn === viewer || both ? foe : viewer);
  else bigColor = foe;
  const smallColor = order.find((c) => c !== bigColor);
  const showShips = (c) => phase === "done" || mineAll.includes(c) && (!both || c === viewer);
  const boardFor = (c) => {
    const b = m.boards[c];
    if (!b) return b;
    return showShips(c) ? b : { ...b, ships: b.ships.filter((s) => s.sunk || sinking?.has(`${s.x},${s.y},${s.len},${s.dir}`)) };
  };
  const label = (c) => (mineAll.includes(c) && !both ? "Your fleet" : `${nameOf(c)}'s fleet`);
  const watersLabel = (c) => (c === viewer && (mineAll.includes(c) && !both) ? "Your waters" : `${nameOf(c)}'s waters`);

  let hint = "";
  if (phase === "place") {
    if (placing) hint = "Drag ships to move them, tap a ship to turn it";
    else if (mineAll.length) hint = "Waiting for the other fleet…";
    else hint = "Fleets are being placed…";
  } else if (phase === "fire") {
    if (step) hint = step.last.color === viewer && mineAll.includes(viewer) ? "Firing…" : `${nameOf(step.last.color)} fires!`;
    else if (myTurn) hint = weapon === "torpedo" ? "Pick a line and a direction, then fire" : aim ? "Tap again or press Fire" : "Pick a target";
    else hint = `${turnName || nameOf(g.turn)} is aiming…`;
  }

  const wins = g.config?.best_of > 1;
  const curtainName = nameOf(viewer);

  return (
    <div className="bs-wrap">
      {wins && (
        <div className="bs-score">
          {order.map((c) => <span key={c} style={{ "--c": HEX[c] || "#fff" }}><b>{nameOf(c)}</b> {g.wins?.[c] || 0}</span>)}
          <small>Round {g.round} · best of {g.config.best_of}</small>
        </div>
      )}
      <p className={`bs-hint ${myTurn || placing ? "mine" : ""}`}>{hint}</p>

      {phase === "place" ? (
        <div className="bs-place">
          {placing ? (
            <>
              <Grid n={n} big mine board={{ ships, shots: {}, radars: [] }} svgRef={placeSvg} drag={drag} onShipDown={onShipDown} place={place} />
              <div className="bs-actions">
                <button type="button" className="btn" onClick={() => { bs.rotate(); setShips(randomFleet(n, g.fleet)); }}>Random</button>
                <button type="button" className="btn primary" onClick={ready}>Ready</button>
              </div>
            </>
          ) : (
            <>
              <Grid n={n} big mine board={mineAll.length ? m.boards[viewer] : null} dimmed />
              <motion.div className="bs-waiting" animate={{ opacity: [0.5, 1, 0.5] }} transition={{ repeat: Infinity, duration: 1.6 }}>
                {mineAll.length ? "Ready! Waiting for the other fleet…" : "Waiting for both fleets…"}
              </motion.div>
            </>
          )}
        </div>
      ) : (
        <div className="bs-battle">
          <div className="bs-main">
            <div className="bs-title">{watersLabel(bigColor)}</div>
            <div className="bs-big" ref={wrap}>
              <Grid n={n} big mine={bigColor === viewer && mineAll.includes(viewer)} board={boardFor(bigColor)} svgRef={bigSvg} shellRef={shellRef} torpRef={torpRef}
                landed={step && step.last.target === bigColor ? landed : null} sinking={sinking} sweep={sweep} reveal={reveal}
                aim={aim} preview={preview} onCell={myTurn && bigColor === foe ? onCell : null} />
              <canvas ref={canvas} className="bs-fx" />
              <AnimatePresence>
                {banner && (
                  <motion.div key={banner.text} className={`bs-banner ${banner.kind}`} initial={{ scale: 0.4, opacity: 0, y: 20 }} animate={{ scale: 1, opacity: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 1.2 }} transition={{ type: "spring", stiffness: 320, damping: 18 }}>
                    {banner.text}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>
          <div className="bs-side">
            {myTurn && g.config?.weapons === "on" && (
              <div className="bs-weapons">
                {WEAPONS.map((w) => {
                  const left = w.id === "shot" ? Infinity : uses[w.id] || 0;
                  return (
                    <button key={w.id} type="button" title={w.tip} disabled={!left} className={`bs-weapon ${weapon === w.id ? "on" : ""}`}
                      onClick={() => { bs.click(); setWeapon(w.id); setAim(null); }}>
                      <WeaponIcon id={w.id} />
                      <span>{w.name}</span>
                      <small>{left === Infinity ? "∞" : `×${left}`}</small>
                    </button>
                  );
                })}
              </div>
            )}
            {myTurn && weapon === "torpedo" && (
              <div className="bs-dirs">
                {DIRS.map(([d, arrow]) => (
                  <button key={d} type="button" className={tdir === d ? "on" : ""} onClick={() => { bs.click(); setTdir(d); }} aria-label={`Torpedo runs ${d}`}>{arrow}</button>
                ))}
              </div>
            )}
            {myTurn && (
              <motion.button type="button" className="btn primary bs-fire" disabled={!aim} onClick={() => aim && fire(aim.x, aim.y)}
                whileTap={{ scale: 0.92 }} animate={aim ? { scale: [1, 1.06, 1] } : { scale: 1 }} transition={aim ? { repeat: Infinity, duration: 1 } : {}}>
                Fire!
              </motion.button>
            )}
            <div className="bs-mini">
              <div className="bs-title small">{smallColor === viewer && mineAll.includes(viewer) && !both ? "Your waters" : `${nameOf(smallColor)}'s waters`}</div>
              <Grid n={n} mine={showShips(smallColor)} board={boardFor(smallColor)} />
            </div>
            {order.map((c) => (
              <FleetStatus key={c} fleet={g.fleet} left={m.boards[c]?.left || g.fleet} label={label(c)} color={HEX[c] || "#fff"} />
            ))}
          </div>
        </div>
      )}

      <AnimatePresence>
        {curtain && (
          <motion.button type="button" className="bs-curtain" key={viewer}
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, y: -40 }}
            onClick={() => { bs.click(); setRevealed(viewer); }}>
            <BattleshipCurtainArt />
            <b>Pass the device to {curtainName}</b>
            <span>{phase === "place" ? "Place your fleet where the other player can't see" : "Your turn to fire"}</span>
            <small>Tap to continue</small>
          </motion.button>
        )}
      </AnimatePresence>
    </div>
  );
}

function WeaponIcon({ id }) {
  return (
    <svg viewBox="0 0 24 24" className="bs-wicon" aria-hidden>
      {id === "shot" && <><circle cx="12" cy="12" r="7" fill="none" stroke="currentColor" strokeWidth="2" /><path d="M12 2v6M12 16v6M2 12h6M16 12h6" stroke="currentColor" strokeWidth="2" /></>}
      {id === "bomb" && <><circle cx="11" cy="14" r="7" fill="currentColor" /><path d="M15 8l3-3M18 3l1 2 2 1-2 1-1 2-1-2-2-1 2-1z" stroke="currentColor" strokeWidth="1.5" fill="currentColor" /></>}
      {id === "torpedo" && <><rect x="3" y="9" width="15" height="6" rx="3" fill="currentColor" /><path d="M18 12l4-3v6z" fill="currentColor" /></>}
      {id === "radar" && <><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeWidth="1.5" /><circle cx="12" cy="12" r="5" fill="none" stroke="currentColor" strokeWidth="1.5" /><path d="M12 12L19 6" stroke="currentColor" strokeWidth="2" /></>}
    </svg>
  );
}

function BattleshipCurtainArt() {
  return (
    <svg viewBox="0 0 120 60" className="bs-curtain-art" aria-hidden>
      <path d="M10 36h100l-12 14H22z" fill="#71839a" />
      <path d="M10 36h100l-2 3H12z" fill="#a8b6c4" />
      <rect x="44" y="24" width="26" height="12" rx="2" fill="#8596a8" />
      <rect x="52" y="14" width="10" height="10" rx="1.500" fill="#a8b6c4" />
      <path d="M70 30h18M26 32h16" stroke="#4c5a69" strokeWidth="3" strokeLinecap="round" />
      <path d="M0 54c10-4 15 4 25 0s15 4 25 0 15 4 25 0 15 4 25 0 15 4 20 0" stroke="#bfe6ff" strokeWidth="2" fill="none" />
    </svg>
  );
}
