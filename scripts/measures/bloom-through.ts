// A measure of the bake (`../bake-store.ts`): the facet pairs whose paper passes through each
// other as a bloom plays. `bloom.ts` plays the file and hands the drawn poses over.
import { METRIC_THROUGH_MARGIN, METRIC_THROUGH_STILL } from '../../src/engine/metricConstants.ts';
import { passThrough, throughRig, type ThroughMesh } from '../../src/engine/motion/penetration.ts';
import type { Measure } from '../bake-store.ts';

export interface BloomThroughInputs {
  /** The drawn mesh by facet. */
  through: ThroughMesh;
  /** Numbers in one pose. */
  stride: number;
  /** The poses, one after another. */
  poses: Float32Array;
}

export const bloomThroughMeasure: Measure<BloomThroughInputs, number> = {
  name: 'bloom through',
  url: import.meta.url,
  run({ through, stride, poses }) {
    const pairs = new Set<string>();
    const rig = throughRig(through);
    for (let at = stride; at < poses.length; at += stride) {
      for (const { f, g } of passThrough(
        rig,
        poses.subarray(at - stride, at),
        poses.subarray(at, at + stride),
        METRIC_THROUGH_MARGIN,
        METRIC_THROUGH_STILL,
      ))
        pairs.add(`${Math.min(f, g)}/${Math.max(f, g)}`);
    }
    return pairs.size;
  },
};
