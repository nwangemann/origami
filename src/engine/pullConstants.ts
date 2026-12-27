// The numbers of the pull (`motion/pull.ts`). They are kept apart from `constants.ts`, whose every
// value is part of every model's baked key, and enter the key of the models that play this motion
// (`motion/hash.ts`), so tuning it leaves the other models' baked files as they are.

/** Drawing the two points apart until the walls lie flat round the middle. */
export const PULL_MS = 3000;
