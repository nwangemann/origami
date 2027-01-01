// Part of every build: writes `sw.js`, the service worker (src/offline/worker.ts), with this
// build's page and files in front of its code. It runs after every other plugin has written, and
// reads the built folder itself, so the list cannot differ from what is sent.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { NAMED_FILES } from '../src/offline/named.ts';
import { SMALL_PICTURES } from '../src/pictures/sizes.ts';
import { transformWithOxc, type Plugin, type ResolvedConfig } from 'vite';

const WORKER = 'src/offline/worker.ts';
/** The folders where every file has a hash of its content in its name. */
const HASHED = {
  assets: /-[\w-]{8}\.\w+$/,
  models: /\.baked-[0-9a-f]{8}\.json$/,
} as const;
/** Code that belongs to one model: kept once the model has been opened, not before. */
const OF_A_MODEL = /\/src\/models\/[^/]+\/model\.ts$/;
/** What a page may need to open: code, styles, and the font (the `.woff` is for no browser here). */
const OPENS = /\.(js|css|woff2)$/;

const sha256 = (data: string | Buffer): string => createHash('sha256').update(data).digest('hex');

export function offline(): Plugin {
  let config: ResolvedConfig;
  let written: { out: string; ofModels: Set<string>; pictures: string[][] } | null = null;
  return {
    name: 'offline',
    apply: 'build',
    configResolved(resolved) {
      config = resolved;
    },
    writeBundle(options, bundle) {
      const chunks = Object.values(bundle).filter((f) => f.type === 'chunk');
      const assets = Object.values(bundle).filter((f) => f.type === 'asset');
      written = {
        pictures: SMALL_PICTURES.map((side) =>
          assets
            .filter((a) =>
              a.originalFileNames.some((from) => from.startsWith(`src/pictures/${side}/`)),
            )
            .map((a) => config.base + a.fileName),
        ),
        out: options.dir ?? join(config.root, config.build.outDir),
        ofModels: new Set(
          chunks
            .filter((c) => c.moduleIds.some((id) => OF_A_MODEL.test(id)))
            .map((c) => c.fileName),
        ),
      };
    },
    closeBundle: {
      order: 'post',
      async handler() {
        const done = written;
        written = null;
        if (!done || !existsSync(join(done.out, 'index.html'))) return;
        if (done.pictures.some((size) => size.length === 0))
          this.error('offline: the menu has no small pictures (scripts/offline.ts)');
        const small = new Set(done.pictures.flat());
        const shell: string[] = [];
        const rest: string[] = [];
        for (const [folder, name] of Object.entries(HASHED)) {
          for (const file of readdirSync(join(done.out, folder)).toSorted()) {
            // The worker answers for a name for ever: one without a hash could go stale.
            if (!name.test(file) || !/^[\w.-]+$/.test(file))
              this.error(`offline: ${folder}/${file} has no hash in its name (scripts/offline.ts)`);
            const path = `${folder}/${file}`;
            if (small.has(config.base + path)) continue;
            const opens = OPENS.test(file) && !done.ofModels.has(path);
            (opens ? shell : rest).push(config.base + path);
          }
        }
        // The files that keep their names: the worker asks the network for them first, and a build
        // with another icon is another build.
        const named: string[] = [];
        const marks: string[] = [];
        for (const file of NAMED_FILES) {
          if (!existsSync(join(done.out, file)))
            this.error(`offline: ${file} is missing: npm run mark (scripts/offline.ts)`);
          named.push(config.base + file);
          marks.push(sha256(readFileSync(join(done.out, file))));
        }
        const source = join(config.root, WORKER);
        const { code } = await transformWithOxc(readFileSync(source, 'utf8'), source, {
          sourcemap: false,
        });
        const page = { url: config.base, hash: sha256(readFileSync(join(done.out, 'index.html'))) };
        const facts =
          `const PREFIX = ${JSON.stringify(`origami:${config.base}:`)};\n` +
          `const PAGE = ${JSON.stringify(page)};\n` +
          `const FILES = ${JSON.stringify({ shell, pictures: done.pictures, rest, named })};\n`;
        const build = sha256(facts + code + marks.join()).slice(0, 12);
        writeFileSync(
          join(done.out, 'sw.js'),
          `${facts}const BUILD = ${JSON.stringify(build)};\n${code}`,
        );
      },
    },
  };
}
