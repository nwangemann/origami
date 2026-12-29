// A measure of the bake (`../bake-store.ts`): which sides of the paper a layer covers at every
// one of a step's sampled poses. `openness.ts` poses the paper and hands the poses over.
import { coveredSides, type OpennessMesh } from '../../src/engine/motion/openness.ts';
import type { Measure } from '../bake-store.ts';

export interface HoldInputs {
  /** The drawn mesh without a pose. */
  mesh: Omit<OpennessMesh, 'positions'>;
  /** Numbers in one pose. */
  stride: number;
  /** The poses, one after another: both ends of the step and the sampled moments between. */
  poses: Float32Array;
}

/** Per own vertex and side (front, then back), 1 where a layer covers it in every pose. */
export const holdMeasure: Measure<HoldInputs, Uint8Array> = {
  name: 'hold',
  url: import.meta.url,
  run({ mesh: shape, stride, poses }) {
    const held = new Uint8Array(shape.ownVertices * 2).fill(1);
    for (let at = 0; at < poses.length; at += stride) {
      const covered = coveredSides({ ...shape, positions: poses.subarray(at, at + stride) });
      for (let i = 0; i < held.length; i++) if (!covered[i]) held[i] = 0;
    }
    return held;
  },
};
