// The landing's three camera views for one screen shape, pure: the high view over the garden, the
// folding view and the end view, each fitted to the frame's aspect.
import {
  fitView,
  NO_INSET,
  type CameraPose,
  type FrameInset,
  type FramingPoints,
} from '../engine/motion/framing.ts';
import { smootherstep } from '../engine/motion/ease.ts';
import type { LandingMoment } from '../state/landing.ts';
import { copyPose, lerpPose, lerpPoseAbout } from './cameraMath.ts';
import type { NameLay } from '../state/sandName.ts';
import { FLOURISH, LANDING, MARK, SCROLL, scrollListPx } from '../design/pages.ts';
import { ROCKS, SLAB } from './garden/numbers.ts';

const DEG = Math.PI / 180;

/** The landing's views. */
export interface LandingViews {
  high: CameraPose;
  fold: CameraPose;
  /** Where the folding view has come to when the fold ends. */
  foldEnd: CameraPose;
  end: CameraPose;
  /** How far these are an upright phone's views (`tallShare`). */
  tall: number;
}

/** Where points lie on screen, as fractions of its width (from the left) and height (from the top). */
export interface ScreenSpan {
  left: number;
  right: number;
  top: number;
  bottom: number;
  /** Depths (meters from the camera) of the leftmost, rightmost, top and bottom points. */
  depth: { left: number; right: number; top: number; bottom: number };
}

/** The screen span of `points` (xyz triples, meters) seen from `pose`. */
export function screenSpan(
  points: ArrayLike<number>,
  pose: CameraPose,
  fovDeg: number,
  aspect: number,
): ScreenSpan {
  const az = pose.azimuth * DEG;
  const el = pose.elevation * DEG;
  const back = [Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)] as const;
  const right = [Math.cos(az), 0, -Math.sin(az)] as const;
  const up = [back[1] * right[2], back[2] * right[0] - back[0] * right[2], -back[1] * right[0]];
  const tanV = Math.tan((fovDeg * DEG) / 2);
  const tanH = tanV * aspect;
  const s: ScreenSpan = {
    left: Infinity,
    right: -Infinity,
    top: Infinity,
    bottom: -Infinity,
    depth: { left: 1, right: 1, top: 1, bottom: 1 },
  };
  for (let i = 0; i < points.length; i += 3) {
    const dx = points[i]! - pose.target[0];
    const dy = points[i + 1]! - pose.target[1];
    const dz = points[i + 2]! - pose.target[2];
    const z = back[0] * dx + back[1] * dy + back[2] * dz;
    const depth = Math.max(pose.distance - z, pose.distance * 1e-3);
    const x = ((right[0] * dx + right[2] * dz) / depth / tanH + 1) / 2;
    const y = (1 - (up[0]! * dx + up[1]! * dy + up[2]! * dz) / depth / tanV) / 2;
    if (x < s.left) [s.left, s.depth.left] = [x, depth];
    if (x > s.right) [s.right, s.depth.right] = [x, depth];
    if (y < s.top) [s.top, s.depth.top] = [y, depth];
    if (y > s.bottom) [s.bottom, s.depth.bottom] = [y, depth];
  }
  return s;
}

/** The folding stone's eight corners and nothing else, as framing points. */
function slabPoints(): Float64Array {
  const out: number[] = [];
  for (const x of [-SLAB.width / 2, SLAB.width / 2]) {
    for (const y of [-SLAB.height, 0]) {
      for (const z of [-SLAB.depth / 2, SLAB.depth / 2]) out.push(x, y, z);
    }
  }
  return Float64Array.from(out);
}

const STONE = slabPoints();

const STONE_FRAME: FramingPoints = {
  points: STONE,
  min: [-SLAB.width / 2, -SLAB.height, -SLAB.depth / 2],
  max: [SLAB.width / 2, 0, SLAB.depth / 2],
};

/**
 * `pose` slid sideways and up or down, never turned or moved in or out, by the least that brings
 * `points` inside the free rectangle that `inset` leaves, `edge` of the screen's width clear of
 * its left and right sides. Points wider than the free rectangle are centered in it. A wide screen that holds
 * them already keeps the pose as it is. With `upOnly` the pose slides up or down alone.
 */
