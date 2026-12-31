// The guides of the two plain reverse folds, played as paper a hand moves: bending where a hand
// bends it, exact and isometric. Pure engine code; the records at the end are what the engine asks
// (`guide.ts`).
//
// - Inside: the front still layers beside the line curl up as a cone from the foot P (a fan of
//   SOFT_FAN_RAYS rays between SOFT_FAN_FROM_DEG and SOFT_FAN_TO_DEG from the line, each turning
//   a share of the opening on a smooth profile), the back tip half turns over the line, and the
//   front tip half follows between the layers: a wedge of the front layers opening beside the
//   line, its one hinge spread into a bend.
// - Outside: the front half of the flap opens about the spine until it lies flat, rests, and closes
//   again with the tip wrapped round the outside of the still layers. While the paper round P is
//   folded, its tip can only leave its place on the vertex's other branch, which it reaches only
//   with the still layers at P flat; the still sector at P is planar then, and it runs from P to
//   the paper's edge, so on a flap that is not cut by other creases the whole front half opens.
//   Bending does not avoid it. The back tip half passes under the back still layers, so the model
//   rises meanwhile (a hand lifts it); the rise is part of the frames.
import { BOOK_PLAIN_SHEETS } from '../bookConstants.ts';
import {
  LIFT_CLEARANCE,
  SNAP,
  SOFT_FAN_FROM_DEG,
  SOFT_FAN_RAYS,
  SOFT_FAN_TO_DEG,
  SOFT_LAND_HOLD_GAP,
  SOFT_OUTSIDE_MS,
  SOFT_OUTSIDE_OPEN_END,
  SOLVED_MS,
  TH,
  FLAP_ROOT_SAMPLES,
  FLAP_WEDGE_SPARE_DEG,
} from '../constants.ts';
import { apply, det, invert } from '../geom/iso.ts';
import { centroid, overlaps } from '../geom/poly.ts';
import { planePoly, rankOf, xfOf } from '../state.ts';
import type { FlatState, Model, Phase, Vec2 } from '../types.ts';
import { smootherstep } from './ease.ts';
import { cross2, cross3, dot3, flapGeometry, rot, type FlapGeometry, type V3 } from './flap.ts';
import type { Guide, StackSlots } from './guide.ts';
import type { PbdMesh } from './pbdMesh.ts';
import { BY_NORMAL, heightBetween, type TipHalves } from './stacking.ts';

const DEG = Math.PI / 180;

/** A guided reverse fold, ready to move. */
interface SoftRig {
  kind: 'inside' | 'outside';
  g: FlapGeometry;
  /** Inside: the fan's rays from P (unit, plane space of `from`), nearest the line first. */
  rays: V3[];
  /** Inside: each ray's share of the opening (they sum to 1). */
  weights: number[];
  /** Per front still facet the fan crosses, each ray's segment through it in paper space. */
  cuts: Map<number, [Vec2, Vec2][]>;
  /** The facets that move with the front still layers: the fan's curl inside (any body layers with them), the opening half outside. */
  curl: Set<number>;
  /**
   * Inside, a flap that hangs in a body: the back still layers and the body's layers behind the
   * flap, which curl down on the mirrored fan as the front ones curl up (the opening is shared
   * and the spine swings in the plane). Empty for a free flap.
   */
  curlBack: Set<number>;
}

/** The flap of a reverse fold of one kind, with every facet in it, or null for any other phase. */
function flapOf(
  model: Model,
  phase: Phase,
  kind: SoftRig['kind'],
): { g: FlapGeometry; flap: Set<number> } | null {
  const { op } = phase;
  if (op.kind !== 'reverseFold' || op.reverse !== kind) return null;
  const g = flapGeometry(model, phase);
  return g && { g, flap: new Set([...g.moving, ...g.frontStill, ...g.backStill]) };
}

function findOutside(model: Model, phase: Phase): SoftRig | null {
  const found = flapOf(model, phase, 'outside');
  if (!found) return null;
  const { g, flap } = found;
  const { from } = phase;
  // The whole front half opens (see the file comment), so nothing but the flap may be there.
  if (from.leaves.some((id) => !flap.has(id))) return null;
  // More layers than these change places only while the model rests open (`book.ts`).
  if (new Set([...g.tipFront].map((id) => rankOf(from, id))).size > BOOK_PLAIN_SHEETS) return null;
  return {
    kind: 'outside',
    g,
    rays: [],
    weights: [],
    cuts: new Map(),
    curl: new Set(g.frontStill),
    curlBack: new Set(),
  };
}

