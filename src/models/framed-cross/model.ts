import { defineModel, type ModelBuilder } from '../../engine/dsl/index.ts';

type Corner = 'A' | 'B' | 'C' | 'D';

/**
 * Where a corner's point lands when it is folded in, as a share of the way from the center to the
 * corner: halfway between the center and the first crease. It makes the frame an eighth of the
 * finished square wide, as in the diagrams of 1893.
 */
const CROSS_POINT_AT = 1 / 4;

/** The middles of the two sheet edges that meet at each corner: the ends of its first crease. */
const CREASE_ENDS: Readonly<Record<Corner, readonly [[number, number], [number, number]]>> = {
  A: [
    [0.5, 0],
    [0, 0.5],
  ],
  B: [
    [0.5, 0],
    [1, 0.5],
  ],
  C: [
    [0.5, 1],
    [1, 0.5],
  ],
  D: [
    [0.5, 1],
    [0, 0.5],
  ],
};

/** The crease that brings a corner to the center. */
const first = (m: ModelBuilder, corner: Corner) =>
  m.line(m.pt(CREASE_ENDS[corner][0]), m.pt(CREASE_ENDS[corner][1]));

const crease = (m: ModelBuilder, corner: Corner) =>
  m.foldUnfold(first(m, corner), { side: m.pt(corner) });

const pointIn = (m: ModelBuilder, corner: Corner) =>
  m.fold(m.bisector(m.pt(corner), m.along(m.pt('O'), m.pt(corner), CROSS_POINT_AT)), {
    side: m.pt(corner),
  });

/** Turns the point back out over the first crease, the flap alone. */
const pointOut = (m: ModelBuilder, corner: Corner) =>
  m.fold(first(m, corner), { side: m.pt(corner), layers: { through: [m.pt(corner)] } });

/** Folds the whole side in along the first crease: a side of the frame, its point under it. */
const sideIn = (m: ModelBuilder, corner: Corner) =>
  m.fold(first(m, corner), { side: m.pt(corner) });

// Back-up (white) sheet lying square, so that the finished square stands on a corner and its cross is
// upright. The sheet is a mirror image: A is at the bottom right, B bottom left, C top left, D top
// right. Opposite corners are folded in one step, in the same order throughout.
export default defineModel('framed-cross', (m) => {
  m.start({ paper: 'square', side: 'back-up' });
  m.step(
    'diagonal-1',
    'Fold the bottom left corner up to the top right corner, then unfold.',
    m.foldUnfold(m.line(m.pt('A'), m.pt('C')), { side: m.pt('B') }),
    {
      tip: 'Start with the white side facing up; it becomes the cross.',
      helpers: { tip: true },
    },
  );
  m.step(
    'diagonal-2',
    'Fold the bottom right corner up to the top left corner, then unfold.',
    m.foldUnfold(m.line(m.pt('B'), m.pt('D')), { side: m.pt('A') }),
  );
  m.step(
    'crease-1',
    'Fold the bottom left and top right corners in to the center, crease, then unfold both.',
    [crease(m, 'B'), crease(m, 'D')],
  );
  m.step('crease-2', 'Do the same with the bottom right and top left corners.', [
    crease(m, 'A'),
    crease(m, 'C'),
  ]);
  m.step(
    'in-1',
    'Fold the bottom left and top right corners in, each point halfway between the new crease and the center.',
    [pointIn(m, 'B'), pointIn(m, 'D')],
    { tip: 'Follow the diagonal crease to place each point.', helpers: { tip: true } },
  );
  m.step('in-2', 'Fold the bottom right and top left corners in to match.', [
    pointIn(m, 'A'),
    pointIn(m, 'C'),
  ]);
  m.step(
    'out-1',
    'Fold the bottom left and top right points back out, along the creases made earlier underneath.',
    [pointOut(m, 'B'), pointOut(m, 'D')],
  );
  m.step('out-2', 'Fold the bottom right and top left points back out the same way.', [
    pointOut(m, 'A'),
    pointOut(m, 'C'),
  ]);
  m.step(
    'frame-1',
    'Fold the bottom left and top right sides in along the same creases, points and all.',
    [sideIn(m, 'B'), sideIn(m, 'D')],
  );
  m.step('frame-2', 'Fold the last two sides in the same way, to close the frame.', [
    sideIn(m, 'A'),
    sideIn(m, 'C'),
  ]);
});
