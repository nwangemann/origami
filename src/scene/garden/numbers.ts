// The garden's numbers: the slab, the ground, the rocks, the tree, its petals and the sky.
import { palette } from '../../design/tokens.ts';

const DEG = Math.PI / 180;

/**
 * The slab: width (x), height (y), depth (z) in meters. Its top is world y = 0. Small, so
 * that the gravel shows round it from the teaching view: a 15 cm sheet turned corner-on reaches
 * 10.6 cm from the middle, and the flat of the top (inside the worked edge) reaches 11.7 cm.
 */
export const SLAB = {
  width: 0.32,
  height: 0.04,
  depth: 0.24,
  /** A honed face: a broad, faint shine toward the sun. */
  roughness: 0.6,
  metalness: 0,
  /** The four upright corners' radius, seen from above, meters, and the segments round each. */
  cornerRadius: 0.008,
  cornerSegments: 8,
  /**
   * The worked edge round the top: its radius, meters, and the segments across it. Dressed stone
   * keeps one of a few millimeters; a wide one is a smooth ramp of tone, which looks out of focus,
   * and a narrower one flickers along the far side from the low views.
   */
  edgeRadius: 0.003,
  edgeSegments: 4,
} as const;

/**
 * The raked gravel: a disc around the slab, its top at the slab's foot. Raked grooves run
 * in straight lines along x, and in rings around each rock's footprint. The grooves shade the
 * gravel through its normal (a soft cosine profile) and darken it a little in their troughs;
 * both fade out where a groove gets narrower than a few pixels, so the far gravel never shimmers.
 * The rake is kept quiet: from the teaching view a groove is some forty pixels wide, and a strong
 * one reads as stripes behind the paper. Away from the slab the whole surface (rake, grain and the
 * sun's shading) melts into the sky's color, so the ground ends in mist, not in a pattern.
 */
export const GRAVEL = {
  radius: 14,
  segments: 64,
  color: '#D8D5CC',
  roughness: 1,
  /**
   * The gravel takes the sky's fill through this tint: weaker and warm. Pale ground lit by a cool
   * sky alone shows every shadow on it as a light blue-gray band; through the tint the slab's
   * shade is a darker, warm gray, as shade on sand is.
   */
  fillTint: '#ECDBCB',
  /** Groove period, meters. */
  period: 0.03,
  /** Largest slope of a groove's side (rise over run); sets how strongly the light picks it out. */
  grooveSlope: 0.18,
  /** A trough is this much darker than a crest (0..1). */
  troughShade: 0.04,
  /** How sharp a crest is: 0 a plain wave, 1 a narrow ridge between wide troughs. */
  crest: 0.45,
  /** How far the lines have settled: 0 even, 1 gone in places, over patches this wide, meters. */
  worn: 0.15,
  wornCell: 0.16,
  /** Grooves fade out between these filter widths, in periods per pixel. */
  fadeFrom: 0.18,
  fadeTo: 0.45,
  /** The width, in periods, over which the rings raked round a rock meet the lines. */
  ringBlend: 1,
  /** The rake wanders sideways by up to this much, meters, over bends about `wanderCell` long. */
  wander: 0.0015,
  wanderCell: 0.09,
  /** From this fraction of the radius out, the gravel melts into the fog color at the rim. */
  rimFadeFrom: 0.55,
  /**
   * The mist: the gravel melts into the sky's color between these distances from the slab's
   * middle, meters, up to `mist` of the way (the rocks' shades stay, so a far rock still stands
   * on something).
   */
  mistFrom: 0.35,
  mistTo: 2.4,
  mist: 0.92,
  /**
   * The same mist by distance from the eye, meters: from far off (the landing's first, high view)
   * the ground round the slab is as pale as the rest, not a tan pool on pale ground.
   */
  mistViewFrom: 2.2,
  mistViewTo: 4.4,
  /**
   * The slab's shade on the gravel is painted, not read from the sun's shadow map (which holds
   * the paper alone): the outline of the slab's shadow, with the sun's light fading out across
   * this width at its edge, meters.
   */
  slabShadeSoft: 0.002,
  /** The soft darkening of the sand at the slab's foot: how dark, and how wide, meters. */
  footShade: 0.22,
  footWidth: 0.006,
} as const;

