// A guided or solved phase as it is played: its prepared motion on the render mesh, stacked, carried
// onto the exact `from` and `to` places and rested on the slab. `solvedPoint` places any paper
// point; a phase that plays alone goes through tables instead (`poseSolved`). `pose.ts` chooses the
// moment and calls them. Pure engine code.
import {
  SOLVED_REST_EASE,
  SOLVED_REST_SAMPLES,
  SOLVED_STILL_SAMPLES,
  SOLVED_STILL_TOLERANCE,
} from '../constants.ts';
import { ccw, clipConvex } from '../geom/poly.ts';
import { facetOf } from '../state.ts';
import type { Model, Phase, Vec2 } from '../types.ts';
import {
  flatX,
  flatY,
  stateRig,
  type PoseLayout,
  type PoseLines,
  type StateRig,
} from './poseLayout.ts';
import {
  blendIn,
  blendOut,
  readySolvedMotion,
  solveAt,
  solveTime,
  stackFall,
  stackRise,
  type SolvedMotion,
} from './prepared.ts';
import {
  setStackMoment,
  STACK_FIRST,
  STACK_LAST,
  STACK_NOW,
  stackMoment,
  stackOffset,
  type StackMoment,
  type StackRule,
} from './stacking.ts';
import { stackingOf } from './tracks.ts';

/**
 * A guided or solved phase on the render mesh: each render point follows its
 * coarse triangle barycentrically (in paper space), blended with the exact `from` and `to` poses.
 */
export interface SolvedRig {
  /** The phase's two flat states. */
  from: StateRig;
  to: StateRig;
  /** The motion's rise (`solvedRestOf`); empty only while that is being worked out. */
  rest: Float64Array;
  motion: SolvedMotion;
  /** Per layout slot: the coarse mesh's slot that stands for its facet. */
  coarseSlot: Int32Array;
  /** Per coarse triangle: u0, v0, then the inverse of [p1 − p0, p2 − p0] (a, b, c, d). */
  triInv: Float64Array;
  /** The smoothed solve at the current moment (coarse vertices × 3). */
  cur: Float64Array;
  /** The exact-end weights at the current moment (`blendIn`, `blendOut`). */
  wIn: number;
  wOut: number;
  /** The stacking weights at the current moment (`stackRise`, `stackFall`). */
  up: number;
  down: number;
  /** How playback stacks the layers, as the phase's track names it (`stacking.ts`). */
  rule: StackRule;
  /** What the rule reads of the current moment. */
  moment: StackMoment;
  /**
   * Per coarse facet, its unit front normal at the current moment (the area-weighted
   * mean of its triangles'), along which the whole facet is stacked, so the offset moves it
   * without stretching it.
   */
  facetNormal: Float64Array;
  /**
   * The smoothed solve's first and last frames and their facet normals. The exact
   * ends are reached by carrying the stacked solve by its own distance from them, not by
   * blending toward them (see `solvedPoint`).
   */
  first: Float64Array;
  last: Float64Array;
  firstNormal: Float64Array;
  lastNormal: Float64Array;
  /** Per coarse facet: 1 when none of its vertices moves in the solve (`stillFacets`), once asked. */
  still: Uint8Array | null;
}

