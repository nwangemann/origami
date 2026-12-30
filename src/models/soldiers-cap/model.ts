import { defineModel } from '../../engine/dsl/index.ts';
import { waterbombBase } from '../_bases/waterbombSteps.ts';

// The waterbomb base with its closed point O up and the colored side out. Its front layer is the
// half of the sheet with B (left) and A (right): both points go up to O, and make a diamond whose
// side corners then fold in to the middle.
export default defineModel('soldiers-cap', (m) => {
  /** The diamond's side corners and its middle, once both front points are up. */
  const leftCorner = m.pt([0.75, 0.25]);
  const rightCorner = m.pt([0.25, 0.25]);
  const diamondMiddle = m.mid(m.pt('O'), m.pt([0.5, 0]));
  m.start({ paper: 'square', side: 'front-up' });
  waterbombBase(m, 'up', {
    tip: 'Start with the colored side facing up; it becomes the outside of the cap.',
    helpers: { tip: true },
  });
  m.step(
    'left-up',
    'Fold the front layer’s left point up to the top point.',
    m.fold(m.bisector(m.pt('B'), m.pt('O')), { side: m.pt('B'), layers: 'top' }),
  );
  m.step(
    'right-up',
    'Fold the front layer’s right point up beside it, to make a diamond.',
    m.fold(m.bisector(m.pt('A'), m.pt('O')), { side: m.pt('A'), layers: 'top' }),
  );
  m.step(
    'left-in',
    'Fold the diamond’s left corner in to its middle.',
    m.fold(m.bisector(leftCorner, diamondMiddle), { side: leftCorner, layers: 'top' }),
  );
  m.step(
    'right-in',
    'Fold the diamond’s right corner in to meet it.',
    m.fold(m.bisector(rightCorner, diamondMiddle), { side: rightCorner, layers: 'top' }),
  );
});
