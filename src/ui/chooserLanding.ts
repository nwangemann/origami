// Which model the chooser opens on, and what the menu marks, from the places kept on the device
// (src/state/progress.ts). Nothing more is stored.
import { CHOOSER } from '../design/pages.ts';
import { menuIds, stepsOf } from '../modelSites.ts';
import { finishedModels, readAllProgress, type Progress } from '../state/progress.ts';

/** What the visitor has done with a model: folded it, or left it at a step. */
export type Mark = { step: number; of: number } | 'folded';

const isFolded = (saved: Progress, of: number): boolean =>
  saved.finished === true || saved.step >= of;

/**
 * The mark of every model the visitor has begun, by id. A model folded once and since put back to
 * its bare sheet stays marked as folded; one being folded again shows where it stands.
 */
export function marks(): Record<string, Mark> {
  const out: Record<string, Mark> = {};
  for (const id of finishedModels()) if (stepsOf(id) > 0) out[id] = 'folded';
  for (const [id, saved] of Object.entries(readAllProgress())) {
    const of = stepsOf(id);
    if (of === 0) continue;
    out[id] = isFolded(saved, of) ? 'folded' : { step: saved.step, of };
  }
  return out;
}

/** The model to begin with, for a visitor who has folded nothing. */
export const START_HERE: string = CHOOSER.startHereId;

/**
 * The model a returning visitor finds: the one left part way last; else the first not yet folded
 * after the one folded last; else, with all of them folded, that one. Null for a visitor who has
 * begun none.
 */
export function landsOn(): string | null {
  const saved = readAllProgress();
  const done = new Set(finishedModels());
  let partWay: string | null = null;
  let folded: string | null = null;
  let partWayAt = -Infinity;
  let foldedAt = -Infinity;
  for (const id of menuIds) {
    const place = saved[id];
    if (!place) continue;
    if (isFolded(place, stepsOf(id))) {
      if (place.updatedAt > foldedAt) [folded, foldedAt] = [id, place.updatedAt];
    } else if (place.updatedAt > partWayAt) [partWay, partWayAt] = [id, place.updatedAt];
  }
  if (partWay !== null || folded === null) return partWay;
  const from = menuIds.indexOf(folded);
  const after = [...menuIds.slice(from + 1), ...menuIds.slice(0, from)];
  // None is left part way, so one with no place and no finish is one not folded.
  return after.find((id) => !saved[id] && !done.has(id)) ?? folded;
}
