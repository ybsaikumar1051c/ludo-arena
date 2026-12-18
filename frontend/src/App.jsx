import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { AuthScreen, FriendsList, FriendsScreen, HistoryScreen, InviteModal, useFriends } from "./components/Account.jsx";
import GameScreen from "./components/GameScreen.jsx";
import { fightBus } from "./lib/fightBus.js";
import { savedPick } from "./lib/fightData.js";
const FightScreen = lazy(() => import("./components/fight/FightScreen.jsx"));
const FightSetup = lazy(() => import("./components/fight/FightSetup.jsx"));
import { Home, Lobby, Setup } from "./components/Screens.jsx";
import { CarromSetup, MorrisSetup, SnakesSetup } from "./components/GameSetup.jsx";
import { saveGame, savedGame } from "./lib/games.js";
import VoiceBar from "./components/VoiceBar.jsx";
import { api, auth } from "./lib/api.js";
import { Net, saveSession, savedSession } from "./lib/net.js";
import ConfirmModal from "./components/ConfirmModal.jsx";
import { ArtDefs } from "./components/Art.jsx";
import Backdrop from "./components/Backdrop.jsx";
import { LoadingScreen, ServerStarting } from "./components/Loading.jsx";
import Splash, { shouldPlayIntro } from "./components/Splash.jsx";
import StylePicker from "./components/StylePicker.jsx";
import ChatPanel from "./components/ChatPanel.jsx";
import { REACTIONS } from "./lib/reactions.js";
import { getPrefs, setPrefs } from "./lib/styles.js";
import { sound } from "./lib/sound.js";
import { useGameView } from "./lib/useGameView.js";
import { useServer } from "./lib/useServer.js";
import { VoiceChat } from "./lib/voice.js";

const BoardLibrary = lazy(() => import("./components/BoardLibrary.jsx"));
const BoardCreator = lazy(() => import("./components/BoardCreator.jsx"));

const NO_VOICE = { active: false, muted: false, deafened: false, speaking: {}, connected: [] };

