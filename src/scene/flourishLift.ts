// How high the finished model may rise in the flourish (docs/motion.md, "The flourish"), pure: the
// view decides, so every model stays whole in the picture at every screen size.
import { smootherstep } from '../engine/motion/ease.ts';
import type { CameraPose } from '../engine/motion/framing.ts';
import { flourishRise } from '../state/finish.ts';
import { lerpPose, offsetOf } from './cameraMath.ts';
import { FLOURISH } from '../design/pages.ts';

const mid: CameraPose = { target: [0, 0, 0], azimuth: 0, elevation: 0, distance: 1 };
const off: [number, number, number] = [0, 0, 0];

/**
 * The height of the rise, meters: `liftMaxMeters`, or less where the top of the paper would come
 * closer to the top of the picture than `liftTopMargin` at any moment of the camera's glide from
 * `from` to `to`. A moment whose view cuts the paper even at rest (the visitor had moved the
 * camera) does not count: no lift could mend it. `points` are the finished paper's corners, xyz.
 */
export function flourishHeight(
  points: Float64Array,
  from: CameraPose,
  to: CameraPose,
  fovDeg: number,
): number {
  const top = Math.tan((fovDeg * Math.PI) / 360) * (1 - 2 * FLOURISH.liftTopMargin);
  let height: number = FLOURISH.liftMaxMeters;
  for (let s = 1; s < FLOURISH.liftSamples; s++) {
    const u = s / FLOURISH.liftSamples;
    lerpPose(from, to, smootherstep(u), mid);
    offsetOf(mid, off);
    // The unit vector toward the eye, and the camera's up (it never rolls).
    const bx = off[0] / mid.distance;
    const by = off[1] / mid.distance;
    const bz = off[2] / mid.distance;
    const level = Math.hypot(bx, bz);
    const ux = (-by * bx) / level;
    const uz = (-by * bz) / level;
    let room = Infinity;
    for (let i = 0; i < points.length; i += 3) {
      const x = points[i]! - mid.target[0];
      const y = points[i + 1]! - mid.target[1];
      const z = points[i + 2]! - mid.target[2];
      const depth = mid.distance - (x * bx + y * by + z * bz);
      // Rising by r moves a point up by r · level and nearer to the eye by r · by.
      const r = (top * depth - (x * ux + y * level + z * uz)) / (level + top * by);
      if (r < room) room = r;
    }
    if (room >= 0) height = Math.min(height, room / flourishRise(u));
  }
  return height;
}
