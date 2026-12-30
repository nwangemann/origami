import { defineModel } from '../../engine/dsl/index.ts';
import type { ModelMeta } from '../../engine/types.ts';
import { spinePoint, thinTriangle } from './reverse-inside.ts';

// An outside reverse fold of the thin triangle's tip: a lab-only model for the reverse-fold ranks.
export default defineModel('reverse-outside', (m) => {
  thinTriangle(m);
  m.step(
    'reverse',
    'Open the layers and wrap the tip back round the outside, along the line.',
    // The line meets the open edge 30° from it, so the tip wraps out past the spine.
    m.reverseFold(m.lineAt(spinePoint(m), 150), { kind: 'outside', flap: m.pt('C') }),
  );
});

export const meta: ModelMeta = {
  title: 'Outside reverse fold',
  difficulty: 1,
  minutes: 2,
  paper: { shape: 'square', sizeCm: { min: 7.5, ideal: 15, max: 30 } },
  colorFront: '#34506E',
  colorBack: '#F5F1E8',
  provenance: 'Traditional.',
};
