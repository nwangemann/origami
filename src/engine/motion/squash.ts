// The guided squash fold: the front layer of a flap swings over to the far side of the flap's
// foot, and the flap's end opens and lands flat across it, every facet rigid at every moment.
// Pure engine code.
//
// The flap is two layers joined along one folded edge, its end. The front layer turns about the
// flap's foot, which is a fold that opens or a new crease. Foot and end meet at one point P, where
// four creases move: the foot, the end's fold, and one crease across each layer. The back layer
// stays down as far as its crease, so four rigid sectors of one angle α close a ring, one of them
// the still paper: a spherical rhombus, with one way to open. In the frame at P with n along the
// foot, e square to it in the plane toward the flap, z toward the side the flap lies on,
// s = sin α, c = cos α, and the front layer turned by θ about the foot, from 0 to 180°, h = θ/2:
//
// - the back layer's crease stays at b = c·n + s·e;
// - the front layer's crease is at f = c·n + s·(cos θ·e + sin θ·z);
// - the end's fold is the foot mirrored in the line halfway between the two:
//   r = 2c·m / |m|² − n, with m = (b + f)/2 = c·n + s·cos h·(cos h·e + sin h·z).
//
// Each sector follows its two rays: a point α₁·r₁ + α₂·r₂ of the flat flap is the same sum of the
// rays as they stand. At θ = 0, r lies at 2α from the foot, where the end was; at 180° it lies
// along the foot. The plane through n and r is a mirror at every moment: the back layer and its
// end stay on one side of it, the front layer and its end on the other, and all of them above the
// still paper, so nothing passes through anything.
import { SNAP } from '../constants.ts';
import { apply, det, identity, isoEquals } from '../geom/iso.ts';
import { overlaps } from '../geom/poly.ts';
import { facetOf, planePoly, rankOf, xfOf } from '../state.ts';
import * as SQUASH from '../squashConstants.ts';
import type { FlatState, Iso2, Line, Model, Phase, Vec2 } from '../types.ts';
import { moveOf, reflectionAxis } from './classify.ts';
import { smootherstep } from './ease.ts';
import { cross2, unit2 } from './flap.ts';
import type { Guide } from './guide.ts';
import type { PbdMesh } from './pbdMesh.ts';
import { BY_NORMAL } from './stacking.ts';

/** Tolerance on places and directions read from the two states. */
const FIT = SNAP * 10;

/** The bodies: the still paper, the front layer, its end, and the back layer's end. */
const STILL = 0;
const FRONT = 1;
const FRONT_END = 2;
const BACK_END = 3;

/** A squash fold, ready to move. */
export interface SquashRig {
  /** The vertex P, plane space. */
  o: Vec2;
  /** Unit vectors in the plane: along the foot, and square to it toward the flap. */
  n: Vec2;
  e: Vec2;
  /** The sectors' angle α, radians. */
  alpha: number;
  /** +1 when the flap lies on top of the still paper as seen, −1 when under it. */
  up: 1 | -1;
  /** Per facet of the phase's view: its body. */
  body: Map<number, number>;
}

/** The four moving creases in the frame (n, e, z). */
interface Rays {
  n: readonly number[];
  b: readonly number[];
  f: readonly number[];
  r: readonly number[];
}

/** The rays with the front layer turned by `theta`. */
function raysAt(alpha: number, theta: number): Rays {
  const s = Math.sin(alpha);
  const c = Math.cos(alpha);
  const ch = Math.cos(theta / 2);
  const sh = Math.sin(theta / 2);
  const k = (2 * c) / (c * c + s * s * ch * ch);
  return {
    n: [1, 0, 0],
    b: [c, s, 0],
    f: [c, s * Math.cos(theta), s * Math.sin(theta)],
    r: [k * c - 1, k * s * ch * ch, k * s * ch * sh],
  };
}

/** The two rays a moving body lies between. */
const raysOf = (rays: Rays, body: number): [readonly number[], readonly number[]] =>
  body === FRONT ? [rays.n, rays.f] : body === FRONT_END ? [rays.f, rays.r] : [rays.r, rays.b];

/** The plane point `q` as a sum of its body's two rays as they lie at the start. */
function shares(rig: SquashRig, flat: Rays, body: number, q: Vec2): Vec2 {
  const d: Vec2 = [q[0] - rig.o[0], q[1] - rig.o[1]];
  const x = d[0] * rig.n[0] + d[1] * rig.n[1];
  const y = d[0] * rig.e[0] + d[1] * rig.e[1];
  const [p, t] = raysOf(flat, body);
  const w = p[0]! * t[1]! - p[1]! * t[0]!;
  return [(x * t[1]! - y * t[0]!) / w, (p[0]! * y - p[1]! * x) / w];
}

