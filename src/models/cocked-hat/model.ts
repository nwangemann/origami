import { defineModel } from '../../engine/dsl/index.ts';

/** The sheet is seven wide and eleven high, a short edge toward the folder. */
const NOTE_LENGTH = 11 / 7;
/**
 * The strip at the top that makes the pocket. What is left under it is half as long again as the
 * sheet is wide, so the slants end where the lower half begins and its point fits the top one.
 */
const NOTE_STRIP = NOTE_LENGTH - 3 / 2;

// White side up, so the writing is inside. Two corners make the lower half a point; the upper half
// is folded down on two slants, and the strip above their crossing goes with it: its middle becomes
// a small triangle at the front, a pocket open at the foot, that holds the lower point.
export default defineModel('cocked-hat', (m) => {
  /** Where the slants cross: the top point of the note. */
  const point = () => m.pt([1 / 2, NOTE_LENGTH - NOTE_STRIP]);
  const slant = (side: 'left' | 'right') => m.lineAt(point(), side === 'right' ? -45 : 45);
  const strip = () => m.lineAt(point(), 0);

  m.start({ paper: { width: 1, height: NOTE_LENGTH }, side: 'back-up' });
  m.step(
    'first-corner',
    'Fold the bottom left corner over to the right edge, making a slant from the bottom right corner.',
    m.fold(m.line(m.pt('A'), m.pt([1, 1])), { side: m.pt('B') }),
    {
      tip: 'Start with a short edge toward you and the white side facing up. Your writing goes there.',
      helpers: { tip: true },
    },
  );
  m.step(
    'second-corner',
    'Fold the bottom point up to the left edge, to make a triangle.',
    m.fold(m.line(m.pt([0, 1]), m.pt([1 / 2, 1 / 2])), { side: m.pt('A') }),
  );
  m.step(
    'right-slant',
    'Fold the right edge down to lie along the top of the triangle, then unfold.',
    m.foldUnfold(slant('right'), { side: m.pt('D') }),
  );
  m.step(
    'left-slant',
    'Fold the left edge down along it in the same way, then unfold.',
    m.foldUnfold(slant('left'), { side: m.pt('C') }),
  );
  m.step(
    'strip',
    'Fold the top strip behind, level with where the two creases cross, then unfold.',
    m.foldUnfold(strip(), { side: 'above', mv: 'mountain' }),
  );
  m.step(
    'pocket',
    'Fold both sides down on the slants together, and press the strip into a small triangle at the top.',
    m.collapse({
      creases: [
        { line: slant('right'), mv: 'valley', name: 'right' },
        { line: slant('left'), mv: 'valley', name: 'left' },
        { line: strip(), mv: 'mountain', name: 'strip' },
      ],
      root: m.pt([1 / 2, 6 / 5]),
    }),
    { tip: 'The small triangle is a pocket, open at the bottom.', helpers: { tip: true } },
  );
  m.step(
    'close',
    'Fold the lower point up to the top, and slide its tip into the small pocket.',
    m.tuck(
      m.line(m.pt([0, 1]), m.pt([1, 1])),
      { side: 'below' },
      { into: m.pt([1 / 2, NOTE_LENGTH - NOTE_STRIP / 2]) },
    ),
    { tip: 'Bow the point a little, and its tip slips in.', helpers: { tip: true } },
  );
});
