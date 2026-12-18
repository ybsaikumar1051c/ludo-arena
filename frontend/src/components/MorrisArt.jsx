import { HEX, DARK, LIGHT } from "../lib/board.js";

// Points 0..8, left to right and top to bottom, on a 300 x 300 board.
export const AT = [50, 150, 250];
export const point = (i) => [AT[i % 3], AT[Math.floor(i / 3)]];
const EDGES = [[0, 2], [6, 8], [0, 6], [2, 8], [3, 5], [1, 7], [0, 8], [2, 6]];
export const NEIGHBOURS = {
  0: [1, 3, 4], 1: [0, 2, 4], 2: [1, 5, 4], 3: [0, 6, 4], 4: [0, 1, 2, 3, 5, 6, 7, 8],
  5: [2, 8, 4], 6: [3, 7, 4], 7: [6, 8, 4], 8: [7, 5, 4],
};

/** The boards you can play on. Only you see your choice. */
export const MORRIS_BOARDS = [
  { id: "wood", name: "Walnut", bg: ["#d89a5c", "#a8662f"], line: "#4a2610", dot: "#3a1d0a", grain: "rgba(70,30,5,0.16)", rim: "#6b3815" },
  { id: "slate", name: "Slate", bg: ["#56606e", "#2f3640"], line: "#dfe7f0", dot: "#eef3f8", grain: "rgba(255,255,255,0.05)", rim: "#1d2229" },
  { id: "marble", name: "Marble", bg: ["#f7f4ee", "#d9d3c8"], line: "#5d6270", dot: "#3d414d", grain: "rgba(120,110,100,0.22)", rim: "#a79f92" },
  { id: "jade", name: "Jade", bg: ["#2fa37a", "#145c43"], line: "#f2dc9a", dot: "#ffe9a8", grain: "rgba(255,255,255,0.08)", rim: "#0c3a2a" },
  { id: "parchment", name: "Parchment", bg: ["#f3e2b6", "#d4b678"], line: "#7a4318", dot: "#5c300f", grain: "rgba(120,70,20,0.18)", rim: "#8d6430" },
  { id: "neon", name: "Neon", bg: ["#1a1438", "#07051a"], line: "#31e6ff", dot: "#ff4fd8", grain: "rgba(80,220,255,0.06)", rim: "#3a2a8a", glow: true },
];

/** How the pieces look; they keep each player's colour. */
export const MORRIS_PIECES = [
  { id: "classic", name: "Glossy" },
  { id: "stones", name: "River stones" },
  { id: "gems", name: "Gems" },
  { id: "metal", name: "Coins" },
  { id: "candy", name: "Candy" },
  { id: "glow", name: "Glow" },
];

export const boardLook = (id) => MORRIS_BOARDS.find((b) => b.id === id) || MORRIS_BOARDS[0];

