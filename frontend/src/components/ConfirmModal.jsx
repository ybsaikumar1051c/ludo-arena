import { useEffect } from "react";
import { AnimatePresence, motion } from "framer-motion";

/** Yes/no popup. Esc or clicking outside cancels. */
export default function ConfirmModal({ open, title, text, confirmLabel = "OK", cancelLabel = "Stay", onConfirm, onCancel }) {
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => { if (e.key === "Escape") onCancel(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onCancel]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div className="overlay" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
          onClick={onCancel}>
          <motion.div className="card confirm" onClick={(e) => e.stopPropagation()}
            initial={{ scale: 0.6, y: 40 }} animate={{ scale: 1, y: 0 }} exit={{ scale: 0.8, opacity: 0 }}
            transition={{ type: "spring", stiffness: 320, damping: 20 }} role="alertdialog" aria-modal="true">
            <motion.div className="confirm-icon" animate={{ rotate: [0, -10, 10, 0] }} transition={{ duration: 0.6 }}>🚪</motion.div>
            <h2>{title}</h2>
            <p className="muted">{text}</p>
            <div className="row">
              <motion.button className="btn dark" whileTap={{ scale: 0.94 }} onClick={onCancel} autoFocus>{cancelLabel}</motion.button>
              <motion.button className="btn danger" whileTap={{ scale: 0.94 }} onClick={onConfirm}>{confirmLabel}</motion.button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
