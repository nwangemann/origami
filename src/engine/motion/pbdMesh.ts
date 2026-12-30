// The coarse mesh of a prepared (guided or solved) phase, the angles across its edges, and the
// phase's problem: where the paper starts and ends, its pins and its crease targets. Playback, the
// guides and the solver (`pbd.ts`) share it, so nothing here solves. Positions are plane space in
// paper units: (x, y) in the plane, z = height above level 0.
//
// A phase's facets as they are at that phase (`coarse.ts`: final facets not yet parted by a crease
// are merged back into the facet they were cut from), fan-triangulated, sharing vertex ids. Every
// mesh edge is a crease (between two facets), a boundary (one triangle) or a diagonal (inside a
// facet).
import { K_CREASE, K_FACET, PBD_DEGENERATE, SNAP } from '../constants.ts';
import { apply } from '../geom/iso.ts';
import { VertexRegistry } from '../geom/registry.ts';
import { overlaps } from '../geom/poly.ts';
import { facetOf, planePoly, rankOf, xfOf } from '../state.ts';
import type { Model, Phase, Vec2 } from '../types.ts';
import { levelsOf } from './levels.ts';

export const EDGE_CREASE = 0;
export const EDGE_BOUNDARY = 1;
export const EDGE_DIAGONAL = 2;

/** The coarse solver mesh of a solved phase (its facets at that phase). */
export interface PbdMesh {
  vertexCount: number;
  /** Paper (u, v) per vertex. */
  paper: Float64Array;
  /**
   * Facet ids of the phase's view (`coarse.ts`): final leaves, or the facet a set of them was cut
   * from; `triFacet` holds indices into this list ("slots").
   */
  facets: number[];
  /** Per slot: the model's final leaves it stands for (render points map through these). */
  members: number[][];
  /** Three vertex ids per triangle, counter-clockwise in paper space (so the normal is the front). */
  tri: Int32Array;
  triFacet: Int32Array;
  /** Per slot: first triangle and triangle count. */
  facetTriStart: Int32Array;
  facetTriCount: Int32Array;
  /** Vertex → incident slots (CSR). */
  vertFacetStart: Int32Array;
  vertFacets: Int32Array;
  /** Two vertex ids per edge. */
  edgeV: Int32Array;
  edgeType: Uint8Array;
  /** Crease id of a crease edge, else −1. */
  edgeCrease: Int32Array;
  /** Paper length of each edge. */
  edgeRest: Float64Array;
  /**
   * Dihedral elements, one per edge with two triangles: (a, b, c, d) with a→b the shared edge, c
   * the third vertex of the first triangle (on the right of a→b in paper space) and d of the
   * second. Their signed angle is the crease's fold angle: + when the fronts close.
   */
  hingeV: Int32Array;
  hingeEdge: Int32Array;
  /** Crease id, or −1 for a diagonal (or a crease edge the model does not list). */
  hingeCrease: Int32Array;
  hingeIsCrease: Uint8Array;
  /** Facets fanned from an added center vertex (every facet). */
  centered: number[];
  /** Edges of each type, for printouts. */
  counts: { crease: number; boundary: number; diagonal: number; tJunctions: number };
}

const cross2 = (o: Vec2, a: Vec2, b: Vec2): number =>
  (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);

/** The ring's vertices from index `from` to index `to`, both included, going forward. */
function sideOf(ring: readonly number[], from: number, to: number): number[] {
  const out: number[] = [];
  for (let k = from; ; k = (k + 1) % ring.length) {
    out.push(ring[k]!);
    if (k === to) break;
  }
  return out;
}

/** True when `p` lies strictly inside segment a–b (within SNAP of the line). */
function onSegmentInterior(a: Vec2, b: Vec2, p: Vec2): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len2 = dx * dx + dy * dy;
  if (len2 === 0) return -1;
  const t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2;
  if (t <= SNAP || t >= 1 - SNAP) return -1;
  const dist = Math.abs(dx * (p[1] - a[1]) - dy * (p[0] - a[0])) / Math.sqrt(len2);
  return dist <= SNAP * 10 ? t : -1;
}

