import { useMemo, useRef, useState, useEffect } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { HEX } from "../lib/board.js";
import { usePrefs } from "../lib/styles.js";
import { sound } from "../lib/sound.js";
import { BoardArt, NEIGHBOURS, Piece, point } from "./MorrisArt.jsx";
import "../styles/morris.css";

sound.loadCarrom?.();                 // the wooden knocks are shared with carrom

/** Where the player whose turn it is may go: [from, to] pairs, from is null while placing. */
export function legalMoves(g) {
  const c = g.turn;
  const board = g.board;
  const empty = [...board.keys()].filter((i) => !board[i]);
  if (g.placed[c] < 3) {
    const first = board.every((v) => !v);
    return empty.filter((i) => !(first && i === 4 && g.config.centre === "closed")).map((i) => [null, i]);
  }
  const mine = [...board.keys()].filter((i) => board[i] === c);
  if (g.config.moves === "anywhere") return mine.flatMap((a) => empty.map((b) => [a, b]));
  return mine.flatMap((a) => NEIGHBOURS[a].filter((b) => !board[b]).map((b) => [a, b]));
}

/** Pieces keep the same id as they move, so a slide glides instead of popping. */
function useIds(board, last) {
  const mem = useRef({ board: Array(9).fill(null), ids: Array(9).fill(null), next: 1 });
  return useMemo(() => {
    const m = mem.current;
    const ids = Array(9).fill(null);
    if (last?.type === "slide" && board[last.to] && !board[last.from] && m.board[last.from] === board[last.to]) {
      ids[last.to] = m.ids[last.from];
    }
    for (let i = 0; i < 9; i++) {
      if (!board[i] || ids[i]) continue;
      ids[i] = m.board[i] === board[i] && m.ids[i] && !ids.includes(m.ids[i]) ? m.ids[i] : m.next++;
    }
    m.board = [...board]; m.ids = ids;
    return ids;
  }, [board.join(","), last?.to, last?.from]);         // eslint-disable-line
}

