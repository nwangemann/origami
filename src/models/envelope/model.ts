import { defineModel } from '../../engine/dsl/index.ts';

// Back-up (white) sheet turned a corner toward the folder, so that the four flaps close it into a
// square that stands on its edge, like an envelope. The sheet is a mirror image: with A at the
// bottom, D is on the right, B on the left and C at the top, the flap that closes last.
/** How far the top flap stays folded, degrees: it stands open, so the pocket and its white lining show. */
const ENVELOPE_FLAP_DEG = 60;

export default defineModel('envelope', (m) => {
  const cornerIn = (name: 'A' | 'B' | 'C' | 'D') =>
    m.fold(m.bisector(m.pt(name), m.pt('O')), { side: m.pt(name) });
  m.start({ paper: 'square', side: 'back-up', rotate: -45 });
  m.step(
    'first-diagonal',
    'Fold the right corner over to the left corner, then unfold.',
    m.foldUnfold(m.line(m.pt('A'), m.pt('C')), { side: 'right' }),
    {
      tip: 'Start with the white side facing up; the colored side becomes the outside.',
      helpers: { tip: true },
    },
  );
  m.step(
    'second-diagonal',
    'Fold the bottom corner up to the top corner, then unfold.',
    m.foldUnfold(m.line(m.pt('B'), m.pt('D')), { side: 'below' }),
  );
  m.step('left', 'Fold the left corner in to the center, where the creases cross.', cornerIn('B'));
  m.step('right', 'Fold the right corner in to meet it at the center.', cornerIn('D'));
  m.step('bottom', 'Fold the bottom corner up to the center.', cornerIn('A'), {
    tip: 'This makes the pocket: slip a small note in now.',
  });
  m.step(
    'top',
    'Fold the top corner down to the center, for the flap, and crease firmly.',
    cornerIn('C'),
  );
  m.step(
    'open',
    'Let the flap stand open again, ready for a small note.',
    m.shape({
      creases: [{ line: m.line(m.pt([1, 0.5]), m.pt([0.5, 1])), angle: ENVELOPE_FLAP_DEG }],
      root: m.pt([0.4, 0.4]),
    }),
  );
});
