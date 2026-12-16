import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  COLORS, HEX, HOME_COL, LIGHT, QUAD_INDEX, QUAD_ORIGIN, START, STARS, TRACK,
  baseSlot, cellKey, posToPoint, rotate,
} from "../lib/board.js";
import { Fx, boardFx, reducedMotion } from "../lib/fx.js";
import { hopFrames, restAt, rewindFrames } from "../lib/motion.js";
import { Pawn } from "./Art.jsx";

const START_CELL = Object.fromEntries(COLORS.map((c) => [START[c], c]));
const FX_MARGIN = 0.12;          // effects may spill this far outside the board

function Star({ x, y, r = 0.32, ...rest }) {
  const pts = [];
  for (let i = 0; i < 10; i++) {
    const a = (Math.PI / 5) * i - Math.PI / 2;
    const rr = i % 2 ? r * 0.48 : r;
    pts.push(`${(x + rr * Math.cos(a)).toFixed(3)},${(y + rr * Math.sin(a)).toFixed(3)}`);
  }
  return <polygon points={pts.join(" ")} strokeLinejoin="round" {...rest} />;
}

const LINE = { stroke: "#26304f", strokeWidth: 0.035 };
const Cell = ({ x, y, fill }) => <rect x={x} y={y} width="1" height="1" style={{ fill }} {...LINE} />;

// Pointing into each home lane, from the square just outside it.
const ENTRY = { red: [7.5, 14.5, -90], green: [0.5, 7.5, 0], yellow: [7.5, 0.5, 90], blue: [14.5, 7.5, 180] };
// Centre triangles, drawn once at the bottom and turned into place.
const HOME_TURN = { red: 0, green: 90, yellow: 180, blue: 270 };

/** Static board artwork (15x15 user units), classic flat style. Memoised: painted once, not on every turn. */
const BoardArt = memo(function BoardArt({ rotation }) {
  return (
    <svg viewBox="0 0 15 15" className="board-svg" aria-hidden>
      <g transform={`rotate(${-90 * rotation} 7.5 7.5)`}>
        {COLORS.map((c) => {
          const [ox, oy] = QUAD_ORIGIN[c];
          return (
            <g key={c}>
              <rect x={ox} y={oy} width="6" height="6" fill={HEX[c]} {...LINE} />
              <rect x={ox + 1} y={oy + 1} width="4" height="4" rx="0.18" style={{ fill: "var(--base-inner)" }} {...LINE} />
              {[0, 1, 2, 3].map((i) => {
                const [x, y] = baseSlot(c, i);
                return <circle key={i} cx={x} cy={y} r="0.6" fill={HEX[c]} {...LINE} />;
              })}
            </g>
          );
        })}
        {TRACK.map(([x, y], i) => {
          const owner = START_CELL[i];
          return (
            <g key={i}>
              <Cell x={x} y={y} fill={owner ? HEX[owner] : "var(--cell-a)"} />
              {STARS.has(i) && <Star x={x + 0.5} y={y + 0.52} r={0.33} fill="none" style={{ stroke: "var(--star)" }} strokeWidth="0.07" />}
              {owner && <Star x={x + 0.5} y={y + 0.52} r={0.33} fill="#fff" />}
            </g>
          );
        })}
        {COLORS.map((c) => {
          const [ax, ay, angle] = ENTRY[c];
          return (
            <g key={c}>
              {HOME_COL[c].map(([x, y]) => <Cell key={`${x}-${y}`} x={x} y={y} fill={HEX[c]} />)}
              <path d="M-0.26 -0.11 H0.02 V-0.25 L0.3 0 L0.02 0.25 V0.11 H-0.26 Z" fill={HEX[c]} {...LINE}
                transform={`translate(${ax} ${ay}) rotate(${angle})`} />
              <g transform={`rotate(${HOME_TURN[c]} 7.5 7.5)`}>
                <polygon points="6,9 9,9 7.5,7.5" fill={HEX[c]} strokeLinejoin="round" {...LINE} />
                <text x="7.5" y="8.88" className="home-text" fill={c === "yellow" ? "#3a2900" : "#fff"}>HOME</text>
              </g>
            </g>
          );
        })}
      </g>
    </svg>
  );
});

