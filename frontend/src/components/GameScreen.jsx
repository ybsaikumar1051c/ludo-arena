import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { COLORS, HEX, QUAD_INDEX } from "../lib/board.js";
import { sound } from "../lib/sound.js";
import Board from "./Board.jsx";
import PlayerPanel from "./PlayerPanel.jsx";
import { screenAnim } from "./Screens.jsx";

const QUICK_CHAT = ["👍", "😂", "😎", "😡", "🎉", "😭", "Nice move!", "Hurry up!", "Good game", "Oops!"];

function Confetti() {
  return (
    <div className="confetti" aria-hidden>
      {Array.from({ length: 70 }).map((_, i) => (
        <motion.span key={i}
          style={{ left: `${Math.random() * 100}%`, background: HEX[COLORS[i % 4]], width: 6 + (i % 3) * 3, height: 10 + (i % 2) * 6 }}
          initial={{ y: -40, rotate: 0, opacity: 1 }}
          animate={{ y: "105vh", rotate: 720 * (i % 2 ? 1 : -1), x: (Math.random() - 0.5) * 200 }}
          transition={{ duration: 2.5 + Math.random() * 2, delay: Math.random() * 1.2, ease: "easeIn", repeat: Infinity, repeatDelay: Math.random() }} />
      ))}
    </div>
  );
}

function Results({ st, onRematch, onHome }) {
  const g = st.game;
  const byColor = Object.fromEntries(st.players.map((p) => [p.color, p]));
  const mine = st.you;
  let title;
  let list = [];
  if (st.teams) {
    const won = mine.some((c) => byColor[c].team === g.winner_team);
    title = st.mode === "local" ? `Team ${g.winner_team ? "B" : "A"} wins!` : won ? "Your team wins!" : "Your team lost";
    list = st.players.filter((p) => p.team === g.winner_team).map((p) => p.color);
  } else {
    const first = g.ranks[0];
    title = st.mode !== "local" && mine.includes(first) ? "You win!" : `${byColor[first]?.name} wins!`;
  }
  const quitter = g.last?.type === "forfeit" ? byColor[g.last.color] : null;
  const stillHere = st.players.filter((p) => !p.empty && !p.left).length;
  const canRematch = stillHere >= 2 && (!st.teams || stillHere === 4);
  const order = st.teams ? [...list, ...st.players.filter((p) => !list.includes(p.color)).map((p) => p.color)] : g.ranks;
  return (
    <motion.div className="overlay" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <Confetti />
      <motion.div className="card results" initial={{ scale: 0.4, rotate: -8 }} animate={{ scale: 1, rotate: 0 }}
        transition={{ type: "spring", stiffness: 220, damping: 14 }}>
        <motion.div className="trophy" animate={{ rotate: [0, -10, 10, 0], y: [0, -8, 0] }} transition={{ duration: 1.6, repeat: Infinity }}>🏆</motion.div>
        <h2>{title}</h2>
        {quitter && <p className="muted quit-note">{quitter.name} left the game{st.teams ? " — their team forfeits" : ""}</p>}
        <ol className="podium">
          {order.map((c, i) => (
            <motion.li key={c} style={{ "--c": HEX[c] }} initial={{ opacity: 0, x: -40 }} animate={{ opacity: 1, x: 0 }}
              transition={{ delay: 0.3 + i * 0.15 }}>
              <span className="place">{st.teams ? (byColor[c].team === g.winner_team ? "🏅" : "") : ["🥇", "🥈", "🥉", "4"][i]}</span>
              <span className="dot" />
              {byColor[c]?.name}
              {byColor[c]?.left && <small className="left-tag">left</small>}
              {st.teams && <small className={`team t${byColor[c].team}`}>Team {byColor[c].team ? "B" : "A"}</small>}
            </motion.li>
          ))}
        </ol>
        <div className="row">
          {st.host && canRematch && <motion.button className="btn primary" whileTap={{ scale: 0.94 }} onClick={onRematch}>Play again</motion.button>}
          <motion.button className="btn dark" whileTap={{ scale: 0.94 }} onClick={onHome}>Home</motion.button>
        </div>
      </motion.div>
    </motion.div>
  );
}