/** Writes the point with shares `k` of a body's rays into `out` at `at` (plane space, height). */
function place(
  rig: SquashRig,
  rays: Rays,
  body: number,
  k: Vec2,
  out: Float64Array | Float32Array | number[],
  at: number,
): void {
  const [p, t] = raysOf(rays, body);
  const x = k[0] * p[0]! + k[1] * t[0]!;
  const y = k[0] * p[1]! + k[1] * t[1]!;
  out[at] = rig.o[0] + x * rig.n[0] + y * rig.e[0];
  out[at + 1] = rig.o[1] + x * rig.n[1] + y * rig.e[1];
  out[at + 2] = rig.up * (k[0] * p[2]! + k[1] * t[2]!);
}

/**
 * Where a rig holds the point `q` (plane space, as in the first state) of its moving facet `id`
 * once the front layer has turned by `theta`: plane space, then height.
 */
export function squashPoint(rig: SquashRig, id: number, q: Vec2, theta: number): number[] {
  const body = rig.body.get(id)!;
  const out = [0, 0, 0];
  place(rig, raysAt(rig.alpha, theta), body, shares(rig, raysAt(rig.alpha, 0), body, q), out, 0);
  return out;
}

/** Where two lines cross, or null when they are parallel. */
function crossing(l: Line, m: Line): Vec2 | null {
  const den = cross2(l.d, m.d);
  if (Math.abs(den) <= FIT) return null;
  const t = cross2([m.p[0] - l.p[0], m.p[1] - l.p[1]], m.d) / den;
  return [l.p[0] + l.d[0] * t, l.p[1] + l.d[1] * t];
}

const angleIn = (state: FlatState, crease: number): number => state.angle.get(crease) ?? 0;
/** Which of two facets is over the other in a state: +1 the first. */
const above = (state: FlatState, f: number, g: number): number =>
  Math.sign(rankOf(state, f) - rankOf(state, g));
/** The pairs of bodies joined on each ray: the foot, the front crease, the end, the back crease. */
const RING: readonly (readonly [number, number])[] = [
  [STILL, FRONT],
  [FRONT, FRONT_END],
  [FRONT_END, BACK_END],
  [STILL, BACK_END],
];
const rayOf = (f: number, g: number): number =>
  RING.findIndex(([p, q]) => p === Math.min(f, g) && q === Math.max(f, g));
const isFolded = (deg: number): boolean => Math.abs(Math.abs(deg) - 180) <= SNAP;

/** Facets that move alike from a phase's first state to its second. */
interface Group {
  move: Iso2;
  ids: number[];
}

/** A phase's facets by how they move: the groups that move, and the facets that keep their place. */
export function movedGroups(phase: Phase): { groups: Group[]; still: number[] } {
  const { from, to } = phase;
  const groups: Group[] = [];
  const still: number[] = [];
  for (const id of from.leaves) {
    const move = moveOf(from, to, id);
    if (isoEquals(move, identity(), FIT)) {
      still.push(id);
      continue;
    }
    const group = groups.find((g) => isoEquals(g.move, move, FIT));
    if (group) group.ids.push(id);
    else groups.push({ move, ids: [id] });
  }
  return { groups, still };
}

/**
 * Of the groups mirrored in a line, the front layer of the flap whose front layer's end is `end`:
 * the one that lies flat beside the end at the start.
 */
export function frontOf(
  model: Model,
  phase: Phase,
  end: Group,
  mirrored: readonly Group[],
): Group | undefined {
  const { from } = phase;
  const leaves = new Set(from.leaves);
  return mirrored.find(({ ids }) =>
    model.creases.some(
      ({ id, facets: [f, g] }) =>
        leaves.has(f) &&
        leaves.has(g) &&
        ((end.ids.includes(f) && ids.includes(g)) || (end.ids.includes(g) && ids.includes(f))) &&
        angleIn(from, id) === 0,
    ),
  );
}

/**
 * The squash fold's rig for a phase on its view's facets (`coarse.ts`), or null when the phase is
 * not one: a `collapse` in which three rigid parts of a flap move and the rest keeps its place.
 * The front layer is mirrored across the foot, the back layer's end across its own new crease,
 * and the front layer's end, joined to both, goes with them.
 */
