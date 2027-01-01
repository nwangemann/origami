// The numbers of the pages and of what a visitor watches on them: the words' timing and room, the
// passages, the finish with its petals, the printed papers, the first page and the chooser. The
// state, the interface and the scene all read them, so nothing here imports any of the three.

/** Where the helpers stand (`TUTORIAL.helpers`). */
export type HelpersPlace = 'help' | 'shown';

/** The tutorial screen: the instruction card, the phone bottom sheet and the camera's room for them. */
export const TUTORIAL = {
  /** The card's widest point, px. */
  cardMaxWidthPx: 560,
  /** Card fill opacity over the scene (washi), and the blur behind it, px. */
  cardOpacity: 0.92,
  cardBlurPx: 12,
  /** Gap between the card and the screen edge on desktop and in landscape, px. */
  edgeGapPx: 16,
  /**
   * The card keeps room for this many lines of a step's sentence, so a phone's sheet has one
   * height from step to step and the paper one size.
   */
  wordsLines: 3,
  /**
   * Where the helpers stand: behind the card's "Help" button, which opens them in place, or
   * always in sight above the row of controls. This is the one place that says so.
   */
  helpers: 'help' as HelpersPlace,
  /** A helper's side padding on a phone under 400 px wide, px, so three helpers stand in one row. */
  helperPadNarrowPx: 11,
  /** The widest "Check your paper" is drawn, px: its lines grow with it. */
  paperNowWidthPx: 420,
  /** Once "← Garden" has stepped back from a fold's paper it stays so at least this long, ms. */
  stepBackMinMs: 300,
  /**
   * The finished card has its ways on where Finish stood, and Finish stands where Next did: a
   * press that began before either had been in sight this long, ms, was meant for the one before.
   */
  finishGuardMs: 600,
  /** A click belongs to the last press when that ended less than this before it, ms. */
  pressToClickMs: 500,
  /** Air kept between the paper's frame and the card, px. */
  insetGapPx: 12,
  /** Hit area of a text link or button, px. */
  hitPx: 44,
  /** A phone held sideways (short, wide) places the card as a left column instead of a band. */
  landscapeMaxHeightPx: 500,
  landscapeCardWidthFrac: 0.42,
  /**
   * The most of an upright phone's height that a finished card's words take; longer words scroll
   * there, so the finished model keeps its room on a small screen.
   */
  finishedWordsMaxFrac: 0.4,
  /**
   * What the row of controls asks for in one line in that column, without and with "Help": px, and
   * ems of its words. In a narrower column the main button takes a line of its own.
   */
  rowAsks: { bare: { px: 50, em: 9.2 }, help: { px: 92, em: 11.6 } },
  /** The least width of "Resumed at step 23" in two lines, em: under it "Start over" gives way. */
  noteWordsMinEm: 4.6,
  /** The step's paper and the finished model shown in its place fade into each other, ms. */
  glimpseFadeMs: 400,
  /** A press moves this far, px, before it counts as a drag-scrub instead of a tap. */
  dragThresholdPx: 6,
  /**
   * Under a drag the card's words change once the playhead is this far past a step's edge (a share
   * of a step): less than a finger's tremble undoes, and the paper has moved by under 1%.
   */
  wordsEdge: 0.06,
  /**
   * A swipe on the card (touch or pen) changes the step when it travels at least `swipeMinPx`
   * sideways, or at least `swipeFlickMinPx` at `swipeFlickPxPerMs` or faster (a flick), and its
   * sideways travel is at least `swipeAxisRatio` times its vertical travel.
   */
  swipeMinPx: 48,
  swipeFlickMinPx: 24,
  swipeFlickPxPerMs: 0.5,
  swipeAxisRatio: 1.5,
  /**
   * A new step's words are spoken (the card's polite live region) once the target has held
   * this long, ms, so a run of presses is announced once.
   */
  announceDelayMs: 400,
  /** The spoken line keeps a step's words this long, ms, then is empty until the next step. */
  announceHoldMs: 1500,
} as const;

/**
 * The helpers. Kept out of `src/engine/constants.ts` on purpose: every engine constant
 * is part of the solved-motion cache key, and none of these can change a solve.
 */
export const HELPERS = {
  /** "Watch slowly" plays the step again at this speed (× normal). */
  slowSpeed: 0.5,
  /** The guide band's first-arrival loop: the pause after the first play, ms, then the speed. */
  loopPauseMs: 1200,
  loopSpeed: 0.7,
  /** Next during a step's repeat: the rest of the repeat plays at this speed (× normal). */
  hurrySpeed: 2,
  /** `?rest=1`: the fold a visitor says is made lands at this speed, slow enough to keep its lines. */
  landSpeed: 1.4,
  /** "Other angle" with no authored second view: the high view, turned this far from the step's. */
  altAzimuthDeg: 36,
  /** X-ray: facets the step does not move draw at this opacity, without writing depth. */
  xrayOpacity: 0.3,
} as const;

/**
 * The scene's generated description (`src/ui/describe.ts`): tolerances for naming
 * where a part of the paper is and where it goes. Kept out of `src/engine/constants.ts`: none of
 * these can change a solve.
 */
export const DESCRIBE = {
  /** Two points closer than this fraction of the paper's extent are the same place. */
  pointTol: 0.02,
  /** A facet whose transform changes by more than this moves in the phase. */
  moveTol: 1e-6,
  /** A place within this fraction of the half-extent of the center is "middle" on that axis. */
  centerFrac: 0.2,
  /** The same for a point's tip (a narrow model's points lie close to its center line). */
  pointCenterFrac: 0.05,
  /** A move's side component counts when it is at least this fraction of its length (about 22°). */
  headingFrac: 0.38,
  /** A corner of the outline wider than this, degrees, is named as the end of an edge. */
  bluntDeg: 100,
  /** A collapse whose outline keeps less than this fraction of the area ends "smaller". */
  smallerFrac: 0.6,
} as const;

