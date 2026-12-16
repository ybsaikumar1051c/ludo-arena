// Moves open pages and installed apps to a new deploy by themselves. Every build has its own id
// (vite.config.js): it is baked into this code and also published as /version.json. When the two
// differ, a newer version is live, so the old caches are deleted and the page reloads.
const CHECK_MS = 5 * 60 * 1000;
const TRIED = "ludo.updated-to";

async function liveBuild() {
  try {
    const res = await fetch(`/version.json?t=${Date.now()}`, { cache: "no-store" });
    return res.ok ? (await res.json()).build : null;
  } catch {
    return null;                  // offline, or a host without the file: nothing to do
  }
}

/** `isBusy` returns true while a reload would interrupt the player; the update then waits. */
export function keepUpdated(isBusy) {
  let waiting = null, lastCheck = 0;

  const apply = async () => {
    if (!waiting || isBusy()) return;
    const build = waiting;
    waiting = null;
    // once per version, so a half-finished deploy can never cause a reload loop
    if (sessionStorage.getItem(TRIED) === build) return;
    sessionStorage.setItem(TRIED, build);
    try {
      for (const key of await caches.keys()) await caches.delete(key);
      await (await navigator.serviceWorker?.getRegistration())?.update();
    } catch { /* no cache storage here: the reload alone is enough */ }
    location.reload();
  };

  const check = async () => {
    lastCheck = Date.now();
    const build = await liveBuild();
    if (build && build !== __BUILD__) waiting = build;
    apply();
  };

  check();
  setInterval(check, CHECK_MS);
  setInterval(apply, 3000);       // a waiting update goes in as soon as the game is over
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && Date.now() - lastCheck > 15000) check();      // app reopened
  });
}