/**
 * One token. React only sets where it rests; movement is played by the browser's animation
 * engine on three layers (ground position, lift, shadow) from keyframes built in motion.js.
 */
const Token = memo(function Token({ color, idx, x, y, size, scale, path, anim, kind, movable, onMove, z, cell, rotation }) {
  const root = useRef(null), lift = useRef(null), shadow = useRef(null);
  const rest = useRef(null);        // where the token currently stands: { x, y, scale, cell }
  const played = useRef(0);

  useLayoutEffect(() => {
    const el = root.current;
    const from = rest.current;
    if (path?.length > 1) {
      if (played.current === anim) return;       // re-render during the move: leave it running
      played.current = anim;
      const pts = path.map((pt) => {
        const [u, v] = rotate(pt, rotation);
        return [u * cell - size / 2, v * cell - size / 2];
      });
      const end = pts[pts.length - 1];
      rest.current = { x: end[0], y: end[1], scale: 1, cell };
      el.style.transform = restAt(end);
      if (reducedMotion()) return;
      const f = (kind === "fly" ? rewindFrames : hopFrames)(pts, cell, from?.scale ?? 1);
      const opts = { duration: f.duration, easing: "linear" };
      el.animate(f.ground, opts);
      lift.current.animate(f.lift, opts);
      shadow.current.animate(f.shadow, opts);
      return;
    }
    played.current = 0;
    const target = restAt([x, y], scale);
    rest.current = { x, y, scale, cell };
    el.style.transform = target;
    if (!from || from.cell !== cell) {           // first paint or the board was resized: just place it
      el.getAnimations().forEach((a) => a.cancel());
      return;
    }
    if (from.x !== x || from.y !== y || from.scale !== scale) {
      el.animate([{ transform: restAt([from.x, from.y], from.scale) }, { transform: target }],
        { duration: 240, easing: "cubic-bezier(0.3, 1.5, 0.5, 1)" });
    }
  }, [path, anim, kind, x, y, scale, size, cell, rotation]);

  const act = movable ? () => onMove(idx) : undefined;
  return (
    <div ref={root} className={`token ${movable ? "movable" : ""}`} onClick={act}
      role={movable ? "button" : undefined} tabIndex={movable ? 0 : undefined} aria-label={movable ? `Move ${color} token ${idx + 1}` : undefined}
      onKeyDown={movable ? (e) => { if (e.key === "Enter") act(); } : undefined}
      style={{ width: size, height: size, zIndex: z, "--tc": HEX[color], "--d": `${250 + QUAD_INDEX[color] * 70 + idx * 55}ms` }}>
      {movable && <span className="token-ring" />}
      <span ref={shadow} className="token-shadow" />
      <span ref={lift} className="token-lift"><span className="token-body"><Pawn color={color} /></span></span>
    </div>
  );
});

/** Draws board events (landings, captures, tokens reaching home) on a canvas above the tokens. */
function FxLayer({ cell, rotation, shake }) {
  const canvas = useRef(null);
  const fx = useRef(null);
  useEffect(() => {
    fx.current = new Fx(canvas.current);
    return () => fx.current.destroy();
  }, []);
  useEffect(() => { fx.current.resize(); }, [cell]);
  useEffect(() => boardFx.on((e) => {
    if (reducedMotion() || document.hidden) return;
    const f = fx.current;
    const [u, v] = rotate(e.point, rotation);
    const off = cell * 15 * FX_MARGIN;
    const x = u * cell + off, y = v * cell + off;
    const color = HEX[e.color];
    if (e.kind === "land") {
      f.tile(x, y, color, cell);
      f.dust(x, y + cell * 0.3, LIGHT[e.color], cell);
    } else if (e.kind === "capture") {
      const hit = [...e.victims.map((c) => HEX[c]), "#fff", color];
      f.ring(x, y, "#fff", cell * 2.6, 0.4, 5);
      f.ring(x, y, hit[0], cell * 4, 0.6, 3);
      f.burst(x, y, hit, cell, 40, 11);
      shake();
    } else if (e.kind === "home") {
      const gold = ["#ffd34d", "#fff", color];
      f.ring(x, y, "#ffd34d", cell * 3.4, 0.6, 4);
      f.stars(x, y, gold, cell, 20);
      f.later(160, () => f.stars(x, y, gold, cell, 12));
    }
  }), [cell, rotation, shake]);
  return <canvas ref={canvas} className="fx-layer" style={{ inset: `${-FX_MARGIN * 100}%`, width: `${100 + FX_MARGIN * 200}%`, height: `${100 + FX_MARGIN * 200}%` }} />;
}

