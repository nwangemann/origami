// Prepared motion as it is played: a guided or solved phase's frames or exact
// poses on its coarse mesh, the weights that carry them onto the exact ends, and the store of every
// phase's motion. Pure engine code, with no solver in it: the page puts every motion of a model's
// baked file in with `setSolvedMotion` before the model is posed, and `solve.ts` makes motions.
//
// The paper is ideal: it has no thickness, and coincident layers coincide. The page plays the
// smoothed solve S(t) (Catmull–Rom between frames) or the guide itself, stacks its layers
// (`stacking.ts`), carries it onto the exact `from` and `to` poses with the weights
// wIn = 1 − smoothstep(0, SOLVED_BLEND_IN_END, t), wOut = smoothstep(SOLVED_BLEND_OUT_START, 1, t)
// and rests it on the slab (`solvedPlayer.ts`).
import { SOLVED_BLEND_IN_END, SOLVED_BLEND_OUT_START } from '../constants.ts';
import type { Model, Phase } from '../types.ts';
import { phaseView } from './coarse.ts';
import { smootherstep, smoothstep } from './ease.ts';
import type { PbdOptions, PbdResidual } from './pbd.ts';
import { buildPbdMesh, type PbdMesh, type PbdProblem } from './pbdMesh.ts';
import { motionCuts } from './cuts.ts';

/** A solved phase, ready to play. */
export interface SolvedMotion {
  /** The model's phase (on the final facets). */
  phase: Phase;
  /** The phase's coarse mesh (`pbdMeshOf`); `problem` is set on the phase's view. */
  mesh: PbdMesh;
  problem: PbdProblem;
  options: PbdOptions;
  /** Frames 0..F: the smoothed solve (vertexCount × 3 each, plane space, solver heights). */
  frames: Float32Array;
  frameCount: number;
  /**
   * Writes the pose at phase time t (0..1), for a motion whose guide is played as it is rather
   * than from its frames: paper that turns quickly keeps its lengths between them too.
   */
  exact?: (t: number, out: Float64Array) => void;
  /** How far the played paper rises to rest on the slab (`solvedRestOf` in `solvedPlayer.ts`), if baked. */
  rest?: Float64Array;
  /** Per frame, before smoothing: the solver's residual. */
  length: Float64Array;
  crease: Float64Array;
  flat: Float64Array;
  /** The worst of each over the phase. */
  residual: PbdResidual;
  /**
   * Slab lift amplitude A, paper units (0 when the paper never dips below the slab): the solver's
   * floor and its check. The played paper rests on the slab instead (`rest`).
   */
  lift: number;
  /**
   * Deepest point of a solve below its floor once lifted, paper units (0 = clean). A guide has no
   * floor and reads 0.
   */
  slab: number;
  /** How far the last raw frame lies from the `to` state in the plane, paper units. */
  endGap: number;
  /** Largest distance of a driven crease from its target angle in the last frame, radians. */
  reach: number;
  /**
   * The frames keep the paper's lengths (length residual ≤ 1e-3). Whether paper passes
   * through paper is judged as drawn, on the mesh the page draws (the bake's verdict).
   * A motion that is not sound is an error (`validate.ts`), and the bake refuses it.
   */
  sound: boolean;
  ms: number;
}

// --- Weights, lift and frame interpolation -----------------------------------------------------

/** Blend weight of the exact `from` pose at phase time t. */
export const blendIn = (t: number): number => 1 - smoothstep(0, SOLVED_BLEND_IN_END, t);
/** Blend weight of the exact `to` pose at phase time t. */
export const blendOut = (t: number): number => smoothstep(SOLVED_BLEND_OUT_START, 1, t);
/**
 * Stacking a motion (its paper has no thickness), applied per facet at playback (`stackOffset`
 * in `stacking.ts`, where the rule is written out): the weights of a facet that keeps its facing.
 * It rises early and sinks late, `stackRise` when its level grows, `stackFall` when it drops.
 */
export const stackRise = (t: number): number => 1 - blendIn(t);
export const stackFall = blendOut;
/** 6u³ − 8u⁴ + 3u⁵: 0 at 0 with no speed or acceleration, 1 at 1 with speed 1 and no acceleration. */
const easeOnto = (u: number): number => u * u * u * (6 - 8 * u + 3 * u * u);
/**
 * The moment of the solve a phase plays at phase time t. Inside the exact-end
 * windows (the first SOLVED_BLEND_IN_END and the last 1 − SOLVED_BLEND_OUT_START of the phase)
 * the solve's clock eases from rest onto real time and back to rest, so the played paper has no
 * speed at either end; between them it is t. (The ends are reached by carrying the solve, not by
 * blending toward them, so the blends do not stop it: see `solvedPoint`.)
 */
export function solveTime(t: number): number {
  const a = SOLVED_BLEND_IN_END;
  const b = 1 - SOLVED_BLEND_OUT_START;
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  if (t < a) return a * easeOnto(t / a);
  if (t > 1 - b) return 1 - b * easeOnto((1 - t) / b);
  return t;
}
/** The lift's envelope: sin(π · e(t)), at rest at both ends. */
export const liftEnvelope = (t: number): number => Math.sin(Math.PI * smootherstep(t));

