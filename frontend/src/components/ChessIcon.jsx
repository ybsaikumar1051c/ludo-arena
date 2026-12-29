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

const lg = (id, stops, [x1, y1, x2, y2] = [0, 0, 1, 1]) => (
  <linearGradient key={id} id={id} x1={x1} y1={y1} x2={x2} y2={y2}>
    {stops.map(([o, c, a = 1]) => <stop key={o} offset={o} stopColor={c} stopOpacity={a} />)}
  </linearGradient>
);
const H = [0, 0, 1, 0];          // left to right: a turned (round) piece's shading
const V = [0, 0, 0, 1];

/** The gradients the pieces are painted with. Put it once inside any svg that draws pieces. */
export function ChessDefs() {
  return (
    <defs>
      {lg("chw", [[0, "#ffffff"], [0.55, "#f1e9d8"], [1, "#c9b993"]])}
      {lg("chb", [[0, "#6d6876"], [0.45, "#2c2932"], [1, "#0d0c10"]])}
      <radialGradient id="chshadow"><stop offset="0" stopColor="#000" stopOpacity="0.5" /><stop offset="1" stopColor="#000" stopOpacity="0" /></radialGradient>
      {/* Staunton: ivory and ebony, lit from the upper left */}
      {lg("chs-w", [[0, "#fffdf6"], [0.5, "#f2e6cb"], [1, "#c7ad7c"]], V)}
      {lg("chs-b", [[0, "#4b4650"], [0.5, "#1d1a21"], [1, "#060507"]], V)}
      {lg("chs-turn", [[0, "#000", 0.32], [0.2, "#000", 0.05], [0.34, "#fff", 0.55], [0.46, "#fff", 0.08], [0.78, "#000", 0.12], [1, "#000", 0.45]], H)}
      {lg("chs-turnb", [[0, "#000", 0.4], [0.22, "#fff", 0.04], [0.34, "#fff", 0.32], [0.46, "#fff", 0.04], [0.8, "#000", 0.2], [1, "#000", 0.55]], H)}
      {/* Wood: boxwood and rosewood */}
      {lg("chwd-w", [[0, "#f6dfae"], [0.5, "#e0b675"], [1, "#a9773a"]])}
      {lg("chwd-b", [[0, "#8c4528"], [0.5, "#5a2412"], [1, "#2b0f06"]])}
      <pattern id="chwd-grain" width="100" height="22" patternUnits="userSpaceOnUse">
        <path d="M0 4c20-3 30 4 50 1s30-4 50 0M0 11c15 2 35-3 55 0s30 3 45-1M0 18c25-3 40 3 60 0s28-2 40 1" fill="none" stroke="#3a1a08" strokeOpacity="0.28" strokeWidth="1.3" />
      </pattern>
      {/* Metal: polished gold and silver, banded like real reflections */}
      {lg("chm-w", [[0, "#fff6c8"], [0.22, "#f2c84b"], [0.42, "#fff1b0"], [0.6, "#c98f1e"], [0.82, "#f6d36a"], [1, "#7a4d0a"]], H)}
      {lg("chm-b", [[0, "#ffffff"], [0.22, "#b9bfc9"], [0.42, "#f4f6f9"], [0.6, "#7d8594"], [0.82, "#c7ccd5"], [1, "#454b56"]], H)}
      {lg("chm-shade", [[0, "#fff", 0.25], [0.5, "#fff", 0], [1, "#000", 0.35]], V)}
    </defs>
  );
}

