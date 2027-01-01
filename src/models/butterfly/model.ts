import { defineModel } from '../../engine/dsl/index.ts';
import { waterbombBase } from '../_bases/waterbombSteps.ts';

/** The wings' crease stays folded by this much, degrees, so that they stand open in a V. */
const BUTTERFLY_WING_FOLD_DEG = 56;
/** Between the body and the triangle's slanting edge, degrees. */
const BUTTERFLY_HALF_POINT_DEG = 45;
/** Paper points beside the body's crease: both sides of it, in the front and the back layer. */
const BUTTERFLY_BODY: [number, number][] = [
  [0.48, 0.2],
  [0.52, 0.2],
  [0.48, 0.8],
  [0.52, 0.8],
];

// The waterbomb base, colored side out, its closed point at the top. The front layer's two corners
// are pleated, in to the middle and out again, which makes the lower wings; the back layer's are
// the upper wings.
export default defineModel('butterfly', (m) => {
  /** A crease from the closed point, `share` of the way from the body to the slanting edge. */
  const from = (share: number, way: 1 | -1) =>
    m.lineAt(m.pt('O'), 270 + way * share * BUTTERFLY_HALF_POINT_DEG);
  const body = () => m.lineAt(m.pt('O'), 90);
  m.start({ paper: 'square', side: 'front-up' });
  waterbombBase(m, 'up', {
    tip: 'Start with the colored side facing up; it becomes the outside.',
    helpers: { tip: true },
  });
  m.step(
    'left-in',
    'Fold the front layer’s left edge in to the middle, creasing from the top point.',
    m.fold(from(1 / 2, -1), { side: 'left', layers: 'top' }),
  );
  m.step(
    'left-out',
    'Fold the edge now at the middle back out, to lie along the crease you just made.',
    m.fold(from(1 / 4, -1), { side: 'right', layers: 'top' }),
  );
  m.step(
    'right-in',
    'Fold the front layer’s right edge in to the middle to match.',
    m.fold(from(1 / 2, 1), { side: 'right', layers: 'top' }),
  );
  m.step(
    'right-out',
    'Fold it back out along its own crease, for the second lower wing.',
    m.fold(from(1 / 4, 1), { side: 'left', layers: 'top' }),
  );
  m.step(
    'half',
    'Fold the right half over onto the left half, and crease firmly.',
    m.fold(body(), { side: 'right' }),
  );
  m.step(
    'open',
    'Let the wings open part way, and set the butterfly on its body.',
    m.shape({
      creases: [
        {
          line: body(),
          layers: { through: BUTTERFLY_BODY.map((p) => m.pt(p)) },
          angle: BUTTERFLY_WING_FOLD_DEG,
        },
      ],
      root: m.pt('B'),
      turn: { line: body(), angle: BUTTERFLY_WING_FOLD_DEG / 2 },
    }),
  );
});