function findInside(model: Model, phase: Phase): SoftRig | null {
  const found = flapOf(model, phase, 'inside');
  if (!found) return null;
  const { g, flap } = found;
  const { from } = phase;
  const { p, l, s0, beta } = g;
  const spare = FLAP_WEDGE_SPARE_DEG * DEG;
  // The fan lies past the reflected tip and short of the spine. The default spread is kept when
  // it fits; a flap with a wide tip angle gets the whole room between the two.
  const lo = beta + spare;
  const hi = Math.PI - beta - spare;
  let from0 = SOFT_FAN_FROM_DEG * DEG;
  let to0 = SOFT_FAN_TO_DEG * DEG;
  if (to0 <= lo + FAN_EPS || to0 > hi) [from0, to0] = [lo, hi];
  if (from0 >= to0) return null;
  const away = -Math.sign(cross2(l, s0));
  const rays: V3[] = [];
  const weights: number[] = [];
  for (let k = 0; k < SOFT_FAN_RAYS; k++) {
    const u = (k + 0.5) / SOFT_FAN_RAYS;
    const th = away * (from0 + (to0 - from0) * u);
    rays.push([
      l[0] * Math.cos(th) - l[1] * Math.sin(th),
      l[0] * Math.sin(th) + l[1] * Math.cos(th),
      0,
    ]);
    weights.push(Math.sin(Math.PI * u) ** 2);
  }
  const sum = weights.reduce((a, b) => a + b, 0);
  for (let k = 0; k < weights.length; k++) weights[k] = weights[k]! / sum;
  const last = rays[rays.length - 1]!;
  const lastAngle = to0 - ((to0 - from0) * 0.5) / SOFT_FAN_RAYS;
  const angleOf = (q: Vec2): number => fanAngle(g, q);

  // What curls: the front still layers and every other layer on the front of the stack (at or
  // above the front tip half's lowest rank) that lies in the fan's sector, a body the flap hangs
  // in. Nothing but the flap may lie in the tip itself; layers behind stay where they are. A layer
  // ranked between the tip's halves is in the tip's way only where the tip swings, from the spine
  // to its reflection in the line. Beside that it goes with the layers it is joined to
  // (`sortBeside`): ranks order only layers that overlap, so its place among the tip's says nothing.
  const cutRank = Math.min(...[...g.tipFront].map((id) => rankOf(from, id)));
  const backRank = Math.max(...[...g.tipBack].map((id) => rankOf(from, id)));
  const tip = [...g.moving].map((id) => planePoly(model.facets, from, id));
  const reach = 2;
  const sectorTo = (d: Vec2): Vec2[] =>
    ccw([
      p,
      [p[0] + l[0] * reach, p[1] + l[1] * reach],
      [p[0] + d[0] * reach, p[1] + d[1] * reach],
    ]);
  const sector = sectorTo([last[0], last[1]]);
  const along = 2 * (s0[0] * l[0] + s0[1] * l[1]);
  // The part of the swing on the still side: up to the spine's reflection in the line.
  const swing = sectorTo([along * l[0] - s0[0], along * l[1] - s0[1]]);
  const curl = new Set(g.frontStill);
  const behind = new Set<number>();
  const beside = new Set<number>();
  for (const id of from.leaves) {
    if (flap.has(id)) continue;
    const q = planePoly(model.facets, from, id);
    if (tip.some((t) => overlaps(q, t))) return null;
    if (!overlaps(q, sector)) continue;
    const r = rankOf(from, id);
    if (r >= cutRank) curl.add(id);
    else if (r <= backRank) behind.add(id);
    else if (overlaps(q, swing))
      return null; // between the halves: the tip would pass through it
    else beside.add(id);
  }
  if (!sortBeside(model, from, beside, curl, new Set([...g.backStill, ...behind]), behind))
    return null;
  // A flap in a body shares the opening: the back layers curl down as the front ones curl up,
  // so each side opens by half of what one side alone would need (a flap that is the whole
  // model opens its front layers only).
  const curlBack = new Set<number>();
  if (from.leaves.some((id) => !flap.has(id)))
    for (const id of [...g.backStill, ...behind]) curlBack.add(id);
  // A curling layer lies wholly on the still side of the line (or behind the foot), and meets the
  // layers that stay only where the fan does not reach: its creases to them lie past the last ray.
  const fanned = (q: Vec2): boolean => {
    if (Math.hypot(q[0] - p[0], q[1] - p[1]) <= SNAP * 10) return false;
    const th = angleOf(q);
    return th > -FAN_EPS && th < lastAngle + FAN_EPS;
  };
  for (const id of [...curl, ...curlBack]) {
    for (const q of planePoly(model.facets, from, id)) {
      const th = angleOf(q);
      if (Math.hypot(q[0] - p[0], q[1] - p[1]) > SNAP * 10 && th < -FAN_EPS && th > -Math.PI / 2)
        return null;
    }
  }
  for (const c of model.creases) {
    const [f, h] = c.facets;
    const sideOf = (id: number): number => (curl.has(id) ? 1 : curlBack.has(id) ? -1 : 0);
    const inF = sideOf(f);
    const inH = sideOf(h);
    if (inF === inH) continue;
    const other = inF !== 0 ? h : f;
    // The line itself, where a tip half hinges on its still layers.
    if ((inF || inH) === 1 && g.tipFront.has(other)) continue;
    if ((inF || inH) === -1 && g.tipBack.has(other)) continue;
    const xf = xfOf(from, f);
    const a = apply(xf, c.a);
    const b = apply(xf, c.b);
    for (let i = 0; i <= FAN_CREASE_SAMPLES; i++) {
      const t = i / FAN_CREASE_SAMPLES;
      if (fanned([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t])) return null;
    }
  }

  // Each curling facet is cut by every ray that crosses it.
  const cuts = new Map<number, [Vec2, Vec2][]>();
  for (const id of [...curl, ...curlBack]) {
    const q = planePoly(model.facets, from, id);
    const back = invert(xfOf(from, id));
    const segs: [Vec2, Vec2][] = [];
    for (const r of rays) {
      const seg = rayClip(q, p, [r[0], r[1]]);
      if (!seg) continue;
      segs.push([apply(back, seg[0]), apply(back, seg[1])]);
    }
    if (segs.length > 0) cuts.set(id, segs);
  }
  if (cuts.size === 0) return null;
  return { kind: 'inside', g, rays, weights, cuts, curl, curlBack };
}