// how each set paints white and black: body fill, outline, carved detail lines, highlight, an overlay
const PAINT = {
  classic: {
    w: { fill: "url(#chw)", stroke: "#3b2f22", detail: "rgba(59,47,34,0.55)", gloss: 0.8 },
    b: { fill: "url(#chb)", stroke: "#050406", detail: "rgba(255,255,255,0.28)", gloss: 0.22 },
  },
  staunton: {
    w: { fill: "url(#chs-w)", over: "url(#chs-turn)", stroke: "#5a4527", sw: 2.2, detail: "rgba(90,66,30,0.6)", carve: "rgba(255,255,255,0.9)", gloss: 0.95 },
    b: { fill: "url(#chs-b)", over: "url(#chs-turnb)", stroke: "#000", sw: 2.2, detail: "rgba(0,0,0,0.85)", carve: "rgba(255,255,255,0.22)", gloss: 0.35 },
  },
  wood: {
    w: { fill: "url(#chwd-w)", over: "url(#chwd-grain)", over2: "url(#chs-turn)", stroke: "#6b4519", sw: 2.2, detail: "rgba(90,50,10,0.6)", gloss: 0.6 },
    b: { fill: "url(#chwd-b)", over: "url(#chwd-grain)", over2: "url(#chs-turnb)", stroke: "#1c0a03", sw: 2.2, detail: "rgba(255,200,160,0.25)", gloss: 0.3 },
  },
  metal: {
    w: { fill: "url(#chm-w)", over: "url(#chm-shade)", stroke: "#6a4207", sw: 2.2, detail: "rgba(110,70,0,0.6)", carve: "rgba(255,250,220,0.8)", gloss: 0.9 },
    b: { fill: "url(#chm-b)", over: "url(#chm-shade)", stroke: "#363b45", sw: 2.2, detail: "rgba(40,45,55,0.6)", carve: "rgba(255,255,255,0.8)", gloss: 0.9 },
  },
  flat: {
    w: { fill: "#fbfaf7", stroke: "#1e1e22", sw: 3.4, detail: "#1e1e22", gloss: 0 },
    b: { fill: "#2a2a30", stroke: "#0b0b0d", sw: 3.4, detail: "#f2f2f2", gloss: 0 },
  },
};

/** One piece, "wK", "bp" or "bN" style; drawn in a 100x100 box. `set` picks the piece set. */
export function ChessPiece({ piece, shadow = true, set = "classic" }) {
  const white = piece[0] === "w";
  const kind = piece[1].toUpperCase();
  const p = (PAINT[set] || PAINT.classic)[white ? "w" : "b"];
  const body = (props) => (
    <g {...props}>
      <path d={BASE} />
      {SHAPES[kind].map((d, i) => <path key={i} d={d} />)}
      {(BALLS[kind] || []).map(([x, y]) => <circle key={x} cx={x} cy={y} r="4.5" />)}
    </g>
  );
  return (
    <g className="ch-shape">
      {shadow && <ellipse className="ch-shadow" cx="50" cy="89" rx="34" ry="7.5" fill="url(#chshadow)" />}
      {body({ fill: p.fill, stroke: p.stroke, strokeWidth: p.sw || 2.6, strokeLinejoin: "round" })}
      {p.over && body({ fill: p.over, stroke: "none" })}
      {p.over2 && body({ fill: p.over2, stroke: "none" })}
      {p.over && body({ fill: "none", stroke: p.stroke, strokeWidth: p.sw || 2.6, strokeLinejoin: "round" })}
      {p.carve && <path d={LINES[kind]} stroke={p.carve} strokeWidth="2.2" fill="none" strokeLinecap="round" transform="translate(0.9 1.1)" />}
      <path d={LINES[kind]} stroke={p.detail} strokeWidth="2.2" fill="none" strokeLinecap="round" />
      {kind === "N" && <circle cx="47" cy="31" r="2.8" fill={set === "flat" ? p.detail : p.stroke} />}
      {p.gloss > 0 && <path d="M30 76c2-6 6-11 9-15" stroke="#fff" strokeOpacity={p.gloss} strokeWidth="3" fill="none" strokeLinecap="round" />}
      {set === "staunton" || set === "metal" ? <ellipse cx="38" cy="84" rx="9" ry="1.6" fill="#fff" opacity={white ? 0.7 : 0.25} /> : null}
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
