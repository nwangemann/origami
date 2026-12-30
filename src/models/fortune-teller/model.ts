import { defineModel, type ModelBuilder } from '../../engine/dsl/index.ts';

/** As the pockets open, the four points turn down by this much, degrees from flat. */
const FORTUNE_LEAN_DEG = 60;
/**
 * Until the paper opens it is seen almost square on, so that its bottom right corner is at the
 * bottom right of the picture as well, degrees.
 */
const VIEW_FLAT = { azimuth: -10, elevation: 42 };
/**
 * A fold straight away from the folder is seen from higher and a little further round, so that its
 * arrow is an arc and not a hook, while the bottom corner and edge stay at the bottom, degrees.
 */
const VIEW_AWAY = { azimuth: -26, elevation: 62 };
/** How far the corners lie from the center before the first round of folds, and before the second. */
const FIRST_REACH = Math.SQRT1_2;
const SECOND_REACH = 1 / 2;

/** Folds the corner that lies `reach` from the center, at `deg` as the folder sees it, onto it. */
const cornerIn = (m: ModelBuilder, reach: number, deg: number) => {
  const a = (deg * Math.PI) / 180;
  const tip = m.plane(reach * Math.cos(a), reach * Math.sin(a));
  return m.fold(m.bisector(tip, m.pt('O')), { side: tip });
};

/** Folds the paper in half along the line through its center at `deg`, and unfolds it. */
const halve = (m: ModelBuilder, deg: number, side: 'left' | 'right' | 'below') =>
  m.foldUnfold(m.lineAt(m.pt('O'), deg), { side });

// Back-up (white) sheet, square to the folder. The corners come in to the center on one face and
// then on the other, which leaves a square of four layers. The two diagonals and the two halves
// crease it from its center to every corner and edge, and it opens along them all at once.
export default defineModel('fortune-teller', (m) => {
  m.start({ paper: 'square', side: 'back-up' });
  m.step(
    'first-diagonal',
    'Fold the bottom right corner up to the top left corner, crease, then unfold.',
    halve(m, 45, 'right'),
    {
      tip: 'Start with the white side facing up; the colored side becomes the outside.',
      helpers: { tip: true },
      view: VIEW_FLAT,
    },
  );
  m.step(
    'second-diagonal',
    'Fold the bottom left corner up to the top right corner, crease, then unfold.',
    halve(m, 135, 'left'),
    { view: VIEW_FLAT },
  );
  m.step(
    'first-corner',
    'Fold the bottom right corner in to the center, where the creases cross.',
    cornerIn(m, FIRST_REACH, -45),
    { view: VIEW_FLAT },
  );
  m.step(
    'first-round',
    'Fold the other three corners in to the center the same way.',
    [45, 135, 225].map((deg) => cornerIn(m, FIRST_REACH, deg)),
    {
      tip: 'The edges should meet without lying over each other.',
      helpers: { tip: true },
      view: VIEW_FLAT,
    },
  );
  m.step('turn', 'Turn the paper over.', m.turnOver(), { view: VIEW_FLAT });
  m.step(
    'second-corner',
    'Fold the bottom corner up to the center.',
    cornerIn(m, SECOND_REACH, -90),
    { view: VIEW_AWAY },
  );
  m.step(
    'second-round',
    'Fold the other three corners in to the center the same way.',
    [0, 90, 180].map((deg) => cornerIn(m, SECOND_REACH, deg)),
    { view: VIEW_FLAT },
  );
  m.step(
    'first-half',
    'Fold the bottom edge up to the top edge, crease firmly, then unfold.',
    halve(m, 0, 'below'),
    { view: VIEW_AWAY },
  );
  m.step(
    'second-half',
    'Fold the right edge across to the left edge, crease firmly, then unfold.',
    halve(m, 90, 'right'),
    { view: VIEW_FLAT },
  );
  m.step(
    'turn-back',
    'Turn the paper over. Slip a thumb or finger under each of the four loose squares, from the center.',
    m.turnOver(),
    { view: VIEW_FLAT },
  );
  m.step(
    'open',
    'Push the outer corners down and together, so that each square opens into a pocket.',
    m.shape({
      creases: [],
      root: m.pt('O'),
      pockets: { at: m.pt('O'), lean: FORTUNE_LEAN_DEG },
    }),
    {
      tip: 'Keep your fingers in: each square lifts at the center as its corner goes down.',
      helpers: { watchSlowly: true, tip: true, altAngle: true },
    },
  );
});
