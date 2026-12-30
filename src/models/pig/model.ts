import { defineModel } from '../../engine/dsl/index.ts';
import type { ModelBuilder } from '../../engine/dsl/index.ts';
import { WINDMILL_ROOT } from '../_bases/windmill.ts';

type Uv = readonly [number, number];
type Corner = 'A' | 'B' | 'C' | 'D';

/** Where the long edges fold in to the middle, as shares of the sheet's side. */
const LOW = 1 / 4;
const HIGH = 3 / 4;
/** Where the tail turns up, along the belly from the hind end. */
const TAIL = 3 / 20;
/** The slant of the tail's crease, in degrees from the belly. */
const TAIL_SLANT = 35;

/** For each corner of the sheet: its place, and the hip or shoulder where its leg starts. */
const PLACE: Readonly<Record<Corner, Uv>> = { A: [0, 0], B: [1, 0], C: [1, 1], D: [0, 1] };
const JOINT: Readonly<Record<Corner, Uv>> = {
  A: [LOW, LOW],
  B: [HIGH, LOW],
  C: [HIGH, HIGH],
  D: [LOW, HIGH],
};

const at = (m: ModelBuilder, [u, v]: Uv) => m.pt([u, v]);

/** Opens one end corner of the strip and presses it flat, its point to the middle of the sheet. */
function squash(m: ModelBuilder, c: Corner) {
  const [u, v] = PLACE[c];
  const [ju, jv] = JOINT[c];
  const joint = at(m, JOINT[c]);
  const to = (p: Uv) => ({
    line: m.line(joint, at(m, p)),
    between: [joint, at(m, p)] as [typeof joint, typeof joint],
  });
  return m.collapse({
    creases: [
      { ...to([u, 0.5]), mv: 'valley', layers: 'bottom' },
      { ...to([u, v]), mv: 'mountain', layers: 'top' },
      { ...to([ju, v]), mv: 'valley', layers: 'top' },
    ],
    flatten: [to([u, jv])],
    root: m.pt(WINDMILL_ROOT),
  });
}

/** Folds a point's edge over to the upright crease at its joint, for a leg. */
function leg(m: ModelBuilder, c: Corner, mv: 'valley' | 'mountain') {
  const joint = at(m, JOINT[c]);
  const upright = m.line(joint, m.pt([JOINT[c][0], 0.5]));
  const edge = m.line(joint, m.pt(c));
  return m.fold(m.angleBisector(edge, upright, m.along(m.pt(c), m.pt([JOINT[c][0], 0.5]), 0.5)), {
    side: m.pt(c),
    mv,
    layers: { through: [m.pt(c)] },
  });
}

// Back-up (white) sheet, a mirror image: A is at the bottom right, B bottom left, C top left, D top
// right. The long edges fold in, the four corners open into the legs, the ends are the snout and tail.
export default defineModel('pig', (m) => {
  m.start({ paper: 'square', side: 'back-up' });
  const middle = m.line(m.pt([0, 0.5]), m.pt([1, 0.5]));
  m.step(
    'middle',
    'Fold the bottom edge up to the top edge, then unfold.',
    m.foldUnfold(middle, { side: 'below' }),
    {
      tip: 'Start with the white side facing up; the colored side becomes the pig.',
      helpers: { tip: true },
    },
  );
  m.step('ends', 'Fold each side edge in to the center, crease firmly, then unfold.', [
    m.foldUnfold(m.line(m.pt([HIGH, 0]), m.pt([HIGH, 1])), { side: m.pt('B') }),
    m.foldUnfold(m.line(m.pt([LOW, 0]), m.pt([LOW, 1])), { side: m.pt('A') }),
  ]);
  m.step('edges', 'Fold the bottom and top edges in to the middle crease.', [
    m.fold(m.bisector(m.pt('A'), m.pt([0, 0.5])), { side: 'below' }),
    m.fold(m.line(m.pt([0, HIGH]), m.pt([1, HIGH])), { side: 'above' }),
  ]);
  m.step(
    'left',
    'Swing the two loose corners at the left end over to the center, and flatten the end into a point.',
    [squash(m, 'B'), squash(m, 'C')],
    {
      tip: 'As the end opens, let its outer corners fold in underneath, to the middle crease.',
      helpers: { tip: true },
    },
  );
  m.step(
    'right',
    'Do the same on the right: lift the two loose corners over to the left, and press flat.',
    [squash(m, 'A'), squash(m, 'D')],
  );
  m.step(
    'half',
    'Fold the bottom half behind, up to the top edge.',
    m.fold(middle, { side: 'below', mv: 'mountain' }),
  );
  m.step(
    'front-legs',
    'Fold each of the two front points down, its slanted edge along the upright edge beside it, for two legs.',
    [leg(m, 'C', 'valley'), leg(m, 'D', 'valley')],
  );
  m.step('back-legs', 'Fold the two points behind down the same way, to match.', [
    leg(m, 'B', 'mountain'),
    leg(m, 'A', 'mountain'),
  ]);
  m.step(
    'tail',
    'Fold the tip at the right up until it sticks out past the slanted edge above it, for a tail.',
    // Only the hind end: carried on, the crease would also catch the tips of the hind legs.
    m.fold(m.lineAt(m.pt([TAIL, 0.5]), TAIL_SLANT), {
      side: m.pt([0, 0.5]),
      layers: { through: [m.pt([0.02, 0.49]), m.pt([0.02, 0.51])] },
    }),
    {
      tip: 'Crease up to the right from the bottom edge, starting a little nearer the hind legs than the tip.',
      // Placed by eye, so the tip is offered whatever the score.
      helpers: { tip: true },
    },
  );
});