/** Waiting for the scene, and what is done when a file does not come. */
export const WAIT = {
  /**
   * The line that says the scene is coming shows this long after the page's first words, ms. A
   * desktop shows its scene 1.5 to 1.9 s into a visit, and must never see the line.
   */
  signDelayMs: 2500,
  /** The paper's mesh is built ahead if the scene's code is not in this long after the model, ms. */
  meshAheadMs: 200,
  /** Its fade-in, ms (none with reduced motion). */
  signFadeMs: 600,
  /**
   * A failure's sentence waits until the line has been seen this long, ms. When the scene shows,
   * the line goes at once: fading out over `signOutMs` if it was fully in sight.
   */
  signMinMs: 1200,
  signOutMs: 300,
  /** A line this close to showing counts as seen: it would show before it could be removed, ms. */
  signNearMs: 150,
  /** After this long the line offers to try again; the wait goes on beside it, ms. */
  signLongMs: 20000,
  /** A chunk that fails to load is asked for once more after this long, ms. */
  askAgainMs: 600,
  /** Before "Try again" loads the page, each file that failed is asked for afresh for at most this long, ms. */
  askAfreshMs: 8000,
  /** The files for use without a connection wait for the scene, or this long where none comes, ms. */
  offlineMs: 15000,
  /** Work left for idle time is done after this long at the latest, ms. */
  idleMs: 1000,
  /** Between two pieces of it where the browser cannot tell when it is idle, ms. */
  idleGapMs: 50,
  /** The framing file may take this long; then the paper is posed to find its views, ms. */
  framingMs: 10000,
  /**
   * A model that opens into a shape is held back at most this long for its openness file once its
   * motions are in, ms: the file spares the first pose a fifth to a third of a second on a slow
   * phone, so a longer wait would cost more than it saves.
   */
  riseMs: 250,
} as const;

/**
 * How a device is placed in a tier: the scene starts on the high tier, hidden, and draws
 * `skipFrames` frames (shader compiles, first uploads), then `frames` more. When the median time
 * between those is above `lowAboveMs` the device is not keeping its display's pace and gets the
 * low tier; then the scene is shown, over `showFadeMs`. A scene that has drawn too few frames
 * `maxMs` after the skipped ones gets the low tier; time the page spends hidden is not counted.
 * The choice holds for the page visit; one measured on enough frames is kept on the device and used
 * for `keepDays`, then measured again, so one slow day does not mark a device for good.
 */
export const TIER_PROBE = {
  skipFrames: 10,
  frames: 30,
  lowAboveMs: 20,
  maxMs: 2500,
  keepDays: 7,
  showFadeMs: 200,
} as const;

/**
 * A passage (`src/state/passage.ts`): the resting model opens out to the paper of the step the
 * model's page opens on while the eye makes one move to that step's view.
 */
export const PASSAGE = {
  /** The eye's one move, ms; into a fold, where the paper grows as it opens, `eyeOpenMs`. */
  eyeMs: 1600,
  eyeOpenMs: 1250,
  /** Into a fold the eye's ease runs on its time to this power: under 1 it sets out sooner. */
  eyeLead: 0.65,
  /**
   * The paper's way through all of a model's steps, ms, begun `paperDelayMs` after the eye; a
   * shorter way takes its share, never under `paperLeastMs`. It is flat well before the eye is
   * close, so no flap swings past the lens.
   */
  paperMs: 1300,
  /**
   * An opening paper's last folds, the sheet's largest moves, have the time from `lastFrom` of the
   * way on to themselves (a share, 0 to 1); the folds before them are over by then.
   */
  lastSteps: 2,
  /**
   * To a finished model the paper leads: it is folded by this share of the eye's time, and the
   * eye's ease runs on its time to the power `eyeLag`, over 1, so it comes near last.
   */
  foldedBy: 0.8,
  eyeLag: 1.6,
  /**
   * While a passage runs the eye stands back as far as the paper as drawn needs to lie in the
   * picture with `roomMargin` round it (a share of the picture's shorter side);
   * it sets out for what the folds of the next `roomAheadMs` need through two eases with the time
   * constant `roomLeadMs` each; it
   * stays back for `roomHoldMs`, then comes in with the time constant `roomEaseMs`, and is home within `roomEnd` of its
   * distance. `roomStepMs` is the longest frame the ease counts.
   */
  roomMargin: 0.02,
  roomHoldMs: 250,
  roomAheadMs: 450,
  /** Looks taken at the paper over that time when it opens in one motion. */
  roomLooks: 4,
  roomLeadMs: 80,
  roomEaseMs: 320,
  roomEnd: 0.0005,
  roomStepMs: 100,
  /**
   * Into a fold the eye keeps to the widest view of those last folds when it is further back
   * than the step's own by this factor, and comes in from `eyeInFrom` of the paper's time on.
   */
  widerBy: 1.02,
  eyeInFrom: 0.72,
  lastFrom: 0.42,
  paperLeastMs: 500,
  paperDelayMs: 240,
  /**
   * Over a passage's first `outMs` a frame counts for `outFrameMs` at the most: the page come to
   * is made then, and the eye would jump by the time that took.
   */
  outMs: 100,
  outFrameMs: 20,
  /** A paper turned round on its way comes to a stand within this, ms, as it sets out back. */
  brakeMs: 240,
  /** The longest a paper that is to open in one motion waits for the file that says how, ms. */
  bloomWaitMs: 600,
  /** A paper held off its place (turned in the hand, lifted) is laid down over this, ms, as it opens. */
  settleMs: 360,
  /** A paper's shader outlives it by this, ms, for the paper of the page that comes. */
  shaderKeptMs: 1000,
  /** A second tap or a key: the rest runs this many times faster. */
  hurry: 3.5,
  /** A passage that no view has taken, or that draws no frame (a lost context), ends after this, ms. */
  giveUpMs: 4000,
  /** The words: the list's other rows and its ground go over `wordsOutMs`. */
  wordsOutMs: 220,
  /** The chosen name stays, then goes over `nameOutMs` from `nameOutAtMs`, as the card comes. */
  nameOutAtMs: 640,
  nameOutMs: 260,
  /** The card comes over `cardMs` from `cardAtMs`: the first instruction is read by 1.3 s. */
  cardAtMs: 780,
  cardMs: 440,
  /** How far the card's words rise as they come, px. */
  cardRisePx: 14,
  /** Without a passage (another model, reduced motion, nothing ready): out and in through mist, ms. */
  mistOutMs: 180,
  mistInMs: 320,
} as const;

/**
 * The flourish on a model's last step. Kept out of `src/engine/constants.ts`: none of
 * these can change a solve.
 */
