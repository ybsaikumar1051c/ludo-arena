import { useEffect, useRef, useState } from "react";
import { motion, useAnimationControls } from "framer-motion";

// face value -> cube rotation that brings it to the front
const FACE_ROT = { 1: [0, 0], 6: [0, 180], 2: [0, -90], 5: [0, 90], 3: [-90, 0], 4: [90, 0] };
const PIPS = {
  1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8],
};
const FACE_TF = {
  1: "rotateY(0deg)", 6: "rotateY(180deg)", 2: "rotateY(90deg)",
  5: "rotateY(-90deg)", 3: "rotateX(90deg)", 4: "rotateX(-90deg)",
};

function Face({ n, half }) {
  return (
    <div className="die-face" style={{ transform: `${FACE_TF[n]} translateZ(${half}px)` }}>
      {Array.from({ length: 9 }).map((_, i) => (
        <span key={i} className={PIPS[n].includes(i) ? "pip" : "pip off"} />
      ))}
    </div>
  );
}

/** 3D dice. `rollKey` changing triggers a tumble that lands on `value`. */
export default function Dice({ value, rollKey, size = 52, active, clickable, onRoll, color, skin = "classic" }) {
  const controls = useAnimationControls();
  const spins = useRef(0);
  const [shown, setShown] = useState(value || 1);

  useEffect(() => {
    if (!rollKey) return;
    spins.current += 1;
    const [rx, ry] = FACE_ROT[value] || [0, 0];
    const turns = spins.current * 720;
    controls.start({
      rotateX: [null, rx + turns - 400, rx + turns],
      rotateY: [null, ry + turns + 300, ry + turns],
      y: [0, -size * 0.9, 0, -size * 0.2, 0],
      transition: { duration: 0.65, ease: "easeOut" },
    });
    setShown(value);
  }, [rollKey]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (rollKey || !value) return;
    const [rx, ry] = FACE_ROT[value];
    const turns = spins.current * 720;
    controls.set({ rotateX: rx + turns, rotateY: ry + turns });
    setShown(value);
  }, [value, rollKey, controls]);

  const half = size / 2;
  return (
    <motion.button
      type="button"
      className={`die-wrap skin-${skin} ${active ? "active" : ""} ${clickable ? "clickable" : ""}`}
      style={{ width: size + 18, height: size + 18, "--tint": color }}
      onClick={clickable ? onRoll : undefined}
      disabled={!clickable}
      whileHover={clickable ? { scale: 1.08 } : undefined}
      whileTap={clickable ? { scale: 0.9 } : undefined}
      animate={clickable ? { scale: [1, 1.07, 1] } : { scale: 1 }}
      transition={clickable ? { duration: 0.9, repeat: Infinity } : undefined}
      aria-label={clickable ? "Roll dice" : `Dice shows ${shown}`}
    >
      <div className="die-scene" style={{ width: size, height: size }}>
        <motion.div className="die" animate={controls} style={{ width: size, height: size }}>
          {[1, 2, 3, 4, 5, 6].map((n) => <Face key={n} n={n} half={half} />)}
        </motion.div>
      </div>
    </motion.button>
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
