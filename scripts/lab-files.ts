// The baked files of the models that are not published lie beside the lab, outside `public/`, which
// a build copies whole. The development server serves them where the page looks for every model's
// (`models/<id>.baked.json`), so the lab and `/fold/<id>` play all of them alike.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Plugin } from 'vite';

/** Where the bake writes a model's files, from the repository's root. */
export const BAKED_DIRS = { published: 'public/models', exercises: 'src/lab/baked' } as const;

export function labFiles(): Plugin {
  return {
    name: 'lab-files',
    apply: 'serve',
    configureServer(server) {
      const { root, base } = server.config;
      server.middlewares.use((req, res, next) => {
        const path = (req.url ?? '').replace(/[?#].*$/, '');
        const name = path.startsWith(`${base}models/`) ? path.slice(base.length + 7) : '';
        const file = join(root, BAKED_DIRS.exercises, name);
        if (!/^[\w-]+(\.open|\.frame|\.end)?\.baked\.json$/.test(name) || !existsSync(file))
          return next();
        res.setHeader('content-type', 'application/json');
        res.setHeader('cache-control', 'no-cache');
        res.end(readFileSync(file));
      });
    },
  };
}
