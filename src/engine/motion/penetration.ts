// Penetration of a posed pose: how far paper passes through paper it must keep
// to one side of, and how far anything sinks below the slab. Pure engine code over a triangle
// mesh whose positions a `poseAt` call has just written (world meters, y up), so the motion
// report and the lab can both measure it.
import {
  METRIC_PENETRATION_CELLS,
  METRIC_PENETRATION_EDGE,
  METRIC_PENETRATION_NEAR,
  METRIC_PENETRATION_REACH,
} from '../metricConstants.ts';
import { askBoxTree, boxTree, buildBoxTree, type BoxTree } from '../geom/boxTree.ts';

/** The parts of a paper mesh the measure reads (the scene's `PaperMeshData` has them all). */
export interface PenetrationMesh {
  facets: readonly number[];
  vertexStart: Int32Array;
  vertexCount: Int32Array;
  indexStart: Int32Array;
  indexCount: Int32Array;
  index: Uint32Array;
  positions: Float32Array;
  sheetMeters: number;
  baseMeters: number;
}

/**
 * An ordered pair of facets that lie on top of each other in a phase's `from` or `to` state:
 * the vertices of slot `f` are measured against the triangles of slot `g`.
 */
export interface Pair {
  f: number;
  g: number;
  /** +1 or −1: which side of g's front f's paper belongs on. */
  side: 1 | -1;
}

export interface PenetrationRig {
  pairs: Pair[];
  /** Slots whose triangles some pair measures against. */
  targets: number[];
  /** The pairs again, by the slot whose triangles they measure against. */
  byTarget: { g: number; sources: Pair[] }[];
}

/** Depths found in one pose, paper units (0 when clean). */
export interface Penetration {
  /** Deepest point of paper on the wrong side of a facet it must keep to one side of. */
  layer: number;
  /** Deepest point below the slab (below the height of level 0). */
  slab: number;
}

/**
 * Per triangle of the pose, what every vertex measured against it needs (the solved measure
 * below keeps the same terms): the unit front normal (0–2), the two edge vectors from the first
 * vertex (3–8), their dot products `uu`, `uw`, `ww` (9–11), the denominator `uu · ww − uw²`
 * (12; 0 marks a triangle with no normal or no area, which is skipped), and the factors turning
 * the barycentric coordinates of b, c and a into distances from the opposite edges (13–15).
 */
const MESH_STRIDE = 16;

function meshTerms(
  mesh: PenetrationMesh,
  rig: PenetrationRig,
  pt: (v: number, k: number) => number,
  tv: Float64Array,
): void {
  for (const g of rig.targets) {
    const i0 = mesh.indexStart[g]!;
    const i1 = i0 + mesh.indexCount[g]!;
    for (let i = i0; i < i1; i += 3) {
      const T = (i / 3) * MESH_STRIDE;
      const a = mesh.index[i]!;
      const b = mesh.index[i + 1]!;
      const c = mesh.index[i + 2]!;
      const ux = pt(b, 0) - pt(a, 0);
      const uy = pt(b, 1) - pt(a, 1);
      const uz = pt(b, 2) - pt(a, 2);
      const wx = pt(c, 0) - pt(a, 0);
      const wy = pt(c, 1) - pt(a, 1);
      const wz = pt(c, 2) - pt(a, 2);
      // Front normal in plane space (x, y, height); the mesh's winding faces the front.
      const nx = uy * wz - uz * wy;
      const ny = uz * wx - ux * wz;
      const nz = ux * wy - uy * wx;
      const len = Math.hypot(nx, ny, nz);
      const uu = ux * ux + uy * uy + uz * uz;
      const uw = ux * wx + uy * wy + uz * wz;
      const ww = wx * wx + wy * wy + wz * wz;
      const den = uu * ww - uw * uw;
      if (len === 0 || den <= 0) {
        tv[T + 12] = 0;
        continue;
      }
      tv[T] = nx / len;
      tv[T + 1] = ny / len;
      tv[T + 2] = nz / len;
      tv[T + 3] = ux;
      tv[T + 4] = uy;
      tv[T + 5] = uz;
      tv[T + 6] = wx;
      tv[T + 7] = wy;
      tv[T + 8] = wz;
      tv[T + 9] = uu;
      tv[T + 10] = uw;
      tv[T + 11] = ww;
      tv[T + 12] = den;
      // Height over each edge = 2 · area / edge length; 2 · area = √den.
      const area2 = Math.sqrt(den);
      tv[T + 13] = area2 / Math.sqrt(ww);
      tv[T + 14] = area2 / Math.sqrt(uu);
      tv[T + 15] = area2 / Math.sqrt(uu - 2 * uw + ww);
    }
  }
}

/**
 * Depth to which a point must be found before the search radius doubles: a pair's deepest point
 * within radius R is its depth when it lies in the inner half (≤ R/2); deeper, the radius
 * doubles (to at most METRIC_PENETRATION_REACH) and the pair is measured again. Starting at
 * METRIC_PENETRATION_NEAR, a point counts only when the paper reaching it passes near the plane,
 * so paper far off on the other side of a facet's plane is not mistaken for a crossing, and a
 * crossing's depth is not cut off at the starting radius.
 */
function widened(depthWithin: (r: number) => number): number {
  let r = METRIC_PENETRATION_NEAR;
  let d = depthWithin(r);
  while (d > r / 2 && r < METRIC_PENETRATION_REACH) {
    r = Math.min(METRIC_PENETRATION_REACH, r * 2);
    d = depthWithin(r);
  }
  return d;
}

