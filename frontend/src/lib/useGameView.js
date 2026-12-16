import { useCallback, useRef, useState } from "react";
import { pathPoints, posToPoint } from "./board.js";
import { ROLL_MS } from "./dicePhysics.js";
import { boardFx } from "./fx.js";
import { STEP_MS, rewindMs } from "./motion.js";
import { sound } from "./sound.js";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function tokensFrom(state) {
  const out = {};
  for (const p of state?.players || []) {
    if (p.empty) continue;
    out[p.color] = p.tokens.map((pos) => ({ pos, path: null, anim: 0 }));
  }
  return out;
}

/**
 * Turns the server's state stream into an animated view.
 * Each state is queued; a roll plays the dice tumble, a move hops the token
 * square by square, then captured tokens fly back to base, then the state applies.
 */
export function useGameView({ onToast }) {
  const [view, setView] = useState({ st: null, tokens: {}, rolling: null, dice: {}, busy: false });
  const cur = useRef(view);
  const queue = useRef([]);
  const running = useRef(false);
  const animId = useRef(0);

  const update = useCallback((fn) => {
    cur.current = fn(cur.current);
    setView(cur.current);
  }, []);

  // Last notable thing that happened, for reaction suggestions
  const event = useCallback((kind, color, extra = {}) => {
    update((v) => ({ ...v, event: { id: ++animId.current, kind, color, ...extra } }));
  }, [update]);

  const apply = useCallback((st) => {
    update((v) => ({ ...v, st, tokens: tokensFrom(st), busy: false }));
  }, [update]);

  const process = useCallback(async (st) => {
    const prev = cur.current.st;
    const g = st.game;
    const pg = prev?.game;
    const fresh = !g || !pg || prev.code !== st.code || g.version !== pg.version + 1;
    if (fresh || queue.current.length > 4 || document.hidden) {
      if (g?.last?.type === "roll" || g?.last?.dice) {
        update((v) => ({ ...v, dice: { ...v.dice, [g.last.color]: g.last.dice } }));
      }
      apply(st);
      return;
    }
    const last = g.last;
    if (last?.type === "forfeit") {
      const mine = st.you.includes(last.color);
      if (!mine) {
        sound.capture();
        onToast?.(`${nameOf(st, last.color)} left the game`, "warn");
      }
      apply(st);
      if (g.over && !mine) sound.win();
      return;
    }
    update((v) => ({ ...v, busy: true }));

    if (last.type === "roll") {
      sound.roll();
      update((v) => ({ ...v, rolling: { color: last.color, value: last.dice, n: g.version } }));
      await sleep(ROLL_MS + 40);
      update((v) => ({ ...v, rolling: null, dice: { ...v.dice, [last.color]: last.dice } }));
      if (last.cancelled) onToast?.("Three 6s in a row — turn lost!", "warn");
      apply(st);
      return;
    }

    if (last.type === "move") {
      const { owner, token, from, to } = last;
      const pts = pathPoints(owner, from, to, token);
      const steps = pts.length - 1;
      update((v) => {
        const tokens = { ...v.tokens, [owner]: [...v.tokens[owner]] };
        tokens[owner][token] = { pos: to, path: pts, anim: g.version, kind: "hop" };
        return { ...v, tokens };
      });
      for (let i = 1; i <= steps; i++) {
        sound.step((i * STEP_MS) / 1000 - 0.03);
        setTimeout(() => boardFx.emit({ kind: "land", point: pts[i], color: owner }), i * STEP_MS - 10);
      }
      await sleep(steps * STEP_MS + 80);

      if (last.captured.length) {
        sound.capture();
        boardFx.emit({ kind: "capture", point: posToPoint(owner, to, token), color: owner, victims: last.captured.map((c) => c.color) });
        let back = 0;
        update((v) => {
          const tokens = { ...v.tokens };
          for (const c of last.captured) {
            const route = pathPoints(c.color, c.from, -1, c.token);
            back = Math.max(back, rewindMs(route));
            tokens[c.color] = [...tokens[c.color]];
            tokens[c.color][c.token] = {
              pos: -1, path: route, anim: g.version, kind: "fly",
            };
          }
          return { ...v, tokens };
        });
        await sleep(back + 20);
      }
      if (last.home) {
        sound.home();
        boardFx.emit({ kind: "home", point: posToPoint(owner, to, token), color: owner });
      }
      if (last.finished) onToast?.(`${nameOf(st, last.finished)} brought all tokens home!`, "good");
      apply(st);
      if (g.over) { sound.win(); event("over", owner); }
      return;
    }
    apply(st);
  }, [apply, event, onToast, update]);

  const pump = useCallback(async () => {
    if (running.current) return;
    running.current = true;
    try {
      while (queue.current.length) await process(queue.current.shift());
    } finally {
      running.current = false;
    }
  }, [process]);

  const push = useCallback((st) => {
    queue.current.push(st);
    pump();
  }, [pump]);

  const reset = useCallback(() => {
    queue.current = [];
    update(() => ({ st: null, tokens: {}, rolling: null, dice: {}, busy: false, event: null }));
  }, [update]);

  return { view, push, reset };
}

function nameOf(st, color) {
  return st.players.find((p) => p.color === color)?.name || color;
}
