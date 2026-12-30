// The solver of solved motion: position-based dynamics, quasi-static, over typed
// arrays, on a phase's coarse mesh (`pbdMesh.ts`). Pure engine code. The bake runs it, and the
// development page for a model no baked file fits; no production page loads it.
//
// - Constraints per substep, in order: pins (inverse mass 0), lengths, crease dihedrals toward
//   their targets, and facet flatness (dihedral 0 across diagonals). The paper has no thickness:
//   coincident layers coincide, and playback stacks them (`stacking.ts`).
// - Each frame warm-starts from the previous one: no velocities, so nothing overshoots. A frame's
//   targets are reached over `substeps` substeps, each running `iterations` projections.
import {
  K_LENGTH,
  PBD_DEGENERATE,
  SOLVED_FRAMES,
  SOLVED_ITERATIONS,
  SOLVED_SUBSTEPS,
} from '../constants.ts';
import type { Model, Phase } from '../types.ts';
import {
  dihedral,
  G,
  hingeAngle,
  preparePbdProblem,
  wrap,
  type PbdMesh,
  type PbdProblem,
} from './pbdMesh.ts';

// --- The solver --------------------------------------------------------------------------------

export interface PbdOptions {
  substeps: number;
  iterations: number;
}

export const DEFAULT_PBD_OPTIONS: PbdOptions = {
  substeps: SOLVED_SUBSTEPS,
  iterations: SOLVED_ITERATIONS,
};

/** Largest constraint errors of the current pose. */
export interface PbdResidual {
  /** Largest |edge length − paper length|, paper units. */
  length: number;
  /** Largest |crease angle − target|, radians. */
  crease: number;
  /** Largest |dihedral| across a facet diagonal, radians. */
  flat: number;
}

export interface PbdSolver {
  problem: PbdProblem;
  options: PbdOptions;
  pos: Float64Array;
  /** Hinge targets reached by the last frame, and scratch for a substep's targets. */
  target: Float64Array;
  sub: Float64Array;
  /** Pin progress reached by the last frame (0 = `start`, 1 = `end`). */
  pinAt: number;
  /** Lowest height a free vertex may take, reached by the last frame (−Infinity: no floor). */
  floor: number;
  /** Iteration-corrected stiffness: 1 − (1 − k)^(1/iterations) (Müller et al. 2007). */
  kHinge: Float64Array;
  kLength: number;
  residual: PbdResidual;
}

const correct = (k: number, n: number): number => 1 - (1 - k) ** (1 / n);

/** A solver at the problem's start pose, targets at the phase's start. */
export function createPbdSolver(
  problem: PbdProblem,
  options: PbdOptions = DEFAULT_PBD_OPTIONS,
): PbdSolver {
  const { mesh } = problem;
  const nH = mesh.hingeEdge.length;
  return {
    problem,
    options,
    pos: Float64Array.from(problem.start),
    target: Float64Array.from(problem.fromAngle),
    sub: new Float64Array(nH),
    pinAt: 0,
    floor: -Infinity,
    kHinge: problem.stiffness.map((k) => correct(k, options.iterations)),
    kLength: correct(K_LENGTH, options.iterations),
    residual: { length: 0, crease: 0, flat: 0 },
  };
}

function projectLengths(s: PbdSolver): void {
  const { mesh, invMass } = s.problem;
  const x = s.pos;
  const k = s.kLength;
  const nE = mesh.edgeRest.length;
  for (let e = 0; e < nE; e++) {
    const a = mesh.edgeV[e * 2]!;
    const b = mesh.edgeV[e * 2 + 1]!;
    const wa = invMass[a]!;
    const wb = invMass[b]!;
    const w = wa + wb;
    if (w === 0) continue;
    const dx = x[b * 3]! - x[a * 3]!;
    const dy = x[b * 3 + 1]! - x[a * 3 + 1]!;
    const dz = x[b * 3 + 2]! - x[a * 3 + 2]!;
    const len = Math.hypot(dx, dy, dz);
    if (len < PBD_DEGENERATE) continue;
    const c = ((len - mesh.edgeRest[e]!) / len / w) * k;
    x[a * 3] = x[a * 3]! + wa * c * dx;
    x[a * 3 + 1] = x[a * 3 + 1]! + wa * c * dy;
    x[a * 3 + 2] = x[a * 3 + 2]! + wa * c * dz;
    x[b * 3] = x[b * 3]! - wb * c * dx;
    x[b * 3 + 1] = x[b * 3 + 1]! - wb * c * dy;
    x[b * 3 + 2] = x[b * 3 + 2]! - wb * c * dz;
  }
}

