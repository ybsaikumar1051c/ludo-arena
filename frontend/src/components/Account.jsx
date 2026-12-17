import { GameIcon, GameSwitch } from "./GameSwitch.jsx";
import { GAMES } from "../lib/games.js";
import { useCallback, useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { api } from "../lib/api.js";
import { HEX } from "../lib/board.js";
import { sound } from "../lib/sound.js";
import { Icon, Logo, Pawn } from "./Art.jsx";
import { screenAnim } from "./Screens.jsx";

export function AuthScreen({ onAuthed }) {
  const [tab, setTab] = useState("login");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setError("");
    if (tab === "register" && password !== confirm) return setError("Passwords don't match");
    setBusy(true);
    try {
      const res = await api(`/${tab}`, { method: "POST", body: { username, password } });
      sound.home();
      onAuthed(res);
    } catch (err) {
      sound.bad();
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <motion.section className="screen auth" {...screenAnim}>
      <Logo />
      <motion.form className="card" onSubmit={submit}>
        <h2 className="auth-title">{tab === "login" ? "Welcome back" : "Join the arena"}</h2>
        <div className="seg">
          {["login", "register"].map((t) => (
            <button type="button" key={t} className={tab === t ? "on" : ""} onClick={() => { setTab(t); setError(""); }}>
              {tab === t && <motion.span layoutId="authpill" className="pill" />}
              <span>{t === "login" ? "Log in" : "Sign up"}</span>
            </button>
          ))}
        </div>
        <label className="field">
          <span>Username</span>
          <input value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username"
            maxLength={16} placeholder="3-16 letters, numbers or _" autoFocus />
        </label>
        <label className="field">
          <span>Password</span>
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)}
            autoComplete={tab === "login" ? "current-password" : "new-password"} placeholder="At least 6 characters" />
        </label>
        <AnimatePresence initial={false}>
          {tab === "register" && (
            <motion.label className="field" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}>
              <span>Confirm password</span>
              <input type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" />
            </motion.label>
          )}
        </AnimatePresence>
        <AnimatePresence>
          {error && (
            <motion.p className="form-error" initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: [0, -8, 8, -4, 0] }} exit={{ opacity: 0 }}>
              {error}
            </motion.p>
          )}
        </AnimatePresence>
        <motion.button className="btn primary big" whileTap={{ scale: 0.95 }} disabled={busy || !username || !password}>
          {busy ? (tab === "login" ? "Logging in…" : "Creating account…") : tab === "login" ? "Log in" : "Create account"}
        </motion.button>
      </motion.form>
    </motion.section>
  );
}

const STATUS_LABEL = { online: "Online", lobby: "In a lobby", playing: "Playing", offline: "Offline" };

