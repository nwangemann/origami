import { defineModel, type ModelBuilder } from '../../engine/dsl/index.ts';

/** The sheet lies with a long edge toward the folder, twice as long as it is wide. */
const STAIRS_LENGTH = 2;
/** The strips the right half is pleated into: a riser and a tread by turns. */
const STAIRS_STRIPS = 8;
/** One strip, in widths of the sheet. */
const STAIRS_STRIP = STAIRS_LENGTH / 2 / STAIRS_STRIPS;
/** Every fold that opens stops at a right angle, so treads lie level and risers stand. */
const STAIRS_OPEN_DEG = 90;

// White side up, where creases show best. The sheet is a mirror image, so from right to left as the
// folder sees it lie the strips, the panel that will stand at the back, and the panel that will lie on
// the stone. The back is as high as four risers and the floor as deep as four treads, so the last strip
// lies on the floor all the while the stairs open. Turned over, they open toward the left, where the
// light comes from: the other way round the back would shade every tread.
export default defineModel('stairs', (m: ModelBuilder) => {
  /** The line straight across the sheet at u along its length. */
  const across = (u: number) => m.line(m.pt([u, 0]), m.pt([u, 1]));
  const middle = STAIRS_LENGTH / 2;
  /** The fold between the back and the floor. */
  const heel = (3 / 4) * STAIRS_LENGTH;
  /** Folds all the strips gathered so far on the k-th crease, behind or over by turns. */
  const pleat = (k: number) =>
    m.fold(across(k * STAIRS_STRIP), { side: 'right', mv: k % 2 === 1 ? 'mountain' : 'valley' });
  /** A point on each strip that a tread's inner edge joins to the next. */
  const strips = [1, 2, 3, 4, 5, 6].map((k) => m.pt([(k + 1 / 2) * STAIRS_STRIP, 1 / 2]));

  m.start({ paper: { width: STAIRS_LENGTH, height: 1 }, side: 'back-up' });
  m.step(
    'middle',
    'Fold the right edge over to meet the left edge, then unfold.',
    m.foldUnfold(across(middle), { side: 'right' }),
    {
      tip: 'Start with a long edge toward you and the white side facing up.',
      helpers: { tip: true },
    },
  );
  m.step(
    'heel',
    'Fold the left edge in to the middle crease, then unfold.',
    m.foldUnfold(across(heel), { side: 'left' }),
  );
  m.step(
    'quarter',
    'Fold the right edge in to the middle crease, and leave it there.',
    m.fold(across(4 * STAIRS_STRIP), { side: 'right' }),
  );
  m.step(
    'eighth',
    'Fold the new right edge in to the middle crease.',
    m.fold(across(6 * STAIRS_STRIP), { side: 'right' }),
  );
  m.step(
    'sixteenth',
    'Fold the right edge in to the middle crease once more.',
    m.fold(across(7 * STAIRS_STRIP), { side: 'right' }),
    { tip: 'Crease firmly: this marks every step of the stairs.', helpers: { tip: true } },
  );
  m.step('unroll', 'Unfold these three folds. The right half now has eight equal strips.', [
    m.unfold('sixteenth'),
    m.unfold('eighth'),
    m.unfold('quarter'),
  ]);
  m.step(
    'first-pleat',
    'Fold the strip at the right edge behind along the first crease.',
    pleat(1),
  );
  m.step('second-pleat', 'Fold both strips over to the front along the next crease.', pleat(2));
  m.step(
    'pleats',
    'Fold behind, then over, by turns, along every crease until one strip is left beside the middle.',
    [3, 4, 5, 6, 7].map(pleat),
    { tip: 'The strips stack up like a closed fan.' },
  );
  m.step(
    'stack',
    'Fold the stack of strips over to the left along the middle crease.',
    m.fold(across(middle), { side: 'right' }),
  );
  m.step(
    'floor',
    'Fold the left half over the strips, to make the floor.',
    m.fold(across(heel), { side: 'left' }),
  );
  m.step('over', 'Turn the paper over, so that the floor lies underneath.', m.turnOver());
  m.step(
    'open',
    'Lift the top panel by its left edge until it stands upright. The steps unfold with it.',
    m.shape({
      creases: [
        { line: across(heel), angle: STAIRS_OPEN_DEG },
        // The strips lie on each other, so the outer edges of the treads fall on one line and the
        // inner ones on another. The fold at the top of the back is on the second and stays shut.
        { line: across(STAIRS_STRIP), angle: STAIRS_OPEN_DEG },
        { line: across(2 * STAIRS_STRIP), angle: STAIRS_OPEN_DEG, layers: { through: strips } },
      ],
      root: m.pt([heel + 0.2, 1 / 2]),
    }),
    // From the side the steps come out on.
    { view: { azimuth: -42, elevation: 34 } },
  );
});