/**
 * Brings the pose now in `mesh.positions` into the scratch: plane coordinates, the terms of every
 * target triangle and each facet's box. Returns the deepest point below the slab.
 */
function readPose(rig: PenetrationRig, mesh: PenetrationMesh, scratch: Scratch): number {
  const pos = mesh.positions;
  const s = mesh.sheetMeters;
  const base = mesh.baseMeters;
  const { q, tv, box } = scratch;
  // Plane coordinates in paper units: x = X / s, y = −Z / s, height = (Y − base) / s.
  let slab = 0;
  for (let v = 0; v < pos.length / 3; v++) {
    q[v * 3] = pos[v * 3]! / s;
    q[v * 3 + 1] = -pos[v * 3 + 2]! / s;
    q[v * 3 + 2] = (pos[v * 3 + 1]! - base) / s;
    slab = Math.max(slab, -q[v * 3 + 2]!);
  }
  if (rig.pairs.length === 0) return slab;
  meshTerms(mesh, rig, (v, k) => q[v * 3 + k]!, tv);
  // Each facet's bounding box, so a pair farther apart than the search radius is skipped.
  for (let f = 0; f < mesh.facets.length; f++) {
    box.fill(Infinity, f * 6, f * 6 + 3);
    box.fill(-Infinity, f * 6 + 3, f * 6 + 6);
    const v0 = mesh.vertexStart[f]!;
    for (let v = v0; v < v0 + mesh.vertexCount[f]!; v++) {
      for (let k = 0; k < 3; k++) {
        box[f * 6 + k] = Math.min(box[f * 6 + k]!, q[v * 3 + k]!);
        box[f * 6 + 3 + k] = Math.max(box[f * 6 + 3 + k]!, q[v * 3 + k]!);
      }
    }
  }
  return slab;
}

/**
 * One vertex against one triangle of the facet it must keep to one side of: its depth on the
 * wrong side when that is over `deepest` and at most `r` and the vertex lies over the triangle,
 * off every edge by the margin (a vertex on the fold line, shared in place by a facet at another
 * level, lies on the triangle's edge and is not over it); otherwise `deepest`.
 */
function deeper(
  q: Float64Array,
  tv: Float64Array,
  v: number,
  a: number,
  T: number,
  side: number,
  r: number,
  deepest: number,
): number {
  const qx = q[v]! - q[a]!;
  const qy = q[v + 1]! - q[a + 1]!;
  const qz = q[v + 2]! - q[a + 2]!;
  const depth = -(qx * tv[T]! + qy * tv[T + 1]! + qz * tv[T + 2]!) * side;
  if (depth <= deepest || depth > r) return deepest;
  const qu = qx * tv[T + 3]! + qy * tv[T + 4]! + qz * tv[T + 5]!;
  const qw = qx * tv[T + 6]! + qy * tv[T + 7]! + qz * tv[T + 8]!;
  const bu = (tv[T + 11]! * qu - tv[T + 10]! * qw) / tv[T + 12]!;
  const bw = (tv[T + 9]! * qw - tv[T + 10]! * qu) / tv[T + 12]!;
  if (
    bu * tv[T + 13]! <= METRIC_PENETRATION_EDGE ||
    bw * tv[T + 14]! <= METRIC_PENETRATION_EDGE ||
    (1 - bu - bw) * tv[T + 15]! <= METRIC_PENETRATION_EDGE
  )
    return deepest;
  return depth;
}

/** One pair's deepest wrong-side point within `r` of the other facet: every vertex, every triangle. */
function pairWithin(mesh: PenetrationMesh, scratch: Scratch, pr: Pair, r: number): number {
  const { q, tv, box } = scratch;
  for (let k = 0; k < 3; k++) {
    if (box[pr.f * 6 + k]! > box[pr.g * 6 + 3 + k]! + r) return 0;
    if (box[pr.g * 6 + k]! > box[pr.f * 6 + 3 + k]! + r) return 0;
  }
  const v0 = mesh.vertexStart[pr.f]! * 3;
  const v1 = v0 + mesh.vertexCount[pr.f]! * 3;
  const i0 = mesh.indexStart[pr.g]!;
  const i1 = i0 + mesh.indexCount[pr.g]!;
  let deepest = 0;
  for (let i = i0; i < i1; i += 3) {
    const T = (i / 3) * MESH_STRIDE;
    if (tv[T + 12] === 0) continue;
    const a = mesh.index[i]! * 3;
    for (let v = v0; v < v1; v += 3) deepest = deeper(q, tv, v, a, T, pr.side, r, deepest);
  }
  return deepest;
}

/**
 * The measure as it is defined: for every pair, every vertex of one facet against every triangle
 * of the other (over a triangle, kept METRIC_PENETRATION_EDGE off its edges, on the wrong side of
 * its plane, depth found by `widened`), and every vertex against the slab. `penetrationOf`
 * returns the same numbers and is the one to call; this one is what it is checked against.
 */
export function penetrationOfDirect(
  rig: PenetrationRig,
  mesh: PenetrationMesh,
  /** When given (length slots²), each pair's depth at `f · slots + g`. */
  byPair?: Float64Array,
): Penetration {
  const scratch = scratchFor(mesh);
  const slab = readPose(rig, mesh, scratch);
  let layer = 0;
  for (const pr of rig.pairs) {
    const d = widened((r) => pairWithin(mesh, scratch, pr, r));
    if (byPair) byPair[pr.f * mesh.facets.length + pr.g] = d;
    layer = Math.max(layer, d);
  }
  return { layer, slab };
}

