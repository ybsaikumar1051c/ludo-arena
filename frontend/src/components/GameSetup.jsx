import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { COLORS, HEX } from "../lib/board.js";
import { THEMES } from "../lib/snakesBoard.js";
import { api } from "../lib/api.js";
import { SHUFFLES, shuffleText, koPoints, CARROM_DEFAULT, CARROM_TYPES, FOUL_TEXT, QUEEN_TEXT, SNAKES_DEFAULT, MORRIS_DEFAULT, saveConfig, savedConfig } from "../lib/games.js";
import { sound } from "../lib/sound.js";
import { Icon } from "./Art.jsx";
import { GameIcon } from "./GameSwitch.jsx";
import { Btn, Toggle, screenAnim } from "./Screens.jsx";

const TITLES = { bots: "vs Computer", local: "Pass & Play", online: "Private room" };
const SEATS = { 2: ["red", "yellow"], 3: ["red", "green", "yellow"], 4: COLORS };

function Pick({ label, hint, value, options, onChange }) {
  return (
    <label className="toggle">
      <div><b>{label}</b>{hint && <small>{hint}</small>}</div>
      <select value={value} onChange={(e) => onChange(typeof options[0][0] === "number" ? +e.target.value : e.target.value)}>
        {options.map(([v, text]) => <option key={v} value={v}>{text}</option>)}
        {!options.some(([v]) => v === value) && <option value={value}>{value}</option>}
      </select>
    </label>
  );
}

function Num({ label, hint, value, min = 0, max, onChange }) {
  return (
    <label className="toggle">
      <div><b>{label}</b>{hint && <small>{hint}</small>}</div>
      <input className="num-in" type="number" inputMode="numeric" min={min} max={max} value={value}
        onChange={(e) => onChange(e.target.value === "" ? "" : Math.max(min, Math.min(max, Math.trunc(+e.target.value) || 0)))}
        onBlur={() => value === "" && onChange(min)} />
    </label>
  );
}

function Players({ value, options, onChange }) {
  return (
    <div className="seg">
      {options.map((n) => (
        <button key={n} type="button" className={value === n ? "on" : ""} onClick={() => { sound.click(); onChange(n); }}>
          {value === n && <motion.span layoutId="segpill2" className="pill" />}
          <span>{n} Players</span>
        </button>
      ))}
    </div>
  );
}

function Names({ players, names, setNames }) {
  return (
    <div className="names">
      {SEATS[players].map((c, i) => (
        <input key={c} style={{ borderColor: HEX[c] }} placeholder={`${c[0].toUpperCase()}${c.slice(1)} player`} aria-label={`${c} player's name`}
          value={names[i]} maxLength={16} onChange={(e) => setNames(names.map((x, j) => (j === i ? e.target.value : x)))} />
      ))}
    </div>
  );
}

function Frame({ kind, mode, onBack, children }) {
  return (
    <motion.section className="screen setup" {...screenAnim}>
      <div className="card wide">
        <div className="card-head">
          <button className="back" onClick={onBack} aria-label="Back"><Icon name="back" /></button>
          <GameIcon kind={kind} />
          <h2>{TITLES[mode]}</h2>
        </div>
        {children}
      </div>
    </motion.section>
  );
}

const TIMER = [[15, "15s"], [20, "20s"], [30, "30s"], [45, "45s"], [60, "60s"]];
// shared with the setup screens of the newer games
export { Pick, Num, Names, Frame, TIMER };

const MINUTES = [[0, "No limit"], [5, "5 min"], [10, "10 min"], [15, "15 min"], [30, "30 min"]];