/**
 * Builds the coarse mesh from a view's facets (`model.finalLeaves`) and creases; each facet
 * is fanned from an added center vertex, which rests at the facet's own level.
 */
function buildCoarseMesh(
  model: Model,
  centered: ReadonlySet<number>,
  members: readonly number[][],
  cuts: ReadonlyMap<number, readonly (readonly [Vec2, Vec2])[]> = new Map(),
): PbdMesh {
  const facets = [...model.finalLeaves];
  const reg = new VertexRegistry();
  const polys = facets.map((id) => facetOf(model.facets, id).poly.map((p) => reg.idOf(p)));
  // A cut's ends join the outline of the facet it crosses (and of any facet whose edge they lie
  // on), so the facet can be triangulated on each side of it.
  const cutIds = new Map(
    [...cuts].map(([id, segs]) => [id, segs.map(([a, b]) => [reg.idOf(a), reg.idOf(b)] as const)]),
  );
  // A vertex that lies inside another facet's edge (a T-junction) joins that facet's outline, so
  // the two sides share it.
  let tJunctions = 0;
  const pts = (): Vec2[] => reg.points;
  for (let f = 0; f < polys.length; f++) {
    const ring = polys[f]!;
    const out: number[] = [];
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i]!;
      const b = ring[(i + 1) % ring.length]!;
      out.push(a);
      const inside: [number, number][] = [];
      for (let v = 0; v < reg.size; v++) {
        if (v === a || v === b) continue;
        const t = onSegmentInterior(pts()[a]!, pts()[b]!, pts()[v]!);
        if (t > 0) inside.push([t, v]);
      }
      inside.sort((x, y) => x[0] - y[0]);
      for (const [, v] of inside) out.push(v);
      tJunctions += inside.length;
    }
    polys[f] = out;
  }
  // Fan triangulation from a corner whose fan has no flat triangle; else from an added centroid.
  const paper: number[] = reg.points.flatMap((p) => [p[0], p[1]]);
  const tri: number[] = [];
  const triFacet: number[] = [];
  const facetTriStart = new Int32Array(facets.length);
  const facetTriCount = new Int32Array(facets.length);
  const P = (v: number): Vec2 => [paper[v * 2]!, paper[v * 2 + 1]!];
  const fan = (ring: readonly number[], f: number): void => {
    const n = ring.length;
    let root = -1;
    for (let r = 0; r < n && root < 0 && !centered.has(facets[f]!); r++) {
      let ok = true;
      for (let j = 1; j + 1 < n && ok; j++) {
        const area = cross2(P(ring[r]!), P(ring[(r + j) % n]!), P(ring[(r + j + 1) % n]!));
        if (area <= PBD_DEGENERATE) ok = false;
      }
      if (ok) root = r;
    }
    if (root >= 0) {
      for (let j = 1; j + 1 < n; j++) {
        tri.push(ring[root]!, ring[(root + j) % n]!, ring[(root + j + 1) % n]!);
        triFacet.push(f);
      }
    } else {
      let cx = 0;
      let cy = 0;
      for (const v of ring) {
        cx += paper[v * 2]!;
        cy += paper[v * 2 + 1]!;
      }
      const c = paper.length / 2;
      paper.push(cx / n, cy / n);
      for (let j = 0; j < n; j++) {
        tri.push(c, ring[j]!, ring[(j + 1) % n]!);
        triFacet.push(f);
      }
    }
  };
  polys.forEach((ring, f) => {
    facetTriStart[f] = tri.length / 3;
    // Each cut splits the piece that holds both its ends; each piece is fanned on its own.
    let pieces: number[][] = [ring];
    for (const [a, b] of cutIds.get(facets[f]!) ?? []) {
      pieces = pieces.flatMap((piece) => {
        const i = piece.indexOf(a);
        const j = piece.indexOf(b);
        const n = piece.length;
        if (i < 0 || j < 0 || (i + 1) % n === j || (j + 1) % n === i) return [piece];
        return [sideOf(piece, i, j), sideOf(piece, j, i)];
      });
    }
    for (const piece of pieces) fan(piece, f);
    facetTriCount[f] = tri.length / 3 - facetTriStart[f]!;
  });
  const vertexCount = paper.length / 2;
  // Vertex → incident slots.
  const vf: Set<number>[] = Array.from({ length: vertexCount }, () => new Set<number>());
  for (let t = 0; t < triFacet.length; t++) {
    for (let k = 0; k < 3; k++) vf[tri[t * 3 + k]!]!.add(triFacet[t]!);
  }
  const vertFacetStart = new Int32Array(vertexCount + 1);
  const vertFacetsList: number[] = [];
  vf.forEach((s, v) => {
    vertFacetStart[v] = vertFacetsList.length;
    vertFacetsList.push(...s);
  });
  vertFacetStart[vertexCount] = vertFacetsList.length;
  // Edges and the triangles on each.
  const edgeKey = new Map<number, number>();
  const edgeV: number[] = [];
  const edgeTris: number[][] = [];
  for (let t = 0; t < triFacet.length; t++) {
    for (let k = 0; k < 3; k++) {
      const a = tri[t * 3 + k]!;
      const b = tri[t * 3 + ((k + 1) % 3)]!;
      const key = Math.min(a, b) * vertexCount + Math.max(a, b);
      let e = edgeKey.get(key);
      if (e === undefined) {
        e = edgeV.length / 2;
        edgeKey.set(key, e);
        edgeV.push(a, b);
        edgeTris.push([]);
      }
      edgeTris[e]!.push(t);
    }
  }
  const nE = edgeV.length / 2;
  const edgeType = new Uint8Array(nE);
  const edgeCrease = new Int32Array(nE).fill(-1);
  const edgeRest = new Float64Array(nE);
  const hingeV: number[] = [];
  const hingeEdge: number[] = [];
  const hingeCrease: number[] = [];
  const hingeIsCrease: number[] = [];
  const counts = { crease: 0, boundary: 0, diagonal: 0, tJunctions };
  const third = (t: number, a: number, b: number): number => {
    for (let k = 0; k < 3; k++) {
      const v = tri[t * 3 + k]!;
      if (v !== a && v !== b) return v;
    }
    throw new Error('pbd: degenerate triangle');
  };
  for (let e = 0; e < nE; e++) {
    let a = edgeV[e * 2]!;
    let b = edgeV[e * 2 + 1]!;
    edgeRest[e] = Math.hypot(paper[b * 2]! - paper[a * 2]!, paper[b * 2 + 1]! - paper[a * 2 + 1]!);
    const ts = edgeTris[e]!;
    if (ts.length > 2) throw new Error(`pbd: edge ${a}–${b} has ${ts.length} triangles`);
    if (ts.length === 1) {
      edgeType[e] = EDGE_BOUNDARY;
      counts.boundary++;
      continue;
    }
    const [t1, t2] = ts as [number, number];
    const f1 = triFacet[t1]!;
    const f2 = triFacet[t2]!;
    let crease = -1;
    if (f1 !== f2) {
      edgeType[e] = EDGE_CREASE;
      counts.crease++;
      const id1 = facets[f1]!;
      const id2 = facets[f2]!;
      const mid: Vec2 = [
        (paper[a * 2]! + paper[b * 2]!) / 2,
        (paper[a * 2 + 1]! + paper[b * 2 + 1]!) / 2,
      ];
      for (const c of model.creases) {
        const [g, h] = c.facets;
        if (!((g === id1 && h === id2) || (g === id2 && h === id1))) continue;
        if (onSegmentInterior(c.a, c.b, mid) >= 0) {
          crease = c.id;
          break;
        }
      }
      edgeCrease[e] = crease;
    } else {
      edgeType[e] = EDGE_DIAGONAL;
      counts.diagonal++;
    }
    const c = third(t1, a, b);
    const d = third(t2, a, b);
    // Orient a→b so c lies on its right (paper space); d is then on its left.
    if (cross2(P(a), P(b), P(c)) > 0) [a, b] = [b, a];
    hingeV.push(a, b, c, d);
    hingeEdge.push(e);
    hingeCrease.push(crease);
    hingeIsCrease.push(f1 !== f2 ? 1 : 0);
  }
  return {
    vertexCount,
    paper: Float64Array.from(paper),
    facets,
    members: members.map((m) => [...m]),
    tri: Int32Array.from(tri),
    triFacet: Int32Array.from(triFacet),
    facetTriStart,
    facetTriCount,
    vertFacetStart,
    vertFacets: Int32Array.from(vertFacetsList),
    edgeV: Int32Array.from(edgeV),
    edgeType,
    edgeCrease,
    edgeRest,
    hingeV: Int32Array.from(hingeV),
    hingeEdge: Int32Array.from(hingeEdge),
    hingeCrease: Int32Array.from(hingeCrease),
    hingeIsCrease: Uint8Array.from(hingeIsCrease),
    counts,
    centered: [...centered].toSorted((x, y) => x - y),
  };
}

