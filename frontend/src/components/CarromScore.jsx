import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { HEX } from "../lib/board.js";
import { koPoints } from "../lib/games.js";
import { Icon } from "./Art.jsx";

const Coin = ({ kind }) => <i className={`coin-dot ${kind}`} aria-hidden />;
const count = (coins, kind) => coins.filter((c) => c.kind === kind).length;

/** Time left in a match with a time limit. */
export function Clock({ endsAt, offset, done, before }) {
  const [, tick] = useState(0);
  useEffect(() => { const id = setInterval(() => tick((x) => x + 1), 1000); return () => clearInterval(id); }, []);
  const s = Math.max(0, Math.round((endsAt - Date.now() - offset) / 1000));
  if (!s && done) return <span className="clock">{done}</span>;
  return <span className="clock">{before}{Math.floor(s / 60)}:{String(s % 60).padStart(2, "0")}</span>;
}

/** Score and coins in a player's panel, where Ludo shows the dice. */
export function CarromPlayer({ g, color }) {
  const side = g.sides.findIndex((s) => s.includes(color));
  const own = g.owners[side];
  const s = g.stats[color];
  if (g.config.match === "knockout") {
    const out = g.knocked.includes(color);
    return (
      <div className={`cp-score ${out ? "cp-out" : ""}`}>
        <motion.b key={g.points[side]} initial={{ scale: 1.5 }} animate={{ scale: 1 }}>{out ? "Out" : g.points[side]}</motion.b>
        <small>{out ? "watching" : <>{koPoints(g.config) ? "points" : <><Coin kind="white" />{g.points[side] === 1 ? "coin" : "coins"}</>}{g.queen_by === color && <span className="pending"> <Coin kind="queen" /></span>}</>}</small>
      </div>
    );
  }
  return (
    <div className="cp-score">
      <motion.b key={g.points[side]} initial={{ scale: 1.5 }} animate={{ scale: 1 }}>{g.points[side]}</motion.b>
      <small>
        {g.config.ownership === "traditional"
          ? <><Coin kind={own} />{g.coins.filter((c) => c.kind === own).length} left</>
          : <>{own !== "black" && <><Coin kind="white" />{s.white}</>} {own !== "white" && <><Coin kind="black" />{s.black}</>}</>}
        {(s.queen > 0 || g.queen_by === color) && <span className={g.queen_by === color ? "pending" : ""}><Coin kind="queen" /></span>}
      </small>
    </div>
  );
}

/** One line under the board: which board, what is left, how it ends. */
export function CarromBar({ g, offset, onOpen }) {
  const c = g.config;
  const ko = c.match === "knockout";
  const queen = g.queen_by ? "Queen needs cover" : null;
  return (
    <button type="button" className="match-bar" onClick={onOpen} title="Show the scoreboard">
      {ko && <span>Round {g.boards.length + 1}{c.max_rounds ? `/${c.max_rounds}` : ""}{g.stake > 0 && `, ${g.stake} each`}</span>}
      {(c.boards > 1 || c.next_board === "carry") && <span>Board {g.boards.length + 1}{c.boards > 1 ? `/${c.boards}` : ""}</span>}
      {c.target > 0 && <span>To {c.target}</span>}
      <span><Coin kind="white" />{count(g.coins, "white")} <Coin kind="black" />{count(g.coins, "black")} {count(g.coins, "queen") > 0 && <Coin kind="queen" />} left</span>
      {queen && <span className="warn">{queen}</span>}
      {g.ends_at && <Clock endsAt={g.ends_at} offset={offset} />}
      <Icon name="chart" />
    </button>
  );
}

