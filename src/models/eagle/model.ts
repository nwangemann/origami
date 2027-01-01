import { defineModel } from '../../engine/dsl/index.ts';

// Everything here is a share of half the sheet's diagonal, from the center.
/** The top and bottom corners fold in along these creases, a third of the way out. */
const EAGLE_THIRD = 1 / 3;
/** The wings bend this far to each side of the middle, which leaves a ridge to hold it by. */
const EAGLE_RIDGE = 1 / 10;
/** Each half of the long edge comes down at this angle, to lie along the middle. */
const EAGLE_WING = 45;

/** Half the diagonal of a sheet one wide. */
const HALF_DIAGONAL = Math.SQRT1_2;

// Back-up (white) sheet on its corner. The sheet is a mirror image: A is at the bottom, D on the
// right, B on the left and C at the top.
export default defineModel('eagle', (m) => {
  /** The paper point `x` to the right and `y` up as the sheet first lies. */
  const at = (x: number, y: number) => m.pt([(1 + y - x) / 2, (1 + x + y) / 2]);
  /** The level crease through the paper `y` up. */
  const level = (y: number) => m.line(at(-0.1, y), at(0.1, y));
  const center = m.pt('O');
  m.start({ paper: 'square', side: 'back-up', rotate: -45 });
  m.step(
    'level',
    'Fold the bottom corner up to the top corner, then unfold.',
    m.foldUnfold(level(0), { side: 'below' }),
    {
      tip: 'Start with the white side facing up and one corner toward you.',
      helpers: { tip: true },
    },
  );
  m.step(
    'top',
    'Fold the top corner down past the middle crease, as far below it as the new edge is above.',
    m.fold(level(EAGLE_THIRD), { side: m.pt('C') }),
    { tip: 'The new edge is a third of the way from the middle to the corner.' },
  );
  m.step(
    'bottom',
    'Fold the bottom corner up over it, to touch the middle of the top edge.',
    m.fold(level(-EAGLE_THIRD), { side: m.pt('A') }),
  );
  m.step(
    'half',
    'Fold the top half behind, along the middle crease.',
    m.fold(level(0), { side: at(0.5, 0.2), mv: 'mountain' }),
  );
  m.step(
    'middle',
    'Fold the right point over to the left point, crease, then unfold.',
    m.foldUnfold(m.lineAt(center, 90), { side: 'right' }),
  );
  m.step('wings', 'Fold both halves of the long top edge down, to meet along the middle crease.', [
    m.fold(m.lineAt(center, -EAGLE_WING), { side: 'right' }),
    m.fold(m.lineAt(center, 180 + EAGLE_WING), { side: 'left' }),
  ]);
  m.step(
    'ridge',
    'Fold each side over the middle crease, a finger’s width past it, crease firmly, then unfold.',
    [EAGLE_RIDGE, -EAGLE_RIDGE].map((x) =>
      m.foldUnfold(m.lineAt(m.plane(x * HALF_DIAGONAL, 0), 90), { side: x > 0 ? 'right' : 'left' }),
    ),
    { tip: 'The two creases let the wings rise level when you pinch the middle.' },
  );
});
