// The fold arrow's head: a flat arrowhead turned to face the eye. A solid head is seen nearly
// end-on wherever the path runs along the view, and then reads as a disc; a flat one that keeps
// its outline and only turns on screen reads as an arrowhead from any side. Pure three.js math.
import {
  Matrix4,
  Shape,
  ShapeGeometry,
  Vector2,
  Vector3,
  type CatmullRomCurve3,
  type Object3D,
} from 'three';
import { PREVIEW } from './numbers.ts';

/** The head's sizes, in the scene's units. */
export interface HeadSize {
  length: number;
  /** Half the width of a full head's base. */
  radius: number;
  /** The shaft's radius: a half head keeps one straight side, flush with the shaft's. */
  shaft: number;
}

/**
 * The outline, counter-clockwise, its base on the origin and its tip up: a full head (valley, turn-over)
 * is a whole arrowhead, a half head (mountain) only the barb to the right of travel.
 */
function outline(kind: 'full' | 'half', s: HeadSize): Vector2[] {
  const left = kind === 'full' ? -s.radius : -s.shaft;
  const tip = kind === 'full' ? 0 : -s.shaft;
  return [new Vector2(tip, s.length), new Vector2(left, 0), new Vector2(s.radius, 0)];
}

/** A convex counter-clockwise outline grown by `by` on every side, its corners rounded. */
function grow(points: readonly Vector2[], by: number): Vector2[] {
  const n = points.length;
  // The direction square to the side that starts at corner `i`, pointing out.
  const outward = (i: number): number => {
    const p = points[i % n]!;
    const q = points[(i + 1) % n]!;
    return Math.atan2(p.x - q.x, q.y - p.y);
  };
  return points.flatMap((p, i) => {
    const from = outward(i + n - 1);
    const turn = (outward(i) - from + 2 * Math.PI) % (2 * Math.PI);
    return Array.from({ length: PREVIEW.haloCornerSegments + 1 }, (_, k) => {
      const a = from + (turn * k) / PREVIEW.haloCornerSegments;
      return new Vector2(p.x + Math.cos(a) * by, p.y + Math.sin(a) * by);
    });
  });
}

/**
 * The head's geometry in its own plane, `halo` wider all round (0 for the ink): the outline and a
 * disc as wide as the shaft on its base, which rounds the elbow while the head turns on the shaft.
 */
export function makeHead(kind: 'full' | 'half', size: HeadSize, halo: number): ShapeGeometry {
  const points = outline(kind, size);
  const elbow = new Shape().absarc(0, 0, size.shaft + halo, 0, 2 * Math.PI, false);
  return new ShapeGeometry([new Shape(halo > 0 ? grow(points, halo) : points), elbow]);
}

const base = new Vector3();
const from = new Vector3();
const axis = new Vector3();
const toEye = new Vector3();
const sight = new Vector3();
const across = new Vector3();
const up = new Vector3();
const right = new Vector3();
const basis = new Matrix4();

/** Two directions square to the line of sight `s` and to one another: `r` across it, `u` up it. */
function squareTo(s: Vector3, reference: Vector3, r: Vector3, u: Vector3): void {
  r.crossVectors(reference, s).normalize();
  u.crossVectors(s, r);
}

/** An arrow's path, and how much of it is drawn (0..1) at a moment of the hold, ms. */
export interface HeadPath {
  curve: CatmullRomCurve3;
  drawn: (ms: number) => number;
}

/**
 * The way the path goes on screen where the head is at `ms`, as an angle round the line of sight, or null where it runs exactly along the view.
 */
function headingAt(path: HeadPath, ms: number, length: number, eye: Vector3): number | null {
  const total = path.curve.getLength();
  // At least a little way along, so the head has a direction from its first moment.
  const at = Math.max(path.drawn(ms) * total, length * 0.01);
  path.curve.getPointAt(Math.max(0, at - length) / total, from);
  path.curve.getPointAt(Math.min(1, at / total), axis);
  axis.sub(from);
  sight.subVectors(eye, from).normalize();
  squareTo(sight, up, right, across);
  const x = axis.dot(right);
  const y = axis.dot(across);
  return x * x + y * y > 1e-12 ? Math.atan2(y, x) : null;
}

/** The mean of the path's headings about `ms`, followed round so that a turn has one direction. */
function meanHeading(path: HeadPath, ms: number, length: number, eye: Vector3): number | null {
  const steps = Math.round(PREVIEW.headTurnMs / PREVIEW.headTurnStepMs);
  let last: number | null = null;
  let sum = 0;
  let n = 0;
  for (let i = 0; i <= steps; i++) {
    const h = headingAt(path, ms + (i - steps / 2) * PREVIEW.headTurnStepMs, length, eye);
    if (h === null) continue;
    last = last === null ? h : last + Math.atan2(Math.sin(h - last), Math.cos(h - last));
    sum += last;
    n++;
  }
  return n > 0 ? sum / n : null;
}

/**
 * Draws the head at `ms` into the hold: its base sits on the end of the shaft, one head's length
 * back along the path, and it faces `eye` (in the mesh's parent's space), pointing the way the
 * path goes on from there on screen, evened out over `PREVIEW.headTurnMs`. Until the path is that
 * long the head is as long as the path, so it grows out of the arrow's tail.
 */
export function placeHead(
  mesh: Object3D,
  path: HeadPath,
  ms: number,
  length: number,
  eye: Vector3,
): void {
  const total = path.curve.getLength();
  const at = path.drawn(ms) * total;
  path.curve.getPointAt(Math.max(0, at - length) / total, base);
  toEye.subVectors(eye, base);
  const distance = toEye.length();
  toEye.divideScalar(distance);
  // Every direction is read against one frame, taken from the line of sight to the head.
  axis.set(Math.abs(toEye.x) < 0.5 ? 1 : 0, 0, Math.abs(toEye.x) < 0.5 ? 0 : 1);
  up.crossVectors(toEye, axis).normalize();
  const heading = meanHeading(path, ms, length, eye);
  // Exactly end-on the path has no direction on screen: the head keeps the one it had.
  if (heading !== null) {
    squareTo(toEye, up, right, across);
    axis.copy(right).multiplyScalar(Math.cos(heading)).addScaledVector(across, Math.sin(heading));
    right.crossVectors(axis, toEye);
    mesh.quaternion.setFromRotationMatrix(basis.makeBasis(right, axis, toEye));
  }
  // Drawn nearer the eye and smaller by the same share, which looks the same: a head that faces
  // the eye would otherwise dip into the paper it points at.
  const nearer = PREVIEW.headTowardEye * length;
  mesh.position.copy(base).addScaledVector(toEye, nearer);
  mesh.scale.setScalar(Math.min(1, at / length) * (1 - nearer / distance));
}
