import { useEffect, useState } from "react";
import { apiUrl } from "./backend.js";

const SHOW_AFTER_MS = 1500;       // a quick answer never shows the "starting" screen
const RETRY_MS = 2500;
const REQUEST_TIMEOUT_MS = 25000; // sleeping hosts hold the request open while they boot

/** Waits until the game server answers. { ready, starting, seconds, offline } */
export function useServer() {
  const [s, setS] = useState({ ready: false, starting: false, seconds: 0, offline: false });
  useEffect(() => {
    let stop = false, retry;
    const began = Date.now();
    const tick = setInterval(() => {
      const ms = Date.now() - began;
      if (ms > SHOW_AFTER_MS) setS((x) => ({ ...x, starting: true, seconds: Math.floor(ms / 1000), offline: !navigator.onLine }));
    }, 500);
    const check = async () => {
      const abort = new AbortController();
      const timer = setTimeout(() => abort.abort(), REQUEST_TIMEOUT_MS);
      try {
        const res = await fetch(apiUrl("/health"), { signal: abort.signal, cache: "no-store" });
        if (!res.ok) throw new Error(res.status);
        await res.json();          // an HTML page here means we reached a host, not our server
        if (stop) return;
        clearInterval(tick);
        setS({ ready: true, starting: false, seconds: 0, offline: false });
      } catch {
        if (!stop) retry = setTimeout(check, RETRY_MS);
      } finally {
        clearTimeout(timer);
      }
    };
    check();
    return () => { stop = true; clearInterval(tick); clearTimeout(retry); };
  }, []);
  return s;
}
