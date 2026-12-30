// The guided pull: two loose points that lie over the middle of a flat model, one wrapped round
// each side of it, are drawn apart, and the paper between them turns up over the middle, on both
// faces at once (the paper boat's last pull). Every facet is rigid at every moment.
// Pure engine code.
//
// The middle keeps its place. Below it, on each face, hangs a panel, which turns up about one line,
// the bottom. Each point is a tip of two layers, one a face, joined along its keel; a crease joins
// each layer to the panel of its face, and crease, keel and bottom meet at the tip's corner on the
// bottom line. In the frame at such a corner, with x along the bottom toward the other corner, y
// toward the middle and z out of the face the layer lies on, let the crease lie at the angle b
// under the bottom and the keel at a over it at the start, and let the panel be turned by θ, from 0
// to 180°:
//
// - the crease is at m = (cos b, −sin b·cos θ, sin b·sin θ);
// - the keel stays in the middle's plane, for the two faces are mirror images in it: it is at
//   s = (cos φ, sin φ, 0), and as the layer between them keeps its angle, s·m = cos(a + b). So
//   φ = atan2(−sin b·cos θ, cos b) + acos(cos(a + b) / |(cos b, sin b·cos θ)|), which goes from a
//   to a + 2b.
//
// A point k₁·m₀ + k₂·s₀ of a tip as it lies at the start is k₁·m + k₂·s as it turns. With k₁ ≥ 0 it
// stays on its own face's side of the middle, as the panels do. The keel only turns outward, so the
// two tips, side by side at the start, never meet: nothing passes through anything.
import { SNAP } from '../constants.ts';
import { apply, det, identity, isoEquals } from '../geom/iso.ts';
import { overlaps } from '../geom/poly.ts';
import * as PULL from '../pullConstants.ts';
import { facetOf, planePoly, rankOf, xfOf } from '../state.ts';
import type { FlatState, Iso2, Model, Phase, Vec2 } from '../types.ts';
import { moveOf, reflectionAxis } from './classify.ts';
import { smootherstep } from './ease.ts';
import { cross2 } from './flap.ts';
import type { Guide } from './guide.ts';
import type { PbdMesh } from './pbdMesh.ts';
import { BY_NORMAL } from './stacking.ts';

/** Tolerance on places and directions read from the two states. */
const FIT = SNAP * 10;

/** The parts: the middle, the panels, and the tips at either corner. */
const MIDDLE = 0;
const PANEL = 1;
const TIP = 2;

/** Where a facet moves: its part, and the face of the middle it lies on (+1 over it as seen). */
interface Body {
  /** `MIDDLE`, `PANEL`, or `TIP` plus the tip's corner, 0 or 1. */
  part: number;
  face: 1 | -1;
}

/** A pull, ready to move. */
interface PullRig {
  /** The first corner, plane space; the bottom runs from it along `x`, the middle lies toward `y`. */
  o: Vec2;
  x: Vec2;
  y: Vec2;
  /** How far apart the two corners are. */
  width: number;
  /** Per corner: the crease's angle under the bottom and the keel's over it, radians. */
  corners: [{ b: number; a: number }, { b: number; a: number }];
  /** Per facet of the phase's view. */
  body: Map<number, Body>;
}

/** A corner's crease and keel in its own frame, with the panels turned by `theta`. */
function raysAt({ a, b }: { a: number; b: number }, theta: number): [number[], number[]] {
  const across = Math.cos(b);
  const up = -Math.sin(b) * Math.cos(theta);
  const phi =
    Math.atan2(up, across) +
    Math.acos(Math.min(1, Math.max(-1, Math.cos(a + b) / Math.hypot(across, up))));
  return [
    [across, up, Math.sin(b) * Math.sin(theta)],
    [Math.cos(phi), Math.sin(phi), 0],
  ];
}

/** The rays of both corners at one moment, and the panels' turn. */
interface Moment {
  theta: number;
  rays: [[number[], number[]], [number[], number[]]];
}