/** A point `distance` meters from the slab, `bearingDeg` from straight back (−z) toward +x. */
function behind(distance: number, bearingDeg: number): [number, number] {
  const b = bearingDeg * DEG;
  return [distance * Math.sin(b), -distance * Math.cos(b)];
}

/**
 * The rocks' places on the gravel (x, z) and footprint radii, meters. Three stand far off,
 * back-left at 2.2 m, back-right at 3.1 m and far back at 4.0 m: the classic odd grouping of one
 * tall upright stone (far back), one of middle height and one low. Two small ones lie just behind
 * the slab, a low stone and a pebble beside it: the teaching view is fitted to the paper and
 * reaches only 0.2 to 0.4 m behind the slab's middle, so nothing farther off is ever behind the
 * paper while a step is taught. Each has its own noise seed, plan stretch along its long axis
 * (`aspect`) and turn about the vertical (`yawDeg`); `height` is the top above the gravel, meters,
 * and `rings` the raked rings round its footprint.
 */
export const ROCKS = [
  { at: behind(2.2, -38), radius: 0.32, height: 0.36, aspect: 1.2, yawDeg: 25, seed: 11, rings: 6 },
  { at: behind(3.1, 32), radius: 0.26, height: 0.2, aspect: 1.3, yawDeg: -50, seed: 29, rings: 6 },
  { at: behind(4.0, -6), radius: 0.42, height: 0.72, aspect: 1.1, yawDeg: 70, seed: 47, rings: 6 },
  { at: [0.1, -0.2], radius: 0.036, height: 0.046, aspect: 1.35, yawDeg: 15, seed: 61, rings: 2 },
  { at: [0.18, -0.185], radius: 0.02, height: 0.022, aspect: 1.2, yawDeg: -40, seed: 83, rings: 0 },
] as const;

/**
 * The ground's sand: one small repeating tile, made in code, holds a pile of tiny grains (their
 * slope and tone) and a smooth noise for the clumps. It tones the raked ground (`GRAVEL`) and tilts
 * its normal a little, and the rocks' moss reads its grains for tips.
 */
export const SAND = {
  /** The tile's side in texels, and meters a texel: a grain is about three texels wide. */
  tileSize: 256,
  texel: 0.0002,
  /** The tile is drawn over the page's first frames, at most this long in each, ms. */
  frameBudgetMs: 4,
  /** Grains for each texel of the tile, and a grain's radius in texels, from and to. */
  grainsPerTexel: 0.385,
  grainRadius: [1.1, 2],
  /**
   * A grain's tone: most lie within `spread` of the mean, a few are dark or pale. The common
   * grains are kept close together, because a pixel that crosses many of them as the view turns
   * would flicker; the sparse ones carry the look of sand.
   */
  spread: 0.5,
  darkShare: 0.03,
  darkTone: -1.1,
  paleShare: 0.03,
  paleTone: 0.8,
  /** How much darker the low places between grains are. */
  hollow: 0.25,
  /** The slope that fills the tile's range. */
  slopeRange: 1.6,
  /**
   * The ground shows the grain as it is or a second reading of it, turned and a little larger, in
   * patches as wide as the rake's bends: they mix where the bends' noise is within `mix` of zero.
   */
  secondTurnDeg: 37,
  secondScale: 0.87,
  mix: 0.3,
  /** Keeps the grain at the low views, where a pixel covers far more ground in depth than across. */
  anisotropy: 8,
  /** A fixed seed, so the sand is the same on every load. */
  seed: 23,
  /** The grain's weight on tone, and the tilt of a grain's side. */
  tone: 0.19,
  tilt: 0.08,
  /**
   * Reads the grain this many mipmap levels softer than the picture could hold: grains near a
   * pixel in size would twinkle as the view moves. Nothing changes close up.
   */
  calm: 0.7,
  /**
   * Clumps: two sizes of smooth noise, texels a cell and weight; then meters a texel on the ground,
   * the turn of the reading, and its weight on tone.
   */
  clumps: [
    [32, 0.62],
    [16, 0.38],
  ],
  clumpTexel: 0.0005,
  clumpTurnDeg: 27,
  clumpTone: 0.04,
  /** The rake's fine scratches: how long for their width, weight on tone, and tilt. */
  scratchStretch: 14,
  scratchTone: 0.07,
  scratchTilt: 0.07,
  /** How far a warm pale grain and a cool dark one leave the sand's color, red and blue. */
  warmth: [0.12, -0.16],
} as const;

