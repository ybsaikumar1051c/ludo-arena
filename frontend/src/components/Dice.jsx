import { memo, useEffect, useLayoutEffect, useRef, useState } from "react";
import { ROLL_MS, restTransform, throwDice } from "../lib/dicePhysics.js";
import { reducedMotion } from "../lib/fx.js";

const PIPS = {
  1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8],
};
const FACE_TF = {
  1: "rotateY(0deg)", 6: "rotateY(180deg)", 2: "rotateY(90deg)",
  5: "rotateY(-90deg)", 3: "rotateX(90deg)", 4: "rotateX(-90deg)",
};

const Cube = memo(function Cube({ half }) {
  return [1, 2, 3, 4, 5, 6].map((n) => (
    <div key={n} className="die-side" style={{ transform: FACE_TF[n] }}>
      {/* a slightly smaller solid block inside fills the gaps between the rounded faces */}
      <div className="die-core" style={{ transform: `translateZ(${half * 0.93}px)` }} />
      <div className="die-face" style={{ transform: `translateZ(${half}px)` }}>
        {Array.from({ length: 9 }).map((_, i) => (
          <span key={i} className={PIPS[n].includes(i) ? "pip" : "pip off"} />
        ))}
      </div>
    </div>
  ));
});

/** 3D dice. `rollKey` changing throws the die so that it lands on `value` (see dicePhysics.js). */
export default function Dice({ value, rollKey, size = 52, active, clickable, onRoll, color, skin = "classic" }) {
  const die = useRef(null);
  const shadow = useRef(null);
  const [waiting, setWaiting] = useState(false);     // tapped, number not back from the server yet
  const shown = value || 1;

  useLayoutEffect(() => {
    die.current.style.transform = restTransform(shown);
    if (!rollKey || reducedMotion()) return;
    const f = throwDice(shown, size);
    const opts = { duration: ROLL_MS, easing: "linear" };
    die.current.animate(f.die, opts);
    shadow.current.animate(f.shadow, opts);
  }, [rollKey]); // eslint-disable-line react-hooks/exhaustive-deps

  useLayoutEffect(() => { die.current.style.transform = restTransform(shown); }, [shown]);

  useEffect(() => {
    if (!waiting) return undefined;
    const t = setTimeout(() => setWaiting(false), 1500);
    return () => clearTimeout(t);
  }, [waiting]);
  useEffect(() => { setWaiting(false); }, [rollKey, clickable]);

  return (
    <button
      type="button"
      className={`die-wrap skin-${skin} ${active ? "active" : ""} ${clickable ? "clickable" : ""} ${waiting ? "waiting" : ""}`}
      style={{ width: size + 18, height: size + 18, "--tint": color }}
      onClick={clickable ? () => { setWaiting(true); onRoll(); } : undefined}
      disabled={!clickable}
      aria-label={clickable ? "Roll dice" : `Dice shows ${shown}`}
    >
      <span ref={shadow} className="die-shadow" style={{ width: size, height: size * 0.3 }} />
      <div className="die-scene" style={{ width: size, height: size }}>
        <div className="die-tilt">
          <div ref={die} className="die"><Cube half={size / 2} /></div>
        </div>
      </div>
    </button>
  );
}

/** Flat face for the style picker. */
export function DiePreview({ skin, n = 5, size = 46 }) {
  return (
    <div className={`die-preview skin-${skin}`} style={{ width: size, height: size }}>
      <div className="die-face">
        {Array.from({ length: 9 }).map((_, i) => (
          <span key={i} className={PIPS[n].includes(i) ? "pip" : "pip off"} />
        ))}
      </div>
    </div>
  );
}
