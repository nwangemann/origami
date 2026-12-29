// The step shown, kept apart from the component so it has no JSX in it.
import { usePlayer } from '../state/player.ts';

/** The step (1..n) a step of the player shows: the bare sheet shows the first. */
export const dotShown = (k: number, n: number): number => Math.max(1, Math.min(n, k));

/** The step the card shows: the fold in hand under a drag, else the target. */
export function useShownStep(n: number): number {
  return usePlayer((s) => dotShown(s.step, n));
}