/**
 * The moss on the rocks: cushions, each a dome of its own that stands out of the stone, dark in the
 * hollows between them and pale at their crowns, with fine tips read from the sand's tile. The
 * domes are one formula for the outline (in the vertex shader), the normal and the tone. Sizes are
 * shares of a rock's footprint radius.
 */
export const MOSS = {
  /** The moss in its hollows, over most of it, and at its crowns. */
  deep: '#4F593C',
  mid: '#747F5A',
  tip: '#9CA57B',
  /** Two sizes of dome: the grid's cell, and how high a dome of each stands. */
  cells: [0.4, 0.22],
  heights: [0.064, 0.04],
  /**
   * A dome's radius in cells, from and to, and how far below another a dome still melts into it, of
   * its height. A dome must end within 0.75 of a cell, melt included, or it is cut at a cell's side.
   */
  domeRadius: [0.58, 0.7],
  melt: 0.14,
  /** The domes fade out where a cell nears this many cells a pixel, from and to. */
  fade: [0.2, 0.5],
  /** The moss's edge: how far lobes and cushions move it, and its least width. */
  lobe: 0.24,
  lobeRag: 0.3,
  cushionRag: 0.3,
  soft: 0.04,
  /** How far lobes and tips lift the moss toward its crown color, and the tilt of the tips. */
  lobeTone: 0.16,
  tipTone: 0.75,
  tipTilt: 0.2,
  /** How far the moss pales where it is seen along its face. */
  rim: 0.3,
  /** Footprint radii a texel of the sand's tile (a tip is three texels wide), and its `calm`. */
  tipTexel: 0.0075,
  calm: 0.4,
  /** Pale lichen on the bare stone: color, size of a spot, how rare (0..1), and how strong. */
  lichen: '#B4B3A4',
  lichenCell: 0.16,
  lichenFrom: 0.5,
  lichenAmount: 0.35,
  /** The tips' texture on the bare stone: weight on tone and tilt. */
  stoneTone: 0.35,
  stoneTilt: 0.3,
  /** How much darker the stone is where the moss begins, and over how much of the way. */
  footShade: 0.28,
  footWidth: 0.2,
} as const;

/**
 * The slab's granite: a pattern of crystals drawn once by the GPU into a repeating tile with
 * mipmaps and laid over the slab in one piece, down the sides too.
 */
