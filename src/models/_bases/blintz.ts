import type { ModelBuilder } from '../../engine/dsl/index.ts';

// Steps that the models from the triple blintz share: the corners come to the center three times,
// and then some of the four small squares on top are opened into rectangles. This file exports no
// model, so a published script may import it (a build may not hold an exercise).

/** A side of the unfolded sheet, white side up; the square that its middle ends in lies the same way. */
export type SheetSide = 'bottom' | 'right' | 'top' | 'left';

/** How far the corners reach from the center before each of the three rounds, in sheet sides. */
const REACH = [Math.SQRT1_2, 1 / 2, Math.SQRT1_2 / 2] as const;
/** Where the corners lie, in degrees counter-clockwise: on the slant, or square to the folder. */
const SLANT = [45, 135, 225, 315] as const;
const SQUARE = [0, 90, 180, 270] as const;

/** Brings four corners, `reach` from the center at the given angles, to the center one by one. */
const cornersIn = (m: ModelBuilder, reach: number, degrees: readonly number[]) =>
  degrees.map((degree) => {
    const angle = (degree * Math.PI) / 180;
    const tip = m.plane(reach * Math.cos(angle), reach * Math.sin(angle));
    return m.fold(m.bisector(tip, m.pt('O')), { side: tip });
  });

/**
 * The triple blintz in eight steps, from a flat square: crease both diagonals, then three times bring
 * the corners to the center and turn over. It ends as a square standing on its corner, half as
 * high as the sheet, with four small squares on top, each slit from the center to its corner.
 */
export function tripleBlintz(m: ModelBuilder) {
  m.start({ side: 'back-up' });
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
  m.step(
    'corners-1',
    'Fold all four corners to the center, where the creases cross.',
    cornersIn(m, REACH[0], SLANT),
  );
  m.step('turn-1', 'Turn the paper over.', m.turnOver());
  m.step('corners-2', 'Fold the four new corners to the center.', cornersIn(m, REACH[1], SQUARE));
  m.step('turn-2', 'Turn the paper over again.', m.turnOver());
  m.step(
    'corners-3',
    'Fold the four corners to the center a third time, and crease firmly.',
    cornersIn(m, REACH[2], SLANT),
  );
  m.step(
    'turn-3',
    'Turn the paper over: four small squares lie on top, each with a slit.',
    m.turnOver(),
  );
}

/** The opened square's fold line, and half its width: an eighth of the sheet from its edge. */
const HINGE = 1 / 8;
/** Half the stretch of the sheet's edge that the square holds. */
const HOLD = 1 / 4;
/** A paper point near the center that no opening moves. */
const STILL: [number, number] = [0.47, 0.46];

/** The paper point `a` in from the middle of a sheet side and `b` along it. */
const inFrom = (m: ModelBuilder, side: SheetSide, a: number, b: number) => {
  const uv: Record<SheetSide, [number, number]> = {
    bottom: [0.5 + b, a],
    right: [1 - a, 0.5 + b],
    top: [0.5 - b, 1 - a],
    left: [a, 0.5 - b],
  };
  return m.pt(uv[side]);
};

/** The creases of an opening square, by name. */
const PART = { hinge: 'hinge', wing: 'wing', lip: 'lip', side: 'side' } as const;

/**
 * Opens one of the four small squares and presses it flat: its inner point, the middle of the
 * sheet's side, goes from the center out to the corner, and the square becomes a rectangle twice
 * as wide as high. The step takes `openSquarePath()` as its `solve.via`.
 */
export function openSquare(m: ModelBuilder, side: SheetSide) {
  const p = (a: number, b: number) => inFrom(m, side, a, b);
  const ends = [-1, 1].map((s) => ({ s, end: p(HINGE, s * HINGE) }));
  return m.collapse({
    creases: [
      {
        line: m.line(p(HINGE, -HINGE), p(HINGE, HINGE)),
        mv: 'valley',
        layers: { through: [p(0.12, 0)] },
        name: PART.hinge,
      },
      ...ends.map(({ s, end }) => ({
        line: m.line(end, p(0, s * HINGE)),
        mv: 'mountain' as const,
        layers: { through: [p(0.02, s * 0.14)] },
        name: PART.wing,
      })),
    ],
    flatten: ends.flatMap(({ s, end }) => [
      {
        line: m.line(p(0, 0), end),
        layers: { through: [p(0.05, s * 0.06), p(0.06, s * 0.03)] },
        name: PART.lip,
      },
      {
        line: m.line(p(0, s * HOLD), end),
        layers: { through: [p(0.05, s * 0.18), p(0.1, s * 0.2)] },
        name: PART.side,
      },
    ]),
    root: m.pt(STILL),
  });
}

/** The knots of the opening's path. */
const PATH_KNOTS = 32;
/** Halvings that find a progress to a double's precision. */
const HALVINGS = 50;

/** The share of the turn at the solver's eased progress `t`: smoothstep, whose top speed is lower. */
export function evenShare(t: number): number {
  let low = 0;
  let high = 1;
  for (let i = 0; i < HALVINGS; i++) {
    const u = (low + high) / 2;
    if (u ** 3 * (u * (6 * u - 15) + 10) < t) low = u;
    else high = u;
  }
  const u = (low + high) / 2;
  return u * u * (3 - 2 * u);
}

/**
 * The opening is a rigid motion with one freedom, two mirrored corners of four 45° and 135° sectors:
 * while the hinge and the wings turn by θ, the lips and the sides open by α, and
 * tan(α/2) = √2·tan(θ/2).
 */
export function openSquarePath() {
  const deg = 180 / Math.PI;
  return Array.from({ length: PATH_KNOTS - 1 }, (_, i) => {
    const t = (i + 1) / PATH_KNOTS;
    const theta = Math.PI * evenShare(t);
    const alpha = 2 * Math.atan(Math.SQRT2 * Math.tan(theta / 2));
    const closed = (alpha - Math.PI) * deg;
    return {
      t,
      angles: {
        [PART.hinge]: -theta * deg,
        [PART.wing]: -theta * deg,
        [PART.lip]: closed,
        [PART.side]: closed,
      },
    };
  });
}
