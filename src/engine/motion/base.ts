// The guided base collapse: a flat sheet folding into a preliminary or waterbomb base, every
// facet rigid at every moment. Pure engine code.
//
// All the creases that fold meet at one point O of the flat sheet, six rays with sectors
// A, B, B, A, B, B between them (A + 2B = 180°): four creases of one sense bound two panels of
// angle A, and two of the other sense, on one line through O, part the four triangles of angle B.
// Such a vertex folds rigidly on a path with two mirror planes. In the frame of those planes
// (x along the lone line, z toward the side the four creases open to), with s = sin(A/2),
// c = cos(A/2) and one parameter ψ from 0 to 90°:
//
// - the four creases lie along (±s, ±c·cos ψ, c·sin ψ): each panel turns about the x axis by ψ,
//   as the covers of a book closing;
// - the lone line's two halves rise to (±cos φ, 0, sin φ), with tan(φ/2) = (c/s)·sin ψ;
// - each triangle follows its two rays.
//
// At ψ = 90° every ray lies in the plane y = 0: the paper is flat again. Creases that stay flat
// (the diagonal or midline across each panel) stay flat throughout. The guide is played in the
// frame of the facet that keeps its place.
import { BASE_SIDE_CHECK_DEG, BASE_SIDE_CHECK_OFFSET, SNAP, SOLVED_MS } from '../constants.ts';
import { apply, det } from '../geom/iso.ts';
import { angleOf } from '../geom/vec.ts';
import { facetOf, planePoly, xfOf } from '../state.ts';
import type { Model, Phase, Vec2 } from '../types.ts';
import { smootherstep } from './ease.ts';
import { cross3, dot3, type V3 } from './flap.ts';
import type { Guide } from './guide.ts';
import type { PbdMesh } from './pbdMesh.ts';
import { BY_NORMAL } from './stacking.ts';

/** Tolerance on the vertex's sector angles and on its end pose against the `to` state. */
const FIT = 1e-7;

/** A base collapse, ready to move. */
interface BaseRig {
  /** The vertex, plane space of `from`. */
  o: Vec2;
  /** Unit vector along the lone line, plane space. */
  x: Vec2;
  /** Half the panels' angle A, radians. */
  half: number;
  /** +1 when the four creases open upward (valleys as seen), −1 when downward. */
  up: 1 | -1;
  /** Per facet of the phase's view: its body, 0 to 5 counter-clockwise from the lone line. */
  body: Map<number, number>;
  /** The body of the facet that keeps its place. */
  root: number;
}

/** A 3 × 3 matrix, row-major. */
type M3 = Float64Array;

/** The right-handed frame whose first axis is `a` and whose second leans toward `b`. */
function frameOf(a: V3, b: V3): [V3, V3, V3] {
  const d = dot3(a, b);
  const w: V3 = [b[0] - a[0] * d, b[1] - a[1] * d, b[2] - a[2] * d];
  const n = Math.hypot(w[0], w[1], w[2]);
  const u: V3 = [w[0] / n, w[1] / n, w[2] / n];
  return [a, u, cross3(a, u)];
}

/** The turn taking the frame of (l, s) to that of (l2, s2), where angle(l, s) = angle(l2, s2). */
function frameMap(l: V3, s: V3, l2: V3, s2: V3): M3 {
  const f = frameOf(l, s);
  const g = frameOf(l2, s2);
  const o = new Float64Array(9);
  for (let i = 0; i < 3; i++)
    for (let j = 0; j < 3; j++)
      o[i * 3 + j] = g[0][i]! * f[0][j]! + g[1][i]! * f[1][j]! + g[2][i]! * f[2][j]!;
  return o;
}

/** The six rays at ψ, in the frame of the mirror planes, counter-clockwise from +x. */
function raysAt(half: number, psi: number): V3[] {
  const s = Math.sin(half);
  const c = Math.cos(half);
  const phi = 2 * Math.atan((c / s) * Math.sin(psi));
  const y = c * Math.cos(psi);
  const z = c * Math.sin(psi);
  return [
    [Math.cos(phi), 0, Math.sin(phi)],
    [s, y, z],
    [-s, y, z],
    [-Math.cos(phi), 0, Math.sin(phi)],
    [-s, -y, z],
    [s, -y, z],
  ];
}

