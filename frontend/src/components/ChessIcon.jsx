// Chess artwork: a hand-drawn Staunton-style vector set, the game icon and the menu pictures.
// Pieces are drawn in a 100x100 box (one board square), standing on y = 88.

const BASE = "M22 89h56a4 4 0 0 0 4-4v-2a4 4 0 0 0-4-4H22a4 4 0 0 0-4 4v2a4 4 0 0 0 4 4z";
const SHAPES = {
  P: [
    "M40 52c0 11-9 17-12 27h44c-3-10-12-16-12-27z",
    "M37 46h26l-3 7H40z",
    "M50 15a14 14 0 1 1 0 28 14 14 0 1 1 0-28z",
  ],
  R: [
    "M31 79l4-8 2-28h26l2 28 4 8z",
    "M30 43l-3-23h10l1 7h7l1-7h8l1 7h7l1-7h10l-3 23z",
  ],
  N: [
    "M30 79c0-11 5-18 14-25-5 0-10 3-15 6-6 0-9-5-7-11 5-9 12-15 17-23l-1-11 7 6c13-2 27 9 28 30 1 14-2 24-2 34z",
  ],
  B: [
    "M31 79c2-11 9-17 11-24h16c2 7 9 13 11 24z",
    "M37 56h26l-2-7H39z",
    "M50 16c-12 10-16 22-11 33h22c5-11 1-23-11-33z",
    "M50 6a5 5 0 1 1 0 10 5 5 0 1 1 0-10z",
  ],
  Q: [
    "M30 79c3-11 8-17 7-26h26c-1 9 4 15 7 26z",
    "M33 54l-11-27 15 14 1-22 9 20 3-24 3 24 9-20 1 22 15-14-11 27z",
  ],
  K: [
    "M30 79c3-11 8-17 7-26h26c-1 9 4 15 7 26z",
    "M34 54c-8-12-4-24 8-21 2-5 14-5 16 0 12-3 16 9 8 21z",
    "M47 6h6v6h6v6h-6v12h-6V18h-6v-6h6z",
  ],
};
const BALLS = { Q: [[22, 25], [37, 17], [50, 13], [63, 17], [78, 25]] };
// details drawn on top: knight's eye and mane, bishop's slit, collars
const LINES = {
  N: "M45 22c-6 8-13 14-17 22M58 30c6 6 9 15 9 26",
  B: "M54 27l-9 10M38 56h24",
  R: "M36 43h28M34 71h32",
  Q: "M36 53h28M34 71h32",
  K: "M36 53h28M34 71h32M50 34v18",
  P: "M38 53h24",
};

/** The gradients the pieces are painted with. Put it once inside any svg that draws pieces. */
export function ChessDefs() {
  return (
    <defs>
      <linearGradient id="chw" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stopColor="#ffffff" /><stop offset="0.55" stopColor="#f1e9d8" /><stop offset="1" stopColor="#c9b993" />
      </linearGradient>
      <linearGradient id="chb" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stopColor="#6d6876" /><stop offset="0.45" stopColor="#2c2932" /><stop offset="1" stopColor="#0d0c10" />
      </linearGradient>
      <radialGradient id="chshadow"><stop offset="0" stopColor="#000" stopOpacity="0.45" /><stop offset="1" stopColor="#000" stopOpacity="0" /></radialGradient>
    </defs>
  );
}

/** One piece, "wK", "bp" or "bN" style; drawn in a 100x100 box. */
export function ChessPiece({ piece, shadow = true }) {
  const white = piece[0] === "w";
  const kind = piece[1].toUpperCase();
  const fill = white ? "url(#chw)" : "url(#chb)";
  const stroke = white ? "#3b2f22" : "#050406";
  const detail = white ? "rgba(59,47,34,0.55)" : "rgba(255,255,255,0.28)";
  return (
    <g className="ch-shape">
      {shadow && <ellipse cx="50" cy="90" rx="33" ry="7" fill="url(#chshadow)" />}
      <g fill={fill} stroke={stroke} strokeWidth="2.6" strokeLinejoin="round">
        <path d={BASE} />
        {SHAPES[kind].map((d, i) => <path key={i} d={d} />)}
        {(BALLS[kind] || []).map(([x, y]) => <circle key={x} cx={x} cy={y} r="4.5" />)}
      </g>
      <path d={LINES[kind]} stroke={detail} strokeWidth="2.2" fill="none" strokeLinecap="round" />
      {kind === "N" && <circle cx="47" cy="31" r="2.8" fill={stroke} />}
      {/* a soft gloss on the left side */}
      <path d="M30 76c2-6 6-11 9-15" stroke="#fff" strokeOpacity={white ? 0.8 : 0.22} strokeWidth="3" fill="none" strokeLinecap="round" />
    </g>
  );
}

export function ChessIcon() {
  return (
    <svg className="game-ico" viewBox="0 0 48 48" aria-hidden>
      <ChessDefs />
      <rect x="2" y="2" width="44" height="44" rx="10" fill="#b58863" />
      {[0, 1, 2, 3].map((r) => [0, 1, 2, 3].map((f) => (r + f) % 2 === 0 && <rect key={`${r}${f}`} x={4 + f * 10} y={4 + r * 10} width="10" height="10" fill="#f0d9b5" />))}
      <rect x="2" y="2" width="44" height="44" rx="10" fill="none" stroke="#6b4426" strokeWidth="3" />
      <g transform="translate(5 3) scale(0.40)"><ChessPiece piece="bK" shadow={false} /></g>
      <g transform="translate(19 9) scale(0.38)"><ChessPiece piece="wN" shadow={false} /></g>
    </svg>
  );
}

/** Pictures for the four menu buttons: computer, online, friends, pass & play. */
export function ChessMenuArt({ n }) {
  const sets = [["wK", "bQ"], ["bN", "wN"], ["wQ", "bK"], ["wR", "bB"]][n] || ["wK", "bK"];
  return (
    <svg viewBox="0 0 100 100" aria-hidden>
      <ChessDefs />
      <ellipse cx="50" cy="88" rx="40" ry="8" fill="rgba(0,0,0,0.25)" />
      <g transform="translate(4 14) scale(0.62)"><ChessPiece piece={sets[1]} /></g>
      <g transform="translate(32 4) scale(0.78)"><ChessPiece piece={sets[0]} /></g>
    </svg>
  );
}
