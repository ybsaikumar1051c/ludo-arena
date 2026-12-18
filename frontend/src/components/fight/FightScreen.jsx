import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { createFightScene } from "./scene.js";
import { fightBus } from "../../lib/fightBus.js";
import { FIGHTERS, WEAPONS, PARTS, PART_HP, PART_NAMES, MOVE_NAMES, TICK, DUMMY, ACTIONS, KEYS_DEFAULT, keyName, savedKeys, saveKeys, savedQuality, saveQuality } from "../../lib/fightData.js";
import { keepAwake } from "../../lib/wakeLock.js";
import { sound } from "../../lib/sound.js";
import { Icon } from "../Art.jsx";
import "./fight.css";

const OTHER = { red: "yellow", yellow: "red" };
const pct = (v, max) => Math.max(0, Math.min(100, (v / max) * 100));
const partColor = (r) => (r > 0.66 ? "#3ddc84" : r > 0.33 ? "#ffc53d" : "#ff4d5e");
const clockText = (ticks) => String(Math.ceil(ticks / TICK)).padStart(2, "0");

/** The little body diagram: every part coloured by how hurt it is. */
function Body({ parts, flip }) {
  const r = (p) => (parts ? parts[PARTS.indexOf(p)] / PART_HP[p] : 1);
  const f = (p) => ({ fill: partColor(r(p)) });
  return (
    <svg className={`fh-body${flip ? " flip" : ""}`} viewBox="0 0 40 64" aria-hidden>
      <circle cx="20" cy="7" r="5.5" style={f("head")} />
      <rect x="13" y="14" width="14" height="11" rx="3" style={f("chest")} />
      <rect x="14" y="26" width="12" height="9" rx="3" style={f("stomach")} />
      <rect x="27.5" y="14.5" width="5" height="19" rx="2.5" style={f("larm")} transform="rotate(-8 30 15)" />
      <rect x="7.5" y="14.5" width="5" height="19" rx="2.5" style={f("rarm")} transform="rotate(8 10 15)" />
      <rect x="20.8" y="36" width="5.4" height="25" rx="2.7" style={f("lleg")} />
      <rect x="13.8" y="36" width="5.4" height="25" rx="2.7" style={f("rleg")} />
    </svg>
  );
}

function Bar({ p, f, side, wins, need, weapon, flash }) {
  const [trail, setTrail] = useState(100);
  const hp = f ? f.hp : 100;
  useEffect(() => { const t = setTimeout(() => setTrail(hp), 450); return () => clearTimeout(t); }, [hp]);
  const def = FIGHTERS[p?.pick?.fighter] || FIGHTERS.kai;
  return (
    <div className={`fh-side ${side}`}>
      <div className="fh-name">
        <span className="fh-av">{p?.bot ? "🤖" : (p?.name || "?")[0].toUpperCase()}</span>
        <b>{p?.name || "Dummy"}</b>
        <small>{def.name} · {WEAPONS[weapon]?.name || "Bare hands"}</small>
        {!p?.connected && p && !p.bot && <em className="fh-off">reconnecting…</em>}
      </div>
      <div className="fh-hp">
        <i className="trail" style={{ width: `${Math.max(hp, trail)}%` }} />
        <i className={`now${hp < 30 ? " low" : ""}${flash ? " flash" : ""}`} style={{ width: `${hp}%` }} />
      </div>
      <div className="fh-sta"><i style={{ width: `${f ? f.stamina : 100}%` }} /></div>
      <div className="fh-row">
        <Body parts={f?.parts} flip={side === "right"} />
        <div className="fh-info">
          <span className="fh-wins">{Array.from({ length: need }, (_, i) => <i key={i} className={i < wins ? "on" : ""} />)}</span>
          <small className="fh-cond">{f?.cond}</small>
        </div>
      </div>
    </div>
  );
}

