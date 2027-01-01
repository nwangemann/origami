// The lab's view of the model catalog. In development it follows hot updates: editing a model
// script (or the catalog) swaps in the new catalog and tells the lab to recompile.
import * as models from '../models/index.ts';
import type { CatalogEntry } from '../models/index.ts';

let current: readonly CatalogEntry[] = models.catalog;
const listeners = new Set<() => void>();

if (import.meta.hot) {
  import.meta.hot.accept('../models/index.ts', (next) => {
    if (!next) return;
    current = (next as unknown as typeof models).catalog;
    for (const l of listeners) l();
  });
}

export const currentCatalog = (): readonly CatalogEntry[] => current;

/** Calls `fn` when the catalog is replaced; returns the unsubscribe. */
export function onCatalogChange(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
