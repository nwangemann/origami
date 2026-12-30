import { focusAt, type Focus } from '../engine/motion/focus.ts';
import type { Model } from '../engine/types.ts';
import { usePlayer } from '../state/player.ts';

const scratch = {} as Focus;

/** The last focus handed out per model, with the number that says when it changes. */
const last = new WeakMap<Model, { key: number; focus: Focus | null }>();

/**
 * The focus of `p`, the same object until the step, the phase or the nearer state changes, so
 * a component that selects it re-renders only then.
 */
function focusFor(model: Model, p: number): Focus | null {
  const f = focusAt(model, p, scratch);
  const key = f ? f.step * 1000 + f.phase * 2 + (f.nearest === f.phaseRef.to ? 1 : 0) : -1;
  const prev = last.get(model);
  if (prev?.key === key) return prev.focus;
  const kept = f ? { ...f } : null;
  last.set(model, { key, focus: kept });
  return kept;
}

/** What the playhead shows (step, phase, nearer state); re-renders only when that changes. */
export function useFocus(model: Model): { focus: Focus | null; atSheet: boolean } {
  const focus = usePlayer((s) => focusFor(model, s.p));
  const atSheet = usePlayer((s) => s.p === 0);
  return { focus, atSheet };
}
