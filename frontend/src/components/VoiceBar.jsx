import { AnimatePresence, motion } from "framer-motion";
import { HEX } from "../lib/board.js";

/** Join/leave voice, mute mic, mute speakers, and see who is talking. */
export default function VoiceBar({ voice, roster, mePeer, onJoin, onLeave, onMute, onDeafen, compact }) {
  const others = roster.filter((r) => r.peer !== mePeer);
  if (compact) {
    // small icon buttons for the in-game top bar; who is talking shows as a glow on the player panels
    if (!voice.active) {
      return (
        <motion.button className="icon voice-join" whileTap={{ scale: 0.9 }} onClick={onJoin} title="Join voice chat">
          🎙️{roster.length > 0 && <span className="icon-count">{roster.length}</span>}
        </motion.button>
      );
    }
    return (
      <>
        <motion.button className={`icon ${voice.muted ? "off" : "live"}`} whileTap={{ scale: 0.9 }} onClick={onMute}
          title={voice.muted ? "Unmute mic" : "Mute mic"}
          animate={voice.speaking.me ? { boxShadow: "0 0 0 3px #34c574" } : { boxShadow: "0 0 0 0 #0000" }}>
          {voice.muted ? "🔇" : "🎙️"}
        </motion.button>
        <motion.button className="icon hangup" whileTap={{ scale: 0.9 }} onClick={onLeave} title="Leave voice">📞</motion.button>
      </>
    );
  }
  return (
    <div className={`voice-bar ${voice.active ? "on" : ""}`}>
      {!voice.active ? (
        <motion.button className="vbtn join" whileTap={{ scale: 0.92 }} onClick={onJoin}>
          🎙️ Join voice{roster.length ? ` (${roster.length})` : ""}
        </motion.button>
      ) : (
        <>
          <motion.button className={`vbtn ${voice.muted ? "off" : ""}`} whileTap={{ scale: 0.9 }} onClick={onMute}
            title={voice.muted ? "Unmute" : "Mute"}
            animate={voice.speaking.me ? { boxShadow: "0 0 0 4px #34c57488" } : { boxShadow: "0 0 0 0 #0000" }}>
            {voice.muted ? "🔇" : "🎙️"}
          </motion.button>
          <motion.button className={`vbtn ${voice.deafened ? "off" : ""}`} whileTap={{ scale: 0.9 }} onClick={onDeafen}
            title={voice.deafened ? "Turn sound on" : "Mute everyone"}>
            {voice.deafened ? "🔕" : "🎧"}
          </motion.button>
          <div className="vpeople">
            <AnimatePresence>
              {others.map((r) => (
                <motion.span key={r.peer} className={`vchip ${voice.speaking[r.peer] ? "talk" : ""}`}
                  style={{ "--c": HEX[r.colors[0]] || "#888" }}
                  initial={{ scale: 0 }} animate={{ scale: 1 }} exit={{ scale: 0 }}>
                  {r.name}{r.muted ? " 🔇" : voice.connected.includes(r.peer) ? "" : " (connecting…)"}
                </motion.span>
              ))}
            </AnimatePresence>
            {!others.length && <span className="vwait">Waiting for others to join voice…</span>}
          </div>
          <motion.button className="vbtn leave" whileTap={{ scale: 0.9 }} onClick={onLeave} title="Leave voice">📞</motion.button>
        </>
      )}
    </div>
  );
}
