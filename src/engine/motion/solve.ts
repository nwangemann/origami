// Making prepared motion: a solved phase driven along its crease schedule,
// smoothed along time and lifted off the solver's floor; or a guided phase's exact poses, measured
// on the same coarse mesh. Pure engine code. The bake runs it, and the development page for a model
// no baked file fits; no production page loads it. `prepared.ts` plays what it makes.
import {
  LIFT_CLEARANCE,
  SMOOTH_TAPS,
  SOLVED_BLEND_IN_END,
  SOLVED_BLEND_OUT_START,
  SOLVED_FLOOR_DIP,
  SOLVED_FRAMES,
  SOLVED_RESIDUAL_MAX,
  SOLVED_SLAB_CHECKS,
  SNAP,
} from '../constants.ts';
import { apply } from '../geom/iso.ts';
import { xfOf } from '../state.ts';
import type { Model, Phase, SolveHints } from '../types.ts';
import { phaseView } from './coarse.ts';
import { smootherstep } from './ease.ts';
import {
  createPbdSolver,
  DEFAULT_PBD_OPTIONS,
  solveFrame,
  type PbdOptions,
  type PbdResidual,
} from './pbd.ts';
import { hingeAngle, preparePbdProblem, wrap, type PbdMesh, type PbdProblem } from './pbdMesh.ts';
import {
  blendIn,
  blendOut,
  liftEnvelope,
  motionOr,
  pbdMeshOf,
  playedCoarseAt,
  setMotionMaker,
  type SolvedMotion,
} from './prepared.ts';
import { guidePlay } from './guides.ts';

// --- Targets along the schedule ----------------------------------------------------------------

const DEG = Math.PI / 180;

/** Per hinge: its stage window and its knots (progress, angle in radians). */
interface HingePlan {
  start: Float64Array;
  end: Float64Array;
  /** Knots per hinge: [p0, a0, p1, a1, …] from progress 0 (from angle) to 1 (to angle). */
  knots: Float64Array[];
}

function planHinges(problem: PbdProblem, hints: SolveHints | undefined): HingePlan {
  const { mesh } = problem;
  const nH = mesh.hingeEdge.length;
  const start = new Float64Array(nH);
  const end = new Float64Array(nH).fill(1);
  const knots: Float64Array[] = [];
  for (let h = 0; h < nH; h++) {
    const c = mesh.hingeCrease[h]!;
    const stage = c >= 0 ? hints?.stages?.find((s) => s.creases.includes(c)) : undefined;
    if (stage) {
      start[h] = stage.start;
      end[h] = stage.end;
    }
    const k: number[] = [0, problem.fromAngle[h]!];
    if (c >= 0) {
      const via = (hints?.via ?? [])
        .filter((v) => v.angles[c] !== undefined && v.t > 0 && v.t < 1)
        .toSorted((a, b) => a.t - b.t);
      for (const v of via) k.push(v.t, v.angles[c]! * DEG);
    }
    k.push(1, problem.toAngle[h]!);
    knots.push(Float64Array.from(k));
  }
  return { start, end, knots };
}

/** Writes every hinge's target at phase time `t` into `out` (radians). */
function fillTargets(plan: HingePlan, t: number, out: Float64Array): void {
  for (let h = 0; h < out.length; h++) {
    const s = plan.start[h]!;
    const e = plan.end[h]!;
    const u = e > s ? (t - s) / (e - s) : t >= e ? 1 : 0;
    const p = smootherstep(u);
    const k = plan.knots[h]!;
    let i = 0;
    while (i + 4 < k.length && k[i + 2]! < p) i += 2;
    const p0 = k[i]!;
    const p1 = k[i + 2]!;
    const w = p1 > p0 ? (p - p0) / (p1 - p0) : 1;
    out[h] = k[i + 1]! + Math.min(1, Math.max(0, w)) * (k[i + 3]! - k[i + 1]!);
  }
}

/**
 * Per hinge, how far its rest-pose dihedral lies from its scheduled target at the phase's start
 * and end (two numbers each, radians; 0 when degenerate). Added to the targets
 * with the exact-end blend weights, so the solve starts and ends on its rest poses: a target the
 * rest pose does not meet (a folded crease whose coincident layers give ±180° either sign) would
 * otherwise move the paper before anything changes.
 */