/** The rig of `motion` for a phase, all but its rise. */
function rigOf(
  model: Model,
  layout: PoseLayout,
  phase: Phase,
  from: StateRig,
  to: StateRig,
  motion: SolvedMotion,
): SolvedRig {
  const mesh = motion.mesh;
  // A coarse facet may stand for several final facets (the paper as it is at the phase).
  const slotOf = new Map(mesh.members.flatMap((m, i) => m.map((id) => [id, i] as const)));
  const coarseSlot = Int32Array.from(layout.facets.map((id) => slotOf.get(id) ?? -1));
  const nT = mesh.triFacet.length;
  const triInv = new Float64Array(nT * 6);
  const P = mesh.paper;
  for (let t = 0; t < nT; t++) {
    const a = mesh.tri[t * 3]!;
    const b = mesh.tri[t * 3 + 1]!;
    const c = mesh.tri[t * 3 + 2]!;
    const ux = P[b * 2]! - P[a * 2]!;
    const uy = P[b * 2 + 1]! - P[a * 2 + 1]!;
    const wx = P[c * 2]! - P[a * 2]!;
    const wy = P[c * 2 + 1]! - P[a * 2 + 1]!;
    const det2 = ux * wy - uy * wx;
    triInv.set([P[a * 2]!, P[a * 2 + 1]!, wy / det2, -wx / det2, -uy / det2, ux / det2], t * 6);
  }
  const stride = mesh.vertexCount * 3;
  const nF = mesh.facets.length * 3;
  const first = Float64Array.from(motion.frames.subarray(0, stride));
  const lastFrame = (motion.frameCount - 1) * stride;
  const last = Float64Array.from(motion.frames.subarray(lastFrame, lastFrame + stride));
  const firstNormal = new Float64Array(nF);
  const lastNormal = new Float64Array(nF);
  fillFacetNormals(motion.mesh, first, firstNormal);
  fillFacetNormals(motion.mesh, last, lastNormal);
  return {
    from,
    to,
    rest: new Float64Array(0),
    motion,
    coarseSlot,
    triInv,
    cur: new Float64Array(stride),
    wIn: 0,
    wOut: 0,
    up: 0,
    down: 0,
    rule: stackingOf(model, phase, layout.facets, from.h, to.h),
    moment: stackMoment(),
    facetNormal: new Float64Array(nF),
    first,
    last,
    firstNormal,
    lastNormal,
    still: null,
  };
}

/**
 * A guided or solved phase's rig. Its prepared motion plays, as it is: one that is not sound is an
 * error of the model (`validate.ts`) and never reaches a build, since the bake refuses it. The page
 * puts every baked motion in before it poses a model, and solves nothing itself.
 */
export function solvedRig(
  model: Model,
  layout: PoseLayout,
  phase: Phase,
  from: StateRig,
  to: StateRig,
): SolvedRig {
  const motion = readySolvedMotion(model, phase);
  if (!motion) throw new Error(`${model.id}: a solved motion was not loaded before posing`);
  const out = rigOf(model, layout, phase, from, to, motion);
  out.rest = motion.rest ?? solvedRestOf(model, phase, motion);
  return out;
}

/**
 * Per coarse facet, whether every vertex of it stays where it is through the whole solve: at every
 * frame, or at `SOLVED_STILL_SAMPLES` + 1 even moments of a motion played from its guide.
 */
function stillFacets(sr: SolvedRig): Uint8Array {
  if (sr.still) return sr.still;
  const m = sr.motion;
  const mesh = m.mesh;
  const n = mesh.vertexCount * 3;
  const moved = new Uint8Array(mesh.vertexCount);
  const mark = (a: ArrayLike<number>, ao: number, b: ArrayLike<number>, bo: number): void => {
    for (let i = 0; i < n; i++) {
      if (Math.abs(a[ao + i]! - b[bo + i]!) > SOLVED_STILL_TOLERANCE) moved[(i / 3) | 0] = 1;
    }
  };
  if (m.exact) {
    const x0 = new Float64Array(n);
    const x = new Float64Array(n);
    m.exact(0, x0);
    for (let k = 1; k <= SOLVED_STILL_SAMPLES; k++) {
      m.exact(k / SOLVED_STILL_SAMPLES, x);
      mark(x0, 0, x, 0);
    }
  } else {
    for (let k = 1; k < m.frameCount; k++) mark(m.frames, 0, m.frames, k * n);
  }
  const still = new Uint8Array(mesh.facets.length).fill(1);
  mesh.triFacet.forEach((f, t) => {
    for (let k = 0; k < 3; k++) if (moved[mesh.tri[t * 3 + k]!] === 1) still[f] = 0;
  });
  sr.still = still;
  return still;
}