export const FLOURISH = {
  /** The camera's ease to the three-quarter view and the model's rise and settle, ms. */
  durationMs: 2400,
  /**
   * How far the finished model rises before it settles back, meters, where the view has room for
   * it. Where it has less, the model rises only until its top is `liftTopMargin` of the picture's
   * height below the picture's top edge (`flourishHeight`, which looks at `liftSamples` even
   * moments of the camera's ease).
   */
  liftMaxMeters: 0.02,
  liftTopMargin: 0.0075,
  liftSamples: 48,
  /**
   * The finished view, degrees (the step camera's frame, at rest). A model that stands (its height at least
   * `standsFrac` of its reach across the stone) is seen from low down, against the horizon; a flat
   * one, which would be a sliver from there, from three-quarters up. A model's own angles are in
   * its `meta.ts` (`finish`).
   */
  azimuthDeg: -40,
  elevationDeg: 40,
  lowElevationDeg: 14,
  standsFrac: 0.25,
  /** The sun warms toward this color and gains this fraction of its intensity, then returns. */
  sunWarmColor: '#ffe7c7',
  sunWarmGain: 0.12,
  /** The sun takes `sunRiseMs` to warm and is back to normal at `sunMs`, ms. */
  sunRiseMs: 1200,
  sunMs: 4000,
  /** The finished card's content rises this far as it fades in, px, over this long, ms. */
  cardRisePx: 12,
  cardRiseMs: 600,
} as const;

/**
 * The flourish's petals: `count` extra petals drift past beyond the finished model, left to
 * right as the visitor sees it, starting over `staggerS` from `delayS` after the flourish begins
 * (when its camera has arrived), at even times but for up to `stray` of one turn, each living
 * `lifeS`, long enough to leave the view at the right. Their paths are laid out from the camera at
 * that moment, so they cross any model's finished view at any screen size. A petal starts at
 * screen position `fromX` (−1..1 across the view, so off its left edge wherever in the view the
 * model stands) and moves right at `speed` (screen units per second).
 * It flies as far off as it takes to look `lengthPx` CSS pixels long (from, to, turned flat to the
 * eye), the same on every screen and by every model, though never nearer than its share of
 * `beyond` times the model's distance, so it is always behind the model. It stands above the
 * model's skyline, the upper outline of its points as the camera sees them, by its own length and
 * its share of `clear` (from, to, in half view heights), so no petal is ever drawn against the
 * paper; to either side of the model the skyline runs down at `slope` (the drop on screen over
 * the distance across it), rounded over `round` screen units at the top. So a petal rises over the
 * model and comes down past it, out of the top of the view for a while where the model reaches
 * high. It is never lower than `floor` meters above the slab. The skyline is kept in `columns`
 * samples over −`span`..`span` screen units. `curl*` (amplitude across in screen units and in
 * depth as a share of it; share of the clearance up and down; frequency per unit) and `tumble` as
 * the garden's; their size is real, `sizeScale` × the garden's. Both quality tiers draw them all.
 */
export const PETAL_BURST = {
  count: 7,
  lifeS: 6.8,
  staggerS: 8.5,
  stray: 0.5,
  delayS: 2.4,
  fromX: [-1.15, -1.08],
  lengthPx: [22, 35],
  beyond: [1.1, 1.4],
  speed: [0.35, 0.41],
  clear: [0.02, 0.22],
  slope: 0.75,
  round: 0.15,
  floor: 0.008,
  columns: 64,
  span: 1.3,
  curlAmplitude: 0.03,
  curlLift: 0.12,
  curlFrequency: 2.5,
  tumble: [0.3, 0.9],
  fadeInS: 0.6,
  fadeOutS: 0.6,
  sizeScale: 0.45,
  /** A burst asked for longer ago than this, s, is dropped (the garden was not drawn). */
  staleS: 1,
} as const;

/**
 * The petal that stays: after a flourish one petal more comes down and lies on the finished model.
 * Each model's `site.ts` says where (`petal`): x and z on the slab in meters, and the way its tip
 * points, degrees from +z toward +x. Each place is a spot of paper a petal could lie on, near
 * level, wider than the petal, in the sun and whole in the finished view; a model whose paper is
 * all steep there (the cup, the paper hat, the helmet, the fortune teller) has its petal on the
 * stone beside it, in the part of the picture that every screen shows. The petal is laid on the
 * drawn paper itself, `gap` above it, so a place needs no height. A fourth number is this petal's
 * size against the others'. The crane is seen so low that a petal along its wing shows its edge:
 * there the tip points away from the eye, which looks into its hollow, and it is small and on the
 * far wing, clear of the wing's crease, so that the crane is seen first. A model whose place is
 * 'none' gets no petal.
 *
 * It is `size` × a garden petal, a small real one's 10 mm; `hollow` is how far its rim stands off
 * and `tipLift` its tip, meters; `rows` and `columns` are its mesh, `shade` its light turned from
 * the sun and to it. It sets out `delayS` after the flourish begins, among the flourish's own
 * petals, from over the picture's top edge, `drift` of that height to the left and at least
 * `leastFall` meters over its place, and is `fallS` on its way. Where that would take it past the
 * way back's box, `drift` grows by `driftStep`, to `driftMost` at most, until it keeps clear at
 * `driftLooks` moments of its way. `sink` and `steep` (exponents over
 * 1) slow its end and bring it straight down there; it swings `swings` times by `swing` meters at
 * first and turns through `tumbleDeg` about `tumbleAxis`, both to nothing. When the paper moves it
 * is gone in `goS` (eased in by the exponent `goEase`), up by `goUp` and out from the paper by
 * `goAside` meters. Its shadow would run on over the paper as it rises: it closes in the first
 * `shadowGoes` of that.
 */
export const PETAL_REST = {
  size: 0.42,
  gap: 0.0002,
  hollow: 0.0011,
  tipLift: 0.0009,
  rows: 8,
  columns: 6,
  shade: [0.72, 1],
  delayS: 4.6,
  fallS: 5.2,
  drift: 0.25,
  driftMost: 1.5,
  driftStep: 0.05,
  driftLooks: 60,
  leastFall: 0.045,
  sink: 1.5,
  steep: 2,
  swing: 0.006,
  swings: 1.6,
  tumbleDeg: 400,
  tumbleAxis: [0.8, 0.5, 0.2],
  goS: 0.45,
  goEase: 1.15,
  goUp: 0.06,
  goAside: 0.04,
  shadowGoes: 0.25,
} as const;

