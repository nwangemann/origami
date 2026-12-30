// The printed page's numbers: a drawing's sizes in millimeters of paper, and its inks.
import { palette } from '../design/tokens.ts';

export const PRINT = {
  /** A drawing's box, mm: three fit across A4 and across Letter. */
  box: [58, 48],
  /** Air kept round the paper and its marks inside the box, mm. */
  inset: 1.6,
  /** Room kept under the paper for the turn-over sign, mm. */
  turnRoom: 7,
  /** The largest a sheet's side is drawn, mm. */
  sheetSide: 47,
  /** Paper folded small is drawn larger than its sheet: its longer side is at least this, mm. */
  smallest: 28,
  /** The smallest scale the marks may press the paper to, as a share of the scale it would have alone. */
  minShrink: 0.6,
  /** How often a drawing whose marks reach past its box is fitted again. */
  fitTries: 4,
  /** How much of the paper's color the colored side keeps: little ink, and vermilion reads on it. */
  colorKept: 0.3,
  /** Line widths, mm: the paper's edge, a crease made earlier, the fold line, an arrow, the white under a mark. */
  edge: 0.32,
  crease: 0.14,
  fold: 0.6,
  arrow: 0.5,
  halo: 1.3,
  /** Dashes, mm: a valley's dash and gap; a mountain's dash, gap, dot, gap. */
  valleyDash: '2.2 1.5',
  mountainDash: '3 1.3 0.01 1.3',
  /** An arrowhead: its length, mm, and half its opening, radians. */
  head: 2.6,
  headOpen: 0.42,
  /** The half head of an arrow that goes behind, mm. */
  headBehind: 3.6,
  /** How far to each side of one landing point two arrows land, one in front and one behind, mm. */
  pairApart: 1.6,
  /** How far an arrow bows off the straight way, as a share of its length: one flap's, a harder fold's. */
  bow: 0.42,
  bowHard: 0.22,
  /** An arrow starts and ends this far along its way. */
  arrowFrom: 0.05,
  arrowTo: 0.97,
  /** The shortest an arrow is drawn, mm. */
  arrowMin: 7,
  /** Points along a drawn arrow. */
  arrowSamples: 40,
  /** The turn-over sign: its loop's reach and size, mm. */
  turnReach: 3.1,
  turnLoop: 5.2,
  turnHeight: 2.6,
  turnSweep: 1.55,
  /**
   * The sign for a turn in the plane, mm: its circle, how much of it is drawn (radians), and the
   * degrees beside it, written where they are a multiple of `even`, and the word before a turn
   * that follows the step's fold.
   */
  rotate: { radius: 2.7, sweep: 4.9, textGap: 2.6, text: 3.4, even: 45, after: 'then' },
  /**
   * A broad arrow, mm: its length, where its head ends, its shaft's and head's half-widths, and
   * the gap before its tip. Filled it pushes the paper in; hollow it opens a layer.
   */
  broad: { length: 6, neck: 3.2, shaft: 0.8, head: 1.9, gap: 0.7 },
  /** A corner or an edge of a collapsing sheet has its own arrow when it goes this share as far as the farthest. */
  goesAsFar: 0.6,
  /** A squash's open sign stands this share of the way along the point's path, short of the fold line. */
  openAt: 0.25,
  /** Two points that meet have arrows that stop this share of the way, clear of the sign between them. */
  meetAt: 0.84,
  /** How far from the middle a pocket's open sign begins, mm. */
  pocketFrom: 2,
  /** A last step whose sentence matches opens the model by pressing its two ends together. */
  presses: /press .*together/,
  /** The word at the end that rises when a model is stood up from the page, its size, its gap and its width, mm. */
  top: { word: 'top', text: 3.4, gap: 6, width: 6 },
  /** Two places on the sheet nearer than this, in sheet sides, are one. */
  same: 1e-6,
  /** Where along its rim an opening model has its two signs to part the walls, as shares of the rim. */
  partAt: [0.25, 0.75],
  /**
   * How to make a square: the sheet's width, mm, its length as a share of it (A4's; Letter's is
   * 1.29), and how far the strip lies off once it is cut, mm.
   */
  square: { width: 29, long: Math.SQRT2, apart: 3 },
  /** The crease pattern's sheet: its longer side and the air round it, mm. */
  pattern: { side: 160, inset: 2 },
  ink: palette.sumi,
  mark: palette.shu,
  white: '#fff',
} as const;
