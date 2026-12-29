// The chess board surface (wood grain, marble, stone, glass, neon) and the style picker panel.
import { memo } from "react";
import { motion } from "framer-motion";
import { BOARDS, PIECE_SETS, setChessLook } from "../lib/chessStyles.js";
import { ChessDefs, ChessPiece } from "./ChessIcon.jsx";

const FILES = "abcdefgh";

/** Path of the dark (odd) or light squares, for clipping a texture to them. */
function squaresPath(dark) {
  let d = "";
  for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) if (((r + c) % 2 === 1) === dark) d += `M${c * 100} ${r * 100}h100v100h-100z`;
  return d;
}
const DARK = squaresPath(true);
const LIGHT = squaresPath(false);

// A turbulence texture turned into coloured, see-through streaks. `table` shapes the bands.
function Noise({ id, freq, oct = 3, seed = 2, rgb, table, type = "fractalNoise" }) {
  const [r, g, b] = rgb;
  return (
    <filter id={id} x="0" y="0" width="800" height="800" filterUnits="userSpaceOnUse" colorInterpolationFilters="sRGB">
      <feTurbulence type={type} baseFrequency={freq} numOctaves={oct} seed={seed} />
      <feColorMatrix type="matrix" values={`0 0 0 0 ${r} 0 0 0 0 ${g} 0 0 0 0 ${b} 1 0 0 0 0`} />
      <feComponentTransfer><feFuncA type="table" tableValues={table} /></feComponentTransfer>
    </filter>
  );
}
const hex = (h) => [1, 3, 5].map((i) => (parseInt(h.slice(i, i + 2), 16) / 255).toFixed(3));

