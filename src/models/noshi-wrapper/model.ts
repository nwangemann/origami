import { defineModel } from '../../engine/dsl/index.ts';

/** The sheet's length, in widths of the sheet: a silver rectangle, as A-size paper is. */
const WRAPPER_LENGTH = Math.SQRT2;
/** The strip left below the triangle once a top corner has been folded over to the long edge. */
const WRAPPER_STRIP = WRAPPER_LENGTH - 1;
/** Each end goes behind by this share of the width, so that the two ends meet. */
const WRAPPER_END = 1 / 4;
/** Paper points near corner C, one on each of the front point's two layers. */
const WRAPPER_FRONT: [number, number][] = [
  [0.93, WRAPPER_LENGTH - 0.3],
  [0.7, WRAPPER_LENGTH - 0.07],
];

// Back-up (white) sheet, upright. The sheet is a mirror image: A is at the bottom right, B at the
// bottom left, C at the top left and D at the top right.
export default defineModel('noshi-wrapper', (m) => {
  const middle = () => m.pt([1 / 2, WRAPPER_STRIP]);
  const peak = () => m.pt([1 / 2, WRAPPER_LENGTH - 1 / 2]);
  const across = (up: number) => m.lineAt(m.pt([1 / 2, up]), 0);
  m.start({ paper: { width: 1, height: WRAPPER_LENGTH }, side: 'back-up' });
  m.step(
    'over',
    'Fold the top right corner over to the left edge, creasing from the top left corner.',
    m.fold(m.line(m.pt('C'), m.pt([0, WRAPPER_STRIP])), { side: m.pt('D') }),
    {
      tip: 'Start with the white side facing up and a short edge toward you.',
      helpers: { tip: true },
    },
  );
  m.step(
    'triangle',
    'Fold the top point down to the right corner, to make a triangle.',
    m.fold(m.line(m.pt([1, WRAPPER_STRIP]), peak()), { side: m.pt('C') }),
  );
  m.step(
    'front-point',
    'Fold that point, both layers of it, back up to the top.',
    m.fold(m.line(middle(), m.mid(m.pt('C'), peak())), {
      side: m.pt('C'),
      layers: { through: WRAPPER_FRONT.map((p) => m.pt(p)) },
    }),
  );
  m.step(
    'strip-half',
    'Fold the bottom edge up to the lower edge of the triangle.',
    m.fold(across(WRAPPER_STRIP / 2), { side: 'below' }),
  );
  m.step(
    'strip-quarter',
    'Fold the bottom edge up to the same line again.',
    m.fold(across((3 * WRAPPER_STRIP) / 4), { side: 'below' }),
  );
  m.step(
    'band',
    'Fold the strip up once more, over the triangle, for a band.',
    m.fold(across(WRAPPER_STRIP), { side: 'below' }),
  );
  m.step(
    'top',
    'Fold the top point behind, down to the bottom edge.',
    m.fold(m.lineAt(m.along(middle(), peak(), 1 / 2), 0), { side: 'above', mv: 'mountain' }),
  );
  m.step('ends', 'Fold both ends behind, so that they meet at the middle of the back.', [
    m.fold(m.lineAt(m.pt([WRAPPER_END, WRAPPER_STRIP]), 90), { side: 'right', mv: 'mountain' }),
    m.fold(m.lineAt(m.pt([1 - WRAPPER_END, WRAPPER_STRIP]), 90), {
      side: 'left',
      mv: 'mountain',
    }),
  ]);
});
