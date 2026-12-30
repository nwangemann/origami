import { useEffect } from 'react';

/**
 * Keeps the screen awake while the page that calls it is up: folding paper takes both hands, and a
 * dark phone in the middle of a fold needs one of them. Where the browser has no wake lock, nothing
 * happens. The browser drops the lock when the page is hidden, so it is asked for again when the
 * page shows. A refusal (a browser that wants a press first, a low battery) is asked again on the
 * next press or key, and never shown.
 */
export function useScreenAwake(): void {
  useEffect(() => {
    if (!('wakeLock' in navigator)) return;
    let left = false;
    let asking = false;
    let lock: WakeLockSentinel | null = null;
    const hold = async (): Promise<void> => {
      if (left || asking || document.visibilityState !== 'visible') return;
      if (lock && !lock.released) return;
      asking = true;
      try {
        lock = await navigator.wakeLock.request('screen');
        // The page was left while the browser was answering.
        if (left) await lock.release();
      } catch {
        // Refused: the next press asks again.
      } finally {
        asking = false;
      }
    };
    const ask = (): void => void hold();
    const asks = ['click', 'keydown'] as const;
    ask();
    document.addEventListener('visibilitychange', ask);
    for (const type of asks) window.addEventListener(type, ask, { capture: true, passive: true });
    return () => {
      left = true;
      document.removeEventListener('visibilitychange', ask);
      for (const type of asks) window.removeEventListener(type, ask, { capture: true });
      lock?.release().catch(() => {});
    };
  }, []);
}