/** Fills per-facet front normals (`out`, facets × 3) of a coarse pose `x`. */
function fillFacetNormals(mesh: SolvedMotion['mesh'], x: Float64Array, out: Float64Array): void {
  for (let f = 0; f < mesh.facets.length; f++) {
    let sx = 0;
    let sy = 0;
    let sz = 0;
    const t0 = mesh.facetTriStart[f]!;
    for (let t = t0; t < t0 + mesh.facetTriCount[f]!; t++) {
      const i0 = mesh.tri[t * 3]! * 3;
      const i1 = mesh.tri[t * 3 + 1]! * 3;
      const i2 = mesh.tri[t * 3 + 2]! * 3;
      const ux = x[i1]! - x[i0]!;
      const uy = x[i1 + 1]! - x[i0 + 1]!;
      const uz = x[i1 + 2]! - x[i0 + 2]!;
      const wx = x[i2]! - x[i0]!;
      const wy = x[i2 + 1]! - x[i0 + 1]!;
      const wz = x[i2 + 2]! - x[i0 + 2]!;
      sx += uy * wz - uz * wy;
      sy += uz * wx - ux * wz;
      sz += ux * wy - uy * wx;
    }
    const l = Math.hypot(sx, sy, sz) || 1;
    out[f * 3] = sx / l;
    out[f * 3 + 1] = sy / l;
    out[f * 3 + 2] = sz / l;
  }
}

/** Scratch for `solvedPoint`: triangle, then the three barycentric weights. */
const BARY = new Float64Array(4);

/** Finds the coarse triangle of the slot's facet holding paper point (u, v) into BARY. */
function baryOf(sr: SolvedRig, slot: number, u: number, v: number): void {
  const mesh = sr.motion.mesh;
  const cs = sr.coarseSlot[slot]!;
  const t0 = mesh.facetTriStart[cs]!;
  let best = -Infinity;
  for (let t = t0; t < t0 + mesh.facetTriCount[cs]!; t++) {
    const o = t * 6;
    const du = u - sr.triInv[o]!;
    const dv = v - sr.triInv[o + 1]!;
    const b1 = sr.triInv[o + 2]! * du + sr.triInv[o + 3]! * dv;
    const b2 = sr.triInv[o + 4]! * du + sr.triInv[o + 5]! * dv;
    const b0 = 1 - b1 - b2;
    const worst = Math.min(b0, b1, b2);
    if (worst > best) {
      best = worst;
      BARY[0] = t;
      BARY[1] = b0;
      BARY[2] = b1;
      BARY[3] = b2;
    }
  }
}

/** Scratch for `toPose`: x, y, z and the front normal of a phase's end pose at a point. */
const END = new Float64Array(6);

/** Where a phase's `to` state puts a paper point, into END: the flat state's place and level. */
function toPose(sr: SolvedRig, slot: number, u: number, v: number): void {
  END[0] = flatX(sr.to, slot, u, v);
  END[1] = flatY(sr.to, slot, u, v);
  END[2] = sr.to.h[slot]!;
  END[3] = 0;
  END[4] = 0;
  END[5] = sr.to.sign[slot]!;
}

/** Component k of the barycentric point (b0, b1, b2) of three vertices (offsets i0, i1, i2) in x. */
function bary3(
  x: Float64Array,
  i0: number,
  i1: number,
  i2: number,
  b0: number,
  b1: number,
  b2: number,
  k: number,
): number {
  return b0 * x[i0 + k]! + b1 * x[i1 + k]! + b2 * x[i2 + k]!;
}

/** Scratch for `stackedPoint`: the stacked point. */
const STACKED = new Float64Array(3);

/** Scratch for `slotOffset`: how far a slot's layer is moved off the pose. */
const OFFSET = new Float64Array(3);

/**
 * How far every point of a slot is moved off one of the motion's poses (`at`:
 * `STACK_*`, with `fn` that pose's facet normals) to stack it by its level, by the phase's rule
 * (`stackOffset` in `stacking.ts`). Writes OFFSET.
 */
function slotOffset(
  sr: SolvedRig,
  at: number,
  fn: Float64Array,
  rise: number,
  fall: number,
  slot: number,
): void {
  stackOffset(
    sr.rule,
    sr.moment,
    at,
    fn,
    sr.coarseSlot[slot]! * 3,
    rise,
    fall,
    sr.from.h[slot]!,
    sr.to.h[slot]!,
    sr.from.sign[slot]!,
    sr.to.sign[slot]!,
    slot,
    OFFSET,
  );
}

/**
 * The point (b0, b1, b2) of coarse triangle (i0, i1, i2) of pose `x`, stacked
 * (`slotOffset`). Writes STACKED.
 */
