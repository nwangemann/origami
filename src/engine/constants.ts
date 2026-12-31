// Engine constants. Every number here is part of every model's baked key (`motion/hash.ts`), so a
// change to any of them bakes every model again. A number no baked motion depends on stands in a
// file of its own: `metricConstants.ts`, `previewConstants.ts`, `complexityConstants.ts`,
// `bloomConstants.ts`, and `bookConstants.ts` for one motion alone.

// --- Units and coordinates ---
/** Geometric predicate tolerance, paper or plane units. */
export const EPS = 1e-9;
/** Vertex merge tolerance. */
export const SNAP = 1e-7;
/** Smallest overlap area treated as real. */
export const AREA_EPS = 1e-8;
/** Default sheet short side in meters (a 15 cm kami). */
export const SHEET_METERS = 0.15;

// --- Facet height ---
/**
 * Facet height per level, paper units: the thickness of real kami, 0.07 mm on a 15 cm sheet. The
 * lengths that only make sense beside one layer (`ROLL_SLIP`, `SOFT_TUCK_CUT_FIRST`,
 * `BAKED_QUANT_MAX`, `MESH.lineLift` in the drawn mesh and `PAPER.orderStepMeters` in the scene) are
 * written as shares of it.
 */
export const TH = 0.00047;

// --- Collapse ---
/** Both facets of a crease must put its ends within this distance of each other (closure). */
export const CLOSURE_GAP = 1e-6;

// --- Layer order solver ---
/** The search gives up after this many tried choices. */
export const LAYER_NODE_CAP = 200_000;

// --- Hinge motion ---
/**
 * Mid-fold the moving paper bends over this width beside the crease, paper units, and lags at the
 * crease itself by up to ROLL_LAG radians. Drawn as ROLL_ROWS flat rows: a row turning by α is
 * shorter than its arc by α²/24, so 1 radian over 5 rows strains the drawn paper by 0.17%. It also
 * dips under its arc by α/8 of its own width, at most 0.0004 where the stack bends tightest. That
 * must stay under a layer (TH), or two layers whose triangles meet the arc at different points
 * cross (at 4 rows, 0.0006, they did).
 * A thick stack lags less, so its innermost layer still bends over ROLL_INNER of the width, and
 * facets of one sheet that lie side by side at different levels slip apart by at most ROLL_SLIP.
 */
export const ROLL_WIDTH = 0.06;
export const ROLL_LAG = 1;
export const ROLL_ROWS = 5;
export const ROLL_INNER = 0.75;
export const ROLL_SLIP = TH / 2;
/** Mountain-hinge lift as a fraction of the model extent: 0.25 * extent * sin(pi t). */
export const TH_LIFT_FACTOR = 0.25;
/** Moving facets blend to their `to` levels over the last 30% (smoothstep(0.7, 1, t)). */
export const LEVEL_BLEND_START = 0.7;
/**
 * Lifts and turn-over rises clear the slab by at least this much, paper units (3 mm on a 15 cm
 * sheet): the amplitude is raised to the moving paper's reach below the axis plus this margin.
 */
export const LIFT_CLEARANCE = 0.02;
/** A `pause` (a phase where nothing moves) holds this long, ms. */
export const PAUSE_MS = 600;

// --- Solved motion (position-based dynamics) ---
export const K_CREASE = 0.6;
export const K_FACET = 0.95;
export const K_LENGTH = 1.0;
/** Solver geometry below this (lengths, areas, gradient norms) is treated as degenerate. */
export const PBD_DEGENERATE = 1e-10;
export const SOLVED_FRAMES = 72;
/**
 * A solve runs this many substeps × iterations per frame. Its paper has no thickness, and
 * coincident layers converge slowly: 6 × 100 left a collapse up to 5° short of flat in its last
 * frame; 20 × 300 reaches the end within 0.4°. Paid once, at bake time.
 */
export const SOLVED_SUBSTEPS = 20;
export const SOLVED_ITERATIONS = 300;
/**
 * A free solve that dips below the plane of its pinned paper by more than this, paper units, is
 * lifted (a person lifts the paper to fold under it); a shallower dip is held up by the solver's
 * floor (`solvePhase`).
 */
