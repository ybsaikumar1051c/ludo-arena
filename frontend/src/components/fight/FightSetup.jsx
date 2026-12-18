import { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { FIGHTERS, WEAPONS, LEVELS, DUMMY, FIGHT_DEFAULT, savedPick, savePick } from "../../lib/fightData.js";
import { ARENA_LIST, arenaPreview } from "./arenas.js";
import { createPreview } from "./scene.js";
import { saveConfig, savedConfig } from "../../lib/games.js";
import { sound } from "../../lib/sound.js";
import { Icon } from "../Art.jsx";
import { GameIcon } from "../GameSwitch.jsx";
import { Btn, screenAnim } from "../Screens.jsx";
import "./fight.css";

const SWATCH = {
  top: ["#1d1f24", "#f1efe9", "#3d5a3a", "#7a1d2b", "#1f3d7a", "#e0a526", "#5b2a86"],
  bottom: ["#b81d2a", "#1f4fb8", "#1d1f24", "#2f3a4a", "#f1efe9", "#2e7d32", "#ff6f00"],
  gloves: ["#d7262f", "#1f4fb8", "#111111", "#f2f2f2", "#ffd23f", "#2e7d32", "#ff5fb8"],
  shoes: ["#202226", "#f2f2f2", "#6b4a2e", "#b81d2a", "#1f4fb8"],
};

/** A fighter turning slowly; drag to spin. */
export function FighterPreview({ pick }) {
  const ref = useRef(null);
  const view = useRef(null);
  useEffect(() => {
    try { view.current = createPreview(ref.current, pick); } catch { /* no WebGL */ }
    return () => view.current?.dispose();
  }, []);                                                        // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { view.current?.set(pick); }, [pick.fighter, pick.weapon, JSON.stringify(pick.look)]);  // eslint-disable-line
  const d = FIGHTERS[pick.fighter];
  return (
    <div className="fx-preview">
      <canvas ref={ref} aria-label={`${d.name}, drag to turn`} />
      <div className="fx-tag"><b>{d.name}</b>{d.style} · {d.special}</div>
      <div className="fx-stats">
        {[["STR", "str"], ["SPD", "spd"], ["STA", "sta"], ["DEF", "def"]].map(([t, k]) => <span key={k}>{t}<i style={{ "--v": `${d.stats[k] * 10}%` }} /></span>)}
      </div>
    </div>
  );
}

/** Choose fighter, weapon and outfit. */
export function PickEditor({ pick, onChange, weapons = true, outfit = true }) {
  const set = (patch) => { sound.click(); onChange({ ...pick, ...patch }); };
  const look = { ...FIGHTERS[pick.fighter].look, ...pick.look };
  return (
    <>
      <FighterPreview pick={pick} />
      <div className="fx-chips" role="radiogroup" aria-label="Fighter">
        {Object.entries(FIGHTERS).map(([id, f]) => (
          <button key={id} type="button" className={pick.fighter === id ? "on" : ""} onClick={() => set({ fighter: id, look: {} })}>{f.name}<small>{f.style}</small></button>
        ))}
      </div>
      {weapons && (
        <div className="fx-section">
          <h3>Weapon</h3>
          <div className="fx-chips" role="radiogroup" aria-label="Weapon">
            {Object.entries(WEAPONS).map(([id, w]) => (
              <button key={id} type="button" className={pick.weapon === id ? "on" : ""} onClick={() => set({ weapon: id })} title={w.text}>{w.name}<small>{w.text}</small></button>
            ))}
          </div>
        </div>
      )}
      {outfit && (
        <details className="fx-section">
          <summary><b>Outfit</b></summary>
          <div className="fx-colors">
            {Object.entries(SWATCH).map(([part, list]) => (
              <FragmentRow key={part} label={part[0].toUpperCase() + part.slice(1)}>
                {list.map((c) => <button key={c} type="button" className={look[part] === c ? "on" : ""} style={{ background: c }} aria-label={`${part} ${c}`}
                  onClick={() => set({ look: { ...pick.look, [part]: c } })} />)}
              </FragmentRow>
            ))}
          </div>
        </details>
      )}
    </>
  );
}
function FragmentRow({ label, children }) {
  return <><span>{label}</span><div>{children}</div></>;
}

function Choice({ label, value, options, onChange }) {
  return (
    <label className="toggle">
      <div><b>{label}</b></div>
      <select value={value} onChange={(e) => onChange(typeof options[0][0] === "number" ? +e.target.value : e.target.value)}>
        {options.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
      </select>
    </label>
  );
}

export function ArenaPick({ value, onChange }) {
  return (
    <div className="fx-arenas">
      {ARENA_LIST.map((a) => (
        <button key={a.id} type="button" className={value === a.id ? "on" : ""} style={{ background: arenaPreview(a.id) }} onClick={() => { sound.click(); onChange(a.id); }}>{a.name}</button>
      ))}
    </div>
  );
}

export function MatchSettings({ c, set }) {
  return (
    <>
      <Choice label="Rounds" value={c.rounds} onChange={(v) => set({ rounds: v })} options={[[1, "One round"], [3, "Best of 3"], [5, "Best of 5"]]} />
      <Choice label="Round time" value={c.seconds} onChange={(v) => set({ seconds: v })} options={[[30, "30 s"], [45, "45 s"], [60, "60 s"], [99, "99 s"]]} />
      <Choice label="Weapons" value={c.weapons} onChange={(v) => set({ weapons: v })} options={[["on", "Allowed"], ["off", "Fists and feet only"]]} />
    </>
  );
}

const TITLES = { bots: "Fight the computer", practice: "Training", online: "Private room" };

export default function FightSetup({ mode, onBack, onCreate }) {
  const [pick, setPick] = useState(savedPick);
  const [c, setC] = useState(() => savedConfig("fight", FIGHT_DEFAULT));
  const [foe, setFoe] = useState(() => savedConfig("fight-foe", { fighter: "brock", weapon: "none", look: {} }));
  const set = (patch) => setC((x) => ({ ...x, ...patch }));
  const start = () => {
    savePick(pick);
    saveConfig("fight", c);
    saveConfig("fight-foe", foe);
    const picks = { red: pick, yellow: mode === "bots" ? foe : { fighter: "brock", weapon: "none" } };
    onCreate({ players: 2, config: { ...c, picks } });
  };
  return (
    <motion.section className="screen setup" {...screenAnim}>
      <div className="card wide">
        <div className="card-head">
          <button className="back" onClick={onBack} aria-label="Back"><Icon name="back" /></button>
          <GameIcon kind="fight" />
          <h2>{TITLES[mode]}</h2>
        </div>
        {mode !== "online" && <PickEditor pick={pick} onChange={setPick} weapons={c.weapons !== "off" || mode === "practice"} />}
        {mode === "online" && <p className="muted">Each player picks a fighter and weapon in the room. You choose the arena and rules.</p>}
        {mode === "bots" && (
          <div className="fx-section">
            <h3>Opponent</h3>
            <div className="fx-chips">
              {Object.entries(FIGHTERS).map(([id, f]) => <button key={id} type="button" className={foe.fighter === id ? "on" : ""} onClick={() => setFoe({ ...foe, fighter: id })}>{f.name}<small>{f.style}</small></button>)}
            </div>
            {c.weapons !== "off" && (
              <div className="fx-chips" style={{ marginTop: 6 }}>
                {Object.entries(WEAPONS).map(([id, w]) => <button key={id} type="button" className={foe.weapon === id ? "on" : ""} onClick={() => setFoe({ ...foe, weapon: id })}>{w.name}</button>)}
              </div>
            )}
            <Choice label="Difficulty" value={c.level} onChange={(v) => set({ level: v })} options={LEVELS} />
          </div>
        )}
        {mode === "practice" && <Choice label="Training dummy" value={c.dummy} onChange={(v) => set({ dummy: v })} options={DUMMY} />}
        <div className="fx-section">
          <h3>Arena</h3>
          <ArenaPick value={c.arena} onChange={(v) => set({ arena: v })} />
        </div>
        {mode !== "practice" && <><h3>Match</h3><MatchSettings c={c} set={set} /></>}
        <Btn className="primary big" onClick={start}>{mode === "online" ? "Create room" : mode === "practice" ? "Start training" : "Fight!"}</Btn>
      </div>
    </motion.section>
  );
}

/** In a private fight room: pick your fighter, see the opponent's, the host sets the arena, both get ready. */
export function FightLobby({ st, send }) {
  const me = st.you[0];
  const mine = st.config.picks[me];
  const other = st.players.find((p) => p.color !== me && !p.empty);
  const theirs = other && st.config.picks[other.color];
  const ready = st.players.find((p) => p.color === me)?.ready;
  const change = (p) => { savePick(p); send({ type: "fpick", pick: p }); if (ready) send({ type: "ready", on: false }); };
  useEffect(() => {
    // bring your saved fighter into the room once
    const saved = savedPick();
    if (JSON.stringify(saved) !== JSON.stringify(mine)) send({ type: "fpick", pick: saved });
  }, []);                                                          // eslint-disable-line react-hooks/exhaustive-deps
  const setCfg = (patch) => send({ type: "fconfig", config: { ...st.config, ...patch } });
  return (
    <div className="fx-lobby">
      <PickEditor pick={mine} onChange={change} weapons={st.config.weapons !== "off"} />
      <div className="fx-foe">
        {other ? <div><b>{other.name}{other.bot ? " 🤖" : ""}</b><small className="muted">{FIGHTERS[theirs?.fighter]?.name} · {WEAPONS[theirs?.weapon]?.name}{other.ready ? " · Ready" : ""}</small></div>
          : <div><b>Waiting for an opponent…</b><small className="muted">Share the code above</small></div>}
      </div>
      {st.host ? (
        <>
          <div className="fx-section"><h3>Arena</h3><ArenaPick value={st.config.arena} onChange={(v) => setCfg({ arena: v })} /></div>
          <MatchSettings c={st.config} set={setCfg} />
        </>
      ) : <p className="muted">The host chooses the arena: {ARENA_LIST.find((a) => a.id === st.config.arena)?.name}</p>}
      <Btn className={`${ready ? "dark" : "primary"} big`} onClick={() => send({ type: "ready", on: !ready })} disabled={!other && !ready}>
        {ready ? "Not ready" : "I'm ready"}
      </Btn>
      <p className="muted center">{!other ? "" : ready && other.ready ? "Starting…" : ready ? `Waiting for ${other.name}…` : "The fight starts when both are ready."}</p>
    </div>
  );
}
