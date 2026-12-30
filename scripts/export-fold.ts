// Writes each model in the catalog as a FOLD file (spec v1.2) in exports/<id>.fold.
//   node scripts/export-fold.ts [id ...]
// The mapping is documented in docs/engine.md ("FOLD export").
import { mkdirSync, writeFileSync } from 'node:fs';
import { compile } from '../src/engine/compile.ts';
import { catalog } from '../src/models/index.ts';
import { toFold } from '../src/print/foldFile.ts';

const OUT_DIR = new URL('../exports/', import.meta.url);
const wanted = process.argv.slice(2);
mkdirSync(OUT_DIR, { recursive: true });
for (const entry of catalog) {
  if (wanted.length && !wanted.includes(entry.id)) continue;
  const { definition, meta } = await entry.load();
  const model = compile(definition, meta);
  const text = JSON.stringify(toFold(model));
  const file = new URL(`${entry.id}.fold`, OUT_DIR);
  writeFileSync(file, text + '\n');
  console.log(
    `${entry.id}: ${model.steps.length} frames, ${text.length} bytes -> exports/${entry.id}.fold`,
  );
}
