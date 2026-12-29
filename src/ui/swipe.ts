// The card's swipe rule, kept apart from the hook so it has no DOM in it.
import { TUTORIAL } from '../design/pages.ts';

/**
 * The step change a finished swipe asks for: +1 (swiped left, next), −1 (swiped right, previous)
 * or 0 (too short, too slow or not sideways enough). `dx`, `dy` in px, `ms` its duration.
 */
export function swipeStep(dx: number, dy: number, ms: number): -1 | 0 | 1 {
  const ax = Math.abs(dx);
  if (ax < TUTORIAL.swipeAxisRatio * Math.abs(dy)) return 0;
  const long = ax >= TUTORIAL.swipeMinPx;
  const flick =
    ax >= TUTORIAL.swipeFlickMinPx && ax / Math.max(1, ms) >= TUTORIAL.swipeFlickPxPerMs;
  if (!long && !flick) return 0;
  return dx < 0 ? 1 : -1;
}