export default function GameScreen({ view, send, onLeave, clockOffset, bubbles, voiceSlot, speaking, voiceMembers }) {
  const st = view.st;
  const g = st.game;
  const [chatOpen, setChatOpen] = useState(false);
  const [muted, setMuted] = useState(sound.muted);
  const rotation = st.mode !== "local" && st.you.length ? QUAD_INDEX[st.you[0]] : 0;
  const myTurn = g && !g.over && st.you.includes(g.turn) && !view.busy;
  const canRoll = myTurn && g.phase === "roll";
  const canMove = myTurn && g.phase === "move";
  const roll = () => canRoll && send({ type: "roll" });

  useEffect(() => {
    const onKey = (e) => {
      if (e.code === "Space" && canRoll) { e.preventDefault(); roll(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  useEffect(() => { if (canRoll && st.mode !== "local") sound.turn(); }, [canRoll, st.mode]);

  const bySlot = {};
  for (const p of st.players) bySlot[(QUAD_INDEX[p.color] - rotation + 4) % 4] = p;
  const panel = (slot) => {
    const p = bySlot[slot];
    if (!p || p.empty) return <div className={`panel slot-${slot} empty`} />;
    return (
      <PlayerPanel p={p} slot={slot} view={view} teams={st.teams}
        isTurn={g && !g.over && g.turn === p.color}
        isMine={st.mode !== "local" && st.you.includes(p.color)}
        canRoll={canRoll && g.turn === p.color} onRoll={roll}
        deadline={g?.turn === p.color && !view.busy ? st.deadline : null}
        turnSeconds={st.rules.turn_seconds} clockOffset={clockOffset}
        bubble={bubbles[p.color]} talking={speaking?.has(p.color)} voice={voiceMembers?.get(p.color)} />
    );
  };

  let hint = "";
  if (g && !g.over && !view.busy) {
    const turnName = st.players.find((p) => p.color === g.turn)?.name;
    if (myTurn) hint = g.phase === "roll" ? "Your turn — roll the dice!" : "Pick a token to move";
    if (st.mode === "local" && myTurn) hint = `${turnName}: ${g.phase === "roll" ? "roll the dice" : "pick a token"}`;
    if (!myTurn) hint = `${turnName} is playing…`;
    if (st.teams && g.mover && g.mover !== g.turn && myTurn) hint = "You're home — moving your partner's tokens!";
  }

  return (
    <motion.section className="screen game" {...screenAnim}>
      <header className="topbar">
        <button className="icon" onClick={onLeave} title="Leave">✕</button>
        <div className="room-tag">
          {st.mode === "online" || st.mode === "quick" ? <>Room <b>{st.code}</b></> : st.mode === "bots" ? "vs Computer" : "Pass & Play"}
          {st.teams && <span className="tag">Teams</span>}
        </div>
        {voiceSlot}
        <button className="icon" onClick={() => setMuted(sound.toggle())} title="Sound">{muted ? "🔇" : "🔊"}</button>
        {st.mode !== "local" && st.mode !== "bots" && (
          <button className="icon" onClick={() => setChatOpen((o) => !o)} title="Chat">💬</button>
        )}
      </header>

      <div className="table">
        <div className="panel-row top">{panel(1)}{panel(2)}</div>
        <motion.div className="board-frame" initial={{ rotate: -6, scale: 0.85, opacity: 0 }}
          animate={{ rotate: 0, scale: 1, opacity: 1 }} transition={{ type: "spring", stiffness: 140, damping: 16 }}>
          <Board view={view} rotation={rotation} canMove={canMove}
            onMove={(idx) => send({ type: "move", token: idx })} />
        </motion.div>
        <div className="panel-row bottom">{panel(0)}{panel(3)}</div>
        <motion.div key={hint} className="hint" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
          {hint}
        </motion.div>
      </div>

      <AnimatePresence>
        {chatOpen && (
          <motion.div className="chat-pop" initial={{ opacity: 0, y: -10, scale: 0.9 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, scale: 0.9 }}>
            {QUICK_CHAT.map((t) => (
              <button key={t} onClick={() => { send({ type: "chat", text: t }); setChatOpen(false); }}>{t}</button>
            ))}
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {g?.over && !view.busy && (
          <Results st={st} onRematch={() => send({ type: "rematch" })} onHome={onLeave} />
        )}
      </AnimatePresence>
    </motion.section>
  );
}
