// 8-Ball Pool sounds, synthesised: ceramic ball clicks, cushion thuds, pocket drops, the cue tip.
import { sound } from "./sound.js";

let ctx = null;
let noiseBuf = null;
let master = null;

function ac() {
  if (sound.muted) return null;
  try {
    if (!ctx) {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      master = ctx.createDynamicsCompressor();
      master.threshold.value = -14;
      master.ratio.value = 4;
      master.connect(ctx.destination);
    }
    if (ctx.state === "suspended") ctx.resume();
  } catch { return null; }
  return ctx;
}

function noise(a) {
  if (!noiseBuf) {
    noiseBuf = a.createBuffer(1, a.sampleRate, a.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const s = a.createBufferSource();
  s.buffer = noiseBuf;
  return s;
}

function env(a, t, peak, attack, decay) {
  const g = a.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  return g;
}

function tone(a, t, type, f0, f1, peak, decay, dest = master) {
  const o = a.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(f0, t);
  if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + decay);
  const g = env(a, t, peak, 0.002, decay);
  o.connect(g).connect(dest);
  o.start(t);
  o.stop(t + decay + 0.05);
}

function hiss(a, t, type, freq, q, peak, decay, dest = master) {
  const s = noise(a);
  const f = a.createBiquadFilter();
  f.type = type;
  f.frequency.value = freq;
  f.Q.value = q;
  const g = env(a, t, peak, 0.001, decay);
  s.connect(f).connect(g).connect(dest);
  s.start(t, Math.random() * 0.5);
  s.stop(t + decay + 0.05);
}

const level = (speed, full) => Math.min(1, Math.pow(Math.max(0, speed) / full, 0.75));

export const poolSound = {
  /** Two phenolic balls meeting: a hard, bright click with a short ring. */
  ball(speed = 800, delay = 0) {
    const a = ac();
    if (!a) return;
    const v = level(speed, 2600);
    if (v < 0.03) return;
    const t = a.currentTime + delay;
    const f = 3000 + Math.random() * 900;
    hiss(a, t, "bandpass", f, 1.4, 0.9 * v, 0.018);
    tone(a, t, "sine", f * 1.32, f * 1.25, 0.32 * v, 0.045);
    tone(a, t, "triangle", 1650 + Math.random() * 200, 1500, 0.18 * v, 0.03);
  },

  /** A ball into a rubber cushion: a soft, low thump. */
  cushion(speed = 800, delay = 0) {
    const a = ac();
    if (!a) return;
    const v = level(speed, 2400);
    if (v < 0.03) return;
    const t = a.currentTime + delay;
    tone(a, t, "sine", 150, 70, 0.55 * v, 0.14);
    hiss(a, t, "lowpass", 700, 0.7, 0.35 * v, 0.07);
    hiss(a, t, "bandpass", 2200, 2, 0.08 * v, 0.02);
  },

  /** Into the pocket: the knock on the leather, a rattle, then the ball rolling away down the rail. */
  pocket(delay = 0) {
    const a = ac();
    if (!a) return;
    const t = a.currentTime + delay;
    tone(a, t, "sine", 210, 80, 0.7, 0.18);
    hiss(a, t, "lowpass", 900, 0.8, 0.4, 0.09);
    for (let i = 0; i < 3; i++) {
      const at = t + 0.07 + i * (0.05 + Math.random() * 0.04);
      tone(a, at, "triangle", 900 + Math.random() * 500, 700, 0.12 / (i + 1), 0.03);
    }
    // rolling: low rumble with a wobble, fading as it runs down the gully
    const s = noise(a);
    const lp = a.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.setValueAtTime(420, t + 0.15);
    lp.frequency.linearRampToValueAtTime(220, t + 1.1);
    const g = a.createGain();
    g.gain.setValueAtTime(0.0001, t + 0.15);
    g.gain.linearRampToValueAtTime(0.32, t + 0.3);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 1.15);
    const wob = a.createOscillator();
    const wg = a.createGain();
    wob.frequency.value = 13;
    wg.gain.value = 0.12;
    wob.connect(wg).connect(g.gain);
    s.connect(lp).connect(g).connect(master);
    s.start(t + 0.15, Math.random() * 0.3);
    s.stop(t + 1.2);
    wob.start(t + 0.15);
    wob.stop(t + 1.2);
    tone(a, t + 1.05, "sine", 260, 160, 0.12, 0.1);    // knocks into the others in the tray
  },

  /** The leather tip on the cue ball. */
  cue(power = 0.5) {
    const a = ac();
    if (!a) return;
    const v = 0.25 + 0.75 * Math.min(1, power);
    const t = a.currentTime;
    hiss(a, t, "bandpass", 1800, 1.2, 0.6 * v, 0.025);
    tone(a, t, "sine", 520, 380, 0.35 * v, 0.06);
    tone(a, t, "triangle", 2400, 2100, 0.1 * v, 0.02);
  },

  foul() {
    const a = ac();
    if (!a) return;
    const t = a.currentTime;
    const lp = a.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 1100;
    lp.connect(master);
    tone(a, t, "sawtooth", 330, 300, 0.22, 0.2, lp);
    tone(a, t + 0.2, "sawtooth", 247, 210, 0.22, 0.32, lp);
  },

  win() {
    const a = ac();
    if (!a) return;
    const t = a.currentTime;
    [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => {
      tone(a, t + i * 0.11, "triangle", f, f, 0.28, 0.5);
      tone(a, t + i * 0.11, "sine", f * 2, f * 2, 0.06, 0.35);
    });
  },
};
