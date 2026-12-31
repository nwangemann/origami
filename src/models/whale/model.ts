import { defineModel } from '../../engine/dsl/index.ts';

/** Where a kite's crease leaves the sheet, as a share of its side: the tangent of 22.5 degrees. */
const WHALE_KITE_AT = Math.SQRT2 - 1;
/** Each brow's crease meets the top edge this share of the way from its middle to its end. */
const WHALE_BROW_IN = 0.5;
/** And it meets the long edge this share of the way from the wide corner to the narrow point. */
const WHALE_BROW_DOWN = 1 / 4;
/** The tail's crease crosses the belly this share of the way from the point to the sheet's center. */
const WHALE_TAIL_AT = 0.45;
/** Where the tail points, degrees from the way it lay, counter-clockwise. */
const WHALE_TAIL_DEG = 80;

// Back-up (white) sheet, turned so that A points down and C up: A becomes the tail, C the mouth.
// C folds behind, so the half fold leaves its white side outside, as the whale's pale mouth.
export default defineModel('whale', (m) => {
  const middle = m.line(m.pt('A'), m.pt('C'));
  const left = m.pt([1, WHALE_KITE_AT]);
  const right = m.pt([WHALE_KITE_AT, 1]);
  const toMiddle = (corner: 'B' | 'D') =>
    m.fold(m.angleBisector(m.line(m.pt('A'), m.pt(corner)), middle), { side: m.pt(corner) });
  // The middle of the top edge: a paper point that stays put when the first brow is folded.
  const top = m.pt([(1 + WHALE_KITE_AT) / 2, (1 + WHALE_KITE_AT) / 2]);
  const brow = (end: typeof left, side: 'left' | 'right') =>
    m.fold(m.line(m.along(top, end, WHALE_BROW_IN), m.along(end, m.pt('A'), WHALE_BROW_DOWN)), {
      side,
    });
  m.start({ paper: 'square', side: 'back-up', rotate: -45 });
  m.step(
    'center',
    'Fold the right corner over to the left corner, then unfold.',
    m.foldUnfold(middle, { side: 'right' }),
    {
      tip: 'Start with the white side facing up; the colored side becomes the whale.',
      helpers: { tip: true },
    },
  );
  m.step('left-edge', 'Fold the lower left edge in to the center crease.', toMiddle('B'));
  m.step('right-edge', 'Fold the lower right edge in to meet it, making a kite.', toMiddle('D'));
  m.step(
    'mouth',
    'Fold the top corner away behind, along the line between the two wide corners.',
    m.fold(m.line(left, right), { side: m.pt('C'), mv: 'mountain' }),
  );
  m.step(
    'brow',
    'Fold both wide corners in toward the middle, to round the head.',
    [brow(left, 'left'), brow(right, 'right')],
    {
      tip: 'Each crease cuts off a quarter of the top edge and a quarter of the long side edge.',
      // Placed by eye, so the tip is offered whatever the score.
      helpers: { tip: true },
    },
  );
  m.step(
    'half',
    'Fold the left half over the right half, along the center line.',
    m.fold(middle, { side: 'left' }),
  );
  m.step('turn', 'Turn the paper so the narrow point faces right.', m.rotate(90));
  m.step(
    'tail',
    'Push the narrow point up between the two layers, so it stands up as a tail.',
    m.reverseFold(m.lineAt(m.along(m.pt('A'), m.pt('O'), WHALE_TAIL_AT), WHALE_TAIL_DEG / 2), {
      kind: 'inside',
      flap: m.pt('A'),
    }),
    {
      tip: 'Crease the point back and forth first, then open the layers a little and push it in.',
      helpers: { watchSlowly: true, tip: true },
    },
  );
});