/**
 * Gives each layer that lies beside the tip's swing, ranked between its halves, to the side it is
 * joined to across a crease, directly or through others of its kind: `curl` in front, `behind` at
 * the back (`back` holds the back still layers as well). False when one is joined to both sides or
 * to neither, or when a layer that goes to the back lies over one that goes to the front: the two
 * would pass through each other as the sides part.
 */
function sortBeside(
  model: Model,
  from: FlatState,
  beside: ReadonlySet<number>,
  curl: Set<number>,
  back: ReadonlySet<number>,
  behind: Set<number>,
): boolean {
  if (beside.size === 0) return true;
  const reached = (start: ReadonlySet<number>): Set<number> => {
    const out = new Set<number>();
    for (let grew = true; grew;) {
      grew = false;
      for (const { facets } of model.creases) {
        for (const [id, other] of [facets, facets.toReversed()] as [number, number][]) {
          if (!beside.has(id) || out.has(id) || !(start.has(other) || out.has(other))) continue;
          out.add(id);
          grew = true;
        }
      }
    }
    return out;
  };
  const toFront = reached(curl);
  const toBack = reached(back);
  for (const id of beside) if (toFront.has(id) === toBack.has(id)) return false;
  for (const f of toFront) {
    const poly = planePoly(model.facets, from, f);
    for (const b of toBack) {
      if (rankOf(from, b) > rankOf(from, f) && overlaps(planePoly(model.facets, from, b), poly))
        return false;
    }
  }
  for (const id of toFront) curl.add(id);
  for (const id of toBack) behind.add(id);
  return true;
}

/** Margin on the fan's angles (radians) and samples along a crease when a curling layer is checked. */
const FAN_EPS = 1e-7;
const FAN_CREASE_SAMPLES = 32;

/**
 * A point's angle about the foot P, from the line, positive toward the spine (away from the tip):
 * the fan's regions are read from it.
 */
function fanAngle(g: FlapGeometry, q: Vec2): number {
  const away = -Math.sign(cross2(g.l, g.s0));
  const off: Vec2 = [q[0] - g.p[0], q[1] - g.p[1]];
  return Math.atan2(away * cross2(g.l, off), off[0] * g.l[0] + off[1] * g.l[1]);
}

