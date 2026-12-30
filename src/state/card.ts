// The sample card in a finished model that is made to hold one (`card` in its `site.ts`). The model
// is seen empty first; then a card fades in where its pockets hold it, and the visitor can take it
// out and put it back. It goes when the paper moves or the page is left. Kept here and not in the
// scene, since the page that follows draws the same paper on (`src/state/passage.ts`) and must show
// the card going. Per-frame code reads and moves it through the functions.
import { create } from 'zustand';
import { SAMPLE_CARD } from '../design/pages.ts';
import { finishPhase } from './finish.ts';
import { keepDrawing, requestRedraw } from './redraw.ts';
import { atEndOf } from './visit.ts';

/** Whether the visitor has the card in the model. */
export const useSampleCard = create<{ inside: boolean }>(() => ({ inside: true }));

const live = {
  /** Its model; '' before any. */
  model: '',
  /** How much of it is there, 0 to 1. */
  shown: 0,
  /** How long the finished model has been seen without it, ms. */
  rested: 0,
};

atEndOf('page', () => {
  live.rested = 0;
  useSampleCard.setState({ inside: true });
});

/** The visitor puts the card in, or takes it out: it answers at once. */
export function putCardIn(inside: boolean): void {
  live.rested = SAMPLE_CARD.restMs;
  useSampleCard.setState({ inside });
  requestRedraw();
}

/**
 * Moves the card on by a frame and answers how much of it is there, 0 to 1. `away`: how far the
 * playhead is from the finished model, in steps.
 */
export function tickCard(model: string, away: number, dtMs: number): number {
  if (live.model !== model) Object.assign(live, { model, shown: 0, rested: 0 });
  if (away > SAMPLE_CARD.movedSteps) live.shown = 0;
  const finished = away === 0 && finishPhase() === 'done';
  if (!finished) live.rested = 0;
  const wanted = finished && useSampleCard.getState().inside;
  if (wanted && live.rested < SAMPLE_CARD.restMs) {
    live.rested += dtMs;
    keepDrawing();
  } else if (wanted ? live.shown < 1 : live.shown > 0) {
    const by = wanted ? dtMs / SAMPLE_CARD.comesMs : -dtMs / SAMPLE_CARD.goesMs;
    live.shown = Math.min(1, Math.max(0, live.shown + by));
    keepDrawing();
  }
  return live.shown;
}
