import { defineModel } from '../../engine/dsl/index.ts';

// Everything here is a share of half the sheet's diagonal, from the center.
/** The crease that brings the top or the bottom corner to the center. */
const PURSE_CORNER = 1 / 2;
/** The crease that brings the new edge to the middle. */
const PURSE_BAND = 1 / 4;
/** The crease that brings each side point to the center. */
const PURSE_END = 1 / 2;

// Back-up (white) sheet on its corner. The sheet is a mirror image: A is at the bottom, D on the
// right, B on the left and C at the top.
export default defineModel('purse', (m) => {
  /** The paper point `x` to the right and `y` up as the sheet first lies. */
  const at = (x: number, y: number) => m.pt([(1 + y - x) / 2, (1 + x + y) / 2]);
  /** The level crease through the paper `y` up. */
  const level = (y: number) => m.line(at(-0.1, y), at(0.1, y));
  const upright = (x: number) => m.line(at(x, -0.1), at(x, 0.1));
  m.start({ paper: 'square', side: 'back-up', rotate: -45 });
  m.step(
    'upright',
    'Fold the right corner over to the left corner, then unfold.',
    m.foldUnfold(upright(0), { side: 'right' }),
    {
      tip: 'Start with the white side facing up and one corner toward you.',
      helpers: { tip: true },
    },
  );
  m.step(
    'level',
    'Fold the bottom corner up to the top corner, then unfold.',
    m.foldUnfold(level(0), { side: 'below' }),
  );
  m.step(
    'bottom-corner',
    'Fold the bottom corner up to the center, where the creases cross.',
    m.fold(level(-PURSE_CORNER), { side: m.pt('A') }),
  );
  m.step(
    'bottom-band',
    'Fold the new bottom edge up to the middle crease.',
    m.fold(level(-PURSE_BAND), { side: at(0, -PURSE_CORNER) }),
  );
  m.step(
    'top-corner',
    'Fold the top corner down to the center.',
    m.fold(level(PURSE_CORNER), { side: m.pt('C') }),
  );
  m.step(
    'top-band',
    'Fold the new top edge down to the middle crease, to meet the other one.',
    m.fold(level(PURSE_BAND), { side: at(0, PURSE_CORNER) }),
  );
  m.step(
    'turn',
    'Turn the paper over, bringing the top edge down to the bottom.',
    m.turnOver('horizontal'),
  );
  m.step('ends', 'Fold the two side points in to meet at the center.', [
    m.fold(upright(PURSE_END), { side: m.pt('D') }),
    m.fold(upright(-PURSE_END), { side: m.pt('B') }),
  ]);
  m.step(
    'half',
    'Fold the bottom edge up to the top edge, with the two points inside.',
    m.fold(level(0), { side: at(0.2, -0.1) }),
  );
});