/**
 * Each body's turn at ψ in the frame of the body that keeps its place (`root`): body k lies
 * between rays k and k + 1.
 */
function turnsAt(half: number, psi: number, root: number): M3[] {
  const flat = raysAt(half, 0);
  const now = raysAt(half, psi);
  const own = flat.map((r, k) => frameMap(r, flat[(k + 1) % 6]!, now[k]!, now[(k + 1) % 6]!));
  const back = own[root]!;
  // backᵀ · own[k]
  return own.map((m) => {
    const o = new Float64Array(9);
    for (let i = 0; i < 3; i++)
      for (let j = 0; j < 3; j++)
        o[i * 3 + j] = back[i]! * m[j]! + back[3 + i]! * m[3 + j]! + back[6 + i]! * m[6 + j]!;
    return o;
  });
}

/** Where a turn puts the plane point `q` of a rig, into `out` at `at` (plane space, height). */
function place(
  rig: BaseRig,
  m: M3,
  q: Vec2,
  out: Float64Array | Float32Array | number[],
  at: number,
): void {
  const dx = q[0] - rig.o[0];
  const dy = q[1] - rig.o[1];
  const a = dx * rig.x[0] + dy * rig.x[1];
  const b = -dx * rig.x[1] + dy * rig.x[0];
  const u = m[0]! * a + m[1]! * b;
  const v = m[3]! * a + m[4]! * b;
  const w = m[6]! * a + m[7]! * b;
  out[at] = rig.o[0] + u * rig.x[0] - v * rig.x[1];
  out[at + 1] = rig.o[1] + u * rig.x[1] + v * rig.x[0];
  out[at + 2] = rig.up * w;
}

/**
 * The base collapse's rig for a phase on its view's facets (`coarse.ts`), or null when the phase
 * is not one: a `collapse` of a sheet that lies flat in one piece, whose folding creases are six
 * rays from one point with sectors A, B, B, A, B, B, the lone pair of the other sense on one
 * line, and whose rigid path ends on the phase's `to` state having folded each crease to the
 * side its angle names.
 */
