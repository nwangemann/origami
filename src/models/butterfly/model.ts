import { defineModel } from '../../engine/dsl/index.ts';

/** The wings' crease stays folded by this much, degrees, so that they stand open in a V. */
const BUTTERFLY_WING_FOLD_DEG = 70;
/** The front wings' crease, degrees from the top edge: a third of the right angle to the body. */
const BUTTERFLY_WING_SLANT_DEG = 30;
/** Paper points beside the body's crease: both sides of it, in the front and the back layer. */
const BUTTERFLY_BODY: [number, number][] = [
  [0.4, 0.2],
  [0.6, 0.2],
  [0.4, 0.8],
  [0.6, 0.8],
];

// The waterbomb base, colored side out, its point toward the folder. The front wings'
// crease leaves the middle of the top edge.
export default defineModel('butterfly', (m) => {
  const mid = (a: 'A' | 'B' | 'C' | 'D', b: 'A' | 'B' | 'C' | 'D') => m.mid(m.pt(a), m.pt(b));
  const upright = () => m.line(mid('A', 'B'), mid('D', 'C'));
  const level = () => m.line(mid('A', 'D'), mid('B', 'C'));
  const notch = () => m.pt([0.5, 0]);
  const body = () => m.lineAt(m.pt('O'), 90);
  m.start({ paper: 'square', side: 'front-up' });
  m.step(
    'book-1',
    'Fold the right edge over to the left edge, then unfold.',
    m.foldUnfold(upright(), { side: 'right' }),
    { tip: 'Start with the colored side facing up.', helpers: { tip: true } },
  );
  m.step(
    'book-2',
    'Fold the bottom edge up to the top edge, then unfold.',
    m.foldUnfold(level(), { side: 'below' }),
  );
  m.step('turn', 'Turn the paper over, white side up.', m.turnOver());
  m.step(
    'diagonal-1',
    'Fold in half from corner to corner, then unfold.',
    m.foldUnfold(m.line(m.pt('A'), m.pt('C')), { side: m.pt('B') }),
  );
  m.step(
    'diagonal-2',
    'Fold in half between the other two corners, then unfold.',
    m.foldUnfold(m.line(m.pt('B'), m.pt('D')), { side: m.pt('A') }),
  );
  m.step(
    'base',
    'Push both sides in along the middle crease, and bring the top edge down onto the bottom edge.',
    m.collapse({
      creases: [
        { line: m.line(m.pt('A'), m.pt('C')), mv: 'valley' },
        { line: m.line(m.pt('B'), m.pt('D')), mv: 'valley' },
        { line: level(), mv: 'mountain' },
      ],
      root: m.pt([0.4, 0.1]),
      place: { point: m.pt('O'), to: 'down', face: 'front' },
    }),
    {
      tip: 'It closes along its creases into a triangle with two flaps on each side. Then turn its point toward you.',
    },
  );
  m.step(
    'left',
    'Fold the front layer’s left corner down, on a slant from the middle of the top edge.',
    m.fold(m.lineAt(notch(), BUTTERFLY_WING_SLANT_DEG), { side: 'above', layers: 'top' }),
    { tip: 'The crease, and then the edge of the flap, cut the corner into three equal angles.' },
  );
  m.step(
    'right',
    'Fold the front layer’s right corner down to match.',
    m.fold(m.lineAt(notch(), -BUTTERFLY_WING_SLANT_DEG), { side: 'above', layers: 'top' }),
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
      root: m.pt('A'),
      turn: { line: body(), angle: BUTTERFLY_WING_FOLD_DEG / 2 },
    }),
  );
});
