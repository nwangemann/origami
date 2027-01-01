// Camera framing data, pure: where the paper goes during a step, and the
// camera that fits it. The paper is posed with the real `poseAt` at sampled moments of the step's
// whole motion (so a lift or the turn-over arc counts), and every sampled corner is fitted. The page
// reads those corners from the bake (`framingSets.ts`) and poses nothing to find a camera.
import {
  CAMERA_AZIMUTH_DEG,
  CAMERA_ELEVATION_DEG,
  CAMERA_HIGH_ELEVATION_DEG,
  CAMERA_MARGIN,
  FIT_NEAR_GUARD,
  FIT_PASSES,
  FRAMING_SAMPLES,
  REST_GLIDE_BACK,
  REST_GLIDE_GAIN,
  REST_ZOOM_MAX,
  SHEET_METERS,
} from '../constants.ts';
import { facetOf } from '../state.ts';
import type { CameraView, Model, Step } from '../types.ts';
import { poseAt } from './pose.ts';
import type { PoseLayout } from './poseLayout.ts';

const DEG = Math.PI / 180;

/**
 * World points (meters, xyz triples) of the paper's corners over some span of the playhead: every
 * sampled corner, or, from the baked sets, every corner of their convex hull, which holds the
 * outermost ones of any view. A reduction to extreme points along fixed directions missed the corner
 * that is extreme along a camera's own screen-up and cut the top of the turn-over's arc.
 */
export interface FramingPoints {
  points: Float64Array;
  /** Axis-aligned bounds, for reading and for the lab. */
  min: [number, number, number];
  max: [number, number, number];
}

const layouts = new WeakMap<Model, PoseLayout>();

/**
 * A pose layout with one vertex per facet corner, and one per end of every line a facet is bent
 * along in any state: enough to bound the paper, since a wall that bows is flat strips between
 * those lines and reaches furthest at their ends.
 */
function cornerLayout(model: Model): PoseLayout {
  let l = layouts.get(model);
  if (l) return l;
  const facets = [...model.finalLeaves];
  const vertexStart = new Int32Array(facets.length);
  const vertexCount = new Int32Array(facets.length);
  const paper: number[] = [];
  const bends = model.states.flatMap((s) => s.bends ?? []);
  facets.forEach((id, i) => {
    const poly = facetOf(model.facets, id).poly;
    const ends = bends.filter((b) => b.facet === id).flatMap((b) => [b.a, b.b]);
    vertexStart[i] = paper.length / 2;
    vertexCount[i] = poly.length + ends.length;
    for (const [u, v] of poly) paper.push(u, v);
    for (const [u, v] of ends) paper.push(u, v);
  });
  l = {
    facets,
    vertexStart,
    vertexCount,
    paper: Float64Array.from(paper),
    sheetMeters: SHEET_METERS,
    baseMeters: 0,
  };
  layouts.set(model, l);
  return l;
}

/** Collects every corner of `poseAt` over the playheads in `ps`. */
function gather(model: Model, ps: readonly number[]): FramingPoints {
  const layout = cornerLayout(model);
  const out = new Float32Array(layout.paper.length * 1.5);
  const points = new Float64Array(out.length * ps.length);
  const min: [number, number, number] = [Infinity, Infinity, Infinity];
  const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  ps.forEach((p, i) => {
    poseAt(model, p, layout, out);
    points.set(out, i * out.length);
    for (let v = 0; v < out.length; v++) {
      const a = v % 3;
      if (out[v]! < min[a]!) min[a] = out[v]!;
      if (out[v]! > max[a]!) max[a] = out[v]!;
    }
  });
  return { points, min, max };
}

/** Per resting state and per step's whole motion, the corners that decide a camera's fit. */
export interface FramingSets {
  rest: readonly FramingPoints[];
  motion: readonly FramingPoints[];
}

const baked = new WeakMap<Model, FramingSets>();

/** Puts a model's baked sets in play: from then on nothing here poses its paper. */
export function setFramingSets(model: Model, sets: FramingSets): void {
  baked.set(model, sets);
}