/**
 * Sorts into a grid the vertices that one target facet's triangles are measured against in this
 * pose: those of its paired facets (`scratch.sideNow` holds each one's side, 0 for a facet left
 * out) that lie within METRIC_PENETRATION_NEAR of the target's box, in cells that wide. False
 * when the grid would have more than METRIC_PENETRATION_CELLS cells.
 */
function fillGrid(
  mesh: PenetrationMesh,
  scratch: Scratch,
  g: number,
  sources: readonly Pair[],
): boolean {
  const { q, box, grid, sideNow } = scratch;
  const h = METRIC_PENETRATION_NEAR;
  for (let k = 0; k < 3; k++) {
    grid.min[k] = box[g * 6 + k]! - h;
    grid.n[k] = Math.floor((box[g * 6 + 3 + k]! + h - grid.min[k]!) / h) + 1;
  }
  const nx = grid.n[0]!;
  const ny = grid.n[1]!;
  const nz = grid.n[2]!;
  const cells = nx * ny * nz;
  if (!(cells <= METRIC_PENETRATION_CELLS)) return false;
  if (grid.start.length < cells + 1) grid.start = new Int32Array(cells + 1);
  const start = grid.start;
  start.fill(0, 0, cells + 1);
  // A vertex's cell, or −1 outside the grid.
  const cellOf = (v: number): number => {
    const x = Math.floor((q[v * 3]! - grid.min[0]!) / h);
    const y = Math.floor((q[v * 3 + 1]! - grid.min[1]!) / h);
    const z = Math.floor((q[v * 3 + 2]! - grid.min[2]!) / h);
    return x < 0 || y < 0 || z < 0 || x >= nx || y >= ny || z >= nz ? -1 : x + nx * (y + ny * z);
  };
  for (const pr of sources) {
    if (sideNow[pr.f] === 0) continue;
    const v0 = mesh.vertexStart[pr.f]!;
    for (let v = v0; v < v0 + mesh.vertexCount[pr.f]!; v++) {
      const c = cellOf(v);
      if (c >= 0) start[c + 1]!++;
    }
  }
  // `start[c + 1]` becomes where cell c's next entry goes, and ends as where cell c + 1 begins.
  for (let c = 0; c < cells; c++) start[c + 1] = start[c + 1]! + start[c]!;
  for (let c = cells; c > 0; c--) start[c] = start[c - 1]!;
  for (const pr of sources) {
    if (sideNow[pr.f] === 0) continue;
    const v0 = mesh.vertexStart[pr.f]!;
    for (let v = v0; v < v0 + mesh.vertexCount[pr.f]!; v++) {
      const c = cellOf(v);
      if (c < 0) continue;
      grid.verts[start[c + 1]!] = v;
      start[c + 1] = start[c + 1]! + 1;
    }
  }
  return true;
}

/** Marks in `scratch.moved` the facets whose vertices are not where the last measured pose had them. */
function markMoved(rig: PenetrationRig, mesh: PenetrationMesh, scratch: Scratch): void {
  const { q, prev, moved } = scratch;
  if (scratch.prevRig !== rig) {
    moved.fill(1);
  } else {
    for (let f = 0; f < mesh.facets.length; f++) {
      const i0 = mesh.vertexStart[f]! * 3;
      const i1 = i0 + mesh.vertexCount[f]! * 3;
      let same = true;
      for (let i = i0; i < i1 && same; i++) same = q[i] === prev[i];
      moved[f] = same ? 0 : 1;
    }
  }
  prev.set(q);
  scratch.prevRig = rig;
}

/**
 * Measures the pose now in `mesh.positions`: for every pair, the vertices of one facet against
 * the triangles of the other (over a triangle, kept METRIC_PENETRATION_EDGE off its edges, on
 * the wrong side of its plane, depth found by `widened`), and every vertex against the slab.
 *
 * It returns what `penetrationOfDirect` does, found with less work. Within the first search
 * radius a vertex that counts lies in the box of its triangle moved by that radius along its
 * normal, so each triangle of a facet asks a grid of the paired facets' vertices for those in
 * that box, instead of every pair walking every vertex. A pair of facets that are both where the last pose measured
 * with this rig had them keeps the depth found then. A pair found deeper than half the radius,
 * whose search must widen, is measured again by the direct loop, and so are a facet's pairs
 * when its box is too large for the grid.
 */
