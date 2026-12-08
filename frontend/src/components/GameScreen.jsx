import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { COLORS, HEX, QUAD_INDEX } from "../lib/board.js";
import { sound } from "../lib/sound.js";
import Board from "./Board.jsx";
import PlayerPanel from "./PlayerPanel.jsx";
import { screenAnim } from "./Screens.jsx";
import { COOLDOWN_MS, QUICK_MESSAGES, REACTION_GROUPS, SUGGEST } from "../lib/reactions.js";
import { ChatButton } from "./ChatPanel.jsx";
import { Portal, useAnchor } from "./Overlay.jsx";

/** ⚙️ menu: sound on/off and dice & theme (keeps the top bar short on phones). */
function SettingsMenu({ onStyle }) {
  const [open, setOpen] = useState(false);
  const [muted, setMuted] = useState(sound.muted);
  const [ref, pos] = useAnchor(open, 210);
  return (
    <>
      <motion.button ref={ref} className={`icon ${open ? "open" : ""}`} whileTap={{ scale: 0.88 }}
        onClick={() => setOpen((o) => !o)} title="Settings" aria-label="Settings" aria-expanded={open}>
        ⚙️{muted && <span className="icon-dot" />}
      </motion.button>
      <Portal>
        <AnimatePresence>
          {open && pos && (
            <>
              <div key="bd" className="pop-backdrop" onClick={() => setOpen(false)} />
              <motion.div key="m" className="menu-pop" style={{ top: pos.top, right: pos.right }}
                initial={{ opacity: 0, y: -8, scale: 0.95 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, scale: 0.95 }}>
                <button onClick={() => setMuted(sound.toggle())}>
                  <span>{muted ? "🔇" : "🔊"}</span> Sound <b className={`pill ${muted ? "off" : "on"}`}>{muted ? "Off" : "On"}</b>
                </button>
                <button onClick={() => { setOpen(false); onStyle(); }}>
                  <span>🎨</span> Dice &amp; theme
                </button>
              </motion.div>
            </>
          )}
        </AnimatePresence>
      </Portal>
    </>
  );
}

/** Floating reactions button + panel (emoji groups and quick messages), with an anti-spam cooldown. */
function Reactions({ send, view }) {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState(REACTION_GROUPS[0].key);
  const [cool, setCool] = useState(0);            // id of the running cooldown, 0 = ready
  const [suggest, setSuggest] = useState(null);
  const coolTimer = useRef(null);
  const [anchor, pos] = useAnchor(open, 340);
  const st = view.st;

  const fire = (msg) => {
    if (cool) return;
    send(msg);
    setOpen(false);
    setSuggest(null);
    const id = Date.now();
    setCool(id);
    clearTimeout(coolTimer.current);
    coolTimer.current = setTimeout(() => setCool(0), COOLDOWN_MS);
  };
  useEffect(() => () => clearTimeout(coolTimer.current), []);

  // suggest a message after something happens to me
  const ev = view.event;
  useEffect(() => {
    if (!ev || !st) return;
    const mine = st.you;
    const team = (c) => st.players.find((p) => p.color === c)?.team;
    const ally = (c) => mine.includes(c) || (st.teams && mine.some((m) => team(m) === team(c)));
    let key = null;
    if (ev.kind === "capture") key = ally(ev.color) ? "capture" : ev.victims?.some((c) => mine.includes(c)) ? "captured" : null;
    else if (ev.kind === "six") key = mine.includes(ev.color) ? "six" : ally(ev.color) ? null : "oppSix";
    else if (ev.kind === "home") key = mine.includes(ev.color) ? "home" : null;
    else if (ev.kind === "over") {
      const g = st.game;
      if (st.teams) key = mine.some((c) => team(c) === g.winner_team) ? "teamWin" : null;
      else key = mine.includes(g.ranks?.[0]) ? "win" : null;
    }
    if (!key) return;
    setSuggest({ text: SUGGEST[key], id: ev.id });
    const t = setTimeout(() => setSuggest((s) => (s?.id === ev.id ? null : s)), 4500);
    return () => clearTimeout(t);
  }, [ev?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const group = REACTION_GROUPS.find((g) => g.key === tab);
  return (
    <>
      <Portal>
      <AnimatePresence>
        {suggest && !cool && !open && (
          <motion.button key={suggest.id} className="suggest-chip"
            initial={{ opacity: 0, y: 20, scale: 0.7 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, scale: 0.7 }}
            onClick={() => fire({ type: "chat", text: suggest.text })}>
            {suggest.text} <b>➤</b>
          </motion.button>
        )}
      </AnimatePresence>
      </Portal>
      <motion.button ref={anchor} className={`icon react-btn ${cool ? "cooling" : ""} ${open ? "open" : ""}`} whileTap={{ scale: 0.88 }}
        onClick={() => !cool && setOpen((o) => !o)} title="Reactions" aria-label="Reactions">
        {cool ? <span key={cool} className="cool-ring" style={{ animationDuration: `${COOLDOWN_MS}ms` }} /> : null}
        <span className="fab-emoji">😀</span>
      </motion.button>
      <Portal>
      <AnimatePresence>
        {open && pos && <div key="bd" className="pop-backdrop" onClick={() => setOpen(false)} />}
        {open && pos && (
          <motion.div key="p" className="react-panel" style={{ top: pos.top, right: pos.right }} initial={{ opacity: 0, y: 30, scale: 0.92 }} animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 30, scale: 0.92 }} transition={{ type: "spring", stiffness: 420, damping: 30 }}>
            <div className="rp-tabs">
              {REACTION_GROUPS.map((g) => (
                <button key={g.key} className={tab === g.key ? "on" : ""} onClick={() => setTab(g.key)} title={g.title}>{g.icon}</button>
              ))}
              <button className={tab === "chat" ? "on" : ""} onClick={() => setTab("chat")} title="Messages">💬</button>
            </div>
            <div className="rp-title">{group ? group.title : "Quick messages"}</div>
            {group ? (
              <div className="rp-grid">
                {group.items.map((r, i) => (
                  <motion.button key={r.id} onClick={() => fire({ type: "react", id: r.id })}
                    initial={{ opacity: 0, scale: 0.5 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: i * 0.025 }}
                    whileHover={{ scale: 1.08 }} whileTap={{ scale: 0.9 }}>
                    <span className="rp-emoji">{r.emoji}</span>
                    <small>{r.label}</small>
                  </motion.button>
                ))}
              </div>
            ) : (
              <div className="rp-msgs">
                {QUICK_MESSAGES.map((t) => (
                  <button key={t} onClick={() => fire({ type: "chat", text: t })}>{t}</button>
                ))}
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
      </Portal>
    </>
  );
}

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

export default function GameScreen({ view, send, onLeave, clockOffset, bubbles, reactions, voiceSlot, speaking, voiceMembers, onStyle, chat }) {
  const st = view.st;
  const g = st.game;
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
        bubble={bubbles[p.color]} reaction={reactions?.[p.color]} talking={speaking?.has(p.color)} voice={voiceMembers?.get(p.color)} />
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
        {st.mode !== "local" && <Reactions send={send} view={view} />}
        {chat && <ChatButton unread={chat.unread} open={chat.open} onClick={chat.toggle} />}
        <SettingsMenu onStyle={onStyle} />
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
        {g?.over && !view.busy && (
          <Results st={st} onRematch={() => send({ type: "rematch" })} onHome={onLeave} />
        )}
      </AnimatePresence>
    </motion.section>
  );
}
