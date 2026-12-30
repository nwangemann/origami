import { defineModel, type ModelBuilder } from '../../engine/dsl/index.ts';

/** Each horn's crease meets the flap's slanted edge this share of the way down from its point. */
const HELMET_HORN_AT = 1 / 3;
/**
 * The second horn's crease starts this share of the way from the middle up to the top corner: its
 * folded edge, a few layers thick, turns clear of the first horn's foot, which starts at the middle.
 * The crest covers both.
 */
const HELMET_HORN_CLEAR = 0.015;
/** The brim's height, as a share of the way from the square's middle down to its bottom corner. */
const HELMET_BRIM = 0.18;
/** The brim is seen from higher up: from the usual height its close view cuts the arrow's top off. */
const VIEW_BRIM_ELEVATION_DEG = 56;
/**
 * And from a little farther round to the side: from the front its arrow is seen end on. A wider
 * swing opens the arrow hardly more and turns the paper under the reader.
 */
const VIEW_BRIM_AZIMUTH_DEG = -36;
/**
 * The last corner folds up behind the helmet, out of sight from the front: "Other angle" looks from
 * behind and low, where the corner is seen coming up to lie on the back.
 */
const VIEW_BEHIND_AZIMUTH_DEG = 150;
const VIEW_BEHIND_ELEVATION_DEG = 32;
/** As the helmet opens, the middle of its front and of its back lean out by this much, degrees. */
const HELMET_LEAN_DEG = 15;
/**
 * It stands up by this much, degrees. Opened by the lean above, its rim hangs higher in the middle
 * than at the side corners, so it leans back until the back of the rim meets the stone as well.
 */
const HELMET_STAND_DEG = 72;

/** Folds a side corner down to the bottom corner; `edge` is the paper point its crease ends at. */
const flapDown = (m: ModelBuilder, tip: 'B' | 'D', edge: [number, number]) =>
  m.fold(m.line(m.pt('O'), m.pt(edge)), { side: m.pt(tip) });

/** The level line across the middle of the square, through its two side corners. */
const middle = (m: ModelBuilder) => m.line(m.pt([1, 0.5]), m.pt([0.5, 1]));

/** Folds a flap's bottom point up to the top corner. */
const flapUp = (m: ModelBuilder, tip: 'B' | 'D') =>
  m.fold(middle(m), { side: 'below', layers: { through: [m.pt(tip)] } });

/** Folds a flap's point outward from the middle of the square (`up` of the way to the top), a horn. */
const horn = (m: ModelBuilder, tip: 'B' | 'D', corner: [number, number], up: number) =>
  m.fold(
    m.line(
      m.along(m.mid(m.pt('O'), m.pt('A')), m.pt('O'), up),
      m.along(m.pt('O'), m.pt(corner), HELMET_HORN_AT),
    ),
    { side: m.pt(tip), layers: { through: [m.pt(tip)] } },
  );

// Back-up (white) sheet turned a corner toward the folder. The sheet is a mirror image, so with A at
// the bottom, D is on the right and B on the left. The first fold brings C down on top of A: C is
// the front layer's corner from then on, A the back's. Each horn is folded before the other flap
// goes up, so its slanting crease has no flap beside it to turn into.
export default defineModel('helmet', (m) => {
  m.start({ paper: 'square', side: 'back-up', rotate: -45 });
  m.step(
    'fold-down',
    'Fold the top corner down to meet the bottom corner.',
    m.fold(m.line(m.pt('B'), m.pt('D')), { side: m.pt('C') }),
    {
      tip: 'Start with the white side facing up; it becomes the crest and the brim.',
      helpers: { tip: true },
    },
  );
  m.step(
    'right-corner',
    'Fold the right corner down to the bottom corner.',
    flapDown(m, 'D', [0, 0.5]),
  );
  m.step(
    'left-corner',
    'Fold the left corner down to the bottom corner the same way.',
    flapDown(m, 'B', [0.5, 0]),
  );
  m.step('right-flap', 'Fold the right flap’s bottom point up to the top corner.', flapUp(m, 'D'));
  m.step(
    'right-horn',
    'Fold the same point out to the right, past the slanted edge, for a horn.',
    horn(m, 'D', [0, 0.5], 0),
    {
      tip: 'Crease from the middle of the square to a third of the way down the slanted edge.',
      // Placed by eye, so the tip is offered whatever the score.
      helpers: { watchSlowly: true, tip: true },
    },
  );
  m.step('left-flap', 'Fold the left flap’s bottom point up to the top corner.', flapUp(m, 'B'));
  m.step(
    'left-horn',
    'Fold the left flap’s point out to the left to match, for the other horn.',
    horn(m, 'B', [0.5, 0], HELMET_HORN_CLEAR),
  );
  m.step(
    'crest',
    'For the crest, fold the front layer’s bottom corner up over the horns, leaving a strip below the middle.',
    m.fold(m.lineAt(m.along(m.mid(m.pt('O'), m.pt('C')), m.pt('C'), HELMET_BRIM), 0), {
      side: 'below',
      layers: { through: [m.pt('C')] },
    }),
    {
      tip: 'The strip is about a finger wide.',
      helpers: { tip: true },
    },
  );
  m.step(
    'brim',
    'For the brim, fold the strip up along the middle, over the foot of the crest.',
    m.fold(middle(m), { side: 'below', layers: 'top' }),
    { view: { azimuth: VIEW_BRIM_AZIMUTH_DEG, elevation: VIEW_BRIM_ELEVATION_DEG } },
  );
  m.step(
    'back',
    'Fold the last bottom corner up behind, along the brim’s lower edge.',
    m.fold(middle(m), { side: 'below', mv: 'mountain' }),
    {
      altView: { azimuth: VIEW_BEHIND_AZIMUTH_DEG, elevation: VIEW_BEHIND_ELEVATION_DEG },
      helpers: { altAngle: true },
    },
  );
  // The front and the back are joined at the top point and along the two slanted edges alone. The
  // folded flaps keep those edges from hinging, so both walls bend, along lines from the point.
  m.step(
    'open',
    'Stand the helmet on its bottom edge, then press its two side corners gently together to open it.',
    m.shape({
      creases: [],
      root: m.pt([0.6, 0.6]),
      turn: { line: middle(m), angle: HELMET_STAND_DEG },
      mouth: { line: m.lineAt(m.pt('O'), 0), lean: HELMET_LEAN_DEG },
    }),
    {
      tip: 'It leans back a little, resting on its side corners and its back edge.',
      helpers: { tip: true },
    },
  );
});
