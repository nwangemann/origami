// `tuck`: a fold whose moving layers go into a pocket instead of on top of
// everything. Valley: just below the pocket's top layer at the named paper point; mountain: just
// above its bottom layer.
import { SNAP } from '../constants.ts';
import { containsPoint } from '../geom/poly.ts';
import type { BuildContext } from '../dsl/context.ts';
import { cloneState, facetOf, rankOf, withDerivedAngles } from '../state.ts';
import type { FoldSpec, Vec2 } from '../types.ts';
import { applyRecordedFold } from './basic.ts';
import type { FoldResult } from './fold.ts';

const fmt = (p: Vec2): string => `(${p[0].toFixed(4)}, ${p[1].toFixed(4)})`;

/**
 * Fold, then move the folded layers into the pocket at `into` (a paper point on the pocket's
 * covering layer): the stack order inside the moved block is the fold's own. Replaces `ctx.state`
 * and records the fold for a later `unfold`.
 */
export function applyTuck(ctx: BuildContext, spec: FoldSpec, into: Vec2): FoldResult {
  const result = applyRecordedFold(ctx, spec);
  const state = cloneState(ctx.state);
  const inM = new Set(result.moving);
  const valley = spec.mv === 'valley';
  const holders = state.leaves
    .filter((id) => !inM.has(id) && containsPoint(facetOf(ctx.facets, id).poly, into, SNAP))
    .toSorted((a, b) => rankOf(state, a) - rankOf(state, b) || a - b);
  if (holders.length === 0) {
    throw new Error(`tuck: the pocket point ${fmt(into)} is not on paper that stays`);
  }
  // The fold left the moved block on top (valley) or underneath (mountain), with dense ranks.
  const movedRanks = [...new Set(result.moving.map((id) => rankOf(state, id)))];
  const count = movedRanks.length;
  if (valley) {
    const lid = rankOf(state, holders.at(-1)!);
    const base = Math.min(...movedRanks);
    for (const id of state.leaves) {
      const r = rankOf(state, id);
      if (inM.has(id)) state.rank.set(id, r - base + lid);
      else if (r >= lid) state.rank.set(id, r + count);
    }
  } else {
    const floor = rankOf(state, holders[0]!);
    for (const id of state.leaves) {
      const r = rankOf(state, id);
      if (inM.has(id)) state.rank.set(id, r + floor - count + 1);
      else if (r <= floor) state.rank.set(id, r - count);
    }
  }
  ctx.state = withDerivedAngles(state, ctx.creases);
  return result;
}
