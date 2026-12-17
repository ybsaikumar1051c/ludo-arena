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

// ---- carrom: wood on wood. `power` is 0..1.
let lastKnock = 0;
sound.strike = (power = 0.5) => {
  hiss(0, 0.02, 0.06 + power * 0.16, 2100, 3);
  tone(430, 0.06, "triangle", 0.05 + power * 0.1, 0, 250);
};
sound.knock = (power = 0.5) => {                 // coin against coin; many land at once, so thin them out
  const now = performance.now();
  if (now - lastKnock < 22 || power < 0.02) return;
  lastKnock = now;
  const pitch = 0.9 + Math.random() * 0.25;
  hiss(0, 0.014, 0.03 + power * 0.2, 3400 * pitch, 5);
  tone(1250 * pitch, 0.035, "triangle", 0.015 + power * 0.1, 0, 800 * pitch);
};
sound.cushion = (power = 0.5) => {
  if (power < 0.03) return;
  tone(190, 0.07, "triangle", 0.03 + power * 0.14, 0, 110);
  hiss(0, 0.02, 0.02 + power * 0.07, 900, 2);
};
sound.pot = () => {                              // the drop, then a soft landing in the net
  tone(310, 0.12, "sine", 0.13, 0, 95);
  hiss(0.05, 0.07, 0.09, 700, 1.4, 260);
  hiss(0.15, 0.05, 0.05, 1500, 2);
};
