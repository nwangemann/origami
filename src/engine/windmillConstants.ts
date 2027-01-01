// The numbers of the windmill collapse (`motion/windmill.ts`). They are kept apart from
// `constants.ts`, whose every value is part of every model's baked key, and enter the key of the
// models that play this motion (`motion/hash.ts`), so tuning it leaves the other models' baked
// files as they are.

/** Bringing the four edges to the middle and laying the four points down. */
export const WINDMILL_MS = 3000;

/** The even moments, the end among them, at which the guide checks its path. */
export const WINDMILL_CHECKS = 5;

/**
 * The least ratio between a corner's slow and fast creases: that of the square windmill base, whose
 * diagonals halve the corners. Below it the slant closes sooner, and the drawn layers of the paper
 * between slant and diagonal pass through the flap beside them.
 */
export const WINDMILL_RATIO_MIN = Math.SQRT2 - 1;