/**
 * The patterns printed on the paper's colored side (`src/scene/paper/pattern.ts`). Lengths are
 * paper units but where said. Each model's `site.ts` says which it is offered in (`prints`), with
 * the ink's strength while the paper folds and once it is folded: as strong as leaves the creases
 * and the edges of flaps at least nine tenths as clear as on plain paper in every step.
 */
export const PATTERN = {
  /**
   * Per pattern: its units across the sheet, half the width of its line (or a dot's radius) in
   * those units, and the share of the paper it covers.
   */
  shapes: {
    waves: { cells: 20, half: 0.036, mean: 0.21 },
    dots: { cells: 16, half: 0.16, mean: 0.08 },
  },
  /** The gap between a wave's rings, in the pattern's units. */
  waveRing: 1 / 3,
  /** A pixel this large, in the pattern's units, starts to blur it, and this large ends it. */
  blurFrom: 0.12,
  blurTo: 0.3,
  /**
   * Beside a crease, the next fold line, an edge and a flap that lies over it the paper stays bare
   * this far, and the print is whole from the second number on: while the paper folds, and once
   * it is folded.
   */
  bare: [0.014, 0.04],
  bareDone: [0.004, 0.016],
  /** The share of the last step from which the print comes up to its finished strength. */
  doneFrom: 0.5,
  /**
   * The ink at full strength: the paper's color times a gain, plus a lift. Deep on paper of less
   * light than `darkUnder`, pale on the rest: away from the creases, which are pale on dark paper.
   */
  darkUnder: 0.2,
  ink: { deep: [0.72, 0], pale: [1.3, 0.03] },
  /** Seconds the print waits once the scene is shown, then takes to come up, and to go. */
  waitSeconds: 0.9,
  comeSeconds: 0.7,
  goSeconds: 0.25,
} as const;

/**
 * The papers a visitor may fold every model from in place of its own color
 * (`src/state/paperColor.ts`): each a `kami` tone, with what it is called. Every one stands against
 * washi within the range of contrast the published models' own colors span, which
 * `scripts/paper-colors.ts` holds the build to; `kinari` does not and is not offered.
 */
export const PAPER_COLOR = {
  offered: {
    ai: 'Indigo',
    beni: 'Red',
    kin: 'Gold',
    matcha: 'Green',
    momo: 'Pink',
    murasaki: 'Purple',
  },
  /** What a model's own color is called where it is none of those. */
  ownName: "This model's color",
  /**
   * Seconds the color waits once the scene is shown, and then takes to come up on the paper; a
   * change of color takes the second.
   */
  waitSeconds: 0.9,
  comeSeconds: 0.7,
} as const;

/**
 * An upright phone's words and views stand clear of the bottom of the page by the room of this
 * many rows, each at most `MODEL_ROW_PX` high.
 */
const MODEL_ROW_PX = 64;
const LIST_ROWS = 4;

/**
 * The landing sequence (`/`). The crane folds itself at `foldSpeed` × the tutorial's
 * speed (`solvedSpeed` for a step with solved motion), with no previews, while the camera turns
 * `orbitDeg` about the slab; then the flourish eases it to the end view.
 */
export const LANDING = {
  /** The model that folds itself. */
  modelId: 'crane',
  /** The model the chooser opens on until the visitor has had another in sight or begun one. */
  firstModelId: 'crane',
  foldSpeed: 2.6,
  solvedSpeed: 1.6,
  /** The title's fade-in, ms (none with reduced motion). */
  titleFadeMs: 1200,
  /** The scene's fade-in (and fade-out before a replay), ms. */
  sceneFadeMs: 800,
  /**
   * The camera's drift from high over the garden down to the slab, ms, after it has held the
   * first view for `descentHoldMs`: the scene fades in over a still of that view, and nothing
   * moves until it is whole.
   */
  descentMs: 4000,
  descentHoldMs: 800,
  /** Begin fades in this long after the page opens, over `beginFadeMs`, ms. */
  beginDelayMs: 2000,
  beginFadeMs: 800,
  /**
   * The scene starts (fades in, the camera starts its descent) once `warmFrames` frames in a
   * row have come at most `warmGapMs` apart, or `warmMaxMs` after the first frame at the latest,
   * so the page's start-up work is over before anything moves.
   */
  warmFrames: 6,
  warmGapMs: 50,
  warmMaxMs: 4000,
  /** Skipping cross-fades from the view as it was to the finished crane, ms. */
  skipFadeMs: 600,
  /**
   * Where the descent starts: high and wide over the garden, looking at `highTarget`
   * (meters). Angles in degrees, azimuth 0 from the folder's side (+z), as for the step camera.
   */
  highTarget: [-0.5, 0.3, -1.9] as const,
  highAzimuthDeg: -10,
  highElevationDeg: 26,
  highDistance: 8.2,
  /**
   * The high view slides sideways on a narrow screen, by the least that keeps the folding stone
   * this share of the width inside the edges (`highSlidePasses` corrections settle it).
   */
  highEdgeFrac: 0.1,
  /** The stone keeps this far clear of the sheet of words in the high view, px. */
  highStoneClearPx: 44,
  highSlidePasses: 4,
  /**
   * The folding view: every state of the crane fitted with `foldMargin` from these angles; the
   * camera turns `orbitDeg` over the fold (smootherstep over its planned length). Both low views
   * look from 12 degrees, so the horizon lies a sixth of the way down the screen, under the title,
   * and the turn ends before the nearest far rock comes under it.
   */
  foldAzimuthDeg: -26,
  foldElevationDeg: 12,
  foldMargin: 1.2,
  /** Extra space kept above the paper while it folds, as a fraction of the height (the garden). */
  foldSkyFrac: 0.2,
  orbitDeg: 16,
  /** The end view (the flourish eases there): the finished crane, three-quarters on. */
  endAzimuthDeg: -10,
  endElevationDeg: 12,
  endMargin: 2.2,
  /**
   * An upright phone's end view. On a screen narrower than `tallFromAspect` (width / height) the
   * numbers below blend in, in full from `tallFullAspect` down (a small phone's browser leaves 0.68); wider screens keep the numbers
   * above exactly. There the stone is four times as wide as the crane, so a view that keeps the
   * stone whole leaves the crane a quarter of the width: the stone may instead pass each side by
   * `endStoneEdgeTallFrac` of the width (a negative edge), the margin is `endMarginTall`, so the
   * crane spans about half the width, and the view turns to `endAzimuthTallDeg`, which takes the
   * tall rock out of the left edge.
   */
  tallFromAspect: 0.75,
  tallFullAspect: 0.7,
  endMarginTall: 1.2,
  endAzimuthTallDeg: -14,
  endStoneEdgeTallFrac: -0.5,
  /**
   * On a short, wide screen the two bands take half the height and the fits above would leave
   * the paper tiny. There the sky share and the margin give way together, down to `tightMargin`
   * and no sky share, until the paper spans this share of the screen's width: every state of the
   * crane in the folding view, the finished crane in the end view (`givePasses` halvings find
   * it). A screen whose paper is wider than that already keeps the fits as they are.
   */
  foldMinWidthFrac: 0.3,
  endMinWidthFrac: 0.21,
  tightMargin: 0.3,
  givePasses: 12,
  /**
   * The give stops before the folding stone comes within this share of the width of a side of
   * the screen, or the paper, anywhere in its fold, rises into the air kept at the top.
   */
  stoneEdgeFrac: 0.02,
  /**
   * The air kept at the top and the band of the sheet with the words and Begin at the foot, px:
   * the paper is fitted between them.
   */
  insetTopPx: 24,
  insetBottomPx: 152,
  /**
   * In a window narrower than `columnBelowPx` the sheet is one column (the style sheet's
   * `max-width: 559.98px`) and its band is this high, px: its tallest, with the way back into a
   * model left part way.
   */
  columnBelowPx: 560,
  insetBottomColumnPx: 256,
  /** On an upright phone the end view keeps this much at the top, px. */
  insetTopTallPx: 88,
  /**
   * On an upright phone (`tallFullAspect`) the end view keeps the crane this far above the foot of
   * the page, px: the room of a heading and `LIST_ROWS` rows above Begin's band.
   */
  insetBottomTallPx: 139 + LIST_ROWS * MODEL_ROW_PX,
  /** Begin's least width, and the most a row of the room under an upright phone's words takes, px. */
  beginMinPx: 192,
  modelRowPx: MODEL_ROW_PX,
} as const;

