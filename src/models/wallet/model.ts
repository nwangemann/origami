import { defineModel } from '../../engine/dsl/index.ts';

/** The sheet is half as long again as it is wide. */
const WALLET_LENGTH = 3 / 2;
/** Where the lines across the sheet fall, up from its bottom edge, in widths of the sheet. */
const WALLET_CORNERS_MEET = 1 / 2;
const WALLET_MIDDLE = WALLET_LENGTH / 2;
const WALLET_FLAP = 1;
/** Each side goes behind by this share of the width, so that the two edges meet. */
const WALLET_SIDE = 1 / 4;
/**
 * Paper points in every layer of the sheet below the flap's crease: across, then up. The flap's
 * triangle is the only paper left out, so it stays where it is as the rest folds in half.
 */
const WALLET_ACROSS = [0.06, 0.17, 0.31, 0.43, 0.57, 0.69, 0.83, 0.94];
const WALLET_UP = [0.02, 0.13, 0.21, 0.28, 0.36, 0.47, 0.52, 0.61, 0.72];

// Back-up (white) sheet, upright. The sheet is a mirror image: A is at the bottom right, B at the
// bottom left, C at the top left and D at the top right.
export default defineModel('wallet', (m) => {
  const top = m.pt([1 / 2, WALLET_LENGTH]);
  const bottom = m.pt([1 / 2, 0]);
  const across = (up: number) => m.lineAt(m.pt([1 / 2, up]), 0);
  const body = WALLET_ACROSS.flatMap((u) => WALLET_UP.map((v) => m.pt([u, v])));
  m.start({ paper: { width: 1, height: WALLET_LENGTH }, side: 'back-up' });
  m.step(
    'center',
    'Fold the right edge over to the left edge, then unfold.',
    m.foldUnfold(m.line(bottom, top), { side: 'right' }),
    {
      tip: 'Start with the white side facing up and a short edge toward you.',
      helpers: { tip: true },
    },
  );
  m.step('top-corners', 'Fold the two top corners in to the center crease, to make a point.', [
    m.fold(m.lineAt(top, -45), { side: m.pt('D') }),
    m.fold(m.lineAt(top, 45), { side: m.pt('C') }),
  ]);
  m.step('bottom-corners', 'Fold the two bottom corners in to the center crease the same way.', [
    m.fold(m.lineAt(bottom, 45), { side: m.pt('A') }),
    m.fold(m.lineAt(bottom, -45), { side: m.pt('B') }),
  ]);
  m.step(
    'tip',
    'Fold the bottom point up to where the two lower corners meet.',
    m.fold(m.bisector(bottom, m.pt([1 / 2, WALLET_CORNERS_MEET])), { side: bottom }),
  );
  m.step(
    'up',
    'Fold the bottom edge up, creasing along the upper edges of the two corners.',
    m.fold(across(WALLET_CORNERS_MEET), { side: 'below' }),
  );
  m.step(
    'down',
    'Fold the top point down over it, to touch the bottom edge.',
    m.fold(across(WALLET_FLAP), { side: 'above' }),
  );
  m.step('sides', 'Fold both sides behind, so that their edges meet at the middle of the back.', [
    m.fold(m.lineAt(m.pt([WALLET_SIDE, WALLET_MIDDLE]), 90), { side: 'right', mv: 'mountain' }),
    m.fold(m.lineAt(m.pt([1 - WALLET_SIDE, WALLET_MIDDLE]), 90), { side: 'left', mv: 'mountain' }),
  ]);
  m.step(
    'half',
    'Fold the lower half behind, up to the top edge, but leave the front point hanging down.',
    m.fold(m.lineAt(m.pt('O'), 0), {
      side: 'below',
      mv: 'mountain',
      layers: { through: body },
    }),
  );
  m.step('spin', 'Turn the wallet around, so that the point is at the top.', m.rotate(180));
  m.step('over', 'Turn the wallet over, to see its front.', m.turnOver());
});