export const SOLVED_FLOOR_DIP = 0.006;
/** Blend out of the exact `from` pose over the first 10%: 1 - smoothstep(0, 0.1, t). */
export const SOLVED_BLEND_IN_END = 0.1;
/** Blend into the exact `to` pose over the last 20%: smoothstep(0.8, 1, t). */
export const SOLVED_BLEND_OUT_START = 0.8;
/** Temporal smoothing: 5-tap Gaussian, endpoints held. */
export const SMOOTH_TAPS = 5;
/** A prepared motion is sound when its largest edge-length error is at most this, paper units. */
export const SOLVED_RESIDUAL_MAX = 1e-3;
/**
 * A shape's check: at the end of its motion every crease is within this many radians of its
 * angle (about 1.1°).
 */
export const SHAPE_REACH_MAX = 0.02;
/**
 * Slab checks per frame interval when fitting a solved phase's lift: the played
 * paper is tested at frame times and between them.
 */
export const SOLVED_SLAB_CHECKS = 2;
/**
 * The base collapse (`base.ts`) is checked for the side it folds to at this turn of its panels,
 * degrees (it ends at 90, where both sides land alike), this far to either side of each crease,
 * radians.
 */
export const BASE_SIDE_CHECK_DEG = 80;
export const BASE_SIDE_CHECK_OFFSET = 0.01;
/** Knots of a crease schedule written through a rigid path (the crane's petal folds). */
export const RIGID_BRANCH_KNOTS = 16;
/**
 * An inside reverse fold's fan (`soft.ts`) must reach at least this far past the reflected tip
 * and stop this short of the spine, degrees.
 */
export const FLAP_WEDGE_SPARE_DEG = 10;
/** Samples of the fan's opening angle (0 to π) when its root is bracketed each frame. */
export const FLAP_ROOT_SAMPLES = 720;
/**
 * The guided inside reverse fold (`soft.ts`) curls the front still layers beside the line as
 * a cone from the line's foot: a fan of this many rays, spread evenly between these two angles
 * from the line (toward the spine), each turning a share of the opening on a sin² profile.
 */
export const SOFT_FAN_RAYS = 9;
export const SOFT_FAN_FROM_DEG = 20;
export const SOFT_FAN_TO_DEG = 70;
/**
 * The guided tuck (`tuck.ts`). The strip of the pocket's floor beside its closed side curls up
 * by this much in all, on this many rays, at most this wide at the pocket's corner and at most this
 * share of the room the flap leaves it; the cover arches over it on its own rays.
 */
export const SOFT_TUCK_CURL_DEG = 70;
export const SOFT_TUCK_FLOOR_RAYS = 8;
export const SOFT_TUCK_CURL_MAX_DEG = 20;
export const SOFT_TUCK_CURL_ROOM = 0.8;
export const SOFT_TUCK_COVER_RAYS = 12;
/**
 * The flap is cut into strips along its line: the first this wide (paper units), each next one
 * wider by the growth, up to the most. The last loop before the flap lies flat stands about as
 * high as the first strips are wide, and the pocket's cover lies one layer above it, so the first
 * is half a layer (at more than a layer the loop hops through the cover).
 */
export const SOFT_TUCK_CUT_FIRST = TH / 2;
export const SOFT_TUCK_CUT_GROWTH = 1.25;
export const SOFT_TUCK_CUT_MAX = 0.012;
/**
 * The flap's loop lies flat for a share of its length (its lead, found by this many bisections so
 * that it ends over the line it starts from, and at most this), turns over until the split, and
 * turns back over the rest, so it ends flat.
 */
export const SOFT_TUCK_LOOP_LEAD_MAX = 0.6;
export const SOFT_TUCK_LEAD_STEPS = 24;
export const SOFT_TUCK_LOOP_SPLIT = 0.75;
/** The pocket is closed once the loop is this short (paper units); only then does the flap seat. */
export const SOFT_TUCK_SEAT = 0.02;
/** The tuck's clock: the pocket is open and the loop closed by these, the slide starts at the last. */
export const SOFT_TUCK_OPEN_END = 0.3;
export const SOFT_TUCK_LOOP_END = 0.55;
export const SOFT_TUCK_SLIDE_START = 0.45;
/** The loop shrinks like e^(−this · time) as the flap slides in. */
export const SOFT_TUCK_SLIDE_DECAY = 4;
/** Coarse frames of a guided tuck, on which its lengths are checked; it is played from the guide. */
export const SOFT_TUCK_FRAMES = 120;
/** The guided outside reverse fold opens its front half over this much of the phase, then closes. */
export const SOFT_OUTSIDE_OPEN_END = 0.4;
/**
 * Version of the solved-motion code: part of a baked file's hash with the baked format and
 * every constant here. Raise it when a change to the solver's code changes what it produces.
 */
