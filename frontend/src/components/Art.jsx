// All drawn artwork: the logo, pawns and interface icons. Pure SVG, so it is sharp at any size.
import { COLORS, DARK, HEX, LIGHT } from "../lib/board.js";

/** Gradients shared by every pawn on the page. Rendered once, at the app root. */
export function ArtDefs() {
  return (
    <svg width="0" height="0" style={{ position: "absolute" }} aria-hidden>
      <defs>
        {COLORS.map((c) => (
          <radialGradient key={c} id={`orb-${c}`} cx="0.35" cy="0.28" r="0.8">
            <stop offset="0" stopColor={LIGHT[c]} /><stop offset="0.42" stopColor={HEX[c]} /><stop offset="1" stopColor={DARK[c]} />
          </radialGradient>
        ))}
        {COLORS.map((c) => (
          <linearGradient key={c} id={`cone-${c}`} x1="0" x2="1">
            <stop offset="0" stopColor={HEX[c]} /><stop offset="0.3" stopColor={LIGHT[c]} /><stop offset="0.52" stopColor={HEX[c]} /><stop offset="1" stopColor={DARK[c]} />
          </linearGradient>
        ))}
      </defs>
    </svg>
  );
}

const BODY = "M14.5 22 C14.5 31 9 36 6.5 44 A13.5 5.2 0 0 0 33.5 44 C31 36 25.5 31 25.5 22 Z";

/** A turned-wood style pawn. The white outline keeps it readable on a square of its own colour. */
export function Pawn({ color, className = "", crown, children }) {
  return (
    <svg className={`pawn ${className}`} viewBox="0 0 40 52" aria-hidden>
      <g fill="#fff" stroke="#fff" strokeWidth="4.4" strokeLinejoin="round">
        <path d={BODY} /><circle cx="20" cy="14" r="10" />
      </g>
      <path d={BODY} fill={`url(#cone-${color})`} />
      <path d="M6.9 43 A13.5 5.2 0 0 0 33.1 43 L33.5 45 A13.5 5.2 0 0 1 6.5 45 Z" fill={DARK[color]} />
      <ellipse cx="20" cy="23.4" rx="8" ry="2.7" fill={DARK[color]} />
      <ellipse cx="20" cy="22.4" rx="8" ry="2.7" fill={LIGHT[color]} />
      <circle cx="20" cy="14" r="10" fill={`url(#orb-${color})`} />
      <ellipse cx="16" cy="9.4" rx="3.8" ry="2.3" fill="#fff" opacity="0.75" transform="rotate(-32 16 9.4)" />
      {crown && (
        <path d="M11.5 6.5 L10 -5 L15.5 -0.5 L20 -8 L24.5 -0.5 L30 -5 L28.5 6.5 Z" fill="#ffd34d" stroke="#a86a00" strokeWidth="1.3" strokeLinejoin="round" />
      )}
      {children}
    </svg>
  );
}

// Four game tiles (dice, carrom, snakes, morris) locked round one hub. (Same drawing as public/icons/icon.svg.)
const TILES = [
  { c: "#ff3d52", x: 8, y: 8, dx: -60, dy: -60 },
  { c: "#12b76a", x: 52, y: 8, dx: 60, dy: -60 },
  { c: "#2a86ff", x: 8, y: 52, dx: -60, dy: 60 },
  { c: "#ffbf1f", x: 52, y: 52, dx: 60, dy: 60 },
];

