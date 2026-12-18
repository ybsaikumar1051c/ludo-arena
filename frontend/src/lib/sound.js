// Synthesized sound effects (no audio files to download).
let ctx = null;
let noiseBuf = null;
let muted = localStorage.getItem("ludo.muted") === "1";

function ac() {
  if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
  if (ctx.state === "suspended") ctx.resume();
  return ctx;
}

function noise(a) {
  if (!noiseBuf) {
    noiseBuf = a.createBuffer(1, a.sampleRate * 0.5, a.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  return noiseBuf;
}

// Recorded dice (Kenney "Casino Audio", CC0): decoded once, in the background.
const SAMPLES = {
  shake: ["dice-shake-1", "dice-shake-2", "dice-shake-3"],
  throw: ["dice-throw-1", "dice-throw-2", "dice-throw-3"],
};
const buffers = { shake: [], throw: [] };
let loading = null;

function loadSamples() {
  if (loading || typeof OfflineAudioContext === "undefined") return;
  const decoder = new OfflineAudioContext(1, 1, 22050);
  loading = Promise.all(Object.entries(SAMPLES).flatMap(([kind, names]) => names.map((n) =>
    fetch(`/sounds/${n}.wav`)
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(r.status)))
      .then((data) => new Promise((ok, bad) => decoder.decodeAudioData(data, ok, bad)))
      .then((buf) => buffers[kind].push(buf))
      .catch(() => { /* keep the synthesized fallback */ }))));
}
loadSamples();

const pick = (list) => list[Math.floor(Math.random() * list.length)];

function sample(buf, delay, gain, { offset = 0, dur = null, fadeOut = 0 } = {}) {
  safe((a) => {
    const t = a.currentTime + delay;
    const src = a.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = 0.95 + Math.random() * 0.1;     // tiny variation, never identical twice
    const g = a.createGain();
    g.gain.setValueAtTime(gain, t);
    if (dur && fadeOut) {
      g.gain.setValueAtTime(gain, t + dur - fadeOut);
      g.gain.linearRampToValueAtTime(0.0001, t + dur);
    }
    src.connect(g).connect(a.destination);
    src.start(t, offset, dur || undefined);
  });
}

function safe(fn) {
  if (muted) return;
  try { fn(ac()); } catch { /* audio unavailable */ }
}

function tone(freq, dur = 0.08, type = "sine", gain = 0.12, delay = 0, slideTo = null) {
  safe((a) => {
    const t = a.currentTime + delay;
    const o = a.createOscillator();
    const g = a.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(a.destination);
    o.start(t);
    o.stop(t + dur + 0.02);
  });
}

/** Filtered noise burst: clicks, whooshes, pops. */
function hiss(delay, dur, gain, freq, q = 1, sweepTo = null) {
  safe((a) => {
    const t = a.currentTime + delay;
    const src = a.createBufferSource();
    src.buffer = noise(a);
    const f = a.createBiquadFilter();
    f.type = "bandpass";
    f.frequency.setValueAtTime(freq, t);
    if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, t + dur);
    f.Q.value = q;
    const g = a.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + Math.min(0.004, dur / 4));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(a.destination);
    src.start(t, Math.random() * 0.3);
    src.stop(t + dur + 0.02);
  });
}

/** One die hitting a wooden board: a bright click plus a short hollow knock. */
function clack(delay, gain, pitch = 1) {
  hiss(delay, 0.018, gain, 3200 * pitch, 6);
  tone(900 * pitch, 0.045, "triangle", gain * 0.55, delay, 620 * pitch);
}