/** The part of the ray from p along d inside convex poly `q`, or null when it is shorter than SNAP. */
function rayClip(q: readonly Vec2[], p: Vec2, d: Vec2): [Vec2, Vec2] | null {
  const c = centroid(q);
  let t0 = 0;
  let t1 = Infinity;
  for (let i = 0; i < q.length; i++) {
    const a = q[i]!;
    const b = q[(i + 1) % q.length]!;
    // Inward normal of edge ab.
    let nx = -(b[1] - a[1]);
    let ny = b[0] - a[0];
    if (nx * (c[0] - a[0]) + ny * (c[1] - a[1]) < 0) [nx, ny] = [-nx, -ny];
    const len = Math.hypot(nx, ny);
    if (len < 1e-15) continue;
    nx /= len;
    ny /= len;
    const num = nx * (p[0] - a[0]) + ny * (p[1] - a[1]);
    const den = nx * d[0] + ny * d[1];
    if (Math.abs(den) < 1e-15) {
      if (num < -SNAP) return null;
      continue;
    }
    const t = -num / den;
    if (den > 0) t0 = Math.max(t0, t);
    else t1 = Math.min(t1, t);
  }
  if (!(t1 - t0 > SNAP)) return null;
  return [
    [p[0] + d[0] * t0, p[1] + d[1] * t0],
    [p[0] + d[0] * t1, p[1] + d[1] * t1],
  ];
}

// --- Frames ------------------------------------------------------------------------------------

const FIXED = 0;
const STILL_FRONT = 1;
const TIP_FRONT = 2;
const TIP_BACK = 3;
const STILL_BACK = 4;

/** A 3 × 3 matrix, row-major. */
type M3 = Float64Array;
const ident = (): M3 => Float64Array.of(1, 0, 0, 0, 1, 0, 0, 0, 1);
const mulV = (m: M3, x: V3): V3 => [
  m[0]! * x[0] + m[1]! * x[1] + m[2]! * x[2],
  m[3]! * x[0] + m[4]! * x[1] + m[5]! * x[2],
  m[6]! * x[0] + m[7]! * x[1] + m[8]! * x[2],
];
/** The matrix of a turn by th about unit axis k. */
function rotM(k: V3, th: number): M3 {
  const a = rot(k, th, [1, 0, 0]);
  const b = rot(k, th, [0, 1, 0]);
  const c = rot(k, th, [0, 0, 1]);
  return Float64Array.of(a[0], b[0], c[0], a[1], b[1], c[1], a[2], b[2], c[2]);
}
const norm = (v: V3): V3 => {
  const n = Math.hypot(v[0], v[1], v[2]);
  return [v[0] / n, v[1] / n, v[2] / n];
};
/** The turn taking the frame of (l, s) to that of (l2, s2), where angle(l, s) = angle(l2, s2). */
function frameMap(l: V3, s: V3, l2: V3, s2: V3): M3 {
  const u = norm([s[0] - l[0] * dot3(l, s), s[1] - l[1] * dot3(l, s), s[2] - l[2] * dot3(l, s)]);
  const n = cross3(l, u);
  const u2 = norm([
    s2[0] - l2[0] * dot3(l2, s2),
    s2[1] - l2[1] * dot3(l2, s2),
    s2[2] - l2[2] * dot3(l2, s2),
  ]);
  const n2 = cross3(l2, u2);
  // R = [l2 u2 n2] · [l u n]ᵀ
  const o = new Float64Array(9);
  for (let i = 0; i < 3; i++)
    for (let j = 0; j < 3; j++) o[i * 3 + j] = l2[i]! * l[j]! + u2[i]! * u[j]! + n2[i]! * n[j]!;
  return o;
}

/**
 * Inside: writes the turn of every region of the fan opened by `a` into `out`, nine numbers a
 * region (0 next to the line … rays.length beyond the fan, which does not turn). Each is the next
 * region's times the turn about the ray between them, written out by element for a ray in the
 * plane: the root search asks for it tens of thousands of times a fold, too often to make a
 * matrix each time.
 */