export default function Board({ view, rotation, canMove, onMove }) {
  const wrap = useRef(null);
  const [px, setPx] = useState(300);
  useEffect(() => {
    const ro = new ResizeObserver(([e]) => setPx(e.contentRect.width));
    ro.observe(wrap.current);
    return () => ro.disconnect();
  }, []);
  // stable callbacks, so memoised tokens that did not change are skipped
  const moveRef = useRef(onMove);
  moveRef.current = onMove;
  const move = useRef((idx) => moveRef.current(idx)).current;
  const shake = useRef(() => {
    wrap.current?.animate(
      [0, -7, 6, -4, 3, 0].map((d, i) => ({ transform: `translate3d(${d}px,${i % 2 ? d / 2 : -d / 2}px,0)` })),
      { duration: 280, easing: "ease-out" });
  }).current;

  const cell = px / 15;
  const g = view.st?.game;
  const movableSet = useMemo(() => {
    if (!canMove || !g || g.phase !== "move") return new Set();
    return new Set(g.movable.map((i) => `${g.mover}-${i}`));
  }, [canMove, g]);

  // Tokens sharing a square fan out. Ones in flight don't count until they land.
  const tokens = [];
  const groups = {};
  for (const [color, list] of Object.entries(view.tokens)) {
    list.forEach((t, idx) => {
      const key = t.path ? `fly-${color}-${idx}` : cellKey(color, t.pos, idx);
      (groups[key] ||= []).push({ color, idx, ...t });
    });
  }
  for (const group of Object.values(groups)) {
    const n = group.length;
    group.forEach((t, k) => {
      const [u, v] = rotate(posToPoint(t.color, t.pos, t.idx), rotation);
      const size = cell * 0.9;
      let ox = 0, oy = 0, scale = t.pos >= 56 && !t.path ? 0.6 : 1;
      if (n > 1) {
        scale = n > 2 ? 0.62 : 0.74;
        const off = cell * (n > 2 ? 0.2 : 0.17);
        const ang = (k / n) * Math.PI * 2 + Math.PI / 4;
        ox = Math.cos(ang) * off;
        oy = Math.sin(ang) * off;
      }
      const movable = movableSet.has(`${t.color}-${t.idx}`);
      tokens.push({
        ...t, size, scale, movable,
        x: u * cell - size / 2 + ox, y: v * cell - size / 2 + oy,
        z: t.path ? 50 : movable ? 30 : 10 + Math.round(v),
      });
    });
  }
  tokens.sort((a, b) => (a.color === b.color ? a.idx - b.idx : QUAD_INDEX[a.color] - QUAD_INDEX[b.color]));

  const turnQuad = g && !g.over ? (QUAD_INDEX[g.turn] - rotation + 4) % 4 : null;
  return (
    <div className="board" ref={wrap}>
      <BoardArt rotation={rotation} />
      {turnQuad !== null && <div className={`turn-glow q${turnQuad}`} />}
      <div className="token-layer">
        {tokens.map((t) => (
          <Token key={`${t.color}-${t.idx}`} color={t.color} idx={t.idx} x={t.x} y={t.y} size={t.size} scale={t.scale}
            path={t.path} anim={t.anim} kind={t.kind} movable={t.movable} z={t.z}
            cell={cell} rotation={rotation} onMove={move} />
        ))}
      </div>
      <FxLayer cell={cell} rotation={rotation} shake={shake} />
    </div>
  );
}