export default function MorrisBoard({ game: g, step, canPlay, onPlay, turnName, local }) {
  const prefs = usePrefs();
  const [sel, setSel] = useState(null);
  const [drag, setDrag] = useState(null);           // {from, x, y, moved} while a piece is being dragged
  const svg = useRef(null);
  const pressed = useRef(null);               // the piece a pointer just went down on: its click is not a second tap
  const shown = step?.board || g.board;
  const last = step?.last || g.last;
  const line = step ? step.last.line : g.line;
  const ids = useIds(shown, last);
  const moves = useMemo(() => (canPlay && !step ? legalMoves(g) : []), [canPlay, step, g]);
  const placing = g.placed[g.turn] < 3;

  useEffect(() => { setSel(null); setDrag(null); }, [g.version, canPlay]);
  // one piece that can move: pick it for the player
  const movers = [...new Set(moves.map(([a]) => a))];
  const chosen = placing ? null : sel ?? (movers.length === 1 ? movers[0] : null);
  const targets = new Set(moves.filter(([a]) => (placing ? a === null : a === chosen)).map(([, b]) => b));

  const go = (to, from) => { setSel(null); setDrag(null); onPlay(from === null || from === undefined ? { to } : { to, from }); };
  const tap = (i) => {
    if (!canPlay || step) return;
    if (pressed.current === i) { pressed.current = null; return; }
    if (targets.has(i)) { go(i, placing ? null : chosen); return; }
    if (!placing && movers.includes(i)) { sound.morris.pick(); setSel(i === sel ? null : i); return; }
    if (!placing && !shown[i]) {
      // an empty point only one of your pieces can reach: move that piece, no need to pick it first
      const from = moves.filter(([, b]) => b === i).map(([a]) => a);
      if (from.length === 1) { go(i, from[0]); return; }
      if (from.length > 1) { sound.morris.bad(); return; }
    }
    if (!placing && shown[i] === g.turn) sound.morris.bad();
  };

  // drag a piece straight to where it goes
  const toBoard = (e) => {
    const m = svg.current?.getScreenCTM();
    if (!m) return null;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    return [p.x, p.y];
  };
  const nearest = ([x, y]) => {
    let best = null, bd = 48;
    for (let i = 0; i < 9; i++) { const [px, py] = point(i); const d = Math.hypot(px - x, py - y); if (d < bd) { bd = d; best = i; } }
    return best;
  };
  const down = (e, i) => {
    if (!canPlay || step || placing || !movers.includes(i)) return;
    const at = toBoard(e);
    if (!at) return;
    e.preventDefault();
    svg.current.setPointerCapture?.(e.pointerId);
    sound.morris.pick();
    pressed.current = i;
    setSel(i);
    setDrag({ from: i, x: at[0], y: at[1], moved: false, start: at });
  };
  const moveDrag = (e) => {
    if (!drag) return;
    const at = toBoard(e);
    if (at) setDrag((d) => d && { ...d, x: at[0], y: at[1], moved: d.moved || Math.hypot(at[0] - d.start[0], at[1] - d.start[1]) > 12 });
  };
  const up = (e) => {
    if (!drag) return;
    const d = drag;
    if (!d.moved) { setDrag(null); return; }        // a plain tap: the piece stays picked, tap where it goes
    const to = nearest(toBoard(e) || [d.x, d.y]);
    if (to !== null && moves.some(([a, b]) => a === d.from && b === to)) { go(to, d.from); return; }
    sound.morris.drop();
    setDrag(null);
  };

  const lineFrom = line && point(line[0]);
  const lineTo = line && point(line[2]);
  const turnColour = HEX[g.turn];

  return (
    <div className={`morris-wrap ${canPlay ? "live" : ""}`}>
      <svg ref={svg} className={`morris-board${drag?.moved ? " dragging" : ""}`} viewBox="0 0 300 300" role="group" aria-label="Three Men's Morris board"
        onPointerMove={moveDrag} onPointerUp={up} onPointerCancel={() => setDrag(null)}>
        <BoardArt look={prefs.mboard} uid="mb" />
        {/* winning line */}
        <AnimatePresence>
          {line && (
            <motion.line key={line.join("")} x1={lineFrom[0]} y1={lineFrom[1]} x2={lineTo[0]} y2={lineTo[1]}
              stroke="#fff6c2" strokeWidth="16" strokeLinecap="round" className="mm-line"
              initial={{ pathLength: 0, opacity: 0 }} animate={{ pathLength: 1, opacity: 0.9 }} exit={{ opacity: 0 }}
              transition={{ duration: 0.5, delay: 0.35 }} />
          )}
        </AnimatePresence>
        {/* where you can go */}
        {[...targets].map((i) => {
          const [x, y] = point(i);
          return (
            <motion.circle key={`t${i}`} cx={x} cy={y} r="22" fill="none" stroke={turnColour} strokeWidth="5" className="mm-target"
              initial={{ r: 8, opacity: 0 }} animate={{ r: [20, 25, 20], opacity: 1 }}
              transition={{ r: { duration: 1.1, repeat: Infinity }, opacity: { duration: 0.2 } }} />
          );
        })}
        {/* the pieces */}
        <AnimatePresence>
          {shown.map((c, i) => {
            if (!c) return null;
            const [x, y] = point(i);
            const won = line?.includes(i);
            const picked = chosen === i && !placing && canPlay && !step;
            const held = drag?.moved && drag.from === i;
            return (
              <motion.g key={ids[i]} className={`mm-piece${picked ? " picked" : ""}${won ? " won" : ""}`}
                initial={{ x, y: y - 46, scale: 1.5, opacity: 0 }}
                animate={held ? { x: drag.x, y: drag.y - 8, scale: 1.18, opacity: 1 } : { x, y: picked ? y - 6 : y, scale: won ? [1, 1.18, 1.08] : picked ? 1.12 : 1, opacity: 1 }}
                exit={{ scale: 0.2, opacity: 0, transition: { duration: 0.35 } }}
                transition={held ? { duration: 0 } : { x: { type: "spring", stiffness: 140, damping: 17 }, y: { type: "spring", stiffness: 160, damping: 15 },
                  scale: won ? { duration: 0.7, delay: 0.4, repeat: Infinity, repeatType: "reverse" } : { type: "spring", stiffness: 300, damping: 16 },
                  opacity: { duration: 0.15 } }}>
                <Piece color={c} set={prefs.mpieces} uid={`mp${ids[i]}`} />
              </motion.g>
            );
          })}
        </AnimatePresence>
        {/* big tap areas on top */}
        {Array.from({ length: 9 }, (_, i) => {
          const [x, y] = point(i);
          const live = targets.has(i) || (!placing && movers.includes(i));
          const reach = !placing && !shown[i] && moves.some(([, b]) => b === i);
          return <circle key={`h${i}`} cx={x} cy={y} r="44" fill="transparent" className={live || reach ? "mm-hit on" : "mm-hit"}
            onPointerDown={(e) => down(e, i)} onClick={() => tap(i)} />;
        })}
      </svg>
      <p className={`mm-hint${canPlay ? " mine" : ""}`} aria-live="polite">
        {g.over ? "" : !canPlay ? `${turnName} is thinking…`
          : placing ? `${local ? `${turnName}: ` : ""}place a piece (${3 - g.placed[g.turn]} left)`
            : chosen === null ? `${local ? `${turnName}: ` : ""}drag a piece to move it` : "Drop it on a glowing point"}
      </p>
    </div>
  );
}
