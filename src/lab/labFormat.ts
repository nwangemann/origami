import type { Transition } from '../engine/types.ts';

/** The motion class of a transition, for labels. */
export function classOf(t: Transition): string {
  if (t.kind === 'global') return `global ${t.motion}`;
  if (t.kind === 'hinges') return `hinges ×${t.groups.length}`;
  return t.kind;
}