export function penetrationOf(
  rig: PenetrationRig,
  mesh: PenetrationMesh,
  /** When given (length slots²), each pair's depth at `f · slots + g`. */
  byPair?: Float64Array,
): Penetration {
  const scratch = scratchFor(mesh);
  const slab = readPose(rig, mesh, scratch);
  if (rig.pairs.length === 0) return { layer: 0, slab };
  markMoved(rig, mesh, scratch);
  const { q, tv, grid, best, slotOf, sideNow, moved } = scratch;
  const r = METRIC_PENETRATION_NEAR;
  const slots = mesh.facets.length;
  const cell = (x: number, k: number): number =>
    Math.min(grid.n[k]! - 1, Math.max(0, Math.floor((x - grid.min[k]!) / r)));
  for (const { g, sources } of rig.byTarget) {
    // What must be measured again: every paired facet when this one moved, else those that did.
    let some = false;
    for (const pr of sources) {
      const again = moved[g] === 1 || moved[pr.f] === 1;
      sideNow[pr.f] = again ? pr.side : 0;
      if (again) {
        best[pr.f * slots + g] = 0;
        some = true;
      }
    }
    if (some && !fillGrid(mesh, scratch, g, sources)) {
      for (const pr of sources)
        if (sideNow[pr.f] !== 0) best[pr.f * slots + g] = pairWithin(mesh, scratch, pr, r);
      some = false;
    }
    if (some) {
      const nx = grid.n[0]!;
      const ny = grid.n[1]!;
      const i0 = mesh.indexStart[g]!;
      const i1 = i0 + mesh.indexCount[g]!;
      for (let i = i0; i < i1; i += 3) {
        const T = (i / 3) * MESH_STRIDE;
        if (tv[T + 12] === 0) continue;
        const a = mesh.index[i]! * 3;
        const b = mesh.index[i + 1]! * 3;
        const c = mesh.index[i + 2]! * 3;
        // A vertex that counts lies over the triangle, at most r off its plane: inside the box
        // of the triangle moved by r along its normal either way.
        const rx = Math.abs(tv[T]!) * r + METRIC_PENETRATION_EDGE;
        const ry = Math.abs(tv[T + 1]!) * r + METRIC_PENETRATION_EDGE;
        const rz = Math.abs(tv[T + 2]!) * r + METRIC_PENETRATION_EDGE;
        const x0 = cell(Math.min(q[a]!, q[b]!, q[c]!) - rx, 0);
        const x1 = cell(Math.max(q[a]!, q[b]!, q[c]!) + rx, 0);
        const y0 = cell(Math.min(q[a + 1]!, q[b + 1]!, q[c + 1]!) - ry, 1);
        const y1 = cell(Math.max(q[a + 1]!, q[b + 1]!, q[c + 1]!) + ry, 1);
        const z0 = cell(Math.min(q[a + 2]!, q[b + 2]!, q[c + 2]!) - rz, 2);
        const z1 = cell(Math.max(q[a + 2]!, q[b + 2]!, q[c + 2]!) + rz, 2);
        for (let z = z0; z <= z1; z++) {
          for (let y = y0; y <= y1; y++) {
            const row = nx * (y + ny * z);
            const e1 = grid.start[row + x1 + 1]!;
            for (let e = grid.start[row + x0]!; e < e1; e++) {
              const v = grid.verts[e]!;
              const f = slotOf[v]!;
              const k = f * slots + g;
              best[k] = deeper(q, tv, v * 3, a, T, sideNow[f]!, r, best[k]!);
            }
          }
        }
      }
    }
    for (const pr of sources) sideNow[pr.f] = 0;
  }
  let layer = 0;
  for (const pr of rig.pairs) {
    let d = best[pr.f * slots + pr.g]!;
    if (d > r / 2) d = widened((w) => pairWithin(mesh, scratch, pr, w));
    if (byPair) byPair[pr.f * slots + pr.g] = d;
    layer = Math.max(layer, d);
  }
  return { layer, slab };
}

interface Scratch {
  /** Vertex positions in plane coordinates, paper units. */
  q: Float64Array;
  tv: Float64Array;
  /** Per slot: min x, y, height, then max. */
  box: Float64Array;
  /** Per vertex: its slot. */
  slotOf: Int32Array;
  /** Per ordered slot pair: the deepest point found within the first search radius. */
  best: Float64Array;
  /** Per slot, while one target facet is measured: its side there, 0 when it is left out. */
  sideNow: Int8Array;
  /** The last pose measured and the rig it was measured with, and per slot whether it has moved since. */
  prev: Float64Array;
  prevRig: PenetrationRig | null;
  moved: Uint8Array;
  /** Vertices by cell: the grid's corner and cell counts, then each cell's entries. */
  grid: { min: Float64Array; n: Int32Array; start: Int32Array; verts: Int32Array };
}

const scratchCache = new WeakMap<PenetrationMesh, Scratch>();

function scratchFor(mesh: PenetrationMesh): Scratch {
  let sc = scratchCache.get(mesh);
  if (!sc) {
    const vertices = mesh.positions.length / 3;
    const slotOf = new Int32Array(vertices).fill(-1);
    for (let f = 0; f < mesh.facets.length; f++)
      slotOf.fill(f, mesh.vertexStart[f]!, mesh.vertexStart[f]! + mesh.vertexCount[f]!);
    sc = {
      q: new Float64Array(mesh.positions.length),
      tv: new Float64Array((mesh.index.length / 3) * MESH_STRIDE),
      box: new Float64Array(mesh.facets.length * 6),
      slotOf,
      best: new Float64Array(mesh.facets.length ** 2),
      sideNow: new Int8Array(mesh.facets.length),
      prev: new Float64Array(mesh.positions.length),
      prevRig: null,
      moved: new Uint8Array(mesh.facets.length),
      grid: {
        min: new Float64Array(3),
        n: new Int32Array(3),
        start: new Int32Array(1),
        verts: new Int32Array(vertices),
      },
    };
    scratchCache.set(mesh, sc);
  }
  return sc;
}

// --- Passing through -----------------------------------------------------------------------------

