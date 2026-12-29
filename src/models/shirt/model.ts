import { defineModel } from '../../engine/dsl/index.ts';
import { openSquare, openSquarePath, tripleBlintz } from '../_bases/blintz.ts';

/** How far above the middle the last fold lies, in sheet sides: clear of the slits' ends. */
const SHIRT_CLEAR = 0.002;

// Back-up (white) sheet. All four squares open into a cross, which folds in half
// with its underside out, so the slit between two corners runs down the shirt's front.
export default defineModel('shirt', (m) => {
  const solve = { via: openSquarePath() };
  tripleBlintz(m);
  m.step(
    'top',
    'Open the slit in the top square, push its inner point out to the top corner, and press flat.',
    openSquare(m, 'top'),
    { solve, tip: 'The small square becomes a wide rectangle.', helpers: { tip: true } },
  );
  m.step(
    'bottom',
    'Open the bottom square the same way, pushing its inner point down to the bottom corner.',
    openSquare(m, 'bottom'),
    { solve },
  );
  m.step(
    'left',
    'Open the left square, push its inner point out to the left corner, and press flat.',
    openSquare(m, 'left'),
    { solve },
  );
  m.step(
    'right',
    'Open the right square the same way, to finish a cross.',
    openSquare(m, 'right'),
    { solve },
  );
  m.step(
    'half',
    'Fold the top half down over the bottom half; the two side arms become the sleeves.',
    m.fold(m.lineAt(m.plane(0, SHIRT_CLEAR), 0), { side: 'above', mv: 'valley' }),
  );
});
