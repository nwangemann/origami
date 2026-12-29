import { defineModel, type ModelBuilder } from '../../engine/dsl/index.ts';

/** The folded corners reach the quarter creases, this share of the sheet from each edge. */
const HOLDER_QUARTER = 1 / 4;
/** Each end folds behind this share of the sheet's width. */
const HOLDER_END = 0.17;

// Back-up (white) sheet, so the corners show their colored side. After the ends go behind and the paper is turned
// over, each end's strip lies in front, with a colored pocket at its top and its bottom.
export default defineModel('photo-corners', (m: ModelBuilder) => {
  const [near, far] = [HOLDER_QUARTER, 1 - HOLDER_QUARTER];
  /** A level crease across the sheet, `v` of the way up. */
  const level = (v: number) =>
    m.line(m.pt([1 / 2 - HOLDER_QUARTER / 2, v]), m.pt([1 / 2 + HOLDER_QUARTER / 2, v]));
  /** Folds a corner in to the quarter crease beside it. */
  const corner = (u: 0 | 1, v: 0 | 1) => {
    const [cu, cv] = [u ? far : near, v ? far : near];
    return m.fold(m.line(m.pt([cu, v]), m.pt([u, cv])), { side: m.pt([u, v]) });
  };
  const end = (u: number, edge: 0 | 1) =>
    m.fold(m.line(m.pt([u, near]), m.pt([u, far])), { side: m.pt([edge, 1 / 2]), mv: 'mountain' });
  m.start({ paper: 'square', side: 'back-up' });
  m.step(
    'half',
    'Fold the bottom edge up to the top edge, then unfold.',
    m.foldUnfold(level(1 / 2), { side: 'below' }),
    {
      tip: 'Start with the white side facing up; the colored side makes the four corners.',
      helpers: { tip: true },
    },
  );
  m.step('quarters', 'Fold the bottom and top edges to the middle crease, then unfold both.', [
    m.foldUnfold(level(near), { side: 'below' }),
    m.foldUnfold(level(far), { side: 'above' }),
  ]);
  m.step(
    'corners',
    'Fold all four corners in, so that each side edge lies along the nearest crease.',
    [corner(0, 0), corner(1, 0), corner(1, 1), corner(0, 1)],
  );
  m.step('edges', 'Fold the bottom and top edges to the middle again.', [
    m.fold(level(near), { side: 'below' }),
    m.fold(level(far), { side: 'above' }),
  ]);
  m.step(
    'ends',
    'Fold the left and right ends behind, a little short of where the slanting edges meet the middle.',
    [end(1 - HOLDER_END, 1), end(HOLDER_END, 0)],
    { tip: 'The crease is about two thirds of the way along each slanting edge.' },
  );
  m.step('turn', 'Turn the paper over; the four corners are pockets.', m.turnOver(), {
    tip: 'Slip the corners of a photo or a card into them.',
    helpers: { tip: true },
  });
});