/**
 * Writes the smoothed solve at phase time t (0..1) into `out` (vertexCount × 3): Catmull–Rom
 * between frames, so velocity is continuous across frame boundaries; or the guide itself (`exact`).
 */
export function solveAt(m: SolvedMotion, t: number, out: Float64Array): void {
  if (m.exact) {
    m.exact(Math.min(1, Math.max(0, t)), out);
    return;
  }
  const last = m.frameCount - 1;
  const f = Math.min(last, Math.max(0, t * last));
  const k = Math.min(last - 1, Math.floor(f));
  const u = f - k;
  const n = m.mesh.vertexCount * 3;
  const i0 = Math.max(0, k - 1) * n;
  const i1 = k * n;
  const i2 = (k + 1) * n;
  const i3 = Math.min(last, k + 2) * n;
  const u2 = u * u;
  const u3 = u2 * u;
  const x = m.frames;
  for (let i = 0; i < n; i++) {
    const p0 = x[i0 + i]!;
    const p1 = x[i1 + i]!;
    const p2 = x[i2 + i]!;
    const p3 = x[i3 + i]!;
    out[i] =
      0.5 *
      (2 * p1 +
        (p2 - p0) * u +
        (2 * p0 - 5 * p1 + 4 * p2 - p3) * u2 +
        (3 * p1 - p0 - 3 * p2 + p3) * u3);
  }
}

/**
 * The coarse pose at t over the solver's floor, blends and lift applied. The page does not play
 * it (`solvedPoint` in `solvedPlayer.ts` does that); the solve's own floor check and the lab read it.
 */
export function playedCoarseAt(m: SolvedMotion, t: number, out: Float64Array): void {
  solveAt(m, t, out);
  const wi = blendIn(t);
  const wo = blendOut(t);
  const ws = 1 - wi - wo;
  const { start, end } = m.problem;
  const lift = m.lift * liftEnvelope(t);
  for (let i = 0; i < out.length; i++) {
    out[i] = ws * out[i]! + wi * start[i]! + wo * end[i]! + (i % 3 === 2 ? lift : 0);
  }
}

// --- Per model ---------------------------------------------------------------------------------

const meshes = new WeakMap<Model, Map<string, PbdMesh>>();
const motions = new WeakMap<Phase, SolvedMotion>();

/** Makes a missing motion on the spot. */
export type MotionMaker = (model: Model, phase: Phase) => SolvedMotion;
let maker: MotionMaker | null = null;
let version = 0;
const listeners = new Set<() => void>();

/**
 * Who makes a motion that was not put in, or null (the default, and the page): then a phase
 * without its motion cannot be posed. `setSolveOnDemand` in `solve.ts` puts the solver here.
 */
export function setMotionMaker(make: MotionMaker | null): void {
  maker = make;
}

/**
 * A solved phase's coarse mesh: built from the phase's facets at that moment (`coarse.ts`), once
 * per set of facets and cuts; phases on the same facets and cuts share it.
 */
export function pbdMeshOf(model: Model, phase: Phase): PbdMesh {
  const view = phaseView(model, phase);
  let byKey = meshes.get(model);
  if (!byKey) {
    byKey = new Map();
    meshes.set(model, byKey);
  }
  // A guide cuts its bends into the mesh (`cuts.ts`).
  const cutMap = motionCuts(view.model, view.phase);
  const cuts = [...cutMap]
    .map(([id, segs]) => `${id}:${segs.map(([a, b]) => `${a.join(',')}:${b.join(',')}`).join('/')}`)
    .join(';');
  const key = `${view.key}|${cuts}`;
  let m = byKey.get(key);
  if (!m) {
    m = buildPbdMesh(view.model, view.members, cutMap);
    byKey.set(key, m);
  }
  return m;
}

/** A guided or solved phase's motion: the one kept, or else made by `make` now and kept. */
export function motionOr(phase: Phase, make: () => SolvedMotion): SolvedMotion {
  let m = motions.get(phase);
  if (!m) {
    m = make();
    motions.set(phase, m);
  }
  return m;
}

/**
 * A guided or solved phase's motion when it is available: kept, or made now when there is a maker
 * (`setMotionMaker`). Null when there is none and nothing was put in.
 */
export function readySolvedMotion(model: Model, phase: Phase): SolvedMotion | null {
  return motions.get(phase) ?? maker?.(model, phase) ?? null;
}

/** Puts a motion in the cache (a decoded baked phase, or a solve made elsewhere). */
export function setSolvedMotion(phase: Phase, motion: SolvedMotion): void {
  motions.set(phase, motion);
  version++;
  for (const l of listeners) l();
}

/** Counts motions put in with `setSolvedMotion`: a change means something new is ready. */
export const solvedVersion = (): number => version;

/** Calls `listener` whenever a motion is put in; returns the unsubscribe. */
export function onSolvedMotion(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
