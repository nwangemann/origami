// Whether the visitor asks for less motion (`prefers-reduced-motion: reduce`). Asked of the browser
// here and nowhere else in the app; a change while a page is open is followed at once. The style
// sheet has its own media query, and so has the page's first line of script, which runs before the
// app (`scripts/page-shell.ts`).
import { create } from 'zustand';

// The page's first words are rendered in Node too, which has no such setting.
const query =
  typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;

/** For the interface, which renders by it, and for what must hear of a change. */
export const useReducedMotion = create<boolean>(() => query?.matches ?? false);

query?.addEventListener('change', () => useReducedMotion.setState(query.matches));

/** For frames and handlers. */
export const reducedMotion = (): boolean => useReducedMotion.getState();
