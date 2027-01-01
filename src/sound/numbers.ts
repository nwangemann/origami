// The garden's sound in numbers: how loud each part is, how long it takes to come and go, and what
// each is made of. Levels are gains on the parts' own signals; hertz and seconds are named so.

/** How the whole comes and goes. */
export const FADE = {
  /** After the control is pressed, and when the page is seen again, seconds. */
  inSeconds: 3,
  outSeconds: 1.2,
  /** When the page is hidden, seconds: short, since a hidden page is soon held still. */
  hiddenSeconds: 0.3,
} as const;

/** What is made once and played round: noise and water, at a rate that keeps all they hold. */
export const MADE = {
  sampleRate: 24_000,
  /** The seconds over which the end of a piece passes into its beginning, so no seam is heard. */
  joinSeconds: 2,
  /** So much is worked out before the browser may draw again: samples of noise, and bubbles. */
  sliceSamples: 60_000,
  sliceBubbles: 60,
} as const;

/** One slow swell: how much of the level it moves, and once in how many seconds. */
type Swell = readonly [share: number, seconds: number];

/**
 * The air: two pieces of soft noise, one for each ear. Their lengths share no measure, and nor do
 * the swells, so what is heard together does not come again within hours.
 */
export const AIR = {
  level: 0.019,
  pieces: [
    { seconds: 19.3, pan: -0.5 },
    { seconds: 23.9, pan: 0.5 },
  ],
  highpassHz: 110,
  lowpassHz: 620,
  swells: [
    [0.22, 41.3],
    [0.16, 26.9],
    [0.1, 17.7],
  ] as readonly Swell[],
} as const;

/** The leaves: the same noise, thin and high, that is hardly there but when the air moves. */
export const LEAVES = {
  level: 0.0036,
  centerHz: 2900,
  width: 0.6,
  swells: [
    [0.5, 41.3],
    [0.28, 15.1],
    [0.18, 9.7],
  ] as readonly Swell[],
} as const;

/** Far water: many small bubbles, each a short tone that rises a little as it dies. */
export const WATER = {
  level: 0.0066,
  pieces: [
    { seconds: 17.1, pan: -0.15 },
    { seconds: 22.3, pan: 0.5 },
  ],
  perSecond: 110,
  lowHz: 420,
  highHz: 1700,
  /** How much a bubble's tone rises over its life. */
  rise: 0.12,
  /** A low bubble lasts longer than a high one: these are the ends of the range, seconds. */
  longSeconds: 0.05,
  shortSeconds: 0.012,
  /** The distance: what is above this is lost on the way. */
  lowpassHz: 1500,
} as const;

/** Now and then a drop falls into a buried jar and rings, as one does beside a garden's basin. */
export const DROP = {
  level: 0.026,
  /** The pause between two is any length in this range, so no beat forms, seconds. */
  leastSeconds: 11,
  mostSeconds: 34,
  tonesHz: [523, 587, 698, 784, 880],
  /** Each part of the ring: its pitch as a multiple of the tone, its share, how fast it dies. */
  parts: [
    { times: 1, share: 1, seconds: 0.55 },
    { times: 1.504, share: 0.28, seconds: 0.3 },
    { times: 2.63, share: 0.1, seconds: 0.12 },
  ],
  attackSeconds: 0.007,
  /** The ring is over after this many times its slowest part's own time. */
  lasts: 7,
  /** How far to either side a drop may fall. */
  spread: 0.5,
} as const;

/** Paper pressed down as a fold lands: a brush of the hand, fine crackle and a low pat. */
export const PAPER = {
  /** The highest peak of one, as a gain. */
  level: 0.09,
  sampleRate: 44_100,
  seconds: 0.42,
  /** How many are made; the same one never plays twice running. */
  kinds: 5,
  /** Each is played this much faster or slower at most. */
  detune: 0.09,
  /** Each is this much softer at most. */
  softer: 0.35,
  brush: { share: 1, lowHz: 700, highHz: 4200, riseSeconds: 0.045, fallSeconds: 0.075 },
  crackle: { share: 0.9, perSecond: 260, grainSeconds: 0.0012 },
  pat: { share: 1.5, highHz: 210, atSeconds: 0.07, widthSeconds: 0.028 },
  /** Folds that land closer together than this sound as one, seconds. */
  gapSeconds: 0.4,
} as const;
