// What a crease and the paper beside it say in a flat state: where the crease runs, and which way a
// flap lies on the rest. Pure engine code.
import { apply } from '../geom/iso.ts';
import { overlaps } from '../geom/poly.ts';
import { planePoly, rankOf, xfOf } from '../state.ts';
import type { Crease, Facet, FlatState, Mv, Vec2 } from '../types.ts';

/** The plane segment of a crease in a state, read through its first facet. */
export function creaseSegment(state: FlatState, c: Crease): [Vec2, Vec2] {
  const xf = xfOf(state, c.facets[0]);
  return [apply(xf, c.a), apply(xf, c.b)];
}

/**
 * Up (`valley`) or down (`mountain`) as seen from above, for moving facets that are not part of a
 * fold op: valley when the moving facets lie over the stationary ones they overlap, judged in the
 * `to` state, or in `from` when nothing overlaps in `to` (an unfold lifts a flap that lay on top).
 */
export function inferMv(
  facets: readonly Facet[],
  from: FlatState,
  to: FlatState,
  moving: ReadonlySet<number>,
): Mv {
  for (const state of [to, from]) {
    let above = 0;
    let below = 0;
    const polys = new Map(state.leaves.map((id) => [id, planePoly(facets, state, id)]));
    for (const m of moving) {
      for (const s of state.leaves) {
        if (moving.has(s) || !overlaps(polys.get(m)!, polys.get(s)!)) continue;
        if (rankOf(state, m) > rankOf(state, s)) above++;
        else below++;
      }
    }
    if (above + below > 0) return above >= below ? 'valley' : 'mountain';
  }
  return 'valley';
}