function stackedPoint(
  sr: SolvedRig,
  x: Float64Array,
  at: number,
  fn: Float64Array,
  rise: number,
  fall: number,
  slot: number,
  i0: number,
  i1: number,
  i2: number,
  b0: number,
  b1: number,
  b2: number,
): void {
  slotOffset(sr, at, fn, rise, fall, slot);
  STACKED[0] = b0 * x[i0]! + b1 * x[i1]! + b2 * x[i2]! + OFFSET[0]!;
  STACKED[1] = b0 * x[i0 + 1]! + b1 * x[i1 + 1]! + b2 * x[i2 + 1]! + OFFSET[1]!;
  STACKED[2] = b0 * x[i0 + 2]! + b1 * x[i1 + 2]! + b2 * x[i2 + 2]! + OFFSET[2]!;
}

/** Brings a solved motion to phase time t: the smoothed solve and its weights. */
export function moveSolved(sr: SolvedRig, t: number): void {
  const clock = solveTime(t);
  solveAt(sr.motion, clock, sr.cur);
  setStackMoment(sr.rule, sr.moment, t, clock);
  fillFacetNormals(sr.motion.mesh, sr.cur, sr.facetNormal);
  sr.wIn = blendIn(t);
  sr.wOut = blendOut(t);
  sr.up = stackRise(clock);
  sr.down = stackFall(clock);
}

/**
 * How far a solved motion rises (or sinks) at `SOLVED_REST_SAMPLES` + 1 even steps of t, so that
 * its lowest point rests on the slab: a person turns the paper and the slab carries whatever hangs
 * lowest. A vertical shift moves the whole paper rigidly, so nothing bends or meets differently
 * for it. It takes as long as posing the paper that often, so it is baked with the motion.
 */
export function solvedRestOf(model: Model, phase: Phase, motion: SolvedMotion): Float64Array {
  const layout = patchLayout(model, motion.mesh);
  const from = stateRig(model, layout, phase.from);
  const to = stateRig(model, layout, phase.to);
  const sr = rigOf(model, layout, phase, from, to, motion);
  const pt = new Float64Array(6);
  const n = SOLVED_REST_SAMPLES;
  const need = new Float64Array(n + 1);
  for (let k = 0; k <= n; k++) {
    moveSolved(sr, k / n);
    let low = Infinity;
    for (let slot = 0; slot < layout.facets.length; slot++) {
      const v1 = layout.vertexStart[slot]! + layout.vertexCount[slot]!;
      for (let v = layout.vertexStart[slot]!; v < v1; v++) {
        solvedPoint(pt, sr, slot, layout.paper[v * 2]!, layout.paper[v * 2 + 1]!);
        low = Math.min(low, pt[2]!);
      }
    }
    need[k] = -low;
  }
  // Averaging rounds the corners but takes the curve under where it arches (at the top of a lift).
  // What it takes away is given back, itself spread and averaged, so the sum has no corner either.
  const mean = eased(need);
  const under = need.map((own, k) => Math.max(0, own - mean[k]!));
  const back = eased(
    under.map((_, k) => {
      const w = easeReach(k, n);
      return Math.max(...under.subarray(k - w, k + w + 1));
    }),
  );
  return need.map((own, k) => Math.max(own, mean[k]! + back[k]!));
}

/** Samples to each side over which the rise is eased: none at the phase's ends, which stay put. */
const easeReach = (k: number, n: number): number => Math.min(SOLVED_REST_EASE, k, n - k);

/** Each sample averaged with its neighbors, by a triangular weight. */
const eased = (x: Float64Array): Float64Array =>
  x.map((_, k) => {
    const w = easeReach(k, x.length - 1);
    let sum = 0;
    for (let d = -w; d <= w; d++) sum += x[k + d]! * (w + 1 - Math.abs(d));
    return sum / (w + 1) ** 2;
  });

/**
 * The points that can be a solved motion's lowest, as a layout to pose: heights are linear where
 * one final facet lies in one coarse triangle, so the corners of each such patch are enough.
 */