/**
 * An upright phone's first page, a hanging scroll: the eye is low and the weeping cherry hangs
 * behind the stone, so the frame stacks sky, blossom, hills, the crane on its stone, and sand; the
 * name, its line and the choices stand on the quiet sand at the bottom. These views take the place
 * of `LANDING`'s by `tallShare` of the screen's shape: in full from `LANDING.tallFullAspect` down,
 * not at all from `LANDING.tallFromAspect` up. Angles in degrees, lengths in meters; a fitted
 * view keeps `top` and `bottom` (shares of the height) and `bottomPx` free round what it fits.
 */
export const SCROLL = {
  /** The first second: the whole cherry over the sand. */
  high: { target: [2.46, 0.72, -3.51] as const, azimuthDeg: -20, elevationDeg: 3, distance: 6 },
  /**
   * On the way down the stone climbs beside the screen, unseen, over this first share of the
   * descent's time, and crosses in from the left edge over the rest from the second.
   */
  descentUpBy: 0.5,
  descentAcrossFrom: 0.2,
  /** The folding view, fitted to the stone: high enough that the first folds read. */
  fold: { azimuthDeg: -8, elevationDeg: 30, margin: 0.1, top: 0.24, bottom: 0.34, bottomPx: 0 },
  /**
   * Where the folding view has sunk to when the fold ends, fitted to the finished crane as the end
   * view is, from a little farther; and the shares of the fold's length between which it sinks
   * and turns.
   */
  sunk: {
    azimuthDeg: -20.5,
    elevationDeg: 9,
    margin: 1.2,
    top: 0.22,
    bottom: 0.17,
    bottomPx: 138,
    right: 0.14,
  },
  sinkFrom: 0.25,
  sinkTo: 0.62,
  /** The end view, fitted to the finished crane, `right` of the width kept free beside it. */
  end: {
    azimuthDeg: -20.5,
    elevationDeg: 6,
    margin: 0.72,
    top: 0.22,
    bottom: 0.17,
    bottomPx: 138,
    right: 0.14,
  },
  /**
   * The words stand this high over the bottom edge without the list's rows, px (the style sheet's
   * column of name, line and link; `scrollListPx` is the rows). The first view is composed for a screen that leaves `highFreeShare` of its
   * height above them; on a shorter one the camera steps back, and it sinks by the least
   * that lifts the rock before the cherry clear of the name. The low views are lifted until the stone's
   * foot stands `stoneClearPx` above the name. The list's rows are added to it, so one more model
   * (`LIST_ROWS`) lifts the words and the views together.
   */
  wordsPx: 160,
  highFreeShare: 0.7,
  /** The rock that lies before the cherry in the first view (an index into `ROCKS`), and the air under it, px. */
  highRock: 1,
  highRockClearPx: 16,
  stoneClearPx: 14,
  /**
   * The views keep the eye this far above the sand, meters, the first one farther since the way
   * down from it dips a little: on a short screen they tilt down for it, by at most
   * `eyeTiltMaxDeg`, found in `eyeTiltPasses` halvings.
   */
  eyeMinHeight: 0.03,
  highEyeMinHeight: 0.1,
  eyeTiltMaxDeg: 20,
  eyeTiltPasses: 16,
  /** The words' column is at most this wide, px (an upright tablet). */
  columnPx: 480,
  /** Models whose rows the list has room for. */
  listRows: LIST_ROWS,
  /**
   * The rows are as high as elsewhere (`LANDING.modelRowPx`) wherever all of them take no more
   * than this share of the page's height, which leaves the crane its stone and the sand; on a
   * shorter page they are lower, down to `rowMinPx`.
   */
  listFrac: 0.304,
  rowMinPx: 48,
  /** The air between a block of words and the next, px. */
  blockGapPx: 12,
  /**
   * The sand under the words is veiled toward the bottom, so the raked lines do not run through
   * the letters: this high from the bottom edge, px, and this much washi at its foot.
   */
  mistPx: 340,
  mistShare: 0.6,
} as const;

/** How high the scroll's list is on a page `h` px high (`--scroll-row` in cssVars.ts is one row). */
export const scrollListPx = (h: number): number =>
  SCROLL.listRows *
  Math.min(LANDING.modelRowPx, Math.max(SCROLL.rowMinPx, (SCROLL.listFrac * h) / SCROLL.listRows));

