import type { ModelBuilder } from '../../engine/dsl/index.ts';

// Steps that the models from the windmill base share. This file exports no model, so a published
// script may import it (a build may not hold an exercise).

/** A corner's name on the unfolded sheet. */
type Corner = 'A' | 'B' | 'C' | 'D';
type Uv = readonly [number, number];

/** The creases that bring the sheet's edges to the middle, as shares of its side. */
const LOW = 1 / 4;
const HIGH = 3 / 4;

/** Each corner of the sheet, and the corner of the middle square on its diagonal. */
const CORNER: Readonly<Record<Corner, Uv>> = { A: [0, 0], B: [1, 0], C: [1, 1], D: [0, 1] };
const INNER: Readonly<Record<Corner, Uv>> = {
  A: [LOW, LOW],
  B: [HIGH, LOW],
  C: [HIGH, HIGH],
  D: [LOW, HIGH],
};
/** The middle of the side edge that each corner's slant runs to. */
const SLANT_END: Readonly<Record<Corner, Uv>> = {
  A: [0, 0.5],
  B: [1, 0.5],
  C: [1, 0.5],
  D: [0, 0.5],
};
const CORNERS = ['A', 'B', 'C', 'D'] as const;

const at = (m: ModelBuilder, [u, v]: Uv) => m.pt([u, v]);

/** Brings the sheet's edge to the middle and opens it again; `corner` is on the edge. */
const edgeIn = (m: ModelBuilder, from: Uv, to: Uv, corner: Corner) =>
  m.foldUnfold(m.line(at(m, from), at(m, to)), { side: m.pt(corner) });

/** Brings a corner to the center and opens it again. */
const cornerIn = (m: ModelBuilder, corner: Corner) =>
  m.foldUnfold(m.bisector(m.pt(corner), m.pt('O')), { side: m.pt(corner) });

const crease = (m: ModelBuilder, from: Uv, to: Uv, mv: 'valley' | 'mountain') => ({
  line: m.line(at(m, from), at(m, to)),
  between: [at(m, from), at(m, to)] as [ReturnType<typeof m.pt>, ReturnType<typeof m.pt>],
  mv,
});

/** A paper point in the middle square, off every crease: the paper that stays still. */
export const WINDMILL_ROOT: [number, number] = [0.45, 0.52];

/**
 * The windmill base in seven steps, from a square lying white side up: crease the diagonals, the
 * quarters and the corners, then bring the four edges to the middle at once. It ends with corners
 * B and C as two points on the left, and A and D on the right, as the folder sees them.
 */
export function windmillBase(m: ModelBuilder) {
  m.step(
    'diagonal-1',
    'Fold the bottom left corner up to the top right corner, then unfold.',
    m.foldUnfold(m.line(m.pt('A'), m.pt('C')), { side: m.pt('B') }),
    { tip: 'Start with the white side facing up.', helpers: { tip: true } },
  );
  m.step(
    'diagonal-2',
    'Fold the bottom right corner up to the top left corner, then unfold.',
    m.foldUnfold(m.line(m.pt('B'), m.pt('D')), { side: m.pt('A') }),
  );
  m.step('sides', 'Fold each side edge in to the center, crease firmly, then unfold.', [
    edgeIn(m, [HIGH, 0], [HIGH, 1], 'B'),
    edgeIn(m, [LOW, 0], [LOW, 1], 'A'),
  ]);
  m.step('ends', 'Fold the bottom and top edges in to the center the same way, then unfold.', [
    edgeIn(m, [0, LOW], [1, LOW], 'A'),
    edgeIn(m, [0, HIGH], [1, HIGH], 'D'),
  ]);
  m.step('corners-1', 'Fold the bottom left and top right corners to the center, then unfold.', [
    cornerIn(m, 'B'),
    cornerIn(m, 'D'),
  ]);
  m.step('corners-2', 'Do the same with the bottom right and top left corners.', [
    cornerIn(m, 'A'),
    cornerIn(m, 'C'),
  ]);
  m.step(
    'windmill',
    'Bring all four edges to the center at once, pinching each corner into a point that lies flat to the side.',
    m.collapse({
      creases: [
        crease(m, INNER.A, INNER.B, 'valley'),
        crease(m, INNER.D, INNER.C, 'valley'),
        crease(m, INNER.A, INNER.D, 'valley'),
        crease(m, INNER.B, INNER.C, 'valley'),
        ...CORNERS.map((c) => crease(m, CORNER[c], INNER[c], 'valley')),
        ...CORNERS.map((c) => crease(m, SLANT_END[c], INNER[c], 'mountain')),
      ],
      root: m.pt(WINDMILL_ROOT),
    }),
    { tip: 'Two points end on the left and two on the right.', helpers: { tip: true } },
  );
}

/** Paper points on the lower layer of each point that `pointRound` turns, on its crease's two sides. */
const POINT_UNDER: Readonly<Record<'A' | 'B' | 'C', readonly Uv[]>> = {
  A: [
    [0.2, 0.5],
    [0.12, 0.25],
  ],
  B: [
    [0.8, 0.5],
    [0.88, 0.25],
  ],
  C: [
    [0.8, 0.5],
    [0.88, 0.75],
  ],
};

/**
 * Turns the point at sheet corner A, B or C of the base about the crease from the center to its
 * corner of the middle square: C from the left to the top, B from the left to the bottom, A from the
 * right to the bottom. The point is two layers; the upper one folds on that crease, and the lower
 * one, folded there, opens flat. `root` is a paper point that stays still.
 */
export function pointRound(
  m: ModelBuilder,
  corner: 'A' | 'B' | 'C',
  root: [number, number] = WINDMILL_ROOT,
) {
  const line = m.line(m.pt('O'), at(m, INNER[corner]));
  const between = [m.pt('O'), at(m, INNER[corner])] as [
    ReturnType<typeof m.pt>,
    ReturnType<typeof m.pt>,
  ];
  return m.collapse({
    creases: [{ line, between, mv: 'valley', layers: 'top' }],
    flatten: [{ line, between, layers: { through: POINT_UNDER[corner].map((p) => at(m, p)) } }],
    root: m.pt(root),
  });
}