export const sound = {
  get muted() { return muted; },
  toggle() {
    muted = !muted;
    localStorage.setItem("ludo.muted", muted ? "1" : "0");
    return muted;
  },
  roll() {
    if (buffers.shake.length && buffers.throw.length) {
      // a short shake in the hand, then the throw landing as the dice settle
      sample(pick(buffers.shake), 0, 0.7, { dur: 0.34, fadeOut: 0.08 });
      sample(pick(buffers.throw), 0.26, 0.95);
      return;
    }
    // fallback while the recordings load: synthesized rattle...
    let t = 0;
    for (let i = 0; i < 6; i++) {
      t += 0.035 + Math.random() * 0.03;
      clack(t, 0.05 + Math.random() * 0.03, 1.15 + Math.random() * 0.25);
    }
    // ...then thrown: bounces get further apart and softer, ending in a thud
    const bounces = [0.07, 0.1, 0.13, 0.17];
    bounces.forEach((gap, i) => {
      t += gap;
      clack(t, 0.16 - i * 0.03, 0.9 + Math.random() * 0.15);
    });
    tone(140, 0.09, "sine", 0.12, t + 0.01, 90);
  },
  step(delay = 0) {
    tone(520, 0.05, "triangle", 0.07, delay, 420);
    hiss(delay, 0.015, 0.03, 2500, 4);
  },
  capture() {
    hiss(0, 0.25, 0.12, 600, 0.8, 150);
    tone(520, 0.35, "sawtooth", 0.08, 0, 90);
    tone(160, 0.3, "square", 0.05, 0.05);
  },
  home() {
    // two bright bell strikes (bell = base tone + inharmonic overtones, long ring)
    [[1318, 0], [1760, 0.16]].forEach(([f, d]) => {
      tone(f, 0.9, "sine", 0.13, d);
      tone(f * 2.76, 0.45, "sine", 0.04, d);
      tone(f * 5.4, 0.2, "sine", 0.02, d);
    });
    hiss(0.16, 0.5, 0.025, 7000, 2);        // soft shimmer
  },
  six() {
    hiss(0, 0.3, 0.06, 500, 0.7, 4000);
    tone(880, 0.1, "triangle", 0.09, 0.05); tone(1175, 0.14, "triangle", 0.09, 0.13);
  },
  turn() { tone(740, 0.08, "sine", 0.08); },
  win() { [523, 659, 784, 659, 784, 1046].forEach((f, i) => tone(f, 0.18, "triangle", 0.11, i * 0.13)); },
  click() { tone(900, 0.03, "sine", 0.05); },
  bad() { tone(200, 0.15, "square", 0.06, 0, 120); },

  // reactions, one flavour per category
  react(kind) {
    switch (kind) {
      case "funny":     // boing + giggle
        tone(260, 0.18, "sine", 0.12, 0, 720);
        [0.18, 0.26, 0.34].forEach((d, i) => tone(880 - i * 90, 0.06, "triangle", 0.07, d));
        break;
      case "fire":      // whoosh
        hiss(0, 0.45, 0.14, 300, 0.9, 3500);
        tone(220, 0.3, "sawtooth", 0.03, 0.05, 440);
        break;
      case "angry":     // grumble
        tone(110, 0.32, "sawtooth", 0.08, 0, 80);
        tone(116, 0.32, "square", 0.04, 0.02, 84);
        break;
      case "party":     // party horn + pop + sparkle
        hiss(0, 0.05, 0.16, 1800, 1.2);
        tone(420, 0.35, "sawtooth", 0.06, 0.04, 900);
        [1318, 1568, 2093].forEach((f, i) => tone(f, 0.12, "sine", 0.05, 0.3 + i * 0.07));
        break;
      default:          // soft bubble pop
        tone(480, 0.08, "sine", 0.1, 0, 1300);
        tone(1500, 0.05, "sine", 0.04, 0.06);
    }
  },
};

// ---- carrom: recorded knocks of wood and chips (public/sounds/LICENSE.txt). `power` is 0..1.
const CARROM = { hit: 4, strike: 2, side: 2, pocket: 2 };
const wood = { hit: [], strike: [], side: [], pocket: [] };
let woodLoading = false;
let desk = null;                                 // shared output: keeps a busy break from distorting
const lastPlayed = {};

/** Fetched when a carrom board opens, so the other games don't pay for it. */
sound.loadCarrom = () => {
  if (woodLoading || typeof OfflineAudioContext === "undefined") return;
  woodLoading = true;
  const decoder = new OfflineAudioContext(1, 1, 32000);
  for (const [kind, n] of Object.entries(CARROM)) {
    for (let i = 1; i <= n; i++) {
      fetch(`/sounds/carrom-${kind}-${i}.wav`)
        .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(r.status)))
        .then((data) => new Promise((ok, bad) => decoder.decodeAudioData(data, ok, bad)))
        .then((buf) => wood[kind].push(buf))
        .catch(() => { /* a synthesized click stands in */ });
    }
  }
};

