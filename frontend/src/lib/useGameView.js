import { useCallback, useRef, useState } from "react";
import { pathPoints, posToPoint } from "./board.js";
import { ROLL_MS } from "./dicePhysics.js";
import { boardFx } from "./fx.js";
import { STEP_MS, rewindMs } from "./motion.js";
import { sound } from "./sound.js";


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
export function useGameView({ onToast: toastNow }) {
  const [view, setView] = useState({ st: null, tokens: {}, rolling: null, dice: {}, busy: false });
  const cur = useRef(view);
  const queue = useRef([]);
  const running = useRef(false);
  const animId = useRef(0);
  const waiting = useRef(null);
  const visit = useRef(0);                  // goes up when the room is left: animations of the old room stop
  const pending = useRef(new Set());        // unfinished waits, released at once when the room is left
  const sleep = useCallback((ms) => new Promise((resolve) => {
    const done = () => { clearTimeout(timer); pending.current.delete(done); resolve(); };
    const timer = setTimeout(done, ms);
    pending.current.add(done);
  }), []);

  // Carrom and snakes boards run their own animation and report back when it is finished.
  const finished = useCallback((key) => { if (waiting.current?.key === key) waiting.current.resolve(); }, []);
  const played = useCallback((key, ms) => new Promise((resolve) => {
    const done = () => { clearTimeout(timer); pending.current.delete(done); resolve(); };
    const timer = setTimeout(done, ms);             // a board that never answers must not freeze the game
    pending.current.add(done);
    waiting.current = { key, resolve: done };
  }), []);

  const setNow = useCallback((fn) => {
    cur.current = fn(cur.current);
    setView(cur.current);
  }, []);

  // Last notable thing that happened, for reaction suggestions
  const eventNow = useCallback((kind, color, extra = {}) => {
    setNow((v) => ({ ...v, event: { id: ++animId.current, kind, color, ...extra } }));
  }, [setNow]);

  const applyNow = useCallback((st) => {
    setNow((v) => ({ ...v, st, tokens: tokensFrom(st), busy: false, shot: null, step: null, banner: null }));
  }, [setNow]);

  const process = useCallback(async (st) => {
    const mine = visit.current;
    const still = (fn) => (...args) => (visit.current === mine ? fn?.(...args) : undefined);
    const [update, apply, event, onToast] = [setNow, applyNow, eventNow, toastNow].map(still);
    const prev = cur.current.st;
    const g = st.game;
    const pg = prev?.game;
    const fresh = !g || !pg || prev.code !== st.code || g.version !== pg.version + 1;
    if (fresh || queue.current.length > 4 || document.hidden) {
      if (g?.last?.type === "roll" || g?.last?.dice) {
        update((v) => ({ ...v, dice: { ...v.dice, [g.last.color]: g.last.faces || g.last.dice } }));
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
    if (last?.type === "timeout" || last?.type === "layout" || last?.type === "pass") {
      if (last.type === "timeout" || last.type === "pass") onToast?.(`${nameOf(st, last.color)} ran out of time`, "warn");
      apply(st);
      return;
    }
    update((v) => ({ ...v, busy: true }));

    if (last.type === "shot") {
      const end = played(g.version, (last.steps / 240) * 1000 + 6000);
      update((v) => ({ ...v, shot: g }));
      await end;
      const who = nameOf(st, last.color);
      if (last.foul) { sound.bad(); if (!g.practice) onToast?.(last.due ? `Foul by ${who}: a coin goes back` : `Foul by ${who}`, "bad"); }
      if (last.queen === "covered") { sound.home(); onToast?.(`${who} won the queen!`, "good"); }
      else if (last.queen === "pocketed") onToast?.(`${who} has the queen. Now cover her!`, "info");
      else if (last.queen === "returned") onToast?.("The queen goes back to the middle", "warn");
      else if (last.wrong) onToast?.(`${who} pocketed the other colour`, "warn");
      if (last.board && !g.over) {
        sound.win();
        update((v) => ({ ...v, banner: { board: last.board } }));
        await sleep(2900);
      }
      apply(st);
      if (g.over) { sound.win(); event("over", last.color); }
      return;
    }

    if (last.type === "pool" || last.type === "fire" || last.type === "chess") {     // pool and battleship boards play their own move
      const end = played(g.version, (last.frames?.length || 0) * 40 + 9000);
      update((v) => ({ ...v, step: { key: g.version, last } }));
      await end;
      if (last.round && !g.over) {
        update((v) => ({ ...v, banner: { round: last.round } }));
        await sleep(2100);
      }
      apply(st);
      if (g.over) { sound.win(); event("over", last.color); }
      return;
    }
    if (last.type === "placed") { apply(st); return; }

    if (last.type === "place" || last.type === "slide") {
      // show the move on the board as it was, before a new round clears it
      const board = [...pg.board];
      if (last.from !== null && last.from !== undefined) board[last.from] = null;
      board[last.to] = last.color;
      update((v) => ({ ...v, step: { key: g.version, last, board } }));
      if (last.type === "place") sound.morris.place(); else sound.morris.slide();
      await sleep(last.type === "slide" ? 520 : 380);
      const who = nameOf(st, last.color);
      if (last.line) {
        if (st.mode === "local" || st.you.includes(last.color)) sound.morris.line(); else sound.morris.lose();
        await sleep(1500);
      } else if (last.draw) {
        sound.morris.draw();
        onToast?.("No winner: it's a draw", "info");
        await sleep(1200);
      }
      if (last.blocked) onToast?.(`${nameOf(st, last.blocked)} can't move, so the turn passes`, "info");
      if (last.round && !g.over) {
        update((v) => ({ ...v, banner: { round: last.round } }));
        await sleep(2100);
      }
      apply(st);
      if (g.over) { if (!g.draw) sound.win(); event("over", last.color); }
      void who;
      return;
    }

    if (last.type === "shuffle") {
      onToast?.(last.change === "board" ? "Here comes a new board!" : "The snakes and ladders are moving!", "info");
      const end = played(g.version, 6000);
      const held = sleep(3100);                       // the server takes rolls again after 2.9 s
      update((v) => ({ ...v, step: { key: g.version, last } }));
      await end;
      await held;
      apply(st);
      return;
    }

    if (last.type === "pick") {                       // snakes: rolled, now a pawn must be picked
      sound.roll();
      update((v) => ({ ...v, rolling: { color: last.color, value: last.faces, n: g.version } }));
      await sleep(ROLL_MS + 40);
      update((v) => ({ ...v, rolling: null, dice: { ...v.dice, [last.color]: last.faces } }));
      apply(st);
      return;
    }

    if (last.type === "step") {
      const faces = last.faces || [last.dice];
      if (!last.picked) {                             // a picked pawn's dice were already shown
        sound.roll();
        update((v) => ({ ...v, rolling: { color: last.color, value: faces, n: g.version } }));
        await sleep(ROLL_MS + 40);
      }
      const end = played(g.version, last.dice * 260 + 5000);
      update((v) => ({ ...v, rolling: null, dice: { ...v.dice, [last.color]: faces }, step: { key: g.version, last } }));
      await end;
      const who = nameOf(st, last.color);
      if (last.cancelled) onToast?.("Three in a row. Turn lost!", "warn");
      if (last.stuck) onToast?.(`${who} needs an exact roll`, "info");
      if (last.skip) onToast?.(`${who} misses the next turn`, "warn");
      if (last.via === "snake") event("captured", last.color, { victims: [last.color] });
      if (last.finished && !g.over) onToast?.(`${who} finished!`, "good");
      else if (last.home && !g.over) onToast?.(`${who} got a pawn home!`, "good");
      if (last.round && !g.over) {
        update((v) => ({ ...v, banner: { round: last.round } }));
        await sleep(2300);
      }
      apply(st);
      if (g.over) { sound.win(); event("over", last.color); }
      return;
    }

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
  }, [applyNow, eventNow, toastNow, played, setNow, sleep]);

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
    visit.current += 1;
    [...pending.current].forEach((done) => done());
    setNow(() => ({ st: null, tokens: {}, rolling: null, dice: {}, busy: false, event: null, shot: null, step: null, banner: null }));
  }, [setNow]);

  return { view, push, reset, finished };
}

function nameOf(st, color) {
  return st.players.find((p) => p.color === color)?.name || color;
}
