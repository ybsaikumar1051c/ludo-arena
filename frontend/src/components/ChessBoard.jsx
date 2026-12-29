import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion, useAnimationControls } from "framer-motion";
import { Fx, reducedMotion } from "../lib/fx.js";
import { chessSound } from "../lib/chessSound.js";
import { ChessDefs, ChessPiece } from "./ChessIcon.jsx";
import { BoardSurface, StylePanel } from "./ChessStyles.jsx";
import { useChessLook } from "../lib/chessStyles.js";
import "../chess.css";

const FILES = "abcdefgh";
const VALUE = { P: 1, N: 3, B: 3, R: 5, Q: 9, K: 0 };
const NAMES = { w: "White", b: "Black" };
const SLIDE = { duration: 0.36, ease: [0.3, 0.1, 0.2, 1] };
let nextId = 1;

/** Pieces with ids that survive moves, so a move slides the same piece instead of popping a new one. */
function sync(board, prev = []) {
  const used = new Set();
  return Object.entries(board || {}).map(([sq, p]) => {
    const old = prev.find((x) => x.sq === sq && x.p === p && !used.has(x.id));
    const id = old ? old.id : nextId++;
    used.add(id);
    return { id, sq, p };
  });
}

/** The position after `last`, made from the one on screen. */
function applyLast(pieces, last) {
  if (!last.from || !pieces.some((x) => x.sq === last.from)) return pieces;
  let out = pieces.map((x) => ({ ...x }));
  if (last.captured) out = out.filter((x) => x.sq !== last.captured.square);
  const mover = out.find((x) => x.sq === last.from);
  mover.sq = last.to;
  if (last.promo) mover.p = mover.p[0] + last.promo;
  if (last.castle) {
    const rook = out.find((x) => x.sq === last.castle.from);
    if (rook) rook.sq = last.castle.to;
  }
  return out;
}

const cell = (sq, flip) => {
  const f = FILES.indexOf(sq[0]);
  const r = +sq[1] - 1;
  return [flip ? 7 - f : f, flip ? r : 7 - r];
};
const xy = (sq, flip) => cell(sq, flip).map((v) => v * 100);
const sqAt = ([x, y], flip) => {
  const c = Math.floor(x / 100), row = Math.floor(y / 100);
  if (c < 0 || c > 7 || row < 0 || row > 7) return null;
  return flip ? FILES[7 - c] + (row + 1) : FILES[c] + (8 - row);
};