/** Harder hits are louder and brighter; soft touches are dull, as on a real board. */
function knockWood(kind, power, gain, gap = 0) {
  const now = performance.now();
  if (now - (lastPlayed[kind] || -1e4) < gap) return;
  lastPlayed[kind] = now;
  const p = Math.min(1, Math.max(0, power));
  if (!wood[kind].length) { clack(0, 0.04 + p * 0.12, kind === "hit" ? 1 : 0.6); return; }
  safe((a) => {
    if (!desk) {
      desk = a.createDynamicsCompressor();
      desk.threshold.value = -12; desk.ratio.value = 5; desk.attack.value = 0.002; desk.release.value = 0.08;
      desk.connect(a.destination);
    }
    const src = a.createBufferSource();
    src.buffer = pick(wood[kind]);
    src.playbackRate.value = 0.94 + Math.random() * 0.12;
    const tone = a.createBiquadFilter();
    tone.type = "lowpass"; tone.Q.value = 0.4;
    tone.frequency.value = 1600 + 11000 * p;
    const g = a.createGain();
    g.gain.value = gain * (0.12 + 0.88 * Math.pow(p, 0.7));
    src.connect(tone).connect(g).connect(desk);
    src.start();
  });
}
sound.strike = (power = 0.5) => knockWood("strike", 0.3 + power * 0.7, 0.8);
sound.knock = (power = 0.5) => { if (power > 0.015) knockWood("hit", power, 0.85, 14); };
sound.cushion = (power = 0.5) => { if (power > 0.025) knockWood("side", power, 0.75, 25); };
sound.pot = () => knockWood("pocket", 0.75, 0.95);
sound.foul = () => { tone(330, 0.16, "sine", 0.1, 0.1, 290); tone(247, 0.28, "sine", 0.1, 0.26, 205); };

// ---- snakes & ladders: a wooden pawn, marimba notes for ladders, a hiss and a slide for snakes
const PENTA = [523, 587, 659, 784, 880, 1047, 1175, 1319, 1568, 1760, 2093];

/** A soft mallet note: a pure tone with a quiet fourth harmonic, gone in a moment. */
function marimba(freq, delay = 0, gain = 0.12, len = 0.45) {
  safe((a) => {
    const t = a.currentTime + delay;
    const out = a.createGain();
    out.gain.setValueAtTime(0.0001, t);
    out.gain.exponentialRampToValueAtTime(gain, t + 0.006);
    out.gain.exponentialRampToValueAtTime(0.0001, t + len);
    out.connect(a.destination);
    [[1, 1], [3.98, 0.22], [9.9, 0.05]].forEach(([k, g]) => {
      const o = a.createOscillator();
      const og = a.createGain();
      o.frequency.value = freq * k;
      og.gain.setValueAtTime(g, t);
      og.gain.exponentialRampToValueAtTime(0.0001, t + len / (k > 1 ? k * 0.8 : 1));
      o.connect(og).connect(out);
      o.start(t);
      o.stop(t + len + 0.05);
    });
  });
}

/** A recorded wooden tap, slowed down and darkened for a pawn on a board. */
function tap(delay, gain, rate = 0.7, bright = 2600) {
  if (!wood.hit.length) { marimba(180 / rate, delay, gain * 0.5, 0.08); return; }
  safe((a) => {
    const t = a.currentTime + delay;
    const src = a.createBufferSource();
    src.buffer = pick(wood.hit);
    src.playbackRate.value = rate * (0.95 + Math.random() * 0.1);
    const f = a.createBiquadFilter();
    f.type = "lowpass"; f.frequency.value = bright;
    const g = a.createGain();
    g.gain.value = gain;
    src.connect(f).connect(g).connect(a.destination);
    src.start(t);
  });
}

/** A sine that glides from one pitch to another, with a little wobble. */
function glide(from, to, dur, gain, delay = 0, wobble = 0) {
  safe((a) => {
    const t = a.currentTime + delay;
    const o = a.createOscillator();
    o.type = "triangle";
    o.frequency.setValueAtTime(from, t);
    o.frequency.exponentialRampToValueAtTime(to, t + dur);
    if (wobble) {
      const lfo = a.createOscillator();
      const depth = a.createGain();
      lfo.frequency.value = 9;
      depth.gain.value = wobble;
      lfo.connect(depth).connect(o.frequency);
      lfo.start(t); lfo.stop(t + dur + 0.05);
    }
    const g = a.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.05);
    g.gain.setValueAtTime(gain, t + dur * 0.7);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(a.destination);
    o.start(t); o.stop(t + dur + 0.05);
  });
}

