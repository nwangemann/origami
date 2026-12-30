// The bloom as it is played: a finished model opens into its flat sheet in one motion, or the
// sheet closes into the model through the same frames. `npm run bake` solves it (`bloomSolve.ts`)
// and writes `<id>.bloom.baked.json`: poses of a coarse mesh, one vertex a corner of the crease
// pattern. Every point of the drawn paper rides the coarse triangle it lies in. What the drawn
// paper has beyond that (its layers' thickness, its rolled folds) is kept from the two resting
// poses in each facet's own frame, and fades out as the paper opens and in as it comes to lie flat,
// so that both ends are the resting poses themselves.
import { BLOOM_FORMAT, BLOOM_SHEET_COMES, BLOOM_SPANS } from '../bloomConstants.ts';
import type { Model } from '../types.ts';
import { decodeFrames } from './baked.ts';
import { buildPbdMesh, type PbdMesh } from './pbdMesh.ts';
import { poseAt } from './pose.ts';
import type { PoseLayout, PoseLines } from './poseLayout.ts';

export interface BakedBloom {
  /** `BLOOM_FORMAT`. */
  format: number;
  model: string;
  /** The model's hash (`modelHash`), as in its baked motions. */
  hash: string;
  frameCount: number;
  vertexCount: number;
  /** The frames' bounding box, plane space in paper units, and the frames (`encodeFrames`). */
  min: [number, number, number];
  max: [number, number, number];
  data: string;
  /** Per frame, how much of the finished paper's own curves, layers and rolled folds is left. */
  layers: number[];
  /** As drawn: the largest relative change of a length, and the facet pairs that pass through. */
  stats: { strain: number; thru: number };
}

/** The drawn mesh a bloom is played on. */
export interface BloomMesh extends PoseLayout {
  positions: Float32Array;
  ownVertices: number;
  lineSets: readonly PoseLines[];
}

/** Drawn points and the coarse triangles they ride. */
interface Riders {
  out: Float32Array;
  /** Three coarse vertices a point and their weights. */
  corner: Int32Array;
  weight: Float64Array;
  /** The frames at the same three corners (a vertex has one in each facet it is in). */
  frame: Int32Array;
  /** Per point: how far it is lifted along its own normal throughout, meters. */
  lift: Float64Array;
  /** Per point, in the frame there: its place at either end beyond that, meters. */
  first: Float32Array;
  last: Float32Array;
}

export interface BloomRig {
  mesh: PbdMesh;
  frames: Float32Array;
  spans: number;
  sheetMeters: number;
  baseMeters: number;
  layers: readonly number[];
  /** Three frames a triangle: one for each vertex in each facet. */
  corners: Int32Array;
  /** Per triangle: how its two sides from the first vertex make up the paper's own u direction. */
  along: Float64Array;
  /** The coarse mesh as posed, world meters, and each frame (along, normal, across). */
  world: Float64Array;
  basis: Float64Array;
  riders: Riders[];
}

const ease = (u: number): number => {
  const c = Math.min(1, Math.max(0, u));
  return c * c * (3 - 2 * c);
};

