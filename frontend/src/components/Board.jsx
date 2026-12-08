import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  COLORS, DARK, HEX, HOME_COL, LIGHT, QUAD_ORIGIN, START, STARS, TRACK,
  baseSlot, cellKey, posToPoint, rotate,
} from "../lib/board.js";
import { STEP_MS } from "../lib/useGameView.js";

const START_CELL = Object.fromEntries(COLORS.map((c) => [START[c], c]));

function Star({ x, y, r = 0.32, fill = "#b9b9c7" }) {
  const pts = [];
  for (let i = 0; i < 10; i++) {
    const a = (Math.PI / 5) * i - Math.PI / 2;
    const rr = i % 2 ? r * 0.45 : r;
    pts.push(`${x + rr * Math.cos(a)},${y + rr * Math.sin(a)}`);
  }
  return <polygon points={pts.join(" ")} fill={fill} />;
}

function Arrow({ x, y, angle, color }) {
  return (
    <path d="M -0.22 -0.12 L 0.12 -0.12 L 0.12 -0.25 L 0.32 0 L 0.12 0.25 L 0.12 0.12 L -0.22 0.12 Z"
      fill={color} transform={`translate(${x} ${y}) rotate(${angle})`} opacity="0.85" />
  );
}

/** Static board artwork in an SVG (15x15 user units). */
function BoardArt({ rotation, activeColor }) {
  return (
    <svg viewBox="0 0 15 15" className="board-svg">
      <defs>
        <linearGradient id="cellg" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" style={{ stopColor: "var(--cell-a)" }} />
          <stop offset="1" style={{ stopColor: "var(--cell-b)" }} />
        </linearGradient>
        {COLORS.map((c) => (
          <radialGradient key={c} id={`base-${c}`} cx="0.35" cy="0.3" r="0.9">
            <stop offset="0" stopColor={HEX[c]} />
            <stop offset="1" stopColor={DARK[c]} />
          </radialGradient>
        ))}
      </defs>
      <g transform={`rotate(${-90 * rotation} 7.5 7.5)`}>
        <rect x="0" y="0" width="15" height="15" rx="0.35" style={{ fill: "var(--board-base)" }} />
        {/* bases */}
        {COLORS.map((c) => {
          const [ox, oy] = QUAD_ORIGIN[c];
          return (
            <g key={c}>
              <rect x={ox} y={oy} width="6" height="6" fill={`url(#base-${c})`} />
              {activeColor === c && (
                <motion.rect x={ox + 0.15} y={oy + 0.15} width="5.7" height="5.7" rx="0.3"
                  fill="none" stroke="#fff" strokeWidth="0.12"
                  animate={{ opacity: [0.2, 1, 0.2] }} transition={{ duration: 1.4, repeat: Infinity }} />
              )}
              <rect x={ox + 0.75} y={oy + 0.75} width="4.5" height="4.5" rx="0.55" style={{ fill: "var(--base-inner)" }} />
              {[0, 1, 2, 3].map((i) => {
                const [x, y] = baseSlot(c, i);
                return (
                  <g key={i}>
                    <circle cx={x} cy={y} r="0.72" fill={LIGHT[c]} />
                    <circle cx={x} cy={y} r="0.72" fill="none" stroke={HEX[c]} strokeWidth="0.09" />
                  </g>
                );
              })}
            </g>
          );
        })}
        {/* main track */}
        {TRACK.map(([x, y], i) => {
          const owner = START_CELL[i];
          return (
            <g key={i}>
              <rect x={x} y={y} width="1" height="1" fill={owner ? HEX[owner] : "url(#cellg)"}
                style={{ stroke: "var(--grid)" }} strokeWidth="0.035" />
              {STARS.has(i) && <Star x={x + 0.5} y={y + 0.5} fill="var(--star)" />}
              {owner && <Star x={x + 0.5} y={y + 0.5} fill="rgba(255,255,255,0.75)" />}
            </g>
          );
        })}
        {/* home columns */}
        {COLORS.map((c) =>
          HOME_COL[c].map(([x, y], i) => (
            <rect key={c + i} x={x} y={y} width="1" height="1" fill={HEX[c]} style={{ stroke: "var(--grid)" }} strokeWidth="0.035" />
          ))
        )}
        {/* entry arrows */}
        <Arrow x={7.5} y={14.5} angle={-90} color={HEX.red} />
        <Arrow x={0.5} y={7.5} angle={0} color={HEX.green} />
        <Arrow x={7.5} y={0.5} angle={90} color={HEX.yellow} />
        <Arrow x={14.5} y={7.5} angle={180} color={HEX.blue} />
        {/* centre */}
        <polygon points="6,9 9,9 7.5,7.5" fill={HEX.red} />
        <polygon points="6,6 6,9 7.5,7.5" fill={HEX.green} />
        <polygon points="6,6 9,6 7.5,7.5" fill={HEX.yellow} />
        <polygon points="9,6 9,9 7.5,7.5" fill={HEX.blue} />
        <polygon points="6,6 9,6 9,9 6,9" fill="none" stroke="rgba(0,0,0,0.15)" strokeWidth="0.04" />
        <circle cx="7.5" cy="7.5" r="0.55" fill="rgba(255,255,255,0.25)" />
        <Star x={7.5} y={7.5} r={0.4} fill="rgba(255,255,255,0.9)" />
        <rect x="0" y="0" width="15" height="15" rx="0.35" fill="none" stroke="rgba(0,0,0,0.25)" strokeWidth="0.08" />
      </g>
    </svg>
  );
}