const condition = (f) => {
  if (!f) return "";
  if (f.state === "ko") return "Knocked out";
  const r = (p) => f.parts[PARTS.indexOf(p)] / PART_HP[p];
  if (r("head") < 0.35) return "Dazed";
  if (Math.min(r("lleg"), r("rleg")) < 0.4) return "Limping";
  if (Math.min(r("larm"), r("rarm")) < 0.4) return "Arms hurt";
  if (f.stamina < 20) return "Exhausted";
  if ((r("chest") + r("stomach")) / 2 < 0.45) return "Winded";
  return f.hp > 70 ? "Fresh" : f.hp > 35 ? "Hurt" : "In trouble";
};

// ---------------------------------------------------------------- controls
function Joystick({ onMove }) {
  const base = useRef(null);
  const [knob, setKnob] = useState([0, 0]);
  const id = useRef(null);
  const move = (e) => {
    const r = base.current.getBoundingClientRect();
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    let dx = (e.clientX - cx) / (r.width / 2), dy = (e.clientY - cy) / (r.height / 2);
    const m = Math.hypot(dx, dy);
    if (m > 1) { dx /= m; dy /= m; }
    setKnob([dx, dy]);
    onMove(dx, dy);
  };
  return (
    <div ref={base} className="fc-stick" role="application" aria-label="Move"
      onPointerDown={(e) => { id.current = e.pointerId; e.currentTarget.setPointerCapture(e.pointerId); move(e); }}
      onPointerMove={(e) => { if (id.current === e.pointerId) move(e); }}
      onPointerUp={() => { id.current = null; setKnob([0, 0]); onMove(0, 0); }}
      onPointerCancel={() => { id.current = null; setKnob([0, 0]); onMove(0, 0); }}>
      <i style={{ transform: `translate(${knob[0] * 38}px, ${knob[1] * 38}px)` }} />
    </div>
  );
}

function HoldBtn({ label, className = "", onDown, onUp, children }) {
  return (
    <button type="button" className={`fc-btn ${className}`} aria-label={label}
      onPointerDown={(e) => { e.preventDefault(); e.currentTarget.setPointerCapture?.(e.pointerId); onDown(); }}
      onPointerUp={() => onUp?.()} onPointerCancel={() => onUp?.()} onContextMenu={(e) => e.preventDefault()}>
      {children || label}
    </button>
  );
}

function Settings({ open, onClose, quality, setQuality, zoom, setZoom, keys, setKeys }) {
  const [wait, setWait] = useState(null);
  useEffect(() => {
    if (!wait) return undefined;
    const k = (e) => { e.preventDefault(); const next = { ...keys, [wait]: e.code }; setKeys(next); saveKeys(next); setWait(null); };
    window.addEventListener("keydown", k, { once: true, capture: true });
    return () => window.removeEventListener("keydown", k, { capture: true });
  }, [wait, keys, setKeys]);
  if (!open) return null;
  return (
    <motion.div className="fs-settings" initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} onClick={(e) => e.stopPropagation()}>
      <div className="fs-head"><b>Settings</b><button className="back" onClick={onClose} aria-label="Close"><Icon name="close" /></button></div>
      <label>Graphics
        <select value={quality} onChange={(e) => { setQuality(e.target.value); saveQuality(e.target.value); }}>
          <option value="low">Low (fastest)</option><option value="medium">Medium</option><option value="high">High</option>
        </select>
      </label>
      <label>Camera zoom <input type="range" min="0.6" max="1.6" step="0.05" value={zoom} onChange={(e) => setZoom(+e.target.value)} /></label>
      <p className="muted small">Keys (click one, then press the new key)</p>
      <div className="fs-keys">
        {ACTIONS.map(([id, name]) => (
          <button key={id} type="button" className={wait === id ? "wait" : ""} onClick={() => setWait(id)}>
            <span>{name}</span><kbd>{wait === id ? "…" : keyName(keys[id])}</kbd>
          </button>
        ))}
      </div>
      <button type="button" className="mini ghost" onClick={() => { setKeys(KEYS_DEFAULT); saveKeys(KEYS_DEFAULT); }}>Reset keys</button>
    </motion.div>
  );
}

