import { defineModel, type ModelBuilder } from '../../engine/dsl/index.ts';
import { DOOR, roof } from '../_bases/roof.ts';

/** The keyboard's crease, from the folded edge down, in sheet sides. */
const KEYS = 3 / 8;

/** The finished piano's sides stand square to its back, degrees. */
const SIDE_DEG = 90;

/** A point on every layer that a side's crease crosses. */
const sideLayers = (m: ModelBuilder, s: 1 | -1) =>
  [
    [0.45, 0.1],
    [0.1, 0.1],
    [0.45, 0.47],
    [0.45, 0.53],
  ].map(([d, v]) => m.pt([0.5 + s * d!, v!]));

// Back-up (white) sheet, folded in half to a strip whose folded edge is at the top. The two ends fold
// in as doors; each then opens, and its top spreads into one of two roofs: the house. The bottom of its
// front turns up as the keyboard, and the sides fold in and open halfway to stand it up.
export default defineModel('piano', (m) => {
  m.start({ paper: 'square', side: 'back-up' });
  m.step(
    'half',
    'Fold the top edge down to the bottom edge.',
    m.fold(m.bisector(m.pt('D'), m.pt('A')), { side: 'above' }),
    {
      tip: 'Start with the white side facing up; the colored side becomes the outside.',
      helpers: { tip: true },
    },
  );
  m.step(
    'middle',
    'Fold the right side over to the left side, crease it, then unfold.',
    m.foldUnfold(m.centerLine('vertical'), { side: 'right' }),
  );
  m.step(
    'right-door',
    'Fold the right edge in to the middle crease.',
    m.fold(m.lineAt(m.plane(DOOR, 0), 90), { side: 'right' }),
  );
  m.step(
    'left-door',
    'Fold the left edge in to meet it at the middle.',
    m.fold(m.lineAt(m.plane(-DOOR, 0), 90), { side: 'left' }),
  );
  m.step(
    'right-roof',
    'Open the right flap’s front layer out to the right, and press its top flat into a roof.',
    roof(m, -1),
  );
  m.step('left-roof', 'Open the left flap the same way, for the second roof.', roof(m, 1));
  m.step(
    'keys',
    'Fold the bottom edge of the middle panel up to the roof, for the keyboard.',
    m.fold(m.lineAt(m.plane(0, -KEYS), 0), {
      side: 'below',
      layers: { through: [m.pt([0.95, 0.95])] },
    }),
  );
  m.step(
    'right-side',
    'Fold the right side in to the middle.',
    m.fold(m.lineAt(m.plane(DOOR, 0), 90), { side: 'right' }),
  );
  m.step(
    'left-side',
    'Fold the left side in to meet it.',
    m.fold(m.lineAt(m.plane(-DOOR, 0), 90), { side: 'left' }),
  );
  m.step(
    'stand',
    'Open both sides halfway, and stand the piano on its bottom edges.',
    m.shape({
      creases: [
        {
          line: m.lineAt(m.plane(DOOR, 0), 90),
          angle: SIDE_DEG,
          layers: { through: sideLayers(m, -1) },
        },
        {
          line: m.lineAt(m.plane(-DOOR, 0), 90),
          angle: SIDE_DEG,
          layers: { through: sideLayers(m, 1) },
        },
      ],
      root: m.pt([0.4, 0.3]),
      turn: { line: m.lineAt(m.plane(0, -2 * DOOR), 0), angle: 90 },
    }),
  );
});
