// The lab's numbers.
import { ground, kami, palette } from '../design/tokens.ts';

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
  /** The mark's sides on its sheet (`/lab/mark`), px. */
  markSidesPx: [40, 48, 56, 64, 88, 96, 128, 160, 180, 224, 320],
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

/** The sheet folded by hand (`/lab/hand`). Lengths are shares of the sheet's side. */
export const LAB_HAND = {
  /** Drawing units along the sheet's side, and the ground kept around it for a flap that hangs over. */
  unit: 1000,
  margin: 0.2,
  /** How far past the sheet's far edge the corner may be taken. */
  reach: 1.12,
  /** An open corner is taken by a press this near it. */
  grab: 0.24,
  /** Let go: under `flatWithin` of its own place the corner goes back; near a mark
   * (another corner, the middle) or near a line that makes an even fold, it goes there. While
   * held it is drawn softly onto its own edges within `line` of them, so what rests off an edge is
   * outside that pull, and taking it again moves nothing. */
  flatWithin: 0.09,
  near: { mark: 0.1, line: 0.045 },
  /** The way to rest, ms: at least, and more for each side's length of way. */
  restMs: 160,
  restMsPerSide: 700,
  /** How long the flap takes to lift from the paper under it, or to lie down, ms. */
  liftMs: 180,
  /** The flap's shadow, lying and lifted: its blur and its fall. */
  shadow: { blur: [0.004, 0.02], fall: [0.003, 0.018], ink: palette.sumi, opacity: 0.45 },
  /** The bend beside the crease: how far it reaches onto the flap, lying and lifted, and its shade. */
  bend: { width: [0.025, 0.11], shade: 0.3 },
  front: kami.ai,
  back: palette.washi,
  ground: ground.stone,
  /** The paper's outline, and the creases it keeps, light on the colored front. */
  edge: { ink: palette.sumi, width: 0.0025, opacity: 0.55 },
  kept: {
    front: { ink: palette.washi, width: 0.0035, opacity: 0.5 },
    back: { ink: palette.sumi, width: 0.0035, opacity: 0.4 },
  },
  /** The fold line while a hand holds the flap. */
  line: { ink: palette.shu, width: 0.005 },
} as const;
