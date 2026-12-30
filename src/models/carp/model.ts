import { defineModel, type ModelBuilder } from '../../engine/dsl/index.ts';

/** The back's crease leaves the front edge this share of the way from the head's corner to the top. */
const CARP_BACK_FRONT = 1 / 2;
/** And it meets the rear edge this share of the way from the tail's corner to the top. */
const CARP_BACK_REAR = 1 / 4;
/** The fin's level crease crosses the triangle's edges this share of the way up to its top. */
const CARP_FIN = 0.64;
/** The mouth's crease crosses the front edge this share of the way from the head's corner to the top. */
const CARP_MOUTH_UP = 1 / 5;
/** And it crosses the base this share of the way from the head's corner to the tail's corner. */
const CARP_MOUTH_ALONG = 1 / 5;
/** The tail's crease starts on the base this share of the way from the head's corner. */
const CARP_TAIL_ALONG = 1 / 3;

// Back-up (white) sheet, turned so that A points down and C up. The sheet is a mirror image: B is on the
// left and becomes the head, D is on the right and becomes the tail. Both layers fold as one throughout.
export default defineModel('carp', (m: ModelBuilder) => {
  const [head, tail, top] = [m.pt('B'), m.pt('D'), m.pt('C')];
  // Paper points a share of the way along the triangle's edges: they stay on the body as the corners move.
  const front = (share: number) => m.pt([1, share]);
  const rear = (share: number) => m.pt([share, 1]);
  const base = (share: number) => m.pt([1 - share, share]);
  m.start({ paper: 'square', side: 'back-up', rotate: -45 });
  m.step(
    'half',
    'Fold the bottom corner up to the top corner.',
    m.fold(m.line(head, tail), { side: m.pt('A') }),
    {
      tip: 'Start with the white side facing up; the colored side becomes the carp.',
      helpers: { tip: true },
    },
  );
  m.step(
    'back',
    'Fold the top corner away behind, so the new top edge slopes down to the right, for the back.',
    m.fold(m.line(front(CARP_BACK_FRONT), rear(CARP_BACK_REAR)), { side: top, mv: 'mountain' }),
    {
      tip: 'Crease from halfway up the left edge to a quarter of the way up the right edge.',
      // Placed by eye, so the tip is offered whatever the score.
      helpers: { tip: true },
    },
  );
  m.step(
    'fin',
    'Fold the corner that hangs below the bottom edge up behind, so its tip shows above the middle of the back.',
    m.fold(m.line(front(CARP_FIN), rear(CARP_FIN)), {
      side: top,
      mv: 'mountain',
      layers: { through: [m.pt('C'), m.pt('A')] },
    }),
    {
      tip: 'This is the fin; it shows a little less above the back than it did below.',
      // Placed by eye, so the tip is offered whatever the score.
      helpers: { tip: true },
    },
  );
  m.step(
    'mouth',
    'Fold the left corner behind, for the mouth.',
    m.fold(m.line(front(CARP_MOUTH_UP), base(CARP_MOUTH_ALONG)), {
      side: head,
      mv: 'mountain',
    }),
    {
      tip: 'Crease from two fifths of the way up the left edge to a fifth of the way along the bottom.',
      // Placed by eye, so the tip is offered whatever the score.
      helpers: { tip: true },
    },
  );
  m.step(
    'tail',
    'Fold the right corner up behind, so that it stands above the back as a tail.',
    m.fold(m.line(base(CARP_TAIL_ALONG), rear(CARP_BACK_REAR)), { side: tail, mv: 'mountain' }),
    {
      tip: 'Crease from the right end of the back down to the bottom edge, a sixth of the way from its left end.',
      // Placed by eye, so the tip is offered whatever the score.
      helpers: { tip: true },
    },
  );
});
