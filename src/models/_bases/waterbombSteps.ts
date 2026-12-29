import type { ModelBuilder, StepOptions } from '../../engine/dsl/index.ts';

// Steps that the models from the waterbomb base share. This file exports no model, so a published
// script may import it (a build may not hold an exercise).

/**
 * The waterbomb base in six steps, from a square lying colored side up: crease both midlines, turn
 * over, crease both diagonals, then collapse. The sheet's center becomes the closed point, and `tip`
 * says where it points. `first` holds the first step's options.
 */
export function waterbombBase(m: ModelBuilder, tip: 'up' | 'down', first?: StepOptions) {
  const diagonal = m.line(m.pt('A'), m.pt('C'));
  const antidiagonal = m.line(m.pt('B'), m.pt('D'));
  const across = m.line(m.mid(m.pt('A'), m.pt('D')), m.mid(m.pt('B'), m.pt('C')));
  const upright = m.line(m.mid(m.pt('A'), m.pt('B')), m.mid(m.pt('D'), m.pt('C')));
  m.step(
    'book-1',
    'Fold the right edge over to the left edge, then unfold.',
    m.foldUnfold(upright, { side: 'right' }),
    first,
  );
  m.step(
    'book-2',
    'Fold the bottom edge up to the top edge, then unfold.',
    m.foldUnfold(across, { side: 'below' }),
  );
  m.step('turn', 'Turn the paper over.', m.turnOver());
  m.step(
    'diagonal-1',
    'Fold the bottom left corner up to the top right corner, then unfold.',
    m.foldUnfold(diagonal, { side: m.pt('B') }),
  );
  m.step(
    'diagonal-2',
    'Fold the bottom right corner up to the top left corner, then unfold.',
    m.foldUnfold(antidiagonal, { side: m.pt('A') }),
  );
  m.step(
    'base',
    'Push both sides in along the level crease as you bring the top edge down onto the bottom edge.',
    m.collapse({
      creases: [
        { line: diagonal, mv: 'valley' },
        { line: antidiagonal, mv: 'valley' },
        { line: across, mv: 'mountain' },
      ],
      root: m.pt([0.4, 0.1]),
      place: { point: m.pt('O'), to: tip, face: 'front' },
    }),
    {
      tip:
        tip === 'up'
          ? 'It closes into a triangle with its closed point at the top and two points on each side.'
          : 'Then turn the triangle halfway around, so that its closed point is at the bottom.',
      helpers: { tip: true },
    },
  );
}
