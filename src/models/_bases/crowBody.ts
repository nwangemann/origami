import type { ModelBuilder, StepOptions } from '../../engine/dsl/index.ts';

// Steps that the crow and the partridge share. This file exports no model, so a published
// script may import it (a build may not hold an exercise).

/**
 * The crow's body in six steps, from a square lying white side up and turned so that A points right
 * and C left: fold the four edges in to the center crease, the two at A first, then fold in half.
 * It ends as a slim triangle, colored side out, with its folded edge on top. `first` holds the
 * first step's options.
 */
export function crowBody(m: ModelBuilder, first?: StepOptions) {
  const middle = m.line(m.pt('C'), m.pt('A'));
  const toMiddle = (end: 'A' | 'C', side: 'above' | 'below') => {
    const facing = end === 'A' ? 'right' : 'left';
    const edge = m.edge(side === 'above' ? `upper-${facing}` : `lower-${facing}`);
    const near = m.plane(end === 'A' ? 0.5 : -0.5, side === 'above' ? 0.1 : -0.1);
    return m.fold(m.angleBisector(edge, middle, near), { side });
  };
  m.start({ paper: 'square', side: 'back-up', rotate: 45 });
  m.step(
    'center',
    'Fold the top corner down to the bottom corner, then unfold.',
    m.foldUnfold(middle, { side: 'above' }),
    first,
  );
  m.step(
    'upper-right',
    'Fold the upper right edge down to the center crease.',
    toMiddle('A', 'above'),
  );
  m.step(
    'lower-right',
    'Fold the lower right edge up to meet it, making a kite.',
    toMiddle('A', 'below'),
  );
  m.step(
    'upper-left',
    'Fold the short upper left edge down to the center crease.',
    toMiddle('C', 'above'),
  );
  m.step(
    'lower-left',
    'Fold the short lower left edge up to match, making a slim diamond.',
    toMiddle('C', 'below'),
  );
  m.step(
    'half',
    'Fold the top half down over the bottom half, along the center crease.',
    m.fold(middle, { side: 'above' }),
  );
}
