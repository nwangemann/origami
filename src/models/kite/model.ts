import { defineModel } from '../../engine/dsl/index.ts';

// Back-up (white) sheet turned a corner toward the folder. The sheet is a mirror image, so with A at
// the bottom, D is on the right and B on the left. A becomes the kite's tail end.
export default defineModel('kite', (m) => {
  const spine = m.line(m.pt('A'), m.pt('C'));
  const toMiddle = (side: 'left' | 'right') =>
    m.fold(
      m.angleBisector(
        m.edge(side === 'left' ? 'lower-left' : 'lower-right'),
        spine,
        m.plane(side === 'left' ? -0.1 : 0.1, -0.5),
      ),
      { side },
    );
  m.start({ paper: 'square', side: 'back-up', rotate: -45 });
  m.step(
    'center',
    'Fold the left corner over to the right corner, then unfold.',
    m.foldUnfold(spine, { side: 'left' }),
    {
      tip: 'Start with the white side facing up and a corner toward you.',
      helpers: { tip: true },
    },
  );
  m.step('right-edge', 'Fold the lower right edge in to the center crease.', toMiddle('right'));
  m.step('left-edge', 'Fold the lower left edge in to meet it.', toMiddle('left'));
});
