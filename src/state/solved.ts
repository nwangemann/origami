// Where the page's solved motions come from. `npm run bake` solves every
// solved phase and writes `<id>.baked.json`; `ensureSolved(model)` fetches that file
// and puts each phase's motion in with `setSolvedMotion`. A model is handed to the scene only
// once that has finished, so the paper never waits for a motion and the page never solves.
//
// The production page trusts the file: the build refuses a stale bake. The development server
// also serves edited models that no file fits, so there, and only
// there, the file's hash is compared with the model's, and a phase the file does not cover is
// solved on the spot, on the main thread, and kept in memory for the next hot reload. The solver is
// imported there and nowhere else, so no production chunk holds it (`scripts/shell-check.ts`).
import { bakePhase, motionFromBaked, type BakedPhase } from '../engine/motion/baked.ts';
import { modelHash } from '../engine/motion/hash.ts';
import { isPrepared } from '../engine/motion/coarse.ts';
import { pbdMeshOf, setSolvedMotion } from '../engine/motion/prepared.ts';
import type { Model, Phase } from '../engine/types.ts';
import { loadBaked, onceAModel } from './loadBaked.ts';
import { requestRedraw } from './redraw.ts';

/** The baked file, or (development only) an earlier load of this page or a solve made here. */
export type SolveSource = 'baked' | 'memory' | 'solved';

/** How one phase's motion arrived. */
export interface PhaseSolveStatus {
  /** 1-based, as the lab names them. */
  step: number;
  phase: number;
  /** Null while it is on its way. */
  source: SolveSource | null;
  /** Main-thread time spent putting it in (decode and set-up, and the solve if made here), ms. */
  mainMs: number;
}

export interface ModelSolveStatus {
  /** The model's hash; taken in development only. */
  hash: string | null;
  phases: PhaseSolveStatus[];
  error: string | null;
}

const statuses = new WeakMap<Model, ModelSolveStatus>();
const arrived = new WeakSet<Model>();
/** Development only: baked phases by `<hash>/<step>.<phase>`, kept across hot reloads. */
const memory = new Map<string, BakedPhase>();

/** The solve status of a model `ensureSolved` was called for, or null. */
export const solveStatus = (model: Model): ModelSolveStatus | null => statuses.get(model) ?? null;

/** Whether every motion of the model is in place, so that it can be posed anywhere. */
export const motionsIn = (model: Model): boolean => arrived.has(model);

interface SolvedPhase {
  step: number;
  phase: number;
  ph: Phase;
  status: PhaseSolveStatus;
}

/** Solved phases of a model, with their 1-based step and phase. */
function solvedPhases(model: Model): SolvedPhase[] {
  const out: SolvedPhase[] = [];
  model.steps.forEach((s, j) =>
    s.phases.forEach((ph, i) => {
      if (!isPrepared(ph.transition)) return;
      const status = { step: j + 1, phase: i + 1, source: null, mainMs: 0 };
      out.push({ step: j + 1, phase: i + 1, ph, status });
    }),
  );
  return out;
}

const phaseKey = (step: number, phase: number): string => `${step}.${phase}`;

/** Lets the page paint between two pieces of main-thread work. */
const breathe = (): Promise<void> => new Promise((done) => setTimeout(done));

async function load(model: Model, all: SolvedPhase[], status: ModelSolveStatus): Promise<void> {
  if (all.length === 0) return;
  const put = (p: SolvedPhase, baked: BakedPhase, source: SolveSource, t0: number): void => {
    setSolvedMotion(p.ph, motionFromBaked(model, pbdMeshOf(model, p.ph), p.ph, baked));
    p.status.source = source;
    p.status.mainMs = performance.now() - t0;
  };
  const file = await loadBaked('motions', model).catch((e: unknown) => {
    // Solved on the spot instead.
    if (import.meta.env.DEV) return null;
    throw e;
  });
  const byKey = new Map((file?.phases ?? []).map((b) => [phaseKey(b.step, b.phase), b]));
  for (const p of all) {
    const key = phaseKey(p.step, p.phase);
    const t0 = performance.now();
    const baked = byKey.get(key);
    if (baked) {
      put(p, baked, 'baked', t0);
    } else if (import.meta.env.DEV) {
      const kept = memory.get(`${status.hash}/${key}`);
      if (kept) {
        put(p, kept, 'memory', t0);
        continue;
      }
      const { solvePhase } = await import('../engine/motion/solve.ts');
      await breathe();
      const t1 = performance.now();
      const made = bakePhase(
        model,
        solvePhase(model, pbdMeshOf(model, p.ph), p.ph),
        p.step,
        p.phase,
      );
      memory.set(`${status.hash}/${key}`, made);
      put(p, made, 'solved', t1);
    } else {
      throw new Error(`no baked motion for step ${p.step}`);
    }
  }
}

/**
 * Brings a model's solved motions in (once per compiled model) and resolves when every one is in
 * place; rejects when the baked file cannot be read. Pose the model only after it resolves
 * (a finished model has its last pose from a file of its own: `finished.ts`).
 */
export const ensureSolved = onceAModel(async (model) => {
  const all = solvedPhases(model);
  const status: ModelSolveStatus = {
    hash: import.meta.env.DEV ? modelHash(model) : null,
    phases: all.map((p) => p.status),
    error: null,
  };
  statuses.set(model, status);
  try {
    await load(model, all, status);
  } catch (e) {
    status.error = e instanceof Error ? e.message : String(e);
    throw e;
  }
  arrived.add(model);
  // The motions change what the paper and the camera show: a resting scene draws again.
  requestRedraw();
  if (!import.meta.env.DEV || all.length === 0) return;
  const parts = status.phases.map(
    (p) => `${p.step}.${p.phase} ${p.source ?? 'missing'} ${p.mainMs.toFixed(1)} ms`,
  );
  console.info(`[solved] ${model.id} ${status.hash}: ${parts.join('; ')}`);
});

/** Whether a model's motions have been asked for: they are in, or on their way. */
export const motionsAsked = ensureSolved.asked;
