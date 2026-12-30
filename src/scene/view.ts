// The numbers of the view: the light, the quality tiers, drawing on demand and the camera.
import {
  CAMERA_AZIMUTH_DEG,
  CAMERA_ELEVATION_DEG,
  CAMERA_FOV_DEG,
  CAMERA_MARGIN,
  CAMERA_MAX_DISTANCE_FACTOR,
  CAMERA_MAX_ELEVATION_DEG,
  CAMERA_MIN_DISTANCE_FACTOR,
  CAMERA_MIN_ELEVATION_DEG,
  SHEET_METERS,
} from '../engine/constants.ts';
import { palette } from '../design/tokens.ts';
import { BLOSSOM, PETALS, SLAB } from './garden/numbers.ts';

const DEG = Math.PI / 180;

/**
 * The light: a warm sun and a cooler fill from the sky, drawn through the Neutral tone map. The
 * sun's share against the fill's (`sunIntensity` to `hemiIntensity`) is what the paper's shading
 * rests on: with less fill the shaded side of dark paper goes black, with more the folds flatten.
 */
export const LIGHTS = {
  hemiSky: '#dbe6f2',
  /**
   * The light thrown back up by the sunlit stone and gravel: pale and a little warm, so a side
   * turned from the sun keeps its color and white paper stays white there. It does not reach
   * anything that faces straight up, so the exposure does not depend on it.
   */
  hemiGround: '#e2d8c8',
  hemiIntensity: 1.5,
  /**
   * The light that the sunlit sand and the bright mist beyond it throw back at pale paper turned
   * from the sun, so that white reads as white there: its color, its strength on the scale of
   * `sunIntensity`, and its slope, how far below the horizon it comes from for each step along it.
   * It comes from the side away from the sun, wide and without a shadow of its own; the paper's
   * openness takes it from covered faces as it takes the sky's. Dark paper takes none: its shaded
   * side would come too close to its own shadow on the stone.
   */
  bounce: { color: '#f6f4ef', strength: 0.8, below: 0.9 },
  /**
   * The sun warms with the fold: a cool white on the bare sheet, a warm one on the finished
   * model, mixed by the playhead's share of the model's steps. The two are equally bright (the
   * warm one's intensity makes up what its color loses), so the exposure holds at both ends, and
   * the warm end is pale enough that white paper in the sun still reads as white.
   */
  sunColor: '#f1f2f4',
  sunIntensity: 2.4,
  sunColorWarm: '#ffecd2',
  sunIntensityWarm: 2.48,
  /**
   * The light follows the playhead's share with this time constant, ms, so a cut of the playhead
   * (a link to a step, a jump in the lab) is never a cut of the light.
   */
  sunFollowMs: 900,
  /**
   * The tone map's exposure: as high as leaves the fibers at full contrast on a white sheet
   * lying in the sun. Above it the tone map's shoulder flattens them.
   */
  exposure: 1.3,
  /** The sun sits back-left of the folder: negative x, negative z (the sheet's far side). */
  sunAzimuthDeg: 135,
  /** Low enough that the paper's shadow shows how high a flap stands. */
  sunElevationDeg: 35,
  sunDistance: 2,
  /**
   * The sun's shadow map covers the paper and nothing else, so its texels are small where the
   * shadow's edge is looked at from a hand's width away: 0.11 mm across and 0.13 mm up at this
   * size, where a map over the whole slab's surroundings had 1 mm and drew every edge in steps.
   * The slab casts nothing into it; the gravel paints the slab's shade itself (`GRAVEL`).
   */
  shadowMapSize: 2048,
  /**
   * What the map must hold, meters: the paper never leaves the upright cylinder over the flat
   * sheet's corners, one sheet side tall, and `shadowMargin` is kept around it. The reach is a
   * square's; for a longer sheet the map is asked to see wider (`sunReach.ts`).
   */
  shadowReach: SHEET_METERS * Math.SQRT1_2,
  shadowRise: SHEET_METERS,
  shadowMargin: 0.01,
  /**
   * How far behind the paper the shadow still falls, meters along the light: past the gravel at
   * the slab's foot, which the shadow of a sheet stood on its edge reaches 0.211 m behind.
   */
  shadowDepthBehind: 0.23,
  /**
   * The shadow's edge is averaged over a disc of this radius, in texels. At 1 the edge still
   * shows each texel as a tooth from the closest views; at 2 it is a clean soft line about a
   * quarter of a millimeter wide.
   */
  shadowRadius: 2,
  /**
   * Shadow-map offsets. Without them the paper shadowed itself in fine diagonal stripes
   * (shadow acne: the filter's disc is wider than the 0.07 mm between layers), which read as a
   * striped washi. The depth offset is in meters along the light: what a flat sheet's depth
   * changes by across the filter's disc under this sun, and a little more. The normal offset
   * stays 0.
   */
  shadowBiasMeters: 0.0006,
  shadowNormalBias: 0,
  /**
   * Paper that light only grazes (a wall that curves away from the sun) still shadowed itself in
   * scallops. The paper's own material looks its shadow up this far toward the sun's side of the
   * sheet, meters, fading to nothing as the sheet faces the sun; `shadowNormalBias` cannot, as it
   * pushes the sheet's underside deeper.
   */
  paperShadowOffset: 0.003,
  /**
   * The middle of the strip that closes a folded edge looks its shadow up this far toward the sun,
   * meters: past the few layers it closes, not past the shadow of a flap above.
   */
  seamShadowOffset: 0.0005,
} as const;