export const GRANITE = {
  /** The stone's mean color. */
  color: '#95938F',
  /** The tile's side in texels on the high and the low tier. */
  tileSize: { high: 1024, low: 512 },
  /** The tile's side, meters, for its first and its second reading. */
  tiles: [0.128, 0.41],
  /** How strongly each reading changes the tone. */
  weights: [0.92, 0.09],
  /** What the color is multiplied by on glassy crystals, a little cool, and on milky ones, a little warm. */
  tints: { glassy: [0.97, 1, 1.045], milky: [1.015, 1, 0.975] },
  /** Share of the sky mirrored, over what a flat polished face would mirror. */
  sheen: 0.2,
  /** The worked edge's lighter tone. */
  edge: 0.3,
  /** The stone's fill light goes through this, as the gravel's does: its shade is a plain gray. */
  fill: '#EEEBE6',
  /** Light thrown up on the sides by the sunlit sand around, over the fill alone. */
  bounce: 0.3,
  /**
   * The crystals. `cells` is how many lie along the tile's side, so more are smaller; a share is a
   * part of all crystals, or of the cells that hold a flake; tones are over the stone's mean, and a
   * crystal's own lies between its two. The crystals that are neither milky nor glassy are gray.
   */
  crystals: {
    cells: 236,
    milky: { share: 0.4, tones: [1, 1.24] },
    glassy: { share: 0.3, tones: [0.8, 0.98] },
    gray: { tones: [0.9, 1.1] },
    /** How much darker a crystal is in its depth, a glassy one and any other. */
    depth: { glassy: 0.1, other: 0.03 },
    /** How much darker the fine seam between two crystals is. */
    seam: 0.05,
  },
  /** Larger crystals among the rest. */
  largeCrystals: {
    cells: 104,
    milky: { share: 0.13, tones: [1.1, 1.24] },
    glassy: { share: 0.09, tones: [0.84, 0.92] },
    seam: 0.05,
  },
  /** Fine unevenness over all of them: noise cells along the tile's side, and weight. */
  mottle: [
    { cells: 440, weight: 0.12 },
    { cells: 190, weight: 0.1 },
  ],
  /**
   * Black mica in two sizes of flake: its cells, a flake's half width in cells from the smallest to
   * the largest. `cover` is how much of the stone's own tone mica hides, and `smallCover` the small
   * flakes' part of that. A share of the cells holds a flake everywhere, and up to `crowdShare` more
   * where flakes crowd, in patches of `crowdCells` along the tile's side.
   */
  mica: {
    tone: 0.42,
    cover: 0.9,
    smallCover: 0.8,
    share: 0.1,
    crowdShare: 0.22,
    crowdCells: 14,
    large: { cells: 128, size: [0.1, 0.4] },
    small: { cells: 230, size: [0.1, 0.34] },
  },
  anisotropy: 8,
  /** Samples a texel along each axis when the tile is drawn. */
  samples: 2,
  /**
   * The tile is drawn after its shader has compiled off the main thread, in this many strips, one
   * a frame; until then the slab shows its plain color, and the pattern then fades in over
   * `fadeSeconds`.
   */
  strips: 8,
  fadeSeconds: 0.4,
} as const;

/**
 * Water on the slab while the landing's crane folds itself (`garden/wash.ts`): lengths in meters,
 * times in shares of the fold (0 the bare sheet, 1 the finished model).
 */