export const SOLVER_VERSION = 12;
/** Largest distance, paper units, a baked frame's vertex may lie from the solve it came from (Int16 over the bounding box). */
export const BAKED_QUANT_MAX = TH / 2;

// --- Global motion ---
/** A turn-over lasts this long (lifted, turned within the spin window, set down). */
export const TURN_OVER_MS = 1900;
/**
 * The turn-over's half turn runs inside this window of the phase while the rise spans all of it: the paper lifts, turns, and is set down.
 */
export const TURN_SPIN_START = 0.1;
export const TURN_SPIN_END = 0.9;
/**
 * The turn-over's rise follows sin(π·e(t))^TURN_RISE_POWER: above 1 the lift starts and ends
 * more gently than the turn's own ease, so the paper leaves and meets the slab at rest.
 */
export const TURN_RISE_POWER = 1.5;
/** Moments sampled to find the smallest rise that keeps the turning paper off the slab. */
export const TURN_RISE_SAMPLES = 200;
/**
 * Even steps of progress at which a rigid `open` shape's lowest point is found, so the paper rises
 * to rest on the slab as it turns; played between them linearly.
 */
export const OPEN_REST_SAMPLES = 96;
/**
 * Even steps of phase time at which a solved motion's lowest point is found, so the paper rests on
 * the slab throughout; played as a smooth curve through them. Baked with the motion, in steps of
 * SOLVED_REST_STEP (paper units, rounded up).
 */
export const SOLVED_REST_SAMPLES = 240;
export const SOLVED_REST_STEP = 1e-5;
/**
 * Where the paper's weight passes from one hanging corner to another, its height changes speed at
 * once. The rise is eased over this many samples to each side, always upward: the paper leaves the
 * slab by about 0.5 mm at most.
 */
export const SOLVED_REST_EASE = 6;
/**
 * A coarse vertex is still through a solved phase when it stays within this of its first place,
 * paper units: at every frame, or, for a motion played from its guide, at this many even steps.
 * Still facets are posed without following the solve.
 */
export const SOLVED_STILL_TOLERANCE = 1e-10;
export const SOLVED_STILL_SAMPLES = 64;
/**
 * A rigid `open` shape's layers move from their flat levels to their parts' own stacks by this
 * eased progress; only then do its bodies turn.
 */
export const OPEN_STACK_END = 0.1;
/** Even steps of progress at which a rigid `open` shape is checked (`checkOpenShape`). */
export const OPEN_CHECK_SAMPLES = 48;
/**
 * A rigid `open` shape is exact: a facet's corners keep their distances, and a crease's two facets
 * put its ends in the same place, to within this (paper units; rounding only).
 */
export const OPEN_EXACT_MAX = 1e-9;
/**
 * A mouth (`mouth.ts`): each wall is bent along this many rays from each bottom corner, between
 * its flat middle, which keeps this share of the rim, and the side crease.
 */
export const MOUTH_RAYS = 14;
export const MOUTH_FLAT_RIM = 0.1;
/**
 * A shape that stands up and opens a mouth: the paper is upright by this share of the phase, and
 * the walls start to part at this one.
 */
export const MOUTH_STAND_END = 0.5;
export const MOUTH_FROM = 0.45;
/** rotate and place: 700 + 6 * |deg| ms. */
export const ROTATE_BASE_MS = 700;
export const ROTATE_MS_PER_DEG = 6;