/**
 * The coarse solver mesh of a view: every facet fanned from an added center vertex. The center
 * fan is used throughout because a corner fan's single diagonal lets a quad crease along it, and a
 * reverse fold through flat then ends far from its `to` state.
 */
export const buildPbdMesh = (
  model: Model,
  members: readonly number[][] = model.finalLeaves.map((id) => [id]),
  cuts?: ReadonlyMap<number, readonly (readonly [Vec2, Vec2])[]>,
): PbdMesh => buildCoarseMesh(model, new Set(model.finalLeaves), members, cuts);

// --- The dihedral angle and its gradient -------------------------------------------------------

/**
 * Written by `dihedral`: the angle, then the gradients ∂θ/∂x for a, b, c, d (12 numbers).
 * Shared by every caller (single-threaded per realm).
 */
export const G = new Float64Array(13);

/**
 * Signed dihedral angle of the element (a, b, c, d) at positions `x`, in (−π, π]; fills the
 * gradient into G[1..12] when `grad` is set (a, b, c, d order). With E = b − a,
 * N1 = (c − a) × (c − b), N2 = (d − b) × (d − a): θ = atan2((N̂1 × N̂2)·Ê, N̂1·N̂2), and
 *   ∂θ/∂c = −|E| N1/|N1|²,  ∂θ/∂d = −|E| N2/|N2|²,
 *   ∂θ/∂a = −((c − b)·E/|E|) N1/|N1|² − ((d − b)·E/|E|) N2/|N2|²,
 *   ∂θ/∂b = ((c − a)·E/|E|) N1/|N1|² + ((d − a)·E/|E|) N2/|N2|²
 * (the closed form of Bridson et al. 2003, signed by the atan2 above; they sum to zero).
 * Returns NaN for a degenerate element.
 */
