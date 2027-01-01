import { defineModel } from '../../engine/dsl/index.ts';
import type { ModelMeta } from '../../engine/types.ts';

// The waterbomb base, the preliminary base's inverse: crease both midlines colored
// side up, turn over, crease both diagonals, then collapse. A lab-only model.
export default defineModel('waterbomb', (m) => {
  m.start({ paper: 'square', side: 'front-up' });
  m.step(
    'book-1',
    'Fold in half, edge to edge, then unfold.',
    m.foldUnfold(m.line(m.mid(m.pt('A'), m.pt('B')), m.mid(m.pt('D'), m.pt('C'))), {
      side: m.pt('B'),
    }),
  );
  m.step(
    'book-2',
    'Fold in half the other way, then unfold.',
    m.foldUnfold(m.line(m.mid(m.pt('A'), m.pt('D')), m.mid(m.pt('B'), m.pt('C'))), {
      side: m.pt('A'),
    }),
  );
  m.step('turn', 'Turn the paper over.', m.turnOver());
  m.step(
    'diag-1',
    'Fold in half from corner to corner, then unfold.',
    m.foldUnfold(m.line(m.pt('A'), m.pt('C')), { side: m.pt('B') }),
  );
  m.step(
    'diag-2',
    'Fold in half along the other diagonal, then unfold.',
    m.foldUnfold(m.line(m.pt('B'), m.pt('D')), { side: m.pt('A') }),
  );
  m.step(
    'waterbomb',
    'Push the sides in along the middle crease and bring the top down onto the bottom.',
    // White side up: both diagonals are valleys and the horizontal midline a mountain as seen;
    // the vertical midline stays flat. The bottom triangle stays still.
    m.collapse({
      creases: [
        { line: m.line(m.pt('A'), m.pt('C')), mv: 'valley' },
        { line: m.line(m.pt('B'), m.pt('D')), mv: 'valley' },
        { line: m.line(m.mid(m.pt('A'), m.pt('D')), m.mid(m.pt('B'), m.pt('C'))), mv: 'mountain' },
      ],
      root: m.pt([0.4, 0.1]),
      place: { point: m.pt('O'), to: 'up', face: 'front' },
    }),
    { tip: 'It folds along the creases into a triangle.' },
  );
});

export const meta: ModelMeta = {
  title: 'Waterbomb base',
  difficulty: 1,
  minutes: 3,
  paper: { shape: 'square', sizeCm: { min: 7.5, ideal: 15, max: 30 } },
  colorFront: '#34506E',
  colorBack: '#F5F1E8',
  provenance: 'Traditional.',
};
