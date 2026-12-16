import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { HEX } from "../lib/board.js";
import { Icon } from "./Art.jsx";
import { Portal, useKeyboardInset } from "./Overlay.jsx";

const time = (ts) => new Date(ts).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

/** 💬 button with unread count. */
export function ChatButton({ unread, onClick, open }) {
  return (
    <motion.button className={`icon chat-btn ${open ? "open" : ""}`} whileTap={{ scale: 0.88 }} onClick={onClick}
      title="Room chat" aria-label={unread ? `Room chat, ${unread} unread` : "Room chat"}>
      <Icon name="chat" />
      <AnimatePresence>
        {unread > 0 && (
          <motion.span key="n" className="icon-count unread" initial={{ scale: 0 }} animate={{ scale: 1 }} exit={{ scale: 0 }}>
            {unread > 9 ? "9+" : unread}
          </motion.span>
        )}
      </AnimatePresence>
    </motion.button>
  );
}

/** Group chat for everyone in the room: a popup in the middle of the screen. */
export default function ChatPanel({ open, onClose, messages, mine, onSend, players }) {
  const [text, setText] = useState("");
  const list = useRef(null);
  const input = useRef(null);
  const kb = useKeyboardInset();

  useEffect(() => {
    if (open && list.current) list.current.scrollTop = list.current.scrollHeight;
  }, [open, messages.length, kb]);

  useEffect(() => {
    if (!open) return undefined;
    const esc = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [open, onClose]);

  const send = (e) => {
    e.preventDefault();
    const t = text.trim();
    if (!t) return;
    onSend(t);
    setText("");
    input.current?.focus();
  };

  return (
    <Portal>
      <AnimatePresence>
        {open && (
          <>
            <motion.div key="bd" className="chat-backdrop" onClick={onClose}
              initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} />
            <motion.div key="panel" className="chat-panel" style={{ "--kb": `${kb}px` }}
              initial={{ scale: 0.85, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.9, opacity: 0 }}
              transition={{ type: "spring", stiffness: 380, damping: 32 }}
              role="dialog" aria-modal="true" aria-label="Room chat">
              <div className="chat-head">
                <div>
                  <b>Room chat</b>
                  <small>{players.map((p) => p.name).join(", ")}</small>
                </div>
                <button className="back" onClick={onClose} aria-label="Close chat"><Icon name="close" /></button>
              </div>
              <div className="chat-list" ref={list}>
                {messages.length === 0 && <p className="chat-empty">No messages yet. Say hi 👋</p>}
                {messages.map((m, i) => {
                  const me = mine.includes(m.color);
                  const grouped = i > 0 && messages[i - 1].color === m.color && m.ts - messages[i - 1].ts < 60000;
                  return (
                    <motion.div key={m.id} className={`msg ${me ? "me" : ""} ${grouped ? "grouped" : ""}`}
                      style={{ "--c": HEX[m.color] }}
                      initial={{ opacity: 0, y: 8, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }}>
                      {!me && !grouped && <span className="msg-name">{m.name}</span>}
                      <div className="msg-bubble">
                        <span className="msg-text">{m.text}</span>
                        <span className="msg-time">{time(m.ts)}</span>
                      </div>
                    </motion.div>
                  );
                })}
              </div>
              <form className="chat-input" onSubmit={send}>
                <input ref={input} value={text} onChange={(e) => setText(e.target.value)} maxLength={200}
                  placeholder="Message everyone…" enterKeyHint="send" autoComplete="off" aria-label="Message" />
                <motion.button type="submit" whileTap={{ scale: 0.88 }} disabled={!text.trim()} aria-label="Send">➤</motion.button>
              </form>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </Portal>
  );
}
