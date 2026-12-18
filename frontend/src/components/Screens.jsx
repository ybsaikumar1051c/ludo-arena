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
import { GameIcon, GameSwitch } from "./GameSwitch.jsx";
import { GAMES, summary } from "../lib/games.js";
import { lazy, Suspense } from "react";
const FightLobby = lazy(() => import("./fight/FightSetup.jsx").then((m) => ({ default: m.FightLobby })));

export const screenAnim = {
  initial: { opacity: 0, y: 24 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: 0.32, ease: [0.2, 0.8, 0.2, 1] },
};

export function Btn({ children, className = "", ...rest }) {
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

/** Same four ways to play, dressed for the other two games. */
function GameMenu({ kind, online, onQuick, onPick, onExtra }) {
  const modes = [
    { id: "bots", title: "Computer", text: kind === "carrom" || kind === "morris" ? "Easy to hard" : "Play the bots", go: () => onPick("bots") },
    { id: "quick", title: "Online", text: "Quick match", go: onQuick, off: !online },
    { id: "online", title: "Friends", text: "Private room", go: () => onPick("online"), off: !online },
    kind === "fight" ? { id: "practice", title: "Training", text: "Practice moves", go: () => onPick("practice") }
      : { id: "local", title: "Pass & Play", text: "One device", go: () => onPick("local") },
  ];
  return (
    <>
      <nav className={`game-menu ${kind}`} aria-label="Game modes">
        {modes.map((m, i) => (
          <button key={`${kind}-${m.id}`} style={{ "--i": i }} disabled={m.off} onClick={() => { sound.click(); m.go(); }}>
            <span className="gm-art"><MenuArt kind={kind} n={i} /></span>
            <b>{m.title}</b><small>{m.text}</small>
          </button>
        ))}
      </nav>
      {kind === "fight" && <p className="muted mm-rules">Punch, kick, block and dodge in 3D. Fight the computer or a friend.</p>}
      {kind !== "morris" && kind !== "fight" && <button className="extra-btn" disabled={!online} onClick={() => { sound.click(); onExtra(); }}>
        <GameIcon kind={kind} /> {kind === "carrom" ? "Practice alone" : "Create and browse boards"}
      </button>}
      {kind === "morris" && <p className="muted mm-rules">Place your 3 pieces, then slide them along the lines. First to get 3 in a row wins.</p>}
    </>
  );
}

function MenuArt({ kind, n }) {
  if (kind === "fight") {
    const arts = [
      <g key="0"><circle cx="50" cy="34" r="14" fill="#f2c9a0" /><rect x="34" y="50" width="32" height="34" rx="10" fill="#e0263f" /><circle cx="28" cy="58" r="10" fill="#d61f2c" /><circle cx="72" cy="58" r="10" fill="#d61f2c" /></g>,
      <g key="1"><path d="M20 70l25-25M30 80l25-25M50 70l25-25" stroke="#ffd23f" strokeWidth="7" strokeLinecap="round" /><circle cx="78" cy="30" r="12" fill="#ffd23f" /></g>,
      <g key="2"><circle cx="34" cy="50" r="17" fill="#d61f2c" /><circle cx="66" cy="50" r="17" fill="#1f4fb8" /><path d="M46 30l8 40" stroke="#fff" strokeWidth="5" strokeLinecap="round" /></g>,
      <g key="3"><rect x="40" y="20" width="20" height="64" rx="10" fill="#c58a52" /><circle cx="50" cy="30" r="12" fill="#e2b27e" /><path d="M20 50h22M58 50h22" stroke="#fff" strokeWidth="5" strokeLinecap="round" strokeDasharray="4 7" /></g>,
    ];
    return <svg viewBox="0 0 100 100" aria-hidden>{arts[n]}</svg>;
  }
  if (kind === "morris") {
    const c = [["#ff3d52", "#ff3d52", "#ff3d52"], ["#ffbf1f", "#ff3d52", "#ffbf1f"], ["#ff3d52", "#ffbf1f", "#ff3d52"], ["#ffbf1f", "#ffbf1f", "#ffbf1f"]][n];
    const pts = [[[20, 20], [50, 50], [80, 80]], [[20, 50], [50, 50], [80, 50]], [[50, 20], [50, 50], [50, 80]], [[80, 20], [50, 50], [20, 80]]][n];
    return (
      <svg viewBox="0 0 100 100" aria-hidden>
        <path d="M20 20h60v60H20zM50 20v60M20 50h60M20 20l60 60M80 20 20 80" stroke="rgba(255,255,255,0.45)" strokeWidth="4" fill="none" strokeLinecap="round" />
        {pts.map(([x, y], i) => <g key={i}><circle cx={x} cy={y + 3} r="12" fill="rgba(0,0,0,0.3)" /><circle cx={x} cy={y} r="12" fill={c[i]} /><circle cx={x - 4} cy={y - 4} r="4" fill="rgba(255,255,255,0.5)" /></g>)}
      </svg>
    );
  }
  if (kind === "carrom") {
    const sets = [["#fff4dc", "#e0263f"], ["#fff4dc", "#221f27", "#e0263f"], ["#e0263f", "#fff4dc"], ["#221f27", "#fff4dc"]][n];
    return (
      <svg viewBox="0 0 100 100" aria-hidden>
        {sets.map((c, i) => [[62, 34], [30, 52], [66, 74]][i].concat(c)).map(([x, y, c]) => (
          <g key={`${x}${y}`}><circle cx={x} cy={y + 3} r="21" fill="rgba(0,0,0,0.25)" /><circle cx={x} cy={y} r="21" fill={c} />
            <circle cx={x} cy={y} r="14" fill="none" stroke={c === "#221f27" ? "#5b5664" : "rgba(0,0,0,0.18)"} strokeWidth="2.500" /><circle cx={x} cy={y} r="6" fill="none" stroke={c === "#221f27" ? "#5b5664" : "rgba(0,0,0,0.18)"} strokeWidth="2.500" /></g>
        ))}
      </svg>
    );
  }
  return n % 2 === 0 ? (
    <svg viewBox="0 0 100 100" aria-hidden fill="none" strokeLinecap="round">
      <path d="M78 22C46 18 40 40 60 50s14 34-30 30" stroke={["#ffd34d", "", "#8fe3b0"][n]} strokeWidth="15" />
      <path d="M78 22C46 18 40 40 60 50s14 34-30 30" stroke="rgba(0,0,0,0.22)" strokeWidth="5" strokeDasharray="1 12" />
      <circle cx="80" cy="22" r="11" fill={["#ffd34d", "", "#8fe3b0"][n]} /><circle cx="84" cy="18" r="3.500" fill="#fff" /><circle cx="85" cy="18" r="1.800" fill="#111" />
    </svg>
  ) : (
    <svg viewBox="0 0 100 100" aria-hidden><path d="M34 92 58 10M62 96 86 14M40 74l28 4M46 54l28 4M51 34l28 4" stroke={n === 1 ? "#ffd89a" : "#ffc2e6"} strokeWidth="8" strokeLinecap="round" fill="none" /></svg>
  );
}

const CONNECTION = { online: "Connected", connecting: "Connecting to the game server…", offline: "Connection lost. Trying again…" };

export function Home({ user, stats, requests, onLogout, onStyle, onFriends, onHistory, onPick, onQuick, onJoin, initialCode, status, kind, onKind, onExtra }) {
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
        <div className="play">
          <GameSwitch kind={kind} onChange={onKind} />
          {kind === "ludo" ? <ModeBoard online={online} onQuick={onQuick} onPick={onPick} />
            : <GameMenu key={kind} {...{ kind, online, onQuick, onPick, onExtra }} />}
        </div>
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

export function Toggle({ label, hint, value, onChange }) {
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

export function Lobby({ st, send, onStart, onAddBot, onRemove, onLeave, clockOffset, toast, friendsSlot, voiceSlot, speaking, chat, onSeat, onReady }) {
  const rules = summary(st.kind, st.config, st.teams);
  const me = st.players.find((p) => st.you.includes(p.color));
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
          <GameIcon kind={st.kind || "ludo"} />
          <h2>{st.mode === "quick" ? "Finding players…" : GAMES[st.kind]?.short || GAMES[st.kind]?.title || "Room"}</h2>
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
        {(rules.length > 0 || st.board) && (
          <div className="rule-tags" aria-label="Rules">
            {st.board && <span><b>{st.board.name}</b></span>}
            {rules.map((r) => <span key={r}>{r}</span>)}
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
                {!p.empty && !p.bot && p.ready && <span className="ready">Ready</span>}
                {p.empty && st.mode !== "quick" && <button className="mini ghost" onClick={() => onSeat(p.color)}>Sit here</button>}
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
        {st.kind === "fight" && st.mode !== "quick" && <Suspense fallback={null}><FightLobby st={st} send={send} /></Suspense>}
        {st.mode !== "quick" && st.kind !== "fight" && (st.host ? (
          <Btn className="primary big" onClick={onStart} disabled={filled < 2 || (st.teams && filled < 4)}>
            Start Game ({filled}/{st.capacity})
          </Btn>
        ) : (
          <>
            <Btn className={`${me?.ready ? "dark" : "primary"} big`} onClick={() => onReady(!me?.ready)}>{me?.ready ? "Not ready" : "I'm ready"}</Btn>
            <p className="muted center">Waiting for the host to start…</p>
          </>
        ))}
      </div>
    </motion.section>
  );
}
