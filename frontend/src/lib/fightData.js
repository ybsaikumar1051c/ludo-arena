// What the fight screens need to know about fighters, weapons and moves. The numbers that decide hits
// live on the server (backend/app/fight.py); the frame counts here only time the animations, and match it.

export const TICK = 30;
export const PARTS = ["head", "chest", "stomach", "larm", "rarm", "lleg", "rleg"];
export const PART_NAMES = { head: "Head", chest: "Chest", stomach: "Stomach", larm: "Left arm", rarm: "Right arm", lleg: "Left leg", rleg: "Right leg" };
export const PART_HP = { head: 100, chest: 120, stomach: 110, larm: 90, rarm: 90, lleg: 100, rleg: 100 };

/** Looks: skin, hair, build, and the default outfit; stats as shown on the select screen (0..10). */
export const FIGHTERS = {
  kai: {
    name: "Kai", style: "Kickboxer", special: "Spinning heel kick", stats: { str: 6, spd: 9, sta: 8, def: 5 },
    body: { height: 1.8, width: 0.95, skin: "#c98e65", hair: "#1c1410", hairStyle: "short" },
    look: { top: "#1d1f24", bottom: "#b81d2a", gloves: "#d7262f", shoes: "#202226" }, topless: true,
  },
  brock: {
    name: "Brock", style: "Boxer", special: "Haymaker", stats: { str: 9, spd: 5, sta: 6, def: 8 },
    body: { height: 1.86, width: 1.1, skin: "#8d5a3b", hair: "#120d0a", hairStyle: "buzz" },
    look: { top: "#2a2d33", bottom: "#1f4fb8", gloves: "#1f4fb8", shoes: "#f2f2f2" }, topless: true,
  },
  mira: {
    name: "Mira", style: "Karate", special: "Palm strike", stats: { str: 7, spd: 8, sta: 7, def: 6 },
    body: { height: 1.7, width: 0.88, skin: "#e2b895", hair: "#2b1a12", hairStyle: "ponytail" },
    look: { top: "#f1efe9", bottom: "#f1efe9", gloves: "#e6e1d6", shoes: "#d9cfc0" }, belt: "#151515",
  },
  diego: {
    name: "Diego", style: "Street fighter", special: "Shoulder rush", stats: { str: 8, spd: 7, sta: 7, def: 6 },
    body: { height: 1.78, width: 1.0, skin: "#b07a52", hair: "#2a1d14", hairStyle: "messy" },
    look: { top: "#3d5a3a", bottom: "#2f3a4a", gloves: "#3a3a3a", shoes: "#6b4a2e" },
  },
};

export const WEAPONS = {
  none: { name: "Bare hands", text: "Fast and light", reach: 0, speed: 9, power: 5, guard: 4 },
  gloves: { name: "Boxing gloves", text: "Harder punches, safer guard", reach: 1, speed: 9, power: 6, guard: 6 },
  stick: { name: "Wooden stick", text: "Quick swings, some reach", reach: 5, speed: 7, power: 5, guard: 5 },
  staff: { name: "Training staff", text: "Longest reach, slower", reach: 9, speed: 5, power: 7, guard: 6 },
  sword: { name: "Wooden sword", text: "Strong cuts, good reach", reach: 7, speed: 6, power: 7, guard: 5 },
  shield: { name: "Shield", text: "Best guard and parries", reach: 2, speed: 6, power: 5, guard: 10 },
};

// start-up, active, recovery frames (as on the server)
export const MOVES = {
  jab: [4, 2, 7], cross: [5, 2, 9], hook: [6, 2, 11], upper: [7, 2, 15], body: [5, 2, 10], heavy: [12, 3, 16],
  front: [7, 3, 12], round: [10, 3, 15], low: [6, 2, 11], sweep: [9, 3, 18], jumpkick: [4, 6, 8],
  spin: [11, 4, 16], haymaker: [14, 3, 18], rush: [8, 6, 14], palm: [9, 3, 14],
};
export const WEAPON_FRAMES = { none: [6, 2, 11], gloves: [5, 2, 10], stick: [7, 3, 13], staff: [8, 3, 14], sword: [8, 3, 14], shield: [6, 2, 12] };
export const MOVE_NAMES = {
  jab: "Jab", cross: "Cross", hook: "Hook", upper: "Uppercut", body: "Body punch", heavy: "Heavy punch", front: "Front kick",
  round: "Roundhouse", low: "Low kick", sweep: "Sweep", jumpkick: "Jump kick", spin: "Spin kick", haymaker: "Haymaker",
  rush: "Shoulder rush", palm: "Palm strike", weapon: "Weapon strike",
};

export const LEVELS = [["easy", "Easy"], ["medium", "Medium"], ["hard", "Hard"], ["expert", "Expert"]];
export const DUMMY = [["stand", "Just stands"], ["guard", "Guards"], ["dodge", "Ducks and jumps"], ["fight", "Fights back"]];

export const FIGHT_DEFAULT = { arena: "ring", level: "medium", weapons: "on", dummy: "stand", rounds: 3, seconds: 60 };
export const PICK_DEFAULT = { fighter: "kai", weapon: "none", look: {} };

export function savedPick() {
  try { return { ...PICK_DEFAULT, ...JSON.parse(localStorage.getItem("fight:pick") || "{}") }; } catch { return { ...PICK_DEFAULT }; }
}
export function savePick(p) {
  try { localStorage.setItem("fight:pick", JSON.stringify(p)); } catch { /* private mode */ }
}

// ---------------------------------------------------------------- controls
export const ACTIONS = [
  ["up", "Move forward"], ["down", "Move back"], ["left", "Step left"], ["right", "Step right"],
  ["jump", "Jump"], ["run", "Run"], ["crouch", "Crouch"], ["punch", "Punch"], ["kick", "Kick"], ["heavy", "Heavy attack"],
  ["block", "Block"], ["dodge", "Dodge"], ["special", "Special"], ["weapon", "Weapon attack"],
];
export const KEYS_DEFAULT = {
  up: "KeyW", down: "KeyS", left: "KeyA", right: "KeyD", jump: "Space", run: "ShiftLeft", crouch: "KeyC",
  punch: "KeyJ", kick: "KeyK", heavy: "KeyL", block: "KeyU", dodge: "KeyI", special: "KeyO", weapon: "KeyP",
};
export function savedKeys() {
  try { return { ...KEYS_DEFAULT, ...JSON.parse(localStorage.getItem("fight:keys") || "{}") }; } catch { return { ...KEYS_DEFAULT }; }
}
export function saveKeys(k) {
  try { localStorage.setItem("fight:keys", JSON.stringify(k)); } catch { /* private mode */ }
}
export const keyName = (code) => (code || "").replace(/^Key/, "").replace(/^Digit/, "").replace("Left", " L").replace("Right", " R").replace("Space", "Space");

export function savedQuality() {
  try { return localStorage.getItem("fight:quality") || (matchMedia("(pointer: coarse)").matches ? "medium" : "high"); } catch { return "medium"; }
}
export function saveQuality(q) {
  try { localStorage.setItem("fight:quality", q); } catch { /* private mode */ }
}

export function fightSummary(c) {
  if (!c) return [];
  return [c.rounds > 1 ? `Best of ${c.rounds} rounds` : "One round", `${c.seconds} s rounds`, c.weapons === "off" ? "No weapons" : "Weapons allowed"];
}
