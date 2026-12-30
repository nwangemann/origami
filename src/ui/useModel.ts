import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { compile } from '../engine/compile.ts';
import type { Model } from '../engine/types.ts';
import { buildMeshAhead } from '../scene/paper/sharedMesh.ts';
import { catalog, published, type CatalogEntry } from '../models/index.ts';
import { milestone } from '../state/milestones.ts';
import { ensureFraming, framingIn } from '../state/framing.ts';
import { askAgain, bringTheRest, ensureFinished, waitsToMove } from '../state/finished.ts';
import { passageOf } from '../state/passage.ts';
import { riseFile } from '../state/openness.ts';
import { ensureSolved } from '../state/solved.ts';

export type ModelLoad =
  /** `model` is there once the script is compiled: its words can be read, its paper not yet posed. */
  | { status: 'loading'; model?: Model }
  | { status: 'missing' }
  | { status: 'error'; message: string }
  | { status: 'ready'; model: Model };

/**
 * One compile and one load of the baked files per catalog entry, however often the hook's
 * effect runs (twice on every mount in development, under React's strict mode). A failed load is
 * forgotten, so the next mount tries again.
 */
const loads = new WeakMap<CatalogEntry, Load>();

interface Load {
  words: Promise<Model>;
  /** The model whose paper is in, by kind: a page that mounts then has it in its first render. */
  has?: { ready?: Model; still?: Model };
  /** For a page that folds: every motion is in. */
  ready?: Promise<Model>;
  /** For a page that opens on the finished model: its last pose is in, or every motion. */
  still?: Promise<Model>;
}

function loadWords(entry: CatalogEntry): Load {
  let run = loads.get(entry);
  if (!run) {
    run = { words: entry.load().then(({ definition, meta }) => compile(definition, meta)) };
    loads.set(entry, run);
    run.words.catch(() => loads.delete(entry));
  }
  return run;
}

/** The paper of a compiled model, for a page that folds it or one that shows it finished. */
function loadPaper(run: Load, model: Model, finished: boolean): Promise<Model> {
  const kind = finished ? 'still' : 'ready';
  if (run[kind]) return run[kind];
  // A model that opens into a shape also waits a moment for its openness file, which holds what
  // its first pose would otherwise work out (`OpenRest`).
  const moving = async (): Promise<void> => {
    const rise = riseFile(model);
    await (waitsToMove(model) ? bringTheRest(model) : ensureSolved(model));
    await rise.soon();
  };
  const framed = ensureFraming(model);
  // Without its framing sets a view is found by posing the paper, which takes the motions.
  const posed = finished
    ? Promise.all([ensureFinished(model), framed]).then(([shown]) =>
        shown && framingIn(model) ? undefined : moving(),
      )
    : moving();
  const paper = Promise.all([posed, framed]).then(() => {
    milestone('model-ready');
    (run.has ??= {})[kind] = model;
    return model;
  });
  run[kind] = paper;
  paper.catch(() => {
    if (run[kind] === paper) delete run[kind];
  });
  return paper;
}

/** The site's models; in development the engine's exercises too. */
const offered = import.meta.env.DEV ? catalog : published;

/** The entry of the model with this id, if the site has it. */
export function catalogEntry(id: string): CatalogEntry | undefined {
  return offered.find((e) => e.id === id);
}

/** The model with this id if all its paper has come already (a page that folds can show it). */
export function modelNow(id: string): Model | undefined {
  const entry = catalogEntry(id);
  return entry ? loads.get(entry)?.has?.ready : undefined;
}

/** The model with this id if its finished paper has come already (a page can show it at rest). */
export function finishedNow(id: string): Model | undefined {
  const entry = catalogEntry(id);
  const has = entry ? loads.get(entry)?.has : undefined;
  return has?.still ?? has?.ready;
}

/** Asks for a model's paper ahead of its page, as the page will. */
export function askForModel(id: string): void {
  const entry = catalogEntry(id);
  if (!entry) return;
  const run = loadWords(entry);
  run.words.then((model) => loadPaper(run, model, false)).catch(() => {});
}

/** Asks for a model's script ahead of its paper. */
export function askForScript(id: string): void {
  const entry = catalogEntry(id);
  if (entry) loadWords(entry);
}

const foldsFirst = (): boolean => false;

/**
 * A published model with its finished paper in (or, without that file, its motions), for a page
 * that shows it at rest. One load a model, shared with `useModel`.
 */
export function loadFinishedModel(id: string): Promise<Model> {
  const entry = catalogEntry(id);
  if (!entry) return Promise.reject(new Error(`no model "${id}"`));
  const run = loadWords(entry);
  return run.words.then((model) => loadPaper(run, model, true));
}

/**
 * The catalog model with this id, compiled and with its solved motions and framing sets in place.
 * `opensFinished` says, once the model is compiled, whether the page opens on it finished: then
 * its last pose is enough, and the motions follow when the scene is in sight (`finished.ts`).
 */
export function useModel(
  id: string,
  opensFinished: (model: Model) => boolean = foldsFirst,
): ModelLoad {
  const finished = useRef(opensFinished);
  useLayoutEffect(() => {
    finished.current = opensFinished;
  });
  // Before the paint: a page that comes back to a model says nothing of an earlier failure.
  useLayoutEffect(() => askAgain(id), [id]);
  const [state, setState] = useState<{ id: string; load: ModelLoad }>(() => {
    // A page come to in a passage (`src/state/passage.ts`) opens on the paper as it stands, also
    // while its motions are on their way.
    const still = finishedNow(id);
    const model = modelNow(id) ?? (still && passageOf(still) ? still : undefined);
    return { id, load: model ? { status: 'ready', model } : { status: 'loading' } };
  });
  useEffect(() => {
    let live = true;
    const entry = catalogEntry(id);
    const done = (load: ModelLoad): void => {
      if (live) setState({ id, load });
    };
    if (!entry) {
      done({ status: 'missing' });
      return;
    }
    const run = loadWords(entry);
    const { words } = run;
    let arrived = false;
    let callOffMesh: (() => void) | undefined;
    // The words first, for a page that can show them while the motions are on their way.
    words.then(
      (model) => {
        if (!arrived) done({ status: 'loading', model });
      },
      () => {},
    );
    words
      .then((model) => loadPaper(run, model, finished.current(model)))
      .then((model) => {
        arrived = true;
        if (live) callOffMesh = buildMeshAhead(model);
        done({ status: 'ready', model });
      })
      .catch((e: unknown) => {
        done({ status: 'error', message: e instanceof Error ? e.message : String(e) });
      });
    return () => {
      live = false;
      callOffMesh?.();
    };
  }, [id]);
  return state.id === id ? state.load : { status: 'loading' };
}