/** Friends list. In a lobby (`inviteCode` set) each online friend gets an Invite button. */
export function FriendsList({ data, onInvite, onJoin, onRemove, invited = {}, compact }) {
  if (!data) return <p className="muted center">Loading…</p>;
  if (!data.friends.length) return <p className="muted center small-note">No friends yet — add someone by username.</p>;
  return (
    <div className="friend-list">
      <AnimatePresence>
        {data.friends.map((f, i) => (
          <motion.div key={f.username} className={`friend ${f.status}`} layout
            initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, x: 30 }}
            transition={{ delay: i * 0.03 }}>
            <span className="favatar">{f.username[0].toUpperCase()}<i className={`presence ${f.status}`} /></span>
            <span className="fname">{f.username}<small>{STATUS_LABEL[f.status]}</small></span>
            {onInvite && f.status !== "offline" && (
              <button className="mini" disabled={invited[f.username]} onClick={() => onInvite(f.username)}>
                {invited[f.username] ? "Sent ✓" : "Invite"}
              </button>
            )}
            {onJoin && f.room && <button className="mini green" onClick={() => onJoin(f.room)}>Join</button>}
            {onRemove && !compact && (
              <button className="mini ghost" title="Remove friend" onClick={() => onRemove(f.username)}>✕</button>
            )}
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}

export function useFriends(toast) {
  const [data, setData] = useState(null);
  const refresh = useCallback(async () => {
    try { setData(await api("/friends")); } catch (e) { toast?.(e.message, "bad"); }
  }, [toast]);
  return { data, refresh };
}

export function FriendsScreen({ friends, onBack, onJoin, onPlayWithFriends, toast }) {
  const [name, setName] = useState("");
  const [suggest, setSuggest] = useState([]);
  const { data, refresh } = friends;

  useEffect(() => { refresh(); }, [refresh]);
  useEffect(() => {
    if (name.trim().length < 2) { setSuggest([]); return; }
    const t = setTimeout(async () => {
      try { setSuggest(await api(`/users/search?q=${encodeURIComponent(name.trim())}`)); } catch { /* ignore */ }
    }, 250);
    return () => clearTimeout(t);
  }, [name]);

  const act = async (path, body, okMsg) => {
    try {
      const res = await api(path, { method: "POST", body });
      if (okMsg) toast(typeof okMsg === "function" ? okMsg(res) : okMsg, "good");
      refresh();
      return true;
    } catch (e) {
      toast(e.message, "bad");
      return false;
    }
  };

  const add = async (username) => {
    if (await act("/friends/request", { username },
      (r) => (r.outcome === "accepted" ? `You and ${r.username} are now friends!` : `Request sent to ${r.username}`))) {
      setName(""); setSuggest([]);
    }
  };

  return (
    <motion.section className="screen setup" {...screenAnim}>
      <div className="card wide">
        <div className="card-head">
          <button className="back" onClick={onBack} aria-label="Back"><Icon name="back" /></button>
          <h2>Friends</h2>
        </div>
        <form className="join add-friend" onSubmit={(e) => { e.preventDefault(); if (name.trim()) add(name.trim()); }}>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Add by username" maxLength={16} />
          <motion.button whileTap={{ scale: 0.92 }} className="btn primary" disabled={!name.trim()}>Add</motion.button>
          <AnimatePresence>
            {suggest.length > 0 && (
              <motion.div className="suggest" initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
                {suggest.map((u) => (
                  <button type="button" key={u.username} onClick={() => add(u.username)}>
                    <b>{u.username}</b> <span>+ Add</span>
                  </button>
                ))}
              </motion.div>
            )}
          </AnimatePresence>
        </form>

        <AnimatePresence>
          {data?.incoming?.length > 0 && (
            <motion.div className="requests" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }}>
              <h3>Friend requests</h3>
              {data.incoming.map((r) => (
                <motion.div key={r.username} className="friend" layout initial={{ scale: 0.9 }} animate={{ scale: 1 }}>
                  <span className="favatar">{r.username[0].toUpperCase()}</span>
                  <span className="fname">{r.username}<small>wants to be friends</small></span>
                  <button className="mini green" onClick={() => act("/friends/respond", { username: r.username, accept: true }, `You and ${r.username} are now friends!`)}>Accept</button>
                  <button className="mini ghost" onClick={() => act("/friends/respond", { username: r.username, accept: false })}>Decline</button>
                </motion.div>
              ))}
            </motion.div>
          )}
        </AnimatePresence>

        <h3>Your friends</h3>
        <FriendsList data={data} onJoin={onJoin}
          onRemove={(u) => { if (confirm(`Remove ${u} from friends?`)) act("/friends/remove", { username: u }); }} />

        {data?.outgoing?.length > 0 && (
          <>
            <h3>Sent requests</h3>
            <div className="friend-list">
              {data.outgoing.map((r) => (
                <div key={r.username} className="friend pending">
                  <span className="favatar">{r.username[0].toUpperCase()}</span>
                  <span className="fname">{r.username}<small>waiting…</small></span>
                  <button className="mini ghost" onClick={() => act("/friends/remove", { username: r.username })}>Cancel</button>
                </div>
              ))}
            </div>
          </>
        )}
        <motion.button className="btn blue big" whileTap={{ scale: 0.95 }} onClick={onPlayWithFriends}>
          Create a game &amp; invite friends
        </motion.button>
      </div>
    </motion.section>
  );
}

const MODE_LABEL = { online: "Private room", quick: "Online", bots: "vs Computer", local: "Pass & Play" };

