import { defineModel } from '../../engine/dsl/index.ts';

/** The sheet is two wide and three high, a short edge toward the folder. */
const BOX_SHEET = 3 / 2;
/** A quarter of the width: how high the walls stand, how far the handles reach, half the floor. */
const BOX_WALL = 1 / 4;

// White side up, so that the box is colored outside and white within. The sides come to the middle
// and make a strip three squares long. The middle square is the floor; each outer one, halved, is an
// end and a handle. The diagonals of the floor run on through the corners of the walls, which fold
// shut on them as the box is pulled up.
export default defineModel('box', (m) => {
  /** The line across the sheet `n` wall heights from its middle. */
  const across = (n: number) => m.lineAt(m.plane(0, n * BOX_WALL), 0);
  const side = (x: 1 | -1) =>
    m.fold(m.lineAt(m.plane(x * BOX_WALL, 0), 90), { side: x > 0 ? 'right' : 'left' });
  m.start({ paper: { width: 1, height: BOX_SHEET }, side: 'back-up' });
  m.step(
    'middle',
    'Fold the right edge over to meet the left edge, then unfold.',
    m.foldUnfold(m.centerLine('vertical'), { side: 'right' }),
    {
      tip: 'Start with a short edge toward you and the white side facing up. The colored side becomes the outside.',
      helpers: { tip: true },
    },
  );
  m.step('sides', 'Fold the right and left edges in to the middle crease.', [side(1), side(-1)]);
  m.step(
    'thirds',
    'Fold the top third of the strip down, and the bottom third up over it.',
    [m.fold(across(1), { side: 'above' }), m.fold(across(-1), { side: 'below' })],
    { tip: 'Folded in three, the strip is a square.', helpers: { tip: true } },
  );
  m.step('out', 'Unfold both ends again.', m.unfold('thirds'));
  m.step('handles', 'Fold the top and bottom edges to the nearest crease, unfolding each.', [
    m.foldUnfold(across(2), { side: 'above' }),
    m.foldUnfold(across(-2), { side: 'below' }),
  ]);
  m.step('flat', 'Open the two sides out flat.', m.unfold('sides'));
  m.step(
    'first-diagonal',
    'Fold along one diagonal of the large square between the outermost creases, then unfold.',
    m.foldUnfold(m.lineAt(m.pt('O'), 45), { side: 'right' }),
    { tip: 'It runs through two corners of the small middle square.', helpers: { tip: true } },
  );
  m.step(
    'second-diagonal',
    'Fold along the other diagonal of that square, then unfold.',
    m.foldUnfold(m.lineAt(m.pt('O'), 135), { side: 'left' }),
  );
  m.step('sides-again', 'Fold both sides in to the middle crease again.', [side(1), side(-1)]);
  m.step(
    'open',
    'Part the two edges in the middle. The sides stand up, and both ends rise with them.',
    m.shape({
      creases: [],
      root: m.pt('O'),
      box: { ends: [across(1), across(-1)] },
    }),
    {
      tip: 'Press each corner fold flat against its end, and turn the handles out level.',
      helpers: { watchSlowly: true, tip: true, altAngle: true },
    },
  );
});
