// The numbers of the paper's look: its material, tone and creases, and the fold's preview.
import { SHEET_METERS, TH } from '../../engine/constants.ts';
import { kami, palette } from '../../design/tokens.ts';

/**
 * The paper's look: its material, creases and colors. What its mesh is built from is `MESH`
 * (`src/engine/mesh/constants.ts`).
 */
export const PAPER = {
  /** The paper stays within this many sheet widths of the slab's middle, for its fixed bounds. */
  boundsReach: 3,
  roughness: 0.92,
  metalness: 0,
  /** Depth between two touching layers, meters (drawing order only): a ninth of a layer. */
  orderStepMeters: (TH * SHEET_METERS) / 9,
  /**
   * While a finished model opens in one motion its layers cross by more than their thickness, so
   * the paper is drawn in the order it was stacked: this much depth, meters, from the bottom layer
   * to the top one. It comes in over the first share of the way and goes between the next two.
   */
  bloomStackMeters: 0.08,
  bloomStackIn: 0.01,
  bloomStackGoes: [0.15, 0.4],
  /**
   * The tone map's toe takes a little from every channel, so a dark, strong color loses its
   * weakest channels and turns vivid (red toward the accent's vermilion, indigo toward a bright
   * blue). The paper's color is lifted this far toward white, in linear light, to give it back.
   */
  toeLift: 0.03,
  creaseColor: palette.sumi,
  creaseOpacity: 0.14,
  rawEdgeOpacity: 0.22,
} as const;

/**
 * How the paper is shaded by its baked openness (`src/engine/motion/openness.ts`). These
 * only change the picture: no baked file depends on them.
 */
export const OPENNESS = {
  /**
   * What a covered face keeps of the sky's fill, on dark paper and on pale (pale layers light
   * each other in a gap, dark ones do not). Too low and the edges of a stack read as ink lines.
   */
  floor: 0.3,
  floorPale: 0.5,
  /**
   * What a covered face keeps of the sun: nothing. A face in a gap between layers lies at the
   * edge of the upper layer's shadow, and any sun left on it shows that edge's soft filter as a
   * hatch.
   */
  sunFloor: 0,
  /**
   * The openness below which a face takes no sun, and from which it takes all its share. Narrow
   * on purpose: a wider range shows the vertex-to-vertex spread of openness along a fold that is
   * opening as teeth.
   */
  sunFrom: 0.04,
  sunTo: 0.14,
  /** Light kept is floor + (1 − floor) · openness^power: for the sky's fill, and for the sun. */
  fillPower: 0.7,
  sunPower: 0.35,
  /**
   * The share of a step, at its start and at its end, over which the cover of the resting state
   * there fades: a flap's cover lifts as it leaves and lands with it. Between the two only what
   * is covered in both states stays covered (layers that move together, and the paper that does
   * not move), and the two states' wide values are mixed by the step's progress.
   */
  settle: 0.12,
  /**
   * How far under a covering layer's outline its cover comes in, as a share of the baked
   * distance's range (0.05 of 6 mm): the paper just under an edge still takes some light.
   */
  edgeSoft: 0.05,
  /** The same on a seam's strip, which runs from one layer's rim to another's. */
  seamSoft: 0.6,
  /** Seconds over which the shade comes in once the baked values have arrived. */
  arriveSeconds: 0.4,
  /**
   * The soft shade on open paper beside a covering layer's outline: how far it reaches, as a
   * share of the baked distance's range (0.5 of 6 mm), and how much openness it takes at the
   * outline itself. It deepens the same panels as the grain's tone on a standing model (the
   * layer underneath), so the two add up at the edge where the eye compares. Pale paper takes a
   * narrower, lighter one: the full one grays the inside of a cup.
   */
  contactWidth: 0.5,
  contactShade: 0.6,
  contactWidthPale: 0.3,
  contactShadePale: 0.35,
  /**
   * The share of the sun that a face turned away from it takes through the sheet, where its far
   * side is open and lit: a lifted flap glows a little instead of going black.
   */
  backLight: 0.35,
} as const;

/**
 * The paper's tone as its shader draws it: fibers, creases and raw edges are shades of the
 * paper's own color, never ink. Lengths are paper units (the sheet's side is 1).
 */