export function CarromSetup({ mode, onBack, onCreate }) {
  const [c, setC] = useState(() => savedConfig("carrom", { ...CARROM_DEFAULT, timer: 30 }));
  const [names, setNames] = useState(["", "", "", ""]);
  const [customTarget, setCustomTarget] = useState(![0, 5, 10, 15, 20, 25, 29].includes(c.target));
  const set = (patch) => setC((x) => ({ ...x, ...patch }));
  const type = CARROM_TYPES.find((t) => t.id === c.type) || CARROM_TYPES[0];
  const players = type.players.includes(c.players) ? c.players : type.players[0];
  const teams = !!type.teams || (type.teamsOk && players === 4 && c.teams);
  const sides = teams || players === 2 ? 2 : players;
  const knockout = type.id === "knockout";
  const worth = knockout && koPoints(c);
  const pickType = (t) => {
    sound.click();
    set({ type: t.id, ...t.set, teams: !!t.teams, players: t.players.includes(c.players) ? c.players : t.players[0] });
  };
  const start = () => {
    saveConfig("carrom", c);
    const { type: _t, timer, players: _p, teams: _m, ...config } = c;
    onCreate({ players, teams, names, config, rules: { turn_seconds: mode === "local" ? 120 : timer } });
  };
  return (
    <Frame kind="carrom" mode={mode} onBack={onBack}>
      <div className="type-grid" role="radiogroup" aria-label="Game type">
        {CARROM_TYPES.map((t) => (
          <button key={t.id} type="button" role="radio" aria-checked={t.id === type.id} className={t.id === type.id ? "on" : ""} onClick={() => pickType(t)}>
            <b>{t.title}</b><small>{t.text}</small>
          </button>
        ))}
      </div>
      {type.players.length > 1 && (
        <div className="seg seg-sides">
          {[[2, false, "1 vs 1"], [3, false, "3 players"], [4, false, "4 players"], [4, true, "2 vs 2"]].map(([n, t, text]) => {
            const on = players === n && teams === t;
            return (
              <button key={text} type="button" className={on ? "on" : ""} aria-pressed={on} onClick={() => { sound.click(); set({ players: n, teams: t }); }}>
                {on && <motion.span layoutId="segpill3" className="pill" />}<span>{text}</span>
              </button>
            );
          })}
        </div>
      )}
      {knockout && (
        <p className="how-to">Everyone plays for all the coins and keeps what they pocket. Next round, each {teams ? "team" : "player"} puts in as many {worth ? "points" : "coins"}{" "}
          as the lowest one has, and you play for {worth ? "coins worth that much" : "those"}. With nothing left you are out and can watch. The last one left wins.</p>
      )}
      {mode === "local" && <Names {...{ players, names, setNames }} />}

      {c.ownership === "traditional" && (
        <Pick label="Colours" hint="White always breaks. Colours swap every board." value={c.colours} onChange={(v) => set({ colours: v })}
          options={[["random", "Random"], ["first_white", "I play white"], ["first_black", "I play black"]]} />
      )}
      {c.ownership === "custom" && Array.from({ length: sides }, (_, i) => (
        <Pick key={i} label={teams ? `Team ${"AB"[i]}` : `Seat ${i + 1} (${SEATS[players][i]})`} value={c.owners[i] || "both"}
          onChange={(v) => set({ owners: Array.from({ length: 4 }, (_x, j) => (j === i ? v : c.owners[j] || "both")) })}
          options={[["white", "White only"], ["black", "Black only"], ["both", "Both colours"]]} />
      ))}

      {knockout && (
        <>
          <h3>Points for each coin</h3>
          <Num label="White coin" value={c.white_points} min={1} max={50} onChange={(v) => set({ white_points: v })} />
          <Num label="Black coin" value={c.black_points} min={1} max={50} onChange={(v) => set({ black_points: v })} />
          {c.queen !== "off" && <Num label="Queen (red)" value={c.queen_points} min={1} max={50} onChange={(v) => set({ queen_points: v })} />}
        </>
      )}

      <h3>Match length</h3>
      {type.id !== "custom" && type.set.scoring === "board" && (
        <div className="chips">
          <button type="button" className={c.boards === 1 && !c.target ? "on" : ""} onClick={() => { setCustomTarget(false); set({ boards: 1, target: 0 }); }}>One board</button>
          <button type="button" className={c.boards === 8 && c.target === 25 ? "on" : ""} onClick={() => { setCustomTarget(false); set({ boards: 8, target: 25, next_board: "reset", scoring: "board", queen: "cover", queen_points: 3, fouls: "official" }); }}>Official: 25 points or 8 boards</button>
        </div>
      )}
      {knockout ? (
        <Pick label="Rounds" hint={c.max_rounds ? `After the last round, most ${worth ? "points" : "coins"} wins.` : "Close matches can take a long time. Choose a limit for a shorter game."}
          value={c.max_rounds} onChange={(v) => set({ max_rounds: v })} options={[[0, "Until one wins"], ...[2, 3, 5, 8, 10].map((n) => [n, `${n} rounds`])]} />
      ) : (
        <>
      <Pick label="Boards" value={c.boards} onChange={(v) => set({ boards: v })} options={[1, 2, 3, 5, 8, 10, 15].map((n) => [n, n === 1 ? "1 board" : `${n} boards`])} />
      <Pick label="Points to win" hint="Checked when a board ends. Pick more than one board to have time for it." value={customTarget ? -1 : c.target}
        onChange={(v) => { setCustomTarget(v === -1); set({ target: v === -1 ? 50 : v, ...(v && c.boards === 1 ? { boards: 8 } : {}) }); }}
        options={[[0, "Highest score"], ...[5, 10, 15, 20, 25, 29].map((n) => [n, `First to ${n}`]), [-1, "Custom"]]} />
      {customTarget && <Num label="Custom target" value={c.target} min={1} max={500} onChange={(v) => set({ target: v })} />}
        </>
      )}
      <Pick label="Time limit" value={c.minutes} onChange={(v) => set({ minutes: v })} options={MINUTES} />

      <details className="more-rules">
        <summary>More rules</summary>
        {!knockout && <Pick label="Next board" hint={c.next_board === "carry" ? "Only the coins that are left stay on the board. No new coins." : "Every board starts with all the coins."}
          value={c.next_board} onChange={(v) => set({ next_board: v, ...(v === "carry" && c.boards === 1 ? { boards: 15 } : {}) })}
          options={[["reset", "Reset all coins"], ["carry", "Carry over what is left"]]} />}
        {c.next_board === "carry" && (
          <>
            <Pick label="A board lasts" value={c.rounds} onChange={(v) => set({ rounds: v })} options={[2, 3, 5, 8, 10].map((n) => [n, `${n} turns each`])} />
            <Pick label="Left-over coins" value={c.carry_layout} onChange={(v) => set({ carry_layout: v })} options={[["keep", "Stay where they are"], ["centre", "Gather in the middle"]]} />
          </>
        )}
        {c.ownership === "traditional" && c.next_board === "reset" && (
          <Pick label="Scoring" value={c.scoring} onChange={(v) => set({ scoring: v })} hint={c.scoring === "board" ? "The board's winner gets a point for each coin the other side has left." : "Every coin you pocket counts."}
            options={[["board", "Official"], ["coins", "Per coin"]]} />
        )}
        <Pick label="Queen" hint={QUEEN_TEXT[c.queen]} value={c.queen} onChange={(v) => set({ queen: v })} options={[["cover", "Must be covered"], ["free", "Free"], ["off", "No queen"]]} />
        {c.queen !== "off" && !knockout && <Num label="Queen points" value={c.queen_points} max={50} onChange={(v) => set({ queen_points: v })} />}
        {!knockout && (c.scoring === "coins" || c.next_board === "carry") && (
          <>
            <Num label="White coin points" value={c.white_points} max={50} onChange={(v) => set({ white_points: v })} />
            <Num label="Black coin points" value={c.black_points} max={50} onChange={(v) => set({ black_points: v })} />
          </>
        )}
        <Pick label="Fouls" hint={FOUL_TEXT[c.fouls]} value={c.fouls} onChange={(v) => set({ fouls: v })} options={[["official", "Official"], ["friendly", "Friendly"], ...(knockout ? [] : [["points", "Lose points"]])]} />
        {c.fouls === "points" && <Num label="Points lost" value={c.foul_points} max={50} onChange={(v) => set({ foul_points: v })} />}
        <Pick label="If scores are equal" value={c.tiebreak} onChange={(v) => set({ tiebreak: v })} options={[["queen", "Queen wins"], ["fouls", "Fewer fouls wins"]]} />
        {mode !== "local" && <Pick label="Turn timer" hint="Too slow and the turn is lost" value={c.timer} onChange={(v) => set({ timer: v })} options={TIMER} />}
      </details>
      {mode !== "local" && <Pick label="Computer players" value={c.bots} onChange={(v) => set({ bots: v })} options={[["easy", "Easy"], ["medium", "Medium"], ["hard", "Hard"]]} />}
      <Btn className="primary big" onClick={start}>{mode === "online" ? "Create room" : "Start game"}</Btn>
    </Frame>
  );
}

