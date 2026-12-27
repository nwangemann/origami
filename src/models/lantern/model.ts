import { defineModel } from '../../engine/dsl/index.ts';
import { openSquare, openSquarePath, tripleBlintz } from '../_bases/blintz.ts';

// Back-up (white) sheet. The top and bottom squares open into the lantern's two rims;
// the side squares stay closed and are its body.
export default defineModel('lantern', (m) => {
  const solve = { via: openSquarePath() };
  tripleBlintz(m);
  m.step(
    'top-rim',
    'Open the slit in the top square, push its inner point out to the top corner, and press flat.',
    openSquare(m, 'top'),
    {
      solve,
      tip: 'The small square becomes a wide rectangle: the top rim.',
      helpers: { tip: true },
    },
  );
  m.step(
    'bottom-rim',
    'Open the bottom square the same way, pushing its inner point down to the bottom corner.',
    openSquare(m, 'bottom'),
    { solve, tip: 'The side squares stay closed.', helpers: { tip: true } },
  );
});