export const WASH = {
  /** Whether the landing's slab is washed at all: with false the stone is dry throughout. */
  on: true,
  /** The field: texels along x and z, and the ground they cover. */
  size: [64, 52],
  span: [0.4, 0.325],
  /**
   * The stone is dry nearer the middle than this (a sheet's corner reaches 0.106), and up to
   * `dryWander` farther out in places, in bays about half of 1 / `bayRate` wide.
   */
  dryRadius: 0.114,
  dryWander: 0.032,
  bayRate: 13,
  /** How fast the time rises outward from the dry middle, shares a meter. */
  rise: 70,
  /**
   * When the middle of a side and a corner are dry, and between which distances that blends: 1 is
   * the middle of a side, 1.41 a corner.
   */
  dryAt: [0.22, 0.86],
  corner: [0.85, 1.32],
  /** One end dries later than the other, and one side than the other: shares a meter. */
  lean: [0.5, -0.5],
  /** The damp's uneven border: how much sooner or later it dries, and its lobes' rate a meter. */
  lobes: 0.3,
  lobeRate: 24,
  /** All is dry from this share on. */
  gone: 0.93,
  /** The slowest the time changes along the stone, shares a meter, so no border grows too wide. */
  leastRate: 6,
  /** How far the crystals fray the damp's edge, and how wide its soft border is. */
  fray: 0.003,
  soft: 0.009,
  /**
   * The film of water starts this far inside the damp, up to `filmUneven` farther in places about
   * half of 1 / `poolRate` wide, behind a soft border of its own.
   */
  film: 0.012,
  filmUneven: 0.03,
  filmSoft: 0.011,
  poolRate: 26,
  /**
   * The slab leans a hair to the right, so water stands only right of here (it comes in between the
   * two), where the tree is mirrored. On the left it would mirror plain sky and read as a pale patch.
   */
  filmFrom: [0, 0.04],
  /** The film ends between these distances from the slab's edge. */
  lip: [0.004, 0.0065],
  /** Runs down the sides: unevenness, their rates across and down, and how much sooner they dry a
   * meter down. */
  runs: 0.35,
  runRates: [0.9, 0.12],
  runDown: 7,
  /** The stone's tone when damp, under water, and damp on its sides; how much richer in color. */
  damp: 0.5,
  under: 0.26,
  sideDamp: 0.72,
  rich: 1.5,
  crystals: 0.5,
  dampRough: 0.55,
  /** The water's skin: a slow swell and its rate a meter. */
  swell: 0.006,
  swellRate: 1.7,
  /**
   * The film's share of mirrored light: from straight above, how much more at the edge of sight,
   * and how fast it grows as one looks lower. Stronger than water's own, which is lost on pale stone.
   */
  shine: [0.05, 0.92, 2.4],
  /** The garden's brightness in the water, how much of its color it keeps, and damp stone's share. */
  mirror: 0.95,
  mirrorRich: 0.85,
  dampShine: 0.12,
  /** The sun's glint in the film, and how small it is. */
  glint: 2,
  glintSharp: 400,
  /**
   * The mirrored picture: its greatest width in pixels, its height in degrees, how much wider it is
   * than the view, where it looks from the slab's top and from how high above it, meters.
   */
  mirrorPx: 1024,
  mirrorFov: 34,
  mirrorTurnDeg: 26,
  mirrorAzimuthDeg: -18,
  mirrorElevationDeg: 13,
  mirrorEye: 0.002,
  /**
   * The water shows what stands this share as high as a level mirror would: the hanging sprays,
   * which the page shows too, and not the crown above the picture.
   */
  mirrorLow: 0.6,
  /**
   * The water shows the garden this much farther left than a true mirror: straight on, the trunk
   * fills the near corner of a narrow screen's slab and reads as a stain.
   */
  mirrorAsideDeg: 4,
} as const;

/**
 * How every rock is built: an icosahedron (`detail` + 1 segments per edge, so
 * 20 × (`detail` + 1)² triangles: 2 420 a rock) pushed out by fractal value noise (relative amplitude, base frequency over the unit sphere, octaves, gain), cut
 * by `cuts` seeded planes whose normals point no lower than `cutMinY` and sit `cutDepth` from the
 * center (the flat cleaved faces of real stone). The unit shape meets the gravel at `groundAt`
 * (its section within `groundBand` sets the footprint). Color: a gray lighter than `stone`, with a mottle of up to
 * `mottle`, and moss in two tones on caps (normal height from `capFrom` to `capTo`, broken up by
 * noise) and in a fringe up from the gravel, `footHeight` meters or `footShare` of the rock's
 * height, whichever is less.
 */
export const ROCK = {
  detail: 10,
  noiseAmplitude: 0.28,
  noiseFrequency: 1.4,
  octaves: 4,
  gain: 0.5,
  cuts: 4,
  cutMinY: 0.1,
  cutDepth: [0.7, 0.9],
  groundAt: -0.35,
  groundBand: 0.12,
  color: '#8B8780',
  mottle: 0.12,
  mottleFrequency: 9,
  roughness: 0.9,
  /** The stone's fine grain in the shader: noise cell, meters, and its weight. */
  grainCell: 0.01,
  grainWeight: 0.06,
  mossNoiseFrequency: 6,
  mossBreakup: 0.35,
  capFrom: 0.35,
  capTo: 0.7,
  footHeight: 0.08,
  footShare: 0.4,
  /**
   * Each rock's soft shade on the gravel: a disc darkening the gravel by up to `shade`, centered
   * `reach` × the rock's height away from the sun and reaching `spread` × its height beyond the
   * footprint. It grounds the rock where the sun's shadow map (the slab only) does not reach.
   */
  shade: 0.28,
  reach: 0.45,
  spread: 0.8,
} as const;