export function slidInto(
  pose: CameraPose,
  points: ArrayLike<number>,
  fovDeg: number,
  aspect: number,
  inset: Readonly<FrameInset>,
  edge: number,
  upOnly = false,
): CameraPose {
  const az = pose.azimuth * DEG;
  const el = pose.elevation * DEG;
  const back = [Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)] as const;
  const right = [Math.cos(az), 0, -Math.sin(az)] as const;
  const up = [back[1] * right[2], back[2] * right[0] - back[0] * right[2], -back[1] * right[0]];
  const tanV = Math.tan((fovDeg * DEG) / 2);
  const tanH = tanV * aspect;
  const out: CameraPose = { ...pose, target: [pose.target[0], pose.target[1], pose.target[2]] };
  const lo = { x: inset.left + edge, y: inset.top };
  const hi = { x: 1 - inset.right - edge, y: 1 - inset.bottom };
  // A slide of s meters moves a point at depth d by s / d in tangent units: two passes settle it.
  for (let pass = 0; pass < LANDING.highSlidePasses; pass++) {
    const s = screenSpan(points, out, fovDeg, aspect);
    // How far the points must move on screen (fractions; right and down positive).
    let mx = 0;
    let my = 0;
    if (s.right - s.left > hi.x - lo.x) mx = (lo.x + hi.x - s.left - s.right) / 2;
    else if (s.left < lo.x) mx = lo.x - s.left;
    else if (s.right > hi.x) mx = hi.x - s.right;
    if (s.bottom - s.top > hi.y - lo.y) my = (lo.y + hi.y - s.top - s.bottom) / 2;
    else if (s.top < lo.y) my = lo.y - s.top;
    else if (s.bottom > hi.y) my = hi.y - s.bottom;
    if (upOnly) mx = 0;
    if (mx === 0 && my === 0) break;
    // Points move right on screen when the camera slides left, and down when it slides up.
    const dH = mx > 0 ? s.depth.left : s.depth.right;
    const dV = my > 0 ? s.depth.top : s.depth.bottom;
    const sx = -mx * 2 * tanH * dH;
    const sy = my * 2 * tanV * dV;
    for (let a = 0; a < 3; a++) out.target[a] = out.target[a]! + right[a]! * sx + up[a]! * sy;
  }
  return out;
}

/**
 * A view fitted to `pts` from `azimuth` / `elevation` between the air at the top and the sheet's band. On a
 * roomy screen the paper keeps `margin` round it and `skyFrac` of the height free above it. Where
 * that would leave the paper narrower than `minWidth` of the screen's width (a short, wide screen,
 * whose bands take half the height), the sky share and the margin give way together, as far as
 * `tightMargin` and no sky share, until the paper is that wide. It stops earlier where the camera
 * would come so close that `reach` (everywhere the paper goes while this view is held) rises into
 * the air kept at the top, or that the folding stone meets a side of the screen, also once the view has
 * turned `turnDeg`. On a narrow screen, where the stone would be cut at the sides even so, the
 * margin grows instead until the stone is whole. `stoneEdge` is how far inside a side of the
 * screen the stone must stay, as a share of the width; below zero it may pass the side by that.
 */
