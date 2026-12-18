// Fight positions arrive 30 times a second; they skip React state and go straight to whoever listens.
const listeners = new Set();
export const fightBus = {
  on(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  emit(m) { for (const fn of listeners) fn(m); },
};
