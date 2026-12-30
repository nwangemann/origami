import { CAMERA_AZIMUTH_DEG, MIRROR_PHASE_OVERLAP } from '../../engine/constants.ts';
import { defineModel } from '../../engine/dsl/index.ts';
import { kiteLine, legSpinePoint, petal, petalPath, preliminaryBase } from '../_bases/steps.ts';

// The crane's own numbers.
/** Elevation of the petal-fold view (step 10), at the default azimuth, degrees. */
const VIEW_PETAL_ELEVATION_DEG = 35;
/** Elevation of the side view for the reverse folds (steps 19 to 21), at the default azimuth. */
const VIEW_REVERSE_ELEVATION_DEG = 25;
// The reverse folds, read from the traditional crane's crease pattern.
/** The neck and tail end this far from vertical, leaning outward, degrees (their fold lines run
 * from the body's bottom on the center line at half this angle). */
const CRANE_NECK_TILT_DEG = 50;
/** The head's fold line crosses the neck's spine this fraction of the neck's length from its tip. */
const CRANE_HEAD_LINE_AT = 0.31;
/** The head points forward and this far below level, degrees. */
const CRANE_HEAD_DOWN_DEG = 80;
/** The spread wings turn this far up from folded flat against the body, degrees (step 23): a
 * little past level when the body stands. */
const CRANE_WING_OPEN_DEG = 95;
/** As the wings spread the crane stands up on its body's bottom, turning this far, degrees. */
const CRANE_STAND_DEG = 90;