/** Logo mark: four game tiles around a glowing hub. */
export function Mark({ className = "" }) {
  return (
    <svg className={`mark ${className}`} viewBox="0 0 100 100" aria-hidden>
      {TILES.map((t, i) => (
        <g key={t.c} className="mark-quad" style={{ "--i": i, "--dx": `${t.dx}px`, "--dy": `${t.dy}px` }}>
          <rect x={t.x} y={t.y + 3} width="40" height="40" rx="11" fill="rgba(6,10,30,0.35)" />
          <rect x={t.x} y={t.y} width="40" height="40" rx="11" fill={t.c} />
          <rect x={t.x + 3} y={t.y + 3} width="34" height="16" rx="8" fill="rgba(255,255,255,0.22)" />
          {i === 0 && <g fill="#fff">{[[14, 14], [28, 28], [14, 28], [28, 14]].map(([a, b]) => <circle key={`${a}${b}`} cx={t.x + a - 1} cy={t.y + b - 1} r="3.6" />)}</g>}
          {i === 1 && <g fill="none" stroke="#fff" strokeWidth="3.2"><circle cx={t.x + 20} cy={t.y + 20} r="11" /><circle cx={t.x + 20} cy={t.y + 20} r="4.5" fill="#fff" /></g>}
          {i === 2 && <path d={`M${t.x + 9} ${t.y + 30}c6-14 12 6 18-6s4-12 6-12`} fill="none" stroke="#fff" strokeWidth="4.5" strokeLinecap="round" />}
          {i === 3 && <g stroke="#fff" strokeWidth="2.6" fill="none"><path d={`M${t.x + 9} ${t.y + 9}h22v22h-22zM${t.x + 9} ${t.y + 9}l22 22M${t.x + 31} ${t.y + 9}l-22 22`} /><circle cx={t.x + 20} cy={t.y + 20} r="4" fill="#fff" /></g>}
        </g>
      ))}
      <g className="mark-hub">
        <circle cx="50" cy="50" r="15" fill="#0c1636" />
        <circle cx="50" cy="50" r="12" fill="#fff" />
        <path d="M50 41.5l2.6 5.4 5.9.8-4.3 4.1 1 5.9-5.2-2.8-5.2 2.8 1-5.9-4.3-4.1 5.9-.8z" fill="#ffbf1f" />
      </g>
    </svg>
  );
}

export function Wordmark() {
  return (
    <h1 className="wordmark" aria-label="Games Hub">
      <span className="wm-ludo" aria-hidden>
        {"GAMES".split("").map((l, i) => <i key={l} style={{ "--i": i, "--c": ["#ff3d52", "#12b76a", "#ffbf1f", "#2a86ff", "#ff7ad9"][i] }}>{l}</i>)}
      </span>
      <span className="wm-arena" aria-hidden>HUB</span>
    </h1>
  );
}

export function Logo() {
  return <div className="logo"><Mark /><Wordmark /></div>;
}

const PATHS = {
  users: <><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20c0-4 3-6.5 6.5-6.5s6.5 2.5 6.5 6.5M16 4.8a3.5 3.5 0 0 1 0 6.4M18 14c2.200.9 3.500 3 3.500 6" /></>,
  chart: <path d="M5 20v-7M12 20V4M19 20v-10" />,
  palette: <><path d="M12 3a9 9 0 1 0 0 18c1.600 0 2-1 1.600-2.200-.5-1.500.4-2.800 2-2.800H18a3 3 0 0 0 3-3c0-5.500-4-10-9-10Z" /><path d="M7.500 12h.01M10 7.500h.01M15 7.500h.01" /></>,
  back: <path d="M15 5l-7 7 7 7" />,
  close: <path d="M6 6l12 12M18 6L6 18" />,
  gear: <><circle cx="12" cy="12" r="3.200" /><path d="M12 2.800v3M12 18.200v3M2.800 12h3M18.200 12h3M5.500 5.500l2.100 2.100M16.400 16.400l2.100 2.100M18.500 5.500l-2.100 2.100M7.600 16.400l-2.100 2.100" /></>,
  chat: <path d="M4 5h16v11H11l-5 4v-4H4Z" />,
  exit: <path d="M14 4H5v16h9M10 12h11M17 8l4 4-4 4" />,
};

export function Icon({ name }) {
  return (
    <svg className="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.400" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {PATHS[name]}
    </svg>
  );
}
