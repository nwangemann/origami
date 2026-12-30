// The tutorial's code: a chunk of its own, asked for twice. Once it has come, a model's page
// mounts whole in the commit that changes the address, which a passage needs (`passage.ts`).
import { createElement, lazy, Suspense, useState, type ComponentType, type ReactNode } from 'react';
import { askTwice } from '../askTwice.ts';

let now: ComponentType | null = null;

const load = (): Promise<{ default: ComponentType }> =>
  askTwice(() => import('./Tutorial.tsx')).then((m) => {
    now = m.Tutorial;
    return { default: m.Tutorial };
  });

const Lazy = lazy(load);

/**
 * The page: at once if its code has come, else a `Suspense` with `fallback` that waits for it.
 * Which of the two is settled when it mounts: a change later would mount the tutorial afresh.
 */
export function TutorialPage({ fallback }: { fallback: ReactNode }): ReactNode {
  const [cameBefore] = useState(tutorialIsIn);
  return cameBefore && now
    ? createElement(now)
    : createElement(Suspense, { fallback }, createElement(Lazy));
}

/** Whether the page's code has come already. */
export const tutorialIsIn = (): boolean => now !== null;

/** Asks for the code ahead of the page (the landing, once its list is in sight). */
export function askForTutorial(): void {
  if (!now) load().catch(() => {});
}
