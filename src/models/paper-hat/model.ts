import { defineModel } from '../../engine/dsl/index.ts';
import { HAT_SHEET_LONG, paperHat, rim } from '../_bases/hat.ts';

/** As the hat opens, the middle of its front and of its back lean out by this much, degrees. */
const HAT_LEAN_DEG = 15;
/**
 * It stands up by this much, degrees. Opened by the lean above, its rim hangs higher in the middle
 * than at the side corners, so it leans back until the back of the rim meets the stone as well.
 */
const HAT_STAND_DEG = 72;

// Back-up (white) sheet, a short edge toward the folder. The sheet is a mirror image, so A is at
// the bottom right and B at the bottom left. The first fold brings D down onto A and C onto B: that
// half is one wall of the hat, the half with A and B the other. The strip's corners go in before
// the strip goes up, so they lie inside the brim, and nothing reaches past the slanted sides, where
// the two walls' paper would cross as the hat opens.
export default defineModel('paper-hat', (m) => {
  paperHat(m);
  // The two walls are joined at the top point and along the two slanted edges alone, as the
  // helmet's are, and both bend along lines from the point.
  m.step(
    'open',
    'Stand the hat on its brim, then press its two side corners gently together to open it.',
    m.shape({
      creases: [],
      root: m.pt([0.5, HAT_SHEET_LONG / 2 - 0.25]),
      turn: { line: rim(m), angle: HAT_STAND_DEG },
      mouth: { line: m.lineAt(m.pt('O'), 0), lean: HAT_LEAN_DEG },
    }),
    {
      tip: 'Folded from a full sheet of newspaper, it is big enough to wear.',
      helpers: { tip: true },
    },
  );
});
