import type { ModelBuilder } from '../../engine/dsl/index.ts';

// The opening of a door into a roof, which the models from the house share. This file exports no
// model, so a published script may import it (a build may not hold an exercise).

/** From the middle of the folded strip to the crease of each door, in sheet sides. */
export const DOOR = 1 / 4;

/**
 * One door opens and its top spreads into a roof. `s` is the side of the paper the door is on: with
 * the sheet back up, -1 is the folder's right and 1 the left; with it front up, the reverse.
 */
export function roof(m: ModelBuilder, s: 1 | -1) {
  const at = (d: number, v: number) => m.pt([0.5 + s * d, v]);
  const apex = at(DOOR, 0.5);
  // One point on each layer of the door, by the strip's folded edge.
  const under = at(0.45, 0.47);
  const over = at(0.45, 0.53);
  return m.collapse({
    creases: [
      { line: m.line(apex, at(0.5, DOOR)), mv: 'mountain', layers: { through: [under] } },
      { line: m.line(apex, at(0.5, 1 - DOOR)), mv: 'valley', layers: { through: [over] } },
    ],
    flatten: [
      { line: m.line(apex, at(0.5, 0.5)), layers: { through: [under, over] } },
      {
        line: m.line(apex, at(DOOR, 0)),
        layers: { through: [at(0.45, 0.1), at(0.1, 0.1)] },
      },
    ],
    root: m.pt([0.4, 0.3]),
  });
}
