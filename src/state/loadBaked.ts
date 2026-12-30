// Where a model's baked files come in: one fetch and one check for every kind that `npm run bake`
// writes, and the rule that each comes once a compiled model. What a file is for, and what the
// page does without it, is said by the module that asks (`solved.ts`, `finished.ts`, `framing.ts`,
// `openness.ts`, `bloom.ts`).
//
// The production page trusts a file's hash: the build refuses a stale bake, and a file of another
// release has another name (`bakedUrls.ts`). The development server also serves edited models, so
// there, and only there, the file's hash is compared with the model's.
import { BLOOM_FORMAT } from '../engine/bloomConstants.ts';
import { FINISHED_FORMAT, FRAMING_FORMAT, OPENNESS_FORMAT } from '../engine/constants.ts';
import { BAKED_FORMAT, type BakedModel } from '../engine/motion/baked.ts';
import type { BakedBloom } from '../engine/motion/bloom.ts';
import type { BakedFinished } from '../engine/motion/finished.ts';
import type { BakedFraming } from '../engine/motion/framingSets.ts';
import { modelHash } from '../engine/motion/hash.ts';
import type { BakedOpenness } from '../engine/motion/openness.ts';
import type { Model } from '../engine/types.ts';
import { WAIT } from '../design/pages.ts';
import { bakedUrl, type BakedKind } from './bakedUrls.ts';
import { BAKED_VERSIONS } from './bakedVersions.ts';

interface BakedFiles {
  motions: BakedModel;
  openness: BakedOpenness;
  framing: BakedFraming;
  finished: BakedFinished;
  bloom: BakedBloom;
}

const FORMATS: Readonly<Record<BakedKind, number>> = {
  motions: BAKED_FORMAT,
  openness: OPENNESS_FORMAT,
  framing: FRAMING_FORMAT,
  finished: FINISHED_FORMAT,
  bloom: BLOOM_FORMAT,
};

/** A kind that has not all come within this long counts as missing, ms. */
const LIMITS_MS: Partial<Record<BakedKind, number>> = { framing: WAIT.framingMs };

/** A model's baked file of one kind; rejects, saying why, when there is none that fits. */
export async function loadBaked<K extends BakedKind>(
  kind: K,
  model: Model,
): Promise<BakedFiles[K]> {
  const limit = new AbortController();
  const ms = LIMITS_MS[kind];
  const timer = ms === undefined ? undefined : setTimeout(() => limit.abort(), ms);
  try {
    const url = bakedUrl(import.meta.env.BASE_URL, kind, model.id, BAKED_VERSIONS);
    const res = await fetch(url, { signal: limit.signal });
    // The development server answers a missing file with the page itself.
    if (!res.ok || !(res.headers.get('content-type') ?? '').includes('json')) {
      throw new Error('the file is missing');
    }
    const file = (await res.json()) as BakedFiles[K];
    if (file.format !== FORMATS[kind]) {
      throw new Error(`the file has format ${file.format}, not ${FORMATS[kind]}`);
    }
    if (import.meta.env.DEV && file.hash !== modelHash(model)) {
      throw new Error('the file has a stale hash');
    }
    return file;
  } finally {
    clearTimeout(timer);
  }
}

interface OnceAModel<T> {
  (model: Model): Promise<T>;
  /** Whether it was started for the model: it is done, or on its way. */
  asked: (model: Model) => boolean;
  /** Whether it is on its way. */
  pending: (model: Model) => boolean;
}

/**
 * `run`, once a compiled model, however often it is asked for. With `instead` a failure is settled
 * for good by what that returns, and nothing rejects; without it the failure is passed on and
 * forgotten, so that the next call asks again.
 */
export function onceAModel<T>(
  run: (model: Model) => Promise<T>,
  instead?: (model: Model, why: string) => T,
): OnceAModel<T> {
  const started = new WeakMap<Model, Promise<T>>();
  const pending = new WeakSet<Model>();
  const ask = (model: Model): Promise<T> => {
    let going = started.get(model);
    if (!going) {
      pending.add(model);
      going = run(model)
        .catch((e: unknown) => {
          if (instead) return instead(model, e instanceof Error ? e.message : String(e));
          started.delete(model);
          throw e;
        })
        .finally(() => pending.delete(model));
      started.set(model, going);
    }
    return going;
  };
  return Object.assign(ask, {
    asked: (model: Model) => started.has(model),
    pending: (model: Model) => pending.has(model),
  });
}