const momentAt = (rig: PullRig, theta: number): Moment => ({
  theta,
  rays: [raysAt(rig.corners[0], theta), raysAt(rig.corners[1], theta)],
});

/** Plane point `q` in the rig's frame: along the bottom, and toward the middle. */
function inFrame(rig: Pick<PullRig, 'o' | 'x' | 'y'>, q: Vec2): Vec2 {
  const d: Vec2 = [q[0] - rig.o[0], q[1] - rig.o[1]];
  return [d[0] * rig.x[0] + d[1] * rig.x[1], d[0] * rig.y[0] + d[1] * rig.y[1]];
}

/** What a point is followed by: its shares of its tip's two rays at the start, or its place. */
function followed(rig: PullRig, start: Moment, body: Body, q: Vec2): Vec2 {
  const [x, y] = inFrame(rig, q);
  if (body.part < TIP) return [x, y];
  const k = body.part - TIP;
  const [m, s] = start.rays[k]!;
  const along = k === 0 ? x : rig.width - x;
  const w = m[0]! * s[1]! - m[1]! * s[0]!;
  return [(along * s[1]! - y * s[0]!) / w, (m[0]! * y - m[1]! * along) / w];
}

/** Writes the point followed by `k` at a moment into `out` at `at` (plane space, height). */
function place(
  rig: PullRig,
  now: Moment,
  { part, face }: Body,
  k: Vec2,
  out: Float64Array | Float32Array | number[],
  at: number,
): void {
  let [x, y] = k;
  let z = 0;
  if (part === PANEL) {
    z = -y * Math.sin(now.theta);
    y *= Math.cos(now.theta);
  } else if (part >= TIP) {
    const [m, s] = now.rays[part - TIP]!;
    const along = k[0] * m[0]! + k[1] * s[0]!;
    x = part === TIP ? along : rig.width - along;
    y = k[0] * m[1]! + k[1] * s[1]!;
    z = k[0] * m[2]!;
  }
  out[at] = rig.o[0] + x * rig.x[0] + y * rig.y[0];
  out[at + 1] = rig.o[1] + x * rig.x[1] + y * rig.y[1];
  out[at + 2] = face * z;
}

/** The point a move turns the plane about, or null for one that does not turn it. */
function pivotOf(m: Iso2): Vec2 | null {
  // The point that m leaves in place: (1 − m)·p = t.
  const [p, q, r, s] = [1 - m.a, -m.b, -m.c, 1 - m.d];
  const w = p * s - q * r;
  if (Math.abs(w) <= FIT) return null;
  return [(m.tx * s - q * m.ty) / w, (p * m.ty - r * m.tx) / w];
}

const angleIn = (state: FlatState, crease: number): number => state.angle.get(crease) ?? 0;
const isFolded = (deg: number): boolean => Math.abs(Math.abs(deg) - 180) <= SNAP;

/** Which face of the middle paper lies on in a state: +1 over all it covers, −1 under, else 0. */
function faceOf(model: Model, state: FlatState, id: number, middle: readonly number[]): number {
  const poly = planePoly(model.facets, state, id);
  let face = 0;
  for (const m of middle) {
    if (!overlaps(poly, planePoly(model.facets, state, m))) continue;
    const here = Math.sign(rankOf(state, id) - rankOf(state, m));
    if (face !== 0 && here !== face) return 0;
    face = here;
  }
  return face;
}

/**
 * The pull's rig for a phase on its view's facets (`coarse.ts`), or null when the phase is not one:
 * a `collapse` in which the panels are mirrored across the bottom, each tip turns about a corner on
 * it, and the rest keeps its place. The panels fold up along the bottom, the creases between them
 * and the tips open flat, the keels stay folded, and nothing else joins two parts.
 */
