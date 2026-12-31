// Compiles every model in src/models/index.ts, runs the engine's validators over each,
// lists warnings, and fails on any error, on a model that does not compile, on a path between two
// models that is not true, or on a paper color offered that is outside the range the models' own span. The long solves are
// made first, side by side (`solve-ahead.ts`).
import { compile } from '../src/engine/compile.ts';
import { stepComplexity } from '../src/engine/complexity.ts';
import { SNAP } from '../src/engine/constants.ts';
import { setSolveOnDemand } from '../src/engine/motion/solve.ts';
import type { Model } from '../src/engine/types.ts';
import { validateModel } from '../src/engine/validate.ts';
import { catalog } from '../src/models/index.ts';
import { creaseLineFaults } from './crease-lines.ts';
import { printDrawingFaults } from './print-drawings.ts';
import { pathFaults } from './fold-paths.ts';
import { paperColorFaults } from './paper-colors.ts';
import { solveAhead } from './solve-ahead.ts';

setSolveOnDemand(true);
let failed = 0;
const compiled = new Map<string, Model>();
/** Everything made from a model is kept under its id: of two with one id, one would go unchecked. */
const ids = new Set<string>();
for (const { id, load } of catalog) {
  if (ids.has(id)) {
    failed++;
    console.error(`${id}: the catalog has two models with this id`);
  }
  ids.add(id);
  try {
    const { definition, meta } = await load();
    compiled.set(id, compile(definition, meta));
  } catch {
    // Said below, with the model's name.
  }
}
await solveAhead(compiled);

for (const entry of catalog) {
  try {
    const { definition, meta } = await entry.load();
    if (definition.id !== entry.id) {
      throw new Error(`the catalog says '${entry.id}' but the script says '${definition.id}'`);
    }
    const model = compiled.get(entry.id) ?? compile(definition, meta);
    // The chooser names the paper's size from the meta: it must be the sheet the script folds.
    const long = Math.max(...model.sheet.flat());
    const { aspect = 1 } = meta.paper;
    if (Math.abs(long - aspect) > SNAP) {
      throw new Error(`its sheet is 1 to ${long}, but its meta says 1 to ${aspect}`);
    }
    const { errors, warnings } = validateModel(model);
    console.log(
      `${entry.id}: ${model.steps.length} steps, ${model.finalLeaves.length} facets, ` +
        `${errors.length} errors, ${warnings.length} warnings`,
    );
    const scores = model.steps.map((_, j) => stepComplexity(model, j));
    console.log(`  complexity: ${scores.map((c) => `${c.score} ${c.band}`).join(' · ')}`);
    for (const w of warnings) console.log(`  warning ${w.kind} (${w.where}): ${w.message}`);
    for (const e of errors) console.error(`  error ${e.kind} (${e.where}): ${e.message}`);
    if (errors.length) failed++;
  } catch (e) {
    failed++;
    console.error(`${entry.id}: does not compile: ${e instanceof Error ? e.message : String(e)}`);
  }
}
// What each finished model leads on to must be true of the two models (`fold-paths.ts`).
for (const fault of await pathFaults(process.cwd(), compiled)) {
  failed++;
  console.error(`path: ${fault}`);
}
// The papers a visitor may choose must read as the models' own colors do (`paper-colors.ts`).
for (const fault of paperColorFaults(compiled)) {
  failed++;
  console.error(`paper color: ${fault}`);
}
// A harder fold must have its lines to show, and the petal fold's must be a petal fold's (`crease-lines.ts`).
for (const fault of creaseLineFaults(compiled)) {
  failed++;
  console.error(`crease lines: ${fault}`);
}
// Every step must draw for the printed page, with its fold marked (`print-drawings.ts`).
for (const fault of printDrawingFaults(compiled)) {
  failed++;
  console.error(`printed page: ${fault}`);
}
console.log(`validate:models: ${catalog.length} models, ${failed} failing`);
if (failed) process.exit(1);
