// Strain of a posed paper mesh: how far the drawn paper stretches or shrinks.
// Pure engine code over a triangle mesh whose positions a `poseAt` call has just written, so the
// motion report and the lab can both measure it. Every facet has its own vertices, so every edge
// lies inside one facet and has a rest length in paper space.
import type { PoseLayout } from './poseLayout.ts';

/** The parts of a paper mesh the measure reads (the scene's `PaperMeshData` has them all). */
export interface StrainMesh extends PoseLayout {
  index: Uint32Array;
  positions: Float32Array;
}

/** A mesh's unique edges and their rest lengths, built once per mesh. */
export interface StrainRig {
  /** Vertex pairs, two entries per edge. */
  edges: Uint32Array;
  /** Rest length of each edge in the same units as `positions`. */
  rest: Float64Array;
}

/** The largest relative change in an edge's length in one pose, and the edge it is on. */
export interface Strain {
  /** |length / rest − 1|, the largest over the mesh (0.005 is half a percent). */
  value: number;
  /** +1 when that edge is stretched, −1 when it is shortened. */
  sign: 1 | -1;
  /** Index of that edge in the rig. */
  edge: number;
}

export function strainRig(mesh: StrainMesh): StrainRig {
  const seen = new Set<number>();
  const pairs: number[] = [];
  const n = mesh.paper.length / 2;
  const idx = mesh.index;
  for (let t = 0; t < idx.length; t += 3) {
    for (let k = 0; k < 3; k++) {
      const a = idx[t + k]!;
      const b = idx[t + ((k + 1) % 3)]!;
      const lo = Math.min(a, b);
      const hi = Math.max(a, b);
      const key = lo * n + hi;
      if (seen.has(key)) continue;
      seen.add(key);
      pairs.push(lo, hi);
    }
  }
  const edges = Uint32Array.from(pairs);
  const rest = new Float64Array(edges.length / 2);
  const p = mesh.paper;
  for (let e = 0; e < rest.length; e++) {
    const a = edges[e * 2]!;
    const b = edges[e * 2 + 1]!;
    rest[e] = Math.hypot(p[b * 2]! - p[a * 2]!, p[b * 2 + 1]! - p[a * 2 + 1]!) * mesh.sheetMeters;
  }
  return { edges, rest };
}

/** The largest edge strain of the mesh as posed now. */
export function strainOf(rig: StrainRig, mesh: StrainMesh): Strain {
  const x = mesh.positions;
  const { edges, rest } = rig;
  let value = 0;
  let sign: 1 | -1 = 1;
  let edge = -1;
  for (let e = 0; e < rest.length; e++) {
    const r = rest[e]!;
    if (r <= 0) continue;
    const a = edges[e * 2]! * 3;
    const b = edges[e * 2 + 1]! * 3;
    const len = Math.hypot(x[b]! - x[a]!, x[b + 1]! - x[a + 1]!, x[b + 2]! - x[a + 2]!);
    const s = len / r - 1;
    if (Math.abs(s) > value) {
      value = Math.abs(s);
      sign = s < 0 ? -1 : 1;
      edge = e;
    }
  }
  return { value, sign, edge };
}
