import { defineModel } from '../../engine/dsl/index.ts';
import { openSquare, openSquarePath, tripleBlintz } from '../_bases/blintz.ts';

// Back-up (white) sheet. The top square opens into the tops of the boots; the bottom half
// folds up in front, so the slit between two corners parts the boots; the side corners are the toes.
export default defineModel('boots', (m) => {
  tripleBlintz(m);
  m.step(
    'tops',
    'Open the slit in the top square, push its inner point out to the top corner, and press flat.',
    openSquare(m, 'top'),
    {
      solve: { via: openSquarePath() },
      tip: 'The wide rectangle is the tops of both boots.',
      helpers: { tip: true },
    },
  );
  m.step(
    'half',
    'Fold the bottom half up in front, so its corner meets the middle of the top edge.',
    m.fold(m.lineAt(m.plane(0, 0), 0), { side: 'below', mv: 'valley' }),
    { tip: 'The slit parts the boots, and the toes point apart.', helpers: { tip: true } },
  );
});