function findPull(model: Model, phase: Phase): PullRig | null {
  const { op, from, to } = phase;
  if (op.kind !== 'collapse') return null;
  const groups: { move: Iso2; ids: number[] }[] = [];
  const middle: number[] = [];
  for (const id of from.leaves) {
    const move = moveOf(from, to, id);
    if (isoEquals(move, identity(), FIT)) {
      middle.push(id);
      continue;
    }
    const group = groups.find((g) => isoEquals(g.move, move, FIT));
    if (group) group.ids.push(id);
    else groups.push({ move, ids: [id] });
  }
  const panels = groups.filter((g) => det(g.move) < 0);
  const tips = groups.filter((g) => det(g.move) > 0);
  if (panels.length !== 1 || tips.length !== 2 || middle.length === 0) return null;
  const bottom = reflectionAxis(panels[0]!.move);
  const [o, far] = tips.map((g) => pivotOf(g.move)) as [Vec2 | null, Vec2 | null];
  if (!bottom || !o || !far) return null;
  if (
    [o, far].some((p) => Math.abs(cross2(bottom.d, [p[0] - bottom.p[0], p[1] - bottom.p[1]])) > FIT)
  )
    return null;
  const width = Math.hypot(far[0] - o[0], far[1] - o[1]);
  if (width <= FIT) return null;
  const x: Vec2 = [(far[0] - o[0]) / width, (far[1] - o[1]) / width];
  // The panels hang on the side away from the middle.
  const hang = panels[0]!.ids.flatMap((id) => planePoly(model.facets, from, id));
  const left: Vec2 = [-x[1], x[0]];
  const over = hang.some((p) => inFrame({ o, x, y: left }, p)[1] > FIT);
  const y: Vec2 = over ? [x[1], -x[0]] : left;
  const frame = { o, x, y };
  if (hang.some((p) => inFrame(frame, p)[1] > FIT)) return null;

  // The tips lie on the middle's two faces at the start, the panels at the end.
  const body = new Map<number, Body>(middle.map((id) => [id, { part: MIDDLE, face: 1 }]));
  const parts = [
    { ids: panels[0]!.ids, part: PANEL, state: to },
    { ids: tips[0]!.ids, part: TIP, state: from },
    { ids: tips[1]!.ids, part: TIP + 1, state: from },
  ];
  for (const { ids, part, state } of parts)
    for (const id of ids) {
      const face = faceOf(model, state, id, middle);
      if (face === 0) return null;
      body.set(id, { part, face: face > 0 ? 1 : -1 });
    }

  // Every crease between two bodies lies on its ray and opens or folds as the pull does.
  const angles: { b?: number; a?: number }[] = [{}, {}];
  const leaves = new Set(from.leaves);
  for (const { id, a, b, facets } of model.creases) {
    if (!leaves.has(facets[0]) || !leaves.has(facets[1])) continue;
    const [f, g] = [body.get(facets[0])!, body.get(facets[1])!].toSorted((p, q) => p.part - q.part);
    const [before, after] = [angleIn(from, id), angleIn(to, id)];
    const same = f!.face === g!.face;
    const xf = xfOf(from, facets[0]);
    const ends = [apply(xf, a), apply(xf, b)].map((p) => inFrame(frame, p));
    if (f!.part === g!.part && (same || f!.part === MIDDLE)) {
      if (Math.abs(before - after) > SNAP) return null;
    } else if (f!.part === MIDDLE && g!.part === PANEL) {
      if (Math.abs(before) > SNAP || !isFolded(after)) return null;
      if (ends.some((p) => Math.abs(p[1]) > FIT)) return null;
    } else {
      const crease = f!.part === PANEL && g!.part >= TIP && same;
      const keel = f!.part === g!.part && f!.part >= TIP;
      if (!crease && !keel) return null;
      if (!isFolded(before) || (crease ? Math.abs(after) > SNAP : Math.abs(before - after) > SNAP))
        return null;
      const corner = g!.part - TIP;
      const known = angles[corner]!;
      for (const [px, py] of ends) {
        const along = corner === 0 ? px : width - px;
        if (Math.hypot(along, py) <= FIT) continue;
        const angle = Math.atan2(crease ? -py : py, along);
        const had = crease ? (known.b ??= angle) : (known.a ??= angle);
        if (Math.abs(had - angle) > FIT) return null;
      }
    }
  }
  const [first, second] = angles;
  if (first?.a === undefined || first.b === undefined) return null;
  if (second?.a === undefined || second.b === undefined) return null;
  const corners: PullRig['corners'] = [
    { a: first.a, b: first.b },
    { a: second.a, b: second.b },
  ];
  // The keel ends short of the bottom line on the far side, and neither ray lies along it.
  if (
    corners.some(
      ({ a, b }) => !(a > FIT && b > FIT && b < Math.PI / 2 && a + 2 * b < Math.PI - FIT),
    )
  )
    return null;

  // Every tip lies between its two rays, beside the other, and the path takes all to `to`.
  const rig: PullRig = { ...frame, width, corners, body };
  const start = momentAt(rig, 0);
  const end = momentAt(rig, Math.PI);
  const at = [0, 0, 0];
  let reach = -Infinity;
  let begins = Infinity;
  for (const id of from.leaves) {
    const part = body.get(id)!;
    for (const p of facetOf(model.facets, id).poly) {
      const q = apply(xfOf(from, id), p);
      const k = followed(rig, start, part, q);
      if (part.part >= TIP && (k[0] < -FIT || k[1] < -FIT)) return null;
      if (part.part === TIP) reach = Math.max(reach, inFrame(rig, q)[0]);
      if (part.part === TIP + 1) begins = Math.min(begins, inFrame(rig, q)[0]);
      const landed = apply(xfOf(to, id), p);
      place(rig, end, part, k, at, 0);
      if (Math.hypot(at[0]! - landed[0], at[1]! - landed[1], at[2]!) > FIT) return null;
    }
  }
  return reach <= begins + FIT ? rig : null;
}

