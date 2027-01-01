// Progress per model, kept in localStorage only: under `origami:v1:progress`,
// `{ [modelId]: { step, n?, updatedAt, finished? } }`. Reading tolerates anything: data that is missing,
// not JSON or of another shape is ignored, and storage that is unavailable or full never throws. A
// model may have more or fewer steps than when its place was saved.
//
// How often each model has been finished is kept apart, under `origami:v1:finishes`, so that folding
// a model again, which starts its place afresh, keeps the count.

/** The storage key; a new shape gets a new version, and older keys are simply not read. */
export const PROGRESS_KEY = 'origami:v1:progress';

export const FINISHES_KEY = 'origami:v1:finishes';

/** A model's finishes; `open` until its paper is back at the start, so one fold counts once. */
interface Finishes {
  times: number;
  open?: true;
}

/** One model's saved place: a whole step (1-based) and when it was saved (ms since 1970). */
export interface Progress {
  step: number;
  /** How many steps the model had when the place was saved; records from before it was kept lack it. */
  n?: number;
  updatedAt: number;
  /** The visitor went on from the last step to the finished model and left it there. */
  finished?: true;
}

function storage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null; // access itself can throw when storage is blocked
  }
}

const isProgress = (v: unknown): v is Progress => {
  if (typeof v !== 'object' || v === null) return false;
  const { step, updatedAt } = v as Record<string, unknown>;
  return Number.isInteger(step) && (step as number) >= 1 && Number.isFinite(updatedAt as number);
};

/** Every well-formed entry; anything else in storage is left out. */
export function readAllProgress(): Record<string, Progress> {
  const out: Record<string, Progress> = {};
  let raw: string | null = null;
  try {
    raw = storage()?.getItem(PROGRESS_KEY) ?? null;
  } catch {
    return out;
  }
  if (raw === null) return out;
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return out;
  }
  if (typeof data !== 'object' || data === null || Array.isArray(data)) return out;
  for (const [id, entry] of Object.entries(data)) {
    if (isProgress(entry)) {
      out[id] = { step: entry.step, updatedAt: entry.updatedAt };
      if (entry.n !== undefined && Number.isInteger(entry.n)) out[id].n = entry.n;
      if (entry.finished === true) out[id].finished = true;
    }
  }
  return out;
}

function readFinishes(): Record<string, Finishes> {
  const out: Record<string, Finishes> = {};
  try {
    const data: unknown = JSON.parse(storage()?.getItem(FINISHES_KEY) ?? '{}');
    if (typeof data !== 'object' || data === null || Array.isArray(data)) return out;
    for (const [id, entry] of Object.entries(data)) {
      const { times, open } = (entry ?? {}) as Record<string, unknown>;
      if (!Number.isInteger(times) || (times as number) < 1) continue;
      out[id] = { times: times as number, ...(open === true ? { open } : {}) };
    }
  } catch {
    // Unreadable storage or not JSON: nothing is counted.
  }
  return out;
}

/** The models finished at least once on this device, also those whose paper is back at the start. */
export const finishedModels = (): string[] => Object.keys(readFinishes());

/** How many times a model has been finished on this device; 0 where none is known. */
export const finishesOf = (id: string): number => readFinishes()[id]?.times ?? 0;

/**
 * Takes a saved step into the count: a finish counts once, and the next one only after the paper
 * has been back at its first step. A place saved as finished before finishes were counted is one.
 */
function countFinish(s: Storage, id: string, step: number, finished: boolean): void {
  const all = readFinishes();
  if (!all[id] && readAllProgress()[id]?.finished) all[id] = { times: 1, open: true };
  const had = all[id];
  if (finished && !had?.open) all[id] = { times: (had?.times ?? 0) + 1, open: true };
  if (step <= 1 && all[id]) all[id] = { times: all[id].times };
  if (Object.keys(all).length === 0) return;
  try {
    s.setItem(FINISHES_KEY, JSON.stringify(all));
  } catch {
    // Full or blocked storage: the finish is simply not counted.
  }
}

/**
 * The saved place of a model with `n` steps: step 0 when none is saved, and whether the model was
 * left finished. A finished model stays finished at the last step it has now, however many it had
 * then; a place past the end is the last step. `openingKind` (src/stills/shapes.ts) reads the
 * same record the same way before the model has come.
 */
export function savedPlace(id: string, n: number): { step: number; finished: boolean } {
  const saved = readAllProgress()[id];
  if (!saved) return { step: 0, finished: false };
  if (saved.finished) return { step: n, finished: true };
  return { step: Math.min(saved.step, n), finished: false };
}

/**
 * Saves a model's step, of its `n`: a whole step from 1 keeps it, 0 (the bare sheet) removes the entry.
 * `finished` says that the visitor stands at the finished model, not at the last step's words.
 * Other models' well-formed entries are kept; malformed ones are dropped on the way.
 */
export function saveStep(id: string, step: number, n: number, finished = false): void {
  const s = storage();
  if (!s) return;
  const k = Math.floor(step);
  // Before the place is written over: it may be the only word of an earlier finish.
  countFinish(s, id, k, finished);
  const all = readAllProgress();
  if (k >= 1) all[id] = { step: k, n, updatedAt: Date.now(), ...(finished ? { finished } : {}) };
  else if (all[id]) delete all[id];
  else return;
  try {
    if (Object.keys(all).length === 0) s.removeItem(PROGRESS_KEY);
    else s.setItem(PROGRESS_KEY, JSON.stringify(all));
  } catch {
    // Full or blocked storage: the place is simply not remembered.
  }
}

/**
 * The place saved last among the models left part way in `saved`, or null: a finished model is left
 * out, and so are a malformed entry and an id the site does not have (`countOf` answers undefined).
 * A step past the model's end is its last. `countOf` answers 0 where the number of steps is not
 * known. The build writes this function into the page's own script (scripts/page-shell.ts), so it
 * uses nothing from outside itself.
 */
export function latestOf(
  saved: Record<string, Partial<Progress> | null>,
  countOf: (id: string) => number | undefined,
): { id: string; step: number } | null {
  let latest: { id: string; step: number } | null = null;
  let latestAt = Number.NEGATIVE_INFINITY;
  for (const [id, entry] of Object.entries(saved)) {
    const { step, updatedAt, finished } = entry ?? {};
    const n = countOf(id);
    if (finished === true || n === undefined) continue;
    if (step === undefined || !Number.isInteger(step) || step < 1) continue;
    if (updatedAt === undefined || !Number.isFinite(updatedAt) || updatedAt <= latestAt) continue;
    latest = { id, step: n > 0 ? Math.min(step, n) : step };
    latestAt = updatedAt;
  }
  return latest;
}

/** The visitor's latest place (`latestOf`). */
export const latestPlace = (
  countOf: (id: string) => number | undefined,
): { id: string; step: number } | null => latestOf(readAllProgress(), countOf);
