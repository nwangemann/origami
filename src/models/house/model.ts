import { defineModel } from '../../engine/dsl/index.ts';
import { DOOR, roof } from '../_bases/roof.ts';

// Back-up (white) sheet, folded in half to a strip whose folded edge is at the top. The two ends fold
// in as doors; each then opens, and its top spreads into one of the two roofs.
export default defineModel('house', (m) => {
  m.start({ paper: 'square', side: 'back-up' });
  m.step(
    'half',
    'Fold the top edge down to the bottom edge.',
    m.fold(m.bisector(m.pt('D'), m.pt('A')), { side: 'above' }),
    {
      tip: 'Start with the white side facing up; the colored side becomes the outside.',
      helpers: { tip: true },
    },
  );
  m.step(
    'middle',
    'Fold the right side over to the left side, crease it, then unfold.',
    m.foldUnfold(m.centerLine('vertical'), { side: 'right' }),
  );
  m.step(
    'right-door',
    'Fold the right edge in to the middle crease.',
    m.fold(m.lineAt(m.plane(DOOR, 0), 90), { side: 'right' }),
  );
  m.step(
    'left-door',
    'Fold the left edge in to meet it at the middle.',
    m.fold(m.lineAt(m.plane(-DOOR, 0), 90), { side: 'left' }),
  );
  m.step(
    'right-roof',
    'Open the right flap’s front layer out to the right, and press its top flat into a roof.',
    roof(m, -1),
  );
  m.step('left-roof', 'Open the left flap the same way, for the second roof.', roof(m, 1));
});
