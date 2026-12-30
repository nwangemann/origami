// The interface's words for a model: its name, one line on what it is, its facts in a row, and what
// its finished card says. What is particular to a model comes from its `site.ts`.
import type { ModelMeta } from '../engine/types.ts';
import type { ModelSite } from '../models/site.ts';
import { siteOf } from '../modelSites.ts';
import type { Mark } from './chooserLanding.ts';
import type { Entry } from './menu.ts';

/** A model's title; its id's words for one that is not on the site. */
export const nameOf = (id: string): string => {
  const words = siteOf(id)?.meta.title ?? id.replaceAll('-', ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
};

/** A model's name inside a sentence: "crane", "Japanese house". */
export const nameInSentence = (id: string): string =>
  siteOf(id)?.inSentence ?? nameOf(id).toLowerCase();

const ORDINALS = [
  'second',
  'third',
  'fourth',
  'fifth',
  'sixth',
  'seventh',
  'eighth',
  'ninth',
  'tenth',
];

/** "11th", "22nd": the ordinals past the ones written out. */
function numbered(n: number): string {
  const teen = n % 100 >= 11 && n % 100 <= 13;
  return `${n}${(teen ? undefined : ['th', 'st', 'nd', 'rd'][n % 10]) ?? 'th'}`;
}

/** The finished card's first words: which fold this was, once a model has been folded before. */
export const finishedTitleOf = (name: string, times: number, plural = false): string => {
  if (times < 2) return `Your ${name} ${plural ? 'are' : 'is'} finished.`;
  const nth = ORDINALS[times - 2] ?? numbered(times);
  return `Your ${nth} ${plural ? 'set of ' : ''}${name} is finished.`;
};

const NO_LINES: readonly string[] = [];

const CARE = ['Simple', 'Some care', 'Patient'] as const;

/** What a level asks of the hands, in a word or two. */
export const careOf = (level: Entry['level']): string => CARE[level - 1] ?? '';

/** "1 minute", "5 minutes"; `gap` stands between the number and its unit. */
const minutesOf = (minutes: number, gap = ' '): string =>
  `${minutes}${gap}${minutes === 1 ? 'minute' : 'minutes'}`;

/**
 * "Simple · About 5 minutes · 10 steps"; without the steps while their number is not known.
 * `startHere` puts "Start here" first, on the model to begin with.
 */
export const factsOf = (meta: ModelMeta, steps?: number, startHere = false): string =>
  `${startHere ? 'Start here · ' : ''}${CARE[meta.difficulty - 1]} · About ${minutesOf(meta.minutes)}${steps === undefined ? '' : ` · ${steps} steps`}`;

/** What the visitor has done with a model in the menu, or that it is the one to begin with. */
export const noteOf = (mark: Mark | undefined, startHere: boolean): string | null =>
  mark === 'folded'
    ? 'Folded'
    : mark
      ? `Step ${mark.step} of ${mark.of}`
      : startHere
        ? 'Start here'
        : null;

/** A model's button in the menu, for a screen reader: "Carp, Simple, 2 minutes, 5 steps, Folded". */
export const labelOf = (entry: Entry, mark: Mark | undefined, startHere: boolean): string =>
  [
    entry.title,
    careOf(entry.level),
    minutesOf(entry.minutes),
    `${entry.steps} steps`,
    noteOf(mark, startHere),
  ]
    .filter(Boolean)
    .join(', ');

/** "15 cm square", or "15 × 21 cm sheet"; the size and its unit never part at a line's end. */
const sheetOf = ({ sizeCm, aspect = 1 }: ModelMeta['paper']): string => {
  const { ideal } = sizeCm;
  return aspect === 1
    ? `${ideal}\u00a0cm square`
    : `${ideal}\u00a0×\u00a0${Math.round(ideal * aspect)}\u00a0cm sheet`;
};

/** The model's line and the paper it takes. */
export const lineOf = ({ line, meta }: ModelSite): string =>
  `${line} One ${sheetOf(meta.paper)} of paper.`;

/**
 * For a visitor whom a link brought straight to a model: "Cup. 3 minutes. One square of paper."
 * The minutes are the whole model's, so a link past the first step names its step instead: "Crane,
 * from step 7. One square of paper." The no-break spaces keep a number with its unit where the note
 * takes two lines.
 */
export const welcomeOf = ({ title, minutes, paper }: ModelMeta, step: number): string =>
  `${title}${step > 1 ? `, from step\u00a0${step}` : `. ${minutesOf(minutes, '\u00a0')}`}. One\u00a0${(paper.aspect ?? 1) === 1 ? 'square' : 'sheet'} of\u00a0paper.`;

/** What a finished card says below its title. */
export const finishLinesOf = (id: string): readonly string[] => {
  const lines = siteOf(id)?.finish ?? 'none';
  return lines === 'none' ? NO_LINES : lines;
};

/** The garden's way back to a model left part way: "Carry on with your crane, step 6". */
export const carryOnOf = (id: string, step: number | string): string =>
  `Carry on with your ${nameInSentence(id)}, step\u00a0${step}`;

/** The model a finished card leads on to: its name, why, and its address. */
export interface NextWay {
  title: string;
  why: string;
  address: string;
}

/** What to fold after a model; null where its path ends, or leads to a model the site lacks. */
export const nextOf = (id: string): NextWay | null => {
  const next = siteOf(id)?.next ?? 'none';
  if (next === 'none' || !siteOf(next.to)) return null;
  return {
    title: nameOf(next.to),
    why: next.why,
    address: `/fold/${next.to}${next.step ? `?step=${next.step}` : ''}`,
  };
};