export function dihedral(
  x: Float64Array,
  a: number,
  b: number,
  c: number,
  d: number,
  grad: boolean,
): number {
  const ax = x[a * 3]!;
  const ay = x[a * 3 + 1]!;
  const az = x[a * 3 + 2]!;
  const bx = x[b * 3]!;
  const by = x[b * 3 + 1]!;
  const bz = x[b * 3 + 2]!;
  const cx = x[c * 3]!;
  const cy = x[c * 3 + 1]!;
  const cz = x[c * 3 + 2]!;
  const dx = x[d * 3]!;
  const dy = x[d * 3 + 1]!;
  const dz = x[d * 3 + 2]!;
  const ex = bx - ax;
  const ey = by - ay;
  const ez = bz - az;
  const el = Math.hypot(ex, ey, ez);
  // N1 = (c − a) × (c − b)
  const cax = cx - ax;
  const cay = cy - ay;
  const caz = cz - az;
  const cbx = cx - bx;
  const cby = cy - by;
  const cbz = cz - bz;
  const n1x = cay * cbz - caz * cby;
  const n1y = caz * cbx - cax * cbz;
  const n1z = cax * cby - cay * cbx;
  // N2 = (d − b) × (d − a)
  const dbx = dx - bx;
  const dby = dy - by;
  const dbz = dz - bz;
  const dax = dx - ax;
  const day = dy - ay;
  const daz = dz - az;
  const n2x = dby * daz - dbz * day;
  const n2y = dbz * dax - dbx * daz;
  const n2z = dbx * day - dby * dax;
  const l1 = n1x * n1x + n1y * n1y + n1z * n1z;
  const l2 = n2x * n2x + n2y * n2y + n2z * n2z;
  if (
    el < PBD_DEGENERATE ||
    l1 < PBD_DEGENERATE * PBD_DEGENERATE ||
    l2 < PBD_DEGENERATE * PBD_DEGENERATE
  )
    return NaN;
  const r1 = 1 / Math.sqrt(l1);
  const r2 = 1 / Math.sqrt(l2);
  const cos = (n1x * n2x + n1y * n2y + n1z * n2z) * r1 * r2;
  const sin =
    (((n1y * n2z - n1z * n2y) * ex + (n1z * n2x - n1x * n2z) * ey + (n1x * n2y - n1y * n2x) * ez) *
      (r1 * r2)) /
    el;
  const theta = Math.atan2(sin, cos);
  G[0] = theta;
  if (!grad) return theta;
  const i1 = 1 / l1;
  const i2 = 1 / l2;
  const ie = 1 / el;
  // c, d
  G[7] = -el * n1x * i1;
  G[8] = -el * n1y * i1;
  G[9] = -el * n1z * i1;
  G[10] = -el * n2x * i2;
  G[11] = -el * n2y * i2;
  G[12] = -el * n2z * i2;
  const sa1 = -(cbx * ex + cby * ey + cbz * ez) * ie * i1;
  const sa2 = -(dbx * ex + dby * ey + dbz * ez) * ie * i2;
  const sb1 = (cax * ex + cay * ey + caz * ez) * ie * i1;
  const sb2 = (dax * ex + day * ey + daz * ez) * ie * i2;
  G[1] = sa1 * n1x + sa2 * n2x;
  G[2] = sa1 * n1y + sa2 * n2y;
  G[3] = sa1 * n1z + sa2 * n2z;
  G[4] = sb1 * n1x + sb2 * n2x;
  G[5] = sb1 * n1y + sb2 * n2y;
  G[6] = sb1 * n1z + sb2 * n2z;
  return theta;
}

