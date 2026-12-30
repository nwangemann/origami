// Where a published model's bloom comes from: `npm run bake` writes the finished paper opened into
// its sheet in one motion (`<id>.bloom.baked.json`, `src/engine/motion/bloom.ts`), and
// `ensureBloom(model)` fetches it. A passage from the finished model to its flat sheet, or back,
// is drawn from it (`passage.ts`). Without a file that fits, the passage plays the model's steps.
import type { BakedBloom } from '../engine/motion/bloom.ts';
import type { Model } from '../engine/types.ts';
import { published } from '../models/index.ts';
import { loadBaked, onceAModel } from './loadBaked.ts';
import { requestRedraw } from './redraw.ts';

const loaded = new WeakMap<Model, BakedBloom>();

/** A model's bloom once `ensureBloom` has brought it in, or null. */
export const bloomOf = (model: Model): BakedBloom | null => loaded.get(model) ?? null;

/** The file cannot be played on this model's paper: the steps are played from now on. */
export function dropBloom(model: Model, why: string): void {
  loaded.delete(model);
  if (import.meta.env.DEV) {
    console.warn(`[bloom] ${model.id}: ${why}; the paper opens step by step.`);
  }
}

const bringBloom = onceAModel(async (model) => {
  loaded.set(model, await loadBaked('bloom', model));
  requestRedraw();
}, dropBloom);

/** Whether a model's bloom is on its way. */
export const bloomPending = bringBloom.pending;

/** Starts bringing a published model's bloom in (once per compiled model); never rejects. */
export const ensureBloom = (model: Model): Promise<void> =>
  published.some((e) => e.id === model.id) ? bringBloom(model) : Promise.resolve();
