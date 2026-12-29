import { defineModel } from '../../engine/dsl/index.ts';
import type { ModelMeta } from '../../engine/types.ts';

// A minimal pocket: the cup's first two folds make a corner flap lying on the front; then the
// front's top flap folds down into the pocket under that corner flap instead of over it. A
// lab-only model for `tuck`.
export default defineModel('tuck', (m) => {
  m.start({ paper: 'square', side: 'back-up', rotate: -45 });
  m.step(
    'fold-up',
    'Fold the bottom corner up to meet the top corner.',
    m.fold(m.line(m.pt('D'), m.pt('B')), { side: m.pt('A') }),
  );
  m.step(
    'right-corner',
    'Fold the right corner across to the left edge, so the top of the flap lies level.',
    m.fold(m.bisector(m.pt('D'), m.intersect(m.lineAt(m.pt('D'), 157.5), m.edge('upper-left'))), {
      side: m.pt('D'),
    }),
  );
  m.step(
    'tuck',
    'Fold the top flap of the front down, tucking it into the pocket under the corner flap.',
    // The fold line runs along the corner flap's level top edge, which is the pocket's opening.
    m.tuck(m.lineAt(m.pt('D'), 0), { side: 'above', layers: 'top' }, { into: m.pt('D') }),
  );
});

export const meta: ModelMeta = {
  title: 'Tuck into a pocket',
  difficulty: 1,
  minutes: 2,
  paper: { shape: 'square', sizeCm: { min: 7.5, ideal: 15, max: 30 } },
  colorFront: '#B5443B',
  colorBack: '#F5F1E8',
  provenance: 'Traditional.',
};
