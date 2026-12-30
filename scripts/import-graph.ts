// The files a script runs, found by following its imports: what the bake's digests
// (`bake-inputs.ts`) and the keys of its store of measures (`bake-store.ts`) are taken over. An
// import of types alone is not followed, since nothing of it runs. A file read in any other way
// than by `import` is not seen.
import { readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
/** The catalog loads each model when asked: those loads are a model's own, not everyone's. */
export const CATALOG_FILE = 'src/models/index.ts';

/** A file's text, by its path from the root. */
export const read = (file: string): string => readFileSync(join(root, file), 'utf8');

/** An import clause that names types alone: `type { A, B }`, `type A` or `type * as A`. */
const TYPES_ALONE = /^type\s+(?:\{[^{}]*\}|\*\s+as\s+\w+|\w+)\s*$/;

/** The files `text`, a part of `file`, imports when it runs, as paths from the root. */
export function importsOf(file: string, text: string): { fixed: string[]; lazy: string[] } {
  const at = (spec: string): string[] => {
    if (spec.startsWith('.')) return [relative(root, resolve(root, dirname(file), spec))];
    if (spec.startsWith('node:') && !file.startsWith('src/')) return [];
    throw new Error(`bake: ${file} imports ${spec}, which the digest does not cover`);
  };
  const fixed = [
    ...[...text.matchAll(/\b(?:import|export)\s([^'";]*?)\bfrom\s*['"]([^'"]+)['"]/g)]
      .filter((m) => !TYPES_ALONE.test(m[1]!))
      .map((m) => m[2]!),
    ...[...text.matchAll(/\bimport\s*['"]([^'"]+)['"]/g)].map((m) => m[1]!),
  ].flatMap(at);
  const lazy = [...text.matchAll(/\bimport\(\s*['"]([^'"]+)['"]\s*\)/g)].flatMap((m) => at(m[1]!));
  // An import whose target is not written out cannot be followed: nothing may be skipped then.
  if (lazy.length !== [...text.matchAll(/\bimport\s*\(/g)].length) {
    throw new Error(`bake: ${file} imports a file it does not name in plain text`);
  }
  return { fixed, lazy };
}

/** Every file reached by import from `from`, those included. The catalog's own loads are not followed. */
export function reach(from: readonly string[]): Set<string> {
  const seen = new Set<string>();
  const queue = [...from];
  while (queue.length) {
    const file = queue.pop()!;
    if (seen.has(file)) continue;
    seen.add(file);
    if (!/\.[cm]?[jt]s$/.test(file)) continue;
    const { fixed, lazy } = importsOf(file, read(file));
    queue.push(...fixed, ...(file === CATALOG_FILE ? [] : lazy));
  }
  return seen;
}
