// The three games of the app and how their settings read in words.
export const GAMES = {
  ludo: { title: "Ludo", unit: "Captures" },
  carrom: { title: "Carrom", unit: "Coins" },
  snakes: { title: "Snakes & Ladders", short: "Snakes", unit: "Square" },
  morris: { title: "Three Men's Morris", short: "Morris", unit: "Wins" },
  pool: { title: "8-Ball Pool", short: "Pool", unit: "Balls" },
  battleship: { title: "Battleship", short: "Battleship", unit: "Hits" },
  chess: { title: "Chess", unit: "Wins" },
};

export function savedGame() {
  try { const k = localStorage.getItem("game"); return GAMES[k] ? k : "ludo"; } catch { return "ludo"; }
}
export function saveGame(kind) {
  try { localStorage.setItem("game", kind); } catch { /* private mode */ }
}
export function savedConfig(kind, fallback) {
  try { return { ...fallback, ...JSON.parse(localStorage.getItem(`rules:${kind}`) || "{}") }; } catch { return fallback; }
}
export function saveConfig(kind, value) {
  try { localStorage.setItem(`rules:${kind}`, JSON.stringify(value)); } catch { /* private mode */ }
}

// ---------------------------------------------------------------- carrom
// `set` is what picking the style changes; everything can still be adjusted afterwards.
export const CARROM_TYPES = [
  { id: "ffa", title: "Free for all", text: "Pocket any coin, highest score wins", players: [2, 3, 4], teamsOk: true,
    set: { match: "standard", white_points: 1, black_points: 1, queen_points: 3, ownership: "any", scoring: "coins", fouls: "friendly", queen: "cover", boards: 1, target: 0, next_board: "reset" } },
  { id: "knockout", title: "Knockout", text: "Keep your coins each round. No coins left, you are out", players: [2, 3, 4], teamsOk: true,
    set: { match: "knockout", white_points: 1, black_points: 1, queen_points: 1, ownership: "any", scoring: "coins", fouls: "friendly", queen: "cover", next_board: "reset", boards: 1, target: 0 } },
  { id: "singles", title: "Singles", text: "Black against white, official rules", players: [2],
    set: { match: "standard", white_points: 1, black_points: 1, queen_points: 3, ownership: "traditional", scoring: "board", fouls: "official", queen: "cover", boards: 1, target: 0, next_board: "reset" } },
  { id: "doubles", title: "Doubles", text: "2 vs 2, partners sit opposite", players: [4], teams: true,
    set: { match: "standard", white_points: 1, black_points: 1, queen_points: 3, ownership: "traditional", scoring: "board", fouls: "official", queen: "cover", boards: 1, target: 0, next_board: "reset" } },
  { id: "custom", title: "Custom", text: "Choose who owns which colour", players: [2, 3, 4], teamsOk: true,
    set: { match: "standard", white_points: 1, black_points: 1, queen_points: 3, ownership: "custom", scoring: "coins" } },
];

export const CARROM_DEFAULT = {
  type: "ffa", match: "standard", max_rounds: 0, players: 4, teams: false, ownership: "any", colours: "random", queen: "cover", fouls: "friendly", scoring: "coins",
  next_board: "reset", carry_layout: "keep", tiebreak: "queen", bots: "medium", white_points: 1, black_points: 1, queen_points: 3,
  foul_points: 1, boards: 1, target: 0, minutes: 0, rounds: 5, owners: ["white", "black", "both", "both"],
};

export const QUEEN_TEXT = {
  cover: "Pocket the queen, then pocket another of your coins in the same or the next shot to keep her. Otherwise she goes back to the middle.",
  free: "The queen counts as soon as she is pocketed. No cover needed.",
  off: "There is no queen on the board.",
};
export const FOUL_TEXT = {
  official: "Pocketing the striker costs one of your coins. Coins from that shot come back too. If one of them was yours, you shoot again.",
  friendly: "Pocketing the striker ends your turn and that shot's coins come back.",
  points: "Pocketing the striker ends your turn, that shot's coins come back and you lose points.",
};

/** Knockout with coins of different worth: people then hold points, not a number of coins. */
export const koPoints = (c) => c.white_points !== 1 || c.black_points !== 1 || (c.queen !== "off" && c.queen_points !== 1);

