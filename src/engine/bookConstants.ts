// The numbers of the outside reverse fold in a body (`motion/book.ts`). They are kept apart from
// `constants.ts`, whose every value is part of every model's baked key, and enter the key of the
// models that play this motion (`motion/hash.ts`), so tuning it leaves the other models' baked
// files as they are.

/** The model lies open flat from here to here in the phase; its layers change places meanwhile. */
export const BOOK_OPEN_END = 0.4;
export const BOOK_CLOSE_START = 0.5;
/**
 * A flap that is the whole model, with at most this many sheets to a half, keeps the plain outside
 * fold (`soft.ts`), which never rests: its few layers change places as it turns.
 */
export const BOOK_PLAIN_SHEETS = 2;
/** Opening flat, resting and closing. */
export const BOOK_MS = 4400;
