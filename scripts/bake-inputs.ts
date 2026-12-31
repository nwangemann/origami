// What the baked files and the drawn verdict were made from, as digests. A changed digest means
// that they describe other code: `npm run bake` measures those models again, and `bake:check` and
// `npm run guard` fail until it has.
//
// The files are found by following imports, never listed by hand:
//   - what every model shares: all that a worker of the bake runs (`bake-worker.ts`), which is the
//     fold engine as far as it poses, solves and measures, and the scripts that call it;
//   - what is one model's own: all that its entry in the catalog loads.
// So a file that the bake never runs (the arrow, the complexity score, the playhead, the look of
// the scene) is in no digest. An import of types alone is not followed, since nothing of it runs.
// The catalog is a list and not an input: of it, a model's digest holds the model's own entry, so
// a model added to it changes no other model's digest.
//
// A file read in any other way than by `import` is not seen. The one kind there is, the baked
// files, is added by name.
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { hashString } from '../src/engine/motion/hash.ts';
import { catalog, published, wholeModels } from '../src/models/index.ts';
import { CATALOG_FILE, importsOf, reach, read } from './import-graph.ts';
import { BAKED_KINDS, bakedFiles, bakedName, type BakedKind } from './verdict.ts';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const WORKER_FILE = 'scripts/bake-worker.ts';

/**
 * One digest per catalog model, over all that its baked files and its readings depend on: the
 * files every model shares, the files its entry loads, how it is listed (its load, and whether it
 * is published and whole, which decide what is baked for it), and its baked files. Without `baked`
 * it is the code's part alone.
 */
export function modelDigests(baked = true): Record<string, string> {
  const shared = reach([WORKER_FILE]);
  if (!shared.delete(CATALOG_FILE)) {
    throw new Error(`bake: ${WORKER_FILE} no longer reaches ${CATALOG_FILE}`);
  }
  const loads = new Map(
    catalog.map((e) => [e.id, importsOf(CATALOG_FILE, e.load.toString()).lazy]),
  );
  // Every file the catalog loads must be some entry's: one loaded by a helper beside the entries
  // would be in no digest.
  const named = [...loads.values()].flat().length;
  if (
    [...loads.values()].some((files) => files.length === 0) ||
    named !== importsOf(CATALOG_FILE, read(CATALOG_FILE)).lazy.length
  ) {
    throw new Error('bake: the catalog is not in the form its entries can be read from');
  }
  const lines = new Map<string, string>();
  const line = (file: string): string => {
    if (!lines.has(file)) lines.set(file, `${file}\n${hashString(read(file))}`);
    return lines.get(file)!;
  };
  const common = [...shared].toSorted().map(line);
  return Object.fromEntries(
    catalog.map((entry) => {
      const own = [...reach(loads.get(entry.id)!)].filter((f) => !shared.has(f)).toSorted();
      const files = (Object.keys(BAKED_KINDS) as BakedKind[]).map((kind) => {
        const name = bakedName(entry.id, kind);
        return existsSync(join(root, name)) ? line(name) : `${name}\nnone`;
      });
      return [
        entry.id,
        hashString(
          [
            ...common,
            ...own.map(line),
            entry.load.toString(),
            `published ${published.includes(entry)}, whole ${wholeModels.includes(entry)}`,
            ...(baked ? files : []),
          ].join('\n'),
        ),
      ];
    }),
  );
}

/**
 * The digest of the whole bake: every model's own, and the names of the baked files that belong to
 * no model, of which there are none after a bake. It changes when a model is added or removed.
 */
export function sourceDigest(): string {
  const kinds = Object.keys(BAKED_KINDS) as BakedKind[];
  const known = new Set(catalog.flatMap((e) => kinds.map((kind) => bakedName(e.id, kind))));
  return hashString(
    [
      ...Object.entries(modelDigests()).map(([id, digest]) => `${id} ${digest}`),
      ...bakedFiles().filter((f) => !known.has(f)),
    ].join('\n'),
  );
}

/**
 * The digest of the code alone, the catalog's text with it: what every process of a bake must
 * have loaded.
 */
export const codeDigest = (): string =>
  hashString([...Object.values(modelDigests(false)), read(CATALOG_FILE)].join('\n'));
