import { defineModel, type ModelBuilder } from '../../engine/dsl/index.ts';

/** How far up the tent's front the door opens, in sheet sides (the front is half a side tall). */
const TENT_DOOR = 0.22;
/** Each door's crease leaves the middle line by this angle, degrees. */
const TENT_DOOR_DEG = 30;
/** From the middle to each wall, in sheet sides. */
const TENT_WALL = 1 / 4;

/** Folds one corner of the sheet to its center. */
const corner = (m: ModelBuilder, name: 'A' | 'B' | 'C' | 'D') =>
  m.fold(m.bisector(m.pt(name), m.pt('O')), { side: m.pt(name) });

/** Turns one door back from the middle line. 1 is the folder's right. */
const door = (m: ModelBuilder, s: 1 | -1) =>
  m.fold(m.lineAt(m.plane(0, TENT_DOOR), -90 + s * TENT_DOOR_DEG), {
    side: m.pt(s === 1 ? 'D' : 'C'),
    layers: { through: [m.pt(s === 1 ? 'D' : 'C')] },
  });

/** Where one wall meets the ground: a paper point, which the other wall's fold does not move. */
const wallFoot = (m: ModelBuilder, s: 1 | -1) => m.pt([0.5 - s * TENT_WALL, 0.5]);

// Back-up (white) sheet. All four corners go to the middle and the lower half folds behind, so the
// front is two single layers that meet on the middle line, and the doors turn back white.
export default defineModel('tent', (m) => {
  m.start({ paper: 'square', side: 'back-up' });
  m.step(
    'creases',
    'Fold the right edge to the left edge and unfold, then fold the top edge to the bottom edge and unfold.',
    [
      m.foldUnfold(m.centerLine('vertical'), { side: 'right' }),
      m.foldUnfold(m.centerLine('horizontal'), { side: 'above' }),
    ],
    {
      tip: 'Start with the white side facing up; the colored side becomes the outside of the tent.',
      helpers: { tip: true },
    },
  );
  m.step('top-corners', 'Fold both top corners in to the middle, where the creases cross.', [
    corner(m, 'C'),
    corner(m, 'D'),
  ]);
  m.step('bottom-corners', 'Fold both bottom corners in to the middle as well.', [
    corner(m, 'A'),
    corner(m, 'B'),
  ]);
  m.step(
    'behind',
    'Fold the lower half behind, along the crease across the middle.',
    m.fold(m.lineAt(m.pt('O'), 0), { side: 'below', mv: 'mountain' }),
  );
  m.step(
    'right-door',
    'Fold the bottom corner of the right front flap out to the right, for a door.',
    door(m, 1),
    {
      tip: 'Crease from the middle line, a little below halfway down, to a quarter of the way along the bottom edge.',
      helpers: { tip: true },
    },
  );
  m.step('left-door', 'Fold the left front flap’s corner out to match.', door(m, -1));
  m.step(
    'walls',
    'Fold the right and left points straight behind, to meet at the middle of the back, for the walls.',
    [
      m.fold(m.lineAt(wallFoot(m, 1), 90), { side: 'right', mv: 'mountain' }),
      m.fold(m.lineAt(wallFoot(m, -1), 90), { side: 'left', mv: 'mountain' }),
    ],
  );
});