// The crane, orizuru. Colored side up. Steps 1–6 crease the diagonals, turn over,
// crease the midlines and collapse the preliminary base (`preliminaryBase`).
export default defineModel('crane', (m) => {
  m.start({ paper: 'square', side: 'front-up' });
  preliminaryBase(m, {
    tip: 'Write a name or a wish on the white side if you like. Then start colored side up; it becomes the outside.',
    helpers: { tip: true },
  });
  // The front flap is the top layer and the layer behind it, joined along the outer folded edge;
  // `layers: 'top'` takes both and leaves the back flap's layers.
  m.step(
    'kite-front',
    'Fold the lower edges of the front layer in to the center line.',
    [
      m.fold(kiteLine(m, 'lower-left'), { side: 'left', mv: 'valley', layers: 'top' }),
      m.fold(kiteLine(m, 'lower-right'), { side: 'right', mv: 'valley', layers: 'top' }),
    ],
    { overlap: MIRROR_PHASE_OVERLAP },
  );
  // The kite folds end on the base's upper edges; the outline is still the back flap's square.
  m.step(
    'top-crease',
    'Fold the top triangle down over the flaps, press a firm crease, and unfold.',
    m.foldUnfold(
      m.line(
        m.intersect(kiteLine(m, 'lower-left'), m.edge('upper-left')),
        m.intersect(kiteLine(m, 'lower-right'), m.edge('upper-right')),
      ),
      { side: 'above', mv: 'valley', layers: 'all' },
    ),
  );
  // Both kite folds open, the right (folded last) first.
  m.step('unkite-front', 'Unfold the two side flaps.', m.unfold('kite-front'), {
    overlap: MIRROR_PHASE_OVERLAP,
  });
  m.step(
    'petal-front',
    'Lift the bottom corner of the front layer up along the crease. Let the sides fold in to meet in the middle.',
    petal(m, {
      // Corner A's and corner C's quarters lie behind corner B's.
      second: [m.pt([0.25, 0]), m.pt([1, 0.75])],
      corners: [m.pt([0.5, 0]), m.pt([1, 0.5])],
    }),
    {
      tip: 'Flatten it into a long diamond.',
      // Lower than the default, so the corner can be seen rising off the base.
      view: { azimuth: CAMERA_AZIMUTH_DEG, elevation: VIEW_PETAL_ELEVATION_DEG },
      // The hardest motion in the crane: the guide band's helpers whatever the score.
      helpers: {
        watchSlowly: true,
        tip: true,
        xray: true,
        altAngle: true,
        stepThrough: true,
        loop: true,
      },
      solve: { via: petalPath() },
    },
  );
  m.step('turn-2', 'Turn the paper over.', m.turnOver());
  m.step(
    'kite-back',
    'Fold the lower edges of the front layer in to the center line, as on the other side.',
    [
      m.fold(kiteLine(m, 'lower-left'), { side: 'left', mv: 'valley', layers: 'top' }),
      m.fold(kiteLine(m, 'lower-right'), { side: 'right', mv: 'valley', layers: 'top' }),
    ],
    { overlap: MIRROR_PHASE_OVERLAP },
  );
  m.step(
    'top-crease-back',
    'Fold the top triangle down over the flaps on this side, press a firm crease, and unfold.',
    m.foldUnfold(
      // The line along the folded flaps' top edges, which run level through the kite folds' top
      // ends. Not built from the kite lines as in step 8: with the first petal behind, the
      // outline's lower edges are now the kite folds themselves.
      m.edge('top', { layer: 'top' }),
      { side: 'above', mv: 'valley', layers: 'all' },
    ),
  );
  m.step('unkite-back', 'Unfold the two side flaps.', m.unfold('kite-back'), {
    overlap: MIRROR_PHASE_OVERLAP,
  });
  m.step(
    'petal-back',
    'Lift the bottom corner of this layer up along the crease. Let the sides fold in to meet in the middle.',
    petal(m, {
      // Turned over, corner D's quarter is on top, with corner C's quarter behind it on the left
      // and corner A's on the right.
      second: [m.pt([0.75, 1]), m.pt([0, 0.25])],
      corners: [m.pt([0.5, 1]), m.pt([0, 0.5])],
    }),
    {
      tip: 'Both sides now match: a long diamond, the bird base, with two loose points at the bottom.',
      view: { azimuth: CAMERA_AZIMUTH_DEG, elevation: VIEW_PETAL_ELEVATION_DEG },
      helpers: {
        watchSlowly: true,
        tip: true,
        xray: true,
        altAngle: true,
        stepThrough: true,
        loop: true,
      },
      solve: { via: petalPath() },
    },
  );
  // Narrowing (steps 16–18): the kite fold again, now on the bird base's lower edges. On each
  // side 'top' takes the front half of the base: the leg's two layers and, joined to them at the
  // side corner, the petal's wrapped side and the corner of the flap's upper triangle; the back
  // half stays. The line also crosses the petal near the side corner, so that corner folds in too.
  m.step(
    'narrow-front',
    'Fold the lower edges of the front layer in to the center line again, for slimmer points.',
    [
      m.fold(kiteLine(m, 'lower-left'), { side: 'left', mv: 'valley', layers: 'top' }),
      m.fold(kiteLine(m, 'lower-right'), { side: 'right', mv: 'valley', layers: 'top' }),
    ],
    { overlap: MIRROR_PHASE_OVERLAP },
  );
  m.step('turn-3', 'Turn the paper over.', m.turnOver());
  m.step(
    'narrow-back',
    'Fold the lower edges in to the center line on this side too.',
    [
      m.fold(kiteLine(m, 'lower-left'), { side: 'left', mv: 'valley', layers: 'top' }),
      m.fold(kiteLine(m, 'lower-right'), { side: 'right', mv: 'valley', layers: 'top' }),
    ],
    {
      overlap: MIRROR_PHASE_OVERLAP,
      // A narrowing left out on one side is the crane's best known slip: the line says how to
      // see it, and the step has the helpers its twin on the front has.
      tip: 'The widest part is now above the middle. Still at the middle? Fold in both sides, front and back.',
      helpers: { tip: true, xray: true, altAngle: true },
    },
  );
  // Neck, tail and head (steps 19–21): inside reverse folds, seen from the side, at the
  // traditional crane's angles. Each leg's spine (the diagonal through its tip) lies on the center
  // line and its open edge outward, so the tip turns up between the body's front and back layers
  // and comes out well beyond the body, leaning outward.
  const side = { azimuth: CAMERA_AZIMUTH_DEG, elevation: VIEW_REVERSE_ELEVATION_DEG };
  m.step(
    'neck',
    'Two long points hang at the bottom. Fold the bottom-left one up inside the body, between the layers: the neck.',
    m.reverseFold(m.lineAt(m.pt(legSpinePoint('A')), CRANE_NECK_TILT_DEG / 2), {
      kind: 'inside',
      flap: m.pt('A'),
    }),
    {
      view: side,
      tip: 'The body covers the neck’s foot, front and back. The neck starts where the two points part.',
      helpers: { tip: true },
    },
  );
  m.step(
    'tail',
    'Fold the bottom-right point up inside the same way to make the tail.',
    m.reverseFold(m.lineAt(m.pt(legSpinePoint('C')), -CRANE_NECK_TILT_DEG / 2), {
      kind: 'inside',
      flap: m.pt('C'),
    }),
    {
      view: side,
      tip: 'The body covers the tail’s foot too. The body’s bottom edge has no step in the middle.',
      helpers: { tip: true },
    },
  );
  // The neck's spine runs from the fold line's point on it to the tip (corner A), up and outward at
  // 90° + the tilt; the head turns forward and down. A reflection sends a direction θ across a line
  // at ψ to 2ψ − θ, so the line lies halfway between the two directions.
  const neckDeg = 90 + CRANE_NECK_TILT_DEG;
  const headDeg = 180 + CRANE_HEAD_DOWN_DEG;
  m.step(
    'head',
    'Fold the tip of the neck down inside to make the head.',
    m.reverseFold(
      m.lineAt(
        m.along(m.pt('A'), m.pt(legSpinePoint('A')), CRANE_HEAD_LINE_AT),
        (neckDeg + headDeg) / 2,
      ),
      { kind: 'inside', flap: m.pt('A') },
    ),
    {
      view: side,
      tip: 'The neck covers the root of the head on both sides.',
      helpers: { tip: true },
    },
  );
  // Wings (steps 22 and 23): each petal folds down on the traditional line, level with
  // where the neck and tail leave the body (the corners of the narrowing folds lie on it), the
  // front wing toward the folder and the back wing away; the neck, tail and the body's back
  // between the wings stay. Then the wings open back up past level and the crane stands on the
  // body's bottom point, the wings turning rigidly on the hinges step 22 made.
  const wingLine = () => m.line(m.pt(wingHingePoint('A')), m.pt(wingHingePoint('C')));
  m.step(
    'wings',
    'Fold the two top points down, one in front and one behind, for the wings.',
    [
      m.fold(wingLine(), { side: 'above', mv: 'valley', layers: { through: [m.pt('B')] } }),
      m.fold(wingLine(), { side: 'above', mv: 'mountain', layers: { through: [m.pt('D')] } }),
    ],
    { tip: 'One wing lies on each side of the body.', helpers: { tip: true } },
  );
  m.step(
    'spread',
    'Pull the wings apart and up until they stand level; the crane rises onto its body.',
    m.shape({
      creases: [{ line: wingLine(), angle: 180 - CRANE_WING_OPEN_DEG }],
      root: m.pt('O'),
      turn: { line: m.lineAt(m.pt(legSpinePoint('A')), 0), angle: CRANE_STAND_DEG },
    }),
  );
});

// A paper point on the wings' hinge: the corner of the narrowing folds on the neck's side (tip
// 'A') or the tail's, which lies on a middle line of the paper √2 · (½ − sin 22.5°) from the
// center O. The line through the two is level once the neck and tail are up.
function wingHingePoint(tip: 'A' | 'C'): [number, number] {
  const d = Math.SQRT2 * (0.5 - Math.sin(Math.PI / 8));
  return tip === 'A' ? [0.5 - d, 0.5] : [0.5, 0.5 + d];
}