function fillFan(rig: SoftRig, a: number, out: Float64Array): void {
  const n = rig.rays.length;
  const { l } = rig.g;
  let [m0, m1, m2, m3, m4, m5, m6, m7, m8] = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  for (let k = n; k >= 0; k--) {
    if (k < n) {
      const kx = rig.rays[k]![0];
      const ky = rig.rays[k]![1];
      // Raises the line side of the ray.
      const up = Math.sign(kx * l[1] - ky * l[0]) || 1;
      const th = up * a * rig.weights[k]!;
      const c = Math.cos(th);
      const s = Math.sin(th);
      const dx = kx * (1 - c);
      const dy = ky * (1 - c);
      const r0 = c + kx * dx;
      const r1 = kx * dy;
      const r2 = ky * s;
      const r3 = ky * dx;
      const r4 = c + ky * dy;
      const r5 = -kx * s;
      const r6 = -ky * s;
      const r7 = kx * s;
      const a0 = m0 * r0 + m1 * r3 + m2 * r6;
      const a1 = m0 * r1 + m1 * r4 + m2 * r7;
      const a2 = m0 * r2 + m1 * r5 + m2 * c;
      const a3 = m3 * r0 + m4 * r3 + m5 * r6;
      const a4 = m3 * r1 + m4 * r4 + m5 * r7;
      const a5 = m3 * r2 + m4 * r5 + m5 * c;
      const a6 = m6 * r0 + m7 * r3 + m8 * r6;
      const a7 = m6 * r1 + m7 * r4 + m8 * r7;
      m8 = m6 * r2 + m7 * r5 + m8 * c;
      m0 = a0;
      m1 = a1;
      m2 = a2;
      m3 = a3;
      m4 = a4;
      m5 = a5;
      m6 = a6;
      m7 = a7;
    }
    const o = k * 9;
    out[o] = m0;
    out[o + 1] = m1;
    out[o + 2] = m2;
    out[o + 3] = m3;
    out[o + 4] = m4;
    out[o + 5] = m5;
    out[o + 6] = m6;
    out[o + 7] = m7;
    out[o + 8] = m8;
  }
}

/** Room for one opening's turns, reused by the root search. */
const fan = new Float64Array((SOFT_FAN_RAYS + 1) * 9);

/** Inside: per region of the fan opened by `a`, its turn. */
function fanTurns(rig: SoftRig, a: number): M3[] {
  fillFan(rig, a, fan);
  return Array.from({ length: rig.rays.length + 1 }, (_, k) => fan.slice(k * 9, k * 9 + 9));
}

/** Inside: the line's image in the fan opened by `a`. */
function fanLine(rig: SoftRig, a: number): V3 {
  fillFan(rig, a, fan);
  const { l } = rig.g;
  return [
    fan[0]! * l[0] + fan[1]! * l[1],
    fan[3]! * l[0] + fan[4]! * l[1],
    fan[6]! * l[0] + fan[7]! * l[1],
  ];
}

/** The opening at step i of the root search: squared spacing, since the root nears 0 at both ends. */
const scanAt = (i: number): number => (Math.PI * i * i) / (FLAP_ROOT_SAMPLES * FLAP_ROOT_SAMPLES);

const scans = new WeakMap<SoftRig, V3[]>();
/** The line's image C₀(a)·l at every step of the root search (index 0 unused): one table a rig. */
function fanScan(rig: SoftRig): V3[] {
  let t = scans.get(rig);
  if (!t) {
    t = Array.from({ length: FLAP_ROOT_SAMPLES + 1 }, (_, i) => fanLine(rig, scanAt(i)));
    scans.set(rig, t);
  }
  return t;
}

/**
 * Inside: the fan's opening a at which the front tip half's sector (from the line's image to the
 * spine s) keeps its size β; the root of dot(C₀(a)·l, s) = cos β that is not 0, nearest `prev`; NaN when none lies in (0, π].
 */
function fanRoot(rig: SoftRig, s: V3, prev: number): number {
  const cb = Math.cos(rig.g.beta);
  const f = (a: number): number => dot3(fanLine(rig, a), s) - cb;
  const scan = fanScan(rig);
  let best = Infinity;
  let x0 = scanAt(1);
  let f0 = dot3(scan[1]!, s) - cb;
  for (let i = 2; i <= FLAP_ROOT_SAMPLES; i++) {
    const x1 = scanAt(i);
    const f1 = dot3(scan[i]!, s) - cb;
    if (f0 === 0 || Math.sign(f0) !== Math.sign(f1)) {
      let lo = x0;
      let hi = x1;
      let flo = f0;
      for (let k = 0; k < 60; k++) {
        const mid = (lo + hi) / 2;
        // No number lies between the two any more: nothing further would change.
        if (mid === lo || mid === hi) break;
        const fm = f(mid);
        if (Math.sign(fm) === Math.sign(flo)) {
          lo = mid;
          flo = fm;
        } else hi = mid;
      }
      const r = (lo + hi) / 2;
      if (Math.abs(r - prev) < Math.abs(best - prev)) best = r;
    }
    x0 = x1;
    f0 = f1;
  }
  return best < Infinity ? best : Number.NaN;
}

/**
 * A reverse-fold guide's frames on the phase's coarse mesh (`frames + 1` poses, vertexCount × 3 each,
 * plane space, ideal paper). `phase` is the phase's view (`coarse.ts`).
 */
