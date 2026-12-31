// The finished model shown from any step, and the way back (docs/motion.md, "The finished model from
// any step"). The player is not asked: it stands still at the visitor's step meanwhile, so the address,
// the saved place and the words keep to it, and whatever it says is a move, which ends the showing.
import { create } from 'zustand';
import type { Model } from '../engine/types.ts';
import { waitsToMove } from './finished.ts';
import { useHelperToggles } from './helpers.ts';
import { passageOf } from './passage.ts';
import { usePlayer } from './player.ts';
import { requestRedraw } from './redraw.ts';
import { useStage } from './stage.ts';
import { atEndOf } from './visit.ts';

/**
 * `asked`: the visitor wants the finished model. `shown`: the scene draws it. The view turns the
 * second into the first in one frame, under a still of the picture before (`StepCamera`).
 */
export const useGlimpse = create<{ asked: boolean; shown: boolean }>(() => ({
  asked: false,
  shown: false,
}));
atEndOf('page', () => useGlimpse.setState({ asked: false, shown: false }));

/** Shows the finished model or goes back to the step. Paper that cannot be drawn finished stays. */
export function askGlimpse(model: Model, asked: boolean): void {
  if (asked && (waitsToMove(model) || passageOf() || !useStage.getState().drew)) return;
  useGlimpse.setState({ asked });
  requestRedraw();
}

/** The scene draws the finished model in the step's place; read per frame. */
export const glimpsed = (): boolean => useGlimpse.getState().shown;

/** A move, or a helper, is for the step's own paper: it comes back. */
function endGlimpse(): void {
  if (!useGlimpse.getState().asked) return;
  useGlimpse.setState({ asked: false });
  requestRedraw();
}
usePlayer.subscribe(endGlimpse);
useHelperToggles.subscribe(endGlimpse);
