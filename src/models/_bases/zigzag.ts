import { defineModel } from '../../engine/dsl/index.ts';
import type { ModelMeta } from '../../engine/types.ts';

/** The second fold's line, as a share of the sheet's height above its bottom edge. */
const QUARTER = 0.25;
/** A paper point on the bottom layer, which stays on the slab. */
const FLOOR: [number, number] = [0.5, 0.4];
/** How far each of the two folds stays folded, degrees: a right angle. */
const STEP_DEG = 90;

// A sheet folded in half, its top layer folded back to the folded edge, then both folds opened to
// a right angle: a step that stands on the bottom layer. A lab-only model for a flap hinged on a
// flap.
export default defineModel('zigzag', (m) => {
  m.start({ paper: 'square', side: 'back-up' });
  m.step(
    'half',
    'Fold the top edge down to meet the bottom edge.',
    m.fold(m.lineAt(m.pt('O'), 0), { side: 'above' }),
  );
  const quarter = () => m.line(m.pt([0, QUARTER]), m.pt([1, QUARTER]));
  m.step(
    'back',
    'Fold the top layer’s bottom edge up to the folded edge.',
    m.fold(quarter(), { side: 'below', layers: 'top' }),
  );
  m.step(
    'open',
    'Lift the top layer until it stands upright, and let its upper half lie level.',
    m.shape({
      creases: [
        { line: m.lineAt(m.pt('O'), 0), angle: STEP_DEG },
        { line: quarter(), angle: STEP_DEG },
      ],
      root: m.pt(FLOOR),
    }),
  );
});

export const meta: ModelMeta = {
  title: 'A step',
  difficulty: 1,
  minutes: 1,
  paper: { shape: 'square', sizeCm: { min: 7.5, ideal: 15, max: 30 } },
  colorFront: '#B5443B',
  colorBack: '#F5F1E8',
  provenance: 'Traditional.',
};
