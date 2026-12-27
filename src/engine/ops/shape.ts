// `shape`: ends the flat part of a model. It names creases of the last
// flat state and the angle each is folded to (150° for a crease folded flat at ±180°), and the
// root facet that stays on the slab. The state it makes keeps the flat state's places and ranks
// (the layers the paper opens from); only `angle` and `shape` change. The flaps turn rigidly about
// those creases as an `open` phase (`motion/shapes.ts`); a mouth's walls bend (`mouth.ts`); pockets round
// a center open all at once (`pockets.ts`).
import { SNAP } from '../constants.ts';
import type { BuildContext } from '../dsl/context.ts';
import { mouthEnd, readMouth, type MouthSpec } from '../mouth.ts';
import { pocketsEnd, readPockets, type PocketsSpec } from '../pockets.ts';
import { cloneState } from '../state.ts';
import type { CreaseSelect, ShapeMouth, ShapePockets, ShapeTurn, Vec2 } from '../types.ts';
import { rootLeaf, selectCreases } from './collapse.ts';

/** A crease line `shape` opens and the angle it is folded to, whichever way it is folded now. */
export interface ShapeCrease extends CreaseSelect {
  /** Degrees, 0 < angle < 180: how far the crease stays folded (180 is flat folded). */
  angle: number;
}

export interface ShapeSpec {
  creases: ShapeCrease[];
  /** A paper point on the facet that stays on the slab. */
  root: Vec2;
  /** The model stands up as it opens (see `ShapeTurn`). */
  turn?: ShapeTurn;
  /** Two walls bow apart (`mouth.ts`); a shape opens a mouth or names creases, not both. */
  mouth?: MouthSpec;
  /** Pockets round a center open (`pockets.ts`), alone as well. */
  pockets?: PocketsSpec;
}

export interface ShapeResult {
  /** Crease id → signed angle (the sign of the angle the crease has now). */
  angles: Map<number, number>;
  mouth?: ShapeMouth;
  pockets?: ShapePockets;
}

/** `shape`. Replaces `ctx.state` with a copy that carries the `shape` angles. */
export function applyShape(ctx: BuildContext, spec: ShapeSpec): ShapeResult {
  const state = cloneState(ctx.state);
  if (state.shape) throw new Error('shape: a shape state cannot be shaped again');
  rootLeaf(ctx, state, spec.root);
  if (spec.turn && !(Math.abs(spec.turn.angle) > SNAP && Math.abs(spec.turn.angle) <= 180)) {
    throw new Error(`shape: the turn of ${spec.turn.angle}° must be between 0 and ±180`);
  }
  const angles = new Map<number, number>();
  spec.creases.forEach((sel, k) => {
    if (!(sel.angle > SNAP && sel.angle < 180 - SNAP)) {
      throw new Error(`shape: crease line ${k + 1} asks for ${sel.angle}°; use 0 < angle < 180`);
    }
    // Only folded creases open: a line can also run along creases that the fold which made it
    // left flat in the layers that stayed.
    const found = selectCreases(ctx, state, sel).filter(
      (c) => Math.abs(state.angle.get(c.id) ?? 0) >= SNAP,
    );
    if (found.length === 0) throw new Error(`shape: crease line ${k + 1} meets no folded crease`);
    for (const c of found) {
      const now = state.angle.get(c.id)!;
      if (angles.has(c.id)) throw new Error(`shape: crease ${c.id} is named twice`);
      angles.set(c.id, Math.sign(now) * sel.angle);
    }
  });
  let mouth: ShapeMouth | undefined;
  if (spec.mouth) {
    if (angles.size > 0) throw new Error('shape: a mouth opens alone; name no creases with it');
    mouth = readMouth(ctx.facets, ctx.creases, state, spec.mouth);
    const end = mouthEnd(ctx.facets, ctx.creases, state, mouth);
    for (const [id, a] of end.angles) angles.set(id, a);
    state.bends = end.bends;
  }
  let pockets: ShapePockets | undefined;
  if (spec.pockets) {
    if (angles.size > 0)
      throw new Error('shape: pockets open alone; name no creases or mouth with them');
    pockets = readPockets(ctx.facets, ctx.creases, state, spec.pockets);
    for (const [id, a] of pocketsEnd(ctx.facets, ctx.creases, state, pockets)) angles.set(id, a);
  }
  state.shape = angles;
  for (const [id, a] of angles) state.angle.set(id, a);
  ctx.state = state;
  return { angles, ...(mouth ? { mouth } : {}), ...(pockets ? { pockets } : {}) };
}