function Texture({ b }) {
  const L = <path d={LIGHT} />;
  const D = <path d={DARK} />;
  const id = `cbs-${b.id}`;
  if (b.tex === "wood") {
    // grain runs across on light squares and down on dark ones, like a real inlaid board
    const ink = hex(b.id === "maple" ? "#8a5a22" : "#3a1c08");
    return (
      <>
        <defs>
          <Noise id={`${id}-h`} freq="0.006 0.11" oct={4} seed={7} rgb={ink} table="0 0.05 0.35 0.08 0.45 0.1 0.3 0.05" />
          <Noise id={`${id}-v`} freq="0.11 0.006" oct={4} seed={3} rgb={ink} table="0 0.06 0.4 0.1 0.5 0.1 0.35 0.05" />
          <Noise id={`${id}-f`} freq="0.9 0.02" oct={1} seed={5} rgb={ink} table="0 0 0.25 0" />
          <clipPath id={`${id}-cl`}>{L}</clipPath>
          <clipPath id={`${id}-cd`}>{D}</clipPath>
        </defs>
        <g clipPath={`url(#${id}-cl)`} opacity="0.55"><rect width="800" height="800" filter={`url(#${id}-h)`} /></g>
        <g clipPath={`url(#${id}-cd)`} opacity="0.7"><rect width="800" height="800" filter={`url(#${id}-v)`} /></g>
        <rect width="800" height="800" filter={`url(#${id}-f)`} opacity="0.35" />
        <rect width="800" height="800" fill="url(#cbs-sheen)" />
      </>
    );
  }
  if (b.tex === "marble") {
    return (
      <>
        <defs>
          <Noise id={`${id}-vl`} freq="0.007" oct={5} seed={11} rgb={hex("#6f7472")} table="0 0 0 0.05 0.75 0.05 0 0 0" />
          <Noise id={`${id}-vd`} freq="0.008" oct={5} seed={4} rgb={hex("#f4fbf8")} table="0 0 0 0.05 0.6 0.05 0 0 0" />
          <Noise id={`${id}-c`} freq="0.012" oct={3} seed={9} rgb={hex("#ffffff")} table="0 0.25 0" />
          <clipPath id={`${id}-cl`}>{L}</clipPath>
          <clipPath id={`${id}-cd`}>{D}</clipPath>
        </defs>
        <g clipPath={`url(#${id}-cl)`}><rect width="800" height="800" filter={`url(#${id}-vl)`} opacity="0.7" /></g>
        <g clipPath={`url(#${id}-cd)`}>
          <rect width="800" height="800" filter={`url(#${id}-c)`} opacity="0.5" />
          <rect width="800" height="800" filter={`url(#${id}-vd)`} opacity="0.65" />
        </g>
        <rect width="800" height="800" fill="url(#cbs-gloss)" />
      </>
    );
  }
  if (b.tex === "stone") {
    return (
      <>
        <defs>
          <Noise id={`${id}-s`} freq="0.35" oct={2} seed={1} rgb={hex("#2a2824")} table="0 0 0.1 0.45" />
          <Noise id={`${id}-m`} freq="0.02" oct={3} seed={6} rgb={hex("#ffffff")} table="0 0.28 0" />
        </defs>
        <rect width="800" height="800" filter={`url(#${id}-m)`} />
        <rect width="800" height="800" filter={`url(#${id}-s)`} opacity="0.7" />
        <path d={Array.from({ length: 7 }, (_, i) => `M${(i + 1) * 100} 0v800M0 ${(i + 1) * 100}h800`).join("")} stroke="#3c3a35" strokeOpacity="0.55" strokeWidth="3" />
        <path d={Array.from({ length: 7 }, (_, i) => `M${(i + 1) * 100 + 2} 0v800M0 ${(i + 1) * 100 + 2}h800`).join("")} stroke="#fff" strokeOpacity="0.18" strokeWidth="1.5" />
      </>
    );
  }
  if (b.tex === "glass") {
    return (
      <>
        {Array.from({ length: 64 }, (_, i) => (
          <path key={i} d={`M${(i % 8) * 100 + 3} ${Math.floor(i / 8) * 100 + 97}V${Math.floor(i / 8) * 100 + 3}H${(i % 8) * 100 + 97}`}
            stroke="#fff" strokeOpacity="0.55" strokeWidth="2.5" fill="none" />
        ))}
        <rect width="800" height="800" fill="url(#cbs-ice)" />
      </>
    );
  }
  if (b.tex === "neon") {
    const grid = Array.from({ length: 9 }, (_, i) => `M${i * 100} 0v800M0 ${i * 100}h800`).join("");
    return (
      <>
        <defs>
          <filter id="cbs-glow" x="-5%" y="-5%" width="110%" height="110%"><feGaussianBlur stdDeviation="4" /></filter>
          <linearGradient id="cbs-neon" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#3ff3ff" /><stop offset="1" stopColor="#ff4fd8" /></linearGradient>
        </defs>
        <path d={grid} stroke="url(#cbs-neon)" strokeWidth="6" opacity="0.6" filter="url(#cbs-glow)" />
        <path d={grid} stroke="url(#cbs-neon)" strokeWidth="1.6" opacity="0.9" />
      </>
    );
  }
  if (b.tex === "vinyl") return <rect width="800" height="800" fill="url(#cbs-sheen)" />;
  return <rect width="800" height="800" fill="url(#cbs-sheen)" />;
}

/** The static board picture: squares, texture and coordinates. Drawn apart from the pieces so it never repaints. */
export const BoardSurface = memo(function BoardSurface({ board: b, flip, coords }) {
  return (
    <svg className="ch-surface" viewBox="0 0 800 800" aria-hidden>
      <defs>
        <linearGradient id="cbs-sheen" x1="0" y1="0" x2="1" y2="0.4">
          <stop offset="0" stopColor="#fff" stopOpacity="0.1" /><stop offset="0.5" stopColor="#000" stopOpacity="0.04" /><stop offset="1" stopColor="#fff" stopOpacity="0.07" />
        </linearGradient>
        <linearGradient id="cbs-gloss" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity="0.22" /><stop offset="0.35" stopColor="#fff" stopOpacity="0.02" /><stop offset="0.7" stopColor="#000" stopOpacity="0.03" /><stop offset="1" stopColor="#000" stopOpacity="0.12" />
        </linearGradient>
        <linearGradient id="cbs-ice" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity="0.45" /><stop offset="0.3" stopColor="#fff" stopOpacity="0.05" /><stop offset="0.42" stopColor="#fff" stopOpacity="0.3" />
          <stop offset="0.5" stopColor="#fff" stopOpacity="0" /><stop offset="1" stopColor="#3a7fb0" stopOpacity="0.15" />
        </linearGradient>
      </defs>
      <rect width="800" height="800" fill={b.light} />
      <path d={DARK} fill={b.dark} />
      <Texture b={b} />
      {coords && Array.from({ length: 8 }, (_, i) => {
        const rank = flip ? i + 1 : 8 - i;
        const file = flip ? FILES[7 - i] : FILES[i];
        const darkRank = i % 2 === 1;           // column 0, row i
        const darkFile = (7 + i) % 2 === 1;     // row 7, column i
        return (
          <g key={i} className="ch-coord">
            <text x="6" y={i * 100 + 22} fill={darkRank ? b.coordD : b.coordL}>{rank}</text>
            <text x={i * 100 + 93} y="793" textAnchor="end" fill={darkFile ? b.coordD : b.coordL}>{file}</text>
          </g>
        );
      })}
    </svg>
  );
});