function findSquash(model: Model, phase: Phase): SquashRig | null {
  if (phase.op.kind !== 'collapse') return null;
  const { groups, still } = movedGroups(phase);
  if (groups.length !== 3 || still.length === 0) return null;
  const turned = groups.filter((g) => det(g.move) > 0);
  const mirrored = groups.filter((g) => det(g.move) < 0);
  if (turned.length !== 1 || mirrored.length !== 2) return null;
  const end = turned[0]!;
  const front = frontOf(model, phase, end, mirrored);
  const back = mirrored.find((g) => g !== front);
  if (!front || !back) return null;
  return squashRig(model, phase, still, front, end, back);
}

/**
 * The rig of a squash fold whose parts are given, or null when they do not make one. Every crease
 * between two parts lies on their ray from P and opens flat or folds flat as the rhombus does, and
 * all the still paper a part covers, before or after, lies on one side of it. Facets of the phase
 * that are in no part are left to the caller: the rig says nothing of them.
 */
export function squashRig(
  model: Model,
  phase: Phase,
  still: readonly number[],
  front: Group,
  { ids: end }: Group,
  back: Group,
): SquashRig | null {
  const { from, to } = phase;
  const leaves = new Set(from.leaves);
  const creases = model.creases.filter((c) => leaves.has(c.facets[0]) && leaves.has(c.facets[1]));
  const foot = reflectionAxis(front.move);
  const fold = reflectionAxis(back.move);
  const o = foot && fold && crossing(foot, fold);
  if (!o) return null;
  const body = new Map<number, number>(still.map((id) => [id, STILL]));
  for (const id of front.ids) body.set(id, FRONT);
  for (const id of end) body.set(id, FRONT_END);
  for (const id of back.ids) body.set(id, BACK_END);

  // The creases between the parts, by their ray. Creases inside a part keep their angle.
  const joints: {
    ray: number;
    /** The state in which the crease is folded. */
    folded: FlatState;
    ends: Vec2[];
    facets: [number, number];
  }[] = [];
  for (const { id, a, b, facets } of creases) {
    const [f, g] = [body.get(facets[0]), body.get(facets[1])];
    if (f === undefined || g === undefined) continue;
    const [before, after] = [angleIn(from, id), angleIn(to, id)];
    if (f === g) {
      if (Math.abs(before - after) > SNAP) return null;
      continue;
    }
    const ray = rayOf(f, g);
    // The end's fold opens flat and the creases across the layers fold. The foot opens when the
    // flap was folded over there, and folds when the front layer runs on flat across it.
    const opens = ray === 2 || (ray === 0 && isFolded(before));
    const [folded, flat] = opens ? [before, after] : [after, before];
    if (ray < 0 || !isFolded(folded) || Math.abs(flat) > SNAP) return null;
    const xf = xfOf(from, facets[0]);
    // The facets in the order of their parts.
    joints.push({
      ray,
      folded: opens ? from : to,
      ends: [apply(xf, a), apply(xf, b)],
      facets: f < g ? [facets[0], facets[1]] : [facets[1], facets[0]],
    });
  }
  const directions: (Vec2 | undefined)[] = [];
  for (const { ray, ends } of joints) {
    for (const q of ends) {
      const d: Vec2 = [q[0] - o[0], q[1] - o[1]];
      if (Math.hypot(d[0], d[1]) <= FIT) continue;
      const u = unit2(d);
      const known = (directions[ray] ??= u);
      if (Math.hypot(u[0] - known[0], u[1] - known[1]) > FIT) return null;
    }
  }
  const [n, f, r, b] = directions;
  if (!n || !f || !r || !b || Math.hypot(f[0] - b[0], f[1] - b[1]) > FIT) return null;
  const turn = Math.sign(cross2(n, b));
  const e: Vec2 = [-n[1] * turn, n[0] * turn];
  const alpha = Math.atan2(Math.abs(cross2(n, b)), n[0] * b[0] + n[1] * b[1]);
  if (!(alpha > FIT && alpha < Math.PI / 2 - FIT)) return null;

  // Which side the flap lies on, before and after.
  const lid = joints.find((j) => j.ray === 2)!;
  const up = above(from, lid.facets[0], lid.facets[1]) > 0 ? 1 : -1;
  // Of the end's two halves the front one is over the other; elsewhere the part named second is.
  for (const { ray, folded, facets } of joints)
    if (above(folded, facets[1], facets[0]) !== (ray === 2 ? -up : up)) return null;
  const moving = [...front.ids, ...end, ...back.ids];
  for (const state of [from, to])
    for (const id of moving) {
      const poly = planePoly(model.facets, state, id);
      for (const under of still)
        if (above(state, id, under) !== up && overlaps(poly, planePoly(model.facets, state, under)))
          return null;
    }
  // Paper that shares no crease keeps out of the way too: a rigid part keeps its own layers in
  // order, turned over with it, and two parts that fold flat on each other lie wholly on one side.
  for (const [k, id] of moving.entries())
    for (const other of moving.slice(k + 1)) {
      const [p, q] = [body.get(id)!, body.get(other)!];
      if (p === q) {
        if (!overlaps(planePoly(model.facets, from, id), planePoly(model.facets, from, other)))
          continue;
        const flip = p === FRONT_END ? 1 : -1;
        if (above(to, id, other) !== flip * above(from, id, other)) return null;
        continue;
      }
      const [first, second] = p < q ? [id, other] : [other, id];
      for (const state of [from, to])
        if (
          above(state, second, first) !== (rayOf(p, q) === 2 ? -up : up) &&
          overlaps(planePoly(model.facets, state, id), planePoly(model.facets, state, other))
        )
          return null;
    }

  // Every part lies between its two rays, and the path takes it to its place in `to`.
  const rig: SquashRig = { o, n, e, alpha, up, body };
  const flat = raysAt(alpha, 0);
  const landing = raysAt(alpha, Math.PI);
  const at = [0, 0, 0];
  for (const id of moving) {
    const part = body.get(id)!;
    for (const p of facetOf(model.facets, id).poly) {
      const k = shares(rig, flat, part, apply(xfOf(from, id), p));
      if (k[0] < -FIT || k[1] < -FIT) return null;
      const landed = apply(xfOf(to, id), p);
      place(rig, landing, part, k, at, 0);
      if (Math.hypot(at[0]! - landed[0], at[1]! - landed[1], at[2]!) > FIT) return null;
    }
  }
  return rig;
}

