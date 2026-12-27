// The chooser's code: a chunk of its own, asked for twice. Once it has come, the page mounts
// whole in the commit that changes the address, which a passage needs (`src/state/passage.ts`).
import { createElement, lazy, Suspense, type ComponentType, type ReactNode } from 'react';
import { askTwice } from '../askTwice.ts';

let now: ComponentType | null = null;

const load = (): Promise<{ default: ComponentType }> =>
  askTwice(() => import('./Chooser.tsx')).then((m) => {
    now = m.Chooser;
    return { default: m.Chooser };
  });

const Lazy = lazy(load);

/** The page: at once if its code has come, else for a `Suspense` to wait on. */
export function chooserPage(): ReactNode {
  return now
    ? createElement(now)
    : createElement(Suspense, { fallback: null }, createElement(Lazy));
}

/** Whether the page's code has come already. */
export const chooserIsIn = (): boolean => now !== null;

/** Asks for the code ahead of the page. */
export function askForChooser(): void {
  if (!now) load().catch(() => {});
}
