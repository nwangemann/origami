import { defineModel } from '../../engine/dsl/index.ts';
import type { ModelMeta } from '../../engine/types.ts';
import type { ModelBuilder } from '../../engine/dsl/index.ts';

/**
 * The thin triangle a reverse fold works on: the square folded in half along a diagonal, then in
 * half again, so the tip at C is a four-layer flap whose spine (the second fold) runs from C to O.
 */
export function thinTriangle(m: ModelBuilder): void {
  m.start({ paper: 'square', side: 'front-up' });
  m.step(
    'diagonal',
    'Fold in half from corner to corner.',
    m.fold(m.line(m.pt('B'), m.pt('D')), { side: m.pt('A') }),
  );
  m.step(
    'half',
    'Fold the triangle in half.',
    m.fold(m.line(m.pt('C'), m.pt('O')), { side: m.pt('B') }),
  );
}

/** A third of the way down the spine from the tip: where both reverse folds' lines start. */
export const spinePoint = (m: ModelBuilder) => m.along(m.pt('C'), m.pt('O'), 1 / 3);

// An inside reverse fold of the thin triangle's tip: a lab-only model for the reverse-fold ranks.
export default defineModel('reverse-inside', (m) => {
  thinTriangle(m);
  m.step(
    'reverse',
    'Open the tip a little and push it in between the layers, along the line.',
    // The line rises to the open edge 30° from upright, so the tip comes out through the open edge.
    m.reverseFold(m.lineAt(spinePoint(m), 60), { kind: 'inside', flap: m.pt('C') }),
  );
});

export const meta: ModelMeta = {
  title: 'Inside reverse fold',
  difficulty: 1,
  minutes: 2,
  paper: { shape: 'square', sizeCm: { min: 7.5, ideal: 15, max: 30 } },
  colorFront: '#34506E',
  colorBack: '#F5F1E8',
  provenance: 'Traditional.',
};