sound.snakes = {
  hop(delay = 0) { tap(delay, 0.38, 0.62, 2200); },
  climb(rungs, seconds) {                           // one note higher for every rung
    marimba(392, 0, 0.1, 0.3);
    for (let i = 0; i < rungs; i++) {
      const note = PENTA[Math.min(PENTA.length - 1, Math.round((i / Math.max(1, rungs - 1)) * (PENTA.length - 3)))];
      marimba(note, 0.05 + (i / rungs) * seconds, 0.085, 0.35);
    }
    marimba(PENTA[PENTA.length - 1], seconds + 0.05, 0.09, 0.8);
  },
  bite() {
    hiss(0, 0.5, 0.11, 6200, 1.6, 4200);            // the hiss
    tap(0.02, 0.6, 0.45, 1500);                     // the snap of the jaws
    marimba(233, 0.06, 0.07, 0.25);
  },
  slide(seconds) {                                  // down and down, wobbling like the body
    glide(820, 170, seconds, 0.05, 0.05, 22);
    hiss(0.05, seconds, 0.025, 900, 0.8, 250);
  },
  stuck() { tap(0, 0.4, 0.5, 1600); tap(0.12, 0.3, 0.45, 1400); },
  finish() {
    [0, 2, 4, 5, 7].forEach((n, i) => marimba(PENTA[n] , i * 0.09, 0.11, 0.6));
    marimba(PENTA[10], 0.5, 0.08, 1.2);
    hiss(0.45, 0.7, 0.02, 7000, 2);
  },
  shuffle(seconds = 2.6) {                          // everything lifts, swirls round and settles
    hiss(0, seconds * 0.55, 0.06, 300, 0.7, 2600);
    hiss(seconds * 0.5, seconds * 0.4, 0.05, 2600, 0.7, 300);
    for (let i = 0; i < 9; i++) marimba(PENTA[(i * 3) % PENTA.length], 0.15 + i * seconds * 0.08, 0.05, 0.5);
    tap(seconds - 0.15, 0.5, 0.4, 1200);
    marimba(392, seconds - 0.12, 0.08, 0.6);
  },
};

// ---- carrom: the striker sliding along the baseline before the shot
let slideAt = 0;
let slideTick = 0;
/** `moved` is how far it went (0..1 of the baseline): a soft felt rub, faster moves rub louder, with a tiny tick now and then. */
sound.slideStriker = (moved = 0.02) => {
  const now = performance.now();
  if (now - slideAt < 40) return;
  slideAt = now;
  const p = Math.min(1, Math.abs(moved) * 18);
  hiss(0, 0.07, 0.012 + p * 0.03, 900 + p * 900, 0.9);
  hiss(0, 0.05, 0.006 + p * 0.012, 3400, 2);
  slideTick += Math.abs(moved);
  if (slideTick > 0.06) { slideTick = 0; tone(1500 + Math.random() * 300, 0.018, "triangle", 0.012 + p * 0.015); }
};

// ---- three men's morris: wooden pieces set down and slid along carved lines
/** A heavy round piece landing in a carved hole: a low body thump under the wooden knock. */
function thock(delay, gain, pitch = 1) {
  tone(150 * pitch, 0.09, "sine", gain * 0.32, delay, 70 * pitch);
  tap(delay, gain, 0.5 * pitch, 2200);
}
/** Wood rubbing along a groove. */
function scrape(delay, dur, gain) {
  safe((a) => {
    const t = a.currentTime + delay;
    const src = a.createBufferSource();
    src.buffer = noise(a);
    const f = a.createBiquadFilter();
    f.type = "lowpass"; f.Q.value = 3;
    f.frequency.setValueAtTime(380, t);
    f.frequency.linearRampToValueAtTime(900, t + dur * 0.6);
    f.frequency.linearRampToValueAtTime(500, t + dur);
    const g = a.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.05);
    g.gain.setValueAtTime(gain * 0.8, t + dur * 0.7);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(a.destination);
    src.start(t, Math.random() * 0.3);
    src.stop(t + dur + 0.05);
  });
}
sound.morris = {
  place() { thock(0, 0.75); },
  slide() { tap(0, 0.18, 1.1, 3000); scrape(0.02, 0.36, 0.09); thock(0.38, 0.6, 1.08); },
  pick() { tap(0, 0.3, 1.25, 4200); tone(660, 0.05, "sine", 0.03); },
  drop() { tap(0, 0.25, 0.9, 2600); },
  line() { [0, 4, 7, 12].forEach((n, i) => tone(523 * 2 ** (n / 12), 0.35, "triangle", 0.07, 0.15 + i * 0.09)); tone(1046, 0.6, "sine", 0.05, 0.55); },
  lose() { tone(330, 0.25, "triangle", 0.07, 0.15, 300); tone(262, 0.45, "triangle", 0.07, 0.4, 230); },
  draw() { tone(440, 0.2, "triangle", 0.06, 0.1); tone(440, 0.3, "triangle", 0.05, 0.35); },
  bad() { tone(180, 0.12, "sine", 0.06, 0, 140); },
};