/** The signed dihedral of hinge `h` at `pos`, radians (NaN when degenerate). */
export const hingeAngle = (mesh: PbdMesh, pos: Float64Array, h: number): number =>
  dihedral(
    pos,
    mesh.hingeV[h * 4]!,
    mesh.hingeV[h * 4 + 1]!,
    mesh.hingeV[h * 4 + 2]!,
    mesh.hingeV[h * 4 + 3]!,
    false,
  );

/** Wraps an angle difference into (−π, π]. */
export const wrap = (x: number): number => {
  let y = x;
  while (y > Math.PI) y -= 2 * Math.PI;
  while (y <= -Math.PI) y += 2 * Math.PI;
  return y;
};

// --- A phase's problem -------------------------------------------------------------------------

/** What a solved phase starts from and where its creases go. */
export interface PbdProblem {
  mesh: PbdMesh;
  /** Start positions: the `from` state itself (plane x, y; every height 0). */
  start: Float64Array;
  /**
   * The `to` state's pose the same way. Pinned vertices travel from `start` to `end` with the
   * pin progress a frame is given (their facets keep their place in the plane; only their level
   * changes), so a pinned root rises to its final level instead of holding the stack on the slab.
   */
  end: Float64Array;
  /**
   * Per mesh facet: its level in the `from` and `to` states (`levelsOf`, 0 = on the slab). The
   * rest poses ignore them; they are what playback stacks the layers by.
   */
  levelFrom: Int32Array;
  levelTo: Int32Array;
  /** Inverse mass per vertex: 0 = pinned. */
  invMass: Float64Array;
  /** Per hinge: target angle at the phase's start and end, radians. */
  fromAngle: Float64Array;
  toAngle: Float64Array;
  /** Per hinge: 1 when its crease changes in the phase. */
  changed: Uint8Array;
  /**
   * Per hinge: its dihedral in the `start` and `end` rest poses, radians (NaN when degenerate).
   * The schedule starts and ends on them (`solve.ts`).
   */
  restFrom: Float64Array;
  restTo: Float64Array;
  /** Per hinge: stiffness before the iteration correction (K_CREASE or K_FACET). */
  stiffness: Float64Array;
  /**
   * How the pins were chosen: the general rule (`spec`); for a collapse, its root panel as well
   * (`spec+root`), or alone when the rule holds nothing (`collapse-root`); or else the lowest still facet's vertices off changed creases; or nothing (the
   * paper floats, and the exact-end blends place it).
   */
  pinRule: 'spec' | 'spec+root' | 'collapse-root' | 'anchor' | 'none';
  pinned: number;
}

