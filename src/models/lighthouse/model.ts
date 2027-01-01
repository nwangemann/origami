import { defineModel, type ModelBuilder } from '../../engine/dsl/index.ts';

/** The strip's length, in widths. */
const LIGHTHOUSE_LENGTH = 3;
/** From the top edge to the crossing of the two slanting creases, in widths. */
const LIGHTHOUSE_CROSS = 1 / 2;
/** Each side of the tower folds behind this share of the strip's width. */
const LIGHTHOUSE_SIDE = 1 / 3;

// Back-up (white) strip, so the tower is white and the head colored. The sheet is a mirror image: C is at
// the top left and D at the top right. The top square becomes a waterbomb base, which is the head.
export default defineModel('lighthouse', (m: ModelBuilder) => {
  m.start({ paper: { width: 1, height: LIGHTHOUSE_LENGTH }, side: 'back-up' });
  const [left, right] = [m.pt('C'), m.pt('D')];
  const tip = m.pt([1 / 2, LIGHTHOUSE_LENGTH - LIGHTHOUSE_CROSS]);
  const fromLeft = m.line(tip, left);
  const fromRight = m.line(tip, right);
  const level = m.line(
    m.pt([0, LIGHTHOUSE_LENGTH - LIGHTHOUSE_CROSS]),
    m.pt([1, LIGHTHOUSE_LENGTH - LIGHTHOUSE_CROSS]),
  );
  /** Folds one side of the tower behind: the crease is `u` across the sheet, and `corner` moves. */
  const side = (u: number, corner: 'A' | 'B') =>
    m.fold(m.line(m.pt([u, 0]), m.pt([u, 1])), {
      side: m.pt(corner),
      mv: 'mountain',
      layers: 'bottom',
    });
  m.step(
    'slant-right',
    'Fold the top right corner down to the left edge, crease, then unfold.',
    m.foldUnfold(fromLeft, { side: right }),
    {
      tip: 'Start with the white side facing up; it becomes the tower.',
      helpers: { tip: true },
    },
  );
  m.step(
    'slant-left',
    'Fold the top left corner down to the right edge, crease, then unfold.',
    m.foldUnfold(fromRight, { side: left }),
  );
  m.step('turn', 'Turn the paper over.', m.turnOver());
  m.step(
    'level',
    'Fold the top edge down to where the slanting creases meet the sides, crease, then unfold.',
    m.foldUnfold(level, { side: 'above' }),
  );
  m.step('turn-back', 'Turn the paper over again.', m.turnOver());
  m.step(
    'head',
    'Push both sides in along the level crease and bring the top edge down, making a triangle.',
    m.collapse({
      creases: [
        { line: fromLeft, mv: 'valley' },
        { line: fromRight, mv: 'valley' },
        { line: level, mv: 'mountain' },
      ],
      root: m.pt([1 / 2, 1 / 2]),
      side: 'front',
    }),
    { tip: 'It folds along the creases you have made.' },
  );
  m.step('sides', 'Fold both sides of the long strip behind, in equal thirds.', [
    side(LIGHTHOUSE_SIDE, 'A'),
    side(1 - LIGHTHOUSE_SIDE, 'B'),
  ]);
  m.step(
    'lamp-left',
    'Fold the triangle’s left point up to its tip.',
    m.fold(m.bisector(left, tip), { side: left, layers: 'top' }),
  );
  m.step(
    'lamp-right',
    'Fold the right point up to meet it.',
    m.fold(m.bisector(right, tip), { side: right, layers: 'top' }),
  );
  m.step(
    'gallery',
    'Fold both loose points down to the bottom corner of the head.',
    m.fold(
      m.line(
        m.pt([1 / 4, LIGHTHOUSE_LENGTH - LIGHTHOUSE_CROSS / 2]),
        m.pt([3 / 4, LIGHTHOUSE_LENGTH - LIGHTHOUSE_CROSS / 2]),
      ),
      { side: 'above', layers: { through: [left, right] } },
    ),
  );
});
