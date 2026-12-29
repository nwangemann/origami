import { defineModel, type ModelBuilder } from '../../engine/dsl/index.ts';
import { DOOR, roof } from '../_bases/roof.ts';

/** The opening's edge, where each ear folds up, in sheet sides from the sheet's edge. */
const FOX_EAR = 1 / 4;
/** How far each ear stands away from the paper behind it, degrees. */
const FOX_EAR_OPEN_DEG = 78;
/** The mask lies on its side as it is folded, and stands up by this much, ears at the top. */
const FOX_STAND_DEG = 90;
/**
 * Standing, the mask leans back by this much on the paper behind the face, degrees. The finish in
 * `meta.ts` looks at it from the same height, so that paper is hidden behind the middle of the face.
 */
const FOX_LEAN_DEG = 35;
/** How far the line the mask stands up about slants across the pocket's wall, for that lean. */
const FOX_LEAN_RUN = FOX_EAR * Math.tan((FOX_LEAN_DEG * Math.PI) / 180);

/** Paper points clear of the ear's hinge, across the sheet: one in each layer the hinge runs through. */
const HINGE_ACROSS = [0.15, 0.35, 0.85];
/** And up the sheet, on both sides of the hinge. */
const HINGE_UP = [FOX_EAR - 0.01, FOX_EAR + 0.01];

/** A wall of the pocket below its opening; `far` is the sheet's upper half, else the lower. */
const wall = (m: ModelBuilder, far: boolean) => {
  const at = (u: number, v: number) => m.pt([u, far ? 1 - v : v]);
  return {
    /** Folds one bottom corner up, from the other bottom corner to the end of the opening. */
    slant: () =>
      m.fold(m.line(at(0.25, 0), at(0.75, FOX_EAR)), {
        side: at(0.75, 0),
        // A point on the crease in each layer.
        layers: { through: [at(0.35, 0.05), at(0.65, 0.2), at(0.15, 0.05), at(0.85, 0.2)] },
      }),
    /** Folds the rest up along the opening, with the part of the folded corner below it. */
    ear: () =>
      m.fold(m.line(at(0.25, FOX_EAR), at(0.75, FOX_EAR)), {
        side: 'below',
        layers: {
          through: [at(0.35, FOX_EAR), at(0.15, FOX_EAR), at(0.66, 0.13), at(0.84, 0.13)],
        },
      }),
  };
};

// Front-up (colored) sheet, folded in half to a strip whose folded edge is at the top. The two ends
// fold in as doors and open into roofs, as the house's do; then its sides fold behind, which leaves a
// pocket that opens downward. An ear folds up from each wall. No crease is made down the middle: it
// would cut the pocket's folded edge in two.
export default defineModel('fox-mask', (m) => {
  m.start({ paper: 'square', side: 'front-up' });
  m.step(
    'half',
    'Fold the top edge down to the bottom edge.',
    m.fold(m.bisector(m.pt('D'), m.pt('A')), { side: 'above' }),
    {
      tip: 'Start with the colored side facing up; it becomes the face and ears.',
      helpers: { tip: true },
    },
  );
  m.step(
    'right-door',
    'Fold the right edge in to the middle of the strip.',
    m.fold(m.lineAt(m.plane(DOOR, 0), 90), { side: 'right' }),
    {
      tip: 'To find the middle, bend the strip in half and pinch its top edge.',
      helpers: { tip: true },
    },
  );
  m.step(
    'left-door',
    'Fold the left edge in to meet it at the middle.',
    m.fold(m.lineAt(m.plane(-DOOR, 0), 90), { side: 'left' }),
  );
  m.step(
    'right-roof',
    'Open the right flap’s front layer out to the right, and press its top flat into a roof.',
    roof(m, 1),
  );
  m.step('left-roof', 'Open the left flap the same way, for the second roof.', roof(m, -1));
  m.step('turn', 'Turn the paper over from side to side.', m.turnOver());
  m.step('sides', 'Fold both sides in, so that their edges meet at the middle.', [
    m.fold(m.line(m.pt([0.25, 0]), m.pt([0.25, 0.4])), { side: m.pt([0.05, 0.1]) }),
    m.fold(m.line(m.pt([0.75, 0]), m.pt([0.75, 0.4])), { side: m.pt([0.95, 0.1]) }),
  ]);
  m.step(
    'front-slant',
    'Fold the front flap’s left corner up, along a line from its right corner to its upper left end.',
    wall(m, false).slant(),
  );
  m.step(
    'front-ear',
    'Fold the front flap up along its top edge, for the first ear.',
    wall(m, false).ear(),
  );
  m.step('turn-again', 'Turn the paper over from side to side.', m.turnOver());
  m.step(
    'back-slant',
    'Fold this flap’s right corner up the same way, from its left corner to its upper right end.',
    wall(m, true).slant(),
  );
  m.step(
    'back-ear',
    'Fold this flap up along its top edge as well, for the other ear.',
    wall(m, true).ear(),
  );
  // Only the ears' own creases open: the folded corners go with the ears they belong to.
  m.step(
    'open',
    'Stand the mask up, leaning back on the paper behind it, and open the ears out to both sides.',
    m.shape({
      creases: [
        {
          line: m.line(m.pt([0.25, FOX_EAR]), m.pt([0.75, FOX_EAR])),
          angle: 180 - FOX_EAR_OPEN_DEG,
          layers: {
            through: HINGE_ACROSS.flatMap((u) =>
              HINGE_UP.flatMap((v) => [m.pt([u, v]), m.pt([u, 1 - v])]),
            ),
          },
        },
      ],
      root: m.pt([0.4, 0.55]),
      turn: {
        line: m.line(m.pt([0.25 + FOX_LEAN_RUN, FOX_EAR]), m.pt([0.25, 0.5])),
        angle: FOX_STAND_DEG,
      },
    }),
    {
      tip: 'Hold it by the paper behind the face.',
      helpers: { tip: true },
    },
  );
});
