// The numbers of the twin squash (`motion/twin.ts`). They are kept apart from `constants.ts`,
// whose every value is part of every model's baked key, and enter the key of the models that play
// this motion (`motion/hash.ts`), so tuning it leaves the other models' baked files as they are.

/** Opening the square's two halves and pressing it flat as a rectangle. */
export const TWIN_MS = 3000;

/** The even moments, the end among them, at which the guide checks that its halves keep apart. */
export const TWIN_CHECKS = 8;
