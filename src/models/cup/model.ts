import { defineModel } from '../../engine/dsl/index.ts';

/** The finished cup turns up onto its bottom edge by this much, degrees: upright. */
const CUP_STAND_DEG = 90;
/** As the cup's mouth opens, the middle of each wall leans out by this much, degrees. */
const CUP_LEAN_DEG = 20;

// Back-up (white) sheet turned a corner toward the folder. The sheet is a mirror image, so with A at
// the bottom, D is on the right and B on the left.
export default defineModel('cup', (m) => {
  m.start({ paper: 'square', side: 'back-up', rotate: -45 });
  m.step(
    'fold-up',
    'Fold the bottom corner up to meet the top corner.',
    m.fold(m.line(m.pt('D'), m.pt('B')), { side: m.pt('A'), mv: 'valley' }),
    {
      tip: 'Start with the white side facing up; the colored side becomes the outside.',
      helpers: { tip: true },
    },
  );
  m.step(
    'right-corner',
    'Fold the right corner across to the left edge, so the top of the flap lies level.',
    m.fold(m.bisector(m.pt('D'), m.intersect(m.lineAt(m.pt('D'), 157.5), m.edge('upper-left'))), {
      side: m.pt('D'),
    }),
  );
  m.step(
    'left-corner',
    'Fold the left corner across to the right edge the same way.',
    m.fold(m.bisector(m.pt('B'), m.intersect(m.lineAt(m.pt('B'), 22.5), m.edge('upper-right'))), {
      side: m.pt('B'),
    }),
  );
  m.step(
    'front-flap',
    'Fold the front layer’s top corner down over the two flaps.',
    m.fold(m.line(m.pt('B'), m.pt('D')), { side: 'above', layers: 'top' }),
  );
  m.step('turn', 'Turn the cup over.', m.turnOver());
  m.step(
    'back-flap',
    'Fold the other top corner down the same way.',
    m.fold(m.line(m.pt('B'), m.pt('D')), { side: 'above', layers: 'top' }),
  );
  // The finished cup stands up on its bottom edge and its mouth opens. The folded corner flaps wrap
  // round the bottom corners and lock them, so the walls part by bending: each leans out and curls
  // back to its sides, and the flaps bend with the wall they lie on.
  m.step(
    'stand',
    'Stand the cup on its bottom edge, then press its two sides gently together to open it.',
    m.shape({
      creases: [],
      root: m.pt([0.35, 0.4]),
      turn: { line: m.lineAt(m.plane(0, 0), 0), angle: CUP_STAND_DEG },
      mouth: { line: m.lineAt(m.plane(0, 0), 0), lean: CUP_LEAN_DEG },
    }),
  );
});
