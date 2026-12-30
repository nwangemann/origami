// Fold and unfold as one step: `foldUnfold` makes a crease and opens it
// again; `unfold` undoes what an earlier step's fold moved.
import { isoEquals } from '../geom/iso.ts';
import type { BuildContext, FoldRecord } from '../dsl/context.ts';
import { cloneState, facetOf, withDerivedAngles, xfOf, rankOf } from '../state.ts';
import type { FlatState, FoldSpec } from '../types.ts';
import { applyFold, type FoldResult } from './fold.ts';

/** The nearest ancestor of `id` (or `id` itself) that has a transform in `state`. */
function ancestorIn(ctx: BuildContext, state: FlatState, id: number): number {
  let cur: number | null = id;
  while (cur !== null) {
    if (state.xf.has(cur)) return cur;
    cur = facetOf(ctx.facets, cur).parent;
  }
  throw new Error(`facet ${id} does not descend from a facet of that earlier state`);
}

/** True when `id` is `root` or descends from it. */
function descendsFrom(ctx: BuildContext, id: number, roots: ReadonlySet<number>): boolean {
  let cur: number | null = id;
  while (cur !== null) {
    if (roots.has(cur)) return true;
    cur = facetOf(ctx.facets, cur).parent;
  }
  return false;
}

/**
 * Put back the facets that a recorded fold moved: their transforms return to what they were
 * before it. When nothing else has moved since, their ranks (and everyone's) return too;
 * otherwise only the moved facets take their old rank value and ranks are made dense again.
 * Creases keep their `firstCreasedStep`, so they stay visible. Replaces `ctx.state`.
 */
export function applyUnfoldRecord(
  ctx: BuildContext,
  record: { before: FlatState; moving: readonly number[] },
): { moved: number[] } {
  const state = cloneState(ctx.state);
  const roots = new Set(record.moving);
  const moved = state.leaves.filter((id) => descendsFrom(ctx, id, roots));
  const movedSet = new Set(moved);
  const anc = new Map(state.leaves.map((id) => [id, ancestorIn(ctx, record.before, id)]));
  const undisturbed = state.leaves.every(
    (id) => movedSet.has(id) || isoEquals(xfOf(state, id), xfOf(record.before, anc.get(id)!)),
  );
  for (const id of moved) state.xf.set(id, { ...xfOf(record.before, anc.get(id)!) });
  if (undisturbed) {
    for (const id of state.leaves) state.rank.set(id, rankOf(record.before, anc.get(id)!));
  } else {
    for (const id of moved) state.rank.set(id, rankOf(record.before, anc.get(id)!));
    const values = [...new Set(state.leaves.map((id) => rankOf(state, id)))].toSorted(
      (a, b) => a - b,
    );
    const index = new Map(values.map((v, i) => [v, i]));
    for (const id of state.leaves) state.rank.set(id, index.get(rankOf(state, id))!);
  }
  ctx.state = withDerivedAngles(state, ctx.creases);
  return { moved };
}

/**
 * `unfold(stepId)`: undo the folds that step made, the last made first, one phase each.
 * Returns the state after each undo.
 */
export function applyUnfold(ctx: BuildContext, stepId: string): FlatState[] {
  const records = ctx.history.get(stepId);
  if (!records?.length) throw new Error(`unfold: no fold was recorded for step '${stepId}'`);
  return records.toReversed().map((record) => {
    applyUnfoldRecord(ctx, record);
    return ctx.state;
  });
}

/** Remember a fold's record under the current step id, after any made earlier in the step. */
function remember(ctx: BuildContext, entry: FoldRecord): void {
  if (!ctx.stepId) return;
  ctx.history.set(ctx.stepId, [...(ctx.history.get(ctx.stepId) ?? []), entry]);
}

/** Apply a fold and remember what it moved under the current step id. */
export function applyRecordedFold(ctx: BuildContext, spec: FoldSpec): FoldResult {
  const before = cloneState(ctx.state);
  const result = applyFold(ctx, spec);
  remember(ctx, { before, moving: result.moving });
  return result;
}

export interface FoldUnfoldResult {
  fold: FoldResult;
  /** The state after the fold (the first phase's `to`). */
  folded: FlatState;
}

/** `foldUnfold`: fold, then its exact inverse; the crease stays, at angle 0. */
export function applyFoldUnfold(ctx: BuildContext, spec: FoldSpec): FoldUnfoldResult {
  const before = cloneState(ctx.state);
  const fold = applyFold(ctx, spec);
  const folded = cloneState(ctx.state);
  const entry = { before, moving: fold.moving };
  remember(ctx, entry);
  applyUnfoldRecord(ctx, entry);
  return { fold, folded };
}