/**
 * The name in the sand: 折り紙 in Shippori Mincho, pressed flat into the raked ground, with the
 * rake led round its outline as round a rock. The word is a baked picture of the distance to its
 * outline (`src/design/marks/kanji.png`, written by `npm run mark:bake`): `emPx` texels to
 * an em, the picture's scale reaching `rangeEm` of an em to each side of the outline. It is set in
 * the bold weight, because a stroke narrower than the rake's period cannot be raked round.
 */
export const MARK = {
  /** The picture's size in texels. */
  size: [127, 331],
  emPx: 96,
  rangeEm: 0.16,
  /** Where the word's middle lies (x, z), and an em's size, meters. */
  at: [-2.7, -2.5],
  em: 0.95,
  /** Turned so that its column stands upright in the landing's first view, degrees. */
  yawDeg: 3,
  /** Drawn this much longer in depth, since that view sees the ground foreshortened. */
  stretch: 1.45,
  /**
   * On a screen less wide than `narrowBelow` (width / height) that place leaves the picture, and
   * the word lies smaller in the open sand left of the rocks. Its rings, its edge and the reach of
   * its clear air shrink with it, as if raked with a finer rake.
   */
  narrowBelow: 1.2,
  narrow: { at: [-1.95, -3.5], em: 0.55, yawDeg: -2, stretch: 1.4 },
  /**
   * The crane at rest is seen from low over the stone, where the first view's place is out of the
   * picture. There the word lies in the sand beside the stone, on the left: its column points at
   * the eye, so it stands upright on the screen, and it is drawn longer the farther it lies from
   * the eye, and wider by the power `widen` of that distance, so that no character is lost to the
   * low view. Shares of the screen: the column's top; the lowest its foot may come, which rises in
   * steps of `footStep` until the word is `clear` of the stone, and no word at all where it would
   * be less than `leastHeight` high; the air at its left. `width` is a share of its height.
   */
  rest: {
    top: 0.295,
    foot: 0.77,
    footStep: 0.01,
    clear: 0.012,
    leastHeight: 0.16,
    left: 0.03,
    width: 0.34,
    widen: 0.6,
    /** The rake and the edge are those of a word with an em of this size, meters. */
    rakedEm: 0.65,
    rings: 3,
    /** Raked sand is all round it there: the edge is steeper and the bed darker. */
    slope: 0.8,
    tone: 0.07,
    /**
     * The first character lies deep in the mist, the deeper the farther the eye stands off (a tablet
     * held upright): more of it lifts than in the first view.
     */
    mistLift: 0.78,
    /** It comes over this long once the crane rests, ms: there from the start with reduced motion. */
    arriveMs: 1600,
  },
  /** A word that no view wants any more is raked over in this time, ms. */
  leaveMs: 500,
  /** Screens wider than this (width / height) have open sand for the word (`LANDING.tallFullAspect`). */
  sandAbove: 0.7,
  /** The rings raked round the outline, the bed's sloped edge, meters, and the edge's slope. */
  rings: 4,
  bevel: 0.03,
  slope: 0.55,
  /** The pressed bed is this much darker. */
  tone: 0.035,
  /**
   * The ground's mist lifts by `mistLift` over the strokes, so that their bed and rings show, and
   * returns over `mistReach` past the outline, meters (within the picture's range, `rangeEm`).
   */
  mistLift: 0.5,
  mistReach: 0.14,
  /** A picture that arrives after the scene has started fades in over this long, ms. */
  fadeMs: 400,
  /** The heading and its scale stand on this much washi, soft at its edge. */
  headingMist: 0.7,
  /**
   * An upright phone's first view shows no sand: there the name is an inscription in ink in the
   * sky's open corner, as on a hanging scroll (`marks/kanji-ink.png`, the regular weight). Its
   * place from the top and the left, and its height, as shares of the screen; its ink's opacity.
   * It leaves over `inkLeaveMs` once the camera starts down, since the paper folds where it
   * stands, and comes back as the crane rests under it.
   */
  inkTopVh: 3.5,
  inkLeftVw: 7,
  inkHeightVh: 16,
  /**
   * On a short screen the ink is no higher than the sky over the resting crane's head: this share
   * of the height, vh, less this many px, since the words under the crane keep theirs. Under 640 px
   * no room is left and there is no ink (src/index.css).
   */
  inkRoom: [56.5, 301],
  inkOpacity: 0.86,
  inkLeaveMs: 1200,
  /** The ink picture's width over its height. */
  inkAspect: 128 / 400,
} as const;

/**
 * The chooser: a finished model on the stone that a visitor picks up and turns (docs/motion.md,
 * "The chooser"). Its camera rests on the model's finished view and never orbits; the paper turns.
 */
