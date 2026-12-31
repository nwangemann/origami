// Numbers of the shapes that follow one another (`chain.ts`). They are kept apart from
// `constants.ts`, whose every value is part of every model's baked key.

/**
 * How long before the end of a motion the order of two layers that meet there is read, as a share
 * of the motion: long enough that they stand apart by far more than rounding.
 */
export const CHAIN_LANDING = 1 / 48;
/** Two layers farther apart than this do not touch, paper units (and radians between planes). */
export const CHAIN_TOUCH = 1e-7;
/** A shape of one chain. */
export const CHAIN_MS = 3000;