/** Projects the dihedral constraints of one kind (creases, or diagonals). */
function projectHinges(s: PbdSolver, creases: boolean): void {
  const { mesh, invMass } = s.problem;
  const x = s.pos;
  const nH = mesh.hingeEdge.length;
  for (let h = 0; h < nH; h++) {
    if ((mesh.hingeIsCrease[h] === 1) !== creases) continue;
    const a = mesh.hingeV[h * 4]!;
    const b = mesh.hingeV[h * 4 + 1]!;
    const c = mesh.hingeV[h * 4 + 2]!;
    const d = mesh.hingeV[h * 4 + 3]!;
    const wa = invMass[a]!;
    const wb = invMass[b]!;
    const wc = invMass[c]!;
    const wd = invMass[d]!;
    if (wa + wb + wc + wd === 0) continue;
    const theta = dihedral(x, a, b, c, d, true);
    if (Number.isNaN(theta)) continue;
    const err = wrap(theta - s.sub[h]!);
    const den =
      wa * (G[1]! ** 2 + G[2]! ** 2 + G[3]! ** 2) +
      wb * (G[4]! ** 2 + G[5]! ** 2 + G[6]! ** 2) +
      wc * (G[7]! ** 2 + G[8]! ** 2 + G[9]! ** 2) +
      wd * (G[10]! ** 2 + G[11]! ** 2 + G[12]! ** 2);
    if (den < PBD_DEGENERATE) continue;
    const lambda = (-err / den) * s.kHinge[h]!;
    for (let k = 0; k < 3; k++) {
      x[a * 3 + k] = x[a * 3 + k]! + lambda * wa * G[1 + k]!;
      x[b * 3 + k] = x[b * 3 + k]! + lambda * wb * G[4 + k]!;
      x[c * 3 + k] = x[c * 3 + k]! + lambda * wc * G[7 + k]!;
      x[d * 3 + k] = x[d * 3 + k]! + lambda * wd * G[10 + k]!;
    }
  }
}

// --- Frames ------------------------------------------------------------------------------------

/**
 * Advances the solver to new hinge targets (radians): `substeps` substeps whose targets step
 * evenly from the last frame's to these, each projecting pins (inverse mass 0), lengths, crease
 * dihedrals and facet flatness `iterations` times. Then measures the residual.
 */
export function solveFrame(
  s: PbdSolver,
  targets: Float64Array,
  pinAt = s.pinAt,
  floor = s.floor,
): PbdResidual {
  const { substeps, iterations } = s.options;
  const nH = targets.length;
  for (let k = 0; k < substeps; k++) {
    const a = (k + 1) / substeps;
    for (let h = 0; h < nH; h++) s.sub[h] = s.target[h]! + a * (targets[h]! - s.target[h]!);
    if (pinAt !== s.pinAt) placePins(s, s.pinAt + a * (pinAt - s.pinAt));
    const z0 =
      Number.isFinite(s.floor) && Number.isFinite(floor) ? s.floor + a * (floor - s.floor) : floor;
    for (let i = 0; i < iterations; i++) {
      projectLengths(s);
      projectHinges(s, true);
      projectHinges(s, false);
      if (z0 > -Infinity) projectFloor(s, z0);
    }
  }
  s.target.set(targets);
  s.pinAt = pinAt;
  s.floor = floor;
  return measure(s);
}

