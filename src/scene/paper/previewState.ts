// What the preview should show right now, read from the live playhead each frame.
// Shared by the line and the arrow so they agree.
import { previewLook, type PreviewLook } from '../../engine/motion/preview.ts';
import {
  CREASE_LINES_FADE_OUT_FRACTION,
  PREVIEW_FADE_OUT_FRACTION,
  PREVIEW_HOLD_END_MS,
} from '../../engine/previewConstants.ts';
import { playhead } from '../../state/player.ts';
import { keepDrawing } from '../../state/redraw.ts';

export const makeLook = (): PreviewLook => ({ hold: 0, line: 0, opacity: 0 });

/** The step whose lines stand on the resting paper, and how long they have been drawn, ms. */
const stood = { step: -1, ms: 0 };

/** Lines that stand are drawn once, as in a hold, and then stay; −1 when none do. Once a frame. */
export function standLines(step: number, dtMs: number): void {
  if (step !== stood.step) {
    stood.step = step;
    stood.ms = 0;
  }
  if (step < 0 || stood.ms >= PREVIEW_HOLD_END_MS) return;
  stood.ms = Math.min(PREVIEW_HOLD_END_MS, stood.ms + dtMs);
  keepDrawing();
}

/** The step whose lines are a harder fold's own, which leave sooner; −1 when none is. */
let quick = -1;

/** Says, once a frame, which step's lines leave in the fold's first tenth (−1: none). */
export function fadeQuickly(step: number): void {
  quick = step;
}

/** Fills `out` for step `j`: the hold's progress, then the fold's first part fades it out. */
export function readLook(j: number, out: PreviewLook): PreviewLook {
  const h = playhead();
  const f = Math.min(1, Math.max(0, h.p - j));
  const hold = h.preview ? h.hold : 0;
  return previewLook(
    j === stood.step ? Math.max(stood.ms, hold) : hold,
    f,
    out,
    j === quick ? CREASE_LINES_FADE_OUT_FRACTION : PREVIEW_FADE_OUT_FRACTION,
  );
}
