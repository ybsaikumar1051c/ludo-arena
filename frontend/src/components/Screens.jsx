import { ChatButton } from "./ChatPanel.jsx";
import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { COLORS, HEX } from "../lib/board.js";
import { sound } from "../lib/sound.js";
import { useMedia } from "../lib/useMedia.js";
import { usePrefs } from "../lib/styles.js";
import { Icon, Logo, Pawn } from "./Art.jsx";
import Dice from "./Dice.jsx";
import { PawnLoader } from "./Loading.jsx";

export const screenAnim = {
  initial: { opacity: 0, y: 24 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: 0.32, ease: [0.2, 0.8, 0.2, 1] },
};

function Btn({ children, className = "", ...rest }) {
  return (
    <motion.button whileHover={{ scale: 1.04, y: -2 }} whileTap={{ scale: 0.95 }}
      className={`btn ${className}`} onMouseDown={() => sound.click()} {...rest}>
      {children}
    </motion.button>
  );
}

/** The menu is a Ludo board: one mode per base, with a die you can roll in the middle. */
function ModeBoard({ online, onQuick, onPick }) {
  const { dice } = usePrefs();
  const small = useMedia("(max-width: 400px), (max-height: 560px)");
  const [roll, setRoll] = useState({ n: 0, value: 6 });
  const throwIt = () => {
    sound.roll();
    setRoll((r) => ({ n: r.n + 1, value: 1 + Math.floor(Math.random() * 6) }));
  };
  const modes = [
    { id: "bots", color: "green", title: "Computer", text: "Play the bots", pawns: ["green"], go: () => onPick("bots") },
    { id: "quick", color: "yellow", title: "Online", text: "Quick match", pawns: ["red", "yellow", "blue"], go: onQuick, off: !online },
    { id: "online", color: "red", title: "Friends", text: "Private room", pawns: ["red", "green"], go: () => onPick("online"), off: !online },
    { id: "local", color: "blue", title: "Pass & Play", text: "One device", pawns: ["blue", "yellow"], go: () => onPick("local") },
  ];
  return (
    <nav className="mode-board" aria-label="Game modes">
      {modes.map((m, i) => (
        <button key={m.id} className={`mode mode-${m.color}`} style={{ "--i": i }} disabled={m.off}
          onClick={() => { sound.click(); m.go(); }}>
          <span className="mode-pawns">{m.pawns.map((c, k) => <Pawn key={k} color={c} />)}</span>
          <b>{m.title}</b>
          <small>{m.text}</small>
        </button>
      ))}
      <div className="mode-die">
        <Dice value={roll.value} rollKey={roll.n} size={small ? 32 : 46} clickable onRoll={throwIt} color="#101c42" skin={dice} />
      </div>
    </nav>
  );
}

const CONNECTION = { online: "Connected", connecting: "Connecting to the game server…", offline: "Connection lost. Trying again…" };

export function Home({ user, stats, requests, onLogout, onStyle, onFriends, onHistory, onPick, onQuick, onJoin, initialCode, status }) {
  const [code, setCode] = useState(initialCode || "");
  const online = status === "online";
  return (
    <motion.section className="screen home" {...screenAnim}>
      <div className="home-grid">
        <header className="me-chip">
          <span className="favatar big">{user.username[0].toUpperCase()}</span>
          <div className="me-info">
            <b>{user.username}</b>
            <small>{stats ? `${stats.wins} wins · ${stats.played} games` : "…"}</small>
          </div>
          <button className="mini ghost" onClick={onLogout}>Log out</button>
        </header>
        <Logo />
        <ModeBoard online={online} onQuick={onQuick} onPick={onPick} />
        <div className="home-foot">
          <div className="nav-row">
            <Btn className="dark small" onClick={onFriends}>
              <Icon name="users" /> Friends
              {requests > 0 && <motion.span className="count" initial={{ scale: 0 }} animate={{ scale: 1 }}>{requests}</motion.span>}
            </Btn>
            <Btn className="dark small" onClick={onHistory}><Icon name="chart" /> Stats</Btn>
            <Btn className="dark small" onClick={onStyle}><Icon name="palette" /> Style</Btn>
          </div>
          <form className="join" onSubmit={(e) => { e.preventDefault(); if (code.trim()) onJoin(code.trim()); }}>
            <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="Room code" aria-label="Room code" maxLength={6} />
            <Btn type="submit" className="primary" disabled={!online || code.trim().length < 6}>Join</Btn>
          </form>
          <p className={`conn ${status}`}><i /> {CONNECTION[status]}</p>
        </div>
      </div>
    </motion.section>
  );
}

