// The baked frame format: a solved phase's smoothed frames quantized to Int16
// over their bounding box, little-endian, base64. `npm run bake` writes one file per model
// (`<id>.baked.json`) holding a `BakedModel`; the app reads it back with
// `decodeFrames`, and `motionFromBaked` turns a baked phase into a playable `SolvedMotion`, so
// the page and the scripts play the same quantized frames. A guided phase (`guides.ts`) carries its
// numbers but no frames: they are exact and cheap to make, so the reader makes them
// again. Quantized, the short edges along its fan's rays would stretch by up to 1%. Pure engine code: no Buffer, no DOM.
import { SNAP, SOLVED_REST_STEP } from '../constants.ts';
import type { Model, Phase } from '../types.ts';
import { phaseView } from './coarse.ts';
import { preparePbdProblem, type PbdMesh } from './pbdMesh.ts';
import { solvedRestOf } from './solvedPlayer.ts';
import type { SolvedMotion } from './prepared.ts';
import { guidePlay } from './guides.ts';
import { fromBase64, toBase64 } from './base64.ts';

export { fromBase64, toBase64 };

/**
 * Format version: a reader refuses any other. 2 adds `stats`, the solve's own
 * numbers for the lab; 3 adds `stats.reach`, how far a driven crease ends from its angle;
 * 4 adds `guided`; 5 adds `rest`; 6 drops the numbers of paper that had a thickness of its own in
 * the solver (its residual and the coarse penetration).
 */
export const BAKED_FORMAT = 6;

/** Significant digits kept for the per-frame numbers in `stats`. */
const STAT_DIGITS = 4;

/** The solve's own numbers, carried so the lab can show them without solving again. */
export interface BakedStats {
  substeps: number;
  iterations: number;
  /** Time the solve took where it ran, ms. */
  ms: number;
  /** The worst residuals over the phase. */
  residual: { length: number; crease: number; flat: number };
  /** Per frame, before smoothing. */
  length: number[];
  crease: number[];
  flat: number[];
  slab: number;
  endGap: number;
  /** Largest distance of a driven crease from its target angle in the last frame, radians. */
  reach: number;
}

/** Int16 range used: values map onto −32767..32767 (−32768 is never written). */
const Q = 32767;

/** One solved phase's frames. */
export interface BakedPhase {
  /** 1-based step and phase, as the lab and the reports name them. */
  step: number;
  phase: number;
  frameCount: number;
  vertexCount: number;
  /** Bounding box of every frame: x, y, z minimum and maximum, paper units. */
  min: [number, number, number];
  max: [number, number, number];
  /** frameCount × vertexCount × 3 Int16, little-endian, base64; empty when `guided`. */
  data: string;
  /** The frames are the phase's guide (`guidePlay`), made again by the reader. */
  guided?: true;
  /** Slab lift amplitude of the solver's floor, paper units. */
  lift: number;
  /** How far the played paper rises to rest on the slab (`solvedRestOf`), in SOLVED_REST_STEP. */
  rest?: number[];
  /** The solve met its targets, or the guide kept the paper's lengths, so the phase plays it. */
  sound: boolean;
  stats: BakedStats;
}

export interface BakedModel {
  format: typeof BAKED_FORMAT;
  model: string;
  /** Hash of the model's compiled data the frames were solved from. */
  hash: string;
  phases: BakedPhase[];
}

// --- Frames ------------------------------------------------------------------------------------

/** Quantizes frames (frameCount × vertexCount × 3) over their bounding box. */
export function encodeFrames(
  frames: Float32Array,
  frameCount: number,
  vertexCount: number,
): Pick<BakedPhase, 'frameCount' | 'vertexCount' | 'min' | 'max' | 'data'> {
  const min: [number, number, number] = [Infinity, Infinity, Infinity];
  const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < frames.length; i++) {
    const k = i % 3;
    min[k] = Math.min(min[k]!, frames[i]!);
    max[k] = Math.max(max[k]!, frames[i]!);
  }
  const view = new DataView(new ArrayBuffer(frames.length * 2));
  for (let i = 0; i < frames.length; i++) {
    const k = i % 3;
    const span = max[k]! - min[k]!;
    const u = span > 0 ? (frames[i]! - min[k]!) / span : 0;
    view.setInt16(i * 2, Math.round(u * 2 * Q - Q), true);
  }
  return {
    frameCount,
    vertexCount,
    min,
    max,
    data: toBase64(new Uint8Array(view.buffer)),
  };
}

