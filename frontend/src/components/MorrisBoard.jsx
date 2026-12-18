import { useMemo, useRef, useState, useEffect } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { HEX } from "../lib/board.js";
import { usePrefs } from "../lib/styles.js";
import { sound } from "../lib/sound.js";
import { BoardArt, NEIGHBOURS, Piece, point } from "./MorrisArt.jsx";
import "../styles/morris.css";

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
  const shown = step?.board || g.board;
  const last = step?.last || g.last;
  const line = step ? step.last.line : g.line;
  const ids = useIds(shown, last);
  const moves = useMemo(() => (canPlay && !step ? legalMoves(g) : []), [canPlay, step, g]);
  const placing = g.placed[g.turn] < 3;

  useEffect(() => { setSel(null); }, [g.version, canPlay]);
  // one piece that can move: pick it for the player
  const movers = [...new Set(moves.map(([a]) => a))];
  const chosen = placing ? null : sel ?? (movers.length === 1 ? movers[0] : null);
  const targets = new Set(moves.filter(([a]) => (placing ? a === null : a === chosen)).map(([, b]) => b));

  const tap = (i) => {
    if (!canPlay || step) return;
    if (targets.has(i)) { setSel(null); onPlay(placing ? { to: i } : { to: i, from: chosen }); return; }
    if (!placing && movers.includes(i)) { sound.morris.pick(); setSel(i === sel ? null : i); return; }
    if (!placing && shown[i] === g.turn) { sound.bad(); return; }
  };

  const lineFrom = line && point(line[0]);
  const lineTo = line && point(line[2]);
  const turnColour = HEX[g.turn];

  return (
    <div className={`morris-wrap ${canPlay ? "live" : ""}`}>
      <svg className="morris-board" viewBox="0 0 300 300" role="group" aria-label="Three Men's Morris board">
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
            return (
              <motion.g key={ids[i]} className={`mm-piece${picked ? " picked" : ""}${won ? " won" : ""}`}
                initial={{ x, y: y - 46, scale: 1.5, opacity: 0 }}
                animate={{ x, y: picked ? y - 6 : y, scale: won ? [1, 1.18, 1.08] : picked ? 1.12 : 1, opacity: 1 }}
                exit={{ scale: 0.2, opacity: 0, transition: { duration: 0.35 } }}
                transition={{ x: { type: "spring", stiffness: 140, damping: 17 }, y: { type: "spring", stiffness: 160, damping: 15 },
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
          return <circle key={`h${i}`} cx={x} cy={y} r="44" fill="transparent" className={live ? "mm-hit on" : "mm-hit"} onClick={() => tap(i)} />;
        })}
      </svg>
      <p className={`mm-hint${canPlay ? " mine" : ""}`} aria-live="polite">
        {g.over ? "" : !canPlay ? `${turnName} is thinking…`
          : placing ? `${local ? `${turnName}: ` : ""}place a piece (${3 - g.placed[g.turn]} left)`
            : chosen === null ? `${local ? `${turnName}: ` : ""}pick a piece to move` : "Now tap where it goes"}
      </p>
    </div>
  );
}