function patchLayout(model: Model, mesh: SolvedMotion['mesh']): PoseLayout {
  const facets = [...model.finalLeaves];
  const coarse = new Map(mesh.members.flatMap((m, i) => m.map((id) => [id, i] as const)));
  const corner = (v: number): Vec2 => [mesh.paper[v * 2]!, mesh.paper[v * 2 + 1]!];
  const vertexStart = new Int32Array(facets.length);
  const vertexCount = new Int32Array(facets.length);
  const paper: number[] = [];
  facets.forEach((id, i) => {
    vertexStart[i] = paper.length / 2;
    const poly = facetOf(model.facets, id).poly;
    mesh.triFacet.forEach((f, t) => {
      if (f !== coarse.get(id)) return;
      const tri = [0, 1, 2].map((k) => corner(mesh.tri[t * 3 + k]!));
      for (const p of clipConvex(poly, ccw(tri))) paper.push(p[0], p[1]);
    });
    vertexCount[i] = paper.length / 2 - vertexStart[i]!;
  });
  return {
    facets,
    vertexStart,
    vertexCount,
    paper: Float64Array.from(paper),
    sheetMeters: 1,
    baseMeters: 0,
  };
}

/** The rise at phase time t: a Catmull–Rom curve through the samples, so its speed is smooth. */
export function solvedRest(rest: Float64Array, t: number): number {
  const n = rest.length - 1;
  const x = Math.min(1, Math.max(0, t)) * n;
  const k = Math.min(n - 1, Math.floor(x));
  const u = x - k;
  const a = rest[Math.max(0, k - 1)]!;
  const b = rest[k]!;
  const c = rest[k + 1]!;
  const d = rest[Math.min(n, k + 2)]!;
  return b + 0.5 * u * (c - a + u * (2 * a - 5 * b + 4 * c - d + u * (3 * (b - c) + d - a)));
}

/**
 * A solved phase's point: the solve mapped barycentrically from the coarse triangle under
 * (u, v), stacked, and carried onto the exact `from` and `to` places by the exact-end weights
 * wIn and wOut, which also blend the normal. The rise onto the slab is added by the caller. It replaces the point
 * (a solved phase does not compose with others running at the same moment).
 */
export function solvedPoint(
  pt: Float64Array,
  sr: SolvedRig,
  slot: number,
  u: number,
  v: number,
): void {
  baryOf(sr, slot, u, v);
  const tri = sr.motion.mesh.tri;
  const t = BARY[0]!;
  const x = sr.cur;
  const i0 = tri[t * 3]! * 3;
  const i1 = tri[t * 3 + 1]! * 3;
  const i2 = tri[t * 3 + 2]! * 3;
  const b0 = BARY[1]!;
  const b1 = BARY[2]!;
  const b2 = BARY[3]!;
  // The coarse triangle's front normal (counter-clockwise in paper space).
  const ux = x[i1]! - x[i0]!;
  const uy = x[i1 + 1]! - x[i0 + 1]!;
  const uz = x[i1 + 2]! - x[i0 + 2]!;
  const wx = x[i2]! - x[i0]!;
  const wy = x[i2 + 1]! - x[i0 + 1]!;
  const wz = x[i2 + 2]! - x[i0 + 2]!;
  let nx = uy * wz - uz * wy;
  let ny = uz * wx - ux * wz;
  let nz = ux * wy - uy * wx;
  const nl = Math.hypot(nx, ny, nz) || 1;
  const wi = sr.wIn;
  const wo = sr.wOut;
  const ws = 1 - wi - wo;
  const gi = sr.up;
  const go = sr.down;
  toPose(sr, slot, u, v);
  const fx = flatX(sr.from, slot, u, v);
  const fy = flatY(sr.from, slot, u, v);
  const fz = sr.from.h[slot]!;
  // The solve has no thickness, so each facet is stacked by its level, from its `from` place to
  // its `to` place (the rule is at `stackRise` in `prepared.ts`). The exact ends are reached by
  // carrying the stacked solve by its own distance from them, faded in by the exact-end weights:
  // the played paper is the solve plus a near-constant offset, so it bends no more than the solve
  // does. (Blending toward the ends would shorten every edge between two poses that differ by a
  // fold.)
  stackedPoint(sr, sr.first, STACK_FIRST, sr.firstNormal, 0, 0, slot, i0, i1, i2, b0, b1, b2);
  const ax = fx - STACKED[0]!;
  const ay = fy - STACKED[1]!;
  const az = fz - STACKED[2]!;
  stackedPoint(sr, sr.last, STACK_LAST, sr.lastNormal, 1, 1, slot, i0, i1, i2, b0, b1, b2);
  const bx = END[0]! - STACKED[0]!;
  const by = END[1]! - STACKED[1]!;
  const bz = END[2]! - STACKED[2]!;
  stackedPoint(sr, x, STACK_NOW, sr.facetNormal, gi, go, slot, i0, i1, i2, b0, b1, b2);
  nx = (ws * nx) / nl + wo * END[3]!;
  ny = (ws * ny) / nl + wo * END[4]!;
  nz = (ws * nz) / nl + wi * sr.from.sign[slot]! + wo * END[5]!;
  const nn = Math.hypot(nx, ny, nz) || 1;
  pt[0] = STACKED[0]! + wi * ax + wo * bx;
  pt[1] = STACKED[1]! + wi * ay + wo * by;
  pt[2] = STACKED[2]! + wi * az + wo * bz;
  pt[3] = nx / nn;
  pt[4] = ny / nn;
  pt[5] = nz / nn;
}