export const CHOOSER = {
  /** The longest a way into the fold waits for a paper in the hand to be put down, ms. */
  /** Degrees of turn a CSS pixel of drag, and a press of an arrow key. */
  dragDeg: 0.4,
  keyDeg: 15,
  /** What is drawn follows the hand with this time constant, ms. */
  followMs: 70,
  /**
   * Picked up, the paper is held at one height: at least this far over the stone, meters, and so
   * high that in every turn its lowest point is this far off it. A paper on its way to or from the
   * hand's place is carried at the first.
   */
  liftMeters: 0.03,
  clearMeters: 0.012,
  /** It rises and sinks with these time constants, ms. */
  liftUpMs: 140,
  liftDownMs: 250,
  /** Under a mouse that is not pressed the paper stirs this far off the stone, meters. */
  hoverMeters: 0.006,
  /**
   * Let go while it turns, the paper keeps a little of its turn: at most this many degrees a
   * millisecond, dying away with this time constant, ms.
   */
  glideMax: 0.5,
  glideMs: 260,
  /** Let go, the paper waits this long, then eases back to rest with this time constant, ms. */
  restAfterMs: 2600,
  restMs: 500,
  /**
   * The eye stands as far off as this share of the ball the paper turns in needs to stay inside the
   * free part of the picture, with `fitMargin` of it as air, and never so near that the paper at
   * rest has less air than in other views. Under 1 the model is larger, and its longest tips pass
   * the edge in some turns. The ball is found in `ballSteps` steps and fitted by `ballPoints`
   * points on it.
   */
  fitShare: 0.85,
  fitMargin: 0.02,
  ballSteps: 400,
  ballPoints: 400,
  /**
   * A change of model: the paper in the hand is carried off to one side as the next is brought
   * from the other, and the eye travels between their views. The move is a spring without
   * overshoot of this length, ms (it is all but there after one and a half of it). The papers'
   * places lie this many widths of the picture apart, so they are never over each other, and a
   * paper is carried at the full lift from this share of the way.
   */
  swapMs: 420,
  swapGap: 1.05,
  swapLiftBy: 0.3,
  /** A paper this far along the row from the eye, in places, is out of the picture. */
  swapGoneAt: 0.9,
  /**
   * Within this share of a place of where it is going the eye keeps at least this pace, places a
   * millisecond, and so arrives: a spring alone never does.
   */
  swapEndAt: 0.02,
  swapEndPace: 0.00015,
  /** With reduced motion the paper fades to the stone alone and the next fades in, each this long, ms. */
  swapFadeMs: 260,
  /**
   * Between two views whose heights differ by this many degrees or more the move takes
   * `swapUnlikeMs`, between like views `swapMs`, and in between in proportion.
   */
  swapUnlikeDeg: 40,
  swapUnlikeMs: 700,
  /**
   * Held off the stone, the stone covers nothing: no face keeps less than this openness, and a
   * face turned from the sun takes this share of the garden's bounce from all round.
   */
  /** The held light follows the paper's height with this time constant (there in about 200 ms),
   * and ends within this of it. */
  heldMs: 65,
  /** A long frame moves the light no further than one of this length would: no step shows. */
  heldStepMs: 20,
  heldEndMeters: 0.00002,
  heldOpen: 0.6,
  heldFill: 0.9,
  /**
   * While paper is in the hand the sun's shadow map sees this much higher, meters: a model stood
   * on edge reaches above what the map is fitted to.
   */
  shadowRiseMeters: 0.09,
  /**
   * The screens whose menu is a list beside the model: a mouse, and room for both. Every other
   * screen has the strip. The room is asked in px and again in rem (the same at the usual size):
   * the list and the words take more of it where the visitor's text is large, and no less where it
   * is small. src/index.css asks the same where a fold's card comes.
   */
  listMedia:
    '(hover: hover) and (pointer: fine) and (width >= 900px) and (height >= 500px) and (width >= 56.25rem) and (height >= 31.25rem)',
  /** In the list, a model a mouse has rested on this long is put on the stone, ms. */
  lookAfterMs: 110,
  /**
   * The address names the model in sight once no other has been chosen for this long, ms. WebKit
   * throws at the hundredth address written in ten seconds, which a held key reaches.
   */
  addressAfterMs: 250,
  /** Letters typed within this long of each other find one name, ms. */
  findMs: 800,
  /** The strip shows this many neighbors on each side of the model on the stone. */
  stripEachSide: 2,
  /** The sheet marks the kind whose names stand at this share of its height from the top. */
  kindLineShare: 1 / 3,
  /**
   * A stroke on the model is a swipe to its neighbor when it takes at most this long, ms, goes at
   * least this far sideways, px, and this many times as far sideways as up or down. Any other
   * turns the paper.
   */
  flickMs: 300,
  flickPx: 56,
  flickSlope: 2,
  /**
   * "About this model": the sheet opens with its words, or without them once they have been this
   * long on their way, ms.
   */
  aboutWaitMs: 400,
  /** The sheet is at most this share of the window's height, and at a phone's side this of its width. */
  aboutHeightShare: 0.84,
  aboutSideShare: 0.52,
  /** The sheet of all the models is pulled shut by a drag this far on its handle, back the way it came, px. */
  sheetPullPx: 40,
} as const;

/**
 * The sample card in a finished model that holds one (`src/state/card.ts`): the empty model is
 * seen for `restMs` first, then the card fades in, and out again when it is taken out or the
 * paper moves, ms. Past `movedSteps` of a step the paper has left its place, and the card is gone.
 */
export const SAMPLE_CARD = {
  restMs: 1200,
  comesMs: 700,
  goesMs: 160,
  movedSteps: 0.05,
} as const;

/** The words of its control on the finished card, and what a screen reader hears of it. */
export const CARD_WORDS = {
  putIn: 'Put a card in',
  takeOut: 'Take the card out',
  held: 'A small card with a sun, hills and a paper crane lies in its four corners.',
} as const;

/** The garden's sound: its control, on every page of the garden. What is heard is `src/sound`. */
export const SOUND_WORDS = {
  way: 'Sound',
} as const;

/** Which folds are told as they land (`src/state/settling.ts`). */
export const SETTLE = {
  /** The paper looks folded this long before its time is over, seconds. */
  leadSeconds: 0.1,
  /** A run through several steps, at more than this multiple of their own speed, is silent. */
  fastest: 1.5,
  /** Paper that is this many steps from where it was a frame ago was put there, not folded. */
  jump: 0.5,
} as const;

/** The words of "About this model"; the text itself is each model's `about.md`. */
export const ABOUT = {
  /** The way in, and what a screen reader calls it. */
  way: 'About',
  wayInFull: 'About this model',
  close: 'Close',
  waiting: 'The words are on their way…',
} as const;

/** The words of a model's crease pattern. */
export const CREASE_WORDS = {
  /** The way in, at the end of "About". */
  way: 'See the crease pattern',
  title: 'Crease pattern',
  /** What the drawing shows. */
  seen: 'The whole sheet, unfolded, seen from the colored side.',
  /** The drawing, to a screen reader. */
  drawing: (name: string): string => `The crease pattern of the ${name}`,
  download: 'Download .fold',
} as const;

/** A model that folds itself, step after step (`src/ui/Watch.tsx`). */
export const WATCH = {
  /** How long the paper lies still between two folds, ms. */
  restMs: 1600,
  /** Reduced motion: how long each step's still stands, ms. */
  stillMs: 3000,
} as const;

/** Its words. */
export const WATCH_WORDS = {
  /** The way in, at the end of "About". */
  way: 'Watch it fold',
  stop: 'Stop',
  /** The same control once the model is finished. */
  done: 'Done',
  /** Holds the paper once the fold in play has ended, and the same control while it is held. */
  pause: 'Pause',
  goOn: 'Go on',
} as const;