/** Triangles and vertices of a mesh by facet, for `passThrough`. */
export interface ThroughMesh {
  /** Facet count. */
  facets: number;
  /** Per facet: its vertex ids (CSR: `vertStart`, `verts`). */
  vertStart: Int32Array;
  verts: Int32Array;
  /** Per facet: its triangles, three vertex ids each (CSR over triangles: `triStart`, `tri`). */
  triStart: Int32Array;
  tri: Int32Array;
}

/** The drawn mesh (`PenetrationMesh`) by facet. */
export function throughOfDrawn(mesh: PenetrationMesh): ThroughMesh {
  const n = mesh.facets.length;
  const vertStart = new Int32Array(n + 1);
  const triStart = new Int32Array(n + 1);
  const verts: number[] = [];
  for (let f = 0; f < n; f++) {
    vertStart[f] = verts.length;
    for (let v = 0; v < mesh.vertexCount[f]!; v++) verts.push(mesh.vertexStart[f]! + v);
    triStart[f] = mesh.indexStart[f]! / 3;
  }
  vertStart[n] = verts.length;
  triStart[n] = (mesh.indexStart[n - 1]! + mesh.indexCount[n - 1]!) / 3;
  return {
    facets: n,
    vertStart,
    verts: Int32Array.from(verts),
    triStart,
    tri: Int32Array.from(mesh.index),
  };
}

/** One crossing: a vertex of `f` passed through a triangle of `g`. */
export interface Through {
  f: number;
  g: number;
}

/**
 * The direct test of paper passing through paper, between two poses `a` and `b` (xyz per vertex,
 * paper units: the sheet is 1 wide) of a mesh: a vertex of one facet whose signed distance to a
 * triangle of another changes sign while its crossing point lies inside that triangle (off its
 * edges by `margin` in barycentric terms), the triangle and the vertex both moving straight from
 * `a` to `b`. Unlike the layer measure it needs no order to keep: paper that turns round other
 * paper (a reverse fold's tip, a flap that passes over a layer it ends under) is clean however
 * its sides change, and paper that goes through anything is caught. A vertex of the triangle
 * itself, and distances under `still` (paper units; coincident layers on ideal paper), are
 * skipped. Returns every (f, g) facet pair that crossed, each once, by f and then g.
 *
 * It tests vertices against triangles only. Two facets that cross edge through edge, with no
 * vertex of either passing through a face of the other, are not found. On the drawn mesh, whose
 * facets are cut into a fine grid, a crossing without such a vertex is unlikely; on a mesh of a
 * few large triangles it is the usual way two of them cross, so the verdict on a motion is taken
 * on the drawn mesh, never on a coarse one.
 *
 * Given a mesh, it tests every vertex against every triangle of every other facet whose boxes
 * meet: the definition, and right for the solver's meshes of a few hundred triangles. Given a
 * rig (`throughRig`), it finds the same vertex and triangle pairs through box trees and returns
 * the same list; the drawn mesh needs that.
 */
export function passThrough(
  mesh: ThroughMesh | ThroughRig,
  a: ArrayLike<number>,
  b: ArrayLike<number>,
  margin: number,
  still: number,
): Through[] {
  if ('trees' in mesh) return passThroughTree(mesh, a, b, margin, still);
  const n = mesh.facets;
  const nT = mesh.tri.length / 3;
  // Per triangle: unit normals and plane offsets in both poses, and its box over both.
  const tn = new Float64Array(nT * 8);
  const tb = new Float64Array(nT * 6);
  for (let t = 0; t < nT; t++) {
    planeOf(a, mesh.tri, t, tn, t * 8);
    planeOf(b, mesh.tri, t, tn, t * 8 + 4);
    tb.fill(Infinity, t * 6, t * 6 + 3);
    tb.fill(-Infinity, t * 6 + 3, t * 6 + 6);
    for (let c = 0; c < 3; c++) {
      const v = mesh.tri[t * 3 + c]! * 3;
      for (let k = 0; k < 3; k++) {
        tb[t * 6 + k] = Math.min(tb[t * 6 + k]!, a[v + k]!, b[v + k]!);
        tb[t * 6 + 3 + k] = Math.max(tb[t * 6 + 3 + k]!, a[v + k]!, b[v + k]!);
      }
    }
  }
  const fb = new Float64Array(n * 6);
  for (let f = 0; f < n; f++) {
    fb.fill(Infinity, f * 6, f * 6 + 3);
    fb.fill(-Infinity, f * 6 + 3, f * 6 + 6);
    for (let t = mesh.triStart[f]!; t < mesh.triStart[f + 1]!; t++) {
      for (let k = 0; k < 3; k++) {
        fb[f * 6 + k] = Math.min(fb[f * 6 + k]!, tb[t * 6 + k]!);
        fb[f * 6 + 3 + k] = Math.max(fb[f * 6 + 3 + k]!, tb[t * 6 + 3 + k]!);
      }
    }
  }
  const out: Through[] = [];
  const P = new Float64Array(9);
  for (let f = 0; f < n; f++) {
    for (let g = 0; g < n; g++) {
      if (f === g || apart6(fb, f, fb, g)) continue;
      let hit = false;
      for (let t = mesh.triStart[g]!; t < mesh.triStart[g + 1]! && !hit; t++) {
        if (apart6(fb, f, tb, t)) continue;
        const i0 = mesh.tri[t * 3]!;
        const i1 = mesh.tri[t * 3 + 1]!;
        const i2 = mesh.tri[t * 3 + 2]!;
        const T = t * 8;
        for (let i = mesh.vertStart[f]!; i < mesh.vertStart[f + 1]! && !hit; i++) {
          const v = mesh.verts[i]!;
          if (v === i0 || v === i1 || v === i2) continue;
          const o = v * 3;
          // The vertex's swept box against the triangle's.
          if (
            Math.max(a[o]!, b[o]!) < tb[t * 6]! ||
            Math.min(a[o]!, b[o]!) > tb[t * 6 + 3]! ||
            Math.max(a[o + 1]!, b[o + 1]!) < tb[t * 6 + 1]! ||
            Math.min(a[o + 1]!, b[o + 1]!) > tb[t * 6 + 4]! ||
            Math.max(a[o + 2]!, b[o + 2]!) < tb[t * 6 + 2]! ||
            Math.min(a[o + 2]!, b[o + 2]!) > tb[t * 6 + 5]!
          )
            continue;
          const d0 = a[o]! * tn[T]! + a[o + 1]! * tn[T + 1]! + a[o + 2]! * tn[T + 2]! - tn[T + 3]!;
          const d1 =
            b[o]! * tn[T + 4]! + b[o + 1]! * tn[T + 5]! + b[o + 2]! * tn[T + 6]! - tn[T + 7]!;
          if (!(Math.abs(d0) > still && Math.abs(d1) > still && d0 * d1 < 0)) continue;
          // Where the vertex meets the triangle's plane, on the straight paths between the poses.
          const s = d0 / (d0 - d1);
          for (let k = 0; k < 3; k++) {
            P[k] = a[i0 * 3 + k]! + s * (b[i0 * 3 + k]! - a[i0 * 3 + k]!);
            P[3 + k] = a[i1 * 3 + k]! + s * (b[i1 * 3 + k]! - a[i1 * 3 + k]!);
            P[6 + k] = a[i2 * 3 + k]! + s * (b[i2 * 3 + k]! - a[i2 * 3 + k]!);
          }
          const x = a[o]! + s * (b[o]! - a[o]!);
          const y = a[o + 1]! + s * (b[o + 1]! - a[o + 1]!);
          const z = a[o + 2]! + s * (b[o + 2]! - a[o + 2]!);
          if (insideTriangle(P, x, y, z, margin)) hit = true;
        }
      }
      if (hit) out.push({ f, g });
    }
  }
  return out;
}