/** Keeps every free vertex at or above height `z0` (the slab, lowered by the lift). */
function projectFloor(s: PbdSolver, z0: number): void {
  const { invMass } = s.problem;
  for (let v = 0; v < invMass.length; v++) {
    if (invMass[v] !== 0 && s.pos[v * 3 + 2]! < z0) s.pos[v * 3 + 2] = z0;
  }
}

/** Puts the pinned vertices at progress `a` between their `start` and `end` poses. */
function placePins(s: PbdSolver, a: number): void {
  const { invMass, start, end } = s.problem;
  for (let v = 0; v < invMass.length; v++) {
    if (invMass[v] !== 0) continue;
    for (let k = 0; k < 3; k++) {
      const i = v * 3 + k;
      s.pos[i] = start[i]! + a * (end[i]! - start[i]!);
    }
  }
}

/** The residual of the current pose against the current targets. */
export function measure(s: PbdSolver): PbdResidual {
  const { mesh } = s.problem;
  const x = s.pos;
  const r = s.residual;
  r.length = 0;
  r.crease = 0;
  r.flat = 0;
  for (let e = 0; e < mesh.edgeRest.length; e++) {
    const a = mesh.edgeV[e * 2]!;
    const b = mesh.edgeV[e * 2 + 1]!;
    const len = Math.hypot(
      x[b * 3]! - x[a * 3]!,
      x[b * 3 + 1]! - x[a * 3 + 1]!,
      x[b * 3 + 2]! - x[a * 3 + 2]!,
    );
    r.length = Math.max(r.length, Math.abs(len - mesh.edgeRest[e]!));
  }
  for (let h = 0; h < mesh.hingeEdge.length; h++) {
    const th = hingeAngle(mesh, x, h);
    if (Number.isNaN(th)) continue;
    const err = Math.abs(wrap(th - s.target[h]!));
    if (mesh.hingeIsCrease[h]) r.crease = Math.max(r.crease, err);
    else r.flat = Math.max(r.flat, err);
  }
  return r;
}

// --- The bare drive (before schedules and end blends) ------------------------------------------

/** A solved phase as frames, with the residual after each. */
export interface PbdRun {
  problem: PbdProblem;
  options: PbdOptions;
  /** Frames 0..F: positions per frame (vertexCount × 3, plane space, paper units). */
  frames: Float32Array;
  frameCount: number;
  length: Float64Array;
  crease: Float64Array;
  flat: Float64Array;
  ms: number;
}

/**
 * Solves a phase with every changed crease driven linearly from its `from` angle to its `to`
 * angle over `frames` frames (frame k at t = k / frames). Schedules, exact-end blends and time
 * smoothing are layered on top of this by the solved-motion player.
 */
export function solvePhaseLinear(
  model: Model,
  mesh: PbdMesh,
  phase: Phase,
  options: PbdOptions = DEFAULT_PBD_OPTIONS,
  frames = SOLVED_FRAMES,
): PbdRun {
  const t0 = performance.now();
  const problem = preparePbdProblem(model, mesh, phase);
  const s = createPbdSolver(problem, options);
  const nV = mesh.vertexCount;
  const nH = problem.fromAngle.length;
  const out = new Float32Array((frames + 1) * nV * 3);
  const length = new Float64Array(frames + 1);
  const crease = new Float64Array(frames + 1);
  const flat = new Float64Array(frames + 1);
  const targets = new Float64Array(nH);
  for (let k = 0; k <= frames; k++) {
    const t = k / frames;
    for (let h = 0; h < nH; h++) {
      targets[h] = problem.fromAngle[h]! + t * (problem.toAngle[h]! - problem.fromAngle[h]!);
    }
    const r = solveFrame(s, targets);
    length[k] = r.length;
    crease[k] = r.crease;
    flat[k] = r.flat;
    for (let i = 0; i < nV * 3; i++) out[k * nV * 3 + i] = s.pos[i]!;
  }
  return {
    problem,
    options,
    frames: out,
    frameCount: frames + 1,
    length,
    crease,
    flat,
    ms: performance.now() - t0,
  };
}
