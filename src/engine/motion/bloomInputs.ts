// All of a model that its bloom's solve reads (`bloomSolve.ts`): the coarse mesh, the finished
// paper and the flat sheet at its vertices, and the angles of every state. It is apart from the
// solve, which reads these alone and so imports nothing that poses paper.
import type { Model } from '../types.ts';
import type { BloomInputs } from './bloomSolve.ts';
import { buildPbdMesh, type PbdMesh } from './pbdMesh.ts';
import { poseAt } from './pose.ts';

const DEG = Math.PI / 180;

/** A resting state's drawn paper read at the coarse vertices: the mean over the facets at each. */
function restAt(model: Model, mesh: PbdMesh, p: number): Float64Array {
  const start: number[] = [];
  const count: number[] = [];
  const list: number[] = [];
  mesh.facets.forEach((_, f) => {
    const seen = new Set<number>();
    const t0 = mesh.facetTriStart[f]! * 3;
    for (let i = t0; i < t0 + mesh.facetTriCount[f]! * 3; i++) seen.add(mesh.tri[i]!);
    start.push(list.length);
    count.push(seen.size);
    list.push(...seen);
  });
  const layout = {
    facets: mesh.facets,
    vertexStart: Int32Array.from(start),
    vertexCount: Int32Array.from(count),
    paper: Float64Array.from(list.flatMap((v) => [mesh.paper[v * 2]!, mesh.paper[v * 2 + 1]!])),
    sheetMeters: 1,
    baseMeters: 0,
  };
  const out = new Float32Array(list.length * 3);
  poseAt(model, p, layout, out);
  const x = new Float64Array(mesh.vertexCount * 3);
  const n = new Float64Array(mesh.vertexCount);
  list.forEach((v, i) => {
    x[v * 3]! += out[i * 3]!;
    x[v * 3 + 1]! -= out[i * 3 + 2]!;
    x[v * 3 + 2]! += out[i * 3 + 1]!;
    n[v]! += 1;
  });
  for (let i = 0; i < x.length; i++) x[i]! /= n[(i / 3) | 0]!;
  return x;
}

/** The angles of every hinge in each state, last state first, states like the one before left out. */
function anglesBack(model: Model, mesh: PbdMesh): Float64Array[] {
  const out: Float64Array[] = [];
  for (const state of model.states.toReversed()) {
    const a = Float64Array.from(mesh.hingeCrease, (c) =>
      c < 0 ? 0 : (state.shape?.get(c) ?? state.angle.get(c) ?? 0) * DEG,
    );
    const last = out.at(-1);
    if (!last || a.some((v, h) => Math.abs(v - last[h]!) > 1e-6)) out.push(a);
  }
  return out;
}

/** A model's inputs. The motions its last state needs must be in play. */
export function bloomInputs(model: Model): BloomInputs {
  const mesh = buildPbdMesh(model);
  return {
    mesh,
    states: model.states.length,
    end: restAt(model, mesh, model.steps.length),
    flat: restAt(model, mesh, 0),
    angles: anglesBack(model, mesh),
  };
}
