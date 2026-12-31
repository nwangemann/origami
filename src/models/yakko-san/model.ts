import { defineModel } from '../../engine/dsl/index.ts';
import { openSquare, tripleBlintz } from '../_bases/blintz.ts';

// Back-up (white) sheet. Three squares open into the sleeves and the coat; the top one is the head.
export default defineModel('yakko-san', (m) => {
  tripleBlintz(m);
  m.step(
    'right-sleeve',
    'Open the slit in the right square, push its inner point out to the right corner, and press flat.',
    openSquare(m, 'right'),
    { tip: 'The small square becomes a long rectangle: a sleeve.', helpers: { tip: true } },
  );
  m.step(
    'left-sleeve',
    'Open the left square the same way, for the other sleeve.',
    openSquare(m, 'left'),
  );
  m.step(
    'coat',
    'Open the bottom square, push its inner point down to the bottom corner, and press flat.',
    openSquare(m, 'bottom'),
    { tip: 'The top square stays closed: it is the head.', helpers: { tip: true } },
  );
});
