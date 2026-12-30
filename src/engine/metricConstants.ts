// The numbers of the measures taken on a motion: the drawn verdict, the motion report and the
// pass-through test. They stand apart from `constants.ts` because none of them changes a solved
// motion. The bake reads them when it measures, so a change here still makes its readings stale.

/** Samples across a phase for the peak-jerk metric. */
export const METRIC_JERK_SAMPLES = 240;
/** Boundary velocity is measured over this fraction of the phase at each end. */
export const METRIC_BOUNDARY_FRACTION = 0.02;
/** Points taken inside each boundary window. */
export const METRIC_BOUNDARY_SAMPLES = 12;
/** Frames to settle: the final approach below this fraction of the phase's peak speed, at 60 Hz. */
export const METRIC_SETTLE_FRACTION = 0.05;
export const METRIC_FPS = 60;
/** Poses sampled across a phase for the penetration metric (render mesh, every vertex). */
export const METRIC_PENETRATION_SAMPLES = 60;
/**
 * Penetration's first search radius, paper units: a wrong-side point counts only when it lies
 * within this distance of the other facet's plane. It is not a cap on the depth: while a pair's
 * deepest point lies in the outer half of the radius, the radius doubles and the pair is measured
 * again, up to METRIC_PENETRATION_REACH (the sheet's width).
 */
export const METRIC_PENETRATION_NEAR = 0.01;
export const METRIC_PENETRATION_REACH = 1;
/** A point closer than this to a triangle's edge (paper units) is on the edge, not over it. */
export const METRIC_PENETRATION_EDGE = 1e-6;
/**
 * The most cells the layer measure's grid of the vertices near a facet may have (cells
 * METRIC_PENETRATION_NEAR wide over the facet's box); a larger facet is measured pair by pair.
 */
export const METRIC_PENETRATION_CELLS = 4_000_000;
/**
 * The drawn verdict's limit on the layer measure, in layers: how deep a facet may lie on the wrong
 * side of one it rests on at both ends of a phase.
 */
export const METRIC_LAYER_MAX = 0.01;
/**
 * The direct pass-through test (`passThrough`): a crossing point counts only this far inside a
 * triangle (barycentric), and a distance under METRIC_THROUGH_STILL (paper units) is no side.
 */
export const METRIC_THROUGH_MARGIN = 1e-3;
export const METRIC_THROUGH_STILL = 1e-6;
/** The box tree the pass-through test searches (`geom/boxTree.ts`): items a leaf holds at most. */
export const BOX_TREE_LEAF = 8;
/**
 * The most an edge of the drawn mesh may change in length at any 60 Hz frame of a phase, as a
 * fraction of its rest length.
 */
export const METRIC_STRAIN_MAX = 0.005;
/** Finite-difference window for a vertex speed, seconds. */
export const METRIC_SPEED_WINDOW_S = 1 / 600;