// ---------------------------------------------------------------- results
function Results({ st, me, onRematch, onLobby, onHome }) {
  const g = st.game;
  const winner = g.last?.winner ?? g.ranks?.[0];
  const draw = g.draw;
  const name = (c) => st.players.find((p) => p.color === c)?.name || (c === "yellow" ? "Dummy" : c);
  const title = draw ? "Draw!" : winner === me ? "You win!" : `${name(winner)} wins!`;
  const priv = st.mode === "online";
  const mine = st.players.find((p) => p.color === me);
  const asked = priv && mine?.again;
  const rows = [
    ["Final health", (c) => `${Math.round(g.final?.[c]?.hp ?? 0)}%`],
    ["Damage dealt", (c) => Math.round(g.stats?.[c]?.damage ?? 0)],
    ["Hits landed", (c) => `${g.stats?.[c]?.hits ?? 0} / ${g.stats?.[c]?.attacks ?? 0}`],
    ["Blocks", (c) => g.stats?.[c]?.blocks ?? 0],
    ["Dodges", (c) => g.stats?.[c]?.dodges ?? 0],
    ["Parries", (c) => g.stats?.[c]?.parries ?? 0],
    ["Best combo", (c) => g.stats?.[c]?.combo ?? 0],
    ["Knockdowns", (c) => g.stats?.[c]?.knockdowns ?? 0],
  ];
  return (
    <motion.div className="overlay" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
      <motion.div className="card fr-card" initial={{ scale: 0.6, y: 60 }} animate={{ scale: 1, y: 0 }} transition={{ type: "spring", stiffness: 220, damping: 18 }}>
        <h2 className={`fr-title ${!draw && winner === me ? "win" : ""}`}>{title}</h2>
        <table className="fr-table">
          <thead><tr><th /><th>{name("red")}</th><th>{name("yellow")}</th></tr></thead>
          <tbody>{rows.map(([label, v]) => <tr key={label}><td>{label}</td><td>{v("red")}</td><td>{v("yellow")}</td></tr>)}</tbody>
        </table>
        {priv && st.players.some((p) => p.again && p.color !== me) && !asked && <p className="again">Your opponent wants a rematch!</p>}
        <div className="row">
          <motion.button className="btn primary" whileTap={{ scale: 0.94 }} onClick={onRematch} disabled={asked}>{asked ? "Waiting…" : "Rematch"}</motion.button>
          {priv && <motion.button className="btn dark" whileTap={{ scale: 0.94 }} onClick={onLobby}>Back to lobby</motion.button>}
          <motion.button className="btn dark" whileTap={{ scale: 0.94 }} onClick={onHome}>Home</motion.button>
        </div>
      </motion.div>
    </motion.div>
  );
}

