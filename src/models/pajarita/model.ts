import { defineModel } from '../../engine/dsl/index.ts';
import type { ModelBuilder } from '../../engine/dsl/index.ts';
import { pointRound, windmillBase } from '../_bases/windmill.ts';

/** The creases that bring the sheet's edges to the middle, as shares of its side. */
const LOW = 1 / 4;
const HIGH = 3 / 4;
/** Paper in the half of the body that stays in front, off every crease. */
const FRONT: [number, number] = [0.6, 0.45];

/** The body's diagonal, from the tail's corner to the head's: the bird's back. */
const back = (m: ModelBuilder) => m.line(m.pt([LOW, LOW]), m.pt([HIGH, HIGH]));

// Back-up (white) sheet, a mirror image: A is at the bottom right, B bottom left, C top left, D top
// right. A becomes the tail, B and D the feet, C the head.
export default defineModel('pajarita', (m) => {
  m.start({ paper: 'square', side: 'back-up' });
  windmillBase(m);
  m.step('tail-down', 'Fold the lower point on the right straight down.', pointRound(m, 'A'), {
    tip: 'It turns along the crease from the center to the corner.',
    helpers: { tip: true },
  });
  m.step(
    'half',
    'Fold the top right half behind, along the diagonal from top left to bottom right.',
    // Every layer that crosses the back: the middle square, and the upper sheet of the two points
    // on it. The points' own folded edges lie on the line and stay as they are.
    m.fold(back(m), { side: m.pt([0.4, 0.6]), mv: 'mountain' }),
    { tip: 'The two corners of that line stay where they are.', helpers: { tip: true } },
  );
  m.step(
    'tail',
    'Fold the front one of the two points at the bottom right up over the back, for the tail.',
    m.fold(back(m), { side: m.pt('A'), layers: { through: [m.pt('A')] } }),
  );
  m.step(
    'foot',
    'Fold the lower point on the left down to match the foot behind it.',
    pointRound(m, 'B', FRONT),
  );
});