/**
 * What `passThrough` keeps for one mesh to find its candidates through box trees: who owns each
 * triangle, the triangles' planes and boxes, a tree over the triangles that moved between the
 * two poses and one over those that did not, and the second pose of the last call.
 */
export interface ThroughRig {
  mesh: ThroughMesh;
  /** Per triangle: its facet, or -1 for a triangle outside every facet's range (never tested). */
  triFacet: Int32Array;
  /** Per triangle: unit normal and plane offset in each pose (8), its box over both (6), and
   * that box's center (3). */
  tn: Float64Array;
  tb: Float64Array;
  center: Float64Array;
  /** Per facet: its box. */
  fb: Float64Array;
  /** Per triangle: 1 when any of its corners differs between the two poses; this call and last. */
  triMoved: Uint8Array;
  prevMoved: Uint8Array;
  /** The last call's second pose. */
  prevB: Float32Array | null;
  /** The tree over the moved triangles, then the one over the still ones. */
  trees: [BoxTree, BoxTree];
  /** Per facet pair: crossed in this call; boxes apart (or the same facet). */
  hit: Uint8Array;
  apart: Uint8Array;
  /** The last call: triangles that moved, and whether the still triangles' tree was kept. */
  moved: number;
  kept: boolean;
}

/** A rig for `passThrough` on `mesh`: pass it in the mesh's place. */
export function throughRig(mesh: ThroughMesh): ThroughRig {
  const nT = mesh.tri.length / 3;
  const triFacet = new Int32Array(nT).fill(-1);
  for (let f = 0; f < mesh.facets; f++)
    for (let t = mesh.triStart[f]!; t < mesh.triStart[f + 1]!; t++) triFacet[t] = f;
  return {
    mesh,
    triFacet,
    tn: new Float64Array(nT * 8),
    tb: new Float64Array(nT * 6),
    center: new Float64Array(nT * 3),
    fb: new Float64Array(mesh.facets * 6),
    triMoved: new Uint8Array(nT),
    prevMoved: new Uint8Array(nT),
    prevB: null,
    trees: [boxTree(nT), boxTree(nT)],
    hit: new Uint8Array(mesh.facets * mesh.facets),
    apart: new Uint8Array(mesh.facets * mesh.facets),
    moved: 0,
    kept: false,
  };
}

/**
 * `passThrough` with its candidates found through the rig's trees. Every test a vertex and a
 * triangle go through is the direct loop's, expression for expression; only the way the pairs
 * are found differs:
 *   - a tree over the triangles' boxes is asked with each vertex's box over the two poses. That
 *     box-against-box test is the direct loop's innermost filter, so every pair it goes on to
 *     test is found; its two facet-level box tests are kept as filters after it;
 *   - a vertex and a triangle that are both unmoved between the poses are skipped. Their two
 *     signed distances are then the same number, and a number times itself is never negative.
 *     "Unmoved" is `===` on every coordinate: NaN counts as moved, and zeros of either sign give
 *     distances that differ at most in the sign of an exact zero, which `still` already drops.
 *     The moved and the unmoved triangles have a tree each; an unmoved vertex asks the first only;
 *   - planes, boxes and the tree of the unmoved triangles are kept from the last call when this
 *     call's first pose is, value for value, that call's second and the same triangles are
 *     unmoved again; otherwise everything is made afresh;
 *   - only triangles inside a facet's range are in a tree, as only those are in the direct loop.
 * A facet pair that has crossed is not tested again (the direct loop's early exit).
 */