/** Map-pin pawn: glossy teardrop with a white ring, tip at the bottom of the square. */
function Pin({ color }) {
  return (
    <svg className="pin" viewBox="0 0 40 52" aria-hidden>
      <path d="M20 51 C15 42 4 32 4 19 A16 16 0 1 1 36 19 C36 32 25 42 20 51 Z"
        fill={`url(#pin-${color})`} stroke={DARK[color]} strokeWidth="1.6" />
      <ellipse cx="14" cy="11" rx="6" ry="3.6" fill="#fff" opacity="0.45" transform="rotate(-30 14 11)" />
      <circle cx="20" cy="19" r="8.2" fill="#fff" />
      <circle cx="20" cy="19" r="4.6" fill={HEX[color]} />
      <circle cx="18.6" cy="17.6" r="1.4" fill="#fff" opacity="0.6" />
    </svg>
  );
}

function PinDefs() {
  return (
    <svg width="0" height="0" style={{ position: "absolute" }} aria-hidden>
      <defs>
        {COLORS.map((c) => (
          <radialGradient key={c} id={`pin-${c}`} cx="0.35" cy="0.25" r="0.85">
            <stop offset="0" stopColor={LIGHT[c]} />
            <stop offset="0.45" stopColor={HEX[c]} />
            <stop offset="1" stopColor={DARK[c]} />
          </radialGradient>
        ))}
      </defs>
    </svg>
  );
}

function Token({ color, x, y, size, scale, path, anim, kind, movable, onClick, z, cell, rotation }) {
  const toPx = (pt) => {
    const [u, v] = rotate(pt, rotation);
    return [u * cell - size / 2, v * cell - size / 2];
  };
  let animate;
  let transition;
  if (path && path.length > 1) {
    const xs = [], ys = [], ss = [];
    const pts = path.map(toPx);
    pts.forEach((p, i) => {
      if (i > 0) {
        const [px, py] = pts[i - 1];
        xs.push((px + p[0]) / 2);
        ys.push((py + p[1]) / 2 - (kind === "fly" ? cell * 2 : cell * 0.35));
        ss.push(kind === "fly" ? 1.5 : 1.28);
      }
      xs.push(p[0]); ys.push(p[1]); ss.push(i === 0 || i === pts.length - 1 ? scale : 1);
    });
    const dur = kind === "fly" ? 0.5 : ((pts.length - 1) * STEP_MS) / 1000;
    animate = { x: xs, y: ys, scale: ss, rotate: kind === "fly" ? [0, 360] : 0 };
    transition = { duration: dur, ease: "linear" };
  } else {
    animate = { x, y, scale, rotate: 0 };
    transition = { type: "spring", stiffness: 380, damping: 28 };
  }
  return (
    <motion.div
      data-anim={anim}
      className={`token token-${color} ${movable ? "movable" : ""}`}
      style={{ width: size, height: size, zIndex: z }}
      initial={false}
      animate={animate}
      transition={transition}
      onClick={movable ? onClick : undefined}
      whileHover={movable ? { scale: scale * 1.15 } : undefined}
    >
      {movable && (
        <motion.span className="token-ring" style={{ borderColor: HEX[color] }}
          animate={{ scale: [1, 1.8], opacity: [0.9, 0] }}
          transition={{ duration: 1, repeat: Infinity, ease: "easeOut" }} />
      )}
      <span className="token-shadow" />
      <motion.span className="token-body"
        animate={movable ? { y: [0, -size * 0.2, 0] } : { y: 0 }}
        transition={movable ? { duration: 0.6, repeat: Infinity, ease: "easeInOut" } : { duration: 0.2 }}>
        <Pin color={color} />
      </motion.span>
    </motion.div>
  );
}

