// Tiny synthesized sound effects (no audio files needed).
let ctx = null;
let muted = localStorage.getItem("ludo.muted") === "1";

function ac() {
  if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
  if (ctx.state === "suspended") ctx.resume();
  return ctx;
}

function tone(freq, dur = 0.08, type = "sine", gain = 0.12, delay = 0, slideTo = null) {
  if (muted) return;
  try {
    const a = ac();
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
  } catch {
    /* audio unavailable */
  }
}

export const sound = {
  get muted() { return muted; },
  toggle() {
    muted = !muted;
    localStorage.setItem("ludo.muted", muted ? "1" : "0");
    return muted;
  },
  roll() {
    for (let i = 0; i < 7; i++) tone(180 + Math.random() * 260, 0.04, "square", 0.05, i * 0.07);
  },
  step(delay = 0) { tone(620, 0.05, "triangle", 0.08, delay); },
  capture() { tone(520, 0.35, "sawtooth", 0.1, 0, 90); tone(160, 0.3, "square", 0.06, 0.05); },
  home() { [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.14, "triangle", 0.1, i * 0.09)); },
  six() { tone(880, 0.1, "triangle", 0.09); tone(1175, 0.12, "triangle", 0.09, 0.08); },
  turn() { tone(740, 0.08, "sine", 0.08); },
  win() { [523, 659, 784, 659, 784, 1046].forEach((f, i) => tone(f, 0.18, "triangle", 0.11, i * 0.13)); },
  click() { tone(900, 0.03, "sine", 0.05); },
  bad() { tone(200, 0.15, "square", 0.06, 0, 120); },
};
