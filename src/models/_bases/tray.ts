import { defineModel, type ModelBuilder } from '../../engine/dsl/index.ts';
import type { ModelMeta } from '../../engine/types.ts';

/** Half the box's floor, and the height of its walls: an eighth of the sheet's diagonal. */
export const BOX_HALF = Math.SQRT1_2 / 4;
/** A paper point on the floor alone, off the flaps folded in over it. */
export const FLOOR: [number, number] = [0.6, 0.6];
/** How far a wall stands up from the floor, degrees. */
export const UPRIGHT = 90;

/**
 * The strip a square box is folded from, on a sheet that stands on one corner: all four corners to
 * the middle, the four walls creased, and the corners at the left and right opened out again.
 */
export function strip(m: ModelBuilder): void {
  const corner = (x: number, y: number) => {
    const tip = m.plane(x * Math.SQRT1_2, y * Math.SQRT1_2);
    return m.fold(m.bisector(tip, m.pt('O')), { side: tip });
  };
  const wall = (x: number, y: number) => {
    const edge = m.plane(x * 2 * BOX_HALF, y * 2 * BOX_HALF);
    return m.foldUnfold(m.bisector(edge, m.pt('O')), { side: edge });
  };
  m.start({ paper: 'square', side: 'back-up', rotate: 45 });
  m.step(
    'half-across',
    'Fold in half along the diagonal, then unfold.',
    m.foldUnfold(m.lineAt(m.pt('O'), 45), { side: 'right' }),
  );
  m.step(
    'half-along',
    'Fold the other way in half, then unfold.',
    m.foldUnfold(m.lineAt(m.pt('O'), 135), { side: 'left' }),
  );
  m.step('top', 'Fold the top corner to the middle.', corner(0, 1));
  m.step('bottom', 'Fold the bottom corner to the middle.', corner(0, -1));
  m.step('left', 'Fold the left corner to the middle.', corner(-1, 0));
  m.step('right', 'Fold the right corner to the middle.', corner(1, 0));
  m.step('long-walls', 'Fold the top and bottom edges to the middle, unfolding each.', [
    wall(0, 1),
    wall(0, -1),
  ]);
  m.step('end-walls', 'Fold the left and right edges to the middle, unfolding each.', [
    wall(1, 0),
    wall(-1, 0),
  ]);
  m.step('out-right', 'Open the right corner out again.', m.unfold('right'));
  m.step('out-left', 'Open the left corner out again.', m.unfold('left'));
}

/** Raises one long wall: +1 the far one, −1 the near one. */
export const raiseWall = (m: ModelBuilder, y: 1 | -1) =>
  m.shape({
    creases: [{ line: m.lineAt(m.plane(0, y * BOX_HALF), 0), angle: UPRIGHT, mv: 'valley' }],
    root: m.pt(FLOOR),
  });

// The strip, and its two long walls raised one after the other: a tray open at both ends. A
// lab-only model for a shape that follows a shape.
export default defineModel('tray', (m) => {
  strip(m);
  m.step('far-wall', 'Raise the far edge until it stands upright.', raiseWall(m, 1));
  m.step('hold', 'Hold it there.', m.pause());
  m.step('near-wall', 'Raise the near edge too, and let both walls stand.', [
    raiseWall(m, -1),
    m.pause(),
  ]);
});

export const meta: ModelMeta = {
  title: 'A tray',
  difficulty: 1,
  minutes: 3,
  paper: { shape: 'square', sizeCm: { min: 7.5, ideal: 15, max: 30 } },
  colorFront: '#B5443B',
  colorBack: '#F5F1E8',
  provenance: 'Traditional.',
};
