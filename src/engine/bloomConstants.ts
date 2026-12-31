// The numbers of the bloom, a finished model opened into its sheet in one motion
// (`motion/bloomSolve.ts`, `motion/bloom.ts`). They stand apart from `constants.ts` because every
// number there is part of the key of every solved motion, and none of these can change one.

/** Version of the baked bloom file: a reader refuses any other. */
export const BLOOM_FORMAT = 1;
/** Spans between the frames kept, laid evenly along the way the paper travels. */
export const BLOOM_SPANS = 48;
/** Steps the creases are led back in, and the most further steps the paper is given to lie flat. */
export const BLOOM_STEPS = 400;
export const BLOOM_REST_STEPS = 1200;
/** The paper lies still when no coordinate moves by more than this in a step, sheet sides. */
export const BLOOM_STILL = 2e-4;
/** How many folds of the model's history let go at once: a raised cosine this many states wide. */
export const BLOOM_OVERLAP = 8;
/** The same for a model of many folds (`BLOOM_MANY` states or more), which closes up at 8. */
export const BLOOM_OVERLAP_MANY = 6;
export const BLOOM_MANY = 16;
/** Moments the window is averaged over. */
export const BLOOM_WINDOW = 400;
/** Stiffness of the paper's lengths, of a crease and of a facet's flatness a radian. */
export const BLOOM_LENGTH = 10;
/** The lengths of a model of many folds, which locks half open when they are stiffer. */
export const BLOOM_LENGTH_MANY = 1;
export const BLOOM_CREASE = 3e-3;
export const BLOOM_FACET = 1e-2;
/** A hinge beside a triangle lower than this loses stiffness with the square of the height. */
export const BLOOM_SLIVER = 0.05;
/** The least drag on a vertex, and the longest move of a coordinate in one step, sheet sides. */
export const BLOOM_DRAG = 1e-3;
export const BLOOM_STEP_MAX = 0.04;
/** Frames either side over which the paper's rise off the slab is evened. */
export const BLOOM_LIFT_SPAN = 6;
/**
 * The share of the way over which the drawn layers' own places (their thickness, their rolled
 * folds) give way to the opening paper, and over which the flat sheet's come in at the end.
 */
export const BLOOM_LAYERS_GO = 0.3;
export const BLOOM_SHEET_COMES = 0.15;
/** Moments a baked bloom is measured at, as drawn, besides its start. */
export const BLOOM_SAMPLES = 96;
