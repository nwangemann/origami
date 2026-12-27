import { useEffect, useState, useSyncExternalStore } from 'react';
import { compile } from '../engine/compile.ts';
import type { Model } from '../engine/types.ts';
import { ensureSolved } from '../state/solved.ts';
import { currentCatalog, onCatalogChange } from './labModels.ts';

export interface LabModel {
  /** The id the model was loaded for. */
  id: string;
  model: Model;
  compileMs: number;
}

/**
 * Compiles the picked model, and again whenever the catalog is hot-replaced, and brings its
 * solved motions in before handing it over. A script
 * that fails to compile leaves the last good model in place and reports the error.
 */
export function useLabModel(id: string): { loaded: LabModel | null; error: string | null } {
  const [loaded, setLoaded] = useState<LabModel | null>(null);
  const [error, setError] = useState<string | null>(null);
  const entry = useSyncExternalStore(onCatalogChange, () =>
    currentCatalog().find((e) => e.id === id),
  );
  useEffect(() => {
    let live = true;
    if (!entry) return;
    entry
      .load()
      .then(({ definition, meta }) => {
        const t0 = performance.now();
        const model = compile(definition, meta);
        const compileMs = performance.now() - t0;
        return ensureSolved(model).then(() => {
          if (!live) return;
          setLoaded({ id, model, compileMs });
          setError(null);
        });
      })
      .catch((e: unknown) => {
        if (live) setError(e instanceof Error ? e.message : String(e));
      });
    return () => {
      live = false;
    };
  }, [id, entry]);
  return { loaded, error };
}