function fitWide(
  pts: FramingPoints,
  reach: ArrayLike<number>,
  azimuth: number,
  elevation: number,
  turnDeg: number,
  fovDeg: number,
  aspect: number,
  bands: Readonly<FrameInset>,
  margin: number,
  minWidth: number,
  stoneEdge: number = LANDING.stoneEdgeFrac,
): CameraPose {
  const turns = [0, turnDeg];
  const top = (p: CameraPose): number =>
    Math.min(
      ...turns.map(
        (turn) => screenSpan(reach, { ...p, azimuth: p.azimuth + turn }, fovDeg, aspect).top,
      ),
    );
  // t from 0 to 1 gives way toward the tight fit; t below 0 widens the margin, up to twice at -1.
  const at = (t: number): CameraPose => raised(fit(t));
  // The view lifted so the stone's near edge is not cut by the bottom of the screen, as far as
  // the paper's reach stays under the air kept at the top.
  const raised = (p: CameraPose): CameraPose => {
    const over = screenSpan(STONE, p, fovDeg, aspect).bottom - 1;
    const room = top(p) - bands.top;
    if (over <= 0 || room <= 0) return p;
    return slidInto(
      p,
      STONE,
      fovDeg,
      aspect,
      { ...NO_INSET, bottom: Math.min(over, room) - over },
      0,
      true,
    );
  };
  const fit = (t: number): CameraPose =>
    fitView(
      pts,
      azimuth,
      elevation,
      fovDeg,
      aspect,
      t < 0 ? margin * (1 - t) : margin + (LANDING.tightMargin - margin) * t,
      { ...bands, top: bands.top + LANDING.foldSkyFrac * (1 - Math.max(0, t)) },
    );
  const wide = (p: CameraPose): boolean => {
    const s = screenSpan(pts.points, p, fovDeg, aspect);
    return s.right - s.left >= minWidth;
  };
  const inside = (p: CameraPose): boolean =>
    turns.every((turn) => {
      const stone = screenSpan(STONE, { ...p, azimuth: p.azimuth + turn }, fovDeg, aspect);
      return stone.left >= stoneEdge && stone.right <= 1 - stoneEdge;
    });
  const clear = (p: CameraPose): boolean => inside(p) && top(p) >= bands.top - 1e-6;
  const loose = at(0);
  if (!inside(loose)) {
    // A narrow screen: the stone is wider than the frame. Step back, by up to twice the margin.
    let lo = 0;
    let hi = 1;
    let best = at(-1);
    if (!inside(best)) return best;
    for (let i = 0; i < LANDING.givePasses; i++) {
      const mid = (lo + hi) / 2;
      const pose = at(-mid);
      if (inside(pose)) [hi, best] = [mid, pose];
      else lo = mid;
    }
    return best;
  }
  if (wide(loose) || !clear(loose)) return loose;
  const tight = at(1);
  if (!wide(tight) && clear(tight)) return tight;
  // Between the two the paper grows steadily: halve toward the first view that is wide enough,
  // or the last that is clear, whichever comes first.
  let lo = 0;
  let hi = 1;
  let under = loose;
  let over: CameraPose | null = null;
  for (let i = 0; i < LANDING.givePasses; i++) {
    const mid = (lo + hi) / 2;
    const pose = at(mid);
    if (!clear(pose)) hi = mid;
    else if (wide(pose)) [hi, over] = [mid, pose];
    else [lo, under] = [mid, pose];
  }
  return over ?? under;
}

/**
 * How far a screen is an upright phone's, 0 to 1: nothing from `tallFromAspect` up, so a
 * desktop, a tablet and a phone on its side keep every number of theirs; all from
 * `tallFullAspect` down.
 */
export function tallShare(aspect: number): number {
  const t = (LANDING.tallFromAspect - aspect) / (LANDING.tallFromAspect - LANDING.tallFullAspect);
  return Math.min(1, Math.max(0, t));
}

/** The height of the sheet's band at the foot of a screen `widthPx` wide, px. */
export const sheetBandPx = (widthPx: number): number =>
  widthPx < LANDING.columnBelowPx ? LANDING.insetBottomColumnPx : LANDING.insetBottomPx;

const mix = (a: number, b: number, t: number): number => a + (b - a) * t;

/**
 * The landing's views for a screen `aspect` wide (width / height) and `heightPx` high: `states`
 * is every state of the model at rest, `finished` its last one, and `reach` every point (xyz
 * triples) the paper passes through as it folds.
 */