function restOffsets(problem: PbdProblem, plan: HingePlan): Float64Array {
  const nH = problem.fromAngle.length;
  const out = new Float64Array(nH * 2);
  const at0 = new Float64Array(nH);
  const at1 = new Float64Array(nH);
  fillTargets(plan, 0, at0);
  fillTargets(plan, 1, at1);
  for (let h = 0; h < nH; h++) {
    const a = problem.restFrom[h]!;
    const b = problem.restTo[h]!;
    if (!Number.isNaN(a)) out[h * 2] = wrap(a - at0[h]!);
    if (!Number.isNaN(b)) out[h * 2 + 1] = wrap(b - at1[h]!);
  }
  return out;
}

/** Binomial weights of SMOOTH_TAPS taps: the discrete Gaussian. */
function binomial(taps: number): Float64Array {
  let row = [1];
  for (let i = 1; i < taps; i++) row = [...row, 0].map((x, j) => x + (j > 0 ? row[j - 1]! : 0));
  const sum = row.reduce((a, b) => a + b, 0);
  return Float64Array.from(row.map((x) => x / sum));
}

/**
 * Smooths frames along time with the binomial kernel, endpoints held: interior frames near an end
 * use only the taps that exist, renormalized.
 */
function smoothFrames(frames: Float32Array, count: number, stride: number): Float32Array {
  const w = binomial(SMOOTH_TAPS);
  const half = (SMOOTH_TAPS - 1) / 2;
  const out = Float32Array.from(frames);
  for (let k = 1; k < count - 1; k++) {
    for (let i = 0; i < stride; i++) {
      let sum = 0;
      let wsum = 0;
      for (let j = -half; j <= half; j++) {
        const q = k + j;
        if (q < 0 || q >= count) continue;
        sum += w[j + half]! * frames[q * stride + i]!;
        wsum += w[j + half]!;
      }
      out[k * stride + i] = sum / wsum;
    }
  }
  return out;
}

// --- The solve ---------------------------------------------------------------------------------

/**
 * Solves a phase along its schedule: targets from `phase.solve` (default all changed
 * creases together on e(t)), pins carried from their `from` to their `to` level on e(t), F frames
 * warm-started, smoothed along time; then the lift that keeps the solve off its floor and its soundness
 * verdict. `mesh` is the phase's (`pbdMeshOf(model, phase)`); the solve
 * runs on the phase's view (`coarse.ts`).
 */