/** The paper at rest in `model.states[k]`. */
export const restPoints = (model: Model, k: number): FramingPoints =>
  baked.get(model)?.rest[k] ?? gather(model, [k]);

/** The paper over the whole motion of step `j` (0-based), start and end included. */
export function motionPoints(model: Model, j: number): FramingPoints {
  const set = baked.get(model)?.motion[j];
  if (set) return set;
  const ps: number[] = [];
  for (let i = 0; i < FRAMING_SAMPLES; i++) ps.push(j + i / (FRAMING_SAMPLES - 1));
  return gather(model, ps);
}

const merge = (a: FramingPoints, b: FramingPoints): FramingPoints => ({
  points: Float64Array.from([...a.points, ...b.points]),
  min: [0, 1, 2].map((i) => Math.min(a.min[i]!, b.min[i]!)) as [number, number, number],
  max: [0, 1, 2].map((i) => Math.max(a.max[i]!, b.max[i]!)) as [number, number, number],
});

/** Loose points, as a set to fit. */
function pointsOf(points: Float64Array): FramingPoints {
  const min: [number, number, number] = [Infinity, Infinity, Infinity];
  const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  points.forEach((v, i) => {
    min[i % 3] = Math.min(min[i % 3]!, v);
    max[i % 3] = Math.max(max[i % 3]!, v);
  });
  return { points, min, max };
}

/**
 * Parts of the viewport that interface covers, as fractions of its height (top, bottom) and width
 * (left, right). The paper is fitted and centered in what is left, so a card or a panel never
 * hides it. All zero when nothing overlaps the scene.
 */
export interface FrameInset {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

export const NO_INSET: Readonly<FrameInset> = { top: 0, bottom: 0, left: 0, right: 0 };

/** The least share of the viewport the free area keeps, however large an inset is asked for. */
const MIN_FREE = 0.3;

/** A camera as the director keeps it: spherical about a target. Angles in degrees. */
export interface CameraPose {
  target: [number, number, number];
  azimuth: number;
  elevation: number;
  distance: number;
}

/** Unit vectors of a camera looking at its target: right, up and back (toward the camera). */
function basis(azimuth: number, elevation: number): [number[], number[], number[]] {
  const az = azimuth * DEG;
  const el = elevation * DEG;
  const back = [Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)];
  const right = [Math.cos(az), 0, -Math.sin(az)];
  const up = [
    back[1]! * right[2]! - back[2]! * right[1]!,
    back[2]! * right[0]! - back[0]! * right[2]!,
    back[0]! * right[1]! - back[1]! * right[0]!,
  ];
  // up = back × right
  return [right, up, back];
}

const dot = (a: readonly number[], x: number, y: number, z: number): number =>
  a[0]! * x + a[1]! * y + a[2]! * z;

/**
 * The camera that frames `pts` from `azimuth` / `elevation` with the camera's margin, fitting the
 * vertical and the horizontal field of view (`aspect` = width / height), so a portrait phone
 * frames the paper too. The paper is fitted and centered in the free rectangle that `inset` leaves,
 * as the real camera sees it: the free rectangle lies off the lens's axis, where a near point
 * moves further across the screen than a far one, so the fit is made on the points projected from
 * the camera itself, a few passes until they sit centered with the margin on every side. The
 * camera comes no closer than `minDistance`; the paper is centered all the same.
 */