// --- Durations and easing ---
/** Backwards plays the same path at 0.85 of the forward duration. */
export const BACKWARD_DURATION_FACTOR = 0.85;
/**
 * Hinge: duration grows with the square root of the moving paper's reach from the crease,
 * HINGE_REF_MS at HINGE_REF_REACH paper units, clamped to HINGE_MIN_MS..HINGE_MAX_MS. Peak speed
 * then grows only with the square root of the reach: small flaps do not crawl and the big first
 * fold does not rush.
 */
export const HINGE_REF_MS = 1400;
export const HINGE_REF_REACH = 0.5;
export const HINGE_REACH_EXPONENT = 0.5;
export const HINGE_MIN_MS = 900;
export const HINGE_MAX_MS = 1900;
export const SOLVED_MS = 2400;
export const PETAL_MS = 3000;
/** The guided outside reverse fold opens its flap flat, rests and closes it: three motions in one. */
export const SOFT_OUTSIDE_MS = 4000;
/** The guided tuck opens the pocket, rolls the flap in and lets the cover down. */
export const SOFT_TUCK_MS = 3600;
/** A shape that opens a mouth, standing up first, or pockets round a center. */
export const MOUTH_MS = 3800;
/**
 * Soft inside fold in a body: how near upright (cosine of the tilt) a tip half eases through the
 * height all its layers pass there, before each goes evenly on to its own.
 */
export const SOFT_TIP_EASE = 0.15;
/**
 * Soft inside fold in a body: a tip facet that meets a staying layer only along an edge, and ends
 * on the other side of it than it lands from, is held this far short of that layer (levels). The
 * hold fades in between the first two phase times and is let go from the third to the end, when
 * the paper lies flat.
 */
export const SOFT_LAND_HOLD_GAP = 0.1;
export const SOFT_LAND_HOLD_FROM = 0.5;
export const SOFT_LAND_HOLD_TO = 0.8;
export const SOFT_LAND_HOLD_END = 0.985;
export const FOLD_UNFOLD_HOLD_MS = 250;
/** The unfold of a foldUnfold runs at 0.8 of the fold's duration. */
export const FOLD_UNFOLD_BACK_FACTOR = 0.8;
/** Overlap of a step's mirrored pair of phases (the crane's kite folds): the second starts
 * when 0.3 of the first is left. */
export const MIRROR_PHASE_OVERLAP = 0.3;

// --- The playhead ---
/** Critically damped spring half-life, ms. */
export const PLAYHEAD_HALF_LIFE_MS = 120;
/** Longest frame the playhead advances by, seconds, so a stalled tab does not leap. */
export const PLAYHEAD_MAX_DT_S = 0.1;
/** Multi-step speed multiplier: min(6, 1 + 0.8 * (|target - p| - 1)). */
export const MULTI_STEP_MAX = 6;
export const MULTI_STEP_SLOPE = 0.8;
/** Reduced motion: hinge and solved run at 0.6 of the duration; camera cross-fades 300 ms. */
export const REDUCED_MOTION_DURATION_FACTOR = 0.6;
export const REDUCED_MOTION_CAMERA_FADE_MS = 300;

// --- Camera ---
export const CAMERA_MARGIN = 0.15;
/**
 * The teaching view's elevation, degrees: low enough that the ground behind the stone is in the
 * frame, high enough that a fold line on the flat sheet still reads.
 */
export const CAMERA_ELEVATION_DEG = 35;
/** The high view's elevation, degrees: "Other angle" looks down from here on the fold's layout. */
export const CAMERA_HIGH_ELEVATION_DEG = 58;
export const CAMERA_AZIMUTH_DEG = -18;
export const CAMERA_FOV_DEG = 35;
export const CAMERA_GLIDE_MS = 1200;
/** Moments of a step's motion sampled to bound the paper for framing. */
export const FRAMING_SAMPLES = 25;
/** Format version of a model's baked framing sets: a reader refuses any other. */
export const FRAMING_FORMAT = 1;
/**
 * A sampled corner this close to the hull of the others is left out of the baked framing sets,
 * meters: under what single precision holds of a corner's place.
 */
export const FRAMING_HULL_TOLERANCE_METERS = 1e-8;
/** After a fold has rested this long the camera may settle onto the resting paper, ms. */
export const REST_GLIDE_DELAY_MS = 450;
/** ...but only when that frame is this much closer than the step's motion frame (distance ratio). */
export const REST_GLIDE_GAIN = 0.88;
/**
 * ...or when it is further back than the motion frame by at least this ratio, which only
 * `REST_ZOOM_MAX` brings about: the fold that follows needs a much wider frame.
 */
