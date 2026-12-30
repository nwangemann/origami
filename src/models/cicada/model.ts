import { defineModel, type ModelBuilder } from '../../engine/dsl/index.ts';

/** The wings part on the center line, this share of the way up from the bottom corner. */
const CICADA_WINGS_AT = 3 / 8;
/** The front layer's crease lies this far up: its corner comes down just short of the wings' parting. */
const CICADA_BAND_AT = 0.695;
/** The back layer's crease, the top of the head, lies this far up. */
const CICADA_HEAD_AT = 0.775;
/** Each side's crease leans out from upright by this much on its way down, degrees. */
const CICADA_SIDE_DEG = 15;

/**
 * Folds one of the two flaps down and out, from the square's outer corner (`shoulder`, a paper
 * point) to the center line.
 */
const wing = (m: ModelBuilder, tip: 'B' | 'D', shoulder: [number, number]) =>
  m.fold(m.line(m.along(m.pt('O'), m.pt('C'), CICADA_WINGS_AT), m.pt(shoulder)), {
    side: m.pt(tip),
    layers: { through: [m.pt(tip)] },
  });

// Back-up (white) sheet turned a corner toward the folder. The sheet is a mirror image, so with A at
// the bottom, D is on the right and B on the left. The first fold brings A up on top of C: A is the
// front layer's corner from then on, C the back's. Each wing is folded before the other corner comes
// up, so its slanting crease has no flap beside it to turn into.
export default defineModel('cicada', (m) => {
  m.start({ paper: 'square', side: 'back-up', rotate: -45 });
  m.step(
    'fold-up',
    'Fold the bottom corner up to meet the top corner.',
    m.fold(m.line(m.pt('D'), m.pt('B')), { side: m.pt('A') }),
    {
      tip: 'Start with the white side facing up; the colored side becomes the wings.',
      helpers: { tip: true },
    },
  );
  m.step(
    'right-corner',
    'Fold the right corner up to the top corner.',
    m.fold(m.line(m.pt('O'), m.pt([0.5, 1])), { side: m.pt('D') }),
  );
  m.step(
    'right-wing',
    'Fold the right flap’s point back down and out, past the bottom corner, for a wing.',
    wing(m, 'D', [0.5, 1]),
    {
      tip: 'Crease from the outer corner to just below the middle of the upright edge.',
      // Placed by eye, so the tip is offered whatever the score.
      helpers: { watchSlowly: true, tip: true },
    },
  );
  m.step(
    'left-corner',
    'Fold the left corner up to the top corner the same way.',
    m.fold(m.line(m.pt('O'), m.pt([1, 0.5])), { side: m.pt('B') }),
  );
  m.step(
    'left-wing',
    'Fold the left flap’s point down and out to match the first wing.',
    wing(m, 'B', [1, 0.5]),
  );
  m.step(
    'front-corner',
    'Fold the front layer’s top corner down, so its point lands just above where the wings meet.',
    m.fold(m.lineAt(m.along(m.pt('O'), m.pt('A'), CICADA_BAND_AT), 0), {
      side: 'above',
      layers: { through: [m.pt('A')] },
    }),
  );
  m.step(
    'back-corner',
    'Fold the other top corner down over it, creasing a little higher, so a white band shows.',
    m.fold(m.lineAt(m.along(m.pt('O'), m.pt('C'), CICADA_HEAD_AT), 0), {
      side: 'above',
      layers: { through: [m.pt('C')] },
    }),
  );
  m.step(
    'right-side',
    'Fold the right side behind, on a slant from the end of the top edge out through the wing.',
    m.fold(m.lineAt(m.pt([CICADA_HEAD_AT, 1]), 90 + CICADA_SIDE_DEG), {
      side: 'right',
      mv: 'mountain',
    }),
    {
      tip: 'The slant trims the wing’s outer corner and leaves its point in front.',
      helpers: { watchSlowly: true, tip: true },
    },
  );
  m.step(
    'left-side',
    'Fold the left side behind to match, so the body narrows toward the head.',
    m.fold(m.lineAt(m.pt([1, CICADA_HEAD_AT]), 90 - CICADA_SIDE_DEG), {
      side: 'left',
      mv: 'mountain',
    }),
  );
});
