import { useMemo } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { HEX } from "../lib/board.js";
import Dice from "./Dice.jsx";
import { CarromPlayer } from "./CarromScore.jsx";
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

/** Countdown around the avatar. One CSS animation started part-way through, so it needs no re-renders. */
function TimerRing({ deadline, total, color, offset }) {
  const style = useMemo(() => {
    const left = deadline ? deadline - (Date.now() + offset) : 0;
    const gone = total * 1000 - left;
    return { stroke: color, animationDuration: `${total}s, 0.4s`, animationDelay: `${-gone}ms, ${left - 6000}ms` };
  }, [deadline, total, color, offset]);
  if (!deadline) return null;
  return (
    <svg className="timer-ring" viewBox="0 0 60 60" aria-hidden>
      <circle cx="30" cy="30" r="27" className="track" />
      <circle key={deadline} cx="30" cy="30" r="27" className="bar" pathLength="1" style={style} />
    </svg>
  );
}

/** One or two dice. Dice with more than six numbers show the number itself. */
function DiceSlot({ value, rolling, active, canRoll, onRoll, color, size, skin, two, sides }) {
  const values = Array.isArray(value) ? value : [value];
  if (two && values.length < 2 && !rolling && value == null) values.push(undefined);
  const each = values.length > 1 ? Math.round(size * 0.8) : size;
  if (sides > 6) {
    return (
      <div className="two-dice">
        {values.map((v, i) => (
          <button key={`${i}-${rolling?.n || 0}`} type="button" className={`num-die ${rolling ? "rolling" : canRoll ? "go" : ""}`} style={{ "--sz": `${each}px` }}
            disabled={!canRoll} onClick={onRoll} aria-label={canRoll ? "Roll the dice" : `Dice: ${v ?? "not rolled"}`}>{v ?? "?"}</button>
        ))}
      </div>
    );
  }
  return (
    <div className="two-dice">
      {values.map((v, i) => (
        <Dice key={i} value={v} rollKey={rolling?.n} active={active} clickable={canRoll} onRoll={onRoll} color={color} size={each} skin={skin} />
      ))}
    </div>
  );
}

/** "Square 12", or with several pawns "12 · 40 · Home". */
function snakesWhere(game, p) {
  const pawns = game?.pieces?.[p.color];
  if (!pawns || pawns.length < 2) return p.score ? `Square ${p.score}` : "Start";
  return pawns.map((n) => (n === game.goal ? "Home" : n || "Start")).join(" · ");
}

export default function PlayerPanel({ p, slot, isTurn, isMine, canRoll, onRoll, view, deadline,
  turnSeconds, clockOffset, bubble, teams, talking, voice, reaction }) {
  const small = useMedia("(max-width: 480px), (max-height: 520px)");
  const tall = useMedia("(min-height: 760px)");
  const diceSize = small && !tall ? 34 : 44;
  if (!p) return <div className={`panel slot-${slot} empty`} />;
  const rolling = view.rolling?.color === p.color ? view.rolling : null;
  const value = rolling ? rolling.value : view.dice[p.color];
  const right = slot === 2 || slot === 3;
  const kind = view.st?.kind || "ludo";
  const game = view.st?.game;
  return (
    <motion.div
      className={`panel slot-${slot} ${right ? "right" : ""} ${isTurn ? "turn" : ""} ${talking ? "talking" : ""} ${p.left ? "left" : ""}`}
      style={{ "--c": HEX[p.color] }}
      initial={{ opacity: 0, y: slot === 1 || slot === 2 ? -30 : 30 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ type: "spring", stiffness: 260, damping: 22, delay: slot * 0.06 }}
    >
      <div className="avatar-wrap">
        {isTurn && <span className="turn-halo" />}
        <div className="avatar"><span>{p.bot ? "🤖" : (p.name || "?").slice(0, 1).toUpperCase()}</span></div>
        {isTurn && <TimerRing deadline={deadline} total={turnSeconds} color={HEX[p.color]} offset={clockOffset} />}
        {p.left ? <span className="badge off" title="Left the game">🚪</span>
          : !p.connected && <span className="badge off" title="Reconnecting…">⚡</span>}
        {voice && <span className="badge mic" title={voice.muted ? "Muted" : "In voice"}>{voice.muted ? "🔇" : "🎙️"}</span>}
        {talking && (
          <motion.span className="talk-ring" animate={{ scale: [1, 1.25, 1], opacity: [0.9, 0.3, 0.9] }}
            transition={{ duration: 0.7, repeat: Infinity }} />
        )}
        <AnimatePresence>
          {reaction && <FloatingReaction key={reaction.key} reaction={reaction} down={slot === 1 || slot === 2 || kind === "carrom"} />}
        </AnimatePresence>
        {p.rank && <motion.span className="badge rank" initial={{ scale: 0, rotate: -90 }} animate={{ scale: 1, rotate: 0 }}>{MEDAL[p.rank]}</motion.span>}
      </div>
      <div className="pinfo">
        <div className="pname">{p.name}{isMine && <em> (you)</em>}{p.left && <em> · left</em>}</div>
        <div className="pmeta">
          {teams && <span className={`team t${p.team}`}>Team {p.team === 0 ? "A" : "B"}</span>}
          {kind === "ludo" && (
            <span className="homes">
              {[0, 1, 2, 3].map((i) => <i key={i} className={i < p.home ? "on" : ""} />)}
            </span>
          )}
          {kind === "pool" && game && <span className="sq-no">{game.groups?.[p.color] ? (game.groups[p.color] === "solids" ? "Solids" : "Stripes") : "Open table"}{game.config?.best_of > 1 && ` · ${game.wins?.[p.color] ?? 0} won`}</span>}
          {kind === "battleship" && game && <span className="sq-no">{game.phase === "place" ? (game.placed?.[p.color] ? "Ready" : "Placing ships") : "Fleet"}{game.config?.best_of > 1 && ` · ${game.wins?.[p.color] ?? 0} won`}</span>}
          {kind === "chess" && game && <span className="sq-no">{game.white === p.color ? "White" : "Black"}{game.config?.best_of > 1 && ` · ${game.wins?.[p.color] ?? 0} won`}</span>}
          {kind === "morris" && game && (
            <span className="mm-left" style={{ "--c": HEX[p.color] }} title="Pieces still to place">
              {[0, 1, 2].map((i) => <i key={i} className={i < 3 - game.placed[p.color] ? "" : "off"} />)}
              {game.config.best_of > 1 && <span className="sq-no"> · {game.wins[p.color]} won</span>}
            </span>
          )}
          {kind === "snakes" && <span className="sq-no">{snakesWhere(game, p)}{game?.config.best_of > 1 && ` · ${game.wins[p.color]} won`}</span>}
          {p.away && <span className="away">auto</span>}
        </div>
      </div>
      <div className="dice-slot">
        {kind === "morris" || kind === "pool" || kind === "battleship" || kind === "chess" ? null : kind === "carrom" ? (game && !game.practice && <CarromPlayer g={game} color={p.color} />) : kind === "snakes" ? (
          <DiceSlot value={value} rolling={rolling} active={isTurn} canRoll={canRoll} onRoll={onRoll} color={HEX[p.color]}
            size={diceSize} skin={p.dice || "classic"} two={game?.config.dice === 2} sides={game?.config.sides} />
        ) : (
          <Dice value={value} rollKey={rolling?.n} active={isTurn} clickable={canRoll} onRoll={onRoll}
            color={HEX[p.color]} size={diceSize} skin={p.dice || "classic"} />
        )}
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