function Effect({ e, cell, rotation }) {
  const [u, v] = rotate(e.point, rotation);
  const style = { left: u * cell, top: v * cell };
  if (e.kind === "kill") {
    const size = cell * 0.9;
    return (
      <div className="fx" style={style}>
        {(e.victims || []).map((c, i) => (
          <motion.div key={i} className="kill-ghost" style={{ width: size, height: size, left: -size / 2, top: -size / 2 }}
            initial={{ rotate: 0, opacity: 0.95, y: 0, x: 0 }}
            animate={{ rotate: i % 2 ? -95 : 95, opacity: 0, y: size * 0.25, x: (i % 2 ? -1 : 1) * size * 0.3 }}
            transition={{ duration: 1, ease: "easeIn" }}>
            <Pin color={c} />
          </motion.div>
        ))}
        <motion.div className="kill-mark" style={{ width: cell * 0.6, height: cell * 0.6, left: cell * 0.1, top: -cell * 0.85 }}
          initial={{ scale: 0, opacity: 0, rotate: -30 }}
          animate={{ scale: [0, 1.2, 1, 1], opacity: [0, 1, 1, 0], rotate: 0 }}
          transition={{ duration: 1.25, times: [0, 0.2, 0.7, 1] }} />
      </div>
    );
  }
  if (e.kind === "capture") {
    return (
      <div className="fx" style={style}>
        <motion.div className="fx-ring" style={{ borderColor: HEX[e.color] }}
          initial={{ scale: 0, opacity: 1 }} animate={{ scale: 3.2, opacity: 0 }} transition={{ duration: 0.7 }} />
        {Array.from({ length: 10 }).map((_, i) => {
          const a = (i / 10) * Math.PI * 2;
          return (
            <motion.div key={i} className="fx-spark" style={{ background: i % 2 ? HEX[e.color] : "#fff" }}
              initial={{ x: 0, y: 0, scale: 1, opacity: 1 }}
              animate={{ x: Math.cos(a) * cell * 1.6, y: Math.sin(a) * cell * 1.6, scale: 0, opacity: 0 }}
              transition={{ duration: 0.75, ease: "easeOut" }} />
          );
        })}
        <motion.div className="fx-text" initial={{ y: 0, opacity: 0, scale: 0.5 }}
          animate={{ y: -cell * 1.4, opacity: [0, 1, 0], scale: 1.1 }} transition={{ duration: 1.1 }}>
          💥
        </motion.div>
      </div>
    );
  }
  return (
    <div className="fx" style={style}>
      {Array.from({ length: 12 }).map((_, i) => {
        const a = (i / 12) * Math.PI * 2;
        return (
          <motion.div key={i} className="fx-star"
            initial={{ x: 0, y: 0, scale: 0.4, opacity: 1, rotate: 0 }}
            animate={{ x: Math.cos(a) * cell * 2, y: Math.sin(a) * cell * 2, scale: 1, opacity: 0, rotate: 180 }}
            transition={{ duration: 1, ease: "easeOut" }}>★</motion.div>
        );
      })}
    </div>
  );
}

export default function Board({ view, rotation, canMove, onMove }) {
  const wrap = useRef(null);
  const [px, setPx] = useState(300);
  useEffect(() => {
    const ro = new ResizeObserver(([e]) => setPx(e.contentRect.width));
    ro.observe(wrap.current);
    return () => ro.disconnect();
  }, []);
  const cell = px / 15;
  const g = view.st?.game;
  const movableSet = useMemo(() => {
    if (!canMove || !g || g.phase !== "move") return new Set();
    return new Set(g.movable.map((i) => `${g.mover}-${i}`));
  }, [canMove, g]);

  // group tokens per square so stacks fan out
  const tokens = [];
  const groups = {};
  for (const [color, list] of Object.entries(view.tokens)) {
    list.forEach((t, idx) => {
      const key = cellKey(color, t.pos, idx);
      (groups[key] ||= []).push({ color, idx, ...t });
    });
  }
  for (const group of Object.values(groups)) {
    const n = group.length;
    group.forEach((t, k) => {
      const [u, v] = rotate(posToPoint(t.color, t.pos, t.idx), rotation);
      const finished = t.pos >= 56;
      let size = cell * (finished ? 0.5 : 0.9);
      let ox = 0, oy = 0, scale = 1;
      if (n > 1) {
        scale = n > 2 ? 0.62 : 0.74;
        const off = cell * (n > 2 ? 0.2 : 0.17);
        const ang = (k / n) * Math.PI * 2 + Math.PI / 4;
        ox = Math.cos(ang) * off;
        oy = Math.sin(ang) * off;
      }
      const movable = movableSet.has(`${t.color}-${t.idx}`);
      tokens.push({
        ...t, size, scale,
        x: u * cell - size / 2 + ox, y: v * cell - size / 2 + oy,
        movable,
        z: t.path ? 50 : movable ? 30 : 10 + Math.round(v),
      });
    });
  }

  return (
    <div className="board" ref={wrap}>
      <PinDefs />
      <BoardArt rotation={rotation} activeColor={g && !g.over ? g.turn : null} />
      <div className="token-layer">
        {tokens.map((t) => (
          <Token key={`${t.color}-${t.idx}`} {...t} cell={cell} rotation={rotation}
            onClick={() => onMove(t.idx)} />
        ))}
      </div>
      <div className="fx-layer">
        <AnimatePresence>
          {view.effects.map((e) => <Effect key={e.id} e={e} cell={cell} rotation={rotation} />)}
        </AnimatePresence>
      </div>
    </div>
  );
}
