// The numbers of a step's complexity score (`complexity.ts`). They stand apart from `constants.ts`
// because nothing the bake makes or measures reads them.

/** Points per `hinge` / `hinges` phase and per `solved` phase. */
export const COMPLEXITY_HINGE = 1;
export const COMPLEXITY_SOLVED = 3;
/** Moving facets that start hidden under another facet (once per step). */
export const COMPLEXITY_HIDDEN = 1.5;
/** Stacks deeper than this many layers at the moving region add `COMPLEXITY_LAYER` per extra layer. */
export const COMPLEXITY_LAYERS_FREE = 4;
export const COMPLEXITY_LAYER = 0.5;
/** A turnOver or rotate inside the step. */
export const COMPLEXITY_TURN = 0.5;
/** Instruction text longer than this many words, and its points. */
export const COMPLEXITY_WORDS_FREE = 16;
export const COMPLEXITY_WORDS = 0.5;
/** More than one phase in the step. */
export const COMPLEXITY_MULTI = 0.5;
/** Scores are rounded to this step. */
export const COMPLEXITY_ROUND = 0.5;
/** Band thresholds: below `care` is calm, from `care` below `guide` is care, from `guide` is guide. */
export const COMPLEXITY_CARE = 2.5;
export const COMPLEXITY_GUIDE = 4.5;
