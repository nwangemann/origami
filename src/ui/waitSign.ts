import { useEffect, useState } from 'react';
import { WAIT } from '../design/pages.ts';

// The waiting line's clock. The line shows `WAIT.signDelayMs` after the first words, and several
// elements show it in turn: the page's own HTML, the page's shell, the page. Each goes on with the
// same wait instead of starting it again.

/** When the wait began, on the document's timeline; null when nothing is waiting. */
let began: number | null = null;
/** How many lines are in the page now. */
let shown = 0;

const now = (): number => Number(document.timeline.currentTime ?? 0);

// The wait counts only while the page is in sight. A page opened in a tab that is not looked at
// draws nothing, so its scene cannot come: the time spent there is taken out of the wait, and the
// visitor who arrives finds the page as a fresh visit would.

/** When the page was hidden, on the page's clock; null while it is in sight. */
let hiddenAt: number | null = null;
let watching = false;
/** Called whenever the page is hidden or shown again. */
const turned = new Set<() => void>();

function onVisibility(): void {
  if (document.hidden) {
    hiddenAt ??= performance.now();
  } else {
    if (hiddenAt !== null && began !== null) {
      began += performance.now() - hiddenAt;
      for (const line of document.querySelectorAll('.wait-sign:not(.is-leaving)')) {
        for (const fade of line.getAnimations()) fade.startTime = began;
      }
    }
    hiddenAt = null;
  }
  for (const tell of turned) tell();
}

function watchVisibility(): void {
  if (watching) return;
  watching = true;
  if (document.hidden) hiddenAt = performance.now();
  document.addEventListener('visibilitychange', onVisibility);
}

/** Tells `tell` when the page is hidden or shown again. Returns the way to stop. */
export function onWaitTurned(tell: () => void): () => void {
  turned.add(tell);
  return () => {
    turned.delete(tell);
  };
}

/** How long the wait has gone on, ms. */
export const waitedMs = (): number => (began === null ? 0 : now() - began);

/** Notes the wait of the line in the page's own HTML, before the app takes that line's place. */
export function keepWait(root: HTMLElement): void {
  watchVisibility();
  const fade = root.querySelector('.wait-sign')?.getAnimations()[0];
  // Before the page's first frame the animation has no start yet: the wait begins now.
  began = fade ? Number(fade.startTime ?? now()) : null;
}

/** A line has mounted: it joins the wait under way, or starts one. Returns how long it has been, ms. */
export function joinWait(line: HTMLElement | null): number {
  shown++;
  watchVisibility();
  const fade = line?.getAnimations()[0];
  began ??= now();
  // Also for the first line: its own start would be the next frame's time, a little later.
  if (fade) fade.startTime = began;
  return now() - began;
}

/** How long the line has been in sight, ms; negative while it is still held back. */
export const waitSeenMs = (): number => (began === null ? -1 : now() - began - WAIT.signDelayMs);

/** How much longer a line in sight has to stay before it may go or be replaced, ms. */
export const waitStayMs = (): number => {
  const seen = waitSeenMs();
  return began === null || seen < -WAIT.signNearMs
    ? 0
    : Math.max(0, WAIT.signMinMs - Math.max(0, seen));
};

/**
 * True once `failed` may be said: at once when no line is in sight, otherwise when the line has
 * had its moment, so that it is not shown and taken away in one blink.
 */
export function useAfterWait(failed: boolean): boolean {
  const [said, setSaid] = useState(false);
  useEffect(() => {
    if (!failed) return;
    const id = setTimeout(() => setSaid(true), waitStayMs());
    return () => clearTimeout(id);
  }, [failed]);
  return failed && said;
}

/** A line has gone. When none takes its place at once, the wait is over. */
export function leaveWait(): void {
  shown--;
  queueMicrotask(() => {
    if (shown === 0) began = null;
  });
}
