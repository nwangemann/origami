// Where the page's openness comes from: `npm run bake` writes, for every model, how open each
// side of the drawn paper is at every vertex in each resting state
// (`<id>.open.baked.json`, `src/engine/motion/openness.ts`). `ensureOpenness(model)`
// fetches and decodes it; the paper is drawn without it until it is there, and shaded by it from
// then on. A file that does not fit the model (its format, its states and steps, the vertex counts
// of its mesh) is never used: the paper is then drawn as if open everywhere. The production page
// says nothing when it leaves a file out; the development server reports a missing, stale or misfit
// file as an error in the console, naming the cure.
import { fromBase64 } from '../engine/motion/baked.ts';
import { decodeOpennessState } from '../engine/motion/openness.ts';
import type { Model } from '../engine/types.ts';
import { loadBaked, onceAModel } from './loadBaked.ts';
import { requestRedraw } from './redraw.ts';

export interface ModelOpenness {
  /** Vertices of each facet of the mesh the values belong to, in mesh order. */
  counts: number[];
  /** The resting states as the file holds them, and those decoded so far, in order. */
  texts: string[];
  states: Uint8Array[];
  /** Per step, as the file holds it: which covers last through the fold. */
  holds: string[];
}

/** Step `j`'s holds, a bit a side (`BakedOpenness.holds`), or null past the last step. */
export const opennessHold = (open: ModelOpenness, j: number): Uint8Array | null =>
  j < open.holds.length ? fromBase64(open.holds[j]!) : null;

/**
 * Resting state `k` of a model's openness, `OPENNESS_STRIDE` bytes for each of the mesh's own
 * vertices. Each state is written against the one before, so the states up to `k` are decoded
 * the first time it is asked for: a fold played from its start decodes one state a step.
 */
export function opennessState(open: ModelOpenness, k: number): Uint8Array {
  const last = Math.min(k, open.texts.length - 1);
  while (open.states.length <= last) {
    const n = open.states.length;
    open.states.push(decodeOpennessState(open.texts[n]!, n > 0 ? open.states[n - 1]! : null));
  }
  return open.states[last]!;
}

const loaded = new WeakMap<Model, ModelOpenness>();

/** A model's openness once `ensureOpenness` has brought it in, or null. */
export const opennessOf = (model: Model): ModelOpenness | null => loaded.get(model) ?? null;

/**
 * Development only: says in the console that a model's openness is not used, and why. The paper
 * is drawn unshaded, which is easy to take for the shading itself.
 */
export function reportOpenness(model: Model, why: string): void {
  if (!import.meta.env.DEV) return;
  console.error(
    `[openness] ${model.id}: ${why}; the paper is drawn without its shade. Run \`npm run bake\`.`,
  );
}

/** Starts bringing a model's openness in (once per compiled model); never rejects. */
export const ensureOpenness = onceAModel(async (model) => {
  const file = await loadBaked('openness', model);
  if (file.states.length !== model.states.length || file.holds.length !== model.steps.length) {
    throw new Error('the file has another number of steps');
  }
  loaded.set(model, { counts: file.counts, texts: file.states, states: [], holds: file.holds });
  requestRedraw();
}, reportOpenness);
