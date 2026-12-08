// Reactions players can send in a room. Ids must match backend/app/style.py.
export const REACTION_GROUPS = [
  { key: "funny", icon: "😂", title: "Funny", sfx: "funny", items: [
    { id: "lol", emoji: "😂", label: "LOL!" },
    { id: "rofl", emoji: "🤣", label: "Too funny" },
    { id: "wink", emoji: "😜", label: "Naughty!" },
    { id: "crazy", emoji: "🤪", label: "Crazy!" },
  ] },
  { key: "competitive", icon: "🔥", title: "Competitive", sfx: "fire", items: [
    { id: "fire", emoji: "🔥", label: "On fire!" },
    { id: "cool", emoji: "😎", label: "Cool move" },
    { id: "skull", emoji: "💀", label: "Destroyed!" },
    { id: "king", emoji: "👑", label: "King!" },
  ] },
  { key: "angry", icon: "😡", title: "Angry", sfx: "angry", items: [
    { id: "angry", emoji: "😡", label: "Angry!" },
    { id: "unlucky", emoji: "😭", label: "Unlucky!" },
    { id: "rage", emoji: "🤬", label: "Seriously?" },
    { id: "eyeroll", emoji: "🙄", label: "Really?" },
  ] },
  { key: "celebrate", icon: "🎉", title: "Celebrate", sfx: "party", items: [
    { id: "tada", emoji: "🎉", label: "Celebrate!" },
    { id: "party", emoji: "🥳", label: "Party!" },
    { id: "trophy", emoji: "🏆", label: "Winner!" },
    { id: "clap", emoji: "👏", label: "Well played!" },
  ] },
  { key: "friendly", icon: "👍", title: "Friendly", sfx: "pop", items: [
    { id: "thumbs", emoji: "👍", label: "Nice!" },
    { id: "heart", emoji: "❤️", label: "Love it" },
    { id: "hi", emoji: "👋", label: "Hi all!" },
    { id: "gg", emoji: "🤝", label: "Good game" },
    { id: "pray", emoji: "🙏", label: "Please!" },
    { id: "shock", emoji: "😱", label: "No way!" },
    { id: "think", emoji: "🤔", label: "Hmm…" },
    { id: "sleepy", emoji: "😴", label: "Sleepy…" },
    { id: "slow", emoji: "🐢", label: "Too slow!" },
    { id: "dice", emoji: "🎲", label: "Roll it!" },
    { id: "lucky", emoji: "🍀", label: "Lucky!" },
    { id: "strong", emoji: "💪", label: "Strong!" },
  ] },
];

export const REACTIONS = Object.fromEntries(
  REACTION_GROUPS.flatMap((g) => g.items.map((r) => [r.id, { ...r, sfx: g.sfx }])),
);

export const QUICK_MESSAGES = [
  "😂 Gotcha!", "😭 Nooo!", "🔥 Lucky six!", "🏠 Home sweet home!", "😅 So close!",
  "👑 I'm the champion!", "🍀 Lucky you!", "🤝 Teamwork!", "👋 Hi everyone!", "⏩ Hurry up!",
  "👍 Nice move!", "🙏 Good game", "😬 Oops!", "🎯 Watch out!",
];

/** Message to suggest after something happens in the game (see useGameView `event`). */
export const SUGGEST = {
  capture: "😂 Gotcha!",
  captured: "😭 Nooo!",
  six: "🔥 Lucky six!",
  home: "🏠 Home sweet home!",
  win: "👑 I'm the champion!",
  oppSix: "🍀 Lucky you!",
  teamWin: "🤝 Teamwork!",
};

export const COOLDOWN_MS = 3000;