function fmt(ms) {
  const s = Math.max(0, ms) / 1000;
  if (s < 20) return s.toFixed(1);
  const m = Math.floor(s / 60);
  return `${m}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
}

function Clock({ g, seat, active, offset, warn }) {
  const [, tick] = useState(0);
  const beeped = useRef(false);
  useEffect(() => {
    if (!active) return undefined;
    const id = setInterval(() => tick((x) => x + 1), 100);
    return () => clearInterval(id);
  }, [active]);
  let left = g.clock[seat] ?? 0;
  if (active) left -= Math.max(0, Date.now() + offset - g.turn_started);
  const low = left < 10_000;
  useEffect(() => {
    if (active && warn && low && !beeped.current) { beeped.current = true; chessSound.lowTime(); }
    if (!low) beeped.current = false;
  }, [active, warn, low]);
  return <span className={`ch-clock${active ? " on" : ""}${active && low ? " low" : ""}`}>{fmt(left)}</span>;
}

function Bar({ g, color, seat, active, offset, mine, label, set }) {
  const opp = color === "w" ? "b" : "w";
  const took = g.captured?.[opp] || [];
  const sum = (l) => l.reduce((a, p) => a + VALUE[p], 0);
  const lead = sum(took) - sum(g.captured?.[color] || []);
  const order = [...took].sort((a, b) => VALUE[b] - VALUE[a]);
  return (
    <div className={`ch-bar${active ? " on" : ""}`}>
      <i className={`ch-dot ${color}`} />
      <b>{label || NAMES[color]}</b>
      <span className="ch-took">
        {order.map((p, i) => (
          <svg key={i} viewBox="0 0 100 100"><ChessPiece piece={opp + p} shadow={false} set={set} /></svg>
        ))}
        {lead > 0 && <em>+{lead}</em>}
      </span>
      {g.clock && <Clock g={g} seat={seat} active={active} offset={offset} warn={mine} />}
    </div>
  );
}

function Moves({ history }) {
  const ref = useRef(null);
  useEffect(() => { ref.current?.scrollTo({ left: ref.current.scrollWidth, behavior: "smooth" }); }, [history.length]);
  if (!history.length) return <div className="ch-moves empty">Moves will show here</div>;
  const pairs = [];
  for (let i = 0; i < history.length; i += 2) pairs.push([history[i], history[i + 1]]);
  return (
    <div className="ch-moves" ref={ref}>
      {pairs.map(([a, b], i) => (
        <span key={i}><small>{i + 1}.</small>{a}{b && <> {b}</>}</span>
      ))}
    </div>
  );
}

export default function ChessBoard({ game: g, step, onStepDone, canPlay, local, you, offset = 0, onMove }) {
  const yours = Array.isArray(you) ? you : you ? [you] : [];
  const flip = !local && yours.includes(g.black) && !yours.includes(g.white);
  const [pieces, setPieces] = useState(() => sync(g.board));
  const [sel, setSel] = useState(null);
  const [drag, setDrag] = useState(null);           // {from, x, y, start, moved, wasSel}
  const [promo, setPromo] = useState(null);         // {from, to} waiting for a piece to be picked
  const [pending, setPending] = useState(null);     // a move sent, not answered yet: shown at once
  const svg = useRef(null);
  const canvas = useRef(null);
  const fx = useRef(null);
  const done = useRef(new Set());
  const started = useRef(null);
  const shake = useAnimationControls();
  const look = useChessLook();
  const [panel, setPanel] = useState(false);
  const B = look.board;

  const last = step?.last?.type === "chess" ? step.last : null;
  const live = !!canPlay && !step && !g.over;
  const moves = live ? g.moves || {} : {};

  // particles
  useEffect(() => {
    if (!canvas.current) return undefined;
    const f = new Fx(canvas.current);
    fx.current = f;
    const ro = new ResizeObserver(() => f.resize());
    ro.observe(canvas.current);
    return () => { ro.disconnect(); f.destroy(); fx.current = null; };
  }, []);
  const at = (sq) => {
    const f = fx.current;
    const s = (f?.w || 400) / 8;
    const [c, r] = cell(sq, flip);
    return [(c + 0.5) * s, (r + 0.5) * s, s];
  };

  // the board on screen follows the game, except while a move is being shown
  useEffect(() => { if (!step) setPieces((p) => sync(g.board, p)); }, [g.version, g.round, !!step]); // eslint-disable-line
  useEffect(() => { setPending(null); setSel(null); setPromo(null); }, [g.version]);
  useEffect(() => {
    if (!pending) return undefined;
    const t = setTimeout(() => setPending(null), 4000);        // refused: put the piece back
    return () => clearTimeout(t);
  }, [pending]);

  // play a move from the server, then report back exactly once
  useEffect(() => {
    if (!step || step.last?.type !== "chess") return undefined;
    const { key, last: l } = step;
    if (done.current.has(key)) return undefined;
    const finish = () => { if (!done.current.has(key)) { done.current.add(key); onStepDone?.(key); } };
    const quiet = document.hidden || reducedMotion();
    const first = started.current !== key;
    started.current = key;
    setSel(null); setPromo(null); setDrag(null); setPending(null);
    if (l.from) setPieces((p) => applyLast(p, l));
    const ended = l.mate || l.draw || l.end || l.flag;
    if (first) {
      if (l.flag) chessSound.lowTime();
      else if (l.mate) chessSound.mate();
      else if (l.check) chessSound.check();
      else if (l.promo) chessSound.promote();
      else if (l.captured) chessSound.capture();
      else if (l.castle) chessSound.castle();
      else chessSound.move();
      if (l.draw) setTimeout(() => chessSound.draw(), 450);
    }
    if (quiet) { finish(); return undefined; }
    const timers = [];
    const later = (ms, fn) => timers.push(setTimeout(fn, ms));
    const f = fx.current;
    if (first && f) {
      if (l.captured) {
        later(250, () => {
          const [x, y, s] = at(l.captured.square);
          const cols = l.captured.piece[0] === "w" ? ["#fff8ea", "#e9dcc0", "#c9b48a"] : ["#3a3640", "#1b1a1f", "#6d6876"];
          f.burst(x, y, [...cols, "#ffd36b"], s / 5, 28, 11);
          f.ring(x, y, "#ffe9a8", s * 0.6, 0.4, 3);
        });
      }
      if (l.promo) later(330, () => { const [x, y, s] = at(l.to); f.stars(x, y, ["#ffd54a", "#fff4c2", "#ffffff"], s / 5, 22); f.ring(x, y, "#ffd54a", s * 0.9, 0.6, 4); });
      if (l.check && !l.mate) {
        later(360, () => {
          shake.start({ x: [0, -5, 5, -3, 3, 0], transition: { duration: 0.35 } });
        });
      }
      if (l.mate) {
        later(380, () => {
          shake.start({ x: [0, -10, 10, -7, 7, -3, 0], transition: { duration: 0.55 } });
          const [, , s] = at("a1");
          [[2, 2], [6, 3], [4, 5]].forEach(([c, r], i) => later(200 + i * 260, () => f.firework((c + 0.5) * s, (r + 0.5) * s, ["#ffd54a", "#ff6b6b", "#7cd4ff", "#b7f774"], s / 5)));
          later(300, () => f.confetti(["#ffd54a", "#ff6b6b", "#7cd4ff", "#b7f774", "#ffffff"], 70));
        });
      }
    }
    const ms = l.from ? 420 + (l.captured || l.castle ? 220 : 0) + (ended ? 1300 : 0) : 900;
    later(ms, finish);
    return () => timers.forEach(clearTimeout);
  }, [step?.key]); // eslint-disable-line

  // ---------------------------------------------------------------- input
  const pieceAt = (sq) => pieces.find((p) => p.sq === sq);
  const send = (from, to, pr) => {
    setSel(null); setPromo(null); setDrag(null);
    setPending({ from, to });
    onMove?.({ from, to, ...(pr ? { promo: pr } : {}) });
  };
  const tryMove = (from, to) => {
    if (!moves[from]?.includes(to)) return false;
    const p = pieceAt(from)?.p;
    if (p?.[1] === "P" && (to[1] === "8" || to[1] === "1")) { setSel(from); setPromo({ from, to }); return true; }
    send(from, to);
    return true;
  };
  const toBoard = (e) => {
    if (look.tilt) {
      // the board is tilted in 3D: find the square under the finger, then where in it
      const el = document.elementFromPoint(e.clientX, e.clientY);
      const sq = el?.getAttribute?.("data-sq");
      if (!sq) return null;
      const r = el.getBoundingClientRect();
      const [c, row] = cell(sq, flip);
      const k = (v) => Math.min(0.99, Math.max(0.01, v));
      return [(c + k((e.clientX - r.left) / r.width)) * 100, (row + k((e.clientY - r.top) / r.height)) * 100];
    }
    const m = svg.current?.getScreenCTM();
    if (!m) return null;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    return [p.x, p.y];
  };
  const down = (e) => {
    if (!live || promo) return;
    const pt = toBoard(e);
    const sq = pt && sqAt(pt, flip);
    if (!sq) return;
    if (sel && moves[sel]?.includes(sq)) { tryMove(sel, sq); return; }
    if (moves[sq]) {
      e.preventDefault();
      svg.current.setPointerCapture?.(e.pointerId);
      if (sel !== sq) chessSound.select();
      setDrag({ from: sq, x: pt[0], y: pt[1], start: pt, moved: false, wasSel: sel === sq });
      setSel(sq);
      return;
    }
    if (sel) {
      const p = pieceAt(sq);
      if (p && p.p[0] === g.side) chessSound.illegal();     // a piece of yours that can't move
      else if (sq !== sel) chessSound.illegal();
      setSel(null);
    } else if (pieceAt(sq)?.p[0] === g.side) chessSound.illegal();
  };
  const moveDrag = (e) => {
    if (!drag) return;
    const pt = toBoard(e);
    if (pt) setDrag((d) => d && { ...d, x: pt[0], y: pt[1], moved: d.moved || Math.hypot(pt[0] - d.start[0], pt[1] - d.start[1]) > 14 });
  };
  const up = (e) => {
    if (!drag) return;
    const d = drag;
    setDrag(null);
    if (!d.moved) { if (d.wasSel) setSel(null); return; }
    const pt = toBoard(e) || [d.x, d.y];
    const to = sqAt(pt, flip);
    if (!to || to === d.from) return;
    if (!tryMove(d.from, to)) chessSound.illegal();
  };

  // ---------------------------------------------------------------- what to draw
  const lm = last?.from ? last : g.last?.type === "chess" && g.last.from && g.history?.length ? g.last : null;
  const kingOf = (c) => pieces.find((p) => p.p === `${c}K`)?.sq;
  const loserColor = last ? (last.piece?.[0] === "w" ? "b" : "w") : null;
  const checkSq = last ? (last.check ? kingOf(loserColor) : null) : g.check;
  const mated = last?.mate ? kingOf(loserColor) : g.over && g.last?.mate && g.history?.length ? g.check || kingOf(g.side) : null;
  const targets = sel ? moves[sel] || [] : [];
  const hover = drag?.moved ? sqAt([drag.x, drag.y], flip) : null;
  const shownAt = (pc) => (pending && pc.sq === pending.from ? pending.to : pc.sq);
  const hidden = (pc) => pending && pc.sq === pending.to;
  const ordered = useMemo(() => {
    const top = drag?.from || pending?.from || last?.to;
    return [...pieces].sort((a, b) => (a.sq === top) - (b.sq === top));
  }, [pieces, drag?.from, pending?.from, last?.to]);

  const bottom = flip ? "b" : "w";
  const top = bottom === "w" ? "b" : "w";
  const seatOf = (c) => (c === "w" ? g.white : g.black);
  const toMove = g.side;
  const history = last && step && step.key > g.version && last.san ? [...(g.history || []), last.san] : g.history || [];
  const lastRankLabel = (c) => (local ? NAMES[c] : yours.includes(seatOf(c)) ? `You · ${NAMES[c]}` : NAMES[c]);

  const squares = [];
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const sq = flip ? FILES[7 - c] + (r + 1) : FILES[c] + (8 - r);
      const marks = [];
      if (lm && (sq === lm.from || sq === lm.to)) marks.push(<rect key="l" width="100" height="100" className="ch-last" />);
      if (sel === sq) marks.push(<rect key="s" width="100" height="100" className="ch-sel" />);
      if (hover === sq) marks.push(<rect key="h" x="3" y="3" width="94" height="94" className="ch-hover" />);
      squares.push(
        <g key={sq} transform={`translate(${c * 100} ${r * 100})`}>
          <rect width="100" height="100" data-sq={sq} className="ch-hit" />
          {marks}
        </g>,
      );
    }
  }
  const arrow = look.arrows && lm && lm.from && lm.to && !drag?.moved ? (() => {
    const [x1, y1] = xy(lm.from, flip).map((v) => v + 50);
    const [x2, y2] = xy(lm.to, flip).map((v) => v + 50);
    const len = Math.hypot(x2 - x1, y2 - y1) || 1;
    const ux = (x2 - x1) / len, uy = (y2 - y1) / len;
    return <motion.path key={`${lm.from}${lm.to}`} className="ch-arrow" d={`M${x1 + ux * 22} ${y1 + uy * 22}L${x2 - ux * 30} ${y2 - uy * 30}`} markerEnd="url(#charrowhead)"
      initial={{ pathLength: 0, opacity: 0 }} animate={{ pathLength: 1, opacity: 1 }} transition={{ duration: 0.35, delay: 0.2 }} />;
  })() : null;
  const tall = look.tilt ? "translate(50 88) scale(1 1.2) translate(-50 -88)" : undefined;
  const wrapStyle = { "--ch-last": B.last, "--ch-sel": B.sel, "--ch-move": B.move, "--ch-light": B.light, "--ch-dark": B.dark };

  return (
    <div className={`chess-wrap${live ? " live" : ""}${look.tilt ? " tilt" : ""} cb-${B.id}`} style={wrapStyle}>
      <Bar g={g} color={top} seat={seatOf(top)} active={!g.over && toMove === top && !step} offset={offset}
        mine={local || yours.includes(seatOf(top))} label={lastRankLabel(top)} set={look.pieces} />
      <motion.div className="ch-board" animate={shake}>
       <div className="ch-frame" style={{ background: B.frame }}>
        <BoardSurface board={B} flip={flip} coords={look.coords} />
        <svg ref={svg} viewBox="0 0 800 800" className={`ch-svg${drag?.moved ? " dragging" : ""}`} role="group" aria-label="Chess board"
          onPointerDown={down} onPointerMove={moveDrag} onPointerUp={up} onPointerCancel={() => setDrag(null)}>
          <ChessDefs />
          <defs>
            <radialGradient id="chcheck"><stop offset="0" stopColor="#ff2a2a" stopOpacity="0.95" /><stop offset="0.55" stopColor="#ff2a2a" stopOpacity="0.45" /><stop offset="1" stopColor="#ff2a2a" stopOpacity="0" /></radialGradient>
            <marker id="charrowhead" viewBox="0 0 10 10" refX="3" refY="5" markerWidth="3.2" markerHeight="3.2" orient="auto-start-reverse">
              <path d="M0 0L10 5L0 10z" className="ch-arrowhead" />
            </marker>
          </defs>
          {squares}
          {arrow}
          {checkSq && (() => {
            const [x, y] = xy(checkSq, flip);
            return <motion.circle key={`chk${checkSq}`} cx={x + 50} cy={y + 50} r="56" fill="url(#chcheck)" className="ch-check"
              initial={{ opacity: 0, scale: 0.4 }} animate={{ opacity: [0.6, 1, 0.6], scale: 1 }} transition={{ opacity: { duration: 1.2, repeat: Infinity }, scale: { duration: 0.3 } }} />;
          })()}
          {targets.map((t) => {
            const [x, y] = xy(t, flip);
            const take = !!pieceAt(t) || (pieceAt(sel)?.p[1] === "P" && t[0] !== sel[0]);
            return take
              ? <circle key={`t${t}`} cx={x + 50} cy={y + 50} r="44" className="ch-ring" />
              : <motion.circle key={`t${t}`} cx={x + 50} cy={y + 50} r="15" className="ch-dot-move" initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ duration: 0.15 }} />;
          })}
          <AnimatePresence>
            {ordered.map((pc) => {
              const [x, y] = xy(shownAt(pc), flip);
              const held = drag?.moved && drag.from === pc.sq;
              const fall = mated === pc.sq;
              const lift = sel === pc.sq && !held && live;
              const away = x < 400 ? -1 : 1;
              return (
                <motion.g key={pc.id} className={`ch-piece${held ? " held" : ""}${lift ? " lift" : ""}`}
                  initial={{ x, y, opacity: 0, scale: 0.6 }}
                  animate={held
                    ? { x: drag.x - 50, y: drag.y - 62, scale: 1.18, opacity: 1, rotate: 0 }
                    : { x, y: lift ? y - 4 : y, scale: 1, opacity: hidden(pc) ? 0 : 1, rotate: fall ? -80 : 0 }}
                  exit={{ opacity: 0, scale: 0.55, rotate: away * 160, x: x + away * 190, y: y - 170,
                    transition: { duration: 0.5, delay: 0.2, ease: [0.3, 0.6, 0.4, 1], opacity: { duration: 0.5, delay: 0.32 } } }}
                  transition={held
                    ? { duration: 0 }
                    : { x: SLIDE, y: SLIDE, scale: { duration: 0.2 }, opacity: { duration: 0.2 }, rotate: { delay: 0.5, type: "spring", stiffness: 90, damping: 9 } }}>
                  <motion.g key={shownAt(pc)} initial={{ scale: 1 }} animate={held ? { scale: 1 } : { scale: [1, 1, 1.07, 0.97, 1] }}
                    transition={{ duration: 0.62, times: [0, 0.55, 0.7, 0.85, 1] }} style={{ originX: 0.5, originY: 0.92 }}>
                    <g transform={tall}><ChessPiece piece={pc.p} set={look.pieces} /></g>
                  </motion.g>
                </motion.g>
              );
            })}
          </AnimatePresence>
        </svg>
        <canvas ref={canvas} className="ch-fx" aria-hidden />
       </div>
        <AnimatePresence>
          {promo && (
            <motion.div className="ch-promo" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => { setPromo(null); setSel(null); }}>
              <motion.div className="ch-promo-box" initial={{ scale: 0.7, y: 20 }} animate={{ scale: 1, y: 0 }} onClick={(e) => e.stopPropagation()}>
                <b>Promote to</b>
                <div>
                  {["Q", "R", "B", "N"].map((k) => (
                    <button key={k} type="button" aria-label={k} onClick={() => { chessSound.select(); send(promo.from, promo.to, k.toLowerCase()); }}>
                      <svg viewBox="0 0 100 100"><ChessDefs /><ChessPiece piece={toMove + k} set={look.pieces} /></svg>
                    </button>
                  ))}
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>
      <Bar g={g} color={bottom} seat={seatOf(bottom)} active={!g.over && toMove === bottom && !step} offset={offset}
        mine={local || yours.includes(seatOf(bottom))} label={lastRankLabel(bottom)} set={look.pieces} />
      <div className="ch-tools">
        <Moves history={history} />
        <button type="button" className="ch-style-btn" onClick={() => setPanel(true)} aria-label="Board and piece style" title="Board & pieces">
          <svg viewBox="0 0 24 24" aria-hidden><path d="M12 3a9 9 0 0 0 0 18c1.4 0 2-1 2-2 0-.6-.3-1-.6-1.4-.3-.4-.5-.8-.5-1.3 0-1 .8-1.8 1.8-1.8H17a4 4 0 0 0 4-4c0-4.2-4-7.5-9-7.5z" fill="currentColor" opacity="0.9" />
            <circle cx="7.5" cy="11" r="1.5" fill="#ff6b6b" /><circle cx="10" cy="7" r="1.5" fill="#ffd54a" /><circle cx="14.5" cy="7" r="1.5" fill="#6be38a" /><circle cx="17" cy="10.5" r="1.5" fill="#6bb8ff" /></svg>
        </button>
      </div>
      {createPortal(<AnimatePresence>{panel && <StylePanel look={look} onClose={() => setPanel(false)} />}</AnimatePresence>, document.body)}
      <p className={`ch-hint${live ? " mine" : ""}`} aria-live="polite">
        {g.over ? (g.draw ? "Draw" : "")
          : step ? ""
            : live ? `${local ? `${NAMES[toMove]} to move` : "Your move"}${g.check ? " · check!" : ""}`
              : `${NAMES[toMove]} is thinking…`}
      </p>
    </div>
  );
}
