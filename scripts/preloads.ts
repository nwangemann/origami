// What a model needs beyond the entry, for `index.html` to ask for at once (scripts/page-shell.ts)
// instead of one file after the other as the app finds out: its script, what that imports, its baked
// motions and its framing sets. File names come from the bundler's own output, reached from the model's source
// modules; a build in which one of those is in no chunk fails.
//
// Two things are left out on purpose. The scene's code is many times larger, and asked for here it
// shares the network with the entry, without which nothing starts: on a slow network the scene is
// then shown later, not sooner (docs/architecture.md, "What loads when"). The openness file is not
// waited for: the scene is shown without it.
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { Rolldown } from 'vite';
import { bakedUrl, type BakedKind, type BakedVersions } from '../src/state/bakedUrls.ts';

/** The modules a model's entry in src/models/index.ts loads. */
const modulesOf = (id: string): string[] =>
  ['model', 'meta'].map((part) => `src/models/${id}/${part}.ts`);

/** The file an address names. */
const fileOf = (url: string): string => decodeURIComponent(url);

/** Addresses by model id. */
export type Preloads = Record<string, string[]>;

export function preloadsOf(
  bundle: Rolldown.OutputBundle,
  { base, root, publicDir }: { base: string; root: string; publicDir: string },
  ids: string[],
  /** The baked files a visit waits for; one that opens on the finished model waits for others. */
  kinds: BakedKind[],
  versions: BakedVersions,
): Preloads {
  const chunks = Object.values(bundle).filter((f) => f.type === 'chunk');
  /** The chunks that hold a model's modules and all they import, but for the entry. */
  const scripts = (id: string): string[] => {
    const found = new Set<string>();
    for (const module of modulesOf(id)) {
      const chunk = chunks.find((c) => c.moduleIds.includes(join(root, module)));
      if (!chunk) throw new Error(`preloads: ${module} is in no chunk (scripts/preloads.ts)`);
      found.add(chunk.fileName);
    }
    for (const name of found) {
      for (const next of chunks.find((c) => c.fileName === name)?.imports ?? []) found.add(next);
    }
    return [...found]
      .filter((name) => !chunks.some((c) => c.fileName === name && c.isEntry))
      .map((name) => base + name);
  };
  return Object.fromEntries(
    ids.map((id) => {
      // A model whose folds are all plain has no motions file, and the page asks for none.
      const baked = kinds.filter((kind) =>
        existsSync(join(publicDir, fileOf(bakedUrl('', kind, id)))),
      );
      return [id, [...scripts(id), ...baked.map((kind) => bakedUrl(base, kind, id, versions))]];
    }),
  );
}

/** The addresses that are not files of the built folder. */
export const missingFrom = (out: string, base: string, preloads: Preloads): string[] =>
  Object.values(preloads)
    .flat()
    .filter((url) => !existsSync(join(out, fileOf(url.slice(base.length)))));