export function SnakesSetup({ mode, board, onBack, onCreate, onLibrary, onClassic }) {
  const [c, setC] = useState(() => savedConfig("snakes", { ...SNAKES_DEFAULT, timer: 30 }));
  const [names, setNames] = useState(["", "", "", ""]);
  const [mine, setMine] = useState(null);                 // the player's saved and favourite boards
  const [chosen, setChosen] = useState([]);               // codes of the ones a "board" change goes round
  const set = (patch) => setC((x) => ({ ...x, ...patch }));
  const size = board ? `${board.data.w}x${board.data.h}` : "10x10";
  const boardsOn = c.shuffle > 0 && c.change === "board";
  useEffect(() => {
    if (!boardsOn || mine) return;
    Promise.all(["mine", "favourites"].map((scope) => api(`/boards?scope=${scope}`).catch(() => [])))
      .then(([a, b]) => setMine([...a, ...b].filter((x, i, all) => all.findIndex((y) => y.code === x.code) === i)));
  }, [boardsOn, mine]);
  const fitting = (mine || []).filter((b) => `${b.data.w}x${b.data.h}` === size && b.code !== board?.code);
  const start = () => {
    saveConfig("snakes", c);
    const { timer, players, ...config } = c;
    const boards = boardsOn ? fitting.filter((b) => chosen.includes(b.code)).map(({ name, code, data }) => ({ name, code, data })) : [];
    onCreate({ players, names, config, board, boards, rules: { turn_seconds: mode === "local" ? 120 : timer } });
  };
  const top = c.dice === 2 ? "A double" : `A ${c.sides}`;
  return (
    <Frame kind="snakes" mode={mode} onBack={onBack}>
      <div className="board-pick">
        <div><small>Board</small><b>{board ? board.name : "Classic 10 × 10"}</b>
          {board && <small>{board.data.w} × {board.data.h}, {board.data.snakes.length} snakes, {board.data.ladders.length} ladders</small>}</div>
        {board && <button type="button" className="mini ghost" onClick={onClassic}>Classic</button>}
        <button type="button" className="mini" onClick={onLibrary}>Change board</button>
      </div>
      <Players value={c.players} options={[2, 3, 4]} onChange={(n) => set({ players: n })} />
      {mode === "local" && <Names {...{ players: c.players, names, setNames }} />}
      <h3>Rules</h3>
      <Pick label="Pawns each" hint={c.pieces > 1 ? "Bring every pawn to the end to win. After each roll, pick which pawn moves." : "One pawn: first to the end wins."}
        value={c.pieces === 1 || c.pieces === 2 ? c.pieces : -1} onChange={(v) => set({ pieces: v === -1 ? 3 : v })}
        options={[[1, "One pawn"], [2, "Two pawns"], [-1, "Custom"]]} />
      {c.pieces !== 1 && c.pieces !== 2 && <Num label="How many pawns" hint="1 to 4" value={c.pieces} min={1} max={4} onChange={(v) => set({ pieces: v })} />}
      {c.pieces > 1 && <Pick label="Pawns move" hint={c.pawns === "any" ? "After each roll, pick which pawn moves." : "Your next pawn starts only when the one before is home."}
        value={c.pawns} onChange={(v) => set({ pawns: v })} options={[["one", "One after another"], ["any", "Any pawn, you pick"]]} />}
      <Pick label="Finish" value={c.finish} onChange={(v) => set({ finish: v })} options={[["exact", "Exact roll"], ["pass", "Reach or pass it"], ["bounce", "Bounce back"]]} />
      <Pick label="Dice" value={c.dice} onChange={(v) => set({ dice: v })} options={[[1, "One dice"], [2, "Two dice"]]} />
      <Pick label="Numbers on the dice" value={c.sides} onChange={(v) => set({ sides: v })} options={[4, 6, 8, 10, 12].map((n) => [n, `1 to ${n}`])} />
      <Toggle label={`${top} rolls again`} value={c.extra === "max"} onChange={(v) => set({ extra: v ? "max" : "none" })} />
      {c.extra === "max" && <Toggle label="Three in a row cancels the turn" value={c.three_cancel} onChange={(v) => set({ three_cancel: v })} />}
      <Toggle label="Snake bite misses a turn" value={c.snake === "skip"} onChange={(v) => set({ snake: v ? "skip" : "normal" })} />
      <Toggle label="Ladder gives another roll" value={c.ladder === "extra"} onChange={(v) => set({ ladder: v ? "extra" : "normal" })} />
      <Pick label="Match" value={c.best_of} onChange={(v) => set({ best_of: v })} options={[[1, "One game"], [3, "Best of 3"], [5, "Best of 5"]]} />
      {c.best_of === 1 && <Pick label="Game ends" value={c.win} onChange={(v) => set({ win: v })} options={[["places", "When all places are decided"], ["first", "When someone finishes"]]} />}
      <Pick label="Time limit" hint={c.minutes ? "When time is up, the furthest player wins." : ""} value={c.minutes} onChange={(v) => set({ minutes: v })} options={MINUTES} />
      <Pick label="Board changes" hint={!c.shuffle ? "The board stays the same all game." : c.change === "board"
        ? "A new board with new snakes and ladders comes in. Pawns keep their squares." : "Every snake and ladder moves to a new place. Rolls wait while they move."}
        value={c.shuffle ? c.change : "off"} onChange={(v) => set(v === "off" ? { shuffle: 0 } : { change: v, shuffle: c.shuffle || 60 })}
        options={[["off", "Never"], ["move", "Snakes and ladders move"], ["board", "Switch to a new board"]]} />
      {c.shuffle > 0 && (
        <>
          <Pick label={c.change === "board" ? "New board every" : "Move every"} value={SHUFFLES.includes(c.shuffle) ? c.shuffle : -1}
            onChange={(v) => set({ shuffle: v === -1 ? 45 : v })}
            options={[...SHUFFLES.slice(1).map((s) => [s, shuffleText(s)]), [-1, "Custom"]]} />
          {!SHUFFLES.includes(c.shuffle) && <Num label="Every (seconds)" hint="15 to 600" value={c.shuffle} min={15} max={600} onChange={(v) => set({ shuffle: v })} />}
        </>
      )}
      {boardsOn && (
        <div className="snk-themes">
          <b>Your boards ({size.replace("x", " × ")})</b>
          {!mine ? <small className="muted">Loading…</small> : !fitting.length
            ? <small className="muted">No saved {size.replace("x", " × ")} boards yet. Make one in “Create and browse boards”, or star one you like.</small>
            : (
              <div className="chips">
                {fitting.map((b) => {
                  const on = chosen.includes(b.code);
                  return <button key={b.code} type="button" className={on ? "on" : ""} style={{ "--sw": THEMES[b.data.theme]?.bg }}
                    onClick={() => setChosen((x) => (on ? x.filter((k) => k !== b.code) : [...x, b.code].slice(-8)))}><i className="sw" />{b.name}</button>;
                })}
              </div>)}
          {chosen.length > 0 && <small className="muted">The game goes round your board{board ? "" : " (Classic)"} and these, in turn.</small>}
        </div>
      )}
      {boardsOn && !chosen.length && (
        <div className="snk-themes">
          <b>Boards to switch between</b>
          <div className="chips">
            {Object.entries(THEMES).map(([id, t]) => {
              const on = (c.themes || []).includes(id);
              return (
                <button key={id} type="button" className={on ? "on" : ""} style={{ "--sw": t.bg }}
                  onClick={() => { const next = on ? c.themes.filter((x) => x !== id) : [...(c.themes || []), id]; if (next.length >= 2) set({ themes: next }); }}>
                  <i className="sw" />{t.label}
                </button>
              );
            })}
          </div>
        </div>
      )}
      {mode !== "local" && <Pick label="Turn timer" hint="Rolls for you when time runs out" value={c.timer} onChange={(v) => set({ timer: v })} options={TIMER} />}
      <Btn className="primary big" onClick={start}>{mode === "online" ? "Create room" : "Start game"}</Btn>
    </Frame>
  );
}