function softFrames(rig: SoftRig, phase: Phase, mesh: PbdMesh, frames: number): Float32Array {
  const { g } = rig;
  const nV = mesh.vertexCount;
  const body = new Uint8Array(nV);
  const region = new Int32Array(nV);
  const base = new Float64Array(nV * 3);
  const P: V3 = [g.p[0], g.p[1], 0];
  const l: V3 = [g.l[0], g.l[1], 0];
  const s0: V3 = [g.s0[0], g.s0[1], 0];
  const away = -Math.sign(cross2(g.l, g.s0));
  const angles = rig.rays.map((r) => Math.atan2(away * cross2(g.l, [r[0], r[1]]), dot3(l, r)));
  for (let v = 0; v < nV; v++) {
    let kind = FIXED;
    let q: Vec2 | null = null;
    for (let k = mesh.vertFacetStart[v]!; k < mesh.vertFacetStart[v + 1]!; k++) {
      const id = mesh.facets[mesh.vertFacets[k]!]!;
      q ??= apply(xfOf(phase.from, id), [mesh.paper[v * 2]!, mesh.paper[v * 2 + 1]!]);
      if (g.tipBack.has(id)) kind = TIP_BACK;
      else if (g.tipFront.has(id) && kind !== TIP_BACK) kind = TIP_FRONT;
      else if (rig.curl.has(id) && kind === FIXED) kind = STILL_FRONT;
      else if (rig.curlBack.has(id) && kind === FIXED) kind = STILL_BACK;
    }
    body[v] = kind;
    const off: Vec2 = [q![0] - P[0], q![1] - P[1]];
    base[v * 3] = off[0];
    base[v * 3 + 1] = off[1];
    // The fan region: how many rays lie between the point and the line.
    const th = Math.atan2(away * cross2(g.l, off), off[0] * l[0] + off[1] * l[1]);
    let r = 0;
    while (r < angles.length && angles[r]! < th - 1e-9) r++;
    // At the foot, and behind the line on the tip's side, nothing turns.
    region[v] = Math.hypot(off[0], off[1]) <= SNAP || th < -FAN_EPS ? angles.length : r;
  }

  // The spine's in-plane swing onto its reflection in the line (a flap in a body).
  const sEnd = rot(l, Math.PI, s0);
  const swing = Math.atan2(cross3(s0, sEnd)[2], dot3(s0, sEnd));
  const count = frames + 1;
  const out = new Float32Array(count * nV * 3);
  const rise = new Float64Array(count);
  let prevA = 0;
  // Set when some frame's opening has no root (the fan cannot open far enough): the frames are
  // then written as NaN, so the verdict's length residual fails the motion.
  let lost = false;
  for (let k = 0; k < count; k++) {
    const u = k / frames;
    let still: M3[];
    let front: M3;
    let back: M3;
    if (rig.kind === 'inside' && rig.curlBack.size > 0) {
      // A flap in a body: the spine swings in the plane from s0 to its reflection while the fan
      // opens the front layers up and the back ones down by the same angle, each tip half
      // turning to meet its line's image and the spine.
      const s = rot([0, 0, 1], swing * smootherstep(u), s0);
      let a = k === 0 || k === frames ? 0 : fanRoot(rig, s, prevA);
      if (Number.isNaN(a)) {
        lost = true;
        a = prevA;
      }
      prevA = a;
      still = fanTurns(rig, a);
      const lf = mulV(still[0]!, l);
      front = frameMap(l, s0, lf, s);
      back = frameMap(l, s0, [lf[0], lf[1], -lf[2]], s);
    } else if (rig.kind === 'inside') {
      // The back tip half turns over the line; the fan opens to let the front half follow.
      const upTip = Math.sign(cross3(l, s0)[2]) || 1;
      const phi = upTip * Math.PI * smootherstep(u);
      const s = rot(l, phi, s0);
      let a = k === 0 || k === frames ? 0 : fanRoot(rig, s, prevA);
      if (Number.isNaN(a)) {
        lost = true;
        a = prevA;
      }
      prevA = a;
      still = fanTurns(rig, a);
      const lf = mulV(still[0]!, l);
      front = frameMap(l, s0, lf, s);
      back = rotM(l, phi);
    } else {
      // The front half opens about the spine to flat, rests, and closes on the other branch.
      const din: V3 = [-s0[0], -s0[1], 0];
      const up = Math.sign(cross3(din, l)[2]) || 1;
      const h = SOFT_OUTSIDE_OPEN_END;
      const opening = u <= h;
      const rho = Math.PI * smootherstep(opening ? u / h : (1 - u) / (1 - h));
      const half = rotM(din, up * rho);
      still = [half];
      if (opening) {
        front = half;
        back = ident();
      } else {
        const lf = mulV(half, l);
        let s: V3;
        if (k === frames) s = rot(l, Math.PI, s0);
        else {
          // The tip's spine: s0 reflected in the plane of the line and its image.
          const n = norm(cross3(l, lf));
          const d = 2 * dot3(s0, n);
          s = [s0[0] - d * n[0], s0[1] - d * n[1], s0[2] - d * n[2]];
        }
        front = frameMap(l, s0, lf, s);
        back = frameMap(l, s0, l, s);
      }
    }
    let low = 0;
    for (let v = 0; v < nV; v++) {
      const x: V3 = [base[v * 3]!, base[v * 3 + 1]!, 0];
      let y: V3;
      switch (body[v]) {
        case STILL_FRONT:
          y = mulV(rig.kind === 'inside' ? still[region[v]!]! : still[0]!, x);
          break;
        case STILL_BACK:
          y = mulV(still[region[v]!]!, x);
          y[2] = -y[2];
          break;
        case TIP_FRONT:
          y = mulV(front, x);
          break;
        case TIP_BACK:
          y = mulV(back, x);
          break;
        default:
          y = x;
      }
      const o = (k * nV + v) * 3;
      out[o] = y[0] + P[0];
      out[o + 1] = y[1] + P[1];
      out[o + 2] = y[2];
      low = Math.min(low, y[2]);
    }
    rise[k] = -low;
  }
  if (lost) return out.fill(Number.NaN);
  // Paper that dips under the slab: the model rises by that much (the deepest of the frame and its
  // neighbors, so the curve between frames stays up too) plus LIFT_CLEARANCE · sin(π · e(u)), so
  // the frames stay above the slab. Playback rests the paper on it (`solvedRestOf` in `solvedPlayer.ts`).
  if (Math.max(...rise) > SNAP) {
    for (let k = 0; k < count; k++) {
      const env = Math.sin(Math.PI * smootherstep(k / frames));
      const deep = Math.max(rise[Math.max(0, k - 1)]!, rise[k]!, rise[Math.min(frames, k + 1)]!);
      const z = deep + LIFT_CLEARANCE * env;
      for (let v = 0; v < nV; v++) out[(k * nV + v) * 3 + 2] = out[(k * nV + v) * 3 + 2]! + z;
    }
  }
  return out;
}