/**
 * The ground beyond: a low hedge ring at 12 m in two greens and a paler row far behind
 * them, like distant hills. Rows lie `offset` meters from the first, each a band of lumpy shrub
 * silhouettes `height` meters tall (± the row's `lump` by noise around the circle,
 * `lumpFrequency` over the unit circle), darker at the foot and lighter over the crown
 * (`profileTone`). The profile: from `sink` below the
 * gravel, bulging `bulge` inward at `bulgeAt` of the height, the crown `crownBack` behind the
 * foot, down to `backAt` of the height `depth` behind. The fog desaturates it into the sky.
 */
export const HEDGE = {
  radius: 12,
  segments: 256,
  seed: 5,
  rows: [
    { offset: 0, height: 0.5, lump: 0.3, color: '#8A9378' },
    { offset: 0.6, height: 0.8, lump: 0.3, color: '#77826A' },
    { offset: 4, height: 1.0, lump: 0.45, color: '#A3AA98' },
  ],
  /** Each row's color from foot to crown and down its back, × the row's own. */
  profileTone: [0.8, 0.96, 1.1, 0.9],
  lumpFrequency: 14,
  bulge: 0.2,
  bulgeAt: 0.5,
  crownBack: 0.3,
  depth: 0.8,
  backAt: 0.4,
  sink: 0.05,
  colorJitter: 0.12,
  roughness: 1,
} as const;

/**
 * The cherry tree, a weeping cherry back-right of the slab: a bowed trunk, three levels of
 * limbs and a last level of hanging twigs, each a tapered tube bent along its length, built once
 * on the CPU into one mesh. Level k (1..4) has `children[k − 1]` branches on each parent, set
 * from `attachFrom` of the way along it to its end, turned `spreadDeg` away from the parent's
 * direction (round it by the golden angle), then lifted by `rise` and bent down by `droop` × its
 * length at the tip. Lengths and radii are the parent's × `lengthScale` and `radiusScale`; a
 * branch narrows to `taper` of its start radius. `radial`/`rings` are the tube's segments around
 * and along. The last level hangs: each twig leaves its limb `weepOut` meters sideways, rising
 * `weepRise` × its fall over that shoulder, and comes straight down to a tip `weepTip` meters
 * above the gravel (never less than `weepMinFall` below its start). The low views see only the
 * lowest meter of anything that far off, so the hanging tips are what brings blossom into them.
 * The bark is furrowed along the trunk and the limbs, by its tone alone: about 2π × `furrows`
 * noise cells around, each `furrowLength` meters long, darkened by `furrowShade` in a furrow and
 * lightened by `furrowLift` between two; fainter on each level and gone at `furrowLevels`.
 * The whole tree sways ±`swayDeg` over `swayPeriodS` about its foot (not under reduced motion).
 */
export const TREE = {
  at: behind(7.5, 32),
  seed: 71,
  trunkLength: 1.5,
  trunkRadius: 0.14,
  trunkLeanDeg: 13,
  /** The way the trunk leans, degrees from +x toward +z: away from the title, as the landing sees it. */
  trunkLeanToDeg: 0,
  /** The trunk bows sideways by this share of its length at its middle. */
  trunkBend: 0.12,
  /** The trunk widens by this fraction at the ground, over this share of its length. */
  flare: 0.6,
  flareLength: 0.14,
  children: [3, 3, 2, 2],
  attachFrom: [0.8, 0.5, 0.4, 0.3],
  spreadDeg: [
    [52, 66],
    [26, 42],
    [24, 40],
    [50, 80],
  ],
  rise: [0, 0.1, 0.1, 0],
  droop: [0.08, 0.14, 0.2, 0],
  lengthScale: [
    [0.72, 0.9],
    [0.6, 0.72],
    [0.6, 0.72],
    [1, 1],
  ],
  weepTip: [0.3, 1.15],
  weepOut: [0.12, 0.4],
  weepRise: 0.06,
  weepMinFall: 0.5,
  /** A hanging twig's radius where it leaves its limb, meters; it narrows to `minRadius`. */
  weepRadius: 0.008,
  radiusScale: 0.62,
  taper: 0.6,
  minRadius: 0.005,
  /** Sideways bend of each branch at its middle, × its length. */
  bend: 0.08,
  radial: [9, 7, 6, 5, 3],
  rings: [8, 5, 4, 4, 7],
  color: '#6A5C54',
  colorJitter: 0.12,
  roughness: 0.9,
  furrows: 5.5,
  furrowLength: 0.3,
  furrowShade: 0.32,
  furrowLift: 0.12,
  furrowLevels: 2,
  swayDeg: 0.6,
  swayPeriodS: 9,
} as const;