// ---- fights: body blows, whooshes, guards, footsteps, the bell and the crowd
function thump(freq, dur, gain, delay = 0) { tone(freq, dur, "sine", gain, delay, freq * 0.45); }
let crowd = null;
sound.fight = {
  /** A blow that lands. `power` 0..1; `face` for head shots (a sharper slap on top of the thud). */
  hit(power = 0.5, face = false, weapon = false) {
    const p = Math.min(1, Math.max(0.15, power));
    thump(95 + p * 30, 0.14 + p * 0.08, 0.22 + p * 0.25);
    hiss(0, 0.05 + p * 0.05, 0.08 + p * 0.12, face ? 1800 : 700, 0.7);
    if (face) hiss(0, 0.03, 0.06 + p * 0.06, 4200, 1.2);
    if (weapon) tap(0, 0.4 + p * 0.3, 0.75, 3200);
    if (p > 0.7) thump(55, 0.3, 0.2, 0.02);
  },
  swing(heavy = false, weapon = false) {
    hiss(0, heavy ? 0.24 : 0.14, weapon ? 0.05 : 0.03, weapon ? 600 : 500, 1.4, weapon ? 2600 : 1700);
  },
  block(shield = false) {
    if (shield) { [520, 790, 1180].forEach((f, i) => tone(f, 0.35 - i * 0.08, "triangle", 0.05, 0, f * 0.98)); thump(140, 0.08, 0.15); return; }
    thump(170, 0.07, 0.16);
    hiss(0, 0.05, 0.05, 500, 0.8);
  },
  parry() { tone(1250, 0.18, "triangle", 0.07); tone(1870, 0.12, "triangle", 0.05, 0.01); tap(0, 0.35, 1.2, 4000); },
  miss() { hiss(0, 0.12, 0.025, 1200, 1, 400); },
  step(gain = 1) { hiss(0, 0.035, 0.02 * gain, 380, 0.9); },
  land() { thump(80, 0.12, 0.18); hiss(0, 0.06, 0.04, 300, 0.7); },
  fall() { thump(62, 0.35, 0.32); hiss(0, 0.2, 0.06, 260, 0.6); thump(90, 0.12, 0.14, 0.18); },
  jump() { hiss(0, 0.06, 0.02, 600, 1); },
  tired() { tone(220, 0.18, "sine", 0.05, 0, 180); },
  bell(times = 1) {
    for (let i = 0; i < times; i++) {
      const t = i * 0.32;
      tone(1310, 1.1, "sine", 0.09, t); tone(2620, 0.6, "sine", 0.03, t); tone(3480, 0.4, "triangle", 0.015, t);
    }
  },
  /** Crowd murmur under the fight; `cheer()` makes it roar for a moment. */
  crowd(on, kind = "crowd") {
    if (!on) {
      if (crowd) { try { crowd.g.gain.setTargetAtTime(0.0001, crowd.a.currentTime, 0.3); crowd.src.stop(crowd.a.currentTime + 1.2); } catch { /* closed */ } crowd = null; }
      return;
    }
    if (crowd || muted) return;
    safe((a) => {
      const len = a.sampleRate * 2;
      const buf = a.createBuffer(1, len, a.sampleRate);
      const d = buf.getChannelData(0);
      let last = 0;
      for (let i = 0; i < len; i++) { last = last * 0.96 + (Math.random() * 2 - 1) * 0.04; d[i] = last * 6 + (Math.random() * 2 - 1) * 0.05; }
      const src = a.createBufferSource();
      src.buffer = buf; src.loop = true;
      const f = a.createBiquadFilter();
      f.type = "bandpass";
      f.frequency.value = { crowd: 520, city: 260, wind: 380, birds: 900, hum: 140, waves: 420 }[kind] || 500;
      f.Q.value = 0.6;
      const g = a.createGain();
      g.gain.value = 0.0001;
      g.gain.setTargetAtTime(kind === "crowd" ? 0.09 : 0.05, a.currentTime, 0.8);
      src.connect(f).connect(g).connect(a.destination);
      src.start();
      crowd = { a, src, g, f, kind };
    });
  },
  cheer(big = false) {
    if (!crowd) return;
    const { a, g } = crowd;
    const base = crowd.kind === "crowd" ? 0.09 : 0.05;
    g.gain.cancelScheduledValues(a.currentTime);
    g.gain.setTargetAtTime(base * (big ? 3.2 : 1.8), a.currentTime, 0.08);
    g.gain.setTargetAtTime(base, a.currentTime + (big ? 1.6 : 0.6), 0.5);
  },
};
