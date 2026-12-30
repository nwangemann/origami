// The guided windmill collapse: a flat sheet whose four edges come to the middle at once while its
// four corners are pinched out into points, two to one side and two to the other, every facet rigid
// at every moment. Pure engine code.
//
// The paper in the middle, a rectangle, stays still. At each of its corners four creases fold: the
// rectangle's two sides, the sheet's diagonal and a slant. Three fold one way and one, the slant,
// the other. Such a vertex folds flat, and a rigid one moves on a path with a closed form: the
// tangents of its creases' half angles keep fixed ratios. Creases across from each other turn by
// equal angles, in opposite senses for the odd crease o and the one across from it, a, and in one
// sense for the other two, b and c. Just off the flat sheet the turns must balance
// (a₁·a + o₁·o + b₁·(b + c) = 0 with o₁ = −a₁, b₁ = c₁), which gives the ratio:
//
//   tan(a₁/2) / tan(b₁/2) = |b + c| / |a − o|      (√2 − 1 for a square windmill base)
//
// Each side of the rectangle joins two corners, so the ratios run round the ring. The slants of the
// two corners on one side point at each other, so the ring closes, and one number moves the whole
// sheet. With slants that chase each other round the rectangle it does not close: that form is
// reached by folding points round from this one, and `find` refuses it.
//
// The creases of each corner mirror its neighbors', so two mirror planes stand on the rectangle's
// midlines for the whole path. `find` checks that each corner's paper stays in its own quarter,
// where four sectors round one point never meet but at their creases, and that all of it stays on
// one side of the still paper: then nothing passes through anything.
//
// Two of the four sectors turn about the rectangle's sides, and the diagonal and the slant lie one
// on each. So a point's distance from a midline plane changes with the cosine of one side's angle,
// which only falls: paper that is in its quarter at both ends of the path never leaves it between.
import { SNAP } from '../constants.ts';
import { apply, det, identity, isoEquals } from '../geom/iso.ts';
import { xfCompose, xfIdentity, xfRotation, type Xf } from '../geom/xf3.ts';
import { facetOf, planePoly, xfOf } from '../state.ts';
import type { Model, Phase, Vec2 } from '../types.ts';
import * as WINDMILL from '../windmillConstants.ts';
import { moveOf } from './classify.ts';
import { smootherstep } from './ease.ts';
import { cross2, unit2 } from './flap.ts';
import type { Guide } from './guide.ts';
import type { PbdMesh } from './pbdMesh.ts';
import { BY_NORMAL } from './stacking.ts';

/** Tolerance on places and ratios read from the two states. */
const FIT = SNAP * 10;

/** The numbers of a rigid transform (`xf3.ts`). */
const XF = 12;

/** A body that moves: the body it hangs from, and the crease between them. */
interface Joint {
  body: number;
  parent: number;
  /** A point of the crease and its direction, the moving body on its left; plane space. */
  p: Vec2;
  d: Vec2;
  /** +1 when the body rises as it folds, −1 when it sinks. */
  sign: number;
  /** The tangent of half its angle, as a share of the motion's own. */
  weight: number;
}

/** A windmill collapse, ready to move. */
interface WindmillRig {
  /** Per facet of the phase's view: its rigid body. Body 0 is the still paper. */
  body: Map<number, number>;
  bodies: number;
  /** The moving bodies, each after the one it hangs from. */
  joints: Joint[];
}

/** A crease that folds, in plane space. */
interface Fold {
  a: Vec2;
  b: Vec2;
  /** +1 for a valley as seen. */
  sign: number;
  /** The bodies on its two sides. */
  sides: [number, number];
  weight: number;
}

/** A folding crease as it leaves a point. */
interface Ray {
  fold: Fold;
  d: Vec2;
}

/** A point where folding creases end, with the creases that leave it, counter-clockwise. */
interface Vertex {
  at: Vec2;
  rays: Ray[];
}

