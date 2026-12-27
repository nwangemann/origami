import { defineModel, type ModelBuilder } from '../../engine/dsl/index.ts';
import { evenShare } from '../_bases/blintz.ts';

/** The width of a door, and the height of the roof, in sheet sides. */
const DOOR = 1 / 4;
/** The crease the roof folds along. */
const EAVES = 1 - DOOR;
/** The crease the walls fold behind along, which leaves them as tall as the roof. */
const WALL = DOOR;
/** A paper point on the back wall, which stays still. */
const STILL: [number, number] = [0.5, 0.45];

/** The creases of the spreading roof, by name. */
const PART = { band: 'band', front: 'front', back: 'back', foot: 'foot' } as const;

/**
 * Folds the top quarter down over the two doors while the doors' top corners swing out to the sides:
 * one move, with two slanting creases at each end of the band.
 */
function spreadRoof(m: ModelBuilder) {
  // Paper points from the end of the band: `a` out to the sheet's side edge, `b` up to its top edge.
  const ends = ([-1, 1] as const).map(
    (out) => (a: number, b: number) =>
      m.pt([(out < 0 ? DOOR : 1 - DOOR) + out * a * DOOR, EAVES + b * DOOR]),
  );
  const [left, right] = [ends[0]!, ends[1]!];
  return m.collapse({
    creases: [
      {
        line: m.line(left(0, 0), right(0, 0)),
        mv: 'valley',
        layers: { through: [m.pt([0.5, EAVES - 0.05]), m.pt([0.5, EAVES + 0.05])] },
        name: PART.band,
      },
      ...ends.flatMap((p) => [
        {
          line: m.line(p(0, 0), p(1, 1)),
          mv: 'mountain' as const,
          layers: { through: [p(0.4, 0.6)] },
          name: PART.front,
        },
        {
          line: m.line(p(0, 0), p(1, -1)),
          mv: 'valley' as const,
          layers: { through: [p(0.4, -0.6)] },
          name: PART.back,
        },
      ]),
    ],
    flatten: ends.map((p) => ({
      line: m.line(p(0, 0), p(0, 1)),
      layers: { through: [p(0.2, 0.6), p(-0.2, 0.6)] },
      between: [p(0, 0), p(0, 1)] as [ReturnType<typeof p>, ReturnType<typeof p>],
      name: PART.foot,
    })),
    root: m.pt(STILL),
  });
}

/** The knots of the roof's path. */
const PATH_KNOTS = 32;
/** The ratio of the two half-angle tangents, for creases that meet at 45°. */
const RATIO = Math.SQRT2 - 1;

/** The rigid path of the roof: at each end of the band, four creases turn together, two by two. */
const roofPath = () =>
  Array.from({ length: PATH_KNOTS - 1 }, (_, i) => {
    const t = (i + 1) / PATH_KNOTS;
    const deg = 180 / Math.PI;
    const half = Math.tan((Math.PI * evenShare(t)) / 2);
    const slow = 2 * Math.atan(half * Math.sqrt(RATIO)) * deg;
    const fast = 2 * Math.atan(half / Math.sqrt(RATIO)) * deg;
    return {
      t,
      angles: {
        [PART.band]: -slow,
        [PART.front]: -slow,
        [PART.back]: fast,
        [PART.foot]: fast - 180,
      },
    };
  });

// Back-up (white) sheet. The sides close as two doors, then the top quarter folds down as the roof while the
// doors' top corners spread out as its eaves. Last, the lower half of the walls folds behind.
export default defineModel('japanese-house', (m) => {
  m.start({ paper: 'square', side: 'back-up' });
  const across = m.centerLine('horizontal');
  m.step(
    'upright',
    'Fold the right edge over to the left edge, crease firmly, then unfold.',
    m.foldUnfold(m.centerLine('vertical'), { side: 'right' }),
    { tip: 'Start with the white side facing up.', helpers: { tip: true } },
  );
  m.step(
    'across',
    'Fold the top edge down to the bottom edge, crease firmly, then unfold.',
    m.foldUnfold(across, { side: 'above' }),
  );
  m.step('doors', 'Fold both side edges in to the upright middle crease, for two doors.', [
    m.fold(m.line(m.pt([DOOR, 0]), m.pt([DOOR, 1])), { side: m.pt('A') }),
    m.fold(m.line(m.pt([1 - DOOR, 0]), m.pt([1 - DOOR, 1])), { side: m.pt('B') }),
  ]);
  m.step(
    'roof-line',
    'Fold the top edge down to the crease across the middle, crease firmly, then unfold.',
    m.foldUnfold(m.lineAt(m.pt([0.5, EAVES]), 0), { side: 'above' }),
  );
  m.step(
    'roof',
    'Pull the doors’ top corners out to the sides as you fold the top edge down again.',
    spreadRoof(m),
    {
      tip: 'Press the roof flat: its ends slant out past the walls.',
      helpers: { tip: true },
      solve: { via: roofPath() },
    },
  );
  m.step(
    'walls',
    'Fold the bottom edge behind, up to the roof’s lower edge.',
    m.fold(m.lineAt(m.pt([0.5, WALL]), 0), { side: 'below', mv: 'mountain' }),
  );
});
