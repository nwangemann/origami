// The lab's numbers.
import { kami } from '../design/tokens.ts';

/** The lab's timeline. */
export const LAB = {
  /** Air kept between the paper's frame and the top of the playback controls, px. */
  insetGapPx: 12,
  /** Scrubber resolution over p. */
  scrubStep: 0.001,
  /** Speed choices (0.1× to 3×). */
  speeds: [0.1, 0.25, 0.5, 1, 2, 3],
  /** "Loop the step": how long the finished fold rests before it plays again, ms. */
  loopHoldMs: 700,
  /** Viewports narrower than this get the bottom drawer instead of the side panel, px. */
  narrowPx: 700,
  /** How often the metrics panel re-samples the pose, per second. */
  metricsHz: 6,
  /** Half length of the hinge-axis line, paper units. */
  hingeHalfLength: 0.9,
  /** Biggest number of hinge-axis segments drawn at once. */
  hingeMaxSegments: 16,
  /** Facet-id labels sample this many vertices of a facet to find where to sit. */
  idSamples: 12,
  /** Contact sheet (`/lab/sheet`): cell size in px, default frames per step, gap, frames drawn before "ready". */
  sheetCellW: 240,
  sheetCellH: 190,
  sheetFrames: 8,
  sheetGap: 6,
  sheetReadyFrames: 30,
} as const;

/** Debug colors. Valley blue, mountain red, flat gray; levels run from `ai` to `kin`. */
export const LAB_COLORS = {
  valley: '#2f6fdb',
  mountain: '#d2382b',
  flat: '#9a968f',
  levelLow: kami.ai,
  levelHigh: kami.kin,
  /** Paper tone under the color overlays when levels are off. */
  neutral: '#e6e2d8',
  moving: '#e8a93a',
  /** How far the moving tint replaces the facet color (0..1). */
  movingMix: 0.7,
  hinge: '#8e3fb5',
  /** The solver's coarse mesh: crease, boundary and facet-diagonal edges. */
  solverCrease: '#2f6fdb',
  solverBoundary: '#1c1b19',
  solverDiagonal: '#9a968f',
  /** Crease opacity while the angle colors are on. */
  creaseOpacity: 1,
} as const;
