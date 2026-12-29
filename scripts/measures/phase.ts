// A measure of the bake (`../bake-store.ts`): one phase's readings from its drawn poses alone.
// `verdict.ts` poses the paper and hands the poses over; nothing here reads a model.
import { METRIC_THROUGH_MARGIN, METRIC_THROUGH_STILL } from '../../src/engine/metricConstants.ts';
import {
  passThrough,
  penetrationOf,
  throughRig,
  type PenetrationMesh,
  type PenetrationRig,
  type ThroughMesh,
} from '../../src/engine/motion/penetration.ts';
import { strainOf, type StrainMesh, type StrainRig } from '../../src/engine/motion/strain.ts';
import type { Measure } from '../bake-store.ts';

export interface PhaseInputs {
  /** The drawn mesh without a pose: what the layer measure and the strain read of it. */
  mesh: Omit<PenetrationMesh & StrainMesh, 'positions'>;
  /** The same mesh by facet, for the pass-through test. */
  through: ThroughMesh;
  /** The facet pairs that keep to one side of each other through the phase. */
  layers: PenetrationRig;
  edges: StrainRig;
  /** A layer's thickness in the positions' unit: depths are read in layers. */
  layer: number;
  /** Numbers in one pose. */
  stride: number;
  /** The poses `thru` and `pen` are read at, one after another. */
  moments: Float32Array;
  /** The poses of every frame, for the strain. */
  frames: Float32Array;
}

/** The readings as measured, not yet rounded (`PhaseVerdict` in `verdict.ts` says what each is). */
export interface PhaseReadings {
  thru: number;
  strain: number;
  pen: number;
}

export const phaseMeasure: Measure<PhaseInputs, PhaseReadings> = {
  name: 'verdict',
  url: import.meta.url,
  run({ mesh: shape, through, layers, edges, layer, stride, moments, frames }) {
    const mesh = { ...shape, positions: new Float32Array(stride) };
    const crossed = new Set<string>();
    // A rig of its own: nothing is kept from the phase measured before.
    const rig = throughRig(through);
    const before = new Float32Array(stride);
    let pen = 0;
    for (let at = 0; at < moments.length; at += stride) {
      mesh.positions.set(moments.subarray(at, at + stride));
      pen = Math.max(pen, penetrationOf(layers, mesh).layer / layer);
      if (at > 0) {
        for (const x of passThrough(
          rig,
          before,
          mesh.positions,
          METRIC_THROUGH_MARGIN,
          METRIC_THROUGH_STILL,
        ))
          crossed.add([mesh.facets[x.f]!, mesh.facets[x.g]!].toSorted((a, b) => a - b).join('/'));
      }
      before.set(mesh.positions);
    }
    let strain = 0;
    for (let at = 0; at < frames.length; at += stride) {
      mesh.positions.set(frames.subarray(at, at + stride));
      strain = Math.max(strain, strainOf(edges, mesh).value);
    }
    return { thru: crossed.size, strain, pen };
  },
};
