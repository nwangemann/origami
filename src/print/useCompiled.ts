import { useEffect, useState } from 'react';
import { compile } from '../engine/compile.ts';
import type { Model } from '../engine/types.ts';
import { catalogEntry } from '../ui/useModel.ts';

/** A model compiled from its script alone, with no baked motion: null while it comes. */
export function useCompiled(id: string): Model | 'failed' | null {
  const [model, setModel] = useState<Model | 'failed' | null>(null);
  useEffect(() => {
    const entry = catalogEntry(id);
    if (!entry) return;
    let live = true;
    entry
      .load()
      .then(({ definition, meta }) => compile(definition, meta))
      .then(
        (m) => {
          if (live) setModel(m);
        },
        () => {
          if (live) setModel('failed');
        },
      );
    return () => {
      live = false;
    };
  }, [id]);
  return model;
}