export function fitView(
  pts: FramingPoints,
  azimuth: number,
  elevation: number,
  fovDeg: number,
  aspect: number,
  margin = CAMERA_MARGIN,
  inset: Readonly<FrameInset> = NO_INSET,
  minDistance = 0,
): CameraPose {
  // The screen in tangent units: the whole of it, then the free rectangle's half-size and center.
  const fullV = Math.tan((fovDeg * DEG) / 2);
  const fullH = fullV * aspect;
  const tanV = fullV * Math.max(MIN_FREE, 1 - inset.top - inset.bottom);
  const tanH = fullH * Math.max(MIN_FREE, 1 - inset.left - inset.right);
  const centerX = (inset.left - inset.right) * fullH;
  const centerY = (inset.bottom - inset.top) * fullV;
  const [right, up, back] = basis(azimuth, elevation);
  const p = pts.points;
  const target: [number, number, number] = [
    (pts.min[0] + pts.max[0]) / 2,
    (pts.min[1] + pts.max[1]) / 2,
    (pts.min[2] + pts.max[2]) / 2,
  ];
  // A first distance that holds every point on the lens's axis; the passes below correct it.
  let distance = 0;
  for (let i = 0; i < p.length; i += 3) {
    const dx = p[i]! - target[0];
    const dy = p[i + 1]! - target[1];
    const dz = p[i + 2]! - target[2];
    distance = Math.max(
      distance,
      dot(back, dx, dy, dz) + (Math.abs(dot(right, dx, dy, dz)) * (1 + margin)) / tanH,
      dot(back, dx, dy, dz) + (Math.abs(dot(up, dx, dy, dz)) * (1 + margin)) / tanV,
    );
  }
  for (let iter = 0; iter < FIT_PASSES; iter++) {
    // Where the points lie on screen from this camera, and how deep the outermost ones are.
    let x0 = Infinity;
    let x1 = -Infinity;
    let y0 = Infinity;
    let y1 = -Infinity;
    let dx0 = 1;
    let dx1 = 1;
    let dy0 = 1;
    let dy1 = 1;
    let zMax = -Infinity;
    for (let i = 0; i < p.length; i += 3) {
      const dx = p[i]! - target[0];
      const dy = p[i + 1]! - target[1];
      const dz = p[i + 2]! - target[2];
      const z = dot(back, dx, dy, dz);
      const depth = Math.max(distance - z, distance * 1e-3);
      const nx = dot(right, dx, dy, dz) / depth;
      const ny = dot(up, dx, dy, dz) / depth;
      if (z > zMax) zMax = z;
      if (nx < x0) [x0, dx0] = [nx, depth];
      if (nx > x1) [x1, dx1] = [nx, depth];
      if (ny < y0) [y0, dy0] = [ny, depth];
      if (ny > y1) [y1, dy1] = [ny, depth];
    }
    // Slide the camera so the two outermost points on each axis end up as far from the free
    // rectangle's center as each other (a slide of s moves a point at depth d by s / d).
    const sx = (x0 + x1 - 2 * centerX) / (1 / dx0 + 1 / dx1);
    const sy = (y0 + y1 - 2 * centerY) / (1 / dy0 + 1 / dy1);
    for (let a = 0; a < 3; a++) target[a] = target[a]! + right[a]! * sx + up[a]! * sy;
    // Step back or in so the wider of the two extents fills the free rectangle less the margin.
    const fill = Math.max(
      ((x1 - x0) / 2) * ((1 + margin) / tanH),
      ((y1 - y0) / 2) * ((1 + margin) / tanV),
    );
    distance = Math.max(distance * fill, zMax * (1 + FIT_NEAR_GUARD), minDistance);
  }
  return { target, azimuth, elevation, distance };
}

/**
 * A step's second view (the "Other angle" helper): its authored `altView`, or the high view, turned
 * `turnDeg` in azimuth from the step's own view (the default when it has none).
 */
export function altViewOf(step: Step, turnDeg: number): CameraView {
  if (step.altView) return step.altView;
  return {
    azimuth: (step.view?.azimuth ?? CAMERA_AZIMUTH_DEG) + turnDeg,
    elevation: CAMERA_HIGH_ELEVATION_DEG,
  };
}

/**
 * The camera for the playhead resting on step boundary `k`. k = 0 frames the sheet; k ≥ 1
 * frames the whole motion of step k − 1 (the step that ends there), so the camera is already in
 * place when it plays. A step that only turns the paper over keeps the camera where it is: its
 * view is the previous one grown just enough to hold the turn. `beside` is the points of the
 * step's arrows that lie beside the paper (`arrowsBeside`), which the view holds too.
 */
