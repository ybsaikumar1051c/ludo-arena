// Battleship sound effects, synthesized: launches, shell whistles, explosions, splashes, sonar pings.
import { sound } from "./sound.js";

let ctx = null;
let noiseBuf = null;
let master = null;

function ac() {
  if (!ctx) {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createDynamicsCompressor();
    master.threshold.value = -14;
    master.ratio.value = 4;
    master.connect(ctx.destination);
  }
  if (ctx.state === "suspended") ctx.resume();
  return ctx;
}

function noise(a) {
  if (!noiseBuf) {
    noiseBuf = a.createBuffer(1, a.sampleRate * 2, a.sampleRate);
    const d = noiseBuf.getChannelData(0);
    let b = 0;
    for (let i = 0; i < d.length; i++) {
      const w = Math.random() * 2 - 1;
      b = 0.97 * b + 0.03 * w;                 // a touch of brown noise mixed in: rumble, not hiss
      d[i] = w * 0.6 + b * 3;
    }
  }
  return noiseBuf;
}

function play(fn) {
  if (sound.muted) return;
  try { fn(ac()); } catch { /* audio is optional */ }
}

/** A filtered noise burst. */
function burst(a, { delay = 0, dur = 0.5, gain = 0.5, type = "lowpass", f0 = 1200, f1 = 200, q = 0.8, attack = 0.005 }) {
  const t = a.currentTime + delay;
  const src = a.createBufferSource();
  src.buffer = noise(a);
  const f = a.createBiquadFilter();
  f.type = type; f.Q.value = q;
  f.frequency.setValueAtTime(f0, t);
  f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  const g = a.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(f).connect(g).connect(master);
  src.start(t, Math.random() * 1.2, dur + 0.05);
}

function tone(a, { delay = 0, dur = 0.3, gain = 0.3, type = "sine", f0 = 440, f1 = null, attack = 0.005 }) {
  const t = a.currentTime + delay;
  const o = a.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(f0, t);
  if (f1) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
  const g = a.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(master);
  o.start(t);
  o.stop(t + dur + 0.05);
}

export const battleSound = {
  /** The gun firing: a sharp crack with a deep thump. */
  launch() {
    play((a) => {
      burst(a, { dur: 0.12, gain: 0.5, type: "highpass", f0: 1800, f1: 900 });
      burst(a, { dur: 0.45, gain: 0.7, f0: 900, f1: 80 });
      tone(a, { dur: 0.35, gain: 0.5, f0: 120, f1: 40 });
    });
  },
  /** A shell falling: a falling whistle. */
  whistle(seconds = 0.8) {
    play((a) => {
      tone(a, { dur: seconds, gain: 0.06, type: "sine", f0: 2400, f1: 700, attack: seconds * 0.3 });
      burst(a, { dur: seconds, gain: 0.04, type: "bandpass", f0: 3000, f1: 900, q: 6, attack: seconds * 0.3 });
    });
  },
  explosion(big = false) {
    play((a) => {
      const k = big ? 1.4 : 1;
      burst(a, { dur: 0.08, gain: 0.6, type: "highpass", f0: 2500, f1: 1500 });
      burst(a, { dur: 1.1 * k, gain: 0.9, f0: 1600, f1: 60, q: 0.5 });
      tone(a, { dur: 0.8 * k, gain: 0.7, f0: 90, f1: 28 });
      burst(a, { delay: 0.12, dur: 0.9 * k, gain: 0.25, type: "bandpass", f0: 700, f1: 150, q: 1 });   // debris
    });
  },
  splash() {
    play((a) => {
      burst(a, { dur: 0.08, gain: 0.25, f0: 500, f1: 200 });
      burst(a, { delay: 0.02, dur: 0.7, gain: 0.35, type: "bandpass", f0: 2600, f1: 600, q: 0.7, attack: 0.03 });
      for (let i = 0; i < 4; i++) {
        tone(a, { delay: 0.15 + i * 0.07 + Math.random() * 0.05, dur: 0.08, gain: 0.05, f0: 900 + Math.random() * 900, f1: 1800 });
      }
    });
  },
  /** A ship going down: groaning metal and bubbling. */
  sink() {
    play((a) => {
      tone(a, { dur: 1.6, gain: 0.18, type: "sawtooth", f0: 140, f1: 45, attack: 0.2 });
      tone(a, { delay: 0.1, dur: 1.4, gain: 0.1, type: "triangle", f0: 210, f1: 70, attack: 0.3 });
      burst(a, { dur: 1.8, gain: 0.3, f0: 500, f1: 80, attack: 0.4 });
      for (let i = 0; i < 9; i++) {
        tone(a, { delay: 0.5 + i * 0.12 + Math.random() * 0.06, dur: 0.07, gain: 0.05, f0: 300 + Math.random() * 400, f1: 900 });
      }
    });
  },
  radar() {
    play((a) => {
      for (let i = 0; i < 3; i++) {
        tone(a, { delay: i * 0.55, dur: 0.5, gain: 0.18 - i * 0.04, f0: 1320, f1: 1250 });
        tone(a, { delay: i * 0.55 + 0.02, dur: 0.6, gain: 0.05, f0: 2640 });
      }
    });
  },
  place() {
    play((a) => {
      tone(a, { dur: 0.12, gain: 0.25, type: "triangle", f0: 260, f1: 160 });
      burst(a, { dur: 0.1, gain: 0.12, type: "bandpass", f0: 1400, f1: 700, q: 2 });
    });
  },
  rotate() {
    play((a) => {
      tone(a, { dur: 0.1, gain: 0.12, type: "triangle", f0: 500, f1: 700 });
      burst(a, { dur: 0.08, gain: 0.06, type: "highpass", f0: 3000, f1: 2000 });
    });
  },
  click() {
    play((a) => tone(a, { dur: 0.05, gain: 0.1, type: "triangle", f0: 900, f1: 700 }));
  },
  win() {
    play((a) => {
      [523, 659, 784, 1047].forEach((f, i) => {
        tone(a, { delay: i * 0.14, dur: 0.4, gain: 0.18, type: "triangle", f0: f });
        tone(a, { delay: i * 0.14, dur: 0.4, gain: 0.05, type: "square", f0: f / 2 });
      });
      tone(a, { delay: 0.56, dur: 0.9, gain: 0.2, type: "triangle", f0: 1047 });
    });
  },
  lose() {
    play((a) => {
      [392, 349, 311, 262].forEach((f, i) => tone(a, { delay: i * 0.22, dur: 0.45, gain: 0.16, type: "triangle", f0: f, f1: f * 0.97 }));
    });
  },
};

export const { launch, whistle, explosion, splash, sink, radar, place, rotate, win, lose } = battleSound;
