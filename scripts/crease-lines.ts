// The lines of the harder folds (src/engine/motion/creaseLines.ts), held to two facts. Every step
// of a published model that begins with a solved or guided fold between flat states has a line or
// an arrow to show before it. And the crane's first petal fold shows what a diagram of it shows: one
// valley line across the flap and a mountain line down each side, with one arrow. Run by
// scripts/validate-models.ts.
import { creasePhase, stepCreaseLines } from '../src/engine/motion/creaseLines.ts';
import type { Model } from '../src/engine/types.ts';
import { published } from '../src/models/index.ts';

/** The crane's first petal fold, 1-based. */
const PETAL_STEP = 10;

/** What is wrong with the harder folds' lines, one line each; none when all is well. */
export function creaseLineFaults(compiled: ReadonlyMap<string, Model>): string[] {
  const faults: string[] = [];
  for (const { id } of published) {
    const model = compiled.get(id);
    if (!model) continue;
    model.steps.forEach((_, j) => {
      if (creasePhase(model, j) && stepCreaseLines(model, j, 1, 0).length === 0)
        faults.push(`${id} step ${j + 1} shows no line and no arrow before its fold`);
    });
  }
  const crane = compiled.get('crane');
  if (crane) {
    const shown = stepCreaseLines(crane, PETAL_STEP - 1, 1, 0);
    const count = (kind: string): number =>
      shown.filter((l) => l.line && l.shape.kind === kind).length;
    const arrows = shown.filter((l) => l.arrow).length;
    if (count('valley') !== 1 || count('mountain') !== 2 || arrows !== 1)
      faults.push(
        `crane step ${PETAL_STEP} shows ${count('valley')} valley and ${count('mountain')} ` +
          `mountain lines and ${arrows} arrows; a petal fold has 1, 2 and 1`,
      );
  }
  return faults;
}