/**
 * The blossom: clumps of small flowers in two pinks, always facing the camera. `crownShare`
 * of them cloud the crown: each within an ellipsoid of `crown.radius` (× `flatten` in height)
 * around a point `crown.along` of the way along a third-level limb, `crown.lift` above it. The
 * rest are strung down the hanging twigs, spaced along `strand.along` of each and closer together
 * toward its tip, in a narrow ellipsoid round it. A clump's radius is `size` (from, to; most are
 * near the small end), on a strand shrinking to `tipSize` of it at the tip. Shade runs from
 * `shadeLow` to 1 ± `shadeJitter`; `toneDeepShare` of the clumps take the deeper pink, fewer
 * toward a strand's tip.
 */
export const BLOSSOM = {
  count: 1800,
  countLow: 900,
  crownShare: 0.22,
  crown: { along: [0.1, 1], radius: 0.3, flatten: 0.55, lift: 0.08, size: [0.06, 0.13] },
  strand: { along: [0.12, 1], radius: 0.04, flatten: 1.5, size: [0.05, 0.1], tipSize: 0.6 },
  pale: palette.sakura,
  deep: '#E2AAB4',
  toneDeepShare: 0.3,
  shadeLow: 0.78,
  shadeJitter: 0.03,
} as const;

/**
 * The flowers of one blossom clump, in shares of the clump's radius. The first `least` are
 * always there and each clump draws up to `most`; they stand `ring` (from, to) from its middle, turned and strewn
 * by the clump's own seed, the last in front of the others near the middle. A flower is `radius`
 * (from, to) wide, has five petals parted by notches that reach in to `notch` of its radius, and
 * is seen at a slant that narrows it to `slant` at most. Its heart takes the drifting petals'
 * deeper pink (`PETALS.base`) by `heart`, out to `heartTo` of its radius; the flowers at the back
 * are darker by `depth`. The notches open as a flower's radius grows over `partedPx` pixels.
 */
export const FLOWER = {
  least: 4,
  most: 6,
  ring: [0.42, 0.64],
  radius: [0.32, 0.46],
  notch: 0.55,
  slant: 0.6,
  heart: 0.75,
  heartTo: 0.6,
  depth: 0.16,
  partedPx: [1, 3],
} as const;

/**
 * The drifting petals: `count` (low tier `countLow`) petals leave the blossom and drift on a
 * slow wind (direction `windDir`, `windSpeed` m/s), displaced by a curl-noise field (`curl*`:
 * amplitude in meters, frequency per meter, how fast the field flows per second), tumbling about
 * their own axis at `tumble` rad/s. Each runs a cycle of `period` seconds from its own phase:
 * fades in over `fadeInS` in the crown, drifts, and fades out over its last `fadeOutS` far off.
 * `landers` of them fall faster (`landFall` m/s), come to rest flat on the gravel, lie there and
 * fade out over `lieS` (so four or five lie on the gravel at a time); the others fall at most
 * `airFall` m/s and never reach the ground. Within `keepOutRadius` of the slab the field is pushed
 * smoothly outward, so no garden petal crosses the folding area.
 */
