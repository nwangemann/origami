// A flat state's layer levels, kept: the mesh, the solver and playback all ask for them.
import { computeLevels } from '../state.ts';
import type { FlatState, Model } from '../types.ts';

const levelCache = new WeakMap<FlatState, Map<number, number>>();

/** A state's levels, computed once per state object. */
export function levelsOf(model: Model, state: FlatState): Map<number, number> {
  let l = levelCache.get(state);
  if (!l) {
    l = computeLevels(model, state);
    levelCache.set(state, l);
  }
  return l;
}
