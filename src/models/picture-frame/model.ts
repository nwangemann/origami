import { defineModel, type ModelBuilder } from '../../engine/dsl/index.ts';

/** The sheet's long side; the short side is 1. */
const PICTURE_FRAME_LONG = 13 / 10;
/** The margin creased along every edge. */
const PICTURE_FRAME_MARGIN = 1 / 5;
/** Half of it is turned back out at the end, so this is the finished frame's width. */
const PICTURE_FRAME_WIDTH = PICTURE_FRAME_MARGIN / 2;

const L = PICTURE_FRAME_LONG;
type Edge = 'bottom' | 'top' | 'u0' | 'u1';

/** The middle of an edge, as sheet coordinates. */
const EDGE_MIDDLE: Record<Edge, [number, number]> = {
  bottom: [L / 2, 0],
  top: [L / 2, 1],
  u0: [0, 0.5],
  u1: [L, 0.5],
};

/** The crease that lies `d` in from an edge, through two points of the sheet that no other fold moves. */
const inFrom = (m: ModelBuilder, edge: Edge, d: number) => {
  const at = (along: number) => {
    if (edge === 'bottom') return m.pt([L / 2 + along, d]);
    if (edge === 'top') return m.pt([L / 2 + along, 1 - d]);
    return m.pt([edge === 'u0' ? d : L - d, 0.5 + along]);
  };
  return m.line(at(-0.05), at(0.05));
};

/** A corner folded in, its crease running through the point where two margin creases cross. */
const corner = (m: ModelBuilder, name: 'A' | 'B' | 'C' | 'D') => {
  const leg = 2 * PICTURE_FRAME_MARGIN;
  const u = name === 'A' || name === 'D' ? 0 : L;
  const v = name === 'A' || name === 'B' ? 0 : 1;
  return m.fold(m.line(m.pt([Math.abs(u - leg), v]), m.pt([u, Math.abs(v - leg)])), {
    side: m.pt(name),
  });
};

// Back-up (white) sheet, long side level. It is a mirror image: B and C are on the folder's left. The
// corners fold in first, so the four margins meet in miters when they follow. The last folds turn
// half of each margin back out, and carry the ends of the miters with them.
export default defineModel('picture-frame', (m) => {
  const margin = (edge: Edge) => ({
    line: inFrom(m, edge, PICTURE_FRAME_MARGIN),
    side: m.pt(EDGE_MIDDLE[edge]),
  });
  const crease = (edge: Edge) => m.foldUnfold(margin(edge).line, { side: margin(edge).side });
  const foldIn = (edge: Edge) => m.fold(margin(edge).line, { side: margin(edge).side });
  const turnOut = (edge: Edge) => {
    const middle = m.pt(EDGE_MIDDLE[edge]);
    return m.fold(inFrom(m, edge, PICTURE_FRAME_WIDTH), {
      side: middle,
      layers: { through: [middle] },
    });
  };
  m.start({ paper: { width: L, height: 1 }, side: 'back-up' });
  m.step(
    'long-margins',
    'Fold the bottom edge two fifths of the way up, then unfold; do the same with the top edge.',
    [crease('bottom'), crease('top')],
    {
      tip: 'Start with the white side facing up and a long edge toward you.',
      helpers: { tip: true },
    },
  );
  m.step(
    'short-margins',
    'Fold the right edge in to crease a margin of the same width, then unfold; repeat on the left.',
    [crease('u0'), crease('u1')],
    {
      tip: 'Each edge lands a little less than a third of the way across the paper.',
      // Placed by eye, so the tip is offered whatever the score.
      helpers: { tip: true },
    },
  );
  m.step(
    'lower-corners',
    'Fold both bottom corners in, creasing each slantwise through the point where two margin creases cross.',
    [corner(m, 'A'), corner(m, 'B')],
  );
  m.step('upper-corners', 'Fold both top corners in to match.', [corner(m, 'D'), corner(m, 'C')]);
  m.step('long-in', 'Fold the bottom edge up and the top edge down, along their margin creases.', [
    foldIn('bottom'),
    foldIn('top'),
  ]);
  m.step(
    'short-in',
    'Fold the right and left edges in along their creases, so the corners meet in slanted seams.',
    [foldIn('u0'), foldIn('u1')],
  );
  m.step(
    'long-out',
    'Fold the inner edges of the bottom and top margins back out to meet the outer edges.',
    [turnOut('bottom'), turnOut('top')],
  );
  m.step('short-out', 'Fold the inner edges of the right and left margins back out the same way.', [
    turnOut('u0'),
    turnOut('u1'),
  ]);
});
