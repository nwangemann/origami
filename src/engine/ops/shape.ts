// `shape`: ends the flat part of a model. It names creases of the last
// flat state and the angle each is folded to (150° for a crease folded flat at ±180°), and the
// root facet that stays on the slab. The state it makes keeps the flat state's places and ranks
// (the layers the paper opens from); only `angle` and `shape` change. The flaps turn rigidly about
// those creases as an `open` phase (`motion/shapes.ts`); a mouth's walls bend (`mouth.ts`); pockets round
// a center open all at once (`pockets.ts`), and a strip is pulled up into a box (`box.ts`).
//
// A shape that folds creases which lie open (`mv`) is one of a chain: another such shape may follow
// it. Each keeps the last flat state's places and ranks, and carries every angle set so far
// (`motion/chain.ts`).
import { SNAP } from '../constants.ts';
import { boxEnd, readBox, type BoxSpec } from '../box.ts';
import type { BuildContext } from '../dsl/context.ts';
import { mouthEnd, readMouth, type MouthSpec } from '../mouth.ts';
import { pocketsEnd, readPockets, type PocketsSpec } from '../pockets.ts';
import { cloneState, xfOf } from '../state.ts';
import { isUpFacing } from '../geom/iso.ts';
import type {
  Crease,
  CreaseSelect,
  FlatState,
  Mv,
  ShapeBox,
  ShapeMouth,
  ShapePockets,
  ShapeTurn,
  Vec2,
} from '../types.ts';
import { rootLeaf, selectCreases } from './collapse.ts';

/** A crease line `shape` opens and the angle it is folded to, whichever way it is folded now. */
export interface ShapeCrease extends CreaseSelect {
  /** Degrees, 0 < angle < 180: how far the crease stays folded (180 is flat folded). */
  angle: number;
  /** Folds a crease that lies open, as seen from above on the last flat state. */
  mv?: Mv;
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
  /** A strip is pulled up into a box (`box.ts`), alone as well. */
  box?: BoxSpec;
}

export interface ShapeResult {
  /** Crease id → signed angle (the sign of the angle the crease has now). */
  angles: Map<number, number>;
  mouth?: ShapeMouth;
  pockets?: ShapePockets;
  box?: ShapeBox;
}

/** `shape`. Replaces `ctx.state` with a copy that carries the `shape` angles. */
export function applyShape(ctx: BuildContext, spec: ShapeSpec): ShapeResult {
  const state = cloneState(ctx.state);
  if (state.chained || spec.creases.some((c) => c.mv)) return chainShape(ctx, state, spec);
  if (state.shape) {
    throw new Error('shape: only a shape that folds open creases (mv) may be followed by another');
  }
  const root = rootLeaf(ctx, state, spec.root);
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
  let box: ShapeBox | undefined;
  if (spec.box) {
    if (angles.size > 0)
      throw new Error('shape: a box opens alone; name no creases, mouth or pockets with it');
    box = readBox(ctx.facets, state, spec.box, root);
    for (const [id, a] of boxEnd(ctx.facets, ctx.creases, state, box)) angles.set(id, a);
  }
  state.shape = angles;
  for (const [id, a] of angles) state.angle.set(id, a);
  ctx.state = state;
  return {
    angles,
    ...(mouth ? { mouth } : {}),
    ...(pockets ? { pockets } : {}),
    ...(box ? { box } : {}),
  };
}

/** A crease's angle when it is folded by `deg` as seen from above (positive is a valley in front). */
const seen = (state: FlatState, c: Crease, mv: Mv, deg: number): number =>
  (mv === 'valley') === isUpFacing(xfOf(state, c.facets[0])) ? deg : -deg;

/**
 * A shape of a chain: every angle the shapes before it set, with its own over them. A crease with
 * `mv` lies open now and folds that way; one without is folded now and keeps its sign.
 */
function chainShape(ctx: BuildContext, state: FlatState, spec: ShapeSpec): ShapeResult {
  if (spec.turn || spec.mouth || spec.pockets || spec.box)
    throw new Error('shape: a shape that another may follow has no turn, mouth, pockets or box');
  if (state.shape && !state.chained)
    throw new Error('shape: only a shape that folds open creases (mv) may be followed by another');
  rootLeaf(ctx, state, spec.root);
  const angles = new Map(state.shape);
  const named = new Set<number>();
  spec.creases.forEach((sel, k) => {
    if (!(sel.angle > SNAP && sel.angle < 180 - SNAP))
      throw new Error(`shape: crease line ${k + 1} asks for ${sel.angle}°; use 0 < angle < 180`);
    const found = selectCreases(ctx, state, sel).filter(
      (c) => Math.abs(state.angle.get(c.id) ?? 0) < SNAP === (sel.mv !== undefined),
    );
    if (found.length === 0) {
      const kind = sel.mv ? 'crease that lies open' : 'folded crease';
      throw new Error(`shape: crease line ${k + 1} meets no ${kind}`);
    }
    for (const c of found) {
      if (named.has(c.id)) throw new Error(`shape: crease ${c.id} is named twice`);
      named.add(c.id);
      const now = state.angle.get(c.id)!;
      angles.set(c.id, sel.mv ? seen(state, c, sel.mv, sel.angle) : Math.sign(now) * sel.angle);
    }
  });
  state.shape = angles;
  state.chained = true;
  for (const [id, a] of angles) state.angle.set(id, a);
  ctx.state = state;
  return { angles };
}
