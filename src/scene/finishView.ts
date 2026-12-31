// The finished view: the camera's place for a model that rests finished (docs/motion.md, "Camera"),
// pure, from the finished paper's corners, the model's own angles and the shape of the picture.
import { CAMERA_MARGIN } from '../engine/constants.ts';
import {
  fitView,
  type CameraPose,
  type FrameInset,
  type FramingPoints,
} from '../engine/motion/framing.ts';
import type { FinishAngles } from '../engine/types.ts';
import { clampElevation } from './cameraMath.ts';
import { clearOfCorner, reachesCorner, type StageSize } from './cornerBox.ts';
import { FLOURISH } from '../design/pages.ts';

/** Where the finished paper `pts` is seen from: the model's `own` angles, or by its shape. */
export function finishAngles(
  pts: FramingPoints,
  own: FinishAngles | undefined,
): { azimuth: number; elevation: number } {
  const reach = Math.hypot(pts.max[0] - pts.min[0], pts.max[2] - pts.min[2]);
  const stands = pts.max[1] - pts.min[1] >= FLOURISH.standsFrac * reach;
  return {
    azimuth: own?.azimuth ?? FLOURISH.azimuthDeg,
    elevation: own?.elevation ?? (stands ? FLOURISH.lowElevationDeg : FLOURISH.elevationDeg),
  };
}

/**
 * The view of the finished paper `pts`, fitted into what `inset` leaves of the picture. `own` are
 * the model's own angles (`meta.ts`); what they leave out is chosen from the paper's shape.
 * `corner` is the box to keep out of (width, height, clear space in px, 1 when it is in the right
 * corner, and 1 when the model stays under its whole row; all 0 for none), `size` the stage's.
 */
export function finishView(
  pts: FramingPoints,
  own: FinishAngles | undefined,
  fovDeg: number,
  aspect: number,
  inset: FrameInset,
  corner: readonly number[],
  size: StageSize,
): CameraPose {
  const f = { ...inset };
  // The finished model rises in its flourish: on a phone held upright it stays under the box's
  // whole row.
  const row = corner[4] === 1;
  if (row) f.top = Math.max(f.top, corner[1]! / Math.max(1, size.height));
  const { azimuth, elevation } = finishAngles(pts, own);
  const fit = (): CameraPose => {
    const pose = fitView(pts, azimuth, elevation, fovDeg, aspect, CAMERA_MARGIN, f);
    clampElevation(pose);
    return pose;
  };
  const pose = fit();
  // Elsewhere the finished model has the whole height unless it would reach the box at rest.
  return !row && corner[1]! > 0 && reachesCorner(pts, pose, fovDeg, aspect, corner, size)
    ? clearOfCorner(fit, f, corner, size)
    : pose;
}
