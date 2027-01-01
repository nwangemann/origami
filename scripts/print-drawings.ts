// The printed page's drawings (src/print/flatDrawing.ts), held to one fact: every step of a
// published model draws, and carries a fold line, an arrow or a sign. Run by
// scripts/validate-models.ts.
import type { Model } from '../src/engine/types.ts';
import { published } from '../src/models/index.ts';
import { drawStep } from '../src/print/flatDrawing.ts';

/** What is wrong with the printed drawings, one line each; none when all is well. */
export function printDrawingFaults(compiled: ReadonlyMap<string, Model>): string[] {
  const faults: string[] = [];
  for (const { id } of published) {
    const model = compiled.get(id);
    if (!model) continue;
    model.steps.forEach((_, j) => {
      try {
        if (!drawStep(model, j).marked)
          faults.push(`${id} step ${j + 1} prints with no line and no arrow`);
      } catch (e) {
        faults.push(
          `${id} step ${j + 1} cannot be drawn: ${e instanceof Error ? e.message : String(e)}`,
        );
      }
    });
  }
  return faults;
}