/** Poses the coarse mesh at the share `u` of the way, 0 the finished model and 1 the flat sheet. */
function poseCoarse(rig: BloomRig, u: number): void {
  const { frames, spans, world, basis, mesh, corners, along } = rig;
  const n = mesh.vertexCount * 3;
  const at = Math.min(1, Math.max(0, u)) * spans;
  const k = Math.min(spans - 1, Math.floor(at));
  const t = at - k;
  // Catmull-Rom through the frames.
  const o0 = Math.max(0, k - 1) * n;
  const o1 = k * n;
  const o2 = o1 + n;
  const o3 = Math.min(spans, k + 2) * n;
  const w0 = ((-t + 2) * t - 1) * t * 0.5;
  const w1 = ((3 * t - 5) * t * t + 2) * 0.5;
  const w2 = ((-3 * t + 4) * t + 1) * t * 0.5;
  const w3 = (t - 1) * t * t * 0.5;
  const value = (i: number): number =>
    w0 * frames[o0 + i]! + w1 * frames[o1 + i]! + w2 * frames[o2 + i]! + w3 * frames[o3 + i]!;
  for (let i = 0; i < n; i += 3) {
    world[i] = value(i) * rig.sheetMeters;
    world[i + 1] = value(i + 2) * rig.sheetMeters + rig.baseMeters;
    world[i + 2] = -value(i + 1) * rig.sheetMeters;
  }
  // A frame's normal and its direction along u are the sums over its facet's triangles there.
  basis.fill(0);
  for (let i = 0; i < mesh.tri.length; i += 3) {
    const a = mesh.tri[i]! * 3;
    const b = mesh.tri[i + 1]! * 3;
    const c = mesh.tri[i + 2]! * 3;
    const ux = world[b]! - world[a]!;
    const uy = world[b + 1]! - world[a + 1]!;
    const uz = world[b + 2]! - world[a + 2]!;
    const vx = world[c]! - world[a]!;
    const vy = world[c + 1]! - world[a + 1]!;
    const vz = world[c + 2]! - world[a + 2]!;
    const gb = along[(i / 3) * 2]!;
    const gc = along[(i / 3) * 2 + 1]!;
    for (let j = 0; j < 3; j++) {
      const o = corners[i + j]! * 9;
      basis[o]! += gb * ux + gc * vx;
      basis[o + 1]! += gb * uy + gc * vy;
      basis[o + 2]! += gb * uz + gc * vz;
      basis[o + 3]! += uy * vz - uz * vy;
      basis[o + 4]! += uz * vx - ux * vz;
      basis[o + 5]! += ux * vy - uy * vx;
    }
  }
  for (let o = 0; o < basis.length; o += 9) {
    const l = Math.hypot(basis[o + 3]!, basis[o + 4]!, basis[o + 5]!) || 1;
    const nx = basis[o + 3]! / l;
    const ny = basis[o + 4]! / l;
    const nz = basis[o + 5]! / l;
    const d = basis[o]! * nx + basis[o + 1]! * ny + basis[o + 2]! * nz;
    let ex = basis[o]! - d * nx;
    let ey = basis[o + 1]! - d * ny;
    let ez = basis[o + 2]! - d * nz;
    const m = Math.hypot(ex, ey, ez) || 1;
    ex /= m;
    ey /= m;
    ez /= m;
    basis[o] = ex;
    basis[o + 1] = ey;
    basis[o + 2] = ez;
    basis[o + 3] = nx;
    basis[o + 4] = ny;
    basis[o + 5] = nz;
    basis[o + 6] = ny * ez - nz * ey;
    basis[o + 7] = nz * ex - nx * ez;
    basis[o + 8] = nx * ey - ny * ex;
  }
}

const at9 = new Float64Array(9);
/** The frame at a rider's point, blended from its triangle's corners, square again. */
function frameAt(basis: Float64Array, r: Riders, i: number): Float64Array {
  const o = i * 3;
  const F = at9;
  const w0 = r.weight[o]!;
  const w1 = r.weight[o + 1]!;
  const w2 = r.weight[o + 2]!;
  const f0 = r.frame[o]! * 9;
  const f1 = r.frame[o + 1]! * 9;
  const f2 = r.frame[o + 2]! * 9;
  for (let k = 0; k < 6; k++)
    F[k] = w0 * basis[f0 + k]! + w1 * basis[f1 + k]! + w2 * basis[f2 + k]!;
  const l = Math.sqrt(F[3]! ** 2 + F[4]! ** 2 + F[5]! ** 2) || 1;
  F[3]! /= l;
  F[4]! /= l;
  F[5]! /= l;
  const d = F[0]! * F[3]! + F[1]! * F[4]! + F[2]! * F[5]!;
  F[0]! -= d * F[3]!;
  F[1]! -= d * F[4]!;
  F[2]! -= d * F[5]!;
  const m = Math.sqrt(F[0]! ** 2 + F[1]! ** 2 + F[2]! ** 2) || 1;
  F[0]! /= m;
  F[1]! /= m;
  F[2]! /= m;
  F[6] = F[4]! * F[2]! - F[5]! * F[1]!;
  F[7] = F[5]! * F[0]! - F[3]! * F[2]!;
  F[8] = F[3]! * F[1]! - F[4]! * F[0]!;
  return F;
}

