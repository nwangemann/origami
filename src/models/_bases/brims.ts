import { defineModel } from '../../engine/dsl/index.ts';
import type { ModelMeta } from '../../engine/types.ts';

/** The brims' fold line, as a share of the sheet's height above its bottom edge. */
const RIM = 0.2;
/** A paper point above the rim, on the layer that stays. */
const CROWN: [number, number] = [0.5, 0.4];

// A sheet folded in half, then both bottom strips folded up at once along one line, one in front
// and one behind. A lab-only model for two flaps that turn opposite ways about one line.
export default defineModel('brims', (m) => {
  m.start({ paper: 'square', side: 'back-up' });
  m.step(
    'half',
    'Fold the top edge down to meet the bottom edge.',
    m.fold(m.lineAt(m.pt('O'), 0), { side: 'above' }),
  );
  const rim = () => m.line(m.pt([0, RIM]), m.pt([1, RIM]));
  m.step(
    'brims',
    'Fold both bottom strips up along one line, the front strip in front and the back strip behind.',
    m.collapse({
      creases: [
        { line: rim(), mv: 'valley', layers: 'top' },
        { line: rim(), mv: 'mountain', layers: 'bottom' },
      ],
      root: m.pt(CROWN),
    }),
  );
});

export const meta: ModelMeta = {
  title: 'Two brims',
  difficulty: 1,
  minutes: 1,
  paper: { shape: 'square', sizeCm: { min: 7.5, ideal: 15, max: 30 } },
  colorFront: '#B5443B',
  colorBack: '#F5F1E8',
  provenance: 'Traditional.',
};
