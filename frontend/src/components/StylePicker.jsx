import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { boardPreview, coinsPreview, lookVars, strikerArt } from "../lib/carromArt.js";
import { CARROM_BOARDS, CARROM_COINS, DICE_SKINS, STRIKERS, THEMES, usePrefs } from "../lib/styles.js";
import { Icon } from "./Art.jsx";
import { BoardPreview, MORRIS_BOARDS, MORRIS_PIECES, PiecesPreview } from "./MorrisArt.jsx";
import { DiePreview } from "./Dice.jsx";

function MiniBoard() {
  return (
    <div className="mini-board">
      <i className="q green" /><i className="lane" /><i className="q yellow" />
      <i className="lane" /><i className="mid" /><i className="lane" />
      <i className="q red" /><i className="lane" /><i className="q blue" />
    </div>
  );
}

/** A picture drawn by the same code as the real board. */
function Look({ px, className, draw, dep }) {
  const ref = useRef(null);
  useEffect(() => {
    ref.current.width = ref.current.height = px;
    ref.current.getContext("2d").drawImage(draw(px), 0, 0, px, px);
  }, [px, dep]);                                                // eslint-disable-line
  return <canvas ref={ref} className={`look ${className}`} aria-hidden />;
}

const CARROM_TABS = {
  cboard: { title: "Board", list: CARROM_BOARDS, wide: true,
    look: (id, p) => <Look px={240} className="board" dep={`${id}${p.coins}${p.striker}`} draw={(px) => boardPreview(px, id, p.coins, p.striker)} /> },
  coins: { title: "Coins", list: CARROM_COINS, look: (id) => <Look px={144} className="small" dep={id} draw={(px) => coinsPreview(px, id)} /> },
  striker: { title: "Striker", list: STRIKERS, look: (id) => <Look px={144} className="small" dep={id} draw={(px) => strikerArt(id, px / 2 - 1)} /> },
};

const MORRIS_TABS = {
  mboard: { title: "Board", list: MORRIS_BOARDS, wide: true, look: (id, p) => <BoardPreview id={id} pieces={p.mpieces} /> },
  mpieces: { title: "Pieces", list: MORRIS_PIECES, look: (id) => <PiecesPreview id={id} /> },
};

/** Choose how the game looks: dice for the dice games; board, coins and striker for carrom; and the app's theme. */
export default function StylePicker({ open, onClose, onChange, kind }) {
  const prefs = usePrefs();
  const [picked, setTab] = useState(null);
  const tabs = kind === "carrom" ? ["cboard", "coins", "striker", "theme"] : kind === "morris" ? ["mboard", "mpieces", "theme"] : kind === "pool" || kind === "battleship" || kind === "chess" ? ["theme"] : ["dice", "theme"];
  const tab = tabs.includes(picked) ? picked : tabs[0];
  const carrom = CARROM_TABS[tab] || MORRIS_TABS[tab];
  // the table, the slider and the coin dots take their colours from here
  useEffect(() => {
    for (const [k, v] of Object.entries(lookVars(prefs))) document.documentElement.style.setProperty(k, v);
  }, [prefs.cboard, prefs.coins, prefs.striker]);               // eslint-disable-line
  return (
    <AnimatePresence>
      {open && (
        <motion.div className="overlay style-overlay" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
          onClick={onClose}>
          <motion.div className="card style-picker" onClick={(e) => e.stopPropagation()}
            initial={{ y: 60, scale: 0.9 }} animate={{ y: 0, scale: 1 }} exit={{ y: 60, scale: 0.9 }}
            transition={{ type: "spring", stiffness: 320, damping: 26 }}>
            <div className="sp-head">
              <h2>Your style</h2>
              <button className="back" onClick={onClose} aria-label="Close"><Icon name="close" /></button>
            </div>
            <div className="seg">
              {tabs.map((t) => (
                <button key={t} className={tab === t ? "on" : ""} onClick={() => setTab(t)}>{(CARROM_TABS[t] || MORRIS_TABS[t])?.title || (t === "dice" ? "Dice" : "Theme")}</button>
              ))}
            </div>
            {carrom ? (
              <div key={tab} className={`sp-grid ${carrom.wide ? "themes" : ""}`}>
                {carrom.list.map((d) => (
                  <motion.button key={d.id} className={`sp-item ${prefs[tab] === d.id ? "on" : ""}`} aria-pressed={prefs[tab] === d.id}
                    whileTap={{ scale: 0.93 }} onClick={() => onChange({ [tab]: d.id })}>
                    {carrom.look(d.id, prefs)}
                    <span>{d.name}</span>
                    {prefs[tab] === d.id && <b className="tick">✓</b>}
                  </motion.button>
                ))}
              </div>
            ) : tab === "dice" ? (
              <div className="sp-grid">
                {DICE_SKINS.map((d, i) => (
                  <motion.button key={d.id} className={`sp-item ${prefs.dice === d.id ? "on" : ""}`}
                    initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.03 }}
                    whileTap={{ scale: 0.92 }} onClick={() => onChange({ dice: d.id })}>
                    <motion.div animate={prefs.dice === d.id ? { rotate: [0, -12, 12, 0] } : {}} transition={{ duration: 0.5 }}>
                      <DiePreview skin={d.id} n={(i % 6) + 1} />
                    </motion.div>
                    <span>{d.name}</span>
                    {prefs.dice === d.id && <b className="tick">✓</b>}
                  </motion.button>
                ))}
              </div>
            ) : (
              <div className="sp-grid themes">
                {THEMES.map((t, i) => (
                  <motion.button key={t.id} className={`sp-item ${prefs.theme === t.id ? "on" : ""}`}
                    initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.03 }}
                    whileTap={{ scale: 0.94 }} onClick={() => onChange({ theme: t.id })}>
                    <div className="theme-swatch" data-theme={t.id}><MiniBoard /></div>
                    <span>{t.name}</span>
                    {prefs.theme === t.id && <b className="tick">✓</b>}
                  </motion.button>
                ))}
              </div>
            )}
            <p className="muted sp-note">{kind === "carrom" ? "Other players see your striker. Board and coins change only for you." : kind === "morris" ? "Board and pieces change only for you." : "Other players see your dice."} Saved to your account.</p>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
