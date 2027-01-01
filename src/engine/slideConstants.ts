// The numbers of the tuck of several layers (`motion/slide.ts`). They are kept apart from
// `constants.ts`, whose every value is part of every model's baked key, and enter the key of the
// models that play this motion (`motion/hash.ts`), so tuning it leaves the other models' baked
// files as they are.

/** Turning a point over, bowed, and sliding its tip into the pocket. */
export const SLIDE_MS = 3600;

/** The flap is cut into strips along its line, each about this wide, paper units. */
export const SLIDE_STRIP = 0.02;

/** The tip comes down this far short of the pocket's mouth, paper units. */
export const SLIDE_SHORT = 0.01;

/** This much of the tip lies flat as it comes down, and stays flat ahead of the bow. */
export const SLIDE_FLAT = 0.01;

/**
 * The bow leaves the line leaning back by at most this much from flat, degrees: a pocket so deep
 * that the flap would have to bow more is refused.
 */
export const SLIDE_BOW_MAX_DEG = 100;

/** The flap is down at this share of the motion, and its tip begins to slide at that one. */
export const SLIDE_DOWN_END = 0.6;
export const SLIDE_START = 0.5;

/**
 * The bow's wave number is found between these: it leaves the line freely and lies down flat, as
 * a strip pushed from its end does (4.493 where the bow is shallow).
 */
export const SLIDE_WAVE_MIN = 4;
export const SLIDE_WAVE_MAX = 5;

/** Bisections for the wave number and for the bow's height. */
export const SLIDE_WAVE_STEPS = 24;
export const SLIDE_BOW_STEPS = 34;

/** Coarse frames, on which its lengths are checked; it is played from the guide. */
export const SLIDE_FRAMES = 60;
