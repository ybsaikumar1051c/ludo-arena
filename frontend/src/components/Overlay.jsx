// Helpers for popups that must sit on top of everything on every screen size.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

/** Render into <body>, so `position: fixed` is relative to the screen, not to an animated parent. */
export function Portal({ children }) {
  return createPortal(children, document.body);
}

/** Ref for a button + the screen position just below it, kept up to date while `open`.
 *  `width` = the popup's width, so it is pulled back on screen near the left edge. */
export function useAnchor(open, width = 0) {
  const ref = useRef(null);
  const [pos, setPos] = useState(null);
  useLayoutEffect(() => {
    if (!open || !ref.current) return undefined;
    const place = () => {
      const r = ref.current.getBoundingClientRect();
      const vw = window.innerWidth;
      const w = Math.min(width, vw - 16);
      const right = Math.min(Math.round(vw - r.right), Math.round(vw - w - 8));
      setPos({ top: Math.round(r.bottom + 8), right: Math.max(8, right) });
    };
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [open]);
  return [ref, pos];
}

/** Height of the on-screen keyboard (iOS overlays it instead of resizing the page). */
export function useKeyboardInset() {
  const [inset, setInset] = useState(0);
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return undefined;
    const update = () => setInset(Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop)));
    update();
    vv.addEventListener("resize", update);
    vv.addEventListener("scroll", update);
    return () => {
      vv.removeEventListener("resize", update);
      vv.removeEventListener("scroll", update);
    };
  }, []);
  return inset;
}
