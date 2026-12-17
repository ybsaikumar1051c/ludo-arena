// Keeps the phone's screen bright while a game is open. The browser drops the lock whenever the page is
// hidden, and may refuse it before the first tap, so it is asked for again on both occasions.
export function keepAwake() {
  if (!navigator.wakeLock) return () => {};
  let lock = null;
  let asking = false;
  let done = false;
  const ask = async () => {
    if (done || asking || (lock && !lock.released) || document.visibilityState !== "visible") return;
    asking = true;
    try {
      const got = await navigator.wakeLock.request("screen");
      if (done) got.release(); else lock = got;
    } catch { /* refused, e.g. battery saver: the next tap tries again */ }
    asking = false;
  };
  ask();
  document.addEventListener("visibilitychange", ask);
  document.addEventListener("pointerdown", ask);
  return () => {
    done = true;
    document.removeEventListener("visibilitychange", ask);
    document.removeEventListener("pointerdown", ask);
    lock?.release().catch(() => {});
  };
}