/** The board itself: grain, carved lines and the nine holes. */
export function BoardArt({ look, uid = "m" }) {
  const b = boardLook(look);
  return (
    <g>
      <defs>
        <linearGradient id={`${uid}bg`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={b.bg[0]} /><stop offset="1" stopColor={b.bg[1]} />
        </linearGradient>
        {b.glow && (
          <filter id={`${uid}glow`} x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="3" result="b" /><feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge>
          </filter>
        )}
      </defs>
      <rect x="2" y="2" width="296" height="296" rx="26" fill={b.rim} />
      <rect x="10" y="10" width="280" height="280" rx="20" fill={`url(#${uid}bg)`} />
      {[30, 74, 118, 170, 214, 258].map((y, i) => (
        <path key={y} d={`M14 ${y} C 90 ${y + (i % 2 ? 10 : -8)}, 200 ${y + (i % 2 ? -9 : 9)}, 286 ${y + 3}`} stroke={b.grain} strokeWidth={3 + (i % 3)} fill="none" />
      ))}
      <g stroke={b.line} strokeWidth="7" strokeLinecap="round" filter={b.glow ? `url(#${uid}glow)` : undefined}>
        {EDGES.map(([a, c]) => {
          const [x1, y1] = point(a); const [x2, y2] = point(c);
          return <line key={`${a}${c}`} x1={x1} y1={y1} x2={x2} y2={y2} />;
        })}
      </g>
      {Array.from({ length: 9 }, (_, i) => {
        const [x, y] = point(i);
        return (
          <g key={i}>
            <circle cx={x} cy={y} r="15" fill={b.rim} opacity="0.55" />
            <circle cx={x} cy={y} r="10" fill={b.dot} filter={b.glow ? `url(#${uid}glow)` : undefined} />
          </g>
        );
      })}
    </g>
  );
}

/** One piece, drawn around (0, 0) with radius 28. */
export function Piece({ color, set = "classic", uid = "p" }) {
  const c = HEX[color] || color;
  const dark = DARK[color] || "#333";
  const light = LIGHT[color] || "#fff";
  const id = `${uid}${set}${color}`;
  if (set === "stones") {
    return (
      <g>
        <ellipse cx="2" cy="6" rx="29" ry="24" fill="rgba(0,0,0,0.3)" />
        <path d="M-27 2C-28-15-12-26 3-26S29-15 28 1 15 25-1 25-26 19-27 2Z" fill={dark} />
        <path d="M-24 0C-25-13-11-22 3-22S25-13 24 0 13 19-1 19-23 14-24 0Z" fill={c} />
        <ellipse cx="-8" cy="-11" rx="10" ry="5" fill="rgba(255,255,255,0.35)" transform="rotate(-20)" />
        {[[-10, 6], [6, 9], [11, -4], [-2, -2]].map(([x, y]) => <circle key={`${x}${y}`} cx={x} cy={y} r="1.6" fill="rgba(0,0,0,0.18)" />)}
      </g>
    );
  }
  if (set === "gems") {
    const hex = (r) => Array.from({ length: 6 }, (_, k) => `${r * Math.cos((k * Math.PI) / 3 - Math.PI / 6)},${r * Math.sin((k * Math.PI) / 3 - Math.PI / 6)}`).join(" ");
    return (
      <g>
        <polygon points={hex(29)} fill="rgba(0,0,0,0.3)" transform="translate(2 5)" />
        <polygon points={hex(29)} fill={dark} />
        <polygon points={hex(21)} fill={c} />
        <polygon points={`0,-21 18,-10 0,0`} fill={light} opacity="0.75" />
        <polygon points={`0,0 -18,10 0,21`} fill={dark} opacity="0.5" />
        <polygon points={`-18,-10 0,-21 0,0`} fill="#fff" opacity="0.35" />
      </g>
    );
  }
  if (set === "metal") {
    return (
      <g>
        <defs>
          <radialGradient id={id} cx="35%" cy="30%" r="80%"><stop offset="0" stopColor="#fff" stopOpacity="0.9" /><stop offset="0.25" stopColor={light} /><stop offset="1" stopColor={dark} /></radialGradient>
        </defs>
        <circle cx="2" cy="5" r="28" fill="rgba(0,0,0,0.32)" />
        <circle r="28" fill={`url(#${id})`} />
        <circle r="22" fill="none" stroke={dark} strokeWidth="2" strokeDasharray="2 3" />
        <circle r="15" fill={c} stroke={light} strokeWidth="2.5" />
        <path d="M-6 0h12M0-6v12" stroke={dark} strokeWidth="3" strokeLinecap="round" />
      </g>
    );
  }
  if (set === "candy") {
    return (
      <g>
        <defs><clipPath id={id}><circle r="26" /></clipPath></defs>
        <circle cx="2" cy="5" r="28" fill="rgba(0,0,0,0.3)" />
        <circle r="28" fill="#fff" />
        <g clipPath={`url(#${id})`}>
          <circle r="26" fill={c} />
          {[0, 60, 120, 180, 240, 300].map((r) => <path key={r} d="M0 0C10-8 14-18 10-30L-2-30C4-18 2-8 0 0Z" fill="#fff" opacity="0.9" transform={`rotate(${r})`} />)}
        </g>
        <circle r="7" fill={c} stroke="#fff" strokeWidth="2" />
        <ellipse cx="-9" cy="-13" rx="8" ry="4" fill="rgba(255,255,255,0.7)" transform="rotate(-30)" />
      </g>
    );
  }
  if (set === "glow") {
    return (
      <g>
        <defs><filter id={id} x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="5" /></filter></defs>
        <circle r="27" fill={c} filter={`url(#${id})`} opacity="0.85" />
        <circle r="24" fill="#0b0820" stroke={c} strokeWidth="5" />
        <circle r="11" fill={c} />
        <circle r="5" fill="#fff" opacity="0.85" />
      </g>
    );
  }
  return (
    <g>
      <defs>
        <radialGradient id={id} cx="35%" cy="30%" r="75%"><stop offset="0" stopColor={light} /><stop offset="0.45" stopColor={c} /><stop offset="1" stopColor={dark} /></radialGradient>
      </defs>
      <circle cx="2" cy="6" r="28" fill="rgba(0,0,0,0.32)" />
      <circle r="28" fill={dark} />
      <circle r="25" fill={`url(#${id})`} />
      <circle r="15" fill="none" stroke="rgba(255,255,255,0.35)" strokeWidth="2" />
      <ellipse cx="-9" cy="-13" rx="9" ry="5" fill="rgba(255,255,255,0.55)" transform="rotate(-30)" />
    </g>
  );
}

/** Small pictures for the style picker. */
export function BoardPreview({ id, pieces }) {
  return (
    <svg className="look board" viewBox="0 0 300 300" aria-hidden>
      <BoardArt look={id} uid={`pv${id}`} />
      {[[0, "red"], [4, "yellow"], [8, "red"], [5, "yellow"]].map(([i, c]) => {
        const [x, y] = point(i);
        return <g key={i} transform={`translate(${x} ${y})`}><Piece color={c} set={pieces} uid={`pv${id}${i}`} /></g>;
      })}
    </svg>
  );
}
export function PiecesPreview({ id }) {
  return (
    <svg className="look small" viewBox="0 0 140 140" aria-hidden>
      <g transform="translate(44 48)"><Piece color="red" set={id} uid="pp1" /></g>
      <g transform="translate(96 92)"><Piece color="yellow" set={id} uid="pp2" /></g>
    </svg>
  );
}

/** Small picture of the game for menus and tabs. */
export function MorrisIcon() {
  return (
    <svg className="game-ico" viewBox="0 0 48 48" aria-hidden>
      <rect x="2" y="2" width="44" height="44" rx="10" fill="#c98446" />
      <g stroke="#4a2610" strokeWidth="2.6" strokeLinecap="round">
        <path d="M10 10h28v28H10zM24 10v28M10 24h28M10 10l28 28M38 10 10 38" fill="none" />
      </g>
      <circle cx="10" cy="10" r="5.5" fill="#ff3d52" stroke="#b3142b" strokeWidth="1.5" />
      <circle cx="24" cy="24" r="5.5" fill="#ff3d52" stroke="#b3142b" strokeWidth="1.5" />
      <circle cx="38" cy="10" r="5.5" fill="#ffbf1f" stroke="#c27f00" strokeWidth="1.5" />
      <circle cx="10" cy="38" r="5.5" fill="#ffbf1f" stroke="#c27f00" strokeWidth="1.5" />
    </svg>
  );
}