function passThroughTree(
  r: ThroughRig,
  a: ArrayLike<number>,
  b: ArrayLike<number>,
  margin: number,
  still: number,
): Through[] {
  const mesh = r.mesh;
  const n = mesh.facets;
  const tri = mesh.tri;
  const first = mesh.triStart[0]!;
  const end = mesh.triStart[n]!;
  const { tn, tb, fb, triMoved, prevMoved, hit, apart, center, triFacet } = r;
  // Which triangles moved. When this call starts where the last one ended and the same triangles
  // are unmoved again, those have not moved since their boxes, planes and tree were made.
  let reuse = r.prevB !== null && r.prevB.length === a.length;
  if (reuse) {
    const pb = r.prevB!;
    for (let i = 0; i < pb.length; i++) {
      if (pb[i] !== a[i]) {
        reuse = false;
        break;
      }
    }
  }
  let movedCount = 0;
  for (let t = first; t < end; t++) {
    let moved = 0;
    for (let c = 0; c < 3 && !moved; c++) {
      const v = tri[t * 3 + c]! * 3;
      if (a[v] !== b[v] || a[v + 1] !== b[v + 1] || a[v + 2] !== b[v + 2]) moved = 1;
    }
    triMoved[t] = moved;
    movedCount += moved;
    if (moved !== prevMoved[t]) reuse = false;
  }
  for (let t = first; t < end; t++) {
    if (reuse && !triMoved[t]) continue;
    planeOf(a, tri, t, tn, t * 8);
    planeOf(b, tri, t, tn, t * 8 + 4);
    const B = t * 6;
    tb[B] = tb[B + 1] = tb[B + 2] = Infinity;
    tb[B + 3] = tb[B + 4] = tb[B + 5] = -Infinity;
    for (let c = 0; c < 3; c++) {
      const v = tri[t * 3 + c]! * 3;
      for (let k = 0; k < 3; k++) {
        tb[B + k] = Math.min(tb[B + k]!, a[v + k]!, b[v + k]!);
        tb[B + 3 + k] = Math.max(tb[B + 3 + k]!, a[v + k]!, b[v + k]!);
      }
    }
    for (let k = 0; k < 3; k++) center[t * 3 + k] = (tb[B + k]! + tb[B + 3 + k]!) / 2;
  }
  for (let f = 0; f < n; f++) {
    fb.fill(Infinity, f * 6, f * 6 + 3);
    fb.fill(-Infinity, f * 6 + 3, f * 6 + 6);
    for (let t = mesh.triStart[f]!; t < mesh.triStart[f + 1]!; t++) {
      for (let k = 0; k < 3; k++) {
        fb[f * 6 + k] = Math.min(fb[f * 6 + k]!, tb[t * 6 + k]!);
        fb[f * 6 + 3 + k] = Math.max(fb[f * 6 + 3 + k]!, tb[t * 6 + 3 + k]!);
      }
    }
  }
  for (let f = 0; f < n; f++)
    for (let g = 0; g < n; g++) apart[f * n + g] = f === g || apart6(fb, f, fb, g) ? 1 : 0;
  // A tree over the moved triangles and one over the still ones. A still vertex can only be
  // crossed by a moved triangle, so it asks the first alone.
  let m = 0;
  for (let t = first; t < end; t++) if (triMoved[t]) r.trees[0].order[m++] = t;
  buildBoxTree(r.trees[0], tb, center, movedCount);
  if (!reuse) {
    m = 0;
    for (let t = first; t < end; t++) if (!triMoved[t]) r.trees[1].order[m++] = t;
    buildBoxTree(r.trees[1], tb, center, end - first - movedCount);
  }
  r.moved = movedCount;
  r.kept = reuse;
  prevMoved.set(triMoved);
  if (!r.prevB || r.prevB.length !== b.length) r.prevB = new Float32Array(b.length);
  r.prevB.set(b);
  hit.fill(0);
  const P = new Float64Array(9);
  for (let f = 0; f < n; f++) {
    for (let i = mesh.vertStart[f]!; i < mesh.vertStart[f + 1]!; i++) {
      const v = mesh.verts[i]!;
      const o = v * 3;
      const ax = a[o]!;
      const ay = a[o + 1]!;
      const az = a[o + 2]!;
      const bx = b[o]!;
      const by = b[o + 1]!;
      const bz = b[o + 2]!;
      const vMoved = ax !== bx || ay !== by || az !== bz;
      const x0 = Math.min(ax, bx);
      const x1 = Math.max(ax, bx);
      const y0 = Math.min(ay, by);
      const y1 = Math.max(ay, by);
      const z0 = Math.min(az, bz);
      const z1 = Math.max(az, bz);
      for (let w = 0; w < (vMoved ? 2 : 1); w++) {
        const tree = r.trees[w]!;
        const count = askBoxTree(tree, x0, y0, z0, x1, y1, z1);
        const found = tree.found;
        for (let q = 0; q < count; q++) {
          const t = found[q]!;
          const g = triFacet[t]!;
          // The direct loop's facet-level filter (and f === g), and its early exit.
          if (apart[f * n + g] || hit[f * n + g]) continue;
          const i0 = tri[t * 3]!;
          const i1 = tri[t * 3 + 1]!;
          const i2 = tri[t * 3 + 2]!;
          if (v === i0 || v === i1 || v === i2) continue;
          // The vertex's swept box against the triangle's.
          if (
            x1 < tb[t * 6]! ||
            x0 > tb[t * 6 + 3]! ||
            y1 < tb[t * 6 + 1]! ||
            y0 > tb[t * 6 + 4]! ||
            z1 < tb[t * 6 + 2]! ||
            z0 > tb[t * 6 + 5]!
          )
            continue;
          // The direct loop's facet-against-triangle filter.
          if (apart6(fb, f, tb, t)) continue;
          const T = t * 8;
          const d0 = a[o]! * tn[T]! + a[o + 1]! * tn[T + 1]! + a[o + 2]! * tn[T + 2]! - tn[T + 3]!;
          const d1 =
            b[o]! * tn[T + 4]! + b[o + 1]! * tn[T + 5]! + b[o + 2]! * tn[T + 6]! - tn[T + 7]!;
          if (!(Math.abs(d0) > still && Math.abs(d1) > still && d0 * d1 < 0)) continue;
          // Where the vertex meets the triangle's plane, on the straight paths between the poses.
          const s = d0 / (d0 - d1);
          for (let k = 0; k < 3; k++) {
            P[k] = a[i0 * 3 + k]! + s * (b[i0 * 3 + k]! - a[i0 * 3 + k]!);
            P[3 + k] = a[i1 * 3 + k]! + s * (b[i1 * 3 + k]! - a[i1 * 3 + k]!);
            P[6 + k] = a[i2 * 3 + k]! + s * (b[i2 * 3 + k]! - a[i2 * 3 + k]!);
          }
          const x = a[o]! + s * (b[o]! - a[o]!);
          const y = a[o + 1]! + s * (b[o + 1]! - a[o + 1]!);
          const z = a[o + 2]! + s * (b[o + 2]! - a[o + 2]!);
          if (insideTriangle(P, x, y, z, margin)) hit[f * n + g] = 1;
        }
      }
    }
  }
  const out: Through[] = [];
  for (let f = 0; f < n; f++) for (let g = 0; g < n; g++) if (hit[f * n + g]) out.push({ f, g });
  return out;
}

