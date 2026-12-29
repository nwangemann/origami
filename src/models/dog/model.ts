import { defineModel, type ModelBuilder } from '../../engine/dsl/index.ts';

/** Each ear's crease leaves the top fold this share of the way from its middle to the corner. */
const DOG_EAR_TOP_AT = 1 / 4;
/** It meets the slanted edge this share of the way from the corner down to the bottom. */
const DOG_EAR_SIDE_AT = 1 / 3;
/** The muzzle's and the chin's crease, as a share of the way up from the bottom corner. */
const DOG_CHIN_AT = 1 / 3;

/** Folds the side corner `tip` down along its ear's crease. */
const ear = (m: ModelBuilder, tip: 'B' | 'D') =>
  m.fold(
    m.line(
      m.along(m.pt('O'), m.pt(tip), DOG_EAR_TOP_AT),
      m.along(m.pt(tip), m.pt('A'), DOG_EAR_SIDE_AT),
    ),
    { side: m.pt(tip) },
  );

/** The level line across the face, up from the bottom corner `tip` of one layer. */
const chinLine = (m: ModelBuilder, tip: 'A' | 'C') =>
  m.lineAt(m.along(m.pt(tip), m.pt('O'), DOG_CHIN_AT), 0);

// Back-up (white) sheet turned a corner toward the folder. The sheet is a mirror image, so with A at
// the bottom, D is on the right and B on the left. The ears' tips hang below the chin's line, so
// the last two folds name their layer by its corner.
export default defineModel('dog', (m) => {
  m.start({ paper: 'square', side: 'back-up', rotate: -45 });
  m.step(
    'fold-down',
    'Fold the top corner down to meet the bottom corner.',
    m.fold(m.line(m.pt('B'), m.pt('D')), { side: m.pt('C') }),
    {
      tip: 'Start with the white side facing up; the colored side becomes the head and ears.',
      helpers: { tip: true },
    },
  );
  m.step(
    'right-ear',
    'Fold the right corner down until its tip hangs just past the lower edge. This is an ear.',
    ear(m, 'D'),
    {
      tip: 'Start the crease a little to the right of the middle of the top edge.',
      // Placed by eye, so the tip is offered whatever the score.
      helpers: { watchSlowly: true, tip: true },
    },
  );
  m.step('left-ear', 'Fold the left corner down to match, for the other ear.', ear(m, 'B'));
  m.step(
    'muzzle',
    'Fold up the bottom corner of the front layer, creasing just above the tips of the ears, for a white muzzle.',
    m.fold(chinLine(m, 'C'), { side: 'below', layers: { through: [m.pt('C')] } }),
  );
  m.step(
    'chin',
    'Fold the remaining bottom corner behind, along the same line, for the chin.',
    m.fold(chinLine(m, 'A'), {
      side: 'below',
      mv: 'mountain',
      layers: { through: [m.pt('A')] },
    }),
  );
});