export function CarromSheet({ st, onClose }) {
  const g = st.game;
  const name = (c) => st.players.find((p) => p.color === c)?.name || c;
  const order = [...g.sides.keys()].sort((a, b) => g.points[b] - g.points[a]);
  const label = (i) => g.sides[i].map(name).join(" & ");
  return (
    <motion.div className="overlay" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose}>
      <motion.div className="card score-sheet" role="dialog" aria-label="Scoreboard" initial={{ scale: 0.8, y: 30 }} animate={{ scale: 1, y: 0 }} exit={{ scale: 0.9, opacity: 0 }} onClick={(e) => e.stopPropagation()}>
        <div className="card-head"><h2>Scoreboard</h2><button className="back" onClick={onClose} aria-label="Close"><Icon name="close" /></button></div>
        <div className="sheet-scroll">
          <table>
            <thead><tr><th>Player</th><th><Coin kind="white" /></th><th><Coin kind="black" /></th><th>Coins</th><th><Coin kind="queen" /></th><th>Fouls</th><th>{g.config.match === "knockout" ? "Has" : "Points"}</th></tr></thead>
            <tbody>
              {order.flatMap((i, place) => g.sides[i].map((c, k) => (
                <tr key={c}>
                  <td><i className="dot" style={{ background: HEX[c] }} />{name(c)}</td>
                  <td>{g.stats[c].white}</td><td>{g.stats[c].black}</td><td>{g.stats[c].white + g.stats[c].black}</td>
                  <td>{g.stats[c].queen}</td><td>{g.stats[c].fouls}</td>
                  {k === 0 && <td rowSpan={g.sides[i].length} className={place === 0 ? "lead" : ""}>{g.points[i]}</td>}
                </tr>
              )))}
            </tbody>
          </table>
          {g.boards.length > 0 && (
            <>
              <h3>{g.config.match === "knockout" ? "Rounds played" : "Boards played"}</h3>
              <table>
                <thead><tr><th>Board</th>{g.sides.map((_, i) => <th key={i}>{label(i)}</th>)}<th>Left</th></tr></thead>
                <tbody>{g.boards.map((b) => (
                  <tr key={b.n}><td>{b.n}</td>{b.made.map((m, i) => <td key={i} className={b.winner.includes(g.sides[i][0]) ? "lead" : ""}>{m > 0 ? `+${m}` : m}</td>)}
                    <td><Coin kind="white" />{b.left.white} <Coin kind="black" />{b.left.black}</td></tr>
                ))}</tbody>
              </table>
            </>
          )}
        </div>
      </motion.div>
    </motion.div>
  );
}

const REASON = {
  queen_left: "The last coin went in before the queen, so the board goes to the other side.",
  rounds: "Turns are used up.", stalemate: "Nobody pocketed a coin for a long time.", time: "Time is up.",
};

/** Shown for a moment between boards. */
export function RoundBanner({ title, children }) {
  return (
    <motion.div className="round-banner" role="status" initial={{ opacity: 0, scale: 0.6 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.8 }}
      transition={{ type: "spring", stiffness: 300, damping: 20 }}>
      <h2>{title}</h2>{children}
    </motion.div>
  );
}

export function BoardResult({ st, board, carry }) {
  const name = (c) => st.players.find((p) => p.color === c)?.name || c;
  if (st.game.config.match === "knockout") {
    const had = (i) => board.points[i];
    return (
      <RoundBanner title={`Round ${board.n} is over`}>
        <p className="rb-points">{st.game.sides.map((s, i) => <span key={i}>{s.map(name).join(" & ")} <b>{had(i)}</b></span>)}</p>
        {board.out?.length > 0 && <p className="rb-out">{board.out.map(name).join(" & ")} {board.out.length > 1 ? "are" : "is"} out of coins</p>}
        {board.stake > 0 && <p>Next round: everyone puts in {board.stake} {koPoints(st.game.config) ? "points" : board.stake === 1 ? "coin" : "coins"}{board.points.some((p) => p > 0 && p < board.stake) && ", or all they have"}</p>}
      </RoundBanner>
    );
  }
  const left = board.left.white + board.left.black + board.left.queen;
  return (
    <RoundBanner title={board.winner.length ? `${board.winner.map(name).join(" & ")} won board ${board.n}` : `Board ${board.n} is a tie`}>
      {REASON[board.reason] && <p>{REASON[board.reason]}</p>}
      <p className="rb-points">{st.game.sides.map((s, i) => <span key={i}>{s.map(name).join(" & ")} <b>{board.points[i]}</b></span>)}</p>
      {carry && <p>{left} coins stay on the board: <Coin kind="white" />{board.left.white} <Coin kind="black" />{board.left.black}{board.left.queen > 0 && <> <Coin kind="queen" />1</>}</p>}
    </RoundBanner>
  );
}
