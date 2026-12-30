// The garden's living parts, seen from outside the scene: the flourish's petal burst, which
// the finish and the landing ask for, and whether the garden holds still (reduced motion).
import { restPoints } from '../engine/motion/framing.ts';
import type { Model } from '../engine/types.ts';
import { PETAL_BURST } from '../design/pages.ts';
import { reducedMotion } from './reducedMotion.ts';

/**
 * What the burst's petals pass over, in world meters: the finished model's center on the slab
 * (x, z), its top and its corners (x, y, z in turn) at rest (the flourish's lift is over before the
 * first petal arrives). The petals' paths are laid out from the camera beyond this center and over
 * the skyline of these corners.
 */
export interface BurstFrame {
  x: number;
  z: number;
  top: number;
  points: ArrayLike<number>;
}

/** The burst frame of a model resting finished on the slab. */
export function burstFrameOf(model: Model): BurstFrame {
  const { points, min, max } = restPoints(model, model.steps.length);
  const x = (min[0] + max[0]) / 2;
  const z = (min[2] + max[2]) / 2;
  return { x, z, top: max[1], points };
}

/** The last burst asked for, and when (ms, `performance.now()`), until the scene takes it. */
let asked: { at: number; frame: BurstFrame } | null = null;

/** Sends the flourish's extra petals across `frame`. Not called with reduced motion. */
export function startPetalBurst(frame: BurstFrame): void {
  asked = { at: performance.now(), frame };
}

/**
 * For the scene, once a frame: the frame of a burst just asked for, once, else null. A burst the
 * garden did not take soon (it was not drawn) is dropped rather than played late.
 */
export function takePetalBurst(): BurstFrame | null {
  if (asked === null) return null;
  const fresh = performance.now() - asked.at <= PETAL_BURST.staleS * 1000;
  const { frame } = asked;
  asked = null;
  return fresh ? frame : null;
}

/** Reduced motion: the tree stops swaying and the petals stop drifting. Read per frame. */
export const gardenStill = (): boolean => reducedMotion();
