// Whole-model operations: turn the paper over, rotate it, or hold
// still. None changes which facets exist or how they are connected.
import { compose, reflectAcross, rotateAbout } from '../geom/iso.ts';
import { area, bounds, centroid } from '../geom/poly.ts';
import type { BuildContext } from '../dsl/context.ts';
import { cloneState, planePoly, rankOf, stateBounds, withDerivedAngles, xfOf } from '../state.ts';
import type { Iso2, Vec2 } from '../types.ts';

/**
 * `turnOver`: mirror every facet across the model's vertical (`axis: 'vertical'`) or
 * horizontal center line, the line through the center of the outline's bounding box, and reverse
 * the stacking order. Returns the mirror, which is the transition's motion.
 */
export function applyTurnOver(ctx: BuildContext, axis: 'vertical' | 'horizontal'): Iso2 {
  const state = cloneState(ctx.state);
  const [x0, y0, x1, y1] = stateBounds(ctx.facets, state);
  const center: Vec2 = [(x0 + x1) / 2, (y0 + y1) / 2];
  const mirror = reflectAcross({ p: center, d: axis === 'vertical' ? [0, 1] : [1, 0] });
  for (const id of state.leaves) state.xf.set(id, compose(mirror, xfOf(state, id)));
  const top = Math.max(...state.leaves.map((id) => rankOf(state, id)));
  for (const id of state.leaves) state.rank.set(id, top - rankOf(state, id));
  ctx.state = withDerivedAngles(state, ctx.creases);
  return mirror;
}

/**
 * The model's center for `rotate`: the area-weighted centroid of the facets' images. Unlike the
 * bounding-box center it turns with the model, so `rotate(a)` then `rotate(-a)` is the identity.
 */
export function modelCenter(ctx: BuildContext): Vec2 {
  let sum = 0;
  let cx = 0;
  let cy = 0;
  for (const id of ctx.state.leaves) {
    const poly = planePoly(ctx.facets, ctx.state, id);
    const a = area(poly);
    const c = centroid(poly);
    sum += a;
    cx += a * c[0];
    cy += a * c[1];
  }
  if (sum === 0) {
    const [x0, y0, x1, y1] = bounds(
      ctx.state.leaves.flatMap((id) => planePoly(ctx.facets, ctx.state, id)),
    );
    return [(x0 + x1) / 2, (y0 + y1) / 2];
  }
  return [cx / sum, cy / sum];
}

/** `rotate(deg)`: turn every facet counter-clockwise (seen from above) about the model's center; ranks stay. */
export function applyRotate(ctx: BuildContext, deg: number): Iso2 {
  const state = cloneState(ctx.state);
  const turn = rotateAbout(modelCenter(ctx), (deg * Math.PI) / 180);
  for (const id of state.leaves) state.xf.set(id, compose(turn, xfOf(state, id)));
  ctx.state = withDerivedAngles(state, ctx.creases);
  return turn;
}

/** `pause`: nothing moves; the state is a copy so a phase's `from` and `to` stay apart. */
export function applyPause(ctx: BuildContext): void {
  ctx.state = cloneState(ctx.state);
}