/** Finds the coarse triangle each drawn point lies in. */
function ride(
  mesh: PbdMesh,
  corners: Int32Array,
  slots: ArrayLike<number>,
  uv: ArrayLike<number>,
  lift: Float64Array,
  out: Float32Array,
): Riders {
  const n = slots.length;
  const corner = new Int32Array(n * 3);
  const weight = new Float64Array(n * 3);
  const frame = new Int32Array(n * 3);
  const p = mesh.paper;
  for (let i = 0; i < n; i++) {
    const f = slots[i]!;
    const x = uv[i * 2]!;
    const y = uv[i * 2 + 1]!;
    let best = -Infinity;
    const t0 = mesh.facetTriStart[f]! * 3;
    for (let t = t0; t < t0 + mesh.facetTriCount[f]! * 3; t += 3) {
      const a = mesh.tri[t]!;
      const b = mesh.tri[t + 1]!;
      const c = mesh.tri[t + 2]!;
      const bx = p[b * 2]! - p[a * 2]!;
      const by = p[b * 2 + 1]! - p[a * 2 + 1]!;
      const cx = p[c * 2]! - p[a * 2]!;
      const cy = p[c * 2 + 1]! - p[a * 2 + 1]!;
      const area = bx * cy - by * cx;
      const qx = x - p[a * 2]!;
      const qy = y - p[a * 2 + 1]!;
      const wb = (qx * cy - qy * cx) / area;
      const wc = (bx * qy - by * qx) / area;
      const least = Math.min(1 - wb - wc, wb, wc);
      if (!(least > best)) continue;
      best = least;
      corner.set([a, b, c], i * 3);
      frame.set(corners.subarray(t, t + 3), i * 3);
      weight.set([1 - wb - wc, wb, wc], i * 3);
    }
  }
  return {
    out,
    corner,
    weight,
    frame,
    lift,
    first: new Float32Array(n * 3),
    last: new Float32Array(n * 3),
  };
}

/** Keeps what the drawn paper, posed now at one of the ends, has beyond the coarse mesh there. */
function keepEnd(rig: BloomRig, end: 'first' | 'last'): void {
  poseCoarse(rig, end === 'first' ? 0 : 1);
  const { world, basis } = rig;
  for (const r of rig.riders) {
    const kept = r[end];
    for (let i = 0; i < r.lift.length; i++) {
      const o = i * 3;
      const d = [0, 1, 2].map((k) => {
        let s = r.out[o + k]!;
        for (let c = 0; c < 3; c++) s -= r.weight[o + c]! * world[r.corner[o + c]! * 3 + k]!;
        return s;
      });
      const F = frameAt(basis, r, i);
      for (let k = 0; k < 3; k++)
        kept[o + k] = d[0]! * F[k * 3]! + d[1]! * F[k * 3 + 1]! + d[2]! * F[k * 3 + 2]!;
      kept[o + 1]! -= r.lift[i]!;
    }
  }
}

/**
 * Binds a model's bloom to its drawn mesh; throws when the file is not one for them. The two
 * resting poses are written into the mesh's arrays on the way, the flat sheet's last.
 */