export const PAPER_TONE = {
  /** Linear luminance from which a paper color starts to count as pale, and where it fully does. */
  paleFrom: 0.12,
  paleTo: 0.45,
  /** The washi canvas keeps its fibers in the blue channel, multiplied by this where one lies. */
  fiberInk: 0.5,
  /** A fiber on pale paper: the color times this. */
  fiberShade: 0.87,
  /** A fiber on dark paper: the color times a gain, plus a lift, mixed in at this strength. */
  darkFiberGain: 1.7,
  darkFiberLift: 0.035,
  darkFiberStrength: 0.22,
  /** A crease: half its width, how far the paper goes toward the line's tone, and that tone. */
  creaseHalfWidth: 0.0016,
  creaseStrength: 0.38,
  creaseShade: 0.7,
  /** The soft band beside a crease on pale paper: its reach and its depth. */
  creaseBand: 0.014,
  creaseBandShade: 0.06,
  /**
   * The strip that closes a folded edge, by half its width in pixels as if it faced the eye: up to
   * the first it is lit as the panel beside it, from the second as the side wall it is. A side
   * wall thinner than a pixel is caught by some of the pixel's samples and not by others, and
   * draws the edge as a row of dashes: below this range the steep folds of the picture frame still
   * have them. From 0.7 to 1.4 the dark line under the crane's flaps grows lighter on a phone.
   */
  stripThin: [0.6, 1.2],
  /** A raw edge of the sheet, likewise. */
  edgeHalfWidth: 0.0014,
  edgeStrength: 0.45,
  edgeShade: 0.55,
  /** A line on dark paper: the color times a gain, plus a lift. */
  darkLineGain: 1.5,
  darkLineLift: 0.09,
  /** The share of a step over which its own crease comes in. */
  creaseArrive: 0.15,
  /**
   * The dye, on the colored side only: what the color is multiplied by in the sheet's middle and
   * at its corners (red, green, blue), straight from one to the other by the distance from the
   * middle. The middle leaves red alone, so indigo turns a clearer blue there. Pale paper cannot
   * take more light, so on it only the corners deepen, by `dyeCornerPale`.
   */
  dyeMiddle: [1, 1.25, 1.42],
  dyeCorner: [0.8, 0.82, 0.88],
  dyeCornerPale: [0.9, 0.87, 0.82],
  /**
   * How far a paper's hue lies from the accent's, in degrees, where it takes neither the dye nor
   * the grain's tone, and from where it takes them whole. Both would lift red toward the accent
   * and gray it.
   */
  dyeHue: [12, 28],
  /**
   * The grain's tone, on the colored side only: the white side stays plain. The grain runs along the sheet's first axis; `grainAxis` is one fixed
   * direction in the garden, 117.5° from the x axis in the upright plane a standing model's sides
   * lie in. Paper whose grain lies along it is deeper by `grainTone` (`grainTonePale` on pale
   * paper, where the same number reads twice as strong), paper whose grain lies square to it in
   * the sheet's plane paler by as much, and `grainLift` moves the whole range toward the pale end
   * by that share, so the tone lifts more than it deepens. Paper square to the axis is left
   * alone, and level paper keeps about a fifth, so flat steps stay quiet.
   */
  grainAxis: [-0.4617, 0.887, 0],
  grainTone: 0.3,
  grainTonePale: 0.15,
  grainLift: 0.5,
} as const;

/** The procedural washi texture. */
export const WASHI = {
  size: 512,
  /**
   * Soft round spots of random sign (replacing lattice value noise, whose 4 px octave read
   * as diagonal stripes and moiré through the bump map): radius in pixels, how many, and weight.
   */
  spots: [
    { radiusPx: 48, count: 90, weight: 0.5 },
    { radiusPx: 16, count: 700, weight: 0.3 },
    { radiusPx: 6, count: 3000, weight: 0.15 },
  ],
  /** The noise spans this range of brightness (1 = the paper color unchanged). */
  noiseLow: 0.9,
  noiseHigh: 1,
  fibers: 400,
  /** Fiber length range in pixels, and line width. */
  fiberMinPx: 6,
  fiberMaxPx: 28,
  fiberWidthPx: 0.8,
  /** A fiber bows sideways by up to this fraction of its length. */
  fiberBend: 0.5,
  anisotropy: 4,
  bumpScale: 0.0015,
  /** A fixed seed, so the paper looks the same on every load. */
  seed: 7,
} as const;

