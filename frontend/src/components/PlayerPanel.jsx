import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { HEX } from "../lib/board.js";
import Dice from "./Dice.jsx";
import { useMedia } from "../lib/useMedia.js";
import { REACTIONS } from "../lib/reactions.js";

const MEDAL = { 1: "🥇", 2: "🥈", 3: "🥉", 4: "4th" };

/** Emoji that pops out of the avatar and floats toward the board for ~2.5 s. */
function FloatingReaction({ reaction, down }) {
  const r = REACTIONS[reaction.rid];
  if (!r) return null;
  const dir = down ? 1 : -1;
  return (
    <motion.div className={`float-react ${down ? "down" : ""}`} initial={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.3 } }}>
      {[0, 1, 2, 3, 4].map((i) => (
        <motion.span key={i} className="fr-mini"
          initial={{ x: 0, y: 0, opacity: 0, scale: 0.4 }}
          animate={{ x: (i - 2) * 16, y: dir * (40 + (i % 2) * 22), opacity: [0, 1, 0], scale: [0.4, 0.8, 0.6] }}
          transition={{ duration: 1.5, delay: 0.25 + i * 0.08, ease: "easeOut" }}>{r.emoji}</motion.span>
      ))}
      <motion.span className="fr-emoji"
        initial={{ scale: 0, y: 0, rotate: 0 }}
        animate={{ scale: [0, 1.6, 1.15, 1.15], y: [0, dir * 18, dir * 34, dir * 46], rotate: [0, -14, 12, 0] }}
        transition={{ duration: 2.4, times: [0, 0.18, 0.5, 1], ease: "easeOut" }}>{r.emoji}</motion.span>
      <motion.span className="fr-label" initial={{ opacity: 0, scale: 0.6 }}
        animate={{ opacity: [0, 1, 1, 0], scale: 1, y: dir * 40 }}
        transition={{ duration: 2.4, times: [0, 0.15, 0.8, 1] }}><b>{r.label}</b></motion.span>
    </motion.div>
  );
}

function TimerRing({ deadline, total, color, offset }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!deadline) return;
    const id = setInterval(() => setNow(Date.now()), 200);
    return () => clearInterval(id);
  }, [deadline]);
  if (!deadline) return null;
  const left = Math.max(0, deadline - (now + offset));
  const frac = Math.min(1, left / (total * 1000));
  const C = 2 * Math.PI * 27;
  const urgent = left < 6000;
  return (
    <svg className={`timer-ring ${urgent ? "urgent" : ""}`} viewBox="0 0 60 60">
      <circle cx="30" cy="30" r="27" className="track" />
      <circle cx="30" cy="30" r="27" className="bar"
        style={{ stroke: urgent ? "#ff4d4d" : color, strokeDasharray: C, strokeDashoffset: C * (1 - frac),
          transition: "stroke-dashoffset 0.2s linear" }} />
    </svg>
  );
}

export default function PlayerPanel({ p, slot, isTurn, isMine, canRoll, onRoll, view, deadline,
  turnSeconds, clockOffset, bubble, teams, talking, voice, reaction }) {
  const small = useMedia("(max-width: 480px), (max-height: 520px)");
  const diceSize = small ? 32 : 42;
  if (!p) return <div className={`panel slot-${slot} empty`} />;
  const rolling = view.rolling?.color === p.color ? view.rolling : null;
  const value = rolling ? rolling.value : view.dice[p.color];
  const right = slot === 2 || slot === 3;
  return (
    <motion.div
      className={`panel slot-${slot} ${right ? "right" : ""} ${isTurn ? "turn" : ""} ${talking ? "talking" : ""} ${p.left ? "left" : ""}`}
      style={{ "--c": HEX[p.color] }}
      initial={{ opacity: 0, y: slot === 1 || slot === 2 ? -30 : 30 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ type: "spring", stiffness: 260, damping: 22, delay: slot * 0.06 }}
    >
      <div className="avatar-wrap">
        <motion.div className="avatar"
          animate={isTurn ? { scale: [1, 1.08, 1], boxShadow: [`0 0 0 0 ${HEX[p.color]}00`, `0 0 22px 6px ${HEX[p.color]}aa`, `0 0 0 0 ${HEX[p.color]}00`] } : { scale: 1 }}
          transition={isTurn ? { duration: 1.6, repeat: Infinity } : undefined}>
          <span>{p.bot ? "🤖" : (p.name || "?").slice(0, 1).toUpperCase()}</span>
        </motion.div>
        {isTurn && <TimerRing deadline={deadline} total={turnSeconds} color={HEX[p.color]} offset={clockOffset} />}
        {p.left ? <span className="badge off" title="Left the game">🚪</span>
          : !p.connected && <span className="badge off" title="Reconnecting…">⚡</span>}
        {voice && <span className="badge mic" title={voice.muted ? "Muted" : "In voice"}>{voice.muted ? "🔇" : "🎙️"}</span>}
        {talking && (
          <motion.span className="talk-ring" animate={{ scale: [1, 1.25, 1], opacity: [0.9, 0.3, 0.9] }}
            transition={{ duration: 0.7, repeat: Infinity }} />
        )}
        <AnimatePresence>
          {reaction && <FloatingReaction key={reaction.key} reaction={reaction} down={slot === 1 || slot === 2} />}
        </AnimatePresence>
        {p.rank && <motion.span className="badge rank" initial={{ scale: 0, rotate: -90 }} animate={{ scale: 1, rotate: 0 }}>{MEDAL[p.rank]}</motion.span>}
      </div>
      <div className="pinfo">
        <div className="pname">{p.name}{isMine && <em> (you)</em>}{p.left && <em> · left</em>}</div>
        <div className="pmeta">
          {teams && <span className={`team t${p.team}`}>Team {p.team === 0 ? "A" : "B"}</span>}
          <span className="homes">
            {[0, 1, 2, 3].map((i) => <i key={i} className={i < p.home ? "on" : ""} />)}
          </span>
          {p.away && <span className="away">auto</span>}
        </div>
      </div>
      <div className="dice-slot">
        <Dice value={value} rollKey={rolling?.n} active={isTurn} clickable={canRoll} onRoll={onRoll}
          color={HEX[p.color]} size={diceSize} skin={p.dice || "classic"} />
        <AnimatePresence>
          {canRoll && (
            <motion.div className="tap-hint" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
              Tap to roll
            </motion.div>
          )}
        </AnimatePresence>
      </div>
      <AnimatePresence>
        {bubble && (
          <motion.div key={bubble.id} className="bubble"
            initial={{ scale: 0, opacity: 0, y: 10 }} animate={{ scale: 1, opacity: 1, y: 0 }}
            exit={{ scale: 0.6, opacity: 0 }} transition={{ type: "spring", stiffness: 400, damping: 18 }}>
            {bubble.text}
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}
