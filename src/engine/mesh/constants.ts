// The numbers the drawn mesh is built from (`buildMesh.ts`, `seams.ts`). They stand apart from
// `../constants.ts` because every number there is part of the key of every solved motion, and none
// of these can change one: they change what is drawn, so the drawn verdict depends on them. How the
// paper looks is the scene's (`PAPER` in `src/scene/paper/numbers.ts`).
import { TH } from '../constants.ts';

/** The drawn mesh. Lengths in paper units unless the name says meters. */
export const MESH = {
  /** Spacing of the per-facet grid's rows; a triangle's edges reach about one and a half of it. */
  gridEdge: 0.02,
  /** The grid makes no edge shorter than this: in single precision its length would not hold. */
  gridShortest: 0.00005,
  /**
   * A grid vertex this near a line the grid is cut along moves onto it, sheet widths (a fifth of
   * `gridEdge`), unless a triangle at it would keep less than `cutFitKeeps` of its area.
   */
  cutFit: 0.004,
  cutFitKeeps: 0.4,
  /** A grid vertex this near such a line that could not move counts as on it, sheet widths. */
  cutSnap: 0.001,
  /** Two grid vertices this near are one place on the paper, for closing seams; sheet widths. */
  seamSnap: 1e-6,
  /**
   * Where level paper steps from one height to another, its seam leans out over the lower side by
   * this share of the step, so the walls of layers that step on one line do not share a plane.
   * Just enough for that: at half of it dashes show on an upright phone, whose camera stands far
   * back, and well over it a pale dotted line shows on the crane as its neck begins to open.
   */
  stepLean: 0.02,
  /** The cosine of the fold there from which it leans at all, and from which it leans whole. */
  stepFlat: [0.965, 0.98],
  /**
   * Gap between the slab top and a level-0 facet, meters, so the two never z-fight. The slab looks
   * the paper's shadow up this much higher (`granite.ts`), so that less sun shows under a standing model.
   */
  slabGapMeters: 0.0002,
  /**
   * Crease and raw-edge lines sit this far off the surface along the facet normal: a third of a
   * layer, so the ink never shows through the layer above.
   */
  lineLift: TH / 3,
  /** Repeats of the paper's texture per paper unit. */
  textureRepeat: 1,
} as const;