/** The words of "Check your paper", the drawing of the paper as a step leaves it. */
export const PAPER_NOW = {
  way: 'Check your paper',
  /** The way in where the row of helpers is full on a phone held sideways. */
  wayShort: 'Your paper',
  title: (step: number): string => `After step ${step}`,
  /** What the drawing shows. */
  seen: 'Seen from above. Any thin line is a crease made so far.',
  close: 'Close',
} as const;

/** The words of the page that makes a square from printer paper (`src/print/SquarePage.tsx`). */
export const SQUARE_WORDS = {
  /** The way in from a first step's Help. */
  way: 'Make a square',
  title: 'Make a square',
  about: 'No origami paper? Start from Letter, A4 or any sheet longer than it is wide.',
  sizes: 'Letter gives a square 8.5 inches (21.6 cm) wide, A4 one of 21 cm (8.3 inches).',
  /** One for each drawing, in order. */
  steps: [
    'Fold the top right corner down to the left edge, so that the top edge lies along it.',
    'Fold the strip below the flap up over the flap’s lower edge. Crease it well, then unfold.',
    'Cut along that crease, or tear along it slowly with the sheet held flat.',
    'Open the flap. Your square is ready, with one crease from corner to corner.',
  ],
  back: 'Back',
  garden: 'To the garden',
} as const;

/** The words of a model's printed page (`src/print`); a step's own words are the model's. */
export const PRINT_WORDS = {
  /** The way in beside a model's name, and what a screen reader calls it. */
  way: 'Print',
  wayInFull: 'Print the steps',
  /** The page's two controls, which no paper shows. */
  print: 'Print this page',
  back: 'Fold it on screen',
  /** The way to the sheets for a class, and from them back to the steps alone; no paper shows them. */
  forClass: 'For a class: add the crease pattern and room for a name',
  alone: 'Print the steps alone',
  /** Before the line a name is written on. */
  name: 'Name',
  /** The side that faces up before the first step. */
  colored: 'Start with the colored side up.',
  white: 'Start with the white side up.',
  /** What the marks mean, in the order they are drawn. */
  valley: 'Fold toward you',
  mountain: 'Fold away, behind',
  unfold: 'Fold and unfold',
  turn: 'Turn the paper over',
  rotate: 'Turn the paper around',
  push: 'Push in',
  open: 'Open a layer here',
  pair: 'Front and back',
  /** Under the last picture: "The finished crane." */
  finished: (name: string): string => `The finished ${name}.`,
  /** The page's last line, before the address of the model's page. */
  from: 'Watch each fold move at',
} as const;

/**
 * The site's mark where a page draws it (src/ui/Mark.tsx): the crane over its whole crease
 * pattern. Its lines thin with its size only down to these weights, px, so that the creases stay
 * in sight on the smallest mark a page shows, `leastPx` a side. Under that a mark is a browser's
 * tab icon alone, which has its own cut (scripts/mark.ts).
 */
export const SITE_MARK = {
  creaseHeldPx: 0.6,
  edgeHeldPx: 1,
  leastPx: 40,
  /**
   * Beside the name on the first page, px: on its sheet of words, on that sheet where the screen
   * is too narrow for the full size, over the name where the sheet is one column, and beside the
   * name and its scale on an upright phone, where its sheet is as high as the two.
   */
  landing: { sheetPx: 88, narrowPx: 64, columnPx: 56, scrollPx: 62 },
} as const;

/**
 * The keepsake on the finished card (src/ui/Keepsake.tsx): the model's sheet unfolded, with every
 * crease. The longer side of the sheet, px, where the card has room beside its words and where it
 * stands in a line under them; its lines' weights, px, whatever its size; the units of its
 * drawing's grid to that side; and the line that says what it is.
 */
export const KEEPSAKE = {
  sidePx: 96,
  linePx: 48,
  edgePx: 1,
  creasePx: 0.75,
  grid: 100,
  words: 'Your sheet, as you folded it.',
} as const;

/**
 * The lockup: the mark with the site's name, side by side or the name under the mark. Each size
 * is the mark's side, px, and the step of the type scale the name is set in: about a third of the
 * side beside the mark, about a fifth under it, and never less than a label. It is balanced by the
 * ink, not by the boxes: one length, `roomShare` of the side of the mark's sheet, lies between
 * the sheet and the name's letters and is kept clear around both, measured from the sheet's edge
 * and from the letters themselves (`type.nameInkEm`).
 */
export const LOCKUP = {
  beside: {
    small: { markPx: 40, name: 'label' },
    medium: { markPx: 64, name: 'lead' },
    large: { markPx: 88, name: 'title' },
  },
  stacked: {
    small: { markPx: 64, name: 'text' },
    medium: { markPx: 96, name: 'lead' },
    large: { markPx: 160, name: 'title' },
  },
  roomShare: 0.4,
} as const;
export type LockupSize = keyof typeof LOCKUP.beside;

/**
 * The lockup on a link's picture (`npm run shots -- --set=preview`): on a washi sheet of its own
 * in the lower left corner, `insetPx` from the picture's edges. The picture is 1200 px wide and a
 * chat shows it at about half that or less, so the lockup is drawn `zoom` times its size. The sheet's
 * margin is the lockup's own clear room.
 */
export const PREVIEW_CORNER = { size: 'large', zoom: 1.25, insetPx: 32 } as const;

/**
 * The saved picture's margin (src/ui/pictureMargin.ts): a strip of washi under the scene with the
 * model's unfolded sheet and its name. Each is a share of the picture's shorter side: the sheet's
 * longer side, the name's size, the room beside and above the sheet, the gap between the sheet
 * and the name, and the weights of the sheet's edge and of a crease (never under one pixel).
 */
export const SAVED_MARGIN = {
  sheetShare: 0.09,
  titleShare: 0.04,
  padShare: { x: 0.035, y: 0.025 },
  gapShare: 0.035,
  edgeShare: 0.0016,
  creaseShare: 0.0012,
} as const;

/**
 * The crease lattice: a ground for a page that has no scene. It is the crane's own crease pattern
 * as far as the step `upToStep` has folded it (the bird base), on a sheet `sheetPx` wide, laid
 * sheet beside mirrored sheet so that every line runs on across the joins, in hairlines of
 * `stoneLight` at `inkShare`. `npm run mark` draws it (src/design/marks/lattice.svg). Never beside
 * a drawing of a fold, where one of its lines could be taken for a crease.
 */
export const LATTICE = { sheetPx: 160, upToStep: 8, inkShare: 0.6 } as const;
