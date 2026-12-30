// A phase's strain as it is played: the mesh posed at every frame and measured (`strain.ts`).
// It is apart from the measure of one pose, which imports nothing that poses paper.
import { METRIC_FPS } from '../metricConstants.ts';
import type { Model } from '../types.ts';
import { poseAt } from './pose.ts';
import { strainOf, type Strain, type StrainMesh, type StrainRig } from './strain.ts';
import { modelTiming } from './timing.ts';

/** A phase's worst strain and the playhead where it happens. */
export interface PhaseStrain extends Strain {
  at: number;
}

/** The playheads of every `METRIC_FPS` frame of phase `i` of step `j` (0-based), both ends included. */
export function phaseFrames(model: Model, j: number, i: number): number[] {
  const timing = modelTiming(model)[j]!;
  const t0 = timing.start[i]!;
  const dur = timing.dur[i]!;
  const frames = Math.max(1, Math.ceil((dur / 1000) * METRIC_FPS));
  return Array.from({ length: frames + 1 }, (_, s) =>
    Math.min(j + 1, j + (t0 + (s / frames) * dur) / timing.total),
  );
}

/**
 * The largest edge strain of a phase as it is played: the mesh posed at every frame
 * (`phaseFrames`). Leaves the mesh posed at the phase's end.
 * `posed`, when given, is called after each frame is posed and before it is measured.
 */
export function phaseStrain(
  model: Model,
  j: number,
  i: number,
  mesh: StrainMesh,
  rig: StrainRig,
  posed?: (p: number) => void,
): PhaseStrain {
  const playheads = phaseFrames(model, j, i);
  let worst: PhaseStrain = { value: 0, sign: 1, edge: -1, at: playheads[0]! };
  for (const p of playheads) {
    poseAt(model, p, mesh, mesh.positions);
    posed?.(p);
    const r = strainOf(rig, mesh);
    if (r.value > worst.value) worst = { ...r, at: p };
  }
  return worst;
}
