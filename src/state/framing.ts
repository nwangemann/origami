// Where the page's framing sets come from: `npm run bake` writes, for every model, the corners of
// the paper that decide a camera's fit in every resting state and over every step
// (`<id>.frame.baked.json`, `src/engine/motion/framingSets.ts`). `ensureFraming(model)` fetches them
// before the scene is handed the model, and waits for them only so long (`WAIT.framingMs`). Without
// a file that fits, or in time, `framing.ts` poses the paper itself when a camera asks: the views
// are the same, and take longer to find.
import { setFramingSets } from '../engine/motion/framing.ts';
import { decodeFraming } from '../engine/motion/framingSets.ts';
import type { Model } from '../engine/types.ts';
import { loadBaked, onceAModel } from './loadBaked.ts';

const arrived = new WeakSet<Model>();

/** Whether the model's framing sets are in play. */
export const framingIn = (model: Model): boolean => arrived.has(model);

/** Brings a model's framing sets in (once per compiled model); never rejects. */
export const ensureFraming = onceAModel(
  async (model) => {
    setFramingSets(model, decodeFraming(await loadBaked('framing', model), model));
    arrived.add(model);
  },
  (model, why) => {
    if (import.meta.env.DEV) {
      console.warn(`[framing] ${model.id}: ${why}; the paper is posed to frame it.`);
    }
  },
);