function findBase(model: Model, phase: Phase): BaseRig | null {
  const { op, from, to } = phase;
  if (op.kind !== 'collapse' || from.leaves.length === 0) return null;
  // One flat sheet: every facet has the same place.
  const xf = xfOf(from, from.leaves[0]!);
  for (const id of from.leaves) {
    const g = xfOf(from, id);
    for (const k of ['a', 'b', 'c', 'd', 'tx', 'ty'] as const)
      if (Math.abs(g[k] - xf[k]) > SNAP) return null;
  }
  const leaves = new Set(from.leaves);
  const folding: { a: Vec2; b: Vec2; sign: number }[] = [];
  for (const c of model.creases) {
    if (!leaves.has(c.facets[0]) || !leaves.has(c.facets[1])) continue;
    if ((from.angle.get(c.id) ?? 0) !== 0) return null;
    const angle = to.angle.get(c.id) ?? 0;
    if (angle === 0) continue;
    if (Math.abs(Math.abs(angle) - 180) > SNAP) return null;
    folding.push({ a: apply(xf, c.a), b: apply(xf, c.b), sign: Math.sign(angle) });
  }
  if (folding.length < 6) return null;
  // The vertex: where the first folding crease's line meets one not parallel to it. Every
  // folding crease lies on a ray from it (a ray may be several creases, end to end).
  const first = folding[0]!;
  const d0: Vec2 = [first.b[0] - first.a[0], first.b[1] - first.a[1]];
  let o: Vec2 | null = null;
  for (const f of folding) {
    const d: Vec2 = [f.b[0] - f.a[0], f.b[1] - f.a[1]];
    const den = d0[0] * d[1] - d0[1] * d[0];
    if (Math.abs(den) <= SNAP * Math.hypot(d0[0], d0[1]) * Math.hypot(d[0], d[1])) continue;
    const t = ((f.a[0] - first.a[0]) * d[1] - (f.a[1] - first.a[1]) * d[0]) / den;
    o = [first.a[0] + d0[0] * t, first.a[1] + d0[1] * t];
    break;
  }
  if (!o) return null;
  const rays: { th: number; sign: number }[] = [];
  for (const f of folding) {
    const mid: Vec2 = [(f.a[0] + f.b[0]) / 2 - o[0], (f.a[1] + f.b[1]) / 2 - o[1]];
    const along = Math.hypot(f.b[0] - f.a[0], f.b[1] - f.a[1]);
    const off = (mid[0] * (f.b[1] - f.a[1]) - mid[1] * (f.b[0] - f.a[0])) / along;
    // Off the vertex's lines, or across the vertex.
    if (Math.abs(off) > SNAP * 10 || Math.hypot(mid[0], mid[1]) < along / 2 - SNAP * 10)
      return null;
    const th = angleOf(mid);
    const same = rays.find((r) => Math.abs(Math.sin((r.th - th) / 2)) <= FIT);
    if (same && same.sign !== f.sign) return null;
    if (!same) rays.push({ th, sign: f.sign });
  }
  if (rays.length !== 6) return null;
  rays.sort((p, q) => p.th - q.th);
  // Two rays of one sense and four of the other; start at a lone one.
  const positive = rays.filter((r) => r.sign > 0).length;
  if (positive !== 2 && positive !== 4) return null;
  const start = rays.findIndex((r) => r.sign > 0 === (positive === 2));
  const turn = (k: number): { th: number; sign: number } => rays[(start + k) % 6]!;
  if (turn(3).sign !== turn(0).sign) return null;
  for (const k of [1, 2, 4, 5]) if (turn(k).sign === turn(0).sign) return null;
  const sector = (k: number): number => {
    const d = turn(k + 1).th - turn(k).th;
    return d - 2 * Math.PI * Math.floor(d / (2 * Math.PI));
  };
  const beta = sector(0);
  const alpha = sector(1);
  if (!(beta > FIT && alpha > FIT) || Math.abs(alpha + 2 * beta - Math.PI) > FIT) return null;
  for (const k of [2, 3, 5]) if (Math.abs(sector(k) - beta) > FIT) return null;
  if (Math.abs(sector(4) - alpha) > FIT) return null;
  const x: Vec2 = [Math.cos(turn(0).th), Math.sin(turn(0).th)];
  // Each facet's body, by where its middle lies round the vertex.
  const body = new Map<number, number>();
  const bounds = [beta, beta + alpha, Math.PI, Math.PI + beta, Math.PI + beta + alpha];
  for (const id of from.leaves) {
    const poly = planePoly(model.facets, from, id);
    let mx = 0;
    let my = 0;
    for (const p of poly) {
      mx += p[0] / poly.length;
      my += p[1] / poly.length;
    }
    const dx = mx - o[0];
    const dy = my - o[1];
    let th = Math.atan2(-dx * x[1] + dy * x[0], dx * x[0] + dy * x[1]);
    if (th < 0) th += 2 * Math.PI;
    body.set(id, bounds.filter((b) => th > b).length);
  }
  // A crease that stays flat joins two facets of one body.
  for (const c of model.creases) {
    if (!leaves.has(c.facets[0]) || !leaves.has(c.facets[1])) continue;
    if ((to.angle.get(c.id) ?? 0) !== 0) continue;
    if (body.get(c.facets[0]) !== body.get(c.facets[1])) return null;
  }
  // The facet that keeps its place.
  const still = from.leaves.find((id) => {
    const g = xfOf(to, id);
    return (['a', 'b', 'c', 'd', 'tx', 'ty'] as const).every((k) => Math.abs(g[k] - xf[k]) <= SNAP);
  });
  if (still === undefined) return null;
  // The four creases are valleys as seen when their angle is positive on paper lying front up.
  const up = turn(1).sign > 0 === det(xf) > 0 ? 1 : -1;
  const rig: BaseRig = { o, x, half: alpha / 2, up, body, root: body.get(still)! };
  // The path must end on the `to` state.
  const end = turnsAt(rig.half, Math.PI / 2, rig.root);
  const at = [0, 0, 0];
  for (const id of from.leaves) {
    const m = end[body.get(id)!]!;
    const landing = xfOf(to, id);
    for (const p of facetOf(model.facets, id).poly) {
      const landed = apply(landing, p);
      place(rig, m, apply(xf, p), at, 0);
      if (Math.hypot(at[0]! - landed[0], at[1]! - landed[1], at[2]!) > SNAP * 10) return null;
    }
  }
  // And it must fold to the side the creases name. At the end every ray lies in the plane, so a
  // path mirrored through the plane lands on the same places: the side shows only on the way.
  const near = turnsAt(rig.half, BASE_SIDE_CHECK_DEG * (Math.PI / 180), rig.root);
  const front = det(xf) > 0 ? 1 : -1;
  for (let k = 0; k < 6; k++) {
    const th = turn(k).th;
    const before = near[(k + 5) % 6]!;
    const after = near[k]!;
    const c: Vec2 = [o[0] + Math.cos(th), o[1] + Math.sin(th)];
    const pa: Vec2 = [
      o[0] + Math.cos(th - BASE_SIDE_CHECK_OFFSET),
      o[1] + Math.sin(th - BASE_SIDE_CHECK_OFFSET),
    ];
    const pb: Vec2 = [
      o[0] + Math.cos(th + BASE_SIDE_CHECK_OFFSET),
      o[1] + Math.sin(th + BASE_SIDE_CHECK_OFFSET),
    ];
    const C = placed(rig, before, c);
    const A = placed(rig, before, pa);
    const B = placed(rig, after, pb);
    const na = frontOf(rig, before, front);
    const nb = frontOf(rig, after, front);
    // A valley closes its fronts: the paper beside the crease stands on the fronts' side of it.
    let rise = 0;
    for (let i = 0; i < 3; i++) rise += ((A[i]! + B[i]!) / 2 - C[i]!) * (na[i]! + nb[i]!);
    if (!(rise * turn(k).sign > 0)) return null;
  }
  return rig;
}

