// Each published model's number of steps, in a small file the app reads at its start
// (`src/models/steps.json`): the list of models sorts by it and names it before any model's script
// has loaded. `npm run bake` writes it; `npm run bake:check` fails when it no longer fits the models.
import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { published } from '../src/models/index.ts';

export const STEPS_FILE = 'src/models/steps.json';
const path = join(resolve(import.meta.dirname, '..'), STEPS_FILE);

/** The file's text for the models as they are now, by id in the alphabet's order. */
async function stepsText(): Promise<string> {
  const counts: Record<string, number> = {};
  for (const entry of published.toSorted((a, b) => (a.id < b.id ? -1 : 1))) {
    counts[entry.id] = (await entry.load()).definition.script().steps.length;
  }
  return `${JSON.stringify(counts, null, 2)}\n`;
}

export async function writeSteps(): Promise<void> {
  writeFileSync(path, await stepsText());
}

/** Whether the file says what the models say. */
export async function stepsFresh(): Promise<boolean> {
  try {
    return readFileSync(path, 'utf8') === (await stepsText());
  } catch {
    return false;
  }
}
