// Replays shots with the browser's physics and prints where everything ended up (used by test_more_games.py).
import { readFileSync } from "node:fs";
import { createSim, coinBody, strikerBody } from "../../frontend/src/lib/carromPhysics.js";

const shots = JSON.parse(readFileSync(0, "utf8"));
console.log(JSON.stringify(shots.map(({ coins, x, y, vx, vy }) => {
  const pocketed = [];
  const bodies = [...coins.map(coinBody), strikerBody(x, y, vx, vy)];
  const sim = createSim(bodies, (type, b) => type === "pocket" && pocketed.push(b.id));
  while (!sim.done) sim.step();
  return { steps: sim.steps, pocketed, at: bodies.map((b) => [b.x, b.y]) };
})));
