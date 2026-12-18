import { motion } from "framer-motion";
import { GAMES } from "../lib/games.js";
import { sound } from "../lib/sound.js";
import "../games.css";
import { MorrisIcon } from "./MorrisArt.jsx";

/** Small flat picture of each game, used wherever a game is named. */
export function GameIcon({ kind }) {
  if (kind === "morris") return <MorrisIcon />;
  if (kind === "fight") {
    return (
      <svg className="game-ico" viewBox="0 0 48 48" aria-hidden>
        <defs><linearGradient id="fgbg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#3a1420" /><stop offset="1" stopColor="#120a14" /></linearGradient>
          <radialGradient id="fgl" cx="35%" cy="30%" r="80%"><stop offset="0" stopColor="#ff7a7a" /><stop offset="0.5" stopColor="#d61f2c" /><stop offset="1" stopColor="#7a0c16" /></radialGradient></defs>
        <rect x="2" y="2" width="44" height="44" rx="10" fill="url(#fgbg)" />
        <path d="M8 34l6-4M10 40l7-6M40 14l-6 4M38 8l-7 6" stroke="#ffd23f" strokeWidth="2.4" strokeLinecap="round" />
        <path d="M15 17c0-5 4-8 9-8h4c5 0 8 4 8 9v6c0 6-4 10-10 10h-3c-5 0-8-3-8-7z" fill="url(#fgl)" stroke="#5c0910" strokeWidth="1.5" />
        <path d="M16 22c4-1 8-1 12 0" stroke="#5c0910" strokeWidth="1.4" fill="none" />
        <rect x="17" y="33" width="13" height="7" rx="2" fill="#f4efe6" stroke="#8b8378" strokeWidth="1.2" />
        <ellipse cx="22" cy="14" rx="4" ry="2" fill="rgba(255,255,255,0.45)" transform="rotate(-15 22 14)" />
      </svg>
    );
  }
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
