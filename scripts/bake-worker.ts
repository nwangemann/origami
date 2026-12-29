// One worker of the bake's pool (`bake-pool.ts`): the parent sends a task, this answers with its
// result. Its role is fixed when it starts. A `solve` worker solves one phase at a time and
// returns it as the baked file holds it. A `verdict` worker measures phases as drawn, from the
// baked files alone: it refuses to solve, so what it measures is what the page plays. It also
// computes the openness of resting states (`openness.ts`), the framing sets (`framing.ts`), the finished
// paper (`finished.ts`) and the bloom (`bloom.ts`). Either keeps one model loaded and
// drops it when handed another. It always poses the paper itself; the measures it then takes may
// be answered by the bake's store (`bake-store.ts`), and each reply says how many were.
import { compile } from '../src/engine/compile.ts';
import { SHEET_METERS } from '../src/engine/constants.ts';
import { bakePhase, roundTripError, type BakedPhase } from '../src/engine/motion/baked.ts';
import type { BakedFraming } from '../src/engine/motion/framingSets.ts';
import { pbdMeshOf } from '../src/engine/motion/prepared.ts';
import { setSolveOnDemand, solvePhase } from '../src/engine/motion/solve.ts';
import type { Model } from '../src/engine/types.ts';
import { catalog } from '../src/models/index.ts';
import { runControl, runFixture } from './bake-control.ts';
import { poseFingerprint, type Role, type Task } from './bake-pool.ts';
import { takeTally } from './bake-store.ts';
import { bloomPart, type BloomPart } from './bloom.ts';
import { finishedPose, type FinishedPose } from './finished.ts';
import { framingFile } from './framing.ts';
import {
  holdOfStep,
  opennessContextOf,
  opennessOfState,
  remeshed,
  type OpennessContext,
  type OpennessResult,
} from './openness.ts';
import { contextOf, measurePhase, type PhaseVerdict, type VerdictContext } from './verdict.ts';

export interface SolveResult {
  baked: BakedPhase;
  /** The baked format's round-trip error on this phase. */
  quant: number;
  sound: boolean;
  ms: number;
}

export interface VerdictResult extends PhaseVerdict {
  /** A fingerprint of every pose measured, when asked for. */
  poses?: string;
  /** Processor time of this phase alone, in ms. */
  ms: number;
}

const role = process.argv[2] as Role;
setSolveOnDemand(role === 'solve');

const cpuMs = (): number => {
  const c = process.cpuUsage();
  return (c.user + c.system) / 1000;
};

let loaded: { id: string; model?: Model; context?: VerdictContext; open?: OpennessContext } = {
  id: '',
};

async function solve(task: Task): Promise<SolveResult> {
  if (loaded.id !== task.id || !loaded.model) {
    const { definition, meta } = await catalog.find((e) => e.id === task.id)!.load();
    loaded = { id: task.id, model: compile(definition, meta) };
  }
  const model = loaded.model!;
  const [step, phase] = task.phase.split('.').map(Number) as [number, number];
  const ph = model.steps[step - 1]!.phases[phase - 1]!;
  const m = solvePhase(model, pbdMeshOf(model, ph), ph);
  const baked = bakePhase(model, m, step, phase);
  // Written as 0 so the files change only when the motion does.
  baked.stats.ms = 0;
  return { baked, quant: roundTripError(m), sound: m.sound, ms: m.ms };
}

async function verdict(task: Task): Promise<VerdictResult> {
  const before = cpuMs();
  if (loaded.id !== task.id) loaded = { id: task.id };
  loaded.context ??= await contextOf(task.id);
  const context = loaded.context!;
  const [step, phase] = task.phase.split('.').map(Number) as [number, number];
  const { mesh } = context;
  const print = task.poses ? poseFingerprint(mesh.positions, mesh.ownVertices * 3) : null;
  const reading = measurePhase(context, step - 1, phase - 1, {
    samples: task.samples,
    posed: print?.add,
  });
  return { ...reading, ...(print ? { poses: print.done() } : {}), ms: cpuMs() - before };
}

async function open(
  task: Task,
): Promise<OpennessResult | BakedFraming | FinishedPose | BloomPart | string> {
  if (loaded.id !== task.id) loaded = { id: task.id };
  loaded.open ??= await opennessContextOf(task.id);
  // The page's sheet, at every task: a mesh of another size would shade and pose another paper.
  if (loaded.open.mesh.sheetMeters !== SHEET_METERS) {
    throw new Error(
      `${task.id}: the drawn mesh is a sheet of ${loaded.open.mesh.sheetMeters} m, not the ` +
        `page's ${SHEET_METERS} m; nothing was written (run the bake again)`,
    );
  }
  if (task.kind === 'frame') return framingFile(loaded.open.model);
  if (task.kind === 'end') return finishedPose(loaded.open.model, loaded.open.mesh);
  if (task.kind === 'bloom') {
    const part = bloomPart(loaded.open.model);
    // The bloom is measured on a mesh of side 1, and Node has been seen to let two meshes built
    // close together share the storage of their numbers: this one is not read again.
    loaded.open = remeshed(loaded.open);
    return part;
  }
  return task.kind === 'hold'
    ? holdOfStep(loaded.open, Number(task.phase))
    : opennessOfState(loaded.open, Number(task.phase));
}

async function run(task: Task): Promise<unknown> {
  if ((task.kind === 'solve') !== (role === 'solve')) {
    throw new Error(`a ${role} worker was handed a ${task.kind} task`);
  }
  if (task.kind === 'solve') return solve(task);
  if (task.kind === 'control') return runControl();
  if (task.kind === 'fixture') return runFixture();
  if (['open', 'hold', 'frame', 'end', 'bloom'].includes(task.kind)) return open(task);
  return verdict(task);
}

let n = 0;
process.on('message', (task: Task) => {
  const id = n++;
  run(task).then(
    (result) => process.send!({ n: id, ok: true, result, cpu: cpuMs(), store: takeTally() }),
    (e: unknown) =>
      process.send!({
        n: id,
        ok: false,
        error: e instanceof Error ? e.message : String(e),
        cpu: cpuMs(),
      }),
  );
});
process.send!({ ready: true, cpu: cpuMs() });
