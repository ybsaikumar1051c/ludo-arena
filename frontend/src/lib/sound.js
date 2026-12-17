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