/** Antialiasing and device pixel ratio: capped at 2 (high tier). */
export const DPR_MAX = 2;

/**
 * The two quality tiers. A tier turns down only what the graphics processor pays for and the
 * fold does not need: the pixel ratio's cap, the drifting petals, the blossom clumps, the share of
 * the scattered fallen petals (the ones placed by hand in the teaching view all stay) and the
 * size of the sun's shadow map. The low tier keeps the paper's shadow, since the shadow is what
 * shows how high a flap stands: a quarter of the texels, averaged over a smaller disc so that
 * `LIGHTS.shadowBiasMeters` still covers a flat sheet's change of depth across it.
 */
export const TIERS = {
  high: {
    dprMax: DPR_MAX,
    petals: PETALS.count,
    blossom: BLOSSOM.count,
    fallenShare: 1,
    shadowMapSize: LIGHTS.shadowMapSize,
    shadowRadius: LIGHTS.shadowRadius,
  },
  low: {
    dprMax: 1.25,
    petals: PETALS.countLow,
    blossom: BLOSSOM.countLow,
    fallenShare: 0.5,
    shadowMapSize: 1024,
    shadowRadius: 1.5,
  },
} as const;

/**
 * Drawing on demand: the scene draws a frame only while something in it moves. After the last
 * thing has come to rest it draws for `settleMs` more, then stops. While nothing moves but the
 * garden's petals and tree, and they are in view, it draws every `gardenFrameMs` (asked for
 * `frameLeadMs` early, so the frame lands on that display refresh). A frame that follows a rest
 * longer than `idleGapMs` starts the clocks afresh instead of counting the rest as one step.
 * `viewMargin` is how far inside the petals' keep-out circle the view must stay, meters, for the
 * living garden to count as out of view.
 */
export const DRAW = {
  settleMs: 1000,
  gardenFrameMs: 1000 / 30,
  calmAfterMs: 20_000,
  calmFadeMs: 5000,
  wakeFadeMs: 3000,
  frameLeadMs: 12,
  idleGapMs: 100,
  viewMargin: 0.06,
} as const;

/** The clear color behind the sky dome (and the lab's contact-sheet cells, which have no dome). */
export const SCENE_BACKGROUND = palette.skyTop;

/** Radius of what the default view must frame: half the slab's top diagonal. */
const FRAME_RADIUS = Math.hypot(SLAB.width, SLAB.depth) / 2;

/** Distance that fits FRAME_RADIUS with the camera's margin at its field of view. */
export const CAMERA_DISTANCE =
  (FRAME_RADIUS * (1 + CAMERA_MARGIN)) / Math.sin((CAMERA_FOV_DEG / 2) * DEG);

