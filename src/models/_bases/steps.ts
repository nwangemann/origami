import { RIGID_BRANCH_KNOTS } from '../../engine/constants.ts';
import type { ModelBuilder, PointRef, StepOptions } from '../../engine/dsl/index.ts';

// Steps and lines that more than one model can use. This file exports no model, so a published
// script may import it (a build may not hold an exercise).

// The preliminary (square) base in six steps, from a square lying colored side up: crease both
// diagonals, turn over, crease both midlines, then collapse. `first` holds the first step's options.
export function preliminaryBase(m: ModelBuilder, first?: StepOptions) {
  m.step(
    'diag-1',
    'Fold in half from corner to corner, then unfold.',
    m.foldUnfold(m.line(m.pt('A'), m.pt('C')), { side: m.pt('B') }),
    first,
  );
  m.step(
    'diag-2',
    'Fold in half along the other diagonal, then unfold.',
    m.foldUnfold(m.line(m.pt('B'), m.pt('D')), { side: m.pt('A') }),
  );
  m.step('turn-1', 'Turn the paper over.', m.turnOver());
  m.step(
    'book-1',
    'Fold in half, edge to edge, then unfold.',
    m.foldUnfold(m.line(m.mid(m.pt('A'), m.pt('B')), m.mid(m.pt('D'), m.pt('C'))), {
      side: m.pt('B'),
    }),
  );
  m.step(
    'book-2',
    'Fold in half the other way, then unfold.',
    m.foldUnfold(m.line(m.mid(m.pt('A'), m.pt('D')), m.mid(m.pt('B'), m.pt('C'))), {
      side: m.pt('A'),
    }),
  );
  m.step(
    'prelim',
    'Turn the paper so a corner points toward you, then bring the other three corners down to meet it.',
    [
      // After the turn-over (a mirror) A is at the bottom right; -45° brings it toward the viewer.
      m.rotate(-45),
      // White side up: the midlines are valleys and the diagonal through A and C a mountain as
      // seen; the diagonal through B and D stays flat. Corner A's facet stays still.
      m.collapse({
        creases: [
          { line: m.line(m.mid(m.pt('A'), m.pt('B')), m.mid(m.pt('D'), m.pt('C'))), mv: 'valley' },
          { line: m.line(m.mid(m.pt('A'), m.pt('D')), m.mid(m.pt('B'), m.pt('C'))), mv: 'valley' },
          { line: m.line(m.pt('A'), m.pt('C')), mv: 'mountain' },
        ],
        root: m.pt('A'),
        place: { point: m.pt('O'), to: 'up', face: 'front' },
      }),
    ],
    // The default view: low enough that the triangles rise visibly, and its azimuth keeps the turn
    // reading as "a corner toward you" (a three-quarter azimuth shows the diamond as a square).
    { tip: 'It folds along the creases into a small square.' },
  );
}

// A kite fold on the closed base: the crease that lays the lower edge on the center line through
// the bottom point (corner A) and the top point O. Of the two bisectors there, the one nearer O.
// Not the outline's bounding-box center: once the first petal stands behind the base, folding one
// side's kite narrows that side of the outline and moves the box's center.
export function kiteLine(m: ModelBuilder, edge: 'lower-left' | 'lower-right') {
  return m.angleBisector(m.edge(edge), m.line(m.pt('A'), m.pt('O')), m.pt('O'));
}

// The paper point on a leg's spine where the neck's or tail's fold line crosses it: the body's
// bottom. The spine is the square's diagonal from the leg's tip (corner A at paper (0, 0), or C at
// (1, 1)); the leg reaches the petals' hinge line half the paper's side along it, where the body's
// layers meet the center line. The traditional crane's crease pattern turns the leg there. On the
// line itself, so it stays put as the tip turns and serves the head's line too.
export function legSpinePoint(tip: 'A' | 'C'): [number, number] {
  const d = 0.5 / Math.SQRT2;
  return tip === 'A' ? [d, d] : [1 - d, 1 - d];
}

// The petal's crease selections, by name: the top crease on the top layer, the top layer's kite
// creases, the second layer's kite creases, and the upper edges' folds that open flat.
const PETAL = {
  hinge: 'hinge',
  kiteTop: 'kite-top',
  kiteSecond: 'kite-second',
  edge: 'edge',
} as const;

// A petal fold (the crane's steps 10 and 15) on the flap on top. The flap is two layers on each
// side: the top layer (one corner's quarter) and the layer behind it, joined along the upper edges.
// The top layer's lower triangle turns up about the top crease (valley as seen); the kite creases
// fold the sides in, the top layer's as mountains and the layer behind's as valleys as seen, so the
// sides wrap over the lifted triangle and their raw edges meet on the center line; the upper
// edges' folds below the top crease open flat. The flap's upper triangle stays (the root O).
// `second` holds a paper point on each side's second layer (on its raw edge), `corners` the paper
// points at the base's side corners, both as the folder sees them: left, then right. The step
// takes `petalPath()` as its `solve.via`.
export interface PetalFlap {
  second: [PointRef, PointRef];
  corners: [PointRef, PointRef];
}

export function petal(m: ModelBuilder, flap: PetalFlap) {
  const left = kiteLine(m, 'lower-left');
  const right = kiteLine(m, 'lower-right');
  const leftEnd = m.intersect(left, m.edge('upper-left'));
  const rightEnd = m.intersect(right, m.edge('upper-right'));
  const [secondLeft, secondRight] = flap.second;
  const [cornerLeft, cornerRight] = flap.corners;
  return m.collapse({
    creases: [
      { line: m.line(leftEnd, rightEnd), mv: 'valley', layers: 'top', name: PETAL.hinge },
      { line: left, mv: 'mountain', layers: 'top', name: PETAL.kiteTop },
      { line: right, mv: 'mountain', layers: 'top', name: PETAL.kiteTop },
      { line: left, mv: 'valley', layers: { through: [secondLeft] }, name: PETAL.kiteSecond },
      { line: right, mv: 'valley', layers: { through: [secondRight] }, name: PETAL.kiteSecond },
    ],
    flatten: [
      {
        line: m.edge('upper-left'),
        between: [leftEnd, cornerLeft],
        layers: { top: 2 },
        name: PETAL.edge,
      },
      {
        line: m.edge('upper-right'),
        between: [rightEnd, cornerRight],
        layers: { top: 2 },
        name: PETAL.edge,
      },
    ],
    root: m.pt('O'),
  });
}

// The petal fold is a rigid motion with one freedom. At each kite crease's upper end four creases
// move round a still, folded panel, all four sectors 67.5° (3π/8): the top crease turns by θ, the
// upper edge's fold opens by θ, and both kite creases follow tan(κ/2) = cos(3π/8)·tan(θ/2), so the
// lifted corner leads and the sides fold in after it. Knots along the eased progress, by crease
// selection name, so either petal's crease ids follow from its geometry.
export function petalPath() {
  const k = Math.cos((3 * Math.PI) / 8);
  const deg = 180 / Math.PI;
  const via = [];
  for (let i = 1; i < RIGID_BRANCH_KNOTS; i++) {
    const t = i / RIGID_BRANCH_KNOTS;
    const theta = Math.PI * t;
    const kite = 2 * Math.atan(k * Math.tan(theta / 2)) * deg;
    via.push({
      t,
      angles: {
        [PETAL.hinge]: theta * deg,
        [PETAL.kiteTop]: -kite,
        [PETAL.kiteSecond]: -kite,
        [PETAL.edge]: theta * deg - 180,
      },
    });
  }
  return via;
}
