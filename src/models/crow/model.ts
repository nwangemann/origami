import { defineModel } from '../../engine/dsl/index.ts';
import { crowBody } from '../_bases/crowBody.ts';

/** The turn that brings the crow's lower edge level, degrees: a quarter of a square corner. */
const CROW_TILT_DEG = -22.5;
/** The beak's crease crosses the back this share of the way from the point to the sheet's center. */
const CROW_BEAK_AT = 1 / 3;
/** The crease's slant, degrees. At 25 the beak passes through the layers beside it. */
const CROW_BEAK_DEG = 15;

// Back-up (white) sheet, turned so that A points right and C left: A becomes the tail, C the head.
// The narrow end is folded first. Folding in half puts the colored side outside.
export default defineModel('crow', (m) => {
  crowBody(m, {
    tip: 'Start with the white side facing up; the colored side becomes the crow.',
    helpers: { tip: true },
  });
  m.step(
    'tilt',
    'Turn the paper a little clockwise, until the lower right edge lies level.',
    m.rotate(CROW_TILT_DEG),
  );
  m.step(
    'beak',
    'Push the left point down between the two layers, so it comes out below as a beak.',
    m.reverseFold(m.lineAt(m.along(m.pt('C'), m.pt('O'), CROW_BEAK_AT), CROW_BEAK_DEG), {
      kind: 'inside',
      flap: m.pt('C'),
    }),
    {
      tip: 'Crease the point back and forth first, then open the layers a little and push it in.',
      helpers: { watchSlowly: true, tip: true },
    },
  );
});
