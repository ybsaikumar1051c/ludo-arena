import { koPoints } from "../lib/games.js";
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Fragment, lazy, Suspense } from "react";
import { COLORS, HEX, QUAD_INDEX } from "../lib/board.js";
import { sound } from "../lib/sound.js";
import { keepAwake } from "../lib/wakeLock.js";
import { Icon, Pawn } from "./Art.jsx";
import Board from "./Board.jsx";
import { Fx, reducedMotion } from "../lib/fx.js";
import PlayerPanel from "./PlayerPanel.jsx";
import { screenAnim } from "./Screens.jsx";
import { COOLDOWN_MS, QUICK_MESSAGES, REACTION_GROUPS, SUGGEST } from "../lib/reactions.js";
import { ChatButton } from "./ChatPanel.jsx";
import { Portal, useAnchor } from "./Overlay.jsx";
import { BoardResult, CarromBar, CarromSheet, Clock, RoundBanner } from "./CarromScore.jsx";
import { GameIcon } from "./GameSwitch.jsx";

// loaded only when that game is played
const CarromBoard = lazy(() => import("./CarromBoard.jsx"));
const MorrisBoard = lazy(() => import("./MorrisBoard.jsx"));
const PoolBoard = lazy(() => import("./PoolBoard.jsx"));
const BattleshipBoard = lazy(() => import("./BattleshipBoard.jsx"));
const ChessBoard = lazy(() => import("./ChessBoard.jsx"));
const SnakesBoard = lazy(() => import("./SnakesBoard.jsx").then(({ default: Inner, boardAspect }) => ({
  // boards aren't always square, and must never be taller than the space for them
  default: (props) => <div style={{ width: `min(100%, calc(var(--board) * ${boardAspect(props.board)}))`, margin: "0 auto" }}><Inner {...props} /></div>,
})));

const LAYOUTS = [["full", "Full board"], ["aim", "Aim"], ["power", "Power"], ["queen", "Queen cover"], ["rebound", "Rebounds"]];