/** Reads a baked phase's frames back. */
export function decodeFrames(b: Pick<BakedPhase, 'min' | 'max' | 'data'>): Float32Array {
  const bytes = fromBase64(b.data);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const out = new Float32Array(bytes.byteLength / 2);
  for (let i = 0; i < out.length; i++) {
    const k = i % 3;
    const u = (view.getInt16(i * 2, true) + Q) / (2 * Q);
    out[i] = b.min[k]! + u * (b.max[k]! - b.min[k]!);
  }
  return out;
}

const rounded = (a: ArrayLike<number>): number[] =>
  Array.from(a, (x) => Number(x.toPrecision(STAT_DIGITS)));

/** Rounded up, so the paper never goes under the slab for it; 0 stays 0. */
const restSteps = (model: Model, m: SolvedMotion): number[] =>
  Array.from(solvedRestOf(model, m.phase, m), (x) => Math.ceil(x / SOLVED_REST_STEP - SNAP));

/** A solved motion as a baked phase (1-based step and phase). */
export function bakePhase(model: Model, m: SolvedMotion, step: number, phase: number): BakedPhase {
  const guided = m.phase.transition.kind === 'guided' && m.sound;
  return {
    step,
    phase,
    ...encodeFrames(m.frames, m.frameCount, m.mesh.vertexCount),
    ...(guided ? { data: '', guided } : {}),
    lift: m.lift,
    ...(m.sound ? { rest: restSteps(model, m) } : {}),
    sound: m.sound,
    stats: {
      substeps: m.options.substeps,
      iterations: m.options.iterations,
      ms: m.ms,
      residual: { ...m.residual },
      length: rounded(m.length),
      crease: rounded(m.crease),
      flat: rounded(m.flat),
      slab: m.slab,
      endGap: m.endGap,
      reach: m.reach,
    },
  };
}

/**
 * A baked phase as a playable motion on `mesh` (the phase's coarse solver mesh, `pbdMeshOf`). Throws when the
 * frames do not fit the mesh; a caller that checked the hash never sees that.
 */
export function motionFromBaked(
  model: Model,
  mesh: PbdMesh,
  phase: Phase,
  b: BakedPhase,
): SolvedMotion {
  if (b.vertexCount !== mesh.vertexCount) {
    throw new Error(`baked: ${b.vertexCount} vertices, the mesh has ${mesh.vertexCount}`);
  }
  const view = phaseView(model, phase);
  const guide = b.guided ? guidePlay(view.model, view.phase) : null;
  if (b.guided && !guide) throw new Error('baked: a guided phase has no guide');
  const frames = guide ? guide.frames(mesh, b.frameCount - 1) : decodeFrames(b);
  if (frames.length !== b.frameCount * b.vertexCount * 3) {
    throw new Error(`baked: ${frames.length} values for ${b.frameCount} frames`);
  }
  const s = b.stats;
  const problem = preparePbdProblem(view.model, mesh, view.phase);
  return {
    ...(guide?.exact ? { exact: guide.exact(mesh) } : {}),
    phase,
    mesh,
    problem,
    options: { substeps: s.substeps, iterations: s.iterations },
    frames,
    frameCount: b.frameCount,
    length: Float64Array.from(s.length),
    crease: Float64Array.from(s.crease),
    flat: Float64Array.from(s.flat),
    residual: { ...s.residual },
    lift: b.lift,
    ...(b.rest ? { rest: Float64Array.from(b.rest, (x) => x * SOLVED_REST_STEP) } : {}),
    slab: s.slab,
    endGap: s.endGap,
    reach: s.reach,
    sound: b.sound,
    ms: s.ms,
  };
}

/** Largest |decoded − original| over a motion's frames, paper units (0 for a guided phase). */
export function roundTripError(m: SolvedMotion): number {
  if (m.phase.transition.kind === 'guided' && m.sound) return 0;
  const back = decodeFrames(encodeFrames(m.frames, m.frameCount, m.mesh.vertexCount));
  let worst = 0;
  for (let i = 0; i < back.length; i++) worst = Math.max(worst, Math.abs(back[i]! - m.frames[i]!));
  return worst;
}