function Toggle({ label, hint, value, onChange }) {
  return (
    <label className="toggle">
      <div>
        <b>{label}</b>
        {hint && <small>{hint}</small>}
      </div>
      <button type="button" className={`switch ${value ? "on" : ""}`} onClick={() => onChange(!value)}>
        <motion.span layout transition={{ type: "spring", stiffness: 600, damping: 30 }} />
      </button>
    </label>
  );
}

const TITLES = { bots: "vs Computer", local: "Pass & Play", online: "Private Room" };

export function Setup({ mode, onBack, onCreate }) {
  const [players, setPlayers] = useState(4);
  const [teams, setTeams] = useState(false);
  const [names, setNames] = useState(["", "", "", ""]);
  const [rules, setRules] = useState({
    three_sixes_cancel: true, capture_bonus: true, home_bonus: true,
    blocks: false, safe_squares: true, turn_seconds: 30,
  });
  const set = (k) => (v) => setRules((r) => ({ ...r, [k]: v }));
  const seatColors = { 2: ["red", "yellow"], 3: ["red", "green", "yellow"], 4: COLORS }[players];
  return (
    <motion.section className="screen setup" {...screenAnim}>
      <div className="card wide">
        <div className="card-head">
          <button className="back" onClick={onBack} aria-label="Back"><Icon name="back" /></button>
          <h2>{TITLES[mode]}</h2>
        </div>
        <div className="seg">
          {[2, 3, 4].map((n) => (
            <button key={n} className={players === n ? "on" : ""}
              onClick={() => { setPlayers(n); if (n !== 4) setTeams(false); }}>
              {players === n && <motion.span layoutId="segpill" className="pill" />}
              <span>{n} Players</span>
            </button>
          ))}
        </div>
        {players === 4 && (
          <Toggle label="Team up (2 vs 2)" hint="Red + Yellow vs Green + Blue. No capturing teammates; finish first and you roll for your partner."
            value={teams} onChange={setTeams} />
        )}
        {mode === "local" && (
          <div className="names">
            {seatColors.map((c, i) => (
              <input key={c} style={{ borderColor: HEX[c] }} placeholder={`${c[0].toUpperCase()}${c.slice(1)} player`}
                value={names[i]} maxLength={16}
                onChange={(e) => setNames((n) => n.map((x, j) => (j === i ? e.target.value : x)))} />
            ))}
          </div>
        )}
        <h3>House rules</h3>
        <Toggle label="Three 6s cancel the turn" value={rules.three_sixes_cancel} onChange={set("three_sixes_cancel")} />
        <Toggle label="Extra roll for a capture" value={rules.capture_bonus} onChange={set("capture_bonus")} />
        <Toggle label="Extra roll for reaching home" value={rules.home_bonus} onChange={set("home_bonus")} />
        <Toggle label="Safe squares (stars & starts)" value={rules.safe_squares} onChange={set("safe_squares")} />
        <Toggle label="Blocks" hint="Two of your tokens on one square can't be passed or captured" value={rules.blocks} onChange={set("blocks")} />
        {mode !== "local" && (
          <label className="toggle">
            <div><b>Turn timer</b><small>Auto-plays when time runs out</small></div>
            <select value={rules.turn_seconds} onChange={(e) => set("turn_seconds")(+e.target.value)}>
              {[15, 20, 30, 45, 60].map((s) => <option key={s} value={s}>{s}s</option>)}
            </select>
          </label>
        )}
        <Btn className="primary big" onClick={() => onCreate({ players, teams, rules: { ...rules, turn_seconds: mode === "local" ? 120 : rules.turn_seconds }, names })}>
          {mode === "online" ? "Create Room" : "Start Game"}
        </Btn>
      </div>
    </motion.section>
  );
}

