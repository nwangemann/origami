import { defineModel } from '../../engine/dsl/index.ts';
import type { ModelBuilder } from '../../engine/dsl/index.ts';
import { pointRound, windmillBase } from '../_bases/windmill.ts';

/** The creases that bring the sheet's edges to the middle, as shares of its side. */
const LOW = 1 / 4;
const HIGH = 3 / 4;

/** The body's diagonal, from the tail's corner to the head's: the bird's back. */
const back = (m: ModelBuilder) => m.line(m.pt([LOW, LOW]), m.pt([HIGH, HIGH]));

// Back-up (white) sheet, a mirror image: A is at the bottom right, B bottom left, C top left, D top
// right. A becomes the tail, C the head; B and D, the pajarita's feet, go inside.
export default defineModel('duck', (m) => {
  m.start({ paper: 'square', side: 'back-up' });
  windmillBase(m);
  m.step('foot-down', 'Fold the lower point on the left straight down.', pointRound(m, 'B'), {
    tip: 'It turns along the crease from the center to the corner.',
    helpers: { tip: true },
  });
  m.step(
    'foot-1',
    'Fold that point behind, along the bottom edge of the square.',
    m.fold(m.line(m.pt([LOW, LOW]), m.pt([HIGH, LOW])), { side: 'below', mv: 'mountain' }),
  );
  m.step('tail-down', 'Fold the lower point on the right straight down.', pointRound(m, 'A'));
  m.step(
    'foot-2',
    'Fold the point on the right behind, along the right edge of the square.',
    m.fold(m.line(m.pt([LOW, LOW]), m.pt([LOW, HIGH])), { side: 'right', mv: 'mountain' }),
  );
  m.step(
    'half',
    'Fold the top right half behind, along the diagonal from top left to bottom right.',
    m.fold(back(m), { side: m.pt([0.4, 0.6]), mv: 'mountain' }),
    { tip: 'The two folded points end up hidden inside.', helpers: { tip: true } },
  );
  m.step(
    'tail',
    'Fold the point at the bottom right up over the back, for the tail.',
    m.fold(back(m), { side: m.pt('A'), layers: { through: [m.pt('A')] } }),
  );
});
