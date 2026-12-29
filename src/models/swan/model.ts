import { defineModel } from '../../engine/dsl/index.ts';

/** The neck leaves the back this share of the way from the narrow point to the tail. */
const SWAN_NECK_AT = 0.5;
/** The head is this share of the neck. */
const SWAN_HEAD_AT = 0.3;
/** Where the neck and the head point, degrees from the way the swan faces, counter-clockwise. */
const SWAN_NECK_DEG = 100;
const SWAN_HEAD_DEG = -20;

// Front-up (colored) sheet, so the white side ends outside. It is turned a corner toward the folder,
// with A at the bottom, B on the right and D on the left. A becomes the beak and C the tail. The turn before the neck
// puts the folded edge, the swan's back, on top with the narrow point to the right; a line through
// that edge at half an angle sends the point to the whole of it.
export default defineModel('swan', (m) => {
  const diagonal = m.line(m.pt('A'), m.pt('C'));
  const neck = m.pt([SWAN_NECK_AT, SWAN_NECK_AT]);
  m.start({ paper: 'square', side: 'front-up', rotate: 45 });
  m.step(
    'center',
    'Fold the right corner over to the left corner, then unfold.',
    m.foldUnfold(diagonal, { side: 'right' }),
    {
      tip: 'Start with the colored side facing up; the white side becomes the swan.',
      helpers: { tip: true },
    },
  );
  const toCenter = (side: 'left' | 'right') => {
    const edge = m.edge(side === 'left' ? 'lower-left' : 'lower-right');
    return m.fold(m.angleBisector(edge, diagonal, m.plane(side === 'left' ? -0.1 : 0.1, -0.5)), {
      side,
    });
  };
  m.step('left-edge', 'Fold the lower left edge in to the center crease.', toCenter('left'));
  m.step(
    'right-edge',
    'Fold the lower right edge in to meet it, making a kite.',
    toCenter('right'),
  );
  m.step('turn-over', 'Turn the paper over from side to side.', m.turnOver());
  m.step(
    'left-narrow',
    'Fold the lower left edge in to the center line again, for a slimmer point.',
    toCenter('left'),
  );
  m.step('right-narrow', 'Fold the lower right edge in to match.', toCenter('right'));
  m.step(
    'half',
    'Fold the right side away behind the left, in half along the center line.',
    m.fold(diagonal, { side: 'right', mv: 'mountain' }),
  );
  m.step(
    'turn',
    'Turn the paper so the long folded edge lies on top and the narrow point faces right.',
    m.rotate(90),
  );
  m.step(
    'neck',
    'Open the paper out, wrap the narrow point up around the outside, and close it for the neck.',
    m.reverseFold(m.lineAt(neck, SWAN_NECK_DEG / 2), { kind: 'outside', flap: m.pt('A') }),
    {
      tip: 'The new crease crosses the top edge halfway along and slants down to the left.',
      helpers: { watchSlowly: true, tip: true },
    },
  );
  m.step(
    'head',
    'Open it again, wrap the tip of the neck forward around the outside, and close it for the head.',
    m.reverseFold(
      m.lineAt(m.along(m.pt('A'), neck, SWAN_HEAD_AT), (SWAN_NECK_DEG + SWAN_HEAD_DEG) / 2),
      { kind: 'outside', flap: m.pt('A') },
    ),
    {
      tip: 'The head takes about a third of the neck; choose how far it bows.',
      helpers: { watchSlowly: true, tip: true },
    },
  );
});
