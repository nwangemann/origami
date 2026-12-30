/**
 * The screen shapes a still is made for, each with the media query of the screens it serves, the
 * narrowest first: a screen takes the first whose query holds. The first page's stills are chosen
 * by the same shapes in the style sheet (src/index.css, `.landing`). The build writes this list
 * into the page's own script too (scripts/page-shell.ts), so this file imports nothing.
 */
export const STILL_SHAPES = [
  ['long', '(max-aspect-ratio: 1 / 2)'],
  ['upright', '(max-aspect-ratio: 7 / 10)'],
  ['tall', '(max-aspect-ratio: 1 / 1)'],
  ['low', '(orientation: landscape) and (max-height: 500px)'],
  ['wide', 'all'],
] as const;

/**
 * The chooser's own shape beside those: a wide screen broader than this has a still taken at 16 to
 * 9. Its camera stands elsewhere than on a 16 to 10 screen, so the garden behind the model lies
 * elsewhere too, and the other still would show every stone twice while the scene fades in.
 */
export const CHOOSER_WIDER = ['wider', '(min-aspect-ratio: 17 / 10)'] as const;

/** Every shape the chooser has a still for. */
export const CHOOSER_SHAPES: readonly string[] = [
  ...STILL_SHAPES.map(([s]) => s),
  CHOOSER_WIDER[0],
];

/** A model's still for one shape, as a file of `src/stills`. */
export const stillFile = (id: string, shape: string): string => `fold-${id}-${shape}.webp`;

/**
 * The element of the built page that holds each model's number of steps, as JSON by id. The
 * build counts them from the models' scripts (scripts/page-shell.ts), so a visit that opens on a
 * model's last step is known as finished before the model has come.
 */
export const STEP_COUNTS_ID = 'step-counts';

/**
 * Where a visit opens, from a `?step=` value, the saved step and the model's number of steps
 * (`n`, 0 when unknown): a `?step=` from 1 to `n` wins, else the saved step, as
 * `openingStep` (src/ui/stepParam.ts) has it once the model is here. The last step is the finished
 * model, except where it is the saved step and was not left finished (`done` false). The saved step
 * may be from when the model had another number of steps: a model left finished is at its last step
 * now, and a step past the end is the last.
 */
export function openingKind(
  linked: number,
  saved: number,
  done: boolean,
  n: number,
): 'sheet' | 'later' | 'finished' {
  const inRange = (k: number): boolean => k >= 1 && (n === 0 || k <= n);
  const place = n === 0 || saved < 1 ? saved : done ? n : Math.min(saved, n);
  const k = inRange(linked) ? linked : place;
  return k <= 1 ? 'sheet' : k === n && (done || k !== place) ? 'finished' : 'later';
}

/**
 * The property the page's main element carries the still in, set on the element itself. Not a
 * custom property read by the style sheet: a browser reads such a value anew each time the element
 * is styled again, and may then ask for the picture a second time.
 */
export const STILL_PROPERTY = 'background-image';
