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

const QUADS = [["yellow", 0.06, 0.06], ["blue", 0.58, 0.06], ["green", 0.06, 0.58], ["red", 0.58, 0.58]];

/** Logo mark: a die whose top face is a Ludo board. (Same drawing as public/icons/icon.svg.) */
export function Mark({ className = "" }) {
  return (
    <svg className={`mark ${className}`} viewBox="8 2 84 94" aria-hidden>
      <path d="M50 10 L84.64 30 L84.64 70 L50 90 L15.36 70 L15.36 30 Z" fill="#fff" stroke="#fff" strokeWidth="9" strokeLinejoin="round" />
      <path d="M15.36 30 L50 50 L50 90 L15.36 70 Z" fill="#dfe6f7" stroke="#dfe6f7" strokeWidth="2" strokeLinejoin="round" />
      <path d="M50 50 L84.64 30 L84.64 70 L50 90 Z" fill="#b4c0e0" stroke="#b4c0e0" strokeWidth="2" strokeLinejoin="round" />
      <g transform="matrix(34.64 20 -34.64 20 50 10)">
        {QUADS.map(([c, x, y], i) => (
          <g key={c} className="mark-quad" style={{ "--i": i }}>
            <rect x={x} y={y} width="0.36" height="0.36" rx="0.07" fill={HEX[c]} />
            <circle cx={x + 0.18} cy={y + 0.18} r="0.09" fill="#fff" />
          </g>
        ))}
      </g>
      <g fill="#101c42">
        <g transform="matrix(34.64 20 0 40 15.36 30)">
          <circle cx="0.26" cy="0.26" r="0.115" /><circle cx="0.5" cy="0.5" r="0.115" /><circle cx="0.74" cy="0.74" r="0.115" />
        </g>
        <g transform="matrix(34.64 -20 0 40 50 50)">
          <circle cx="0.28" cy="0.72" r="0.115" /><circle cx="0.72" cy="0.28" r="0.115" />
        </g>
      </g>
    </svg>
  );
}

export function Wordmark() {
  return (
    <h1 className="wordmark" aria-label="Ludo Arena">
      <span className="wm-ludo" aria-hidden>
        {"LUDO".split("").map((l, i) => <i key={l} style={{ "--i": i, "--c": HEX[COLORS[i]] }}>{l}</i>)}
      </span>
      <span className="wm-arena" aria-hidden>ARENA</span>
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