// ---------------------------------------------------------------- screen
export default function FightScreen({ st, send, onLeave, chat }) {
  useEffect(keepAwake, []);
  const g = st.game;
  const me = st.you[0] || "red";
  const foe = OTHER[me];
  const canvas = useRef(null);
  const scene = useRef(null);
  const [hud, setHud] = useState(null);
  const [banner, setBanner] = useState(null);
  const [combo, setCombo] = useState(null);
  const [pops, setPops] = useState([]);
  const [quality, setQuality] = useState(savedQuality);
  const [zoom, setZoom] = useState(1);
  const [keys, setKeys] = useState(savedKeys);
  const [menu, setMenu] = useState(false);
  const [help, setHelp] = useState(() => g.training && !matchMedia("(pointer: coarse)").matches);
  const [train, setTrain] = useState({});
  const [flash, setFlash] = useState({});
  const touch = useMemo(() => matchMedia("(pointer: coarse)").matches, []);
  const picks = g.config.picks;
  const training = g.training;

  // the 3D scene lives outside React; rebuilt only if graphics quality changes
  useEffect(() => {
    const sc = createFightScene(canvas.current, {
      arena: g.config.arena, quality, picks, me,
      onEvent: (e) => {
        if (e.k === "hit") {
          const id = Math.random();
          setPops((p) => [...p.slice(-4), { id, c: e.c, text: `−${Math.round(e.dmg)} ${PART_NAMES[e.part]}${e.counter ? " · Counter!" : ""}` }]);
          setTimeout(() => setPops((p) => p.filter((x) => x.id !== id)), 1100);
          setFlash((f) => ({ ...f, [e.c]: Date.now() }));
          if (e.combo >= 2) setCombo({ c: e.by, n: e.combo, id });
          if (training && e.by === me) setTrain((t) => ({ ...t, [e.mv]: [(t[e.mv]?.[0] || 0) + 1, (t[e.mv]?.[1] || 0) + e.dmg] }));
        } else if (e.k === "fight") {
          setBanner({ text: "FIGHT!", big: true, id: Math.random() });
        } else if (e.k === "round") {
          const name = e.winner ? (e.winner === me ? "You" : st.players.find((p) => p.color === e.winner)?.name || "Opponent") : null;
          setBanner({ text: e.ko ? "K.O.!" : "TIME!", sub: name ? `${name} ${name === "You" ? "win" : "wins"} round ${e.round}` : `Round ${e.round} is a draw`, big: true, id: Math.random() });
        } else if (e.k === "parry" && e.c === me) {
          setBanner({ text: "PARRY!", small: true, id: Math.random() });
        } else if (e.k === "block" && e.broke) {
          setBanner({ text: "GUARD BREAK", small: true, id: Math.random() });
        } else if (e.k === "dummy") {
          setBanner({ text: "Dummy reset", small: true, id: Math.random() });
        }
      },
    });
    scene.current = sc;
    if (g.snap) sc.push(g.snap);
    return () => { sc.dispose(); scene.current = null; };
  }, [quality]);                                         // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { scene.current?.zoom(zoom); }, [zoom]);

  // positions from the server go to the scene every tick; the HUD redraws ~12 times a second
  useEffect(() => {
    let lastHud = 0;
    let lastRound = null;
    return fightBus.on((m) => {
      scene.current?.push(m);
      const now = performance.now();
      if (now - lastHud > 80 || m.ev?.length) {
        lastHud = now;
        const f = {};
        for (const c of ["red", "yellow"]) {
          const a = m.f[c];
          f[c] = { hp: a[7], stamina: a[8], parts: a[13], state: a[6] };
          f[c].cond = condition(f[c]);
          scene.current?.wear(c, a[13]);
        }
        setHud({ f, clock: m.clock, round: m.round, wins: m.wins, ph: m.ph });
        if (m.ph === "intro" && lastRound !== m.round) {
          lastRound = m.round;
          setBanner({ text: training ? "TRAINING" : `ROUND ${m.round}`, sub: training ? "Hit the dummy. Try every move." : null, big: true, id: Math.random() });
        }
      }
    });
  }, [training]);                                        // eslint-disable-line react-hooks/exhaustive-deps

  // ------------------------------------------------------------ input
  const held = useRef({ f: 0, s: 0, run: false, cr: false, bl: false });
  const lastSent = useRef(0);
  const sendIn = useCallback((extra) => {
    const h = held.current;
    send({ type: "fin", f: +h.f.toFixed(2), s: +h.s.toFixed(2), run: h.run, cr: h.cr, bl: h.bl, ...extra });
    lastSent.current = performance.now();
  }, [send]);
  const press = useCallback((a) => { sendIn({ a }); }, [sendIn]);
  const setHeld = useCallback((patch, now = false) => {
    Object.assign(held.current, patch);
    if (now || performance.now() - lastSent.current > 45) sendIn();
  }, [sendIn]);

  // keyboard (with remappable keys)
  useEffect(() => {
    const down = new Set();
    const axes = () => {
      const k = keys;
      const f = (down.has(k.right) || down.has("ArrowRight") ? 1 : 0) - (down.has(k.left) || down.has("ArrowLeft") ? 1 : 0);
      const s = (down.has(k.down) || down.has("ArrowDown") ? 1 : 0) - (down.has(k.up) || down.has("ArrowUp") ? 1 : 0);
      return { f, s, run: down.has(k.run) || down.has("ShiftRight"), cr: down.has(k.crouch), bl: down.has(k.block) };
    };
    const kd = (e) => {
      if (e.target.closest?.("input, textarea, select")) return;
      if (e.repeat) { if (Object.values(keys).includes(e.code)) e.preventDefault(); return; }
      const act = Object.entries(keys).find(([, code]) => code === e.code)?.[0];
      if (!act && !e.code.startsWith("Arrow")) return;
      e.preventDefault();
      down.add(e.code);
      setHeld(axes(), true);
      if (["punch", "kick", "heavy", "dodge", "special", "weapon", "jump"].includes(act)) press(act);
    };
    const ku = (e) => { if (down.delete(e.code)) setHeld(axes(), true); };
    const blur = () => { down.clear(); setHeld(axes(), true); };
    window.addEventListener("keydown", kd);
    window.addEventListener("keyup", ku);
    window.addEventListener("blur", blur);
    return () => { window.removeEventListener("keydown", kd); window.removeEventListener("keyup", ku); window.removeEventListener("blur", blur); };
  }, [keys, press, setHeld]);

  // mouse: drag to turn the camera, wheel to zoom
  useEffect(() => {
    const c = canvas.current;
    let drag = null;
    const pd = (e) => { if (e.pointerType === "mouse") drag = e.clientX; };
    const pm = (e) => { if (drag !== null) { scene.current?.orbit((e.clientX - drag) * 0.004); drag = e.clientX; } };
    const pu = () => { drag = null; };
    const wh = (e) => { e.preventDefault(); setZoom((z) => Math.max(0.6, Math.min(1.6, z + Math.sign(e.deltaY) * 0.06))); };
    c.addEventListener("pointerdown", pd);
    window.addEventListener("pointermove", pm);
    window.addEventListener("pointerup", pu);
    c.addEventListener("wheel", wh, { passive: false });
    return () => { c.removeEventListener("pointerdown", pd); window.removeEventListener("pointermove", pm); window.removeEventListener("pointerup", pu); c.removeEventListener("wheel", wh); };
  }, []);

  // keep sending the held state now and then, so a lost packet can't leave someone walking forever
  useEffect(() => { const id = setInterval(() => sendIn(), 400); return () => clearInterval(id); }, [sendIn]);
  useEffect(() => { if (g.over) Object.assign(held.current, { f: 0, s: 0, run: false, cr: false, bl: false }); }, [g.over]);

  const players = Object.fromEntries(st.players.map((p) => [p.color, { ...p, pick: picks[p.color] }]));
  const need = Math.floor(g.config.rounds / 2) + 1;
  const camSteps = [0, 0.6, -0.6];
  const [camIdx, setCamIdx] = useState(0);
  const [left, right] = [me, foe];
  const hasWeapon = picks[me]?.weapon && picks[me].weapon !== "none";

  return (
    <motion.section className="screen fight" initial={{ opacity: 0 }} animate={{ opacity: 1 }} onClick={() => setMenu(false)}>
      <canvas ref={canvas} className="fight-canvas" />
      <div className="fh-top">
        <Bar p={players[left] || { name: "You" }} f={hud?.f[left]} side="left" wins={hud?.wins?.[left] ?? g.wins[left]} need={training ? 0 : need} weapon={picks[left]?.weapon} flash={flash[left] && Date.now() - flash[left] < 200} />
        <div className="fh-mid">
          {!training && <b className="fh-clock">{clockText(hud?.clock ?? g.config.seconds * TICK)}</b>}
          <small>{training ? "Training" : `Round ${hud?.round ?? g.round}`}</small>
        </div>
        <Bar p={players[right] || { name: "Training dummy", bot: true, connected: true }} f={hud?.f[right]} side="right" wins={hud?.wins?.[right] ?? g.wins[right]} need={training ? 0 : need} weapon={picks[right]?.weapon} flash={flash[right] && Date.now() - flash[right] < 200} />
      </div>
      <div className="fh-tools">
        <button className="icon" onClick={onLeave} aria-label="Leave fight"><Icon name="close" /></button>
        {chat && <button className="icon" onClick={chat.toggle} aria-label="Chat"><Icon name="chat" />{chat.unread > 0 && <span className="count">{chat.unread}</span>}</button>}
        <button className="icon" onClick={(e) => { e.stopPropagation(); setHelp((h) => !h); }} aria-label="Moves">?</button>
        <button className="icon" onClick={(e) => { e.stopPropagation(); const i = (camIdx + 1) % 3; setCamIdx(i); scene.current?.resetOrbit(); scene.current?.orbit(camSteps[i]); }} aria-label="Turn camera">⟲</button>
        <button className="icon" onClick={(e) => { e.stopPropagation(); setMenu((m) => !m); }} aria-label="Settings"><Icon name="gear" /></button>
        <button className="icon" onClick={() => sound.toggle()} aria-label="Sound">♪</button>
      </div>
      <Settings open={menu} onClose={() => setMenu(false)} {...{ quality, setQuality, zoom, setZoom, keys, setKeys }} />

      <div className="fh-pops">
        <AnimatePresence>
          {pops.map((p) => (
            <motion.span key={p.id} className={`fh-pop ${p.c === me ? "mine" : "theirs"}`} initial={{ opacity: 0, y: 10, scale: 0.8 }}
              animate={{ opacity: 1, y: -10, scale: 1 }} exit={{ opacity: 0, y: -30 }}>{p.text}</motion.span>
          ))}
        </AnimatePresence>
      </div>
      <AnimatePresence>
        {combo && (
          <motion.div key={combo.id} className={`fh-combo ${combo.c === me ? "mine" : ""}`} initial={{ scale: 2, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}
            exit={{ opacity: 0 }} transition={{ type: "spring", stiffness: 400, damping: 18 }} onAnimationComplete={() => setTimeout(() => setCombo((c) => (c?.id === combo.id ? null : c)), 900)}>
            <b>{combo.n}</b> HITS
          </motion.div>
        )}
      </AnimatePresence>
      <AnimatePresence>
        {banner && (
          <motion.div key={banner.id} className={`fh-banner${banner.small ? " small" : ""}`} initial={{ scale: 2.4, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.8, opacity: 0 }} transition={{ type: "spring", stiffness: 300, damping: 16 }}
            onAnimationComplete={() => setTimeout(() => setBanner((b) => (b?.id === banner.id ? null : b)), banner.small ? 500 : 1100)}>
            <b>{banner.text}</b>{banner.sub && <small>{banner.sub}</small>}
          </motion.div>
        )}
      </AnimatePresence>

      {help && (
        <div className="fh-help" onClick={(e) => e.stopPropagation()}>
          <div className="fs-head"><b>{training ? "Training" : "Moves"}</b><button className="back" onClick={() => setHelp(false)} aria-label="Close"><Icon name="close" /></button></div>
          {training && (
            <label className="fh-dummy">Dummy
              <select defaultValue={g.config.dummy} onChange={(e) => send({ type: "fdummy", dummy: e.target.value })}>
                {DUMMY.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
              </select>
            </label>
          )}
          <ul className="fh-moves">
            <li><kbd>{keyName(keys.punch)}</kbd> Punch: press again for jab → cross → hook → uppercut</li>
            <li><kbd>{keyName(keys.crouch)}</kbd>+<kbd>{keyName(keys.punch)}</kbd> Body punch · <kbd>{keyName(keys.heavy)}</kbd> Heavy punch</li>
            <li><kbd>{keyName(keys.kick)}</kbd> Front kick · forward + kick: Roundhouse · crouch + kick: Low kick</li>
            <li><kbd>{keyName(keys.crouch)}</kbd>+<kbd>{keyName(keys.heavy)}</kbd> Sweep (knocks down) · kick in the air: Jump kick</li>
            <li><kbd>{keyName(keys.block)}</kbd> Hold to block (crouch to guard low). Block just before a hit to parry.</li>
            <li><kbd>{keyName(keys.dodge)}</kbd> Dodge back, or sideways while stepping · crouch under high attacks, jump over low ones</li>
            <li><kbd>{keyName(keys.special)}</kbd> Special: {FIGHTERS[picks[me]?.fighter]?.special} (needs stamina) · <kbd>{keyName(keys.weapon)}</kbd> Weapon strike</li>
            <li><kbd>{keyName(keys.left)}</kbd><kbd>{keyName(keys.right)}</kbd> back / forward · <kbd>{keyName(keys.up)}</kbd><kbd>{keyName(keys.down)}</kbd> step around · <kbd>{keyName(keys.run)}</kbd> run · <kbd>{keyName(keys.jump)}</kbd> jump</li>
          </ul>
          {training && Object.keys(train).length > 0 && (
            <table className="fh-train">
              <thead><tr><th>Move</th><th>Hits</th><th>Damage</th></tr></thead>
              <tbody>{Object.entries(train).map(([mv, [n, d]]) => <tr key={mv}><td>{MOVE_NAMES[mv] || mv}</td><td>{n}</td><td>{Math.round(d)}</td></tr>)}</tbody>
            </table>
          )}
        </div>
      )}

      {touch && !g.over && (
        <div className="fc">
          <div className="fc-left">
            <Joystick onMove={(x, y) => setHeld({ f: Math.abs(x) > 0.2 ? x : 0, s: Math.abs(y) > 0.25 ? y : 0 })} />
            <div className="fc-mods">
              <HoldBtn label="Run" className="mod" onDown={() => setHeld({ run: true }, true)} onUp={() => setHeld({ run: false }, true)} />
              <HoldBtn label="Crouch" className="mod" onDown={() => setHeld({ cr: true }, true)} onUp={() => setHeld({ cr: false }, true)} />
            </div>
          </div>
          <div className="fc-right">
            <HoldBtn label="Block" className="block" onDown={() => setHeld({ bl: true }, true)} onUp={() => setHeld({ bl: false }, true)} />
            <HoldBtn label="Dodge" className="dodge" onDown={() => press("dodge")} />
            <HoldBtn label="Jump" className="jump" onDown={() => press("jump")} />
            <HoldBtn label="Punch" className="punch" onDown={() => press("punch")} />
            <HoldBtn label="Kick" className="kick" onDown={() => press("kick")} />
            <HoldBtn label="Heavy" className="heavy" onDown={() => press("heavy")} />
            <HoldBtn label="Special" className="special" onDown={() => press("special")} />
            {hasWeapon && <HoldBtn label="Weapon" className="weapon" onDown={() => press("weapon")} />}
          </div>
        </div>
      )}

      <AnimatePresence>
        {g.over && !training && (
          <Results st={st} me={me} onRematch={() => send({ type: "rematch" })} onLobby={() => send({ type: "to_lobby" })} onHome={onLeave} />
        )}
      </AnimatePresence>
    </motion.section>
  );
}