export function framingFor(
  model: Model,
  k: number,
  fovDeg: number,
  aspect: number,
  back = false,
  inset: Readonly<FrameInset> = NO_INSET,
  altTurnDeg: number | null = null,
  beside: Float64Array | null = null,
): CameraPose {
  const n = model.steps.length;
  const az = CAMERA_AZIMUTH_DEG;
  const el = CAMERA_ELEVATION_DEG;
  if (k <= 0 || n === 0) {
    const rest = restPoints(model, 0);
    const pts = back && n > 0 ? merge(rest, motionPoints(model, 0)) : rest;
    return fitView(pts, az, el, fovDeg, aspect, CAMERA_MARGIN, inset);
  }
  const j = Math.min(n, k) - 1;
  const step = model.steps[j]!;
  let pts = motionPoints(model, j);
  if (beside && beside.length > 0) pts = merge(pts, pointsOf(beside));
  // Arriving backwards the paper plays step k (0-based) in reverse: keep it in frame too.
  if (back && k < n) pts = merge(pts, motionPoints(model, k));
  const view = altTurnDeg === null ? step.view : altViewOf(step, altTurnDeg);
  if (view) {
    // An authored view fits from its own angles; its own target and distance win when given.
    const fit = fitView(pts, view.azimuth, view.elevation, fovDeg, aspect, CAMERA_MARGIN, inset);
    if (view.target) {
      fit.target = [view.target[0] * SHEET_METERS, fit.target[1], -view.target[1] * SHEET_METERS];
    }
    if (view.distance !== undefined) fit.distance = view.distance;
    return fit;
  }
  const turnOnly = step.phases.every(
    (ph) => ph.transition.kind === 'global' && ph.transition.motion === 'turnOver',
  );
  if (turnOnly) {
    pts = merge(j > 0 ? motionPoints(model, j - 1) : restPoints(model, 0), pts);
  }
  return fitView(pts, az, el, fovDeg, aspect, CAMERA_MARGIN, inset);
}

/**
 * The camera for the paper resting on step boundary `k` once its fold has settled: the step's
 * own angles, fitted to the resting paper alone, so a cup that was framed small to hold a
 * standing flap is shown at its own size, though never more than `REST_ZOOM_MAX` times closer than
 * the frames of the folds on either side of it. Null when the step keeps the camera still (a
 * turn-over) or there is nothing to settle (k = 0).
 */
export function restFramingFor(
  model: Model,
  k: number,
  fovDeg: number,
  aspect: number,
  inset: Readonly<FrameInset> = NO_INSET,
  altTurnDeg: number | null = null,
): CameraPose | null {
  const n = model.steps.length;
  if (k <= 0 || n === 0) return null;
  const step = model.steps[Math.min(n, k) - 1]!;
  const turnOnly = step.phases.every(
    (ph) => ph.transition.kind === 'global' && ph.transition.motion === 'turnOver',
  );
  const view = altTurnDeg === null ? step.view : altViewOf(step, altTurnDeg);
  if (turnOnly || view?.target || view?.distance !== undefined) return null;
  const az = view?.azimuth ?? CAMERA_AZIMUTH_DEG;
  const el = view?.elevation ?? CAMERA_ELEVATION_DEG;
  // Stay within `REST_ZOOM_MAX` of the frames of the fold just played and the fold that follows,
  // so the camera never pulls far back and far in again around one fold.
  let far = framingFor(model, k, fovDeg, aspect, false, inset, altTurnDeg).distance;
  if (k < n) {
    far = Math.max(
      far,
      framingFor(model, k + 1, fovDeg, aspect, false, inset, altTurnDeg).distance,
    );
  }
  const pts = restPoints(model, k);
  return fitView(pts, az, el, fovDeg, aspect, CAMERA_MARGIN, inset, far / REST_ZOOM_MAX);
}

/**
 * Whether the camera leaves a step's motion frame for its resting frame once the fold has rested:
 * when the resting frame is clearly closer, or when it lies further back, which it does only where
 * the fold that follows needs a frame more than `REST_ZOOM_MAX` times as wide.
 */
export function settlesOnto(rest: CameraPose | null, motion: CameraPose): rest is CameraPose {
  if (!rest) return false;
  return (
    rest.distance < motion.distance * REST_GLIDE_GAIN ||
    rest.distance > motion.distance * REST_GLIDE_BACK
  );
}