// --- A solved phase's tables -------------------------------------------------------------------
//
// Most of what `solvedPoint` works out for a point does not change while its phase plays: the
// coarse triangle under the point, its weights there, and how far the exact `from` and `to`
// places lie from the solve's two ends. A phase that plays alone has them worked out once, when
// it starts playing, and each frame then costs a few multiplications a point.

/** What stays the same through a solved phase for a list of paper points. */
interface PointTable {
  /** Per point: its coarse triangle. */
  tri: Int32Array;
  /**
   * Per point: its three weights in that triangle. For a vertex of a still slot, its place in the
   * solve instead (before stacking), which no frame changes.
   */
  w: Float64Array;
  /**
   * Per point (6): how far its exact `from` place lies from the solve's first frame, and its
   * exact `to` place from the last, both before stacking.
   */
  ends: Float64Array;
  /** Per point, for line points only: the front normal of its `to` pose. */
  endNormal: Float64Array;
}

export interface SolvedTable {
  solved: SolvedRig;
  /** The layout's vertices. */
  points: PointTable;
  /** Each line set posed with the phase: its segment ends, two a segment. */
  lines: WeakMap<PoseLines, PointTable>;
  /**
   * Per slot: 1 when its facet lies still through the phase (no coarse vertex of it
   * moves and its level and facing are the same at both ends), so only the exact-end weights move
   * its points.
   */
  still: Uint8Array;
  /**
   * Per slot, each frame: how far its layer is stacked off the solve
   * (`slotOffset`), less the exact-end weights' share of how far the two end frames are stacked,
   * which the stacking rule may place by the moment as well.
   */
  offset: Float64Array;
  /** Per coarse triangle, each frame with lines: its unit front normal. */
  normal: Float64Array;
}

const pointTable = (n: number, normals: boolean): PointTable => ({
  tri: new Int32Array(n),
  w: new Float64Array(n * 3),
  ends: new Float64Array(n * 6),
  endNormal: new Float64Array(normals ? n * 3 : 0),
});

/** Fills entry `i` of a table for paper point (u, v) of a slot, as `solvedPoint` would find it. */
function tabulate(
  tb: PointTable,
  i: number,
  sr: SolvedRig,
  slot: number,
  u: number,
  v: number,
): void {
  baryOf(sr, slot, u, v);
  const t = BARY[0]!;
  const b0 = BARY[1]!;
  const b1 = BARY[2]!;
  const b2 = BARY[3]!;
  const tri = sr.motion.mesh.tri;
  const i0 = tri[t * 3]! * 3;
  const i1 = tri[t * 3 + 1]! * 3;
  const i2 = tri[t * 3 + 2]! * 3;
  tb.tri[i] = t;
  tb.w[i * 3] = b0;
  tb.w[i * 3 + 1] = b1;
  tb.w[i * 3 + 2] = b2;
  toPose(sr, slot, u, v);
  const fx = flatX(sr.from, slot, u, v);
  const fy = flatY(sr.from, slot, u, v);
  const fz = sr.from.h[slot]!;
  const e = tb.ends;
  const o = i * 6;
  e[o] = fx - bary3(sr.first, i0, i1, i2, b0, b1, b2, 0);
  e[o + 1] = fy - bary3(sr.first, i0, i1, i2, b0, b1, b2, 1);
  e[o + 2] = fz - bary3(sr.first, i0, i1, i2, b0, b1, b2, 2);
  for (let k = 0; k < 3; k++) e[o + 3 + k] = END[k]! - bary3(sr.last, i0, i1, i2, b0, b1, b2, k);
  if (tb.endNormal.length > 0) tb.endNormal.set(END.subarray(3, 6), i * 3);
}