/** A rectangle's middle and the directions of its sides: its midlines run along them. */
interface Frame {
  middle: Vec2;
  axes: [Vec2, Vec2];
}

const near = (p: Vec2, q: Vec2): boolean => Math.hypot(p[0] - q[0], p[1] - q[1]) <= FIT;

/** Every body's place at progress `e` (0 flat, 1 folded). */
function bodiesAt(rig: WindmillRig, e: number, out: Xf, turn: Xf): void {
  const s = Math.sin((Math.PI / 2) * e);
  const c = Math.cos((Math.PI / 2) * e);
  xfIdentity(out, 0);
  for (const { body, parent, p, d, sign, weight } of rig.joints) {
    xfRotation(p, [d[0], d[1], 0], sign * 2 * Math.atan2(weight * s, c), turn, 0);
    xfCompose(out, parent * XF, turn, 0, out, body * XF);
  }
}

/** Writes where a body's transform puts the plane point `q` into `out` at `at`. */
function place(
  xf: Xf,
  body: number,
  q: Vec2,
  out: Float64Array | Float32Array | number[],
  at: number,
): void {
  const o = body * XF;
  for (let i = 0; i < 3; i++)
    out[at + i] = xf[o + i * 3]! * q[0] + xf[o + i * 3 + 1]! * q[1] + xf[o + 9 + i]!;
}

/** The points where folding creases end. */
function raysByPoint(folds: readonly Fold[]): Vertex[] {
  const points: Vertex[] = [];
  for (const fold of folds)
    for (const [p, q] of [
      [fold.a, fold.b],
      [fold.b, fold.a],
    ] as const) {
      let point = points.find((k) => near(k.at, p));
      if (!point) points.push((point = { at: p, rays: [] }));
      point.rays.push({ fold, d: unit2([q[0] - p[0], q[1] - p[1]]) });
    }
  for (const { rays } of points)
    rays.sort((r, s) => Math.atan2(r.d[1], r.d[0]) - Math.atan2(s.d[1], s.d[0]));
  return points;
}

/**
 * The shares a vertex of four creases gives its rays, in their order, or null when it cannot fold:
 * one crease of the other sense, and turns that balance just off the flat sheet.
 */
function sharesOf(rays: readonly Ray[]): number[] | null {
  const valleys = rays.filter((r) => r.fold.sign > 0).length;
  if (valleys !== 1 && valleys !== 3) return null;
  const odd = rays.findIndex((r) => r.fold.sign > 0 === (valleys === 1));
  const [o, b, a, c] = [0, 1, 2, 3].map((k) => rays[(odd + k) % 4]!.d) as [Vec2, Vec2, Vec2, Vec2];
  const lone: Vec2 = [a[0] - o[0], a[1] - o[1]];
  const pair: Vec2 = [b[0] + c[0], b[1] + c[1]];
  const ratio = Math.hypot(pair[0], pair[1]) / Math.hypot(lone[0], lone[1]);
  if (!(ratio > FIT) || !near([-ratio * lone[0], -ratio * lone[1]], pair)) return null;
  return rays.map((_, k) => ((k - odd + 4) % 2 === 0 ? ratio : 1));
}

/**
 * Gives every fold its weight, from vertex to vertex, or says that the ratios do not agree or do
 * not reach every fold. They are scaled so that the fastest crease leads at the start by as much
 * as the slowest one trails: neither end of the motion is then hurried.
 */
function weigh(folds: readonly Fold[], links: readonly { rays: Ray[]; shares: number[] }[]) {
  folds[0]!.weight = 1;
  for (let pass = 0; pass < links.length + 1; pass++)
    for (const { rays, shares } of links) {
      const known = rays.findIndex((r) => r.fold.weight > 0);
      if (known < 0) continue;
      const unit = rays[known]!.fold.weight / shares[known]!;
      for (const [k, { fold }] of rays.entries()) {
        const weight = unit * shares[k]!;
        if (fold.weight === 0) fold.weight = weight;
        else if (Math.abs(fold.weight - weight) > FIT) return false;
      }
    }
  const weights = folds.map((f) => f.weight);
  const middle = Math.sqrt(Math.min(...weights) * Math.max(...weights));
  if (!(middle > 0)) return false;
  for (const f of folds) f.weight /= middle;
  return true;
}

