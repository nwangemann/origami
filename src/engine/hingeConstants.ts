// Numbers of the hinge (`motion/hinge.ts`) for the few phases that need them. They are kept apart
// from `constants.ts`, whose every value is part of every model's baked key.

/**
 * Where the still paper beside the crease has to pass a layer of the flap, it moves to its new
 * level over this last part of the phase, once the flap lies down: earlier, the flap's rolled edge
 * still stands out over the crease, in its way.
 */
export const LEVEL_PASS_START = 0.92;
