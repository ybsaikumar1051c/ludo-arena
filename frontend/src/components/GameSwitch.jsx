import { PoolIcon } from "./PoolIcon.jsx";
import { BattleshipIcon } from "./BattleshipIcon.jsx";
import { ChessIcon } from "./ChessIcon.jsx";
import { motion } from "framer-motion";
import { GAMES } from "../lib/games.js";
import { sound } from "../lib/sound.js";
import "../games.css";
import { MorrisIcon } from "./MorrisArt.jsx";

/** Small flat picture of each game, used wherever a game is named. */
export function GameIcon({ kind }) {
  if (kind === "morris") return <MorrisIcon />;
  if (kind === "pool") return <PoolIcon />;
  if (kind === "battleship") return <BattleshipIcon />;
  if (kind === "chess") return <ChessIcon />;
  if (kind === "carrom") {
    return (
      <svg className="game-ico" viewBox="0 0 48 48" aria-hidden>
        <rect x="2" y="2" width="44" height="44" rx="10" fill="#7a3f1d" />
        <rect x="7" y="7" width="34" height="34" rx="4" fill="#f0cf94" />
        {[[9, 9], [39, 9], [9, 39], [39, 39]].map(([x, y]) => <circle key={`${x}${y}`} cx={x} cy={y} r="4" fill="#2a1608" />)}
        <circle cx="19" cy="20" r="5.500" fill="#fff8e8" stroke="#c9a56a" />
        <circle cx="29.500" cy="19" r="5.500" fill="#2d2a32" />
        <circle cx="24" cy="28.500" r="5.500" fill="#e0263f" />
      </svg>
    );
  }
  if (kind === "snakes") {
    return (
      <svg className="game-ico" viewBox="0 0 48 48" aria-hidden>
        <rect x="2" y="2" width="44" height="44" rx="10" fill="#1fa35c" />
        <rect x="24" y="2" width="22" height="22" fill="#ffd34d" /><rect x="2" y="24" width="22" height="22" fill="#ffd34d" />
        <path d="M11 42 20 8M19 42 28 8M13.500 34h8M15.700 26h8M17.800 18h8" stroke="#9a5a23" strokeWidth="3" strokeLinecap="round" fill="none" />
        <path d="M39 9c-9 3-4 10 0 14s2 11-9 14" stroke="#e0263f" strokeWidth="6" strokeLinecap="round" fill="none" />
        <circle cx="39" cy="9" r="4.500" fill="#e0263f" /><circle cx="40" cy="8" r="1.400" fill="#fff" />
      </svg>
    );
  }
  return (
    <svg className="game-ico" viewBox="0 0 48 48" aria-hidden>
      <rect x="2" y="2" width="44" height="44" rx="10" fill="#fff" />
      <path d="M2 24V12A10 10 0 0 1 12 2h12v22z" fill="#12b76a" /><path d="M24 2h12a10 10 0 0 1 10 10v12H24z" fill="#ffbf1f" />
      <path d="M46 24v12a10 10 0 0 1-10 10H24V24z" fill="#2a86ff" /><path d="M24 46H12A10 10 0 0 1 2 36V24h22z" fill="#ff3d52" />
      <circle cx="24" cy="24" r="10" fill="#fff" /><circle cx="24" cy="21" r="4" fill="#ff3d52" /><path d="M18.500 30c1-5 10-5 11 0z" fill="#ff3d52" />
    </svg>
  );
}

/** Pick which game the menu is for. */
export function GameSwitch({ kind, onChange }) {
  return (
    <div className="game-switch" role="tablist" aria-label="Choose a game">
      {Object.entries(GAMES).map(([k, g]) => (
        <button key={k} type="button" role="tab" aria-selected={k === kind} className={k === kind ? "on" : ""}
          onClick={() => { if (k !== kind) { sound.click(); onChange(k); } }}>
          {k === kind && <motion.span layoutId="gamepill" className="gs-pill" transition={{ type: "spring", stiffness: 420, damping: 32 }} />}
          <motion.span className="gs-ico" animate={k === kind ? { rotate: [0, -10, 8, 0], scale: [1, 1.18, 1] } : {}} transition={{ duration: 0.45 }}>
            <GameIcon kind={k} />
          </motion.span>
          <b>{g.short || g.title}</b>
        </button>
      ))}
    </div>
  );
}
