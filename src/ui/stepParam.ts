// The tutorial's `?step=n` (1-based) and the playhead's target (0 is the bare sheet).
import { savedPlace } from '../state/progress.ts';
import { arrivedFromThePage } from './arrival.ts';

/** The playhead position a `?step=` value opens at: a whole step 1..n, else 0 (the sheet). */
export function stepFromParam(value: string | null, n: number): number {
  if (value === null || !/^\d+$/.test(value)) return 0;
  const k = Number(value);
  return k >= 1 && k <= n ? k : 0;
}

/**
 * The query (`location.search`) with its `step` at a target, or without one at the sheet. Its other
 * parts stay as they are written, in their order.
 */
export function searchAtStep(search: string, target: number): string {
  let step = target >= 1 ? [`step=${target}`] : [];
  const parts = search
    .replace(/^\?/, '')
    .split('&')
    .flatMap((part) => {
      if (!new URLSearchParams(part).has('step')) return part === '' ? [] : [part];
      const here = step;
      step = [];
      return here;
    });
  const all = [...parts, ...step];
  return all.length > 0 ? `?${all.join('&')}` : '';
}

/**
 * Where a model opens: a valid `?step=` wins, and counts as a resume only when it is the
 * saved step (a reload, since the address follows the step); without one, the saved step, if any,
 * is resumed; otherwise the bare sheet. The last step opens as the finished model, except for a
 * visitor whose saved place is that step with the finish still ahead: it keeps their words.
 */
export function openingStep(
  value: string | null,
  id: string,
  n: number,
): { step: number; resumed: boolean; finished: boolean } {
  const linked = stepFromParam(value, n);
  const saved = savedPlace(id, n);
  const step = linked >= 1 ? linked : saved.step;
  const resumed = step >= 1 && step === saved.step;
  return { step, resumed, finished: step === n && (!resumed || saved.finished) };
}

/**
 * How far a place is: its step, and the finished model one past the last step's words. A finished
 * place is always on the last step.
 */
export const placeRank = (step: number, finished: boolean): number => step + (finished ? 1 : 0);

/**
 * What a visit that a link opened must fold past before its steps are saved, so that looking at
 * someone's link leaves the visitor's own place alone: that place, and the first move after the
 * link. Null where every step is saved: nothing is saved yet, or the visit opens on that place.
 */
export function placeToPass(
  { step, resumed }: { step: number; resumed: boolean },
  id: string,
  n: number,
): number | null {
  const saved = savedPlace(id, n);
  if (resumed || saved.step < 1) return null;
  return Math.max(placeRank(saved.step, saved.finished), step + 1);
}

/** The mark on the history entry of a visit that a link opened: it outlives a reload. */
const LINKED = 'linked';

const entryState = (): Record<string, unknown> => ({
  ...(history.state as Record<string, unknown> | null),
});

/** Marks the history entry as a link's visit, or takes the mark away. */
export function markLinked(linked: boolean): void {
  const { [LINKED]: was, ...rest } = entryState();
  if ((was === true) === linked) return;
  history.replaceState(linked ? { ...rest, [LINKED]: true } : rest, '');
}

/**
 * True when the address was opened from outside the site: a page load that is no reload and came
 * from no page of the site (a link of the chooser in a new tab), or a return to such a visit.
 */
export function openedByLink(): boolean {
  if (entryState()[LINKED] === true) return true;
  if (arrivedFromThePage()) return false;
  const site = new URL(import.meta.env.BASE_URL, location.origin).href;
  const [load] = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[];
  return load?.type === 'navigate' && !document.referrer.startsWith(site);
}
