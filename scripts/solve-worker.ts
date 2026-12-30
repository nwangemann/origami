// A process of `npm run validate:models`: solves the phases it is handed, as the validators would on
// first use, and sends each motion back whole, its numbers unrounded.
import { compile } from '../src/engine/compile.ts';
import type { SolvedMotion } from '../src/engine/motion/prepared.ts';
import { solvedMotionOf } from '../src/engine/motion/solve.ts';
import type { Model } from '../src/engine/types.ts';
import { catalog } from '../src/models/index.ts';

/** A phase by its place in a model: `step` and `phase` from 0. */
export interface SolveTask {
  id: string;
  step: number;
  phase: number;
}

/** A motion without its links into the model, which the receiver has already. */
export type SentMotion = Omit<SolvedMotion, 'phase' | 'mesh' | 'problem' | 'exact'>;
/** Null when the solve threw. */
export type SolveReply = { motion: SentMotion | null };

const models = new Map<string, Model>();

async function solve({ id, step, phase }: SolveTask): Promise<SentMotion> {
  let model = models.get(id);
  if (!model) {
    const { definition, meta } = await catalog.find((e) => e.id === id)!.load();
    model = compile(definition, meta);
    models.set(id, model);
  }
  const {
    phase: _phase,
    mesh: _mesh,
    problem: _problem,
    exact,
    ...sent
  } = solvedMotionOf(model, model.steps[step]!.phases[phase]!);
  // A function cannot be sent, and only a guide has one: guides stay with the caller.
  if (exact) throw new Error('a guided motion is not solved in a worker');
  return sent;
}

process.on('message', (task: SolveTask) => {
  solve(task).then(
    (motion) => process.send!({ motion } satisfies SolveReply),
    () => process.send!({ motion: null } satisfies SolveReply),
  );
});
