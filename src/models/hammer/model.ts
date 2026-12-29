import { defineModel } from '../../engine/dsl/index.ts';

/** The sheet's length, in widths. */
const HAMMER_LENGTH = 2;
/** The long edges fold in along these lines, in widths of the sheet. */
const HAMMER_EDGE = 1 / 4;
/** Where the strip folds back on itself, from its left end; the end past it makes the head. */
const HAMMER_BACK = 5 / 8;
/** The head's crease slants from the top left corner, so that the head hangs square to the handle. */
const HAMMER_SLANT = -45;
/** Paper points in every layer of the end that folds down: from its tip, then across the sheet. */
const HAMMER_TIP = 1 / 10;
const HAMMER_LAYERS = [0.1, 0.4, 0.6, 0.9];

// Back-up (white) sheet, lying on its long edge. The sheet is a mirror image: A is at the bottom
// right, B at the bottom left, C at the top left and D at the top right.
export default defineModel('hammer', (m) => {
  /** The crease along the sheet, `v` of the way across it. */
  const along = (v: number) => m.line(m.pt([1 - 0.1, v]), m.pt([1 + 0.1, v]));
  m.start({ paper: { width: HAMMER_LENGTH, height: 1 }, side: 'back-up' });
  m.step(
    'center',
    'Fold the bottom edge up to the top edge, then unfold.',
    m.foldUnfold(along(1 / 2), { side: 'below' }),
    {
      tip: 'Start with the white side facing up and a long edge toward you.',
      helpers: { tip: true },
    },
  );
  m.step('edges', 'Fold the bottom and top edges in to the center crease.', [
    m.fold(along(HAMMER_EDGE), { side: 'below' }),
    m.fold(along(1 - HAMMER_EDGE), { side: 'above' }),
  ]);
  m.step(
    'half',
    'Fold the top half down over the bottom half, to make a narrow strip.',
    m.fold(along(1 / 2), { side: 'above' }),
  );
  const back = HAMMER_LENGTH - HAMMER_BACK;
  m.step(
    'back',
    'Fold the left end over to the right, a little less than a third of the strip.',
    m.fold(m.line(m.pt([back, 0.3]), m.pt([back, 0.4])), { side: 'left' }),
  );
  m.step(
    'head',
    'Fold that end down from the top left corner, square to the strip, to make the head.',
    m.fold(m.lineAt(m.pt([back, 1 / 2]), HAMMER_SLANT), {
      side: 'right',
      layers: { through: HAMMER_LAYERS.map((v) => m.pt([HAMMER_LENGTH - HAMMER_TIP, v])) },
    }),
  );
});
