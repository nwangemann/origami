import { defineModel } from '../../engine/dsl/index.ts';
import type { ModelMeta } from '../../engine/types.ts';

// Two outside reverse folds in a body: a kite folded in half, its long point wrapped up as a neck
// and the neck's tip wrapped forward as a head. A lab-only model for the reverse folds of a body.
export default defineModel('reverse-body', (m) => {
  m.start({ paper: 'square', side: 'back-up', rotate: -45 });
  const diagonal = m.line(m.pt('A'), m.pt('C'));
  m.step('kite', 'Fold the two lower edges in to the center line.', [
    m.fold(m.angleBisector(m.line(m.pt('A'), m.pt('B')), diagonal), { side: m.pt('B') }),
    m.fold(m.angleBisector(m.line(m.pt('A'), m.pt('D')), diagonal), { side: m.pt('D') }),
  ]);
  m.step(
    'half',
    'Fold the right side over to the left, in half.',
    m.fold(diagonal, { side: 'right' }),
  );
  m.step(
    'neck',
    'Open the layers and wrap the point out round the outside.',
    m.reverseFold(m.lineAt(m.pt('O'), 135), { kind: 'outside', flap: m.pt('A') }),
  );
  m.step(
    'head',
    'Open the layers and wrap the tip down round the outside.',
    m.reverseFold(m.lineAt(m.along(m.pt('A'), m.pt('O'), 0.35), 140), {
      kind: 'outside',
      flap: m.pt('A'),
    }),
  );
});

export const meta: ModelMeta = {
  title: 'Outside reverse folds in a body',
  difficulty: 1,
  minutes: 2,
  paper: { shape: 'square', sizeCm: { min: 7.5, ideal: 15, max: 30 } },
  colorFront: '#5E7F73',
  colorBack: '#F5F1E8',
  provenance: 'Traditional.',
};
