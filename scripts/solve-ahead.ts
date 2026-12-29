// Solves a catalog's solver-driven phases at the same time, a process each, for
// `npm run validate:models`: nearly all of its time is a few long solves. The motions are the ones
// the validators would make themselves, bit for bit, and a phase left out here is solved by them
// on first use, so nothing can go unchecked.
import { fork } from 'node:child_process';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { phaseView } from '../src/engine/motion/coarse.ts';
import { preparePbdProblem } from '../src/engine/motion/pbdMesh.ts';
import { pbdMeshOf, setSolvedMotion } from '../src/engine/motion/prepared.ts';
import { guidePlay } from '../src/engine/motion/guides.ts';
import type { Model } from '../src/engine/types.ts';
import type { SolveReply, SolveTask } from './solve-worker.ts';

/** The phases of a model the solver plays; a guide's are quick, and stay with the validators. */
function solverPhases(id: string, model: Model): SolveTask[] {
  return model.steps.flatMap((s, step) =>
    s.phases.flatMap((p, phase) => {
      if (p.transition.kind !== 'solved') return [];
      const view = phaseView(model, p);
      return guidePlay(view.model, view.phase) ? [] : [{ id, step, phase }];
    }),
  );
}

/** Solves every solver-driven phase of `models` (by id) and puts the motions in. */
export async function solveAhead(models: ReadonlyMap<string, Model>): Promise<void> {
  const queue = [...models].flatMap(([id, model]) => solverPhases(id, model));
  const jobs = Math.min(queue.length, availableParallelism());
  const entry = fileURLToPath(new URL('./solve-worker.ts', import.meta.url));
  const run = (): Promise<void> =>
    new Promise((done, fail) => {
      // `advanced` sends typed arrays as they are, bit for bit.
      const child = fork(entry, { serialization: 'advanced' });
      let task: SolveTask | undefined;
      const next = (): void => {
        task = queue.shift();
        if (task) child.send(task);
        else child.disconnect();
      };
      child.on('message', ({ motion }: SolveReply) => {
        const { id, step, phase } = task!;
        const model = models.get(id)!;
        const p = model.steps[step]!.phases[phase]!;
        // A solve that threw is left out: the validators meet the same fault and name the model.
        if (motion) {
          const mesh = pbdMeshOf(model, p);
          const view = phaseView(model, p);
          const problem = preparePbdProblem(view.model, mesh, view.phase);
          setSolvedMotion(p, { ...motion, phase: p, mesh, problem });
        }
        next();
      });
      child.on('error', fail);
      child.on('exit', (code) => {
        if (task) fail(new Error(`a solving process ended early (code ${code})`));
        else done();
      });
      next();
    });
  await Promise.all(Array.from({ length: jobs }, run));
}