export function solvePhase(
  model: Model,
  mesh: PbdMesh,
  phase: Phase,
  options: PbdOptions = DEFAULT_PBD_OPTIONS,
  frames = SOLVED_FRAMES,
): SolvedMotion {
  const t0 = performance.now();
  const view = phaseView(model, phase);
  const problem = preparePbdProblem(view.model, mesh, view.phase);
  // A guide moves exactly, with no solver (`guides.ts`).
  const guide = guidePlay(view.model, view.phase);
  if (guide) {
    const count = guide.count ?? frames;
    const raw = guide.frames(mesh, count);
    const exact = guide.exact?.(mesh);
    return guidedMotion(view.phase, phase, mesh, problem, options, raw, count, t0, exact);
  }
  const plan = planHinges(problem, phase.solve);
  const nH = problem.fromAngle.length;
  const count = frames + 1;
  const scheduled = new Float64Array(count * nH);
  const row = new Float64Array(nH);
  const off = restOffsets(problem, plan);
  for (let k = 0; k < count; k++) {
    const t = k / frames;
    fillTargets(plan, t, row);
    const wi = blendIn(t);
    const wo = blendOut(t);
    for (let h = 0; h < nH; h++) row[h] = row[h]! + wi * off[h * 2]! + wo * off[h * 2 + 1]!;
    scheduled.set(row, k * nH);
  }
  // The slab: a free drive shows how deep the paper dips below level 0 at each frame.
  // The model is lifted by A · sin(π · e(t)), A the smallest amplitude covering every dip deeper
  // than SOLVED_FLOOR_DIP (a person lifts the paper to fold under it); shallower dips, and any frame the
  // lift does not cover, are held up by a floor at −A · sin(π · e(t)) in a second drive. Paper
  // that reached the floor is lifted LIFT_CLEARANCE more, so smoothing never takes it under.
  let pass = drive(problem, options, scheduled, null);
  const stride = mesh.vertexCount * 3;
  let amp = 0;
  let below = false;
  for (let k = 0; k < count; k++) {
    let low = 0;
    for (let i = 2; i < stride; i += 3) low = Math.min(low, pass.raw[k * stride + i]!);
    if (low < -SNAP) below = true;
    // Inside the exact-end blends the played paper is drawn to the flat states, which lie on the
    // slab, and the floor holds the solve: a dip there would ask the lift for a huge amplitude
    // (its envelope is near zero), so only frames between the blends size it.
    const t = k / frames;
    const env = liftEnvelope(t);
    const mid = t >= SOLVED_BLEND_IN_END && t <= SOLVED_BLEND_OUT_START;
    if (-low > SOLVED_FLOOR_DIP && mid && env > 0) amp = Math.max(amp, -low / env);
  }
  if (below) {
    const floor = new Float64Array(count);
    for (let k = 0; k < count; k++) floor[k] = -amp * liftEnvelope(k / frames);
    pass = drive(problem, options, scheduled, floor);
  }
  const lift = below ? amp + LIFT_CLEARANCE : 0;
  const { raw, length, crease, flat, residual } = pass;
  const nV = mesh.vertexCount;
  const smooth = smoothFrames(raw, count, stride);
  // The last raw frame against the `to` state, in the plane.
  let endGap = 0;
  for (let v = 0; v < nV; v++) {
    const fid = mesh.facets[mesh.vertFacets[mesh.vertFacetStart[v]!]!]!;
    const q = apply(xfOf(view.phase.to, fid), [mesh.paper[v * 2]!, mesh.paper[v * 2 + 1]!]);
    const o = frames * stride + v * 3;
    endGap = Math.max(endGap, Math.hypot(raw[o]! - q[0], raw[o + 1]! - q[1]));
  }
  let reach = 0;
  for (let h = 0; h < nH; h++) {
    if (!problem.changed[h]) continue;
    const at = (count - 1) * nH + h;
    reach = Math.max(reach, Math.abs(pass.reached[at]! - scheduled[at]!));
  }
  const m: SolvedMotion = {
    phase,
    mesh,
    problem,
    options,
    frames: smooth,
    frameCount: count,
    length,
    crease,
    flat,
    residual,
    lift,
    slab: 0,
    endGap,
    reach,
    sound: false,
    ms: 0,
  };
  m.slab = slabDepth(m);
  m.sound = m.residual.length <= SOLVED_RESIDUAL_MAX;
  m.ms = performance.now() - t0;
  return m;
}

/**
 * A guide's motion: its frames are exact, so there is no smoothing, no floor and no lift, and the
 * length residual is measured on the frames themselves. A guide may pass below the plane of its
 * root facet (the base collapse does); the played paper rises to rest on the slab
 * (`solvedRestOf` in `solvedPlayer.ts`). `exact` is the guide's own pose, when the motion is not played
 * from its frames. It is sound when its frames exist and keep the paper's lengths; a guide that
 * cannot make its motion writes none.
 */
function guidedMotion(
  viewPhase: Phase,
  phase: Phase,
  mesh: PbdMesh,
  problem: PbdProblem,
  options: PbdOptions,
  raw: Float32Array,
  frames: number,
  t0: number,
  exact: SolvedMotion['exact'],
): SolvedMotion {
  const count = frames + 1;
  const nV = mesh.vertexCount;
  const stride = nV * 3;
  const length = new Float64Array(count);
  for (let k = 0; k < count; k++) {
    const o = k * stride;
    for (let e = 0; e < mesh.edgeRest.length; e++) {
      const a = o + mesh.edgeV[e * 2]! * 3;
      const b = o + mesh.edgeV[e * 2 + 1]! * 3;
      const len = Math.hypot(
        raw[b]! - raw[a]!,
        raw[b + 1]! - raw[a + 1]!,
        raw[b + 2]! - raw[a + 2]!,
      );
      length[k] = Math.max(length[k]!, Math.abs(len - mesh.edgeRest[e]!));
    }
  }
  let endGap = 0;
  for (let v = 0; v < nV; v++) {
    const fid = mesh.facets[mesh.vertFacets[mesh.vertFacetStart[v]!]!]!;
    const q = apply(xfOf(viewPhase.to, fid), [mesh.paper[v * 2]!, mesh.paper[v * 2 + 1]!]);
    const o = frames * stride + v * 3;
    endGap = Math.max(endGap, Math.hypot(raw[o]! - q[0], raw[o + 1]! - q[1]));
  }
  const zero = new Float64Array(count);
  const m: SolvedMotion = {
    ...(exact ? { exact } : {}),
    phase,
    mesh,
    problem,
    options,
    frames: raw,
    frameCount: count,
    length,
    crease: zero,
    flat: zero,
    residual: { length: Math.max(...length), crease: 0, flat: 0 },
    lift: 0,
    slab: 0,
    endGap,
    reach: 0,
    sound: false,
    ms: 0,
  };
  m.sound = m.residual.length <= SOLVED_RESIDUAL_MAX;
  m.ms = performance.now() - t0;
  return m;
}

