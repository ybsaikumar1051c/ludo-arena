// Chess sounds, synthesized: felt-bottomed wooden pieces on a wooden board. No files to download.
import { sound } from "./sound.js";

let ctx = null;
let noiseBuf = null;
let bus = null;

function ac() {
  if (!ctx) {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    bus = ctx.createDynamicsCompressor();          // keeps stacked hits from clipping
    bus.threshold.value = -14;
    bus.connect(ctx.destination);
  }
  if (ctx.state === "suspended") ctx.resume();
  return ctx;
}

function play(fn) {
  if (sound.muted) return;
  try { fn(ac()); } catch { /* no audio */ }
}

function noise(a) {
  if (!noiseBuf) {
    noiseBuf = a.createBuffer(1, a.sampleRate, a.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  return noiseBuf;
}

function env(a, t, gain, attack, dur) {
  const g = a.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  g.connect(bus);
  return g;
}

function tone(freq, dur, { type = "sine", gain = 0.15, delay = 0, to = null, attack = 0.005 } = {}) {
  play((a) => {
    const t = a.currentTime + delay;
    const o = a.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
    o.connect(env(a, t, gain, attack, dur));
    o.start(t);
    o.stop(t + dur + 0.03);
  });
}

function burst(dur, { freq = 2000, q = 1, gain = 0.2, delay = 0, type = "bandpass", to = null } = {}) {
  play((a) => {
    const t = a.currentTime + delay;
    const s = a.createBufferSource();
    s.buffer = noise(a);
    const f = a.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(freq, t);
    if (to) f.frequency.exponentialRampToValueAtTime(to, t + dur);
    f.Q.value = q;
    s.connect(f).connect(env(a, t, gain, 0.002, dur));
    s.start(t, Math.random() * 0.5);
    s.stop(t + dur + 0.03);
  });
}

/** One wooden piece set down: a felt-damped "tock" of filtered noise plus the board's low resonant body. */
function knock(delay = 0, gain = 1, pitch = 1) {
  const p = pitch * (0.95 + Math.random() * 0.1);
  burst(0.035, { freq: 1400 * p, q: 1.3, gain: 0.3 * gain, delay });                    // the contact
  burst(0.13, { freq: 330 * p, q: 14, gain: 0.9 * gain, delay });                       // hollow wooden body
  burst(0.09, { freq: 720 * p, q: 10, gain: 0.35 * gain, delay });
  tone(150 * p, 0.09, { type: "sine", gain: 0.26 * gain, delay, to: 105 * p, attack: 0.002 });  // the table under it
  burst(0.008, { freq: 4200 * p, q: 3, gain: 0.07 * gain, delay });
}

/** A bell: a few inharmonic partials ringing down. */
function bell(freq, dur, { gain = 0.08, delay = 0 } = {}) {
  [[1, 1], [2.01, 0.45], [2.76, 0.3], [5.4, 0.12], [8.9, 0.05]].forEach(([m, g], i) => {
    tone(freq * m, dur / (1 + i * 0.6), { type: "sine", gain: gain * g, delay, attack: 0.003 });
  });
}

/** A low gong: slow, beating partials. */
function gong(freq, dur, { gain = 0.16, delay = 0 } = {}) {
  [[1, 1], [1.006, 0.6], [1.49, 0.45], [2.03, 0.35], [2.76, 0.2], [3.6, 0.1]].forEach(([m, g]) => {
    tone(freq * m, dur, { type: "sine", gain: gain * g, delay, attack: 0.02, to: freq * m * 0.985 });
  });
  burst(0.25, { freq: 900, q: 0.8, gain: 0.06, delay, type: "lowpass" });
}

function chime(notes, { gap = 0.09, dur = 0.5, gain = 0.09, type = "sine", delay = 0 } = {}) {
  notes.forEach((f, i) => {
    tone(f, dur, { type, gain, delay: delay + i * gap, attack: 0.01 });
    tone(f * 2, dur * 0.6, { type: "sine", gain: gain * 0.25, delay: delay + i * gap, attack: 0.01 });
  });
}

export const chessSound = {
  select() { burst(0.025, { freq: 2600, q: 3, gain: 0.07 }); tone(700, 0.04, { type: "triangle", gain: 0.04 }); },
  move() { knock(); },
  capture() {
    knock(0, 1.15, 0.92);
    knock(0.07, 0.8, 1.22);                                 // second clack: the taken piece knocked away
    burst(0.1, { freq: 1500, q: 1.2, gain: 0.06, delay: 0.08, to: 600 });
  },
  castle() { knock(0, 0.95, 1); knock(0.17, 0.85, 1.1); },
  check() {
    knock(0, 1, 1);
    bell(1320, 0.9, { gain: 0.06, delay: 0.07 });
  },
  promote() {
    knock();
    chime([523, 659, 784, 1047], { gap: 0.07, dur: 0.45, gain: 0.07, delay: 0.05 });
    burst(0.4, { freq: 6000, q: 0.7, gain: 0.03, delay: 0.1, type: "highpass" });
  },
  mate() {
    knock(0, 1.2, 0.9);
    gong(73, 2.6, { gain: 0.2, delay: 0.18 });
    bell(587, 1.4, { gain: 0.04, delay: 0.5 });
  },
  draw() { chime([523, 440, 523], { gap: 0.16, dur: 0.6, gain: 0.07, type: "sine" }); },
  illegal() { tone(180, 0.12, { type: "square", gain: 0.05, to: 140 }); tone(150, 0.14, { type: "square", gain: 0.04, delay: 0.09, to: 120 }); },
  lowTime() { tone(1320, 0.07, { type: "sine", gain: 0.08 }); tone(1320, 0.07, { type: "sine", gain: 0.06, delay: 0.14 }); },
  lose() { chime([392, 349, 311, 262], { gap: 0.16, dur: 0.7, gain: 0.07, type: "triangle" }); },
};
