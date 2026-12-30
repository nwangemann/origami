import { defineModel } from '../../engine/dsl/index.ts';
import { pointRound, windmillBase } from '../_bases/windmill.ts';

// Back-up (white) sheet, a mirror image: A is at the bottom right, B bottom left, C top left, D top
// right. The base leaves two points on each side; one of each pair is folded round.
export default defineModel('pinwheel', (m) => {
  m.start({ paper: 'square', side: 'back-up' });
  windmillBase(m);
  m.step('up', 'Fold the upper point on the left straight up.', pointRound(m, 'C'), {
    tip: 'It turns along the crease from the center to the corner.',
    helpers: { tip: true },
  });
  m.step(
    'down',
    'Fold the lower point on the right straight down, so all four points turn the same way.',
    pointRound(m, 'A'),
  );
});