export function HistoryScreen({ onBack, kind: first = "ludo" }) {
  const [kind, setKind] = useState(first);
  const [data, setData] = useState(null);
  const [board, setBoard] = useState([]);
  useEffect(() => {
    let live = true;
    api(`/history?kind=${kind}`).catch(() => ({ stats: {}, games: [] })).then((d) => live && setData(d));
    api(`/leaderboard?kind=${kind}`).catch(() => []).then((d) => live && setBoard(d));
    return () => { live = false; };
  }, [kind]);
  const s = data?.stats || {};
  const rate = s.played ? Math.round((100 * s.wins) / s.played) : 0;
  return (
    <motion.section className="screen setup" {...screenAnim}>
      <div className="card wide">
        <div className="card-head">
          <button className="back" onClick={onBack} aria-label="Back"><Icon name="back" /></button>
          <h2>Stats &amp; history</h2>
        </div>
        <GameSwitch kind={kind} onChange={setKind} />
        <div className={`stat-grid ${kind === "ludo" ? "" : "three"}`}>
          {[["Games", s.played ?? "–"], ["Wins", s.wins ?? "–"], ["Win rate", `${rate}%`], ...(kind === "ludo" ? [["Captures", s.captures ?? "–"]] : [])].map(([k, v], i) => (
            <motion.div key={k} className="stat" initial={{ opacity: 0, scale: 0.6 }} animate={{ opacity: 1, scale: 1 }}
              transition={{ delay: i * 0.07, type: "spring", stiffness: 300, damping: 18 }}>
              <b>{v}</b><small>{k}</small>
            </motion.div>
          ))}
        </div>
        <h3>Recent games</h3>
        {data && !data.games.length && <p className="muted center small-note">No finished games yet.</p>}
        <div className="history">
          {data?.games.map((g, i) => (
            <motion.div key={g.id} className={`hgame ${g.won ? "won" : "lost"}`}
              initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: Math.min(i, 10) * 0.04 }}>
              <div className="hhead">
                <span className={`result ${g.won ? "won" : "lost"}`}>{g.won ? "WIN" : g.left ? "LEFT" : g.teams ? "LOSS" : `#${g.rank}`}</span>
                <span>{MODE_LABEL[g.mode] || g.mode}{g.teams ? " · Teams" : ""}</span>
                <small>{new Date(g.finished_at).toLocaleString()}</small>
              </div>
              <div className="hplayers">
                {g.players.map((p) => (
                  <span key={p.color} style={{ "--c": HEX[p.color] }} className={p.won ? "w" : ""}>
                    <i />{p.name}{p.is_bot ? " 🤖" : ""}{p.left_game ? " (left)" : ""}
                  </span>
                ))}
              </div>
            </motion.div>
          ))}
        </div>
        {board.length > 0 && (
          <>
            <h3>Leaderboard</h3>
            <ol className="leaders">
              {board.map((r, i) => (
                <li key={r.username}><span>{["🥇", "🥈", "🥉"][i] || i + 1}</span><b>{r.username}</b><small>{r.wins} wins / {r.played}</small></li>
              ))}
            </ol>
          </>
        )}
      </div>
    </motion.section>
  );
}

export function InviteModal({ invite, onAccept, onDecline }) {
  return (
    <AnimatePresence>
      {invite && (
        <motion.div className="overlay" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <motion.div className="card invite" initial={{ scale: 0.5, y: 60 }} animate={{ scale: 1, y: 0 }} exit={{ scale: 0.7, opacity: 0 }}
            transition={{ type: "spring", stiffness: 260, damping: 16 }}>
            <div className="invite-icon">{invite.kind && invite.kind !== "ludo" ? <GameIcon kind={invite.kind} /> : <><Pawn color="red" /><Pawn color="green" /></>}</div>
            <h2>{invite.from} invited you!</h2>
            <p className="muted">{GAMES[invite.kind]?.title || "Ludo"}, {invite.players} players{invite.teams ? " · Teams" : ""}</p>
            <div className="row">
              <motion.button className="btn green" whileTap={{ scale: 0.94 }} onClick={onAccept}>Join game</motion.button>
              <motion.button className="btn dark" whileTap={{ scale: 0.94 }} onClick={onDecline}>Not now</motion.button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