/** Deepest point of a solve below its floor, blends and lift applied (paper units, 0 = clean). */
function slabDepth(m: SolvedMotion): number {
  const pose = new Float64Array(m.mesh.vertexCount * 3);
  const n = (m.frameCount - 1) * SOLVED_SLAB_CHECKS;
  let deepest = 0;
  for (let i = 0; i <= n; i++) {
    playedCoarseAt(m, i / n, pose);
    for (let v = 2; v < pose.length; v += 3) deepest = Math.max(deepest, -pose[v]!);
  }
  return deepest;
}

/** One drive of the solver through every frame's targets. */
interface Pass {
  raw: Float32Array;
  length: Float64Array;
  crease: Float64Array;
  flat: Float64Array;
  residual: PbdResidual;
  /** Per frame per hinge: the angle reached, radians. */
  reached: Float64Array;
}

/**
 * Drives a fresh solver through `targets` (count × hinges, radians), pins on e(t), with an
 * optional floor per frame (heights below which no free vertex goes).
 */
function drive(
  problem: PbdProblem,
  options: PbdOptions,
  targets: Float64Array,
  floor: Float64Array | null,
): Pass {
  const { mesh } = problem;
  const nH = problem.fromAngle.length;
  const count = targets.length / nH;
  const frames = count - 1;
  const stride = mesh.vertexCount * 3;
  const s = createPbdSolver(problem, options);
  // Frame 0's substeps start from frame 0's own targets, so a solve that starts on its rest pose
  // stays there.
  s.target.set(targets.subarray(0, nH));
  const out: Pass = {
    raw: new Float32Array(count * stride),
    length: new Float64Array(count),
    crease: new Float64Array(count),
    flat: new Float64Array(count),
    residual: { length: 0, crease: 0, flat: 0 },
    reached: new Float64Array(count * nH),
  };
  const row = new Float64Array(nH);
  for (let k = 0; k < count; k++) {
    for (let h = 0; h < nH; h++) row[h] = targets[k * nH + h]!;
    const r = solveFrame(s, row, smootherstep(k / frames), floor ? floor[k]! : -Infinity);
    out.length[k] = r.length;
    out.crease[k] = r.crease;
    out.flat[k] = r.flat;
    out.residual.length = Math.max(out.residual.length, r.length);
    out.residual.crease = Math.max(out.residual.crease, r.crease);
    out.residual.flat = Math.max(out.residual.flat, r.flat);
    for (let i = 0; i < stride; i++) out.raw[k * stride + i] = s.pos[i]!;
    for (let h = 0; h < nH; h++) {
      const a = hingeAngle(mesh, s.pos, h);
      out.reached[k * nH + h] = Number.isNaN(a) ? row[h]! : unwrapNear(a, row[h]!);
    }
  }
  return out;
}

/** `a` shifted by whole turns to lie within π of `ref`. */
const unwrapNear = (a: number, ref: number): number =>
  a + 2 * Math.PI * Math.round((ref - a) / (2 * Math.PI));

// --- On first use ------------------------------------------------------------------------------

/** A guided or solved phase's motion, made on first use and kept (whatever the on-demand setting). */
export const solvedMotionOf = (model: Model, phase: Phase): SolvedMotion =>
  motionOr(phase, () => solvePhase(model, pbdMeshOf(model, phase), phase));

/**
 * Turns solving on first use on or off: whether a phase posed without its motion is solved on the
 * spot. Off until a script turns it on.
 */
export function setSolveOnDemand(on: boolean): void {
  setMotionMaker(on ? solvedMotionOf : null);
}