/** True when box i of `p` and box j of `q` (min xyz, then max xyz) do not meet. */
const apart6 = (p: Float64Array, i: number, q: Float64Array, j: number): boolean =>
  p[i * 6]! > q[j * 6 + 3]! ||
  q[j * 6]! > p[i * 6 + 3]! ||
  p[i * 6 + 1]! > q[j * 6 + 4]! ||
  q[j * 6 + 1]! > p[i * 6 + 4]! ||
  p[i * 6 + 2]! > q[j * 6 + 5]! ||
  q[j * 6 + 2]! > p[i * 6 + 5]!;

/** Writes triangle t's unit front normal and plane offset (n · p0) in pose x at out[o..o+3]. */
function planeOf(x: ArrayLike<number>, tri: Int32Array, t: number, out: Float64Array, o: number) {
  const i0 = tri[t * 3]! * 3;
  const i1 = tri[t * 3 + 1]! * 3;
  const i2 = tri[t * 3 + 2]! * 3;
  const ux = x[i1]! - x[i0]!;
  const uy = x[i1 + 1]! - x[i0 + 1]!;
  const uz = x[i1 + 2]! - x[i0 + 2]!;
  const wx = x[i2]! - x[i0]!;
  const wy = x[i2 + 1]! - x[i0 + 1]!;
  const wz = x[i2 + 2]! - x[i0 + 2]!;
  const nx = uy * wz - uz * wy;
  const ny = uz * wx - ux * wz;
  const nz = ux * wy - uy * wx;
  const l = Math.hypot(nx, ny, nz) || 1;
  out[o] = nx / l;
  out[o + 1] = ny / l;
  out[o + 2] = nz / l;
  out[o + 3] = (x[i0]! * nx + x[i0 + 1]! * ny + x[i0 + 2]! * nz) / l;
}

/** True when (x, y, z), on the plane of triangle P (9 numbers), lies inside it by `margin`. */
function insideTriangle(P: Float64Array, x: number, y: number, z: number, margin: number) {
  const ux = P[3]! - P[0]!;
  const uy = P[4]! - P[1]!;
  const uz = P[5]! - P[2]!;
  const wx = P[6]! - P[0]!;
  const wy = P[7]! - P[1]!;
  const wz = P[8]! - P[2]!;
  const qx = x - P[0]!;
  const qy = y - P[1]!;
  const qz = z - P[2]!;
  const uu = ux * ux + uy * uy + uz * uz;
  const uw = ux * wx + uy * wy + uz * wz;
  const ww = wx * wx + wy * wy + wz * wz;
  const qu = qx * ux + qy * uy + qz * uz;
  const qw = qx * wx + qy * wy + qz * wz;
  const den = uu * ww - uw * uw;
  if (den <= 0) return false;
  const bu = (ww * qu - uw * qw) / den;
  const bw = (uu * qw - uw * qu) / den;
  return bu > margin && bw > margin && 1 - bu - bw > margin;
}
