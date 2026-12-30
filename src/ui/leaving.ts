// A page hears that the address has changed before the page that comes is rendered. The router's
// own listener renders the next page in the same event, so these are registered first, once, as
// the app starts (`watchLeaving` in `src/App.tsx`): a page that listened for itself would hear a
// Back only after the next page had mounted, too late to start a passage (`src/state/passage.ts`).

import { PASSAGE } from '../design/pages.ts';

type Leaver = (to: string) => void;

const leavers = new Set<Leaver>();

/** On the page's root while the browser itself has shown the move (src/index.css). */
const SHOWN_CLASS = 'is-ua-moved';
/** How long the mark stays: the pages' own fades are all shorter than their first frame's wait, ms. */
const SHOWN_MS = 1200;
let shownTimer = 0;
/** On the page's root while a page leaves through mist (src/index.css). */
const MIST_CLASS = 'is-leaving-garden';
let mistTimer = 0;

/**
 * Starts listening, before the router. A Back or Forward that the browser has already shown with
 * a transition of its own (a swipe from the screen's edge) gets neither a passage nor a fade.
 */
export function watchLeaving(): void {
  for (const type of ['pushState', 'popstate']) {
    window.addEventListener(type, (e) => {
      const shown = 'hasUAVisualTransition' in e && e.hasUAVisualTransition === true;
      const root = document.documentElement;
      // A page that leaves through mist is out of sight, and gone: no passage starts from it.
      const misted = leavesThroughMist();
      clearTimeout(mistTimer);
      root.classList.remove(MIST_CLASS);
      clearTimeout(shownTimer);
      root.classList.toggle(SHOWN_CLASS, shown);
      if (shown) {
        shownTimer = window.setTimeout(() => root.classList.remove(SHOWN_CLASS), SHOWN_MS);
        return;
      }
      if (misted) return;
      const to = location.pathname;
      for (const leaver of leavers) leaver(to);
    });
  }
}

/** Calls `leaver` with the new path each time the address changes; the answer takes it back. */
export function onLeaving(leaver: Leaver): () => void {
  leavers.add(leaver);
  return () => {
    leavers.delete(leaver);
  };
}

/** The page is on its way out through mist: the address is about to change. */
export const leavesThroughMist = (): boolean =>
  document.documentElement.classList.contains(MIST_CLASS);

/**
 * Leaves the page through mist: it fades, then `go` changes the address, and the page that comes
 * fades in. For a way that no passage shows (`leaveTo.ts`).
 */
export function leaveThroughMist(go: () => void): void {
  document.documentElement.classList.add(MIST_CLASS);
  mistTimer = window.setTimeout(go, PASSAGE.mistOutMs);
}
