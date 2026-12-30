import { defineModel, type ModelBuilder } from '../../engine/dsl/index.ts';
import { openSquare, tripleBlintz } from '../_bases/blintz.ts';

/** How far the pair stays folded, degrees: the boots stand like the covers of an open book. */
const BOOTS_FOLD_DEG = 105;

/** Each layer that the fold between the boots creases, up the sheet's middle. */
const BOOTS_LAYERS = [0.1, 0.4, 0.6, 0.8, 0.95];
/** Paper points just to both sides of that fold, on each of those layers. */
const besideFold = (m: ModelBuilder) =>
  BOOTS_LAYERS.flatMap((v) => [0.49, 0.51].map((u) => m.pt([u, v])));

// Back-up (white) sheet. The top square opens into the tops of the boots; the bottom half
// folds up in front, so the slit between two corners parts the boots; the side corners are the toes.
export default defineModel('boots', (m) => {
  tripleBlintz(m);
  m.step(
    'tops',
    'Open the slit in the top square, push its inner point out to the top corner, and press flat.',
    openSquare(m, 'top'),
    { tip: 'The wide rectangle is the tops of both boots.', helpers: { tip: true } },
  );
  m.step(
    'half',
    'Fold the bottom half up in front, so its corner meets the middle of the top edge.',
    m.fold(m.lineAt(m.plane(0, 0), 0), { side: 'below', mv: 'valley' }),
    { tip: 'The slit parts the boots, and the toes point apart.', helpers: { tip: true } },
  );
  m.step(
    'pair',
    'Fold the right boot behind the left one, along the slit.',
    m.fold(m.centerLine('vertical'), { side: 'right', mv: 'mountain' }),
    { tip: 'From the side it is one boot, its toe to the left.', helpers: { tip: true } },
  );
  m.step(
    'stand',
    'Stand the boots on their soles, and open them a little so that they stay up.',
    m.shape({
      creases: [
        {
          line: m.edge('right'),
          angle: BOOTS_FOLD_DEG,
          layers: { through: besideFold(m) },
        },
      ],
      root: m.pt([0.4, 0.1]),
      turn: { line: m.edge('bottom'), angle: 90 },
    }),
  );
});