export const PETALS = {
  count: 220,
  countLow: 90,
  landers: 8,
  /** A petal's length and width, meters (× `sizeJitter`), and how much it cups. */
  length: 0.024,
  width: 0.018,
  cup: 0.003,
  sizeJitter: [0.8, 1.2],
  color: palette.sakura,
  /** The petal's base is this deeper pink. */
  base: '#D98E9C',
  windDir: [-1, 0, 0.45],
  windSpeed: [0.22, 0.38],
  curlAmplitude: 0.4,
  curlFrequency: 0.35,
  curlFlow: 0.05,
  tumble: [0.5, 1.6],
  period: [28, 40],
  fadeInS: 1.5,
  fadeOutS: 4,
  airFall: 0.04,
  /** A drifting petal keeps at least this height above the gravel, meters. */
  airFloor: 0.15,
  landFall: [0.18, 0.3],
  lieS: 20,
  /** Before landing the curl fades out and the petal turns flat over this long, s. */
  settleS: 2,
  /** Extra seconds a lander waits, hidden, before its next cycle: from, to. */
  restS: [2, 6],
  /** How far above the gravel a lying petal rests, meters. */
  groundLift: 0.004,
  keepOutRadius: 1.4,
} as const;

/**
 * The fallen petals: blossom on the ground, which is the only place the teaching view can
 * see any. They lie flat on the gravel and never move. `near` are placed by hand, (x, z) in
 * meters and a turn in degrees, in the strip of gravel the teaching view shows beyond the slab's
 * far edge and beside the two small stones. `drift` more are scattered round the slab from
 * `driftFrom` to `driftTo` meters, thinning with distance; `trail` lie down the wind from
 * the tree, `trailWidth` meters to either side; `carpet` lie under the tree, out
 * to `carpetRadius`. None lies on the slab, within `clear` of it or of a rock, or in the slab's
 * shade, taken `shadeReach` times as long for the paper's own shadow. A petal by the slab is
 * `size` × the drifting petal's (a real petal's 11 mm); far ones grow to `farSize` so that they
 * still read. Each tilts by up to `tilt` (slope) and is shaded `shade` (from, to).
 */
export const PETAL_FALL = {
  near: [
    [-0.02, -0.2, 20],
    [0.03, -0.215, 140],
    [0.046, -0.192, 250],
    [0.07, -0.25, 65],
    [0.12, -0.268, 310],
    [0.146, -0.228, 100],
    [0.215, -0.205, 200],
    [0.236, -0.212, 35],
    [0.28, -0.24, 170],
    [-0.085, -0.24, 290],
    [0.0, -0.31, 80],
    [0.2, -0.3, 230],
    [-0.15, -0.205, 120],
    [0.25, -0.15, 15],
  ],
  drift: 60,
  driftFrom: 0.22,
  driftTo: 1.6,
  trail: 110,
  trailWidth: 0.55,
  carpet: 320,
  carpetRadius: 2.3,
  clear: 0.012,
  shadeReach: 4,
  size: 0.45,
  farSize: 2.2,
  /** Distance from the slab, meters, by which a petal has grown to `farSize`. */
  farAt: 5,
  tilt: 0.22,
  shade: [0.86, 1],
} as const;

/**
 * The sky dome and fog. The dome is a sphere inside the camera's far plane, colored by the
 * height of the view direction: `sky-horizon` up to `horizonTo`, easing into `sky-top` by
 * `topFrom` (sines of the elevation). The fog is `sky-horizon`, linear from `fogNear` to `fogFar`
 * meters, so the garden recedes into the sky and the slab, half a meter from the camera, is clear.
 */
export const SKY = {
  radius: 40,
  widthSegments: 32,
  heightSegments: 16,
  top: palette.skyTop,
  horizon: palette.skyHorizon,
  horizonTo: 0.02,
  topFrom: 0.45,
  fogColor: palette.skyHorizon,
  fogNear: 6,
  fogFar: 22,
} as const;