export function bloomRig(file: BakedBloom, model: Model, drawn: BloomMesh): BloomRig {
  if (file.format !== BLOOM_FORMAT) throw new Error(`format ${file.format}`);
  if (file.model !== model.id) throw new Error(`made for ${file.model}`);
  const mesh = buildPbdMesh(model);
  const frames = decodeFrames(file);
  if (
    file.vertexCount !== mesh.vertexCount ||
    file.frameCount !== BLOOM_SPANS + 1 ||
    file.layers.length !== file.frameCount ||
    frames.length !== file.frameCount * file.vertexCount * 3
  )
    throw new Error('made on another mesh');
  const bySlot = drawn.facets.map((id) => mesh.facets.indexOf(id));
  if (bySlot.includes(-1)) throw new Error('made on other facets');
  const slots = new Int32Array(drawn.ownVertices);
  bySlot.forEach((f, s) => {
    slots.fill(f, drawn.vertexStart[s]!, drawn.vertexStart[s]! + drawn.vertexCount[s]!);
  });
  const corners = new Int32Array(mesh.tri.length);
  const along = new Float64Array((mesh.tri.length / 3) * 2);
  let frameCount = 0;
  mesh.facets.forEach((_, f) => {
    const seen = new Map<number, number>();
    const t0 = mesh.facetTriStart[f]! * 3;
    for (let i = t0; i < t0 + mesh.facetTriCount[f]! * 3; i++) {
      const v = mesh.tri[i]!;
      if (!seen.has(v)) seen.set(v, frameCount++);
      corners[i] = seen.get(v)!;
    }
  });
  for (let t = 0; t < mesh.tri.length; t += 3) {
    const [a, b, c] = [mesh.tri[t]! * 2, mesh.tri[t + 1]! * 2, mesh.tri[t + 2]! * 2];
    // Left undivided by the triangle's area, which weighs its share.
    along[(t / 3) * 2] = mesh.paper[c + 1]! - mesh.paper[a + 1]!;
    along[(t / 3) * 2 + 1] = mesh.paper[a + 1]! - mesh.paper[b + 1]!;
  }
  const rig: BloomRig = {
    mesh,
    frames,
    spans: BLOOM_SPANS,
    sheetMeters: drawn.sheetMeters,
    baseMeters: drawn.baseMeters,
    layers: file.layers,
    corners,
    along,
    world: new Float64Array(mesh.vertexCount * 3),
    basis: new Float64Array(frameCount * 9),
    riders: [
      ride(mesh, corners, slots, drawn.paper, new Float64Array(drawn.ownVertices), drawn.positions),
      ...drawn.lineSets.map((set) => {
        // Two ends a segment.
        const each = Int32Array.from({ length: set.facet.length * 2 }, (_, i) => i >> 1);
        return ride(
          mesh,
          corners,
          each.map((s) => bySlot[set.facet[s]!]!),
          set.uv,
          Float64Array.from(each, (s) => set.lift[s]! * drawn.sheetMeters),
          set.out,
        );
      }),
    ],
  };
  const lines = [...drawn.lineSets];
  poseAt(model, model.steps.length, drawn, drawn.positions, lines);
  keepEnd(rig, 'first');
  poseAt(model, 0, drawn, drawn.positions, lines);
  keepEnd(rig, 'last');
  return rig;
}

/** How much of the finished paper's own layers and rolled folds is left at the share `u`, 1 to 0. */
export function bloomLayers(rig: BloomRig, u: number): number {
  const at = Math.min(1, Math.max(0, u)) * rig.spans;
  const k = Math.min(rig.spans - 1, Math.floor(at));
  return rig.layers[k]! + (at - k) * (rig.layers[k + 1]! - rig.layers[k]!);
}

/** The crease pattern's corners at the share `u`, world meters: the reach of the paper there. */
export function bloomCorners(rig: BloomRig, u: number): Float64Array {
  poseCoarse(rig, u);
  return rig.world;
}

/** Poses the drawn paper at the share `u` of the way, 0 the finished model and 1 the flat sheet. */
export function poseBloom(rig: BloomRig, u: number): void {
  poseCoarse(rig, u);
  const { world, basis } = rig;
  const first = bloomLayers(rig, u);
  const last = ease(1 - (1 - u) / BLOOM_SHEET_COMES);
  for (const r of rig.riders) {
    for (let i = 0; i < r.lift.length; i++) {
      const o = i * 3;
      const F = frameAt(basis, r, i);
      const dx = first * r.first[o]! + last * r.last[o]!;
      const dy = r.lift[i]! + first * r.first[o + 1]! + last * r.last[o + 1]!;
      const dz = first * r.first[o + 2]! + last * r.last[o + 2]!;
      for (let k = 0; k < 3; k++) {
        let s = dx * F[k]! + dy * F[3 + k]! + dz * F[6 + k]!;
        for (let c = 0; c < 3; c++) s += r.weight[o + c]! * world[r.corner[o + c]! * 3 + k]!;
        r.out[o + k] = s;
      }
    }
  }
}
