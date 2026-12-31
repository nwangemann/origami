import { defineModel } from '../../engine/dsl/index.ts';

/** How far up both sides of the kite the lower fold's crease runs, as sheet coordinates. */
const SAILBOAT_DECK_AT = 2 - Math.SQRT2;
/** The hull's strip is this share of the way from the bottom edge up to the point above it. */
const SAILBOAT_HULL_AT = 1 / 3;

// Back-up (white) sheet turned a corner toward the folder. The sheet is a mirror image, so with A at
// the bottom, D is on the right and B on the left. C becomes the top of the sails.
export default defineModel('sailboat', (m) => {
  const mast = m.line(m.pt('A'), m.pt('C'));
  const toMiddle = (side: 'left' | 'right') => {
    const edge = m.edge(side === 'left' ? 'upper-left' : 'upper-right');
    return m.fold(m.angleBisector(edge, mast, m.plane(side === 'left' ? -0.1 : 0.1, 0.5)), {
      side,
    });
  };
  const deck = SAILBOAT_DECK_AT;
  m.start({ paper: 'square', side: 'back-up', rotate: -45 });
  m.step(
    'center',
    'Fold the right corner over to the left corner, then unfold.',
    m.foldUnfold(mast, { side: 'right' }),
    {
      tip: 'Start with the white side facing up; the colored side becomes the boat.',
      helpers: { tip: true },
    },
  );
  m.step(
    'left-sail',
    'Fold the upper left edge in to the center crease, for the first sail.',
    toMiddle('left'),
  );
  m.step(
    'right-sail',
    'Fold the upper right edge in to meet it, for two sails side by side.',
    toMiddle('right'),
  );
  m.step(
    'up',
    'Fold the bottom corner up, creasing along the lower edges of the sails.',
    m.fold(m.line(m.pt([0, deck]), m.pt([deck, 0])), { side: m.pt('A') }),
  );
  m.step(
    'hull',
    'Fold the bottom edge up in a narrow strip, for the hull.',
    m.fold(m.lineAt(m.along(m.pt([deck / 2, deck / 2]), m.pt('A'), SAILBOAT_HULL_AT), 0), {
      side: 'below',
    }),
    {
      tip: 'Crease about a third of the way up the turned-up corner.',
      // Placed by eye, so the tip is offered whatever the score.
      helpers: { tip: true },
    },
  );
});
