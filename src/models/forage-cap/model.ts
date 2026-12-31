import { defineModel, type ModelBuilder } from '../../engine/dsl/index.ts';

/** The sheet is this much longer than it is wide, as in the paper hat. */
const CAP_SHEET_LONG = 7 / 5;
/** The cap's height once the sheet is folded in half, sheet widths. */
const CAP_HALF = CAP_SHEET_LONG / 2;
/** Each top corner folds down by this much along both edges, sheet widths. */
const CAP_CORNER = 0.22;
/** Each side folds in by this much, sheet widths: halfway along the slanted corners. */
const CAP_SIDE = CAP_CORNER / 2;

// Back-up (white) sheet, a short edge toward the folder. The first fold brings C and D down onto B and A:
// that half is the front, whose band goes up first; the other band closes over the folded sides.
export default defineModel('forage-cap', (m: ModelBuilder) => {
  /** A level crease through the sheet's points `v` up from the bottom edge. */
  const level = (v: number) => m.line(m.pt([CAP_SIDE * 2, v]), m.pt([1 - CAP_SIDE * 2, v]));
  const corner = (u: 0 | 1) =>
    m.fold(
      m.line(m.pt([u ? 1 - CAP_CORNER : CAP_CORNER, CAP_HALF]), m.pt([u, CAP_HALF - CAP_CORNER])),
      {
        side: m.pt([u, CAP_HALF]),
      },
    );
  const side = (u: number, edge: number) =>
    m.fold(m.line(m.pt([u, CAP_HALF / 4]), m.pt([u, CAP_HALF / 2])), {
      side: m.pt([edge, CAP_HALF / 2]),
    });
  m.start({ paper: { width: 1, height: CAP_SHEET_LONG }, side: 'back-up' });
  m.step(
    'half',
    'Fold the top edge down to meet the bottom edge.',
    m.fold(m.lineAt(m.pt('O'), 0), { side: 'above' }),
    {
      tip: 'Start with the white side facing up and a short edge toward you.',
      helpers: { tip: true },
    },
  );
  m.step('corners', 'Fold the two top corners down, by about a fifth of the paper’s width.', [
    corner(0),
    corner(1),
  ]);
  m.step(
    'front-band',
    'Fold the front layer’s bottom edge up to the middle of the paper.',
    m.fold(level(CAP_SHEET_LONG - CAP_HALF / 4), { side: 'below', layers: 'top' }),
  );
  m.step(
    'front-band-again',
    'Fold the same strip up once more, along its top edge.',
    m.fold(level(CAP_SHEET_LONG - CAP_HALF / 2), { side: 'below', layers: 'top' }),
  );
  m.step('turn', 'Turn the paper over from side to side.', m.turnOver());
  m.step(
    'sides',
    'Fold both sides in, creasing halfway along the slanted corners.',
    [side(CAP_SIDE, 0.02), side(1 - CAP_SIDE, 0.98)],
    { tip: 'To wear it, fold the sides in until the cap fits your head.' },
  );
  m.step(
    'back-band',
    'Fold the bottom edge up to the middle, as you did on the other side.',
    m.fold(level(CAP_HALF / 4), { side: 'below' }),
  );
  m.step(
    'back-band-again',
    'Fold it up once more, over the two sides, to hold them.',
    m.fold(level(CAP_HALF / 2), { side: 'below' }),
  );
});