export const CAMERA = {
  fov: CAMERA_FOV_DEG,
  /**
   * In mid-fold the director asks whether the drawn paper lies under the way back: it tries one
   * vertex in this many, since the mesh is far finer than the link.
   */
  cornerStride: 3,
  /**
   * Under a drag of the steps line the eye sets out for a step's frame when the paper is
   * `dragAhead` of a step short of it, and belongs there `dragLead` of a step later; it eases to
   * the place the playhead gives it on a critically damped spring whose time constant is
   * `dragEaseMs`. A drag that sets out from a resting view starts the eye `dragAheadRest` of a
   * step ahead instead, so that the view does not hurry off under a finger that has barely moved.
   * Should the paper still pass the edge, the eye's way is searched for the place that holds it,
   * to within `keepUpStep` of the way.
   */
  dragAhead: 0.25,
  dragAheadRest: 0.12,
  dragLead: 0.6,
  dragEaseMs: 70,
  /**
   * The play between the playhead and what leads the eye under a drag, as a share of the whole
   * steps line (a hand trembles by pixels of the line, not by steps), against a tremble.
   */
  dragPlay: 0.0045,
  keepUpStep: 0.002,
  /**
   * The near distance, meters, wherever the eye has room for it; closer to the slab, the paper or
   * a rock it shrinks with the room (`cameraClearance.ts`), down to `nearMin`, and is set anew
   * only when it has changed by `nearStep`. The visitor's eye keeps high enough over the slab's
   * top that even `nearMin` cuts neither the slab nor a rock within `eyeFloorWithin` meters of
   * the slab's middle.
   */
  near: 0.05,
  nearMin: 0.005,
  nearStep: 1e-6,
  eyeFloorWithin: 0.5,
  far: 60,
  distance: CAMERA_DISTANCE,
  minDistance: CAMERA_DISTANCE * CAMERA_MIN_DISTANCE_FACTOR,
  maxDistance: CAMERA_DISTANCE * CAMERA_MAX_DISTANCE_FACTOR,
  /** camera-controls polar angle is measured from straight up. */
  minPolarAngle: (90 - CAMERA_MAX_ELEVATION_DEG) * DEG,
  maxPolarAngle: (90 - CAMERA_MIN_ELEVATION_DEG) * DEG,
} as const;

/** Spherical to world offset from the target; azimuth 0 looks from the folder's side (+z). */
export function orbitOffset(
  azimuthDeg: number,
  elevationDeg: number,
  distance: number,
): [number, number, number] {
  const az = azimuthDeg * DEG;
  const el = elevationDeg * DEG;
  return [
    distance * Math.sin(az) * Math.cos(el),
    distance * Math.sin(el),
    distance * Math.cos(az) * Math.cos(el),
  ];
}

export const DEFAULT_CAMERA_OFFSET = orbitOffset(
  CAMERA_AZIMUTH_DEG,
  CAMERA_ELEVATION_DEG,
  CAMERA_DISTANCE,
);

/** Sun position relative to the target. */
export const SUN_OFFSET: [number, number, number] = (() => {
  const az = LIGHTS.sunAzimuthDeg * DEG;
  const el = LIGHTS.sunElevationDeg * DEG;
  const d = LIGHTS.sunDistance;
  return [-d * Math.sin(az) * Math.cos(el), d * Math.sin(el), d * Math.cos(az) * Math.cos(el)];
})();

/**
 * The sun's shadow camera, fitted to the paper's cylinder (`reach` meters round, `shadowRise` tall)
 * as the sun sees it: left and right, bottom and top about the line from the sun to the middle of
 * the slab's top, and the near and far distances from the sun. `bias` is `shadowBiasMeters` as a
 * share of the depth range, which is what three.js takes.
 */
export const sunShadow = (r: number) => {
  const el = LIGHTS.sunElevationDeg * DEG;
  const m = LIGHTS.shadowMargin;
  const near = LIGHTS.sunDistance - r * Math.cos(el) - LIGHTS.shadowRise * Math.sin(el) - m;
  const far = LIGHTS.sunDistance + r * Math.cos(el) + LIGHTS.shadowDepthBehind;
  return {
    left: -r - m,
    right: r + m,
    bottom: -r * Math.sin(el) - m,
    top: r * Math.sin(el) + LIGHTS.shadowRise * Math.cos(el) + m,
    near,
    far,
    bias: -LIGHTS.shadowBiasMeters / (far - near),
  };
};

/** The shadow camera for a square sheet, the paper of most models. */
export const SUN_SHADOW = sunShadow(LIGHTS.shadowReach);
