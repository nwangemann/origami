# 10. Motion is baked ahead and judged as it is drawn

## Context

Some folds need a solver ([ADR 6](0006-motion-tracks.md)), which takes many seconds. Solving on the page would mean waiting on a phone, a solver in the bundle, and motion that ships unmeasured. Judging the solver's coarse mesh is not enough either: thickness and the fine mesh are where paper is found to cross.

## Decision

**`npm run bake` makes, in Node, everything that is costly to compute, and the page plays the files.** A production build holds no solver (`scripts/shell-check.ts`). The development server solves what a file does not cover.

**The drawn verdict judges every motion,** plain hinges included, on the mesh, files and stacking the page uses (`scripts/verdict.ts`). It measures how far edges stretch, whether paper passes through paper, and whether a layer lies on the wrong side of another. `npm run guard` fails on a reading over a limit. The few exceptions are listed under `over` in `scripts/guard.golden.json`, and may only shrink.

**The test is tested.** Every bake also runs it on poses known to cross and on one deliberately wrong fold, and fails if it finds nothing (`scripts/bake-control.ts`).

**A digest ties the files to their source,** and a build refuses a stale bake. The digest follows imports from the bake's worker and from each model's script (`scripts/bake-inputs.ts`), so no list of files is kept by hand. Each model has its own, so adding a model bakes that model alone.

**Numbers that cannot change a motion stay out of `constants.ts`,** since every value there is part of the hash of every model. They have files of their own, such as `previewConstants.ts` and `bookConstants.ts`.

## Alternatives rejected

- **A cache in the browser:** it only moves the cost to the first visit.
- **Digesting whole folders:** a new arrow or color would make every bake stale.
- **Digesting code without its comments:** it needs a parser that must itself be trusted.

## Consequences

- Baked files and `scripts/verdict.json` are committed.
- Any edit to a file the bake runs, even a comment, makes every model stale until the next bake.
- A file read other than by import is not seen; the baked files are added by name.
- Paper is tested at a fixed number of moments, so a crossing between two of them is missed. `node scripts/bake.ts --samples=N` looks closer.
