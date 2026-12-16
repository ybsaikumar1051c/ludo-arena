import { useEffect, useRef, useState } from "react";
import { COLORS, HEX } from "../lib/board.js";
import { Fx, reducedMotion } from "../lib/fx.js";
import { Mark, Wordmark } from "./Art.jsx";

const SEEN = "ludo.intro";
const IMPACT_MS = 520;       // must match the splash-drop keyframes in styles.css
const HOLD_MS = 2150;
const EXIT_MS = 520;

export const shouldPlayIntro = () => {
  try { return !sessionStorage.getItem(SEEN) && !reducedMotion(); } catch { return false; }
};

/** Opening: the die drops in, the screen becomes a giant Ludo board, then the board opens up. */
export default function Splash({ onDone }) {
  const canvas = useRef(null);
  const die = useRef(null);
  const [leaving, setLeaving] = useState(false);
  const done = useRef(onDone);
  done.current = onDone;

  useEffect(() => {
    try { sessionStorage.setItem(SEEN, "1"); } catch { /* private mode: it simply plays again */ }
    const fx = new Fx(canvas.current);
    const colors = [...COLORS.map((c) => HEX[c]), "#fff"];
    let raf = 0;
    const impact = () => {
      if (!die.current) return;
      // follow the animation's own clock, so a slow first load can't separate the burst from the landing
      const drop = die.current.getAnimations()[0];
      if (drop && (drop.currentTime ?? 0) < IMPACT_MS) { raf = requestAnimationFrame(impact); return; }
      const r = die.current.parentNode.getBoundingClientRect();      // the resting spot, not the squashed die
      const d = die.current;
      const x = r.left + d.offsetLeft + d.offsetWidth / 2, y = r.top + d.offsetTop + d.offsetHeight * 0.94;
      const unit = Math.min(fx.w, fx.h) / 15;
      fx.ring(x, y, "#fff", unit * 9, 0.6, 8);
      fx.burst(x, y, colors, unit, 60, 15);
    };
    raf = requestAnimationFrame(impact);
    const t = setTimeout(() => setLeaving(true), HOLD_MS);
    return () => { clearTimeout(t); cancelAnimationFrame(raf); fx.destroy(); };
  }, []);

  useEffect(() => {
    if (!leaving) return undefined;
    const t = setTimeout(() => done.current(), EXIT_MS);
    return () => clearTimeout(t);
  }, [leaving]);

  return (
    <div className={`splash ${leaving ? "leaving" : ""}`} onClick={() => setLeaving(true)} role="presentation">
      {["green", "yellow", "red", "blue"].map((c) => <i key={c} className={`sq sq-${c}`} />)}
      <canvas ref={canvas} aria-hidden />
      <div className="splash-mid">
        <div className="splash-die" ref={die}><Mark /></div>
        <Wordmark />
      </div>
    </div>
  );
}