export const REST_GLIDE_BACK = 1.02;
/**
 * The resting frame is at most this many times closer than the frame of the fold just played or
 * of the fold that follows, so the camera never pulls far back and far in again around one fold.
 */
export const REST_ZOOM_MAX = 1.8;
/** Passes of the fit's correction from the real camera; its error falls about tenfold a pass. */
export const FIT_PASSES = 10;
/** The fitted camera stays this share of its nearest point's depth in front of that point. */
export const FIT_NEAR_GUARD = 0.05;
export const CAMERA_MIN_ELEVATION_DEG = 8;
export const CAMERA_MAX_ELEVATION_DEG = 88;
export const CAMERA_MIN_DISTANCE_FACTOR = 0.6;
export const CAMERA_MAX_DISTANCE_FACTOR = 2.5;
/** "Reset view" pill appears when the view is off by more than 10 degrees or 15%. */
export const RESET_VIEW_DEG = 10;
export const RESET_VIEW_FRACTION = 0.15;

// --- Openness of the paper at rest (baked per resting state: `motion/openness.ts`) ---
/** Rays start this far off the surface, in layers (less than the gap between touching layers). */
export const OPENNESS_START = 0.4;
/** A layer within this many layers over a face covers it: the gap is too thin for light. */
export const OPENNESS_COVER_LAYERS = 12;
/** A vertex is asked a hair inside its facet, in layers. */
export const OPENNESS_NUDGE = 0.4;
/** Longest ray of the wide set, paper units (12 mm on a 15 cm sheet), and how many rays a side. */
export const OPENNESS_WIDE_REACH = 0.08;
export const OPENNESS_WIDE_RAYS = 32;
/** Passes of neighbor averaging over the wide value. */
export const OPENNESS_SMOOTH = 2;
/**
 * The distance to a covering layer's outline is kept up to this far, paper units. It must exceed
 * the longest edge of the drawn grid (0.03), so every triangle the outline crosses has true
 * distances at its three corners.
 */
export const OPENNESS_EDGE_RANGE = 0.04;
/** The longest edge of the drawn grid, paper units: an outline is looked for this much farther out. */
export const OPENNESS_GRID_EDGE = 0.03;
/** The outline is looked for on this many rings out to the range, in this many directions. */
export const OPENNESS_EDGE_RINGS = 8;
export const OPENNESS_EDGE_DIRECTIONS = 16;
/** Halvings that place the outline between two rings. */
export const OPENNESS_EDGE_REFINE = 6;
/**
 * An outline is tried for straightness this far (radians) to either side of the nearest
 * direction; a straight one is met there within `OPENNESS_EDGE_FIT_REACH` times the nearest
 * distance, and predicts the nearest distance to within the tolerance (a share of it).
 */
export const OPENNESS_EDGE_FIT_ANGLE = Math.PI / 3;
export const OPENNESS_EDGE_FIT_REACH = 3.1;
export const OPENNESS_EDGE_FIT_TOLERANCE = 0.12;
/** What a covered vertex beside a corner of outlines is written as: open by this share of the range. */
export const OPENNESS_EDGE_CORNER_OPEN = 0.1;
/** Most cells along an axis of the grid the rays walk. */
export const OPENNESS_GRID_MAX = 96;
/** Moments inside a step, evenly spaced, at which a cover that holds through the fold is checked. */
export const OPENNESS_HOLD_SAMPLES = 3;
/** Version of the baked openness file: a reader refuses any other. 2 adds the `open` phases' rest tables. */
export const OPENNESS_FORMAT = 2;
/** Version of the baked finished paper: a reader refuses any other. */
export const FINISHED_FORMAT = 2;
/**
 * A reader refuses a finished paper that is stretched on its own mesh by more than this share of a
 * side, and this many meters: four times the most any fold is drawn with (`npm run guard`).
 */
export const FINISHED_STRETCH = 0.025;
export const FINISHED_STRETCH_FROM = 2e-5;
