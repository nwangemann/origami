import { defineModel } from '../../engine/dsl/index.ts';
import { crowBody } from '../_bases/crowBody.ts';

/** The turn that lowers the tail and lifts the breast, degrees. */
const PARTRIDGE_TILT_DEG = 15;
/** The neck leaves the back this share of the way from the right point to the sheet's center. */
const PARTRIDGE_NECK_AT = 0.85;
/** The head is this share of the neck. */
const PARTRIDGE_HEAD_AT = 0.6;
/** Where the neck and the beak point, degrees from rightward, counter-clockwise. */
const PARTRIDGE_NECK_DEG = 100;
const PARTRIDGE_BEAK_DEG = -10;

// Back-up (white) sheet, turned so that A points right and C left: A becomes the head, C the tail.
// Folding in half puts the colored side outside and the folded edge, the back, on top.
export default defineModel('partridge', (m) => {
  const neck = m.along(m.pt('A'), m.pt('O'), PARTRIDGE_NECK_AT);
  crowBody(m, {
    tip: 'Start with the white side facing up; the colored side becomes the partridge.',
    helpers: { tip: true },
  });
  m.step(
    'tilt',
    'Turn the paper a little counterclockwise, so the left point, the tail, sinks lower.',
    m.rotate(PARTRIDGE_TILT_DEG),
  );
  m.step(
    'neck',
    'Open the paper out, wrap the right point up around the outside, and close it for the neck.',
    m.reverseFold(m.lineAt(neck, (PARTRIDGE_NECK_DEG + PARTRIDGE_TILT_DEG) / 2), {
      kind: 'outside',
      flap: m.pt('A'),
    }),
    {
      tip: 'Crease the point up and down first; the neck stands nearly upright.',
      helpers: { watchSlowly: true, tip: true },
    },
  );
  m.step(
    'head',
    'Open it again, wrap the tip of the neck forward around the outside, and close it for the head.',
    m.reverseFold(
      m.lineAt(
        m.along(m.pt('A'), neck, PARTRIDGE_HEAD_AT),
        (PARTRIDGE_NECK_DEG + PARTRIDGE_BEAK_DEG) / 2,
      ),
      { kind: 'outside', flap: m.pt('A') },
    ),
    {
      tip: 'Crease a little below the middle of the neck; the beak points forward and a little down.',
      helpers: { watchSlowly: true, tip: true },
    },
  );
});