export function landingViews(
  states: FramingPoints,
  finished: FramingPoints,
  reach: ArrayLike<number>,
  fovDeg: number,
  aspect: number,
  heightPx: number,
): LandingViews {
  const h = Math.max(1, heightPx);
  const sheet = sheetBandPx(Math.round(aspect * h));
  const bands = {
    top: LANDING.insetTopPx / h,
    bottom: sheet / h,
    left: 0,
    right: 0,
  };
  // An upright phone: the crane comes closer and the stone runs out of the sides, and the view
  // turns a little.
  const tall = tallShare(aspect);
  const high: CameraPose = {
    target: [LANDING.highTarget[0], LANDING.highTarget[1], LANDING.highTarget[2]],
    azimuth: LANDING.highAzimuthDeg,
    elevation: LANDING.highElevationDeg,
    distance: LANDING.highDistance,
  };
  const views = {
    high: slidInto(
      high,
      STONE,
      fovDeg,
      aspect,
      { ...bands, bottom: bands.bottom + LANDING.highStoneClearPx / h },
      LANDING.highEdgeFrac,
    ),
    fold: fitWide(
      states,
      reach,
      LANDING.foldAzimuthDeg,
      LANDING.foldElevationDeg,
      LANDING.orbitDeg,
      fovDeg,
      aspect,
      bands,
      LANDING.foldMargin,
      LANDING.foldMinWidthFrac,
    ),
  };
  const end = fitWide(
    finished,
    finished.points,
    mix(LANDING.endAzimuthDeg, LANDING.endAzimuthTallDeg, tall),
    LANDING.endElevationDeg,
    0,
    fovDeg,
    aspect,
    bands,
    mix(LANDING.endMargin, LANDING.endMarginTall, tall),
    LANDING.endMinWidthFrac,
    mix(LANDING.stoneEdgeFrac, LANDING.endStoneEdgeTallFrac, tall),
  );
  const foldEnd: CameraPose = {
    ...views.fold,
    target: [views.fold.target[0], views.fold.target[1], views.fold.target[2]],
    azimuth: views.fold.azimuth + LANDING.orbitDeg,
  };
  if (tall === 0) return { ...views, foldEnd, end, tall };
  // There the list of models opens over the bottom of the page: the crane rests above it, lifted
  // by the least that clears it.
  const listBands = {
    ...bands,
    top: mix(LANDING.insetTopPx, LANDING.insetTopTallPx, tall) / h,
    bottom: mix(sheet, LANDING.insetBottomTallPx, tall) / h,
  };
  const wide: LandingViews = {
    ...views,
    foldEnd,
    end: slidInto(end, finished.points, fovDeg, aspect, listBands, 0, true),
    tall,
  };
  // An upright phone's own views, the scroll's, take over as the screen narrows.
  const scroll = scrollViews(finished, fovDeg, aspect, h);
  if (tall === 1) return scroll;
  for (const k of ['high', 'fold', 'foldEnd', 'end'] as const) {
    lerpPose(wide[k], scroll[k], tall, wide[k]);
  }
  return wide;
}

/**
 * The view `at` an elevation of `fromDeg`, or tilted down by the least that keeps the eye
 * `minHeight` above the sand. Lifting what stands on the ground clear of the words lowers the eye:
 * on a short screen it would come down to the sand, whose near edge then shows as a line, or
 * under it. The tilt is found by halving, so it changes smoothly with the screen's height.
 */
function aboveSand(
  at: (elevationDeg: number) => CameraPose,
  fromDeg: number,
  minHeight: number,
): CameraPose {
  const clear = (pose: CameraPose): boolean =>
    pose.target[1] + SLAB.height + pose.distance * Math.sin(pose.elevation * DEG) >= minHeight;
  const pose = at(fromDeg);
  if (clear(pose)) return pose;
  let lo = fromDeg;
  let hi = fromDeg + SCROLL.eyeTiltMaxDeg;
  for (let i = 0; i < SCROLL.eyeTiltPasses; i++) {
    const mid = (lo + hi) / 2;
    if (clear(at(mid))) hi = mid;
    else lo = mid;
  }
  return at(hi);
}