/**
 * The inside fold of a flap in a body: per layout slot, 1 for the facets of the two tip halves,
 * and the height all their layers pass through together as the halves stand upright, paper units.
 * One height for both keeps them joined at the spine. It lies between the layers that stay across
 * the line, above the back ones and below the front ones: an upright half offset straight up
 * slides along its own plane, which holds the line, and at any other height it would sweep over
 * the edges of those layers there. The layers of a half touch at that moment, so `order` carries
 * their order for the renderer: per slot, the layer's place in its half along the facet's own
 * front, counted from the half's middle.
 */
function tipHalves(rig: SoftRig, slotsOf: StackSlots): TipHalves {
  const { model, from, to, facets, hFrom, hTo, leaves } = slotsOf;
  const halves = [leaves(rig.g.tipFront), leaves(rig.g.tipBack)];
  const front = leaves(rig.g.frontStill);
  const back = leaves(rig.g.backStill);
  // Layers that stay rise early and sink late, so midway each is at the higher of its two ends.
  let above = Infinity;
  let below = -Infinity;
  facets.forEach((id, i) => {
    const h = Math.max(hFrom[i]!, hTo[i]!);
    if (front.has(id)) above = Math.min(above, h);
    if (back.has(id)) below = Math.max(below, h);
  });
  const order = new Float32Array(facets.length);
  for (const half of halves) {
    const ranks = [...new Set([...half].map((id) => rankOf(from, id)))].toSorted((a, b) => a - b);
    facets.forEach((id, i) => {
      if (!half.has(id)) return;
      const place = ranks.indexOf(rankOf(from, id)) - (ranks.length - 1) / 2;
      order[i] = place * Math.sign(det(xfOf(from, id)));
    });
  }
  const slots = Uint8Array.from(facets, (id) => (halves.some((h) => h.has(id)) ? 1 : 0));
  return {
    slots,
    level: (above + below) / 2,
    order,
    landHold: landingHolds(model, to, facets, slots, hTo),
  };
}

/**
 * The inside fold of a flap in a body: per layout slot, how far above (or below) its end
 * height a tip facet is held while it lands, paper units (0 for the rest). Levels order only
 * facets that overlap, so a tip facet can end below a layer that stays although the fold lays it
 * on the other side of that layer, where the two only meet along an edge. Landing straight to
 * its end height, it would pass through the edge. Held just short of the layer's height until
 * the paper lies flat (`SOFT_LAND_HOLD_*`), it steps down while the edges coincide. A hold never
 * reaches a neighbor the facet ends under (or over).
 */