const DEG = Math.PI / 180;
const SAME = 1e-9;

/** True when facet `id` is `root` or was cut from it. */
function descendsFrom(model: Model, id: number, root: number): boolean {
  for (let cur: number | null = id; cur !== null; cur = facetOf(model.facets, cur).parent) {
    if (cur === root) return true;
  }
  return false;
}

function sameXf(phase: Phase, id: number): boolean {
  const a = xfOf(phase.from, id);
  const b = xfOf(phase.to, id);
  return (
    Math.abs(a.a - b.a) <= SAME &&
    Math.abs(a.b - b.b) <= SAME &&
    Math.abs(a.c - b.c) <= SAME &&
    Math.abs(a.d - b.d) <= SAME &&
    Math.abs(a.tx - b.tx) <= SAME &&
    Math.abs(a.ty - b.ty) <= SAME
  );
}

/**
 * A state's pose on the coarse mesh: each vertex at the mean of its incident
 * facets' places. The pose is the flat state itself: every height 0, coincident layers
 * coincident.
 */
export function restPose(mesh: PbdMesh, state: Phase['from']): Float64Array {
  const nV = mesh.vertexCount;
  const out = new Float64Array(nV * 3);
  for (let v = 0; v < nV; v++) {
    const u = mesh.paper[v * 2]!;
    const w = mesh.paper[v * 2 + 1]!;
    let x = 0;
    let y = 0;
    const s0 = mesh.vertFacetStart[v]!;
    const s1 = mesh.vertFacetStart[v + 1]!;
    for (let k = s0; k < s1; k++) {
      const id = mesh.facets[mesh.vertFacets[k]!]!;
      const p = apply(xfOf(state, id), [u, w]);
      x += p[0];
      y += p[1];
    }
    const n = Math.max(1, s1 - s0);
    out[v * 3] = x / n;
    out[v * 3 + 1] = y / n;
  }
  return out;
}

/** True when two unit directions point opposite ways (within SNAP). */
const opposite = (p: Vec2, q: Vec2): boolean =>
  Math.abs(p[0] + q[0]) + Math.abs(p[1] + q[1]) <= SNAP;

/** Prepares a solved phase: start pose, pins and per-hinge targets. */
/**
 * Pins of a collapse that moves part of the paper. A vertex of a still facet that
 * every facet round it leaves in place lies on the moving flaps' axes (a petal fold's hinge ends,
 * the legs' tips under the kite creases): it is held, or the flaps would turn the still layers
 * about it instead of turning themselves. Covers stay free to lift. A vertex inside a straight run
 * of changed crease edges (the middle of a petal's hinge) is left free: a held kink locks the
 * flap that turns about it; the run's ends hold the line.
 */
function holdAxes(
  mesh: PbdMesh,
  phase: Phase,
  still: readonly boolean[],
  covers: readonly boolean[],
  changed: Uint8Array,
  invMass: Float64Array,
): void {
  const nV = mesh.vertexCount;
  for (let v = 0; v < nV; v++) {
    const paper: Vec2 = [mesh.paper[v * 2]!, mesh.paper[v * 2 + 1]!];
    let onStill = false;
    let stays = true;
    for (let k = mesh.vertFacetStart[v]!; k < mesh.vertFacetStart[v + 1]!; k++) {
      const slot = mesh.vertFacets[k]!;
      const id = mesh.facets[slot]!;
      if (still[slot] && !covers[slot]) onStill = true;
      const a = apply(xfOf(phase.from, id), paper);
      const b = apply(xfOf(phase.to, id), paper);
      if (Math.hypot(a[0] - b[0], a[1] - b[1]) > SNAP) stays = false;
    }
    if (onStill && stays) invMass[v] = 0;
  }
  // Unit directions of the changed crease edges leaving each vertex, in paper space.
  const dirs = new Map<number, Vec2[]>();
  for (let h = 0; h < changed.length; h++) {
    if (!changed[h]) continue;
    const e = mesh.hingeEdge[h]!;
    const a = mesh.edgeV[e * 2]!;
    const b = mesh.edgeV[e * 2 + 1]!;
    const dx = mesh.paper[b * 2]! - mesh.paper[a * 2]!;
    const dy = mesh.paper[b * 2 + 1]! - mesh.paper[a * 2 + 1]!;
    const n = Math.hypot(dx, dy);
    for (const [v, s] of [
      [a, 1],
      [b, -1],
    ] as const) {
      const list = dirs.get(v) ?? [];
      list.push([(s * dx) / n, (s * dy) / n]);
      dirs.set(v, list);
    }
  }
  for (const [v, list] of dirs) {
    if (!list.some((p, i) => list.some((q, j) => j > i && opposite(p, q)))) continue;
    invMass[v] = 1;
  }
}

