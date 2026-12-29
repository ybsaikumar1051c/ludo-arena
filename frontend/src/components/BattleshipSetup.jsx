import { useState } from "react";
import { saveConfig, savedConfig } from "../lib/games.js";
import { Pick, Names, Frame, TIMER } from "./GameSetup.jsx";
import { Btn, Toggle } from "./Screens.jsx";

export const BATTLESHIP_DEFAULT = { size: 10, fleet: "classic", weapons: "on", extra_on_hit: true, best_of: 1, bots: "medium" };

const FLEET_TEXT = {
  classic: { 8: "4, 3, 3, 2", 10: "5, 4, 3, 3, 2", 12: "5, 4, 4, 3, 3, 2, 2" },
  small: { 8: "3, 2, 2", 10: "4, 3, 2", 12: "5, 3, 2" },
  big: { 8: "4, 3, 3, 2, 2", 10: "5, 4, 3, 3, 2, 2", 12: "6, 5, 4, 4, 3, 3, 2, 2" },
};

export function battleshipSummary(c) {
  return [
    `${c.size}×${c.size} grid`,
    `${c.fleet === "classic" ? "Classic" : c.fleet === "small" ? "Small" : "Big"} fleet`,
    c.weapons === "on" ? "Special weapons" : "Shots only",
    ...(c.extra_on_hit ? ["Hit = fire again"] : []),
    ...(c.best_of > 1 ? [`Best of ${c.best_of}`] : []),
  ];
}

export function BattleshipSetup({ mode, onBack, onCreate }) {
  const [c, setC] = useState(() => savedConfig("battleship", { ...BATTLESHIP_DEFAULT, timer: 30 }));
  const [names, setNames] = useState(["", "", "", ""]);
  const set = (patch) => setC((x) => ({ ...x, ...patch }));
  const start = () => {
    saveConfig("battleship", c);
    const { timer, ...config } = c;
    onCreate({ players: 2, names, config, rules: { turn_seconds: mode === "local" ? 120 : timer } });
  };
  const fleet = FLEET_TEXT[c.fleet]?.[c.size] || "";
  return (
    <Frame kind="battleship" mode={mode} onBack={onBack}>
      <p className="muted mm-rules">2 players. Hide your fleet on your grid, then take turns firing at your opponent's waters. Sink every ship to win.</p>
      {mode === "local" && <Names {...{ players: 2, names, setNames }} />}
      {mode === "bots" && <Pick label="Computer" value={c.bots} onChange={(v) => set({ bots: v })} options={[["easy", "Easy"], ["medium", "Medium"], ["hard", "Hard"]]} />}
      <h3>Rules</h3>
      <Pick label="Grid" value={c.size} onChange={(v) => set({ size: v })} options={[[8, "8 × 8 (quick)"], [10, "10 × 10 (classic)"], [12, "12 × 12 (big)"]]} />
      <Pick label="Fleet" hint={`Ship lengths: ${fleet}`} value={c.fleet} onChange={(v) => set({ fleet: v })} options={[["small", "Small"], ["classic", "Classic"], ["big", "Big"]]} />
      <Toggle label="Special weapons" hint="Bomb (3×3), torpedo (runs along a line) and sonar (counts ships nearby)" value={c.weapons === "on"} onChange={(v) => set({ weapons: v ? "on" : "off" })} />
      <Toggle label="Hit = fire again" hint="Keep firing while you keep hitting" value={!!c.extra_on_hit} onChange={(v) => set({ extra_on_hit: v })} />
      <Pick label="Match" value={c.best_of} onChange={(v) => set({ best_of: v })} options={[[1, "One battle"], [3, "Best of 3"], [5, "Best of 5"]]} />
      {mode !== "local" && <Pick label="Turn timer" hint="You lose the shot when time runs out" value={c.timer} onChange={(v) => set({ timer: v })} options={TIMER} />}
      <Btn className="primary big" onClick={start}>{mode === "online" ? "Create room" : "Start game"}</Btn>
    </Frame>
  );
}

export default BattleshipSetup;