/**
 * The windmill collapse's rig for a phase on its view's facets (`coarse.ts`), or null when the
 * phase is not one: a `collapse` of a sheet that lies flat in one piece, in which four creases fold
 * at each corner of a rectangle that keeps its place, the corners mirror each other, no slant
 * closes sooner than the square base's, the ratios agree round the ring, and the rigid path keeps
 * every crease joined and each corner's paper in its quarter, stays on one side of the still paper
 * and ends on `to`.
 */
function findWindmill(model: Model, phase: Phase): WindmillRig | null {
  const { op, from, to } = phase;
  if (op.kind !== 'collapse' || from.leaves.length === 0) return null;
  const xf = xfOf(from, from.leaves[0]!);
  if (from.leaves.some((id) => !isoEquals(xfOf(from, id), xf, FIT))) return null;

  // The rigid bodies: facets joined by creases that stay flat. The still paper is one of them.
  const leaves = new Set(from.leaves);
  const creases = model.creases.filter((c) => leaves.has(c.facets[0]) && leaves.has(c.facets[1]));
  const turnOf = (id: number): number => to.angle.get(id) ?? 0;
  const body = new Map<number, number>();
  let bodies = 0;
  const still = from.leaves.filter((id) => isoEquals(moveOf(from, to, id), identity(), FIT));
  for (const seed of [...still, ...from.leaves]) {
    if (body.has(seed)) continue;
    const queue = [seed];
    body.set(seed, bodies);
    for (const id of queue)
      for (const { id: crease, facets } of creases) {
        if (turnOf(crease) !== 0 || !facets.includes(id)) continue;
        const other = facets[0] === id ? facets[1] : facets[0];
        if (body.has(other)) continue;
        body.set(other, bodies);
        queue.push(other);
      }
    bodies++;
  }
  if (still.length === 0 || still.some((id) => body.get(id) !== 0)) return null;

  const front = det(xf) > 0 ? 1 : -1;
  const folds: Fold[] = [];
  for (const { id, a, b, facets } of creases) {
    if ((from.angle.get(id) ?? 0) !== 0) return null;
    const angle = turnOf(id);
    if (angle === 0) continue;
    const sides: [number, number] = [body.get(facets[0])!, body.get(facets[1])!];
    if (Math.abs(Math.abs(angle) - 180) > SNAP || sides[0] === sides[1]) return null;
    folds.push({
      a: apply(xf, a),
      b: apply(xf, b),
      sign: front * Math.sign(angle),
      sides,
      weight: 0,
    });
  }

  // The vertices, and the places where one crease runs on through a point as two.
  const corners: Vertex[] = [];
  const links: { rays: Ray[]; shares: number[] }[] = [];
  for (const { at, rays } of raysByPoint(folds)) {
    const [r, s] = rays;
    if (rays.length === 4) {
      const shares = sharesOf(rays);
      if (!shares || Math.min(...shares) < WINDMILL.WINDMILL_RATIO_MIN - FIT) return null;
      corners.push({ at, rays });
      links.push({ rays, shares });
    } else if (rays.length === 2 && near(r!.d, [-s!.d[0], -s!.d[1]])) {
      if (r!.fold.sign !== s!.fold.sign) return null;
      links.push({ rays, shares: [1, 1] });
    }
  }
  const frame = corners.length === 4 ? frameOf(corners.map((c) => c.at)) : null;
  if (!frame || !isMirrored(corners, frame)) return null;
  const stillPolys = still.map((id) => planePoly(model.facets, from, id));
  if (!corners.every(({ at: p }) => stillPolys.some((poly) => poly.some((q) => near(p, q)))))
    return null;
  if (!weigh(folds, links)) return null;

  // Every body hangs from the still paper by one crease after another.
  const joints: Joint[] = [];
  const reached = [0];
  for (const parent of reached)
    for (const { a, b, sides, sign, weight } of folds) {
      if (!sides.includes(parent)) continue;
      const next = sides[0] === parent ? sides[1] : sides[0];
      if (reached.includes(next)) continue;
      reached.push(next);
      const d = unit2([b[0] - a[0], b[1] - a[1]]);
      const left = leftOf(a, d, middleOf(model, phase, body, next));
      joints.push({
        body: next,
        parent,
        p: a,
        d: left ? d : [-d[0], -d[1]],
        sign,
        weight,
      });
    }
  if (reached.length !== bodies) return null;
  const rig: WindmillRig = { body, bodies, joints };
  return keepsPaper(model, phase, rig, folds, frame) ? rig : null;
}