/**
 * The tables of a solved phase that is playing alone and has been brought to the frame's moment
 * (`moveSolved`): built when the phase starts playing, kept until another phase plays.
 */
export function solvedTable(sr: SolvedRig, layout: PoseLayout): SolvedTable {
  const slots = layout.facets.length;
  const still = new Uint8Array(slots);
  const coarse = stillFacets(sr);
  for (let slot = 0; slot < slots; slot++) {
    if (
      coarse[sr.coarseSlot[slot]!] === 1 &&
      sr.from.h[slot] === sr.to.h[slot] &&
      sr.from.sign[slot] === sr.to.sign[slot]
    )
      still[slot] = 1;
  }
  const points = pointTable(layout.paper.length / 2, false);
  const tri = sr.motion.mesh.tri;
  for (let slot = 0; slot < slots; slot++) {
    const v1 = layout.vertexStart[slot]! + layout.vertexCount[slot]!;
    for (let v = layout.vertexStart[slot]!; v < v1; v++) {
      tabulate(points, v, sr, slot, layout.paper[v * 2]!, layout.paper[v * 2 + 1]!);
      if (still[slot] !== 1) continue;
      // Where the solve has the point at this moment is where it has it at every moment.
      const t = points.tri[v]! * 3;
      const i0 = tri[t]! * 3;
      const i1 = tri[t + 1]! * 3;
      const i2 = tri[t + 2]! * 3;
      const b0 = points.w[v * 3]!;
      const b1 = points.w[v * 3 + 1]!;
      const b2 = points.w[v * 3 + 2]!;
      for (let k = 0; k < 3; k++) points.w[v * 3 + k] = bary3(sr.cur, i0, i1, i2, b0, b1, b2, k);
    }
  }
  return {
    solved: sr,
    points,
    lines: new WeakMap(),
    still,
    offset: new Float64Array(slots * 3),
    normal: new Float64Array(sr.motion.mesh.triFacet.length * 3),
  };
}

function lineTable(table: SolvedTable, set: PoseLines): PointTable {
  let tb = table.lines.get(set);
  if (!tb) {
    const n = set.facet.length;
    tb = pointTable(n * 2, true);
    for (let i = 0; i < n * 2; i++)
      tabulate(tb, i, table.solved, set.facet[i >> 1]!, set.uv[i * 2]!, set.uv[i * 2 + 1]!);
    table.lines.set(set, tb);
  }
  return tb;
}

/** Fills the unit front normal of every coarse triangle of pose `x`. */
function fillTriNormals(mesh: SolvedMotion['mesh'], x: Float64Array, out: Float64Array): void {
  const tri = mesh.tri;
  for (let t = 0; t < mesh.triFacet.length; t++) {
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
    const nl = Math.hypot(nx, ny, nz) || 1;
    out[t * 3] = nx / nl;
    out[t * 3 + 1] = ny / nl;
    out[t * 3 + 2] = nz / nl;
  }
}

/** Scratch for `tablePoint`: the point's x, y, z in plane space, before the slab lift. */
const TP = new Float64Array(3);

/**
 * Entry `i` of a table at the frame's moment into TP: `solvedPoint`'s place for the point, from
 * what the table holds. `wi` and `wo` are the frame's exact-end weights. It adds `solvedPoint`'s
 * terms in another order, so the two agree to within rounding and not to the last bit: the baked
 * rise is measured with `solvedPoint`.
 */
function tablePoint(
  tb: PointTable,
  i: number,
  x: Float64Array,
  tri: Int32Array,
  off: Float64Array,
  oo: number,
  wi: number,
  wo: number,
): void {
  const t = tb.tri[i]! * 3;
  const i0 = tri[t]! * 3;
  const i1 = tri[t + 1]! * 3;
  const i2 = tri[t + 2]! * 3;
  const b0 = tb.w[i * 3]!;
  const b1 = tb.w[i * 3 + 1]!;
  const b2 = tb.w[i * 3 + 2]!;
  const e = tb.ends;
  const o = i * 6;
  TP[0] = b0 * x[i0]! + b1 * x[i1]! + b2 * x[i2]! + off[oo]! + wi * e[o]! + wo * e[o + 3]!;
  TP[1] =
    b0 * x[i0 + 1]! +
    b1 * x[i1 + 1]! +
    b2 * x[i2 + 1]! +
    off[oo + 1]! +
    wi * e[o + 1]! +
    wo * e[o + 4]!;
  TP[2] =
    b0 * x[i0 + 2]! +
    b1 * x[i1 + 2]! +
    b2 * x[i2 + 2]! +
    off[oo + 2]! +
    wi * e[o + 2]! +
    wo * e[o + 5]!;
}