/**
 * The pull on the phase's coarse mesh: writes the pose at u (0..1) into its second argument
 * (vertexCount × 3, plane space, ideal paper). `phase` is the phase's view (`coarse.ts`).
 */
function pullPose(
  rig: PullRig,
  phase: Phase,
  mesh: PbdMesh,
): (u: number, out: Float64Array | Float32Array) => void {
  const nV = mesh.vertexCount;
  const start = momentAt(rig, 0);
  const bodies: Body[] = [];
  const at: Vec2[] = [];
  for (let v = 0; v < nV; v++) {
    const id = mesh.facets[mesh.vertFacets[mesh.vertFacetStart[v]!]!]!;
    const body = rig.body.get(id)!;
    bodies.push(body);
    const q = apply(xfOf(phase.from, id), [mesh.paper[v * 2]!, mesh.paper[v * 2 + 1]!]);
    at.push(followed(rig, start, body, q));
  }
  return (u, out) => {
    const now = momentAt(rig, Math.PI * smootherstep(u));
    for (let v = 0; v < nV; v++) place(rig, now, bodies[v]!, at[v]!, out, v * 3);
  };
}

/** The pull's frames: `frames + 1` even moments of paper with no thickness. */
function pullFrames(rig: PullRig, phase: Phase, mesh: PbdMesh, frames: number): Float32Array {
  const stride = mesh.vertexCount * 3;
  const out = new Float32Array((frames + 1) * stride);
  const pose = pullPose(rig, phase, mesh);
  for (let k = 0; k <= frames; k++) pose(k / frames, out.subarray(k * stride, (k + 1) * stride));
  return out;
}

/** The guide's record. Each facet is stacked by its own normal. */
export const pullPoints: Guide<PullRig> = {
  name: 'pullPoints',
  find: findPull,
  // Rigid facets and no bends: nothing to cut.
  cuts: () => new Map(),
  frames: pullFrames,
  exact: pullPose,
  stacking: () => BY_NORMAL,
  durationMs: PULL.PULL_MS,
  numbers: PULL,
};
