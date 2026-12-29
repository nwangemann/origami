// Where a page that opens on a finished model gets its paper from: `npm run bake` writes the last
// step's resting pose of every model (`<id>.end.baked.json`, `src/engine/motion/finished.ts`), and
// `ensureFinished(model)` fetches it. The scene then shows the model without its motions, without a
// pose rig and without the openness of the states before; those come once the scene is in sight, in
// idle time. Until they are in, the model waits to move (`waitsToMove`): the player keeps the
// playhead where it is, and a move the visitor asks for brings them in at once and then plays.
import { create } from 'zustand';
import { MissingChunk } from '../askTwice.ts';
import type { BakedFinished } from '../engine/motion/finished.ts';
import type { Model } from '../engine/types.ts';
import { ensureBloom } from './bloom.ts';
import { ensureOpenness } from './openness.ts';
import { loadBaked, onceAModel } from './loadBaked.ts';
import { requestRedraw } from './redraw.ts';
import { ensureSolved, motionsAsked, motionsIn } from './solved.ts';

/**
 * `wanted`: the model that a move waits for the motions of. `failed`: the model whose motions
 * could not be read when a move was wanted.
 */
export const useFinished = create<{ wanted: string | null; failed: string | null }>(() => ({
  wanted: null,
  failed: null,
}));

/** A model that rests from its file, as long as it waits for the rest of its files. */
interface Waiting {
  file: BakedFinished;
  /** Called once it can move. */
  calls: (() => void)[];
}

const waiting = new WeakMap<Model, Waiting>();

const bringFinished = onceAModel(
  async (model) => {
    const file = await loadBaked('finished', model);
    // Another page may have asked for the motions while the file was on its way: then they are used.
    if (motionsAsked(model)) return motionsIn(model);
    waiting.set(model, { file, calls: [] });
    return true;
  },
  (model, why) => {
    if (import.meta.env.DEV) {
      console.warn(`[finished] ${model.id}: ${why}; the paper waits for its motions.`);
    }
    return false;
  },
);

/**
 * Brings a model's finished paper in; resolves to whether the model can be shown finished now.
 * Never rejects: without a file that fits, the page needs the motions first, as for any step.
 */
export const ensureFinished = (model: Model): Promise<boolean> =>
  motionsIn(model) ? Promise.resolve(true) : bringFinished(model);

/** Whether the model is shown finished and cannot be folded yet. */
export const waitsToMove = (model: Model): boolean => waiting.has(model);

/** The file a model rests from while it waits to move, or null. */
export const finishedFile = (model: Model): BakedFinished | null =>
  waiting.get(model)?.file ?? null;

/** Calls `call` once a waiting model can move; at once if it does not wait. */
export function onceMovable(model: Model, call: () => void): void {
  const w = waiting.get(model);
  if (w) w.calls.push(call);
  else call();
}

/**
 * Brings in what a finished model needs to move, its motions, once. A failure is forgotten, so
 * that the next call asks again. The openness and the bloom are asked for beside them and
 * not waited for here: the paper folds without its shade until that has come (`PaperMesh`), and a
 * passage gives the bloom a moment (`tickPassage`).
 */
export const bringTheRest = onceAModel(async (model) => {
  void ensureOpenness(model);
  void ensureBloom(model);
  await ensureSolved(model);
  const calls = waiting.get(model)?.calls ?? [];
  waiting.delete(model);
  askAgain(model.id);
  requestRedraw();
  for (const call of calls) call();
});

/** The last answer to `needTheRest`, and the asking it belongs to. */
let needed: { model: Model; asking: number; run: Promise<void> } | null = null;
/** Counts the times a page asked for a model. */
let askings = 0;

/**
 * The motions for a render that cannot go on without them. A render that waits keeps nothing of
 * its own, so the promise is kept here, a failed one too, until a page asks for a model again: the
 * failure then reaches the page instead of asking for the file without end.
 */
export function needTheRest(model: Model): Promise<void> {
  if (needed?.model !== model || needed.asking !== askings) {
    const run = bringTheRest(model).catch((cause: unknown) => {
      throw new MissingChunk('the motions did not come', { cause });
    });
    needed = { model, asking: askings, run };
  }
  return needed.run;
}

/** A page asks for a model, or for its motions once more: what failed before may come now. */
export function askAgain(id: string): void {
  askings++;
  const { wanted, failed } = useFinished.getState();
  if (wanted === id || failed === id) useFinished.setState({ wanted: null, failed: null });
}

/** A move is wanted now: the page says that it waits, and says so if the motions cannot be had. */
export function hurryTheRest(model: Model): void {
  const { wanted, failed } = useFinished.getState();
  if (failed === model.id || wanted === model.id) return;
  useFinished.setState({ wanted: model.id, failed: null });
  bringTheRest(model).catch(() => {
    if (useFinished.getState().wanted === model.id) {
      useFinished.setState({ wanted: null, failed: model.id });
    }
  });
}

/** The move is no longer wanted: the visitor went back to the step the paper rests on. */
export function callOffTheRest(model: Model): void {
  if (useFinished.getState().wanted === model.id) useFinished.setState({ wanted: null });
}
