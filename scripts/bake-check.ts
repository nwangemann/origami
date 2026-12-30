// `npm run bake:check`, run by `npm run build`: refuses a stale bake. The page plays the baked
// files (`<id>.baked.json`) without checking them against its models, so a build
// must not ship files made from other source. `npm run bake` writes, with the drawn verdict, a
// digest of the code it ran, the models and the baked files themselves (`bake-inputs.ts`); this
// recomputes it and fails when it differs, when a file is over its size budget, or when the file
// of the models' step counts (`steps-file.ts`) no longer fits them. It solves and measures nothing.
import { join, resolve } from 'node:path';
import { existsSync } from 'node:fs';
import { catalog } from '../src/models/index.ts';
import { BUDGET_KB, gzipKb } from './bake-budgets.ts';
import { sourceDigest } from './bake-inputs.ts';
import { STEPS_FILE, stepsFresh } from './steps-file.ts';
import { bakedName, readVerdicts, type BakedKind } from './verdict.ts';

const verdicts = readVerdicts();
if (!verdicts || verdicts.digest !== sourceDigest()) {
  console.error(
    verdicts
      ? 'bake: the baked motions are stale: code the bake runs, a model or a baked file changed since npm run bake'
      : 'bake: nothing is baked (run npm run bake)',
  );
  process.exit(1);
}

if (!(await stepsFresh())) {
  console.error(`bake: ${STEPS_FILE} does not fit the published models (run npm run bake)`);
  process.exit(1);
}

const root = resolve(import.meta.dirname, '..');
for (const { id } of catalog) {
  for (const [kind, most] of Object.entries(BUDGET_KB) as [BakedKind, number][]) {
    const path = join(root, bakedName(id, kind));
    const kb = existsSync(path) ? gzipKb(path) : 0;
    if (kb > most) {
      console.error(`bake: ${bakedName(id, kind)} is ${kb.toFixed(1)} KB gzipped, over ${most}`);
      process.exitCode = 1;
    }
  }
}
