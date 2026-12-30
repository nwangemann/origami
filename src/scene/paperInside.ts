// Whether the drawn paper lies in the picture from a pose, pure: what a drag of the steps line asks
// before the eye is where it is going (`StepCamera.tsx`).
import type { CameraPose } from '../engine/motion/framing.ts';

const DEG = Math.PI / 180;

/**
 * Whether every point in the first `count` numbers of `p` (x, y, z) lies `margin` px or more inside
 * the edges of a picture of `size`.
 */
export function paperInside(
  p: Float32Array,
  count: number,
  { target: [tx, ty, tz], azimuth, elevation, distance }: CameraPose,
  fovDeg: number,
  size: { width: number; height: number },
  margin: number,
): boolean {
  const w = Math.max(1, size.width);
  const h = Math.max(1, size.height);
  const tan = Math.tan((fovDeg * DEG) / 2);
  const wide = tan * (w / h) * (1 - (2 * margin) / w);
  const high = tan * (1 - (2 * margin) / h);
  const az = azimuth * DEG;
  const el = elevation * DEG;
  const [sa, ca, se, ce] = [Math.sin(az), Math.cos(az), Math.sin(el), Math.cos(el)];
  for (let j = 0; j < count; j += 3) {
    const x = p[j]! - tx;
    const y = p[j + 1]! - ty;
    const z = p[j + 2]! - tz;
    const depth = distance - (x * sa * ce + y * se + z * ca * ce);
    if (Math.abs(x * ca - z * sa) > wide * depth) return false;
    if (Math.abs(y * ce - (x * sa + z * ca) * se) > high * depth) return false;
  }
  return true;
}
