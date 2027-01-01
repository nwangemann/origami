// Design tokens: the palette and the type.

/** Palette. */
export const palette = {
  washi: '#F5F1E8', // page ground, paper back, cards
  sumi: '#2B2A27', // text, crease ink
  stone: '#7D7A73', // icons, rules, finished step dots
  stoneInk: '#65625C', // secondary text: 5.4 : 1 on washi
  stoneLight: '#B8B3A8', // hairlines, inactive dots
  moss: '#6F7D56', // the moss in the garden
  sakura: '#EBC1C6', // petals, blossom; never for UI
  shu: '#B5523B', // fold preview line, focus rings, current step dot. Nothing else.
  skyTop: '#E9E4DA', // sky gradient top
  skyHorizon: '#D8D2C6', // sky gradient horizon
  ai: '#34506E', // default kami front (the crane)
} as const;

/**
 * Indigo, one family: the paper's own `ai` and three tones beside it, as light falls on a folded
 * sheet. They part the panels of the crane in the site's mark (scripts/mark.ts). Each reads on
 * washi (4.5 : 1 or more) and none on sumi, so indigo never lies on a sumi ground. Indigo is not
 * the accent: it says "paper, folded", and `shu` keeps the fold.
 */
export const indigo = {
  light: '#4A6A90', // the lit panel
  mid: '#3D5C80', // the panel in half light
  ai: palette.ai, // the paper itself
  deep: '#27405A', // the panel in shade
} as const;
export type IndigoTone = keyof typeof indigo;

/**
 * The stone as the teaching view draws it in the garden's light: the ground of a model's page
 * that opens part way through, until its scene shows.
 */
export const ground = { stone: '#8A8883' } as const;

/** The short list of kami tones a model may choose as `colorFront`. */
export const kami = {
  ai: '#34506E', // indigo
  beni: '#9E3B2F', // red
  kin: '#C8A24A', // gold
  matcha: '#5E7F6A',
  kinari: '#E3D9C6', // natural
  momo: '#C97C8B', // pink
  murasaki: '#6E5A8E', // purple
} as const;

/** The one typeface (Shippori Mincho, OFL, weight 400). */
export const type = {
  /** The stand-ins are in fallback.css: they hold the words' places until the font arrives. */
  family: "'Shippori Mincho', 'Shippori Fallback', 'Shippori Fallback Times', serif",
  /**
   * The one scale, size over line height, px. Order comes from size and tone, never from weight:
   * a label (spaced capitals, the second ink), text and every control, the sentence of a step,
   * and a title. The site's name on the landing is text, in capitals set wide (`nameTrackEm`).
   */
  scale: {
    label: { px: 13, lead: 16 },
    text: { px: 16, lead: 24 },
    lead: { px: 20, lead: 28 },
    title: { px: 28, lead: 36 },
  },
  /** The default font size the scale is drawn at, px: a visitor's larger or smaller one scales it. */
  rootPx: 16,
  /**
   * How far a larger default font size may grow the type, as a share of the scale. A screen with
   * room follows it to 24 px. A phone held upright, or a window under `growShortHeightPx` high,
   * follows it to 20 px; a phone that is also under that height, and any screen no higher than a
   * phone held sideways, to 18 px: beyond these the words would take the paper's stage.
   */
  growCap: { wide: 1.5, phone: 1.25, short: 1.125, shortest: 1 },
  growShortHeightPx: 700,
  /** Under this height a sideways card has room for the usual size alone: nothing grows. */
  growShortestHeightPx: 340,
  /** Letter spacing, em: a label's capitals, the one filled button's word, the site's name. */
  labelTrackEm: 0.08,
  mainTrackEm: 0.04,
  titleTrackEm: 0.02,
  /** The site's name on the landing: set small, in capitals, this wide. */
  nameTrackEm: 0.56,
  narrowBreakpointPx: 600,
  instructionMaxCh: 38,
  /** The width of 0 in Shippori Mincho, em: CSS's `ch`, the same before the font has arrived. */
  zeroWidthEm: 0.52,
  /**
   * The ink of the site's name in Shippori Mincho's capitals, em of its size: how high a
   * flat-topped capital stands on the baseline, and the blank beside the first letter (O) and
   * beside the last (I, before its spacing). The lockup makes the name's box of these, so what it
   * spaces and centers is the letters themselves.
   */
  nameInkEm: { capitals: 0.7275, left: 0.0575, right: 0.0555 },
  /**
   * Text that lies on the scene (the title) keeps a washi glow behind it, so it reads over a dark
   * rock or the hedge: one shadow per blur radius, px, tight ones first.
   */
  glowBlurPx: [1, 3, 6, 14],
} as const;

/** The one spacing scale, px. Every gap, padding and margin of the interface is one of these. */
export const space = { s1: 4, s2: 8, s3: 12, s4: 16, s5: 24, s6: 32, s7: 48 } as const;

/**
 * The interface's motion: a press, a change of words, a part that arrives, ms, on one curve with
 * no overshoot. A pressed control shrinks to `pressScale`; the slider's knob grows to `knobScale`
 * under a finger. The pressed look stays `pressHoldMs` at least, so the quickest tap is seen.
 */
export const motion = {
  pressMs: 100,
  pressHoldMs: 140,
  changeMs: 160,
  arriveMs: 240,
  ease: 'cubic-bezier(0.25, 0.46, 0.45, 0.94)',
  pressScale: 0.97,
  knobScale: 1.4,
} as const;

/**
 * The interface's shapes, px. A surface is a sheet of washi over the scene; a control is a full
 * pill on a soft ground (`softShare` of `stoneLight`, `softPressedShare` when pressed, on or
 * hovered); a view's one main button is taller and filled.
 */
export const shape = {
  surfaceRadiusPx: 16,
  mainPx: 48,
  /** The steps line and its knob. */
  linePx: 4,
  knobPx: 20,
  /** Every drawn sign's stroke, a hairline between rows, and the focus ring with its gap. */
  strokePx: 1.6,
  /** How far a sign's sharp corner may reach, in stroke widths, before it is cut flat. */
  signMiter: 6,
  hairPx: 1,
  ringPx: 2,
  softShare: 0.28,
  softPressedShare: 0.6,
  /** The pale mist behind the site's name where it lies over the hedge: this share of washi. */
  mistShare: 0.5,
  /** A main button that cannot be pressed keeps this much of its ink. */
  disabledOpacity: 0.35,
  /** The way back while a fold's paper passes under it: no ground, and this much of its ink. */
  stepBackOpacity: 0.45,
} as const;
