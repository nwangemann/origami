import { defineModel, type ModelBuilder } from '../../engine/dsl/index.ts';

/** The strip along the long edge, as a share of the triangle's height. */
const RABBIT_STRIP_AT = 1 / 6;
/** The top of the head, as a share of the triangle's height. */
const RABBIT_TOP_AT = 0.8;
/** Each ear's crease rises from the middle of the lower edge by this angle, degrees. */
const RABBIT_EAR_DEG = 40;

/** A paper point this share of the way up the triangle; it stays put when the strip folds. */
const up = (m: ModelBuilder, t: number) => m.pt([0.5 + t / 2, 0.5 + t / 2]);

/** Folds one end of the strip up from the middle of the lower edge. 1 is the folder's right. */
const ear = (m: ModelBuilder, s: 1 | -1) =>
  m.fold(m.lineAt(up(m, RABBIT_STRIP_AT), s === 1 ? RABBIT_EAR_DEG : 180 - RABBIT_EAR_DEG), {
    side: m.pt(s === 1 ? 'D' : 'B'),
  });

// Back-up (white) sheet turned a corner toward the folder. The sheet is a mirror image, so with A at
// the bottom, D is on the right and B on the left. The face is the other side, so it turns over last.
export default defineModel('rabbit', (m) => {
  m.start({ paper: 'square', side: 'back-up', rotate: -45 });
  m.step(
    'half',
    'Fold the bottom corner up to meet the top corner.',
    m.fold(m.line(m.pt('D'), m.pt('B')), { side: m.pt('A') }),
    {
      tip: 'Start with the white side facing up; the colored side becomes the rabbit.',
      helpers: { tip: true },
    },
  );
  m.step(
    'strip',
    'Fold the long lower edge up to make a narrow strip.',
    m.fold(m.lineAt(up(m, RABBIT_STRIP_AT), 0), { side: 'below' }),
    {
      tip: 'Make the strip about a sixth as tall as the triangle.',
      helpers: { tip: true },
    },
  );
  m.step(
    'top',
    'For the head, fold both layers of the top corner down until the point is halfway to the lower edge.',
    m.fold(m.lineAt(up(m, RABBIT_TOP_AT), 0), { side: 'above' }),
  );
  m.step(
    'right-ear',
    'Fold the right end up past the top of the head, leaning out a little, for an ear.',
    ear(m, 1),
    {
      tip: 'Crease from the middle of the lower edge to a little under halfway up the slanted right edge above the strip.',
      // Placed by eye, so the tip is offered whatever the score.
      helpers: { tip: true },
    },
  );
  m.step('left-ear', 'Fold the left end up to match, for the other ear.', ear(m, -1));
  m.step('turn-over', 'Turn the paper over from side to side to see the face.', m.turnOver());
});