export default function App() {
  const [user, setUser] = useState(null);
  const [checking, setChecking] = useState(!!auth.token);
  const [stats, setStats] = useState(null);
  const [status, setStatus] = useState("connecting");
  const [screen, setScreen] = useState("home");
  const [mode, setMode] = useState("bots");
  const [toasts, setToasts] = useState([]);
  const [bubbles, setBubbles] = useState({});
  const [reactions, setReactions] = useState({});          // color -> floating reaction
  const [styleOpen, setStyleOpen] = useState(false);
  const [chat, setChat] = useState({ messages: [], unread: 0, open: false });   // room group chat
  const [clockOffset, setClockOffset] = useState(0);
  const [invite, setInvite] = useState(null);
  const [confirm, setConfirm] = useState(null);           // leave-confirmation popup
  const [resuming, setResuming] = useState(() => !!savedSession());   // page reloaded mid-game
  const [invited, setInvited] = useState({});
  const [voice, setVoice] = useState(NO_VOICE);
  const [intro, setIntro] = useState(() => !savedSession() && shouldPlayIntro());   // not when rejoining a game
  const server = useServer();
  const net = useRef(null);
  const voiceRef = useRef(null);
  const iceRef = useRef([]);
  const leaving = useRef(false);             // "leave" sent, not answered yet
  const initialCode = new URLSearchParams(location.search).get("room") || "";
  const boardCode = useRef(new URLSearchParams(location.search).get("board") || "");   // a shared snakes board
  const [kind, setKindState] = useState(() => (boardCode.current ? "snakes" : savedGame()));
  const [board, setBoard] = useState(null);                // custom snakes board to play on
  const [editing, setEditing] = useState(null);            // board open in the creator
  const setKind = (k) => { setKindState(k); saveGame(k); };

  const toast = useCallback((text, kind = "info") => {
    const id = Math.random();
    setToasts((t) => [...t.slice(-2), { id, text, kind }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 2800);
  }, []);

  const friends = useFriends(toast);
  const { view, push, reset, finished } = useGameView({ onToast: toast });
  const send = useCallback((m) => net.current?.send(m), []);

  // ---------------------------------------------------------------- account
  useEffect(() => {
    if (!auth.token || !server.ready) return undefined;
    let stop = false, timer;
    const check = () => api("/me")
      .then((r) => { setUser(r.user); setStats(r.stats); setChecking(false); if (r.user.prefs) setPrefs(r.user.prefs); })
      .catch((e) => {
        if (stop) return;
        if (e.status === 401) { auth.token = null; setChecking(false); return; }
        // server unreachable again: keep the login, retry
        timer = setTimeout(check, 3000);
      });
    check();
    return () => { stop = true; clearTimeout(timer); };
  }, [server.ready]);

  const refreshStats = useCallback(() => {
    api("/me").then((r) => setStats(r.stats)).catch(() => {});
  }, []);

  const stopVoice = useCallback((notify = true) => {
    voiceRef.current?.stop(notify);
    voiceRef.current = null;
    setVoice(NO_VOICE);
  }, []);

  const goHome = useCallback(() => {
    stopVoice(false);
    setChat({ messages: [], unread: 0, open: false });
    saveSession(null);
    reset();
    setInvited({});
    setScreen("home");
    history.replaceState(null, "", "/");
    refreshStats();
  }, [reset, stopVoice, refreshStats]);

  const logout = async () => {
    try { await api("/logout", { method: "POST" }); } catch { /* ignore */ }
    send({ type: "leave" });
    goHome();
    auth.token = null;
    setUser(null);
  };

  const showBubble = (color, text) => {
    const id = Math.random();
    setBubbles((b) => ({ ...b, [color]: { id, text } }));
    setTimeout(() => setBubbles((b) => (b[color]?.id === id ? { ...b, [color]: null } : b)), 3000);
  };

  // ---------------------------------------------------------------- socket
  const onMessage = useCallback((m) => {
    switch (m.type) {
      case "authed":
        iceRef.current = m.ice_servers || [];
        if (m.user?.prefs) setPrefs(m.user.prefs);
        friends.refresh();
        break;
      case "auth_failed":
        auth.token = null;
        setUser(null);
        setResuming(false);
        break;
      case "joined":
        leaving.current = false;
        saveSession({ code: m.code, session: m.session });
        break;
      case "fs":
        if (!leaving.current) fightBus.emit(m);
        break;
      case "state":
        if (leaving.current) break;                        // sent before the server saw us leave
        setClockOffset(m.server_time - Date.now());
        push(m);
        setScreen(m.status === "lobby" ? "lobby" : "game");
        setResuming(false);
        voiceRef.current?.sync(m.voice || [], m.me_peer);
        break;
      case "rtc":
        voiceRef.current?.signal(m.from, m.data);
        break;
      case "prefs":
        setPrefs(m.prefs);
        break;
      case "react": {
        const key = Math.random();
        sound.react(REACTIONS[m.id]?.sfx);
        setReactions((r) => ({ ...r, [m.color]: { key, rid: m.id } }));
        setTimeout(() => setReactions((r) => (r[m.color]?.key === key ? { ...r, [m.color]: null } : r)), 2600);
        break;
      }
      case "chat":
        sound.react("pop");
        showBubble(m.color, m.text);
        break;
      case "chat_history":
        setChat((c) => ({ ...c, messages: m.messages || [], unread: 0 }));
        break;
      case "message": {
        const mine = view.st?.you?.includes(m.color);
        setChat((c) => ({
          ...c,
          messages: [...c.messages, m].slice(-100),
          unread: c.open || mine ? c.unread : c.unread + 1,
        }));
        if (!mine) {
          sound.react("pop");
          showBubble(m.color, m.text.length > 34 ? `${m.text.slice(0, 32)}…` : m.text);
        }
        break;
      }
      case "invite":
        sound.six();
        setInvite(m);
        break;
      case "friends_changed":
        if (m.message) { sound.turn(); toast(m.message, "good"); }
        friends.refresh();
        break;
      case "stats_changed":
        refreshStats();
        break;
      case "info":
        toast(m.message, "info");
        break;
      case "error":
        sound.bad();
        toast(m.message, "bad");
        if (m.fatal) goHome();
        break;
      case "expired":
        saveSession(null);
        if (view.st) {                          // server restarted: the room we were in is gone
          toast("The game server restarted, so that game has ended", "warn");
          goHome();
        } else if (resumingRef.current) toast("That game has ended", "info");
        setResuming(false);
        break;
      case "kicked":
        toast("You were removed from the room", "bad");
        goHome();
        break;
      case "left":
        if (leaving.current) leaving.current = false;      // we are home already, maybe on the next screen
        else goHome();
        break;
      default:
    }
  }, [friends, goHome, push, refreshStats, toast]);

  const resumingRef = useRef(resuming);
  resumingRef.current = resuming;

  const onMessageRef = useRef(onMessage);
  onMessageRef.current = onMessage;
  useEffect(() => {
    if (!user) return undefined;
    net.current = new Net((m) => onMessageRef.current(m), setStatus);
    return () => { net.current.close(); net.current = null; };
  }, [user]);

  useEffect(() => { if (user && boardCode.current && !savedSession()) setScreen("boards"); }, [user]);

  // friends' online status refreshes every 20s while on screens that show it
  useEffect(() => {
    if (!user || !["home", "friends", "lobby"].includes(screen)) return undefined;
    const id = setInterval(friends.refresh, 20000);
    return () => clearInterval(id);
  }, [user, screen, friends.refresh]);

  // ------------------------------------------------------------------ voice
  const joining = useRef(false);
  const joinVoice = async () => {
    if (joining.current || voiceRef.current) return;         // a double tap must not open two microphones
    joining.current = true;
    const room = view.st?.code;
    const nameOf = (peer) => rosterRef.current.find((r) => r.peer === peer)?.name || "another player";
    try {
      // fresh relay (TURN) credentials each time: they are short-lived
      try { iceRef.current = (await api("/ice")).ice_servers || iceRef.current; } catch { /* keep the ones from login */ }
      const vc = new VoiceChat({
        send, iceServers: iceRef.current, onChange: setVoice,
        onTrouble: (peer) => toast(`Can't connect voice with ${nameOf(peer)}. A network is blocking it. Still trying…`, "warn"),
      });
      await vc.start(false);
      if (!room || roomRef.current !== room) { vc.stop(false); return; }      // left while the permission popup was open
      voiceRef.current = vc;
      vc.sync(rosterRef.current, mePeerRef.current);
      toast("Voice on — you can talk now", "good");
    } catch (e) {
      const why = {
        NotAllowedError: "Microphone is blocked. Allow it in your browser's site settings, then try again.",
        NotFoundError: "No microphone found on this device",
        NotReadableError: "Another app is using the microphone",
      };
      toast(why[e.name] || e.message, "bad");
    } finally {
      joining.current = false;
    }
  };

  const st = view.st;
  const roster = st?.voice || [];
  // latest values for code that finishes after an await
  const rosterRef = useRef(roster), roomRef = useRef(null), mePeerRef = useRef(null);
  rosterRef.current = roster;
  roomRef.current = st?.code ?? null;
  mePeerRef.current = st?.me_peer;
  const speaking = useMemo(() => {
    const set = new Set();
    for (const r of roster) {
      const talking = r.peer === st?.me_peer ? voice.speaking.me : voice.speaking[r.peer];
      if (talking && !r.muted) r.colors.forEach((c) => set.add(c));
    }
    return set;
  }, [roster, st?.me_peer, voice.speaking]);
  const voiceMembers = useMemo(() => {
    const map = new Map();
    for (const r of roster) r.colors.forEach((c) => map.set(c, r));
    return map;
  }, [roster]);

  const voiceSlot = st && st.mode !== "local" && st.mode !== "bots" && st.mode !== "practice" ? (
    <VoiceBar voice={voice} roster={roster} mePeer={st.me_peer} onJoin={joinVoice}
      onLeave={() => stopVoice(true)}
      onMute={() => voiceRef.current?.setMuted(!voice.muted)}
      onDeafen={() => voiceRef.current?.setDeafened(!voice.deafened)} />
  ) : null;

  const roomChat = st && (st.mode === "online" || st.mode === "quick") ? {
    unread: chat.unread,
    open: chat.open,
    toggle: () => setChat((c) => ({ ...c, open: !c.open, unread: 0 })),
  } : null;

  const leave = () => {
    setConfirm(null);
    leaving.current = true;
    send({ type: "leave" });
    goHome();
  };

  /** Ask before leaving. Leaving a running game forfeits it. */
  const requestLeave = () => {
    if (!st) return goHome();
    if (st.status === "finished" || st.mode === "practice") return leave();
    const others = st.players.filter((p) => !p.empty && !p.bot && !p.left && !st.you.includes(p.color));
    let title = "Leave this room?";
    let text = "You will give up your seat.";
    if (st.status === "playing") {
      if (st.mode === "local" || st.mode === "bots") {
        title = "Quit this game?";
        text = "The game will end and won't be saved.";
      } else if (st.game?.knocked?.some((c) => st.you.includes(c))) {
        title = "Stop watching?";
        text = "You are already out of this match.";
      } else if (st.teams) {
        title = "Leave and forfeit?";
        text = "Your team will lose this game.";
      } else {
        title = "Leave and forfeit?";
        text = others.length === 1
          ? `You will lose and ${others[0].name} wins automatically.`
          : "You will lose this game and drop out. The others keep playing.";
      }
    }
    setConfirm({ title, text });
  };

  const sendInvite = (username) => {
    send({ type: "invite", username });
    setInvited((x) => ({ ...x, [username]: true }));
    setTimeout(() => setInvited((x) => ({ ...x, [username]: false })), 15000);
  };

  const joinRoom = (code) => send({ type: "join", code });

  useEffect(() => {
    if (!resuming) return undefined;
    const t = setTimeout(() => setResuming(false), 8000);
    return () => clearTimeout(t);
  }, [resuming]);

  // ------------------------------------------------------------------ render
  const introLayer = intro && <Splash key="intro" onDone={() => setIntro(false)} />;
  if (!server.ready || checking) return (
    <div className="app"><ArtDefs /><Backdrop key="bg" active />
      {!server.ready && server.starting && <ServerStarting seconds={server.seconds} offline={server.offline} />}
      {introLayer}
    </div>
  );

  return (
    <div className="app">
      <ArtDefs />
      <Backdrop key="bg" active={screen !== "game"} />
      <>
        {!user && (
          <AuthScreen key="auth" onAuthed={({ user: u, token }) => { auth.token = token; setUser(u); if (u.prefs) setPrefs(u.prefs); refreshStats(); }} />
        )}
        {user && resuming && screen === "home" && (
          <LoadingScreen title="Returning to your game" text="Your seat is saved. One moment." />
        )}
        {user && !resuming && screen === "home" && (
          <Home key="home" user={user} stats={stats} status={status} initialCode={initialCode}
            requests={friends.data?.incoming?.length || 0}
            onLogout={logout} onStyle={() => setStyleOpen(true)} onFriends={() => setScreen("friends")} onHistory={() => setScreen("history")}
            onPick={(m) => { setMode(m); setScreen("setup"); }}
            kind={kind} onKind={setKind}
            onExtra={() => (kind === "carrom" ? send({ type: "create", kind, mode: "practice" }) : setScreen("boards"))}
            onQuick={() => send({ type: "quick", kind, ...(kind === "fight" ? { pick: savedPick() } : {}) })}
            onJoin={joinRoom} />
        )}
        {user && screen === "friends" && (
          <FriendsScreen key="friends" friends={friends} toast={toast} onBack={() => setScreen("home")}
            onJoin={joinRoom} onPlayWithFriends={() => { setMode("online"); setScreen("setup"); }} />
        )}
        {user && screen === "history" && <HistoryScreen key="history" kind={kind} onBack={() => setScreen("home")} />}
        {user && screen === "setup" && (() => {
          const common = { mode, onBack: () => setScreen("home"), onCreate: (opts) => send({ type: "create", kind, mode, ...opts }) };
          if (kind === "carrom") return <CarromSetup key="setup-c" {...common} />;
          if (kind === "morris") return <MorrisSetup key="setup-m" {...common} />;
          if (kind === "fight") return <Suspense key="setup-f" fallback={null}><FightSetup {...common} /></Suspense>;
          if (kind === "snakes") return <SnakesSetup key="setup-s" {...common} board={board} onLibrary={() => setScreen("boards")} onClassic={() => setBoard(null)} />;
          return <Setup key="setup" {...common} />;
        })()}
        {user && (screen === "boards" || screen === "creator") && (
          <Suspense fallback={<LoadingScreen title="Opening boards" text="One moment." />}>
            {screen === "boards" ? (
              <BoardLibrary initialCode={boardCode.current} toast={toast}
                onBack={() => { boardCode.current = ""; history.replaceState(null, "", "/"); setScreen("home"); }}
                onPlay={(b) => { boardCode.current = ""; history.replaceState(null, "", "/"); setKind("snakes"); setBoard(b); setScreen("setup"); }}
                onCreate={() => { setEditing(null); setScreen("creator"); }}
                onEdit={(b) => { setEditing(b); setScreen("creator"); }} />
            ) : (
              <BoardCreator initial={editing} toast={toast} onBack={() => setScreen("boards")}
                onPlay={(b) => { setKind("snakes"); setBoard(b); setScreen("setup"); }} onSaved={setEditing} />
            )}
          </Suspense>
        )}
        {user && screen === "lobby" && st && (
          <Lobby key="lobby" st={st} send={send} clockOffset={clockOffset} toast={toast} speaking={speaking}
            voiceSlot={voiceSlot}
            friendsSlot={<FriendsList data={friends.data} onInvite={sendInvite} invited={invited} compact />}
            onStart={() => send({ type: "start" })}
            onSeat={(color) => send({ type: "seat", color })} onReady={(on) => send({ type: "ready", on })}
            onAddBot={(color) => send({ type: "add_bot", color })}
            onRemove={(color) => send({ type: "remove_seat", color })}
            onLeave={requestLeave} chat={roomChat} />
        )}
        {user && screen === "game" && st?.game && st.kind === "fight" && (
          <Suspense key="fight" fallback={null}><FightScreen st={st} send={send} onLeave={requestLeave} chat={roomChat} /></Suspense>
        )}
        {user && screen === "game" && st?.game && st.kind !== "fight" && (
          <GameScreen key="game" view={view} onBoardDone={finished} send={send} onLeave={requestLeave}
            clockOffset={clockOffset} bubbles={bubbles} reactions={reactions} onStyle={() => setStyleOpen(true)}
            chat={roomChat}
            voiceSlot={voiceSlot && <VoiceBar compact voice={voice} roster={roster} mePeer={st.me_peer} onJoin={joinVoice}
              onLeave={() => stopVoice(true)} onMute={() => voiceRef.current?.setMuted(!voice.muted)}
              onDeafen={() => voiceRef.current?.setDeafened(!voice.deafened)} />}
            speaking={speaking} voiceMembers={voiceMembers} />
        )}
      </>

      {roomChat && (screen === "lobby" || screen === "game") && (
        <ChatPanel open={chat.open} onClose={() => setChat((c) => ({ ...c, open: false }))}
          messages={chat.messages} mine={st.you}
          players={st.players.filter((p) => !p.empty && !p.bot && !p.left)}
          onSend={(text) => send({ type: "message", text })} />
      )}

      <StylePicker open={styleOpen} kind={st?.kind || kind} onClose={() => setStyleOpen(false)}
        onChange={(patch) => { sound.click(); setPrefs(patch); send({ type: "style", ...getPrefs() }); }} />

      <ConfirmModal open={!!confirm} title={confirm?.title} text={confirm?.text}
        confirmLabel="Leave" onConfirm={leave} onCancel={() => setConfirm(null)} />

      <InviteModal invite={invite}
        onAccept={() => { joinRoom(invite.code); setInvite(null); }}
        onDecline={() => { send({ type: "decline_invite", from: invite.from }); setInvite(null); }} />

      <div className="toasts">
        <AnimatePresence>
          {toasts.map((t) => (
            <motion.div key={t.id} className={`toast ${t.kind}`} layout
              initial={{ opacity: 0, y: -30, scale: 0.8 }} animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, scale: 0.8 }}>
              {t.text}
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
      {user && status !== "online" && screen !== "home" && (
        <div className="reconnect" role="status">Connection lost. Reconnecting to the game server…</div>
      )}
      {introLayer}
    </div>
  );
}
