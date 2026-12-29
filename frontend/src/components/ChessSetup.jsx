import { useState } from "react";
import { saveConfig, savedConfig } from "../lib/games.js";
import { Frame, Names, Pick, TIMER } from "./GameSetup.jsx";
import { Btn } from "./Screens.jsx";

export const CHESS_DEFAULT = { clock: 0, increment: 0, best_of: 1, bots: "medium", color: "white" };

export function ChessSetup({ mode, onBack, onCreate }) {
  const [c, setC] = useState(() => savedConfig("chess", { ...CHESS_DEFAULT, timer: 60 }));
  const [names, setNames] = useState(["", "", "", ""]);
  const set = (patch) => setC((x) => ({ ...x, ...patch }));
  const start = () => {
    saveConfig("chess", c);
    const { timer, ...config } = c;
    if (!config.clock) config.increment = 0;
    onCreate({ players: 2, names, config, rules: { turn_seconds: mode === "local" ? 120 : timer || 60 } });
  };
  return (
    <Frame kind="chess" mode={mode} onBack={onBack}>
      <p className="muted mm-rules">Classic chess for 2. Checkmate the king to win. Castling, en passant and promotion included.</p>
      {mode === "local" && <Names {...{ players: 2, names, setNames }} />}
      {mode === "bots" && (
        <>
          <Pick label="Computer" value={c.bots} onChange={(v) => set({ bots: v })} options={[["easy", "Easy"], ["medium", "Medium"], ["hard", "Hard"]]} />
          <Pick label="You play" value={c.color} onChange={(v) => set({ color: v })} options={[["white", "White"], ["black", "Black"], ["random", "Random"]]} />
        </>
      )}
      <h3>Rules</h3>
      <Pick label="Clock" hint="Minutes for each player" value={c.clock} onChange={(v) => set({ clock: v })}
        options={[[0, "No clock"], [3, "3 minutes"], [5, "5 minutes"], [10, "10 minutes"]]} />
      {c.clock > 0 && <Pick label="Increment" hint="Seconds added after each move" value={c.increment} onChange={(v) => set({ increment: v })}
        options={[[0, "None"], [2, "+2 seconds"], [5, "+5 seconds"]]} />}
      <Pick label="Match" value={c.best_of} onChange={(v) => set({ best_of: v })} options={[[1, "One game"], [3, "Best of 3"]]} />
      {mode !== "local" && !c.clock && <Pick label="Turn timer" hint="Moves for you when time runs out" value={c.timer} onChange={(v) => set({ timer: v })}
        options={[...TIMER, [90, "90s"], [120, "2 min"]]} />}
      <Btn className="primary big" onClick={start}>{mode === "online" ? "Create room" : "Start game"}</Btn>
    </Frame>
  );
}