export function Lobby({ st, onStart, onAddBot, onRemove, onLeave, clockOffset, toast, friendsSlot, voiceSlot, speaking, chat }) {
  const link = `${location.origin}/?room=${st.code}`;
  const filled = st.players.filter((p) => !p.empty).length;
  const [, force] = useState(0);
  useEffect(() => {
    if (!st.autostart_at) return;
    const id = setInterval(() => force((x) => x + 1), 500);
    return () => clearInterval(id);
  }, [st.autostart_at]);
  const left = st.autostart_at ? Math.max(0, Math.ceil((st.autostart_at - Date.now() - clockOffset) / 1000)) : null;
  const copy = async (text) => {
    try { await navigator.clipboard.writeText(text); toast("Copied!", "good"); } catch { toast(text, "info"); }
  };
  return (
    <motion.section className="screen lobby" {...screenAnim}>
      <div className="card wide">
        <div className="card-head">
          <button className="back" onClick={onLeave} aria-label="Back"><Icon name="back" /></button>
          <h2>{st.mode === "quick" ? "Finding players…" : "Room"}</h2>
          {chat && <ChatButton unread={chat.unread} open={chat.open} onClick={chat.toggle} />}
        </div>
        {st.mode !== "quick" ? (
          <div className="code-box">
            <small>Share this code</small>
            <div className="code" aria-label={st.code}>{st.code.split("").map((ch, i) => <i key={i} style={{ "--i": i }}>{ch}</i>)}</div>
            <div className="row">
              <Btn className="dark small" onClick={() => copy(st.code)}>Copy code</Btn>
              <Btn className="dark small" onClick={() => copy(link)}>Copy invite link</Btn>
            </div>
          </div>
        ) : (
          <div className="searching">
            <PawnLoader />
            <p>{left !== null ? `Starting in ${left}s — empty seats get bots` : "Starting…"}</p>
          </div>
        )}
        <div className="seats">
          <AnimatePresence>
            {st.players.map((p, i) => (
              <motion.div key={p.color + (p.empty ? "-e" : p.name)}
                className={`seat ${p.empty ? "empty" : ""} ${speaking?.has(p.color) ? "talking" : ""}`}
                style={{ "--c": HEX[p.color] }} layout
                initial={{ opacity: 0, x: -30 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 30 }}
                transition={{ delay: i * 0.05 }}>
                <Pawn color={p.color} />
                <span className="sname">
                  {p.empty ? "Waiting…" : p.name}
                  {p.bot && " 🤖"}
                  {st.you.includes(p.color) && <em> (you)</em>}
                  {st.teams && (() => {
                    const t = p.color === "red" || p.color === "yellow" ? 0 : 1;
                    return <small className={`team t${t}`}>Team {t ? "B" : "A"}</small>;
                  })()}
                </span>
                {st.host && st.mode !== "quick" && (p.empty
                  ? <button className="mini" onClick={() => onAddBot(p.color)}>+ Bot</button>
                  : !st.you.includes(p.color) && <button className="mini ghost" onClick={() => onRemove(p.color)}>✕</button>)}
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
        {voiceSlot}
        {st.mode === "online" && friendsSlot && (
          <details className="invite-box" open>
            <summary>Invite friends</summary>
            {friendsSlot}
          </details>
        )}
        {st.mode !== "quick" && (st.host ? (
          <Btn className="primary big" onClick={onStart} disabled={filled < 2 || (st.teams && filled < 4)}>
            Start Game ({filled}/{st.capacity})
          </Btn>
        ) : <p className="muted center">Waiting for the host to start…</p>)}
      </div>
    </motion.section>
  );
}
