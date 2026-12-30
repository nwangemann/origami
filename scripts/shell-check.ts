// Part of every build: fails it when a page's shell would wait for three.js, or when any chunk
// holds the solver. A shell is a chunk that must run before the page shows its first words: the
// entry, and the tutorial's own chunk. What counts is everything it imports statically, read from
// the bundler's output, so a value import in the wrong file fails the build at once, whichever way
// the bundler then groups the chunks. The message names the import to cut.
import type { Plugin } from 'vite';

/** The modules the shells start from. */
const SHELLS = ['src/main.tsx', 'src/ui/Tutorial.tsx'];
/** The renderer and all that needs it. */
const RENDERER = /\/node_modules\/(three|three-stdlib|camera-controls|@react-three)\//;
/** The page plays baked motions: only the bake and the development page solve. */
const SOLVER = /\/src\/engine\/motion\/(solve|pbd)\.ts$/;

const short = (id: string): string => id.replace(/^.*\/(?=node_modules\/|src\/)/, '');

export function shellCheck(): Plugin {
  return {
    name: 'shell-check',
    apply: 'build',
    generateBundle(_, bundle) {
      const chunks = new Map(
        Object.values(bundle).flatMap((c) =>
          c.type === 'chunk' ? [[c.fileName, c] as const] : [],
        ),
      );
      /** Modules with code left in a chunk after tree-shaking. */
      const kept = (file: string): string[] =>
        Object.entries(chunks.get(file)?.modules ?? {})
          .filter(([, m]) => m.renderedLength > 0)
          .map(([id]) => id);
      /** The shortest chain of static imports between two modules, or null. */
      const chain = (from: string, to: string): string[] | null => {
        const cameFrom = new Map<string, string | null>([[from, null]]);
        for (const id of cameFrom.keys()) {
          if (id === to) {
            const path: string[] = [];
            for (let at: string | null = id; at; at = cameFrom.get(at) ?? null) path.unshift(at);
            return path;
          }
          for (const next of this.getModuleInfo(id)?.importedIds ?? []) {
            if (!cameFrom.has(next)) cameFrom.set(next, id);
          }
        }
        return null;
      };
      /** The kept module of a source file, by its short name. */
      const moduleOf = (file: string): string | undefined =>
        [...chunks.keys()].flatMap(kept).find((id) => short(id) === file);
      const problems: string[] = [];
      for (const shell of SHELLS) {
        const start = [...chunks.keys()].find((f) => kept(f).some((id) => short(id) === shell));
        if (!start) {
          problems.push(`${shell} is in no chunk: name the page's shell in scripts/shell-check.ts`);
          continue;
        }
        const root = moduleOf(shell)!;
        const reached = new Set([start]);
        for (const file of reached) {
          for (const next of chunks.get(file)?.imports ?? []) reached.add(next);
        }
        for (const file of reached) {
          const found = kept(file).find((id) => RENDERER.test(id));
          if (!found) continue;
          const path = chain(root, found);
          problems.push(
            `${start}, the shell of ${shell}, loads three.js in ${file}: ` +
              (path ? path.map(short).join(' > ') : `it shares that chunk with ${short(found)}`),
          );
        }
      }
      for (const file of chunks.keys()) {
        const found = kept(file).find((id) => SOLVER.test(id));
        if (!found) continue;
        const path = SHELLS.map((s) => chain(moduleOf(s) ?? s, found)).find((p) => p);
        problems.push(`${file} holds the solver: ${(path ?? [found]).map(short).join(' > ')}`);
      }
      if (problems.length) this.error(`shell-check:\n  ${problems.join('\n  ')}`);
    },
  };
}