/**
 * Squashes that share a phase, on its coarse mesh (one, or several whose moving parts each belong
 * to the first rig that names them): writes the pose at u (0..1) into its second argument
 * (vertexCount × 3, plane space, ideal paper). `phase` is the phase's view (`coarse.ts`).
 */
export function squashPose(
  rigs: readonly SquashRig[],
  phase: Phase,
  mesh: PbdMesh,
): (u: number, out: Float64Array | Float32Array) => void {
  const nV = mesh.vertexCount;
  const bodies = new Int32Array(nV);
  // A moving vertex by its rig and its shares of its body's rays, a still one by its place.
  const owner: (SquashRig | null)[] = [];
  const at: Vec2[] = [];
  for (let v = 0; v < nV; v++) {
    const id = mesh.facets[mesh.vertFacets[mesh.vertFacetStart[v]!]!]!;
    const rig = rigs.find((r) => (r.body.get(id) ?? STILL) !== STILL) ?? null;
    const body = rig?.body.get(id) ?? STILL;
    const q = apply(xfOf(phase.from, id), [mesh.paper[v * 2]!, mesh.paper[v * 2 + 1]!]);
    bodies[v] = body;
    owner.push(rig);
    at.push(rig ? shares(rig, raysAt(rig.alpha, 0), body, q) : q);
  }
  return (u, out) => {
    const theta = Math.PI * smootherstep(u);
    const rays = rigs.map((rig) => raysAt(rig.alpha, theta));
    for (let v = 0; v < nV; v++) {
      const k = at[v]!;
      const rig = owner[v];
      if (!rig) {
        out[v * 3] = k[0];
        out[v * 3 + 1] = k[1];
        out[v * 3 + 2] = 0;
      } else place(rig, rays[rigs.indexOf(rig)]!, bodies[v]!, k, out, v * 3);
    }
  };
}

/** The frames of squashes played together: `frames + 1` even moments of paper with no thickness. */
export function squashFrames(
  rigs: readonly SquashRig[],
  phase: Phase,
  mesh: PbdMesh,
  frames: number,
): Float32Array {
  const stride = mesh.vertexCount * 3;
  const out = new Float32Array((frames + 1) * stride);
  const pose = squashPose(rigs, phase, mesh);
  for (let k = 0; k <= frames; k++) pose(k / frames, out.subarray(k * stride, (k + 1) * stride));
  return out;
}

/** The guide's record. Each facet is stacked by its own normal. */
export const squashFold: Guide<SquashRig> = {
  name: 'squashFold',
  find: findSquash,
  // Rigid facets and no bends: nothing to cut.
  cuts: () => new Map(),
  frames: (rig, phase, mesh, frames) => squashFrames([rig], phase, mesh, frames),
  exact: (rig, phase, mesh) => squashPose([rig], phase, mesh),
  stacking: () => BY_NORMAL,
  durationMs: SQUASH.SQUASH_MS,
  numbers: SQUASH,
};
