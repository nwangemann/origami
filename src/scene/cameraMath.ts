// Pure camera arithmetic for the director: glides in spherical coordinates and how far a view is
// from where the step wants it.
import {
  CAMERA_MAX_ELEVATION_DEG,
  CAMERA_MIN_ELEVATION_DEG,
  RESET_VIEW_DEG,
  RESET_VIEW_FRACTION,
} from '../engine/constants.ts';
import type { CameraPose } from '../engine/motion/framing.ts';

const DEG = Math.PI / 180;

export const clonePose = (p: CameraPose): CameraPose => ({
  target: [p.target[0], p.target[1], p.target[2]],
  azimuth: p.azimuth,
  elevation: p.elevation,
  distance: p.distance,
});

/** Copies `src` into `dst`. */
export function copyPose(dst: CameraPose, src: CameraPose): void {
  dst.target[0] = src.target[0];
  dst.target[1] = src.target[1];
  dst.target[2] = src.target[2];
  dst.azimuth = src.azimuth;
  dst.elevation = src.elevation;
  dst.distance = src.distance;
}

/** Brings a pose's elevation within what the camera may have. */
export function clampElevation(p: CameraPose): void {
  p.elevation = Math.min(CAMERA_MAX_ELEVATION_DEG, Math.max(CAMERA_MIN_ELEVATION_DEG, p.elevation));
}

/** Shortest signed angle from a to b, degrees. */
const wrap = (a: number, b: number): number => ((((b - a) % 360) + 540) % 360) - 180;

/** Writes the pose a fraction `e` of the way from `a` to `b` into `out` (azimuth the short way). */
export function lerpPose(a: CameraPose, b: CameraPose, e: number, out: CameraPose): void {
  for (let i = 0; i < 3; i++) out.target[i] = a.target[i]! + (b.target[i]! - a.target[i]!) * e;
  out.azimuth = a.azimuth + wrap(a.azimuth, b.azimuth) * e;
  out.elevation = a.elevation + (b.elevation - a.elevation) * e;
  out.distance = a.distance + (b.distance - a.distance) * e;
}

const about = {
  a: [0, 0, 0] as [number, number, number],
  b: [0, 0, 0] as [number, number, number],
};

/**
 * Where the world's origin lies for a camera at `p`, written into `out`: across and up the
 * screen in tangent units, and how far it stands in front of the target (meters toward the eye).
 */
function originSeen(p: CameraPose, out: [number, number, number]): void {
  const az = p.azimuth * DEG;
  const el = p.elevation * DEG;
  const [x, y, z] = p.target;
  const front = -(
    x * Math.sin(az) * Math.cos(el) +
    y * Math.sin(el) +
    z * Math.cos(az) * Math.cos(el)
  );
  const depth = p.distance - front;
  out[0] = -(x * Math.cos(az) - z * Math.sin(az)) / depth;
  out[1] =
    (x * Math.sin(az) * Math.sin(el) - y * Math.cos(el) + z * Math.cos(az) * Math.sin(el)) / depth;
  out[2] = front;
}

/**
 * As `lerpPose`, but the world's origin (the middle of the folding stone's top) crosses the screen
 * in a straight line from where `a` shows it to where `b` does. A plain glide between two far-apart
 * views swings it off a narrow screen on the way, though both ends hold it. With `eAcross` and
 * `eUp` the origin goes its way across the screen and its way up it by shares of their own, so
 * its path there bends.
 */
export function lerpPoseAbout(
  a: CameraPose,
  b: CameraPose,
  e: number,
  out: CameraPose,
  eAcross: number = e,
  eUp: number = e,
): void {
  originSeen(a, about.a);
  originSeen(b, about.b);
  out.azimuth = a.azimuth + wrap(a.azimuth, b.azimuth) * e;
  out.elevation = a.elevation + (b.elevation - a.elevation) * e;
  out.distance = a.distance + (b.distance - a.distance) * e;
  const front = about.a[2] + (about.b[2] - about.a[2]) * e;
  const depth = out.distance - front;
  const across = (about.a[0] + (about.b[0] - about.a[0]) * eAcross) * depth;
  const upward = (about.a[1] + (about.b[1] - about.a[1]) * eUp) * depth;
  const az = out.azimuth * DEG;
  const el = out.elevation * DEG;
  // The target is the origin less its place in the camera's frame (right, up, back).
  out.target[0] = -(
    Math.cos(az) * across -
    Math.sin(az) * Math.sin(el) * upward +
    Math.sin(az) * Math.cos(el) * front
  );
  out.target[1] = -(Math.cos(el) * upward + Math.sin(el) * front);
  out.target[2] = -(
    -Math.sin(az) * across -
    Math.cos(az) * Math.sin(el) * upward +
    Math.cos(az) * Math.cos(el) * front
  );
}

/** Camera position (relative to the target) of a pose. */
export function offsetOf(p: CameraPose, out: [number, number, number]): void {
  const az = p.azimuth * DEG;
  const el = p.elevation * DEG;
  out[0] = p.distance * Math.sin(az) * Math.cos(el);
  out[1] = p.distance * Math.sin(el);
  out[2] = p.distance * Math.cos(az) * Math.cos(el);
}

/** The pose of a camera at `position` looking at `target`. */
export function poseFrom(
  position: readonly [number, number, number],
  target: readonly [number, number, number],
  out: CameraPose,
): void {
  const x = position[0] - target[0];
  const y = position[1] - target[1];
  const z = position[2] - target[2];
  const d = Math.hypot(x, y, z);
  out.target[0] = target[0];
  out.target[1] = target[1];
  out.target[2] = target[2];
  out.distance = d;
  out.elevation = Math.asin(Math.min(1, Math.max(-1, y / d))) / DEG;
  out.azimuth = Math.atan2(x, z) / DEG;
}

/** True when two poses differ by more than rounding. */
export function poseMoved(a: CameraPose, b: CameraPose): boolean {
  return (
    Math.abs(a.target[0] - b.target[0]) > 1e-5 ||
    Math.abs(a.target[1] - b.target[1]) > 1e-5 ||
    Math.abs(a.target[2] - b.target[2]) > 1e-5 ||
    Math.abs(a.distance - b.distance) > 1e-5 ||
    Math.abs(a.elevation - b.elevation) > 1e-3 ||
    Math.abs(wrap(a.azimuth, b.azimuth)) > 1e-3
  );
}

/** True when the view is more than RESET_VIEW_DEG or RESET_VIEW_FRACTION away from the goal. */
export function farFrom(cur: CameraPose, goal: CameraPose): boolean {
  const ca = Math.cos(cur.elevation * DEG);
  const cg = Math.cos(goal.elevation * DEG);
  const dir =
    Math.sin(cur.azimuth * DEG) * ca * Math.sin(goal.azimuth * DEG) * cg +
    Math.sin(cur.elevation * DEG) * Math.sin(goal.elevation * DEG) +
    Math.cos(cur.azimuth * DEG) * ca * Math.cos(goal.azimuth * DEG) * cg;
  const angle = Math.acos(Math.min(1, Math.max(-1, dir))) / DEG;
  const dist = Math.abs(cur.distance / goal.distance - 1);
  const shift =
    Math.hypot(
      cur.target[0] - goal.target[0],
      cur.target[1] - goal.target[1],
      cur.target[2] - goal.target[2],
    ) / goal.distance;
  return angle > RESET_VIEW_DEG || dist > RESET_VIEW_FRACTION || shift > RESET_VIEW_FRACTION;
}