/** The rectangle four points are the corners of (equal diagonals with one middle), or null. */
function frameOf(points: readonly Vec2[]): Frame | null {
  const [p, ...rest] = points as [Vec2, Vec2, Vec2, Vec2];
  for (const [k, q] of rest.entries()) {
    const [r, s] = rest.filter((_, i) => i !== k) as [Vec2, Vec2];
    if (!near([p[0] + q[0], p[1] + q[1]], [r[0] + s[0], r[1] + s[1]])) continue;
    const [m, n] = [Math.hypot(p[0] - q[0], p[1] - q[1]), Math.hypot(r[0] - s[0], r[1] - s[1])];
    if (Math.abs(m - n) > FIT) continue;
    return {
      middle: [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2],
      axes: [unit2([r[0] - p[0], r[1] - p[1]]), unit2([s[0] - p[0], s[1] - p[1]])],
    };
  }
  return null;
}

/** How far `p` lies from the frame's middle along one of its axes. */
const along = ({ middle }: Frame, axis: Vec2, p: readonly number[]): number =>
  (p[0]! - middle[0]) * axis[0] + (p[1]! - middle[1]) * axis[1];

/**
 * Whether both sides of the rectangle fold at every corner, and the corner across each midline has
 * the same creases in the mirror: their directions and their senses.
 */
function isMirrored(corners: readonly Vertex[], frame: Frame): boolean {
  return corners.every(({ at, rays }) =>
    frame.axes.every((axis) => {
      const off = along(frame, axis, at);
      const inward = -Math.sign(off);
      const across: Vec2 = [at[0] - 2 * off * axis[0], at[1] - 2 * off * axis[1]];
      const twin = corners.find((c) => near(c.at, across));
      if (!twin || !rays.some(({ d }) => near(d, [inward * axis[0], inward * axis[1]])))
        return false;
      return rays.every(({ fold, d }) => {
        const turned = 2 * (d[0] * axis[0] + d[1] * axis[1]);
        const image: Vec2 = [d[0] - turned * axis[0], d[1] - turned * axis[1]];
        return twin.rays.some((t) => t.fold.sign === fold.sign && near(t.d, image));
      });
    }),
  );
}

const leftOf = (p: Vec2, d: Vec2, q: Vec2): boolean => cross2(d, [q[0] - p[0], q[1] - p[1]]) > 0;

/** The middle of a body's largest facet as it lies in `from`; the first of equals. */
function middleOf(model: Model, phase: Phase, body: Map<number, number>, k: number): Vec2 {
  let best: Vec2 = [0, 0];
  let most = 0;
  for (const id of phase.from.leaves) {
    if (body.get(id) !== k) continue;
    const poly = planePoly(model.facets, phase.from, id);
    let area = 0;
    for (let i = 0; i < poly.length; i++) area += cross2(poly[i]!, poly[(i + 1) % poly.length]!);
    if (area <= most + SNAP) continue;
    most = area;
    best = [
      poly.reduce((s, p) => s + p[0], 0) / poly.length,
      poly.reduce((s, p) => s + p[1], 0) / poly.length,
    ];
  }
  return best;
}