function landingHolds(
  model: Model,
  to: FlatState,
  facets: readonly number[],
  tip: Uint8Array,
  hTo: Float64Array,
): Float64Array {
  const out = new Float64Array(facets.length);
  const poly = facets.map((id) => (to.xf.has(id) ? ccw(planePoly(model.facets, to, id)) : []));
  const rank = facets.map((id) => to.rank.get(id) ?? 0);
  for (let i = 0; i < facets.length; i++) {
    if (tip[i] !== 1 || poly[i]!.length === 0) continue;
    let up = 0;
    let down = 0;
    let room = Infinity;
    let floor = Infinity;
    for (let k = 0; k < facets.length; k++) {
      if (k === i || poly[k]!.length === 0) continue;
      const dh = hTo[k]! - hTo[i]!;
      if (overlaps(poly[i]!, poly[k]!)) {
        if (dh > 0) room = Math.min(room, dh);
        if (dh < 0) floor = Math.min(floor, -dh);
        continue;
      }
      if (tip[k] === 1 || dh === 0 || Math.sign(rank[k]! - rank[i]!) === Math.sign(dh)) continue;
      if (!edgesMeet(poly[i]!, poly[k]!)) continue;
      if (dh > 0) up = Math.max(up, dh);
      else down = Math.max(down, -dh);
    }
    const gap = SOFT_LAND_HOLD_GAP * TH;
    if (up > 0) out[i] = Math.max(0, Math.min(up - gap, room - gap / 2));
    else if (down > 0) out[i] = -Math.max(0, Math.min(down - gap, floor - gap / 2));
  }
  return out;
}

const ccw = (p: Vec2[]): Vec2[] => (signedArea(p) < 0 ? p.toReversed() : p);
const signedArea = (p: readonly Vec2[]): number =>
  p.reduce((s, a, i) => s + cross2(a, p[(i + 1) % p.length]!), 0) / 2;

/** Whether two polygons share a stretch of a straight edge (longer than SNAP). */
function edgesMeet(p: readonly Vec2[], q: readonly Vec2[]): boolean {
  for (let i = 0; i < p.length; i++) {
    const a = p[i]!;
    const b = p[(i + 1) % p.length]!;
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len < SNAP) continue;
    const u: Vec2 = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
    for (let k = 0; k < q.length; k++) {
      const c = q[k]!;
      const d = q[(k + 1) % q.length]!;
      const off = (v: Vec2): number => cross2(u, [v[0] - a[0], v[1] - a[1]]);
      if (Math.abs(off(c)) > SNAP || Math.abs(off(d)) > SNAP) continue;
      const at = (v: Vec2): number => (v[0] - a[0]) * u[0] + (v[1] - a[1]) * u[1];
      const lo = Math.max(0, Math.min(at(c), at(d)));
      const hi = Math.min(len, Math.max(at(c), at(d)));
      if (hi - lo > SNAP) return true;
    }
  }
  return false;
}

// --- The guides --------------------------------------------------------------------------------

/**
 * The inside reverse fold. A free flap's layers are stacked each by its own normal; a flap in a
 * body opens by less than a right angle, so its layers keep their order straight up.
 */
export const reverseInside: Guide<SoftRig> = {
  name: 'reverseInside',
  find: findInside,
  cuts: (rig) => rig.cuts,
  frames: softFrames,
  stacking: (rig, slots) =>
    rig.curlBack.size > 0
      ? { kind: 'upright', tips: tipHalves(rig, slots), flap: null }
      : BY_NORMAL,
  durationMs: SOLVED_MS,
};

/**
 * The outside reverse fold of a flap that is the whole model. Its layers turn and come back, so
 * every facet turns about one height, where the spine hinges.
 */
export const reverseOutside: Guide<SoftRig> = {
  name: 'reverseOutside',
  find: findOutside,
  cuts: (rig) => rig.cuts,
  frames: softFrames,
  stacking({ g }, { leaves, facets, hFrom }) {
    const front = leaves([...g.frontStill, ...g.tipFront]);
    const back = leaves([...g.backStill, ...g.tipBack]);
    const height = heightBetween(front, back, facets, hFrom);
    return Number.isNaN(height) ? BY_NORMAL : { kind: 'axis', height };
  },
  durationMs: SOFT_OUTSIDE_MS,
};
