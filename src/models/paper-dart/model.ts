import { defineModel, type ModelBuilder } from '../../engine/dsl/index.ts';

/** The sheet's length, in widths: A4's proportions. */
const DART_LENGTH = Math.SQRT2;
/** The corner folds' angle from the center line, degrees. The slanting edges' folds halve it. */
const DART_CORNER_DEG = 45;
const DART_EDGE_DEG = DART_CORNER_DEG / 2;
/** The wings' folds halve it again, so each wing's slanting edge meets the long folded edge. */
const DART_WING_DEG = DART_EDGE_DEG / 2;
/** Each wing opens to a right angle with the body, level when the body stands upright. */
const DART_WING_OPEN_DEG = 90;
/** The finished dart turns up onto its long folded edge by this much. */
const DART_STAND_DEG = 90;

// White side up, a short edge away from the folder. The sheet is a mirror image: D is at the top right.
// The second wing folds behind, with no turn-over: the long folded edge then stays on the sheet's center
// line, and the dart ends in the middle of the stone.
// The flaps stay outside and ride on the wings, so the wings open along one crease each.
export default defineModel('paper-dart', (m: ModelBuilder) => {
  m.start({ paper: { width: 1, height: DART_LENGTH }, side: 'back-up' });
  /** The middle of the top edge. Every slanting crease runs through it. */
  const nose = m.pt([1 / 2, DART_LENGTH]);
  /** Straight down from the nose, degrees. */
  const down = -90;
  // A wing is the sheet, the edge flap and the corner's two pieces between them. The corner joins the flap
  // only along the center line, so a point on the sheet's wing and one on the corner name all four layers.
  const wing = (half: 'right' | 'left') => {
    const u = (x: number) => (half === 'right' ? x : 1 - x);
    return { through: [m.pt([u(0.2), DART_LENGTH - 1]), m.pt([u(0.2), DART_LENGTH - 0.15])] };
  };
  m.step(
    'center',
    'Fold the sheet in half the long way, then unfold.',
    m.foldUnfold(m.centerLine('vertical'), { side: 'right' }),
    {
      tip: 'Start with a short edge at the top and the white side facing up.',
      helpers: { tip: true },
    },
  );
  m.step(
    'corner-right',
    'Fold the top right corner down to the center crease.',
    m.fold(m.lineAt(nose, down + DART_CORNER_DEG), { side: 'right' }),
  );
  m.step(
    'corner-left',
    'Fold the top left corner down to meet it.',
    m.fold(m.lineAt(nose, down - DART_CORNER_DEG), { side: 'left' }),
  );
  m.step(
    'edge-right',
    'Fold the right slanting edge in to the center crease.',
    m.fold(m.lineAt(nose, down + DART_EDGE_DEG), { side: 'right' }),
  );
  m.step(
    'edge-left',
    'Fold the left slanting edge in to meet it.',
    m.fold(m.lineAt(nose, down - DART_EDGE_DEG), { side: 'left' }),
  );
  m.step(
    'half',
    'Fold the right half away behind the left along the center crease, with the flaps outside.',
    m.fold(m.centerLine('vertical'), { side: 'right', mv: 'mountain' }),
  );
  m.step(
    'wing-1',
    'Fold the top wing across to the right, its slanting edge onto the long folded edge.',
    m.fold(m.lineAt(nose, down - DART_WING_DEG), { side: 'left', layers: wing('left') }),
    { tip: 'Crease firmly; the nose is many layers thick.' },
  );
  m.step(
    'wing-2',
    'Fold the other wing back behind to match, its slanting edge onto the same folded edge.',
    m.fold(m.lineAt(nose, down - DART_WING_DEG), {
      side: 'left',
      mv: 'mountain',
      layers: wing('right'),
    }),
  );
  m.step(
    'open',
    'Lift both wings until they are level, and set the dart on its long folded edge.',
    m.shape({
      creases: [
        {
          line: m.lineAt(nose, down - DART_WING_DEG),
          angle: 180 - DART_WING_OPEN_DEG,
          // Points of the outer sheet, on the body and on the wing of each half: they name the sheet's
          // own creases on the wings' line and leave the flaps' creases folded.
          layers: {
            through: [
              m.pt([0.4, 0.2]),
              m.pt([0.6, 0.2]),
              m.pt([0.2, DART_LENGTH - 1]),
              m.pt([0.8, DART_LENGTH - 1]),
            ],
          },
        },
      ],
      root: m.pt([0.45, 0.2]),
      turn: { line: m.line(m.pt([1 / 2, 0]), nose), angle: DART_STAND_DEG },
    }),
  );
});
