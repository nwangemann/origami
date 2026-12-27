// The start of each baked file's SHA-256, by file name: what a build puts in the names of
// `public/models/*` (src/state/bakedUrls.ts), so that a changed file has a new address and the old
// one is gone. Everything that works on the repository finds the files by their plain names.
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, renameSync } from 'node:fs';
import { join } from 'node:path';
import type { Plugin, ResolvedConfig } from 'vite';
import { builtName, type BakedVersions } from '../src/state/bakedUrls.ts';

/** Hex digits kept: enough to tell two releases of one file apart. */
const DIGITS = 8;

export function bakedVersions(publicDir: string): BakedVersions {
  const folder = join(publicDir, 'models');
  if (!existsSync(folder)) return {};
  return Object.fromEntries(
    readdirSync(folder)
      .filter((file) => file.endsWith('.json'))
      .toSorted()
      .map((file) => [
        file,
        createHash('sha256')
          .update(readFileSync(join(folder, file)))
          .digest('hex')
          .slice(0, DIGITS),
      ]),
  );
}

/** Gives the baked files their names in the built folder, where Vite has copied `public/`. */
export function bakedNames(versions: BakedVersions): Plugin {
  let config: ResolvedConfig;
  return {
    name: 'baked-names',
    apply: 'build',
    configResolved(resolved) {
      config = resolved;
    },
    writeBundle: {
      // Before the plugins that check what was written.
      order: 'pre',
      handler(options) {
        const folder = join(options.dir ?? join(config.root, config.build.outDir), 'models');
        for (const [file, version] of Object.entries(versions))
          renameSync(join(folder, file), join(folder, builtName(file, version)));
      },
    },
  };
}
