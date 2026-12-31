import { WAIT } from '../design/pages.ts';

/**
 * Resolves when the browser has nothing else to do, or after `WAIT.idleMs` at the latest. Where a
 * browser cannot say (Safari), a short wait stands in, so that a drawn frame comes between.
 */
export const idle = (): Promise<void> =>
  new Promise((done) => {
    if (typeof requestIdleCallback === 'function') {
      requestIdleCallback(() => done(), { timeout: WAIT.idleMs });
    } else {
      setTimeout(done, WAIT.idleGapMs);
    }
  });