export function MorrisSetup({ mode, onBack, onCreate }) {
  const [c, setC] = useState(() => savedConfig("morris", { ...MORRIS_DEFAULT, timer: 30 }));
  const [names, setNames] = useState(["", "", "", ""]);
  const set = (patch) => setC((x) => ({ ...x, ...patch }));
  const start = () => {
    saveConfig("morris", c);
    const { timer, ...config } = c;
    onCreate({ players: 2, names, config, rules: { turn_seconds: mode === "local" ? 120 : timer } });
  };
  return (
    <Frame kind="morris" mode={mode} onBack={onBack}>
      <p className="muted mm-rules">2 players, 3 pieces each. Take turns placing them, then slide one along a line to an empty point. Get 3 in a row to win.</p>
      {mode === "local" && <Names {...{ players: 2, names, setNames }} />}
      {mode === "bots" && <Pick label="Computer" value={c.bots} onChange={(v) => set({ bots: v })} options={[["easy", "Easy"], ["medium", "Medium"], ["hard", "Hard"]]} />}
      <h3>Rules</h3>
      <Pick label="Moving" value={c.moves} onChange={(v) => set({ moves: v })} options={[["adjacent", "Along the lines"], ["anywhere", "Jump to any empty point"]]} />
      <Toggle label="Diagonal lines count as 3 in a row" value={c.lines === "all"} onChange={(v) => set({ lines: v ? "all" : "straight" })} />
      <Toggle label="First piece can't go in the middle" value={c.centre === "closed"} onChange={(v) => set({ centre: v ? "closed" : "open" })} />
      <Pick label="Match" value={c.best_of} onChange={(v) => set({ best_of: v })} options={[[1, "One game"], [3, "Best of 3"], [5, "Best of 5"]]} />
      <Pick label="Draw after" hint="Moves without a winner" value={c.limit} onChange={(v) => set({ limit: v })} options={[[20, "20 moves"], [40, "40 moves"], [80, "80 moves"], [200, "200 moves"]]} />
      {mode !== "local" && <Pick label="Turn timer" hint="Moves for you when time runs out" value={c.timer} onChange={(v) => set({ timer: v })} options={TIMER} />}
      <Btn className="primary big" onClick={start}>{mode === "online" ? "Create room" : "Start game"}</Btn>
    </Frame>
  );
}