/**
 * The pose of a solved phase playing alone, from its tables: what `posePoint` gives for every
 * layout vertex and line end, at a fraction of the work. `rise` lifts it onto the slab.
 */
export function poseSolved(
  table: SolvedTable,
  layout: PoseLayout,
  rise: number,
  out: Float32Array,
  lines: readonly PoseLines[],
): void {
  const sr = table.solved;
  const x = sr.cur;
  const tri = sr.motion.mesh.tri;
  const s = layout.sheetMeters;
  const base = layout.baseMeters;
  const wi = sr.wIn;
  const wo = sr.wOut;
  const ws = 1 - wi - wo;
  const off = table.offset;
  const slots = layout.facets.length;
  for (let slot = 0; slot < slots; slot++) {
    const o = slot * 3;
    slotOffset(sr, STACK_NOW, sr.facetNormal, sr.up, sr.down, slot);
    off.set(OFFSET, o);
    if (wi > 0) {
      slotOffset(sr, STACK_FIRST, sr.firstNormal, 0, 0, slot);
      for (let k = 0; k < 3; k++) off[o + k] = off[o + k]! - wi * OFFSET[k]!;
    }
    if (wo > 0) {
      slotOffset(sr, STACK_LAST, sr.lastNormal, 1, 1, slot);
      for (let k = 0; k < 3; k++) off[o + k] = off[o + k]! - wo * OFFSET[k]!;
    }
  }
  const tb = table.points;
  const e = tb.ends;
  const w = tb.w;
  for (let slot = 0; slot < slots; slot++) {
    const v0 = layout.vertexStart[slot]!;
    const v1 = v0 + layout.vertexCount[slot]!;
    if (table.still[slot] === 1) {
      for (let v = v0; v < v1; v++) {
        const o = v * 6;
        const so = slot * 3;
        out[v * 3] = (w[v * 3]! + off[so]! + wi * e[o]! + wo * e[o + 3]!) * s;
        out[v * 3 + 1] =
          base + (w[v * 3 + 2]! + off[so + 2]! + wi * e[o + 2]! + wo * e[o + 5]! + rise) * s;
        out[v * 3 + 2] = -(w[v * 3 + 1]! + off[so + 1]! + wi * e[o + 1]! + wo * e[o + 4]!) * s;
      }
      continue;
    }
    for (let v = v0; v < v1; v++) {
      tablePoint(tb, v, x, tri, off, slot * 3, wi, wo);
      out[v * 3] = TP[0]! * s;
      out[v * 3 + 1] = base + (TP[2]! + rise) * s;
      out[v * 3 + 2] = -TP[1]! * s;
    }
  }
  if (lines.length === 0) return;
  const normal = table.normal;
  fillTriNormals(sr.motion.mesh, x, normal);
  for (const set of lines) {
    const lt = lineTable(table, set);
    for (let i = 0; i < set.facet.length * 2; i++) {
      const slot = set.facet[i >> 1]!;
      const lift = set.lift[i >> 1]!;
      tablePoint(lt, i, x, tri, off, slot * 3, wi, wo);
      const t = lt.tri[i]! * 3;
      const nx = ws * normal[t]! + wo * lt.endNormal[i * 3]!;
      const ny = ws * normal[t + 1]! + wo * lt.endNormal[i * 3 + 1]!;
      const nz = ws * normal[t + 2]! + wi * sr.from.sign[slot]! + wo * lt.endNormal[i * 3 + 2]!;
      const nn = Math.hypot(nx, ny, nz) || 1;
      set.out[i * 3] = (TP[0]! + (lift * nx) / nn) * s;
      set.out[i * 3 + 1] = base + (TP[2]! + rise + (lift * nz) / nn) * s;
      set.out[i * 3 + 2] = -(TP[1]! + (lift * ny) / nn) * s;
    }
  }
}