/** The scroll's views (`SCROLL`), for a screen `aspect` wide and `h` px high. */
function scrollViews(
  finished: FramingPoints,
  fovDeg: number,
  aspect: number,
  h: number,
): LandingViews {
  const list = scrollListPx(h);
  const words = SCROLL.wordsPx + list;
  const fitted = (
    pts: FramingPoints,
    v: {
      azimuthDeg: number;
      elevationDeg: number;
      margin: number;
      top: number;
      bottom: number;
      bottomPx: number;
      right?: number;
    },
  ): CameraPose => {
    const at = (elevationDeg: number): CameraPose =>
      slidInto(
        fitView(pts, v.azimuthDeg, elevationDeg, fovDeg, aspect, v.margin, {
          top: v.top,
          bottom: v.bottom + (v.bottomPx > 0 ? v.bottomPx + list : 0) / h,
          left: 0,
          right: v.right ?? 0,
        }),
        STONE,
        fovDeg,
        aspect,
        { ...NO_INSET, bottom: (words + SCROLL.stoneClearPx) / h },
        0,
        true,
      );
    return aboveSand(at, v.elevationDeg, SCROLL.eyeMinHeight);
  };
  const high = SCROLL.high;
  // A short screen leaves less of its height above the words than the first view was composed for.
  const free = Math.min(SCROLL.highFreeShare, 1 - words / h);
  const rock = ROCKS[SCROLL.highRock];
  const reach = rock.radius * rock.aspect;
  const foot: number[] = [];
  for (const dx of [-reach, reach]) {
    for (const dz of [-reach, reach]) foot.push(rock.at[0] + dx, 0, rock.at[1] + dz);
  }
  return {
    high: aboveSand(
      (elevationDeg) =>
        slidInto(
          {
            target: [high.target[0], high.target[1], high.target[2]],
            azimuth: high.azimuthDeg,
            elevation: elevationDeg,
            distance: (high.distance * SCROLL.highFreeShare) / free,
          },
          foot,
          fovDeg,
          aspect,
          { ...NO_INSET, bottom: (words + SCROLL.highRockClearPx) / h },
          0,
          true,
        ),
      high.elevationDeg,
      SCROLL.highEyeMinHeight,
    ),
    fold: fitted(STONE_FRAME, SCROLL.fold),
    foldEnd: fitted(finished, SCROLL.sunk),
    end: fitted(finished, SCROLL.end),
    tall: 1,
  };
}

/**
 * The descent `t` of the way through its time (0 to 1), written into `out`: from the first view
 * to the folding view. On a wide screen the stone crosses the screen in a straight line. On an
 * upright phone the words stand at the bottom, and the stone, which the first view leaves out at
 * the left, would rise through them: there it first climbs beside the screen, out of sight
 * (`SCROLL.descentUpBy`), and comes in from the left edge above the name
 * (`SCROLL.descentAcrossFrom`).
 */
export function descentPoseAt(v: LandingViews, t: number, out: CameraPose): void {
  const u = Math.min(1, Math.max(0, t));
  const e = smootherstep(u);
  const up = smootherstep(Math.min(1, u / SCROLL.descentUpBy));
  const across = smootherstep(
    Math.max(0, (u - SCROLL.descentAcrossFrom) / (1 - SCROLL.descentAcrossFrom)),
  );
  lerpPoseAbout(v.high, v.fold, e, out, mix(e, across, v.tall), mix(e, up, v.tall));
}

/**
 * The folding view `u` of the way through the fold (0 to 1), written into `out`. A wide screen's
 * view turns over the whole fold; an upright phone's stays high over the first folds, then sinks
 * and turns between `SCROLL.sinkFrom` and `sinkTo`.
 */
export function foldPoseAt(v: LandingViews, u: number, out: CameraPose): void {
  const turn = smootherstep(Math.min(1, Math.max(0, u)));
  if (v.tall === 0) {
    copyPose(out, v.fold);
    out.azimuth += LANDING.orbitDeg * turn;
    return;
  }
  const sink = smootherstep(
    Math.min(1, Math.max(0, (u - SCROLL.sinkFrom) / (SCROLL.sinkTo - SCROLL.sinkFrom))),
  );
  lerpPoseAbout(v.fold, v.foldEnd, mix(turn, sink, v.tall), out);
}

const glideFrom: CameraPose = { target: [0, 0, 0], azimuth: 0, elevation: 0, distance: 1 };

/** The sequence's view at a moment of it, written into `out`. */
export function landingPoseAt(v: LandingViews, at: LandingMoment, out: CameraPose): void {
  switch (at.phase) {
    case 'loading':
      copyPose(out, at.atRest ? v.end : v.high);
      break;
    case 'descent':
      descentPoseAt(v, (at.t - LANDING.descentHoldMs) / LANDING.descentMs, out);
      break;
    case 'fold':
      foldPoseAt(v, at.foldShare, out);
      break;
    case 'flourish':
      // From the folding view in the screen's present shape, so a phone turned now glides on.
      foldPoseAt(v, at.foldShare, glideFrom);
      lerpPose(glideFrom, v.end, smootherstep(Math.min(1, at.t / FLOURISH.durationMs)), out);
      break;
    case 'rest':
    case 'out':
      copyPose(out, v.end);
      break;
  }
}

