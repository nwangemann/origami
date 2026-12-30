// "Loop the step": once the fold has rested for a moment, the playhead goes
// back to the start of the step and plays it again.
import { atRest } from '../engine/motion/playhead.ts';
import { LAB } from './numbers.ts';
import { goTo, jump, playhead, usePlayer } from '../state/player.ts';

let rested = 0;

/** Call once per frame after the player ticks. */
export function tickLoop(dt: number, on: boolean): void {
  const h = playhead();
  const s = usePlayer.getState();
  if (!on || s.playing || s.n === 0 || !atRest(h)) {
    rested = 0;
    return;
  }
  rested += dt * 1000;
  if (rested < LAB.loopHoldMs) return;
  rested = 0;
  const from = Math.max(0, Math.round(h.p) - 1);
  jump(from);
  goTo(from + 1);
}
