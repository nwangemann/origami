// A step's view: the camera's place while a step is taught, or while its paper rests
// (docs/motion.md, "Camera"), pure, from the engine's framing data and the shape of the picture.
import {
  framingFor,
  restFramingFor,
  restPoints,
  type CameraPose,
  type FrameInset,
} from '../engine/motion/framing.ts';
import { arrowsBeside } from '../engine/motion/moveArrows.ts';
import type { Model } from '../engine/types.ts';
import { clampElevation } from './cameraMath.ts';
import { clearOfCorner, reachesCorner, type StageSize } from './cornerBox.ts';
import { HELPERS } from '../design/pages.ts';

/** Which picture of which step. */
export interface StepShot {
  /** The step, 1 to n; 0 is the bare sheet. */
  k: number;
  /** The step is being played backward. */
  back: boolean;
  /** The paper at rest after the step, not the step's whole motion. */
  rest: boolean;
  /** From the "Other angle" helper's side. */
  alt: boolean;
}

/**
 * The view of one step, fitted into what `inset` leaves of the picture, or null where the engine
 * has none. `corner` is the box to keep out of (as in `finishView`), `size` the stage's.
 */
export function stepView(
  model: Model,
  { k, back, rest, alt }: StepShot,
  fovDeg: number,
  aspect: number,
  inset: FrameInset,
  corner: readonly number[],
  size: StageSize,
): CameraPose | null {
  const f = { ...inset };
  const turn = alt ? HELPERS.altAzimuthDeg : null;
  const fit = (): CameraPose | null => {
    const pose = rest
      ? restFramingFor(model, k, fovDeg, aspect, f, turn)
      : framingFor(
          model,
          k,
          fovDeg,
          aspect,
          back,
          f,
          turn,
          k > 0 ? arrowsBeside(model, k - 1) : null,
        );
    if (pose) clampElevation(pose);
    return pose;
  };
  const pose = fit();
  // The corner box (the way back): the paper has the whole height unless its outline at rest,
  // before the fold or after it, would reach the box in this frame; then it is framed clear of
  // the box. A flap in mid-swing may pass under the box: the fold is not made smaller for it.
  if (!pose || corner[1]! <= Math.round(inset.top * size.height)) return pose;
  const n = model.steps.length;
  const at = Math.min(n, Math.max(0, k));
  const states = [at, rest || at === 0 ? at : at - 1];
  if (back && at < n) states.push(at + 1);
  const reaches = states.some((s) =>
    reachesCorner(restPoints(model, s), pose, fovDeg, aspect, corner, size),
  );
  return reaches ? (clearOfCorner(fit, f, corner, size) ?? pose) : pose;
}