/** The preview: the shu color, line width in pixels and how the arrow and its halo are drawn. */
export const PREVIEW = {
  color: palette.shu,
  /**
   * The line and arrow are drawn in shu where shu has at least this luminance
   * contrast against every paper color under them, else in sumi; a washi halo is added under
   * whichever ink still falls short of it.
   */
  minContrast: 3,
  fallback: palette.sumi,
  halo: palette.washi,
  /** The halo line is this many pixels wider than the ink line. */
  haloExtraPx: 2,
  /** The halo tube's radius as a multiple of the shaft's; the head's halo is as wide as this one. */
  haloTubeScale: 1.9,
  /** Straight pieces in each rounded corner of the head's halo. */
  haloCornerSegments: 6,
  opacity: 0.85,
  lineWidthPx: 2,
  radialSegments: 8,
  tubularSegments: 48,
  /** A turn-over's looped arrow is longer and turns further. */
  loopSegments: 120,
  /**
   * The arrows of a turn and of an opening, fitted to the view (`arrowFit.ts`), in CSS pixels: the
   * shaft's radius, the head's length and half its width; how far an arrow keeps from the
   * picture's edge; the least length from tail to head at which one reads; and the least share of
   * its own length that the view may show of it, below which it is seen too nearly end on.
   */
  view: {
    shaftPx: 2.5,
    headLengthPx: 30,
    headRadiusPx: 12,
    /** The washi halo stands this far out round the shaft and the head. */
    haloPx: 2,
    marginPx: 24,
    minLengthPx: 36,
    minSeen: 0.37,
  },
  /** The head is drawn this many of its lengths nearer the eye, so that it clears the paper. */
  headTowardEye: 2,
  /**
   * The head points along the mean of the path's directions on screen over this long, half of it
   * still to come, ms, read every `headTurnStepMs`: where the path doubles back on screen, at the
   * top of an arc seen from along it, the head turns round in that time and not in a frame or two.
   */
  headTurnMs: 176,
  headTurnStepMs: 8,
  /**
   * Where several lines stand together, a flap after the first has an arrow only if it travels at
   * least this far, sheet widths: a shorter arc is a tall hook over its own line.
   */
  standingArrowMinTravel: 0.08,
  /**
   * Lines that stand are read for as long as a fold takes: sumi has its halo under this contrast.
   * Paper is drawn darker than its color, so 3:1 on the color is about 2:1 on the shaded paper.
   */
  standingHaloBelow: 4.5,
} as const;

/**
 * The sample card a finished model holds (`sampleCard.ts`). Its drawing is laid out in units of the
 * card's height, from its middle, right and up; colors are the palette's.
 */
export const CARD_LOOK = {
  /** The picture's pixels along the card's width, its soft shade's rim included. */
  widthPx: 1536,
  /** How far under a pocket's mouth the card goes on, meters. */
  tuck: 0.003,
  /** The soft shade it throws on the paper round it: how far, meters, and how deep at its edge. */
  shadeReach: 0.0016,
  shade: 0.34,
  /** The shade the pockets' edges throw on it: how far, meters, and how deep. */
  mouthReach: 0.0022,
  mouthShade: 0.3,
  ground: palette.washi,
  /** The picture's frame: how far in from the card's edge, and its line's width. */
  frame: { inset: 0.055, line: 0.007, color: kami.ai },
  sky: '#EADFC9',
  sun: { at: [0.17, 0.13], radius: 0.2, color: kami.kin },
  /** Hills of rings, as in raked sand, back to front: middle, radius and color. */
  hills: [
    { at: [-0.42, -0.36], radius: 0.42, color: kami.matcha },
    { at: [0.5, -0.4], radius: 0.38, color: kami.momo },
    { at: [0.06, -0.5], radius: 0.36, color: kami.ai },
  ],
  /** A hill's pale rings: from one to the next, and a ring's width. */
  ring: { step: 0.07, line: 0.013 },
  /** The paper crane: its facets, corner by corner, each in one of its tones. */
  crane: {
    at: [-0.2, 0.17],
    size: 0.3,
    tones: [kami.ai, '#27405C', '#6485A8'],
    facets: [
      {
        tone: 1,
        corners: [
          [0.0, -0.1],
          [0.3, 0.52],
          [0.26, -0.04],
        ],
      },
      {
        tone: 1,
        corners: [
          [0.12, -0.04],
          [0.68, 0.28],
          [0.2, -0.13],
        ],
      },
      {
        tone: 1,
        corners: [
          [-0.12, -0.04],
          [-0.5, 0.33],
          [-0.58, 0.3],
          [-0.2, -0.13],
        ],
      },
      {
        tone: 2,
        corners: [
          [-0.5, 0.33],
          [-0.82, 0.16],
          [-0.55, 0.24],
        ],
      },
      {
        tone: 0,
        corners: [
          [-0.28, -0.04],
          [0.28, -0.04],
          [0, -0.34],
        ],
      },
      {
        tone: 2,
        corners: [
          [-0.28, -0.04],
          [-0.14, 0.52],
          [0.16, -0.04],
        ],
      },
    ],
  },
  /** Five-petaled blossoms: middle and size. */
  blossom: {
    color: palette.sakura,
    heart: kami.kin,
    at: [
      [0.44, 0.27, 0.05],
      [0.0, 0.39, 0.028],
      [-0.47, 0.06, 0.036],
    ],
  },
} as const;