export function carromSummary(c, teams) {
  if (!c) return [];
  if (c.match === "knockout") return [
    `Knockout${teams ? ", 2 vs 2" : ""}`, c.max_rounds ? `${c.max_rounds} rounds at most` : "Until one has all the coins",
    koPoints(c) && `White ${c.white_points}, black ${c.black_points}${c.queen === "off" ? "" : `, queen ${c.queen_points}`} points`,
    c.queen === "off" ? "No queen" : c.queen === "cover" ? "Queen needs cover" : "Queen is free",
    c.fouls === "official" ? "Official fouls" : "Friendly fouls", c.minutes > 0 && `${c.minutes} min`,
  ].filter(Boolean);
  const own = { any: "Pocket any coin", traditional: "Black vs white", custom: "Custom colours" }[c.ownership];
  const end = [c.boards > 1 && `${c.boards} boards`, c.target > 0 && `first to ${c.target}`, c.minutes > 0 && `${c.minutes} min`].filter(Boolean).join(" or ") || "One board";
  return [
    own + (teams ? ", 2 vs 2" : ""), end,
    c.queen === "off" ? "No queen" : `Queen ${c.queen_points} pts${c.queen === "cover" ? ", needs cover" : ""}`,
    { official: "Official fouls", friendly: "Friendly fouls", points: `Foul −${c.foul_points}` }[c.fouls],
    c.next_board === "carry" && "Coins carry over",
  ].filter(Boolean);
}

// ---------------------------------------------------------------- snakes & ladders
export const SNAKES_DEFAULT = {
  players: 4, finish: "exact", extra: "max", snake: "normal", ladder: "normal", win: "places",
  dice: 1, sides: 6, minutes: 0, best_of: 1, three_cancel: true, shuffle: 0, pieces: 1, pawns: "one", change: "move",
  themes: ["classic", "cartoon", "jungle", "fantasy", "space", "underwater", "kids", "modern", "festival", "candy"],
};

export const SHUFFLES = [0, 30, 60, 120, 180, 300];
export const shuffleText = (s) => (s % 60 ? `${s} seconds` : s === 60 ? "1 minute" : `${s / 60} minutes`);

export function snakesSummary(c) {
  if (!c) return [];
  return [
    c.dice === 2 ? "Two dice" : c.sides !== 6 && `Dice 1–${c.sides}`,
    { exact: "Exact roll to finish", pass: "Reach or pass the end", bounce: "Bounce back at the end" }[c.finish],
    c.extra === "max" && (c.dice === 2 ? "Doubles roll again" : `${c.sides} rolls again`),
    c.snake === "skip" && "Snake bite: miss a turn", c.ladder === "extra" && "Ladder: roll again",
    c.pieces > 1 && `${c.pieces} pawns each${c.pawns === "any" ? ", pick any" : ", one after another"}`,
    c.shuffle > 0 && (c.change === "board" ? `New board every ${shuffleText(c.shuffle)}` : `Snakes move every ${shuffleText(c.shuffle)}`), c.best_of > 1 && `Best of ${c.best_of}`, c.minutes > 0 && `${c.minutes} min`, c.win === "first" && c.best_of === 1 && "First home wins",
  ].filter(Boolean);
}

// ---------------------------------------------------------------- three men's morris
export const MORRIS_DEFAULT = { moves: "adjacent", lines: "all", centre: "open", best_of: 1, limit: 40, bots: "medium" };

export function morrisSummary(c) {
  if (!c) return [];
  return [
    c.moves === "anywhere" ? "Jump to any empty point" : "Move along the lines",
    c.lines === "straight" ? "Diagonals don't count" : "Diagonals count",
    c.centre === "closed" && "First piece not in the middle",
    c.best_of > 1 ? `Best of ${c.best_of}` : "One game", `Draw after ${c.limit} moves`,
  ].filter(Boolean);
}

export const summary = (kind, config, teams) => (kind === "carrom" ? carromSummary(config, teams) : kind === "snakes" ? snakesSummary(config) : kind === "morris" ? morrisSummary(config)
  : kind === "pool" ? [config?.best_of > 1 ? `Best of ${config.best_of}` : "One rack", config?.rules === "pro" ? "Pro rules" : "Casual rules"]
  : kind === "chess" ? [config?.clock ? `${config.clock} min${config.increment ? ` + ${config.increment}s` : ""}` : "No clock", config?.best_of > 1 && `Best of ${config.best_of}`].filter(Boolean)
  : kind === "battleship" ? [`${config?.size || 10} × ${config?.size || 10}`, config?.weapons === "off" ? "Shots only" : "Special weapons", config?.extra_on_hit !== false && "Hit = shoot again", config?.best_of > 1 && `Best of ${config.best_of}`].filter(Boolean)
  : []);