/** The name in the sand of the first view, for a screen `aspect` wide (width / height). */
export function nameAtFirst(aspect: number): NameLay {
  const place = aspect < MARK.narrowBelow ? MARK.narrow : MARK;
  const [w, h] = MARK.size;
  return {
    at: place.at,
    yawDeg: place.yawDeg,
    size: [(w / MARK.emPx) * place.em, (h / MARK.emPx) * place.em * place.stretch],
    // From so high the sand is as good as evenly far.
    eye: 1e3,
    widen: 0,
  };
}

/** Points along the stone's edges, closer together than a word is wide. */
function stoneEdges(): Float64Array {
  const out: number[] = [];
  const pieces = 24;
  for (let i = 0; i < 8; i++) {
    for (const bit of [1, 2, 4]) {
      if (i & bit) continue;
      for (let k = 0; k <= pieces; k++) {
        for (let a = 0; a < 3; a++) {
          out.push(mix(STONE[i * 3 + a]!, STONE[(i | bit) * 3 + a]!, k / pieces));
        }
      }
    }
  }
  return Float64Array.from(out);
}

const STONE_EDGES = stoneEdges();

/**
 * The name in the sand beside the stone, seen from the end view `pose` (`MARK.rest`): as large as
 * the sand left of the stone allows. Null where there is too little of it.
 */
export function nameAtRest(pose: CameraPose, fovDeg: number, aspect: number): NameLay | null {
  const R = MARK.rest;
  const az = pose.azimuth * DEG;
  const el = pose.elevation * DEG;
  const tanV = Math.tan((fovDeg * DEG) / 2);
  const back = [Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)] as const;
  const right = [Math.cos(az), 0, -Math.sin(az)] as const;
  const up = [-Math.sin(az) * Math.sin(el), Math.cos(el), -Math.cos(az) * Math.sin(el)] as const;
  const eye = back.map((b, a) => pose.target[a]! + b * pose.distance);
  /** Where a place on the screen (shares of it) meets the sand, or null above the horizon. */
  const ground = (u: number, v: number): [number, number] | null => {
    const x = (2 * u - 1) * tanV * aspect;
    const y = (1 - 2 * v) * tanV;
    const d = back.map((b, a) => right[a]! * x + up[a]! * y - b);
    if (d[1]! >= -1e-4) return null;
    const t = (-SLAB.height - eye[1]!) / d[1]!;
    return [eye[0]! + d[0]! * t, eye[2]! + d[2]! * t];
  };
  const far = (p: [number, number]): number => Math.hypot(p[0] - eye[0]!, p[1] - eye[2]!);
  const horizon = (1 - Math.tan(el) / tanV) / 2;
  const stone: [number, number][] = [];
  for (let i = 0; i < STONE_EDGES.length; i += 3) {
    const s = screenSpan(STONE_EDGES.subarray(i, i + 3), pose, fovDeg, aspect);
    stone.push([s.left, s.top]);
  }
  for (let foot: number = R.foot; foot - R.top >= R.leastHeight; foot -= R.footStep) {
    // The width where the word's middle lies, and at its foot, the nearest and widest part.
    const width = ((foot - R.top) * R.width) / aspect;
    const middle = Math.sqrt((foot - horizon) * (R.top - horizon));
    const wide = width * ((foot - horizon) / middle) ** (1 - R.widen);
    const across = R.left + wide / 2;
    const clear = !stone.some(
      ([x, y]) => x < R.left + wide + R.clear && y > R.top && y < foot + R.clear,
    );
    if (!clear) continue;
    const a = ground(across, R.top);
    const b = ground(across, foot);
    if (!a || !b) return null;
    const [da, db] = [far(a), far(b)];
    // Even steps along the word are even shares of the distance: its middle is their mean.
    const d = Math.sqrt(da * db);
    const m: [number, number] = [
      eye[0]! + ((b[0] - eye[0]!) * d) / db,
      eye[2]! + ((b[1] - eye[2]!) * d) / db,
    ];
    const row = horizon + middle;
    const l = ground(across - width / 2, row);
    const r = ground(across + width / 2, row);
    if (!l || !r) return null;
    return {
      at: m,
      yawDeg: Math.atan2(b[0] - a[0], b[1] - a[1]) / DEG,
      size: [Math.hypot(r[0] - l[0], r[1] - l[1]), d * Math.log(da / db)],
      eye: d,
      widen: R.widen,
    };
  }
  return null;
}
