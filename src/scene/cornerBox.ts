// The box in the stage's top corner that the paper keeps out of (the way back's link), pure: whether
// the paper's outline reaches it, and the frame that keeps clear of it.
import type { CameraPose, FrameInset, FramingPoints } from '../engine/motion/framing.ts';

const DEG = Math.PI / 180;

/** The stage's size, px. */
export interface StageSize {
  width: number;
  height: number;
}

/**
 * The frame that keeps the paper clear of the corner box: under the box's row, or beside its
 * column, whichever brings the camera closer. `fit` frames with the margins in `f`, which is left
 * as it was.
 */
export function clearOfCorner<T extends CameraPose | null>(
  fit: () => T,
  f: FrameInset,
  corner: readonly number[],
  size: StageSize,
): T {
  const side = corner[3] ? 'right' : 'left';
  const top = f.top;
  const beside = f[side];
  f.top = Math.max(top, corner[1]! / Math.max(1, size.height));
  const under = fit();
  f.top = top;
  f[side] = Math.max(beside, corner[0]! / Math.max(1, size.width));
  const next = fit();
  f[side] = beside;
  return under && next && next.distance < under.distance ? next : under;
}

/** Screen places of a set of points, x then y as shares of the stage, reused between calls. */
export const spots: number[] = [];

/**
 * Whether the outline of the points in `spots` reaches the box in the stage's top corner
 * (`corner`: width, height, clear space in px, and 1 for the right corner). The outline is the
 * hull of the points, so a side that cuts the box's corner counts though no point lies in it.
 */
export function spotsReach(corner: readonly number[], size: StageSize): boolean {
  const bx = (corner[0]! + corner[2]!) / Math.max(1, size.width);
  const by = (corner[1]! + corner[2]!) / Math.max(1, size.height);
  const right = corner[3] === 1;
  // Points on the box's side of its upright edge but below it, and points above its foot but
  // past that edge: a side of the hull between one of each may cut the box's corner.
  let below = 0;
  for (let j = 0; j < spots.length; j += 2) {
    const x = right ? 1 - spots[j]! : spots[j]!;
    const y = spots[j + 1]!;
    if (x < bx && y < by) return true;
    spots[j] = x;
    if (x < bx) {
      // Kept at the front of the list.
      spots[j] = spots[below]!;
      spots[j + 1] = spots[below + 1]!;
      spots[below] = x;
      spots[below + 1] = y;
      below += 2;
    }
  }
  for (let a = 0; a < below; a += 2) {
    for (let b = below; b < spots.length; b += 2) {
      if (spots[b + 1]! >= by) continue;
      const t = (bx - spots[a]!) / (spots[b]! - spots[a]!);
      if (spots[a + 1]! + t * (spots[b + 1]! - spots[a + 1]!) < by) return true;
    }
  }
  return false;
}

/** Whether the paper's outline, seen from the pose `g`, reaches the corner box. */
export function reachesCorner(
  pts: FramingPoints,
  g: CameraPose,
  fovDeg: number,
  aspect: number,
  corner: readonly number[],
  size: StageSize,
): boolean {
  const az = g.azimuth * DEG;
  const el = g.elevation * DEG;
  const back = [Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)] as const;
  const right = [Math.cos(az), 0, -Math.sin(az)] as const;
  const up = [
    back[1] * right[2] - back[2] * right[1],
    back[2] * right[0] - back[0] * right[2],
    back[0] * right[1] - back[1] * right[0],
  ] as const;
  const fullV = Math.tan((fovDeg * DEG) / 2);
  const fullH = fullV * aspect;
  const p = pts.points;
  spots.length = 0;
  for (let j = 0; j < p.length; j += 3) {
    const dx = p[j]! - g.target[0];
    const dy = p[j + 1]! - g.target[1];
    const dz = p[j + 2]! - g.target[2];
    const depth = Math.max(
      g.distance - (back[0] * dx + back[1] * dy + back[2] * dz),
      g.distance * 1e-3,
    );
    spots.push(
      ((right[0] * dx + right[1] * dy + right[2] * dz) / depth / fullH + 1) / 2,
      (1 - (up[0] * dx + up[1] * dy + up[2] * dz) / depth / fullV) / 2,
    );
  }
  return spotsReach(corner, size);
}