/** ⚙️ menu: sound on/off and dice & theme (keeps the top bar short on phones). */
function SettingsMenu({ onStyle }) {
  const [open, setOpen] = useState(false);
  const [muted, setMuted] = useState(sound.muted);
  const [ref, pos] = useAnchor(open, 210);
  return (
    <>
      <motion.button ref={ref} className={`icon ${open ? "open" : ""}`} whileTap={{ scale: 0.88 }}
        onClick={() => setOpen((o) => !o)} title="Settings" aria-label="Settings" aria-expanded={open}>
        <Icon name="gear" />{muted && <span className="icon-dot" />}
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
                  <span><Icon name="palette" /></span> Dice &amp; theme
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

/** Fireworks and confetti behind the result card. Winners get the long show. */
function Celebration({ colors, big }) {
  const canvas = useRef(null);
  useEffect(() => {
    if (reducedMotion()) return undefined;
    const fx = new Fx(canvas.current, { pool: 640 });
    const onResize = () => fx.resize();
    window.addEventListener("resize", onResize);
    const shells = big ? 14 : 4;
    const unit = Math.max(14, Math.min(fx.w, fx.h) / 26);
    for (let i = 0; i < shells; i++) {
      fx.later(150 + i * 480, () => fx.firework(fx.w * (0.12 + Math.random() * 0.76), fx.h * (0.1 + Math.random() * 0.4), colors, unit));
    }
    if (big) for (let i = 0; i < 4; i++) fx.later(i * 1600, () => fx.confetti(colors, 60));
    return () => { window.removeEventListener("resize", onResize); fx.destroy(); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return <canvas ref={canvas} className="celebration" aria-hidden />;
}

function Results({ st, onRematch, onHome }) {
  const g = st.game;
  const byColor = Object.fromEntries(st.players.map((p) => [p.color, p]));
  const mine = st.you;
  let title;
  let happy = st.mode === "local";
  let list = [];
  if (st.teams) {
    const won = mine.some((c) => byColor[c].team === g.winner_team);
    happy ||= won;
    title = st.mode === "local" ? `Team ${g.winner_team ? "B" : "A"} wins!` : won ? "Your team wins!" : "Your team lost";
    list = st.players.filter((p) => p.team === g.winner_team).map((p) => p.color);
  } else {
    const first = g.ranks[0];
    happy ||= mine.includes(first);
    title = g.draw ? "It's a draw!" : st.mode !== "local" && mine.includes(first) ? "You win!" : `${byColor[first]?.name} wins!`;
  }
  const quitter = g.last?.type === "forfeit" ? byColor[g.last.color] : null;
  const stillHere = st.players.filter((p) => !p.empty && !p.left).length;
  const priv = st.mode === "online";              // with friends: starts when everyone still here agrees
  const others = st.players.filter((p) => !p.empty && !p.left && !p.bot && p.connected && !mine.includes(p.color));
  const asked = priv && st.players.some((p) => p.again && mine.includes(p.color));
  const wants = others.filter((p) => p.again).map((p) => p.name);
  const waiting = others.filter((p) => !p.again).map((p) => p.name);
  const canRematch = stillHere >= 2 && (!st.teams || stillHere === 4);
  const order = st.teams ? [...list, ...st.players.filter((p) => !list.includes(p.color)).map((p) => p.color)] : g.ranks;
  return (
    <motion.div className="overlay" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <Celebration colors={[...COLORS.map((c) => HEX[c]), "#ffd34d"]} big={happy} />
      <motion.div className="card results" initial={{ scale: 0.4, y: 80 }} animate={{ scale: 1, y: 0 }}
        transition={{ type: "spring", stiffness: 220, damping: 14 }}>
        <div className="trophy">
          <span className="rays" />
          {(st.teams ? list : order.slice(0, 1)).map((c) => <Pawn key={c} color={c} crown />)}
        </div>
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
              {st.kind === "carrom" && <span className="pts">{byColor[c]?.score} {g.config.match === "knockout" && !koPoints(g.config) ? "coins" : "pts"}</span>}
              {(st.kind === "morris" || st.kind === "pool" || st.kind === "battleship" || st.kind === "chess") && <span className="pts">{g.wins?.[c] ?? 0} won</span>}
              {st.kind === "snakes" && <span className="pts">{g.config.best_of > 1 ? `${g.wins[c]} won` : (g.pieces?.[c] || [byColor[c]?.score]).every((n) => n === g.goal) ? "Finished"
                : g.pieces?.[c]?.length > 1 ? `${g.pieces[c].filter((n) => n === g.goal).length}/${g.pieces[c].length} home` : `Square ${byColor[c]?.score}`}</span>}
            </motion.li>
          ))}
        </ol>
        {priv && <p className="again" aria-live="polite">{!canRematch ? "Not enough players left for a rematch." : asked ? `Waiting for ${waiting.join(" and ")} to accept` : wants.length ? `${wants.join(" and ")} ${wants.length > 1 ? "want" : "wants"} a rematch!` : ""}</p>}
        <div className="row">
          {(priv || st.host) && canRematch && (
            <motion.button className="btn primary" whileTap={{ scale: 0.94 }} onClick={onRematch} disabled={asked}>{!priv ? "Play again" : asked ? "Waiting…" : "Rematch"}</motion.button>
          )}
          <motion.button className="btn dark" whileTap={{ scale: 0.94 }} onClick={onHome}>Home</motion.button>
        </div>
      </motion.div>
    </motion.div>
  );
}

const bySlotName = (st, color) => st.players.find((p) => p.color === color)?.name || color;

export default function GameScreen({ view, send, onLeave, clockOffset, bubbles, reactions, voiceSlot, speaking, voiceMembers, onStyle, chat, onBoardDone }) {
  useEffect(keepAwake, []);
  const st = view.st;
  const g = st.game;
  const rotation = st.mode !== "local" && st.you.length ? QUAD_INDEX[st.you[0]] : 0;
  const myTurn = g && !g.over && st.you.includes(g.turn) && !view.busy;
  const canRoll = myTurn && g.phase === "roll";
  const canMove = myTurn && g.phase === "move";
  const kind = st.kind || "ludo";
  const canShoot = myTurn && g.phase === "aim";
  const [sheet, setSheet] = useState(false);
  const roll = () => canRoll && send({ type: "roll" });

  useEffect(() => {
    const onKey = (e) => {
      if (e.target.closest?.("input, textarea, select, button")) return;      // typing a chat message, not rolling
      if (e.code === "Space" && canRoll) { e.preventDefault(); roll(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  useEffect(() => { if ((canRoll || canShoot) && st.mode !== "local" && st.mode !== "practice") sound.turn(); }, [canRoll, canShoot, st.mode]);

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
    const what = kind === "snakes" ? `tap a pawn to move ${g.dice}` : "pick a token";
    if (myTurn) hint = g.phase === "roll" ? "Your turn — roll the dice!" : kind === "snakes" ? `You rolled ${g.dice}: tap a pawn to move` : "Pick a token to move";
    if (st.mode === "local" && myTurn) hint = `${turnName}: ${g.phase === "roll" ? "roll the dice" : what}`;
    if (!myTurn) hint = `${turnName} is playing…`;
    if (st.teams && g.mover && g.mover !== g.turn && myTurn) hint = "You're home — moving your partner's tokens!";
  }

  // carrom says everything in one line right under the board
  let note = "";
  if (kind === "carrom" && g && !g.practice && !g.over) {
    const turnName = st.players.find((p) => p.color === g.turn)?.name;
    const own = g.config.ownership === "traditional" && g.owners[g.sides.findIndex((x) => x.includes(g.turn))];
    if (myTurn) {
      const what = g.queen_by === g.turn ? "cover the queen!" : own ? `pocket the ${own} coins` : "pocket any coin";
      if (st.mode === "local" || g.queen_by === g.turn) note = `${st.mode === "local" ? turnName : "Your turn"}: ${what}`;
    } else if (g.knocked?.some((c) => st.you.includes(c))) note = `You are out of coins, keep watching. ${turnName} plays.`;
  }

  return (
    <motion.section className="screen game" {...screenAnim}>
      <header className="topbar">
        <button className="icon" onClick={onLeave} title="Leave" aria-label="Leave"><Icon name="close" /></button>
        <div className="room-tag">
          {kind !== "ludo" && <GameIcon kind={kind} />}
          {st.mode === "online" || st.mode === "quick" ? <>Room <b>{st.code}</b></> : st.mode === "bots" ? "vs Computer" : st.mode === "practice" ? "Practice" : "Pass & Play"}
          {st.teams && <span className="tag">Teams</span>}
        </div>
        {voiceSlot}
        {st.mode !== "local" && st.mode !== "practice" && <Reactions send={send} view={view} />}
        {chat && <ChatButton unread={chat.unread} open={chat.open} onClick={chat.toggle} />}
        <SettingsMenu onStyle={onStyle} />
      </header>

      <div className={`table ${kind}-table`}>
        {kind !== "carrom" ? <div className="panel-row top">{panel(1)}{panel(2)}</div> : !g?.practice && (
          <div className={`panel-row top all n${st.players.length}`}>{[0, 1, 2, 3].filter((s) => bySlot[s] && !bySlot[s].empty).map((s) => <Fragment key={s}>{panel(s)}</Fragment>)}</div>
        )}
        <motion.div className={`board-frame ${kind}`} initial={{ scale: 0.8, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }} transition={{ type: "spring", stiffness: 190, damping: 18 }}>
          {kind === "ludo" && (
            <Board view={view} rotation={rotation} canMove={canMove}
              onMove={(idx) => send({ type: "move", token: idx })} />
          )}
          <Suspense fallback={<div className="board-wait" style={{ aspectRatio: 1 }} />}>
            {kind === "carrom" && g && (
              <CarromBoard game={g} shot={view.shot} onShotDone={onBoardDone} players={st.players} turn={g.turn}
                side={st.mode === "local" ? QUAD_INDEX[g.turn] : rotation} canShoot={!!canShoot} note={note} sound={sound}
                onShoot={(s) => send({ type: "shoot", ...s })} practice={g.practice}
                onArrange={(coins) => send({ type: "arrange", coins })} />
            )}
            {kind === "pool" && g && (
              <div style={{ width: "min(100%, calc(var(--board) * 1.55))", margin: "0 auto" }}><PoolBoard game={g} step={view.step} onStepDone={onBoardDone} canPlay={!!(myTurn && g.phase === "aim")} local={st.mode === "local"}
                you={st.you} onShoot={(s) => send({ type: "pool", ...s })} /></div>
            )}
            {kind === "chess" && g && (
              <ChessBoard game={g} step={view.step} onStepDone={onBoardDone} canPlay={!!(myTurn && g.phase === "turn")} local={st.mode === "local"}
                you={st.you} offset={clockOffset} onMove={(m) => send({ type: "chess", ...m })} />
            )}
            {kind === "battleship" && g && (
              <BattleshipBoard game={g} step={view.step} onStepDone={onBoardDone} local={st.mode === "local"} you={st.you}
                names={Object.fromEntries(st.players.filter((p) => !p.empty).map((p) => [p.color, p.name]))}
                canPlay={!!(g && !g.over && !view.busy && (g.phase === "place" || myTurn))} turnName={bySlotName(st, g.turn)}
                onPlace={(ships, color) => send({ type: "place", ships, color })} onFire={(f) => send({ type: "fire", ...f })} />
            )}
            {kind === "morris" && g && (
              <MorrisBoard game={g} step={view.step} canPlay={!!(myTurn && g.phase === "play")} local={st.mode === "local"}
                turnName={bySlotName(st, g.turn)} onPlay={(m) => send({ type: "morris", ...m })} />
            )}
            {kind === "snakes" && g && (
              <SnakesBoard board={g.board} step={view.step} onStepDone={onBoardDone} turn={g.turn}
                players={st.players.filter((p) => !p.empty).map((p) => ({ ...p, pieces: g.pieces?.[p.color] }))}
                pick={canMove && !view.busy ? { color: g.turn, dice: g.dice, options: g.options || [], finish: g.config.finish } : null}
                onPick={(idx) => canMove && send({ type: "move", token: idx })} />
            )}
          </Suspense>
          <AnimatePresence>
            {view.banner?.board && <BoardResult key="b" st={st} board={view.banner.board} carry={g.config.next_board === "carry"} />}
            {view.banner?.round && (
              <RoundBanner key="r" title={view.banner.round.winner ? `${bySlotName(st, view.banner.round.winner)} won round ${view.banner.round.n}` : `Round ${view.banner.round.n} is a draw`}>
                <p className="rb-points">{Object.entries(view.banner.round.wins).map(([c, n]) => <span key={c}>{bySlotName(st, c)} <b>{n}</b></span>)}</p>
              </RoundBanner>
            )}
          </AnimatePresence>
        </motion.div>
        {kind !== "carrom" && <div className="panel-row bottom">{panel(0)}{panel(3)}</div>}
        {kind === "carrom" && g && !g.practice && <CarromBar g={g} offset={clockOffset} onOpen={() => setSheet(true)} />}
        {kind === "snakes" && (g?.ends_at || g?.shuffle_at) && !g.over && (
          <div className="match-bar">
            {g.shuffle_at && (g.config.change === "board"
              ? <Clock endsAt={g.shuffle_at} offset={clockOffset} before="New board in " done="New board!" />
              : <Clock endsAt={g.shuffle_at} offset={clockOffset} before="Snakes move in " done="Snakes are moving!" />)}
            {g.ends_at && <span>Time left <Clock endsAt={g.ends_at} offset={clockOffset} /></span>}
          </div>
        )}
        {g?.practice && (
          <div className="practice-bar chips">
            {LAYOUTS.map(([id, text]) => (
              <button key={id} type="button" className={g.config.layout === id ? "on" : ""} disabled={view.busy}
                onClick={() => send({ type: "arrange", layout: id })}>{text}</button>
            ))}
          </div>
        )}
        {(kind === "ludo" || kind === "snakes") && <motion.div key={hint} className={`hint ${myTurn ? "mine" : ""}`} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
          {hint}
        </motion.div>}
      </div>


      <AnimatePresence>
        {sheet && kind === "carrom" && g && <CarromSheet st={st} onClose={() => setSheet(false)} />}
      </AnimatePresence>
      <AnimatePresence>
        {g?.over && !view.busy && (
          <Results st={st} onRematch={() => send({ type: "rematch" })} onHome={onLeave} />
        )}
      </AnimatePresence>
    </motion.section>
  );
}