/**
 * Whether the path keeps every crease joined, the still paper clear and each corner's paper in its
 * quarter, and lands on `to`. A facet on one side of a midline stays there; one that lies across it
 * may only turn along it.
 */
function keepsPaper(
  model: Model,
  phase: Phase,
  rig: WindmillRig,
  folds: readonly Fold[],
  frame: Frame,
): boolean {
  const { from, to } = phase;
  const xf = new Float64Array(rig.bodies * XF);
  const turn = new Float64Array(XF);
  const [p, q] = [
    [0, 0, 0],
    [0, 0, 0],
  ] as [number[], number[]];
  const apart = (): number => Math.hypot(p[0]! - q[0]!, p[1]! - q[1]!, p[2]! - q[2]!);
  const up = rig.joints[0]!.sign;
  // The side of each midline plane that each facet lies on, 0 when it lies across the plane.
  const facets = from.leaves.map((id) => {
    const poly = planePoly(model.facets, from, id);
    const sides = frame.axes.map((axis) => {
      const offs = poly.map((corner) => along(frame, axis, corner));
      return Math.min(...offs) >= -FIT ? 1 : Math.max(...offs) <= FIT ? -1 : 0;
    });
    return { id, sides };
  });
  const last = WINDMILL.WINDMILL_CHECKS;
  for (let k = 1; k <= last; k++) {
    bodiesAt(rig, k / last, xf, turn);
    for (const { a, b, sides } of folds)
      for (const end of [a, b]) {
        place(xf, sides[0], end, p, 0);
        place(xf, sides[1], end, q, 0);
        if (apart() > FIT) return false;
      }
    for (const { id, sides } of facets)
      for (const corner of facetOf(model.facets, id).poly) {
        const flat = apply(xfOf(from, id), corner);
        place(xf, rig.body.get(id)!, flat, p, 0);
        if (up * p[2]! < -FIT) return false;
        for (const [i, axis] of frame.axes.entries()) {
          const off = along(frame, axis, p);
          const side = sides[i]!;
          if (side === 0 ? Math.abs(off - along(frame, axis, flat)) > FIT : side * off < -FIT)
            return false;
        }
        if (k !== last) continue;
        const landed = apply(xfOf(to, id), corner);
        [q[0], q[1], q[2]] = [landed[0], landed[1], 0];
        if (apart() > FIT) return false;
      }
  }
  return true;
}

/**
 * The collapse on the phase's coarse mesh: writes the pose at u (0..1) into its second argument
 * (vertexCount × 3, plane space, ideal paper). `phase` is the phase's view (`coarse.ts`).
 */
function windmillPose(
  rig: WindmillRig,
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
  const xf = new Float64Array(rig.bodies * XF);
  const turn = new Float64Array(XF);
  return (u, out) => {
    bodiesAt(rig, smootherstep(u), xf, turn);
    for (let v = 0; v < nV; v++) place(xf, bodies[v]!, at[v]!, out, v * 3);
  };
}

/** The collapse's frames: `frames + 1` even moments of paper with no thickness. */
function windmillFrames(
  rig: WindmillRig,
  phase: Phase,
  mesh: PbdMesh,
  frames: number,
): Float32Array {
  const stride = mesh.vertexCount * 3;
  const out = new Float32Array((frames + 1) * stride);
  const pose = windmillPose(rig, phase, mesh);
  for (let k = 0; k <= frames; k++) pose(k / frames, out.subarray(k * stride, (k + 1) * stride));
  return out;
}

/** The guide's record. Each facet is stacked by its own normal. */
export const windmillCollapse: Guide<WindmillRig> = {
  name: 'windmillCollapse',
  find: findWindmill,
  // Rigid facets and no bends: nothing to cut.
  cuts: () => new Map(),
  frames: windmillFrames,
  exact: windmillPose,
  stacking: () => BY_NORMAL,
  durationMs: WINDMILL.WINDMILL_MS,
  numbers: WINDMILL,
};
