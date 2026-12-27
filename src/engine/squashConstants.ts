// The numbers of the squash fold (`motion/squash.ts`). They are kept apart from `constants.ts`,
// whose every value is part of every model's baked key, and enter the key of the models that play
// this motion (`motion/hash.ts`), so tuning it leaves the other models' baked files as they are.

/** Lifting the flap's front layer, opening its end and pressing it flat. */
export const SQUASH_MS = 2400;