export function preparePbdProblem(model: Model, mesh: PbdMesh, phase: Phase): PbdProblem {
  const nV = mesh.vertexCount;
  const nH = mesh.hingeEdge.length;
  const start = restPose(mesh, phase.from);
  const end = restPose(mesh, phase.to);
  // Targets.
  const fromAngle = new Float64Array(nH);
  const toAngle = new Float64Array(nH);
  const changed = new Uint8Array(nH);
  const stiffness = new Float64Array(nH);
  const changedCrease = new Set<number>();
  for (let h = 0; h < nH; h++) {
    const c = mesh.hingeCrease[h]!;
    if (!mesh.hingeIsCrease[h] || c < 0) {
      stiffness[h] = mesh.hingeIsCrease[h] ? K_CREASE : K_FACET;
      continue;
    }
    const a = phase.from.angle.get(c) ?? 0;
    const b = phase.to.angle.get(c) ?? 0;
    stiffness[h] = K_CREASE;
    if (Math.abs(a - b) > SNAP) {
      changed[h] = 1;
      changedCrease.add(c);
      fromAngle[h] = a * DEG;
      toAngle[h] = b * DEG;
    } else if (a !== 0) {
      // An unchanged folded crease holds its angle.
      fromAngle[h] = a * DEG;
      toAngle[h] = a * DEG;
    }
  }
  // Pins: every incident facet unchanged, bordering no changed crease and covering no
  // moving facet.
  const facetStill = mesh.facets.map((id) => sameXf(phase, id));
  const facetNearChange = mesh.facets.map(() => false);
  const facetCovers = mesh.facets.map(() => false);
  for (const c of model.creases) {
    if (!changedCrease.has(c.id)) continue;
    for (const id of c.facets) {
      const slot = mesh.facets.indexOf(id);
      if (slot >= 0) facetNearChange[slot] = true;
    }
  }
  // A still facet that a moving facet ends under in `to` is a cover (a tuck's pocket, the halves
  // round a reverse fold's tip): it must lift to let the paper in, so it is never pinned.
  const toPoly = mesh.facets.map((id) => planePoly(model.facets, phase.to, id));
  mesh.facets.forEach((id, slot) => {
    if (!facetStill[slot]) return;
    const r = rankOf(phase.to, id);
    facetCovers[slot] = mesh.facets.some(
      (other, o) =>
        !facetStill[o] && rankOf(phase.to, other) < r && overlaps(toPoly[slot]!, toPoly[o]!),
    );
  });
  const invMass = new Float64Array(nV).fill(1);
  /** Pins the vertices whose incident facets all pass (`any`: whose incident facets any pass). */
  const pinBy = (ok: (slot: number) => boolean, any = false): number => {
    let n = 0;
    for (let v = 0; v < nV; v++) {
      let all = true;
      let some = false;
      for (let k = mesh.vertFacetStart[v]!; k < mesh.vertFacetStart[v + 1]!; k++) {
        if (ok(mesh.vertFacets[k]!)) some = true;
        else all = false;
      }
      if (any ? some : all) {
        invMass[v] = 0;
        n++;
      }
    }
    return n;
  };
  let pinRule: PbdProblem['pinRule'] = 'spec';
  let pinned = pinBy((slot) => facetStill[slot]! && !facetNearChange[slot]! && !facetCovers[slot]!);
  if (phase.op.kind === 'collapse') {
    // A collapse names a root facet that keeps its place: hold it, so the paper folds about it
    // instead of drifting. A facet of the mesh that stands for the root, or for part of it, is
    // held. When the rule holds nothing (every facet borders a changed crease) this is the only
    // pin; otherwise the collapse moves part of the paper (a petal fold), and its axes are held
    // as well (`holdAxes`).
    const root = phase.op.trace.root;
    const fromRoot = mesh.members.map((m) => m.some((id) => descendsFrom(model, id, root)));
    const partial = pinned > 0;
    pinRule = partial ? 'spec+root' : 'collapse-root';
    pinBy((slot) => fromRoot[slot]!, true);
    if (partial) holdAxes(mesh, phase, facetStill, facetCovers, changed, invMass);
    pinned = invMass.reduce((n, w) => (w === 0 ? n + 1 : n), 0);
  }
  if (pinned === 0) {
    // Nothing holds the paper (a reverse fold: every facet borders a changed crease). Anchor it on
    // the lowest still facet with a vertex off every changed crease: those vertices are held, so
    // the paper folds about the layer that stays instead of drifting.
    const onChange = new Uint8Array(nV);
    for (let h = 0; h < nH; h++) {
      if (!changed[h]) continue;
      const e = mesh.hingeEdge[h]!;
      onChange[mesh.edgeV[e * 2]!] = 1;
      onChange[mesh.edgeV[e * 2 + 1]!] = 1;
    }
    const still = mesh.facets
      .map((id, slot) => ({ id, slot }))
      .filter((f) => facetStill[f.slot])
      .toSorted((x, y) => rankOf(phase.from, x.id) - rankOf(phase.from, y.id) || x.id - y.id);
    for (const f of still) {
      const held = new Set<number>();
      const t0 = mesh.facetTriStart[f.slot]!;
      for (let t = t0; t < t0 + mesh.facetTriCount[f.slot]!; t++) {
        for (let k = 0; k < 3; k++) {
          const v = mesh.tri[t * 3 + k]!;
          if (!onChange[v]) held.add(v);
        }
      }
      if (held.size === 0) continue;
      for (const v of held) invMass[v] = 0;
      pinned = held.size;
      pinRule = 'anchor';
      break;
    }
  }
  if (pinned === 0) pinRule = 'none';
  const restFrom = new Float64Array(nH);
  const restTo = new Float64Array(nH);
  for (let h = 0; h < nH; h++) {
    restFrom[h] = hingeAngle(mesh, start, h);
    restTo[h] = hingeAngle(mesh, end, h);
  }
  // An unchanged folded crease between two still facets keeps its start pose: nothing moves
  // there, and with its facets held by pins (a petal fold's still layers) any other target can
  // only stretch them.
  const slotOf = new Map(mesh.facets.map((id, slot) => [id, slot]));
  const creaseById = new Map(model.creases.map((c) => [c.id, c]));
  for (let h = 0; h < nH; h++) {
    const c = creaseById.get(mesh.hingeCrease[h]!);
    if (!c || changed[h] || fromAngle[h] === 0) continue;
    const a = slotOf.get(c.facets[0]);
    const b = slotOf.get(c.facets[1]);
    if (a === undefined || b === undefined || !facetStill[a] || !facetStill[b]) continue;
    if (Number.isNaN(restFrom[h]!)) continue;
    fromAngle[h] = restFrom[h]!;
    toAngle[h] = restFrom[h]!;
  }
  const lf = levelsOf(model, phase.from);
  const lt = levelsOf(model, phase.to);
  return {
    mesh,
    start,
    end,
    levelFrom: Int32Array.from(mesh.facets, (id) => lf.get(id) ?? 0),
    levelTo: Int32Array.from(mesh.facets, (id) => lt.get(id) ?? 0),
    invMass,
    fromAngle,
    toAngle,
    changed,
    restFrom,
    restTo,
    stiffness,
    pinRule,
    pinned,
  };
}
