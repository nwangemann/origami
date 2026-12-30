import { defineModel } from '../../engine/dsl/index.ts';

/** The sheet is three wide and four high, a short edge toward the folder. */
const LETTER_LENGTH = 4 / 3;
/** The strip of both open edges turned over at the top: the pocket the points go into. */
const LETTER_HEM = 1 / 14;

// White side up, so the writing is inside. The folded edge lies at the bottom and the hem at the top.
// The two top corners, turned down to the middle, wrap the hem round both slanted edges and so close
// it into a pocket at the top point. Half the width below that point is where the slanted edges
// end; what is left under them is the band.
export default defineModel('letter', (m) => {
  /** The middle of the hem's edge, which becomes the top point. */
  const point = () => m.pt([1 / 2, LETTER_LENGTH - LETTER_HEM]);
  /** The middle of the bottom edge once the band is folded up. */
  const foot = () => m.pt([1 / 2, LETTER_LENGTH - LETTER_HEM - 1 / 2]);
  /** The lower of the hem's two layers, the pocket's cover. */
  const pocket = m.pt([1 / 2, LETTER_HEM / 3]);

  m.start({ paper: { width: 1, height: LETTER_LENGTH }, side: 'back-up' });
  m.step(
    'half',
    'Fold the bottom edge up to meet the top edge.',
    m.fold(m.centerLine('horizontal'), { side: 'below' }),
    {
      tip: 'Start with a short edge toward you and the white side facing up. Your writing goes there.',
      helpers: { tip: true },
    },
  );
  m.step(
    'hem',
    'Fold a narrow strip of both top edges down together.',
    m.fold(m.lineAt(point(), 0), { side: 'above' }),
    { tip: 'About a finger wide. This strip will hold the letter shut.', helpers: { tip: true } },
  );
  m.step('over', 'Turn the paper over.', m.turnOver());
  m.step(
    'middle',
    'Fold the right edge over to meet the left edge, then unfold.',
    m.foldUnfold(m.centerLine('vertical'), { side: 'right' }),
  );
  m.step(
    'right-corner',
    'Fold the top right corner down to the middle crease.',
    m.fold(m.lineAt(point(), -45), { side: 'above' }),
  );
  m.step(
    'left-corner',
    'Fold the top left corner down to meet it.',
    m.fold(m.lineAt(point(), 45), { side: 'above' }),
  );
  m.step(
    'band',
    'Fold the band below the two flaps up over them.',
    m.fold(m.lineAt(foot(), 0), { side: 'below' }),
  );
  m.step('over-again', 'Turn the paper over again.', m.turnOver());
  m.step('ends', 'Fold in the two small corners that stick out at the sides.', [
    m.fold(m.lineAt(point(), -45), { side: 'above' }),
    m.fold(m.lineAt(point(), 45), { side: 'above' }),
  ]);
  m.step(
    'right-point',
    'Fold the right point up to the top, and slide it under the strip.',
    m.tuck(m.lineAt(foot(), 45), { side: 'below' }, { into: pocket }),
    { tip: 'Bow the point a little, and its tip slips in.', helpers: { tip: true } },
  );
  m.step(
    'left-point',
    'Fold the left point up beside it, and slide it under the strip too.',
    m.tuck(m.lineAt(foot(), -45), { side: 'below' }, { into: pocket }),
  );
});
