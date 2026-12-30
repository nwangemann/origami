// The numbers of the fold line and the arrow shown before a fold (`motion/preview.ts`). They stand
// apart from `constants.ts` because they are drawn over the paper and never move it: nothing the
// bake makes or measures reads them.

// --- The preview (ms from the start of a forward fold) ---
export const PREVIEW_LINE_START_MS = 0;
export const PREVIEW_LINE_END_MS = 350;
export const PREVIEW_ARROW_START_MS = 200;
export const PREVIEW_ARROW_END_MS = 650;
export const PREVIEW_HOLD_END_MS = 800;
/** Line and arrow fade out over the first 40% of the fold. */
export const PREVIEW_FADE_OUT_FRACTION = 0.4;

// --- Preview line and arrow geometry (paper units unless noted) ---
/** Valley line: dash and gap lengths. */
export const PREVIEW_DASH = 0.035;
export const PREVIEW_GAP = 0.02;
/** Mountain line (dash, dot): dash, gap, dot, gap. */
export const PREVIEW_MOUNTAIN_DASH = 0.035;
export const PREVIEW_MOUNTAIN_GAP = 0.016;
export const PREVIEW_MOUNTAIN_DOT = 0.008;
/** The line sits this far above the top of the stack. */
export const PREVIEW_LINE_LIFT = 0.004;
/** Highest point of an arrow above the paper. */
export const PREVIEW_ARROW_HEIGHT = 0.15;
/** Points sampled along an arrow's path. */
export const PREVIEW_ARROW_SAMPLES = 40;
/** Tube radius and arrowhead size (half its width, its length). */
export const PREVIEW_ARROW_RADIUS = 0.007;
export const PREVIEW_HEAD_RADIUS = 0.03;
export const PREVIEW_HEAD_LENGTH = 0.075;
/** The turn-over's looped arrow: the length of its path as a fraction of the mean of the paper's
 * width and depth. */
export const PREVIEW_LOOP_LENGTH = 1.5;
/** It sets off rising at this angle to its way across, and comes down at the same one. */
export const PREVIEW_LOOP_RISE_DEG = 45;
/** Its plane leans back from upright, away from the viewer's side, to this angle to the paper. */
export const PREVIEW_LOOP_TILT_DEG = 54;
/** Clearance of its lowest point above the paper. */
export const PREVIEW_LOOP_CLEARANCE = 0.02;
/** It draws over this span: a loop takes longer to follow than an arc (ms from the fold's start). */
export const PREVIEW_LOOP_START_MS = 100;
export const PREVIEW_LOOP_END_MS = 780;
/** Its speed varies by this share: slower at its ends and round the loop, faster between. */
export const PREVIEW_LOOP_PACE = 0.3;

// --- The crease lines of a fold that is not one flap on one line (`motion/creaseLines.ts`) ---
/** Their lines and arrows are gone by this share of the fold: its paper soon shows its other side. */
export const CREASE_LINES_FADE_OUT_FRACTION = 0.1;
/** Points tried along each piece of a crease for paper lying over it. */
export const CREASE_LINES_SAMPLES = 8;
/** A piece counts as in sight when at least this share of its points is uncovered. */
export const CREASE_LINES_MIN_SEEN = 0.6;
/** Pieces on one line closer than this are drawn as one line (paper units). */
export const CREASE_LINES_JOIN = 0.004;
/** A line shorter than this is not drawn (paper units). */
export const CREASE_LINES_MIN_LENGTH = 0.05;
/** An arrow is drawn for the point that travels farthest, when it travels at least this far. */
export const CREASE_LINES_MIN_TRAVEL = 0.12;
/** At most this many arrows, for points that travel equally far in different directions. */
export const CREASE_LINES_MAX_ARROWS = 2;
/** Such an arrow rises to this share of its length, and no higher than a flap's arrow does. */
export const CREASE_LINES_ARROW_RISE = 0.5;

/** Previews are skipped when |v| exceeds this multiple of normal speed. */
export const PREVIEW_SKIP_SPEED = 1.5;