const placed = (rig: BaseRig, m: M3, q: Vec2): number[] => {
  const out = [0, 0, 0];
  place(rig, m, q, out, 0);
  return out;
};

/** The unit normal on the front of a body turned by `m` (`front`: +1 when the sheet lies front up). */
function frontOf(rig: BaseRig, m: M3, front: number): number[] {
  const p = placed(rig, m, rig.o);
  const u = placed(rig, m, [rig.o[0] + 1, rig.o[1]]);
  const v = placed(rig, m, [rig.o[0], rig.o[1] + 1]);
  const ux = u[0]! - p[0]!;
  const uy = u[1]! - p[1]!;
  const uz = u[2]! - p[2]!;
  const vx = v[0]! - p[0]!;
  const vy = v[1]! - p[1]!;
  const vz = v[2]! - p[2]!;
  return [front * (uy * vz - uz * vy), front * (uz * vx - ux * vz), front * (ux * vy - uy * vx)];
}

/**
 * The collapse on the phase's coarse mesh: writes the pose at u (0..1) into its second argument
 * (vertexCount × 3, plane space, ideal paper). `phase` is the phase's view (`coarse.ts`).
 */
function basePose(
  rig: BaseRig,
  phase: Phase,
  mesh: PbdMesh,
): (u: number, out: Float64Array | Float32Array) => void {
  const nV = mesh.vertexCount;
  const bodies = new Int32Array(nV);
  const at: Vec2[] = [];
  for (let v = 0; v < nV; v++) {
    const id = mesh.facets[mesh.vertFacets[mesh.vertFacetStart[v]!]!]!;
    bodies[v] = rig.body.get(id)!;
    at.push(apply(xfOf(phase.from, id), [mesh.paper[v * 2]!, mesh.paper[v * 2 + 1]!]));
  }
  return (u, out) => {
    const turns = turnsAt(rig.half, (Math.PI / 2) * smootherstep(u), rig.root);
    for (let v = 0; v < nV; v++) place(rig, turns[bodies[v]!]!, at[v]!, out, v * 3);
  };
}

/** The collapse's frames: `frames + 1` even moments of paper with no thickness. */
function baseFrames(rig: BaseRig, phase: Phase, mesh: PbdMesh, frames: number): Float32Array {
  const stride = mesh.vertexCount * 3;
  const out = new Float32Array((frames + 1) * stride);
  const pose = basePose(rig, phase, mesh);
  for (let k = 0; k <= frames; k++) pose(k / frames, out.subarray(k * stride, (k + 1) * stride));
  return out;
}

/** The guide's record. Each facet is stacked by its own normal. */
export const baseCollapse: Guide<BaseRig> = {
  name: 'baseCollapse',
  find: findBase,
  // Rigid facets and no bends: nothing to cut.
  cuts: () => new Map(),
  frames: baseFrames,
  exact: basePose,
  stacking: () => BY_NORMAL,
  durationMs: SOLVED_MS,
};