function Mini({ b }) {
  return (
    <svg viewBox="0 0 44 44" aria-hidden>
      <rect width="44" height="44" rx="6" fill="#000" />
      <rect x="2" y="2" width="40" height="40" fill={b.light} />
      {[0, 1, 2, 3].map((r) => [0, 1, 2, 3].map((c) => (r + c) % 2 === 1 && <rect key={`${r}${c}`} x={2 + c * 10} y={2 + r * 10} width="10" height="10" fill={b.dark} />))}
      {b.tex === "neon" && <path d="M2 12h40M2 22h40M2 32h40M12 2v40M22 2v40M32 2v40" stroke="#3ff3ff" strokeWidth="0.8" />}
      {b.tex === "marble" && <path d="M2 30C12 22 18 30 26 18S38 10 42 6" stroke="#fff" strokeOpacity="0.6" strokeWidth="0.8" fill="none" />}
      {b.tex === "wood" && <path d="M2 7h40M2 16c10-1 20 1 40 0M2 27h40M2 37c14 1 26-1 40 0" stroke="#3a1c08" strokeOpacity="0.2" strokeWidth="0.8" fill="none" />}
    </svg>
  );
}

function Toggle({ on, label, onClick }) {
  return (
    <button type="button" className={`ch-toggle${on ? " on" : ""}`} onClick={onClick} aria-pressed={on}>
      <i /><span>{label}</span>
    </button>
  );
}

/** The style picker: boards, piece sets and view options. */
export function StylePanel({ look, onClose }) {
  return (
    <motion.div className="ch-panel-back" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose}>
      <motion.div className="ch-panel" role="dialog" aria-label="Board and pieces"
        initial={{ y: 30, scale: 0.94, opacity: 0 }} animate={{ y: 0, scale: 1, opacity: 1 }} exit={{ y: 20, scale: 0.96, opacity: 0 }}
        transition={{ type: "spring", stiffness: 380, damping: 30 }} onClick={(e) => e.stopPropagation()}>
        <header><b>Board &amp; pieces</b><button type="button" className="ch-x" onClick={onClose} aria-label="Close">✕</button></header>
        <h4>Board</h4>
        <div className="ch-grid boards">
          {BOARDS.map((b) => (
            <button key={b.id} type="button" className={look.board.id === b.id ? "on" : ""} onClick={() => setChessLook({ board: b.id })}>
              <Mini b={b} /><span>{b.name}</span>
            </button>
          ))}
        </div>
        <h4>Pieces</h4>
        <div className="ch-grid sets">
          {PIECE_SETS.map((s) => (
            <button key={s.id} type="button" className={look.pieces === s.id ? "on" : ""} onClick={() => setChessLook({ pieces: s.id })}>
              <svg viewBox="0 0 100 60" aria-hidden>
                <ChessDefs />
                <g transform="translate(-4 -2) scale(0.6)"><ChessPiece piece="wK" set={s.id} /></g>
                <g transform="translate(42 4) scale(0.56)"><ChessPiece piece="bN" set={s.id} /></g>
              </svg>
              <span>{s.name}</span>
            </button>
          ))}
        </div>
        <div className="ch-toggles">
          <Toggle on={look.tilt} label="3D view" onClick={() => setChessLook({ tilt: !look.tilt })} />
          <Toggle on={look.coords} label="Coordinates" onClick={() => setChessLook({ coords: !look.coords })} />
          <Toggle on={look.arrows} label="Last-move arrow" onClick={() => setChessLook({ arrows: !look.arrows })} />
        </div>
      </motion.div>
    </motion.div>
  );
}
