import { defineModel } from '../../engine/dsl/index.ts';
import type { ModelMeta } from '../../engine/types.ts';

/** The strip lies across the table: a long floor, and walls lower than half its width. */
const WALL = 1 / 5;
const FLOOR_HALF = 2 / 5;
const HALF_WIDTH = 1 / 2 - WALL;

// The box model's opening on other proportions: the sides do not meet in the middle, and the ends stop at
// the top of the walls, with no handles. A lab-only model for the shape that pulls up a box.
export default defineModel('pulled-box', (m) => {
  const end = (x: 1 | -1) => m.lineAt(m.plane(x * FLOOR_HALF, 0), 90);
  m.start({ paper: { width: 1, height: 2 * (FLOOR_HALF + WALL) }, side: 'back-up', rotate: 90 });
  m.step(
    'corners',
    'Crease a diagonal at each corner of the floor, unfolding each.',
    ([1, -1] as const).flatMap((x) =>
      ([1, -1] as const).map((y) =>
        m.foldUnfold(m.lineAt(m.plane(x * FLOOR_HALF, y * HALF_WIDTH), x * y * 45), {
          side: m.plane(x * (FLOOR_HALF + WALL), y * HALF_WIDTH),
        }),
      ),
    ),
  );
  m.step('sides', 'Fold the top and bottom edges in.', [
    m.fold(m.lineAt(m.plane(0, HALF_WIDTH), 0), { side: 'above' }),
    m.fold(m.lineAt(m.plane(0, -HALF_WIDTH), 0), { side: 'below' }),
  ]);
  m.step('ends', 'Fold each end in, unfolding each.', [
    m.foldUnfold(end(1), { side: 'right' }),
    m.foldUnfold(end(-1), { side: 'left' }),
  ]);
  m.step(
    'open',
    'Part the two sides, and let the ends rise with them.',
    m.shape({ creases: [], root: m.pt('O'), box: { ends: [end(1), end(-1)] } }),
  );
});

export const meta: ModelMeta = {
  title: 'A box without handles',
  difficulty: 1,
  minutes: 3,
  paper: {
    shape: 'rectangle',
    aspect: 2 * (FLOOR_HALF + WALL),
    sizeCm: { min: 7.5, ideal: 15, max: 30 },
  },
  colorFront: '#B5443B',
  colorBack: '#F5F1E8',
  provenance: 'Traditional.',
};
