import { useState } from "react";
import { saveConfig, savedConfig } from "../lib/games.js";
import { Frame, Names, Pick, TIMER } from "./GameSetup.jsx";
import { Btn } from "./Screens.jsx";

export const POOL_DEFAULT = { rules: "casual", best_of: 1, bots: "medium" };

export function PoolSetup({ mode, onBack, onCreate }) {
  const [c, setC] = useState(() => savedConfig("pool", { ...POOL_DEFAULT, timer: 45 }));
  const [names, setNames] = useState(["", "", "", ""]);
  const set = (patch) => setC((x) => ({ ...x, ...patch }));
  const start = () => {
    saveConfig("pool", c);
    const { timer, ...config } = c;
    onCreate({ players: 2, names, config, rules: { turn_seconds: mode === "local" ? 120 : timer } });
  };
  return (
    <Frame kind="pool" mode={mode} onBack={onBack}>
      <p className="muted mm-rules">8-ball: break, then pocket all your solids or stripes and finish with the black 8. Drag to aim, set power and spin, and shoot.</p>
      {mode === "local" && <Names {...{ players: 2, names, setNames }} />}
      {mode === "bots" && <Pick label="Computer" value={c.bots} onChange={(v) => set({ bots: v })} options={[["easy", "Easy"], ["medium", "Medium"], ["hard", "Hard"]]} />}
      <h3>Rules</h3>
      <Pick label="Fouls" hint="Pro: a ball must reach a cushion after contact" value={c.rules} onChange={(v) => set({ rules: v })}
        options={[["casual", "Casual"], ["pro", "Pro"]]} />
      <Pick label="Match" value={c.best_of} onChange={(v) => set({ best_of: v })} options={[[1, "One rack"], [3, "Best of 3"], [5, "Best of 5"]]} />
      {mode !== "local" && <Pick label="Turn timer" hint="You lose the turn when time runs out" value={c.timer} onChange={(v) => set({ timer: v })} options={TIMER} />}
      <Btn className="primary big" onClick={start}>{mode === "online" ? "Create room" : "Start game"}</Btn>
    </Frame>
  );
}
