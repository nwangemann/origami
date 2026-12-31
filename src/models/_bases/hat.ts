import type { ModelBuilder } from '../../engine/dsl/index.ts';

// Steps that the paper hat and the paper boat share. This file exports no model, so a published
// script may import it (a build may not hold an exercise).

/** The sheet is this much longer than it is wide: seven by five, as in the diagram of 1883. */
export const HAT_SHEET_LONG = 7 / 5;

/** The strip left below the folded corners, sheet widths: the brim's height. */
export const HAT_BRIM = HAT_SHEET_LONG / 2 - 0.5;

/** The end of the rim above each corner of the sheet, on the paper. */
const RIM_END: Readonly<Record<'A' | 'B' | 'C' | 'D', [number, number]>> = {
  A: [0, HAT_BRIM],
  B: [1, HAT_BRIM],
  C: [1, HAT_SHEET_LONG - HAT_BRIM],
  D: [0, HAT_SHEET_LONG - HAT_BRIM],
};

/** The level line along the lower edges of the two folded corners, `HAT_BRIM` above A and B. */
export const rim = (m: ModelBuilder) => m.line(m.pt(RIM_END.A), m.pt(RIM_END.B));

/**
 * Folds in the two bottom corners of the top layer's strip, `right` and `left` as seen, each along
 * the line from the end of the rim at 45°: turned up, the brim ends flush with the slanted sides.
 */
const stripCorners = (m: ModelBuilder, right: 'B' | 'D', left: 'A' | 'C') =>
  (
    [
      [right, 45],
      [left, -45],
    ] as const
  ).map(([corner, deg]) =>
    m.fold(m.lineAt(m.pt(RIM_END[corner]), deg), {
      side: m.pt(corner),
      layers: { through: [m.pt(corner)] },
    }),
  );

/** Folds the top layer's strip up along the rim. */
const brim = (m: ModelBuilder) => m.fold(rim(m), { side: 'below', layers: 'top' });

/**
 * The flat paper hat in eight steps, from a sheet lying white side up with a short edge toward the
 * folder: fold it in half, bring two corners down to a point, and turn a brim up on each side. The
 * sheet is a mirror image: the first fold brings D down onto A, at the bottom right, and C onto B.
 */
export function paperHat(m: ModelBuilder) {
  m.start({ paper: { width: 1, height: HAT_SHEET_LONG }, side: 'back-up' });
  m.step(
    'half',
    'Fold the top edge down to meet the bottom edge.',
    m.fold(m.lineAt(m.pt('O'), 0), { side: 'above' }),
    {
      tip: 'Start with the white side facing up and a short edge toward you.',
      helpers: { tip: true },
    },
  );
  m.step(
    'right-corner',
    'Fold the top right corner down, so that the top edge lies along the middle of the paper.',
    m.fold(m.lineAt(m.pt('O'), -45), { side: m.pt([0, HAT_SHEET_LONG / 2]) }),
  );
  m.step(
    'left-corner',
    'Fold the top left corner down beside it the same way, to make a point at the top.',
    m.fold(m.lineAt(m.pt('O'), 45), { side: m.pt([1, HAT_SHEET_LONG / 2]) }),
  );
  m.step(
    'front-corners',
    'Fold in the front layer’s two bottom corners, so that their side edges lie along the triangles’ lower edge.',
    stripCorners(m, 'D', 'C'),
    { tip: 'They make the ends of the brim follow the slanted sides.', helpers: { tip: true } },
  );
  m.step(
    'front-brim',
    'Fold the front layer’s bottom strip up over the triangles, for the brim.',
    brim(m),
  );
  m.step('turn', 'Turn the paper over from side to side.', m.turnOver());
  m.step(
    'back-corners',
    'Fold in the two bottom corners the same way, up to the folded edge underneath.',
    stripCorners(m, 'B', 'A'),
  );
  m.step('back-brim', 'Fold this strip up over the same edge, to match the other brim.', brim(m));
}
