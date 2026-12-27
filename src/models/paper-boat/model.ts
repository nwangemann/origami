import { defineModel } from '../../engine/dsl/index.ts';
import { HAT_BRIM, HAT_SHEET_LONG, paperHat } from '../_bases/hat.ts';

/** As the hull opens, the middle of each of its sides leans out by this much, degrees. */
const HULL_LEAN_DEG = 45;

/** How far below the top point the boat's bottom runs on the hat's walls, halfway to the brim. */
const HULL_DEPTH = 0.25;

/**
 * The flat boat's layers, facet ids from bottom to top. The rules alone allow another order, for the
 * sail is exactly as tall as the hull is deep: its tip could as well lie inside the fold of a brim.
 * Here the sail (60 to 57) stands between the hull's back and its front.
 */
const BOAT_LAYERS = [
  42, 37, 36, 14, 39, 69, 66, 59, 40, 53, 50, 47, 12, 52, 67, 64, 61, 51, 60, 65, 70, 55, 62, 63,
  68, 57, 34, 56, 33, 18, 32, 45, 58, 46, 20, 43,
];

// Back-up (white) sheet, a short edge toward the folder. The sheet is a mirror image, so A is at
// the bottom right and B at the bottom left. The first fold brings D down onto A and C onto B: that
// half is one side of the hat, the half with A and B the other. The first eight steps are the paper
// hat's. Below, `H - v` is the place on the one half that lies on `v` of the other.
export default defineModel('paper-boat', (m) => {
  paperHat(m);
  const H = HAT_SHEET_LONG;
  /** Both sides of the hat at `d` to the right of its middle line (minus: left) and at `v` below. */
  const both = (d: number, v: number) => [m.pt([0.5 + d, v]), m.pt([0.5 + d, H - v])];
  /** The hat's middle line, on the half with A and B or the other. */
  const middle = (v: number) => m.line(m.pt('O'), m.pt([0.5, v]));
  const down = [0.02, 0.15, 0.25, 0.4, 0.55];
  m.step(
    'square',
    'Open the hat, bring its two side corners together, and press it flat into a square.',
    [
      m.collapse({
        creases: [
          {
            line: middle(0.3),
            mv: 'mountain',
            layers: { through: down.flatMap((v) => [m.pt([0.42, v]), m.pt([0.58, v])]) },
          },
          {
            line: middle(H - 0.3),
            mv: 'valley',
            layers: { through: down.flatMap((v) => [m.pt([0.42, H - v]), m.pt([0.58, H - v])]) },
          },
        ],
        flatten: [-1, 1].map((k) => ({
          line: m.line(m.pt('O'), m.pt([0.5 + k * 0.25, H / 2 - 0.25])),
          layers: {
            through: [m.pt([0.5 + k * 0.25, H / 2 - 0.27]), m.pt([0.5 + k * 0.25, H / 2 - 0.23])],
          },
        })),
        root: m.pt([0.3, H - 0.45]),
      }),
      m.rotate(45),
    ],
    {
      tip: 'Then turn the square an eighth of a turn to the left, so the open corner points toward you.',
      helpers: { tip: true },
    },
  );
  /** The level crease of the square, through the middles of the hat's two brims. */
  const level = () => m.line(m.pt([0.5, HAT_BRIM]), m.pt([0.5, H - HAT_BRIM]));
  /** Every layer of the square's wall on side `k` where the level crease runs through it. */
  const wall = (k: 1 | -1) => [
    ...both(k * 0.13, 0.32),
    ...both(k * 0.35, 0.55),
    ...both(k * 0.05, 0.15),
  ];
  m.step(
    'front-up',
    'Fold the front layer’s bottom point up to the top point.',
    m.fold(level(), { side: 'below', layers: { through: wall(1) } }),
  );
  m.step('turn-again', 'Turn the paper over from side to side.', m.turnOver());
  m.step(
    'back-up',
    'Fold the other bottom point up to the top the same way, for a smaller hat.',
    m.fold(level(), { side: 'below', layers: { through: wall(-1) } }),
  );
  /** On the front sheet, along the slant on side `k`, a little to one side of it. */
  const slant = (k: number) =>
    [0.1, 0.2, 0.3, 0.4].map((t) => m.pt([0.5 + k * t, H / 2 - t - 0.01]));
  m.step(
    'square-again',
    'Open the small hat the same way, and press it flat into a square again.',
    [
      m.collapse({
        creases: [
          { line: m.lineAt(m.pt('O'), 90), mv: 'mountain', layers: { through: slant(-1) } },
          { line: m.lineAt(m.pt('O'), 90), mv: 'valley', layers: { through: slant(1) } },
        ],
        flatten: [
          {
            line: middle(HAT_BRIM),
            layers: { through: [0.1, 0.45].flatMap((v) => [m.pt([0.49, v]), m.pt([0.51, v])]) },
          },
          {
            line: middle(H - HAT_BRIM),
            layers: {
              through: [0.1, 0.45].flatMap((v) => [m.pt([0.49, H - v]), m.pt([0.51, H - v])]),
            },
          },
        ],
        root: m.pt([0.4, 0.45]),
      }),
      m.rotate(-45),
    ],
    {
      tip: 'Then turn it an eighth of a turn to the right, so the two loose points are at the top.',
      helpers: { tip: true },
    },
  );
  /** The boat's bottom, level across the hat's walls: `v` below the top on the half it is on. */
  const depth = H / 2 - HULL_DEPTH;
  const keel = () => m.line(m.pt([0.25, depth]), m.pt([0.75, depth]));
  m.step(
    'pull',
    'Take the two loose points at the top and draw them apart, until the boat lies flat.',
    m.collapse({
      // The layers round the sail fold up along the bottom, on the front and on the back.
      creases: [
        {
          line: keel(),
          mv: 'valley',
          layers: { through: [-0.1, 0.1].map((d) => m.pt([0.5 + d, depth])) },
        },
        {
          line: keel(),
          mv: 'mountain',
          layers: {
            through: [-1, 1].flatMap((k) => [
              m.pt([0.5 + k * 0.1, H - depth]),
              ...both(k * 0.25, 0.6),
            ]),
          },
        },
      ],
      // The smaller hat's brim opens on both sides, in every layer.
      flatten: [-1, 1].map((k) => ({
        line: m.line(m.pt([0.5 + k * 0.25, depth]), m.pt([0.5, HAT_BRIM])),
        layers: {
          through: [-0.03, 0.03].flatMap((o) => [
            ...both(k * 0.125, 0.325 + o),
            ...both(k * 0.375, 0.575 + o),
            ...both(k * 0.1, 0.1 + o),
          ]),
        },
      })),
      root: m.pt([0.4, 0.55]),
      order: BOAT_LAYERS,
    }),
  );
  // The sail is joined to the hull along its bottom alone, so it stands as the two sides part.
  m.step(
    'open',
    'Stand the boat up and part the two sides of its hull, leaving the sail upright between them.',
    m.shape({
      creases: [],
      root: m.pt([0.4, 0.55]),
      turn: { line: keel(), angle: 90 },
      mouth: { line: keel(), lean: HULL_LEAN_DEG },
    }),
  );
});
