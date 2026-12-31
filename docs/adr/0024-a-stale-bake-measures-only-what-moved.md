# 24. A stale bake measures only the paper that moved

- Amends: [ADR 10](0010-motion-is-baked-and-judged-as-drawn.md)

## Context

The digest that ties the baked files to their source is wide on purpose ([ADR 10](0010-motion-is-baked-and-judged-as-drawn.md)): any edit to code the bake runs, a comment included, makes every model stale. With some fifty models that costs minutes for each engine edit, and most such edits move no paper at all. A new guide changes the models that play it and leaves the others as they were, to the last bit.

The digest cannot know that, because it reads text. Only running the engine can say where the paper goes. Running it is the cheap part: compiling, solving and posing every phase is about a fifth of a bake. The rest is measuring the poses.

## Decision

**The digest stays as wide as it is. A stale model is compiled, solved and posed again in full, and only the measuring of its poses may be spared.**

**The costly measures are functions of their arguments alone.** Each is a module of its own under `scripts/measures/`: a phase's readings, the openness of a resting state, a step's holds, a bloom's solve, and the pairs that pass through each other as a bloom plays. The caller poses the paper and hands the poses over. The measure reads no model and poses nothing.

**A store keeps each measure's result under a key of everything it was computed from** (`scripts/bake-store.ts`): every argument, typed arrays bit for bit, the text of every file the measure's module imports, the store's own code, Node's version and the kind of machine. A result found under the key is used; otherwise the measure runs and its result is kept.

**A key cannot quietly leave an input out.**

- The measure is handed nothing but its arguments, and all of them go into the key. A value the key cannot take whole, such as a function or a number that is not finite, is an error.
- The code in the key is found by following the module's imports, as the digest's is. No list is kept by hand.
- A measure whose imports reach the code that compiles a model or poses paper is refused, and so is one whose files name the clock, the environment or chance.
- `npm run bake -- --all` measures everything and compares each result with the one kept under the same key. A difference fails the bake.
- The standing control and the known-bad fixture are never answered from the store.

**The store never makes a model fresh.** `bake:check` and `npm run guard` know nothing of it and fail on what they failed on before. The store is a folder in the repository's git folder, shared by its worktrees and never committed. It can be deleted at any time.

The engine's measuring code was parted from its posing code so that a measure's imports stay narrow: the layer pairs (`penetrationPairs.ts`), a phase's frames (`phaseStrain.ts`), a bloom's inputs (`bloomInputs.ts`) and the base64 helpers (`base64.ts`) have files of their own.

Two smaller changes shorten every bake, with or without the store. The bloom's solve passes over the zeros to the left of each row of its matrix, which leaves every number it computes the same. The pool hands a free worker a model no other worker has loaded, and starts the largest blooms first.

## Alternatives rejected

- **A narrower digest** (only the guides a model plays, comments left out, `constants.ts` split by subject): it would have spared few of the bakes that were counted, and each version must prove from text alone that a change moves no paper. Digesting by guide cannot know that a new guide takes over no phase without running the engine.
- **Keeping solved motions too:** their key would have to cover the whole solver, and solving is a small share of a bake.
- **Hashing the poses while measuring, then deciding:** the measure would still be free to read what the key leaves out. Handing it the poses as arguments closes that.
- **A store in the repository:** tens of megabytes that change with every bake, for something any machine can make again.

## Consequences

- An engine edit that moves no paper costs a bake of well under a minute on this catalog instead of minutes. One that moves some paper measures the phases whose poses changed, and the bake names them.
- An edit to a measure, or to a file it imports, measures that product again for every model. `constants.ts` is among the files the openness and the bloom's solve import.
- A phase's poses are held in memory while it is measured, some tens of megabytes for the largest model.
- A measure must stay a function of its arguments. One that kept a result between calls, or read a file, would be answered wrongly from the store; `--all` is the check that finds it.
- The first bake on a machine, or after the store is deleted, measures everything.
