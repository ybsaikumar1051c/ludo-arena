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

/** One piece set down: a soft felt thump, a woody body resonance and a tiny click. */
function knock(delay = 0, gain = 1, pitch = 1) {
  const p = pitch * (0.96 + Math.random() * 0.08);
  burst(0.05, { freq: 900 * p, q: 0.9, gain: 0.22 * gain, delay, type: "lowpass" });
  tone(210 * p, 0.11, { type: "sine", gain: 0.28 * gain, delay, to: 150 * p });
  tone(520 * p, 0.06, { type: "triangle", gain: 0.1 * gain, delay, to: 390 * p });
  burst(0.012, { freq: 3800 * p, q: 4, gain: 0.08 * gain, delay });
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
    knock(0.045, 0.7, 1.18);                                // the taken piece knocked over
    burst(0.09, { freq: 1500, q: 1.2, gain: 0.08, delay: 0.05, to: 600 });
  },
  castle() { knock(0, 0.95, 1); knock(0.13, 0.8, 1.12); },
  check() {
    knock(0, 1, 1);
    tone(880, 0.18, { type: "triangle", gain: 0.08, delay: 0.06 });
    tone(1175, 0.3, { type: "triangle", gain: 0.07, delay: 0.14 });
  },
  promote() {
    knock();
    chime([523, 659, 784, 1047], { gap: 0.07, dur: 0.45, gain: 0.07, delay: 0.05 });
    burst(0.4, { freq: 6000, q: 0.7, gain: 0.03, delay: 0.1, type: "highpass" });
  },
  mate() {
    knock(0, 1.2, 0.9);
    chime([392, 494, 587, 784], { gap: 0.13, dur: 0.9, gain: 0.08, type: "triangle", delay: 0.15 });
    tone(98, 1.2, { type: "sine", gain: 0.2, delay: 0.15, to: 82 });
    burst(1.1, { freq: 5000, q: 0.5, gain: 0.03, delay: 0.7, type: "highpass" });
  },
  draw() { chime([523, 440, 523], { gap: 0.16, dur: 0.6, gain: 0.07, type: "sine" }); },
  illegal() { tone(180, 0.12, { type: "square", gain: 0.05, to: 140 }); tone(150, 0.14, { type: "square", gain: 0.04, delay: 0.09, to: 120 }); },
  lowTime() { tone(1320, 0.07, { type: "sine", gain: 0.08 }); tone(1320, 0.07, { type: "sine", gain: 0.06, delay: 0.14 }); },
  lose() { chime([392, 349, 311, 262], { gap: 0.16, dur: 0.7, gain: 0.07, type: "triangle" }); },
};
