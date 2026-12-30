// Transition classification: compare a phase's `from` and `to` states (on
// the final topology) and say how the paper moves between them: not at all, as one rigid move of
// the whole model, as one or several rigid hinges, or in a way no rigid motion describes.
import { SNAP } from '../constants.ts';
import { apply, compose, det, invert, isoEquals } from '../geom/iso.ts';
import { sameLine, side } from '../geom/line.ts';
import { centroid, overlaps } from '../geom/poly.ts';
import { angleOf, normalize } from '../geom/vec.ts';
import { planePoly, rankOf, xfOf } from '../state.ts';
import type {
  Crease,
  Facet,
  FlatState,
  HingeGroup,
  Iso2,
  Line,
  Mv,
  Op,
  Transition,
  Vec2,
} from '../types.ts';
import { creaseSegment, inferMv } from './creases.ts';
import { openShape } from './shapes.ts';

/** Transforms closer than this (largest entry difference) are the same move. */
const SAME_MOVE = 1e-9;

const isIdentity = (m: Iso2): boolean =>
  isoEquals(m, { a: 1, b: 0, c: 0, d: 1, tx: 0, ty: 0 }, SAME_MOVE);

/**
 * The mirror line of a reflection (det −1 isometry), or null when `m` is not a reflection with
 * fixed points (a glide reflection has none).
 */
export function reflectionAxis(m: Iso2): Line | null {
  if (det(m) > 0) return null;
  // The linear part is a reflection across direction d with angle φ/2, where [a, b; c, d] =
  // [cos φ, sin φ; sin φ, −cos φ].
  const phi = angleOf([m.a, m.c]);
  const d: Vec2 = [Math.cos(phi / 2), Math.sin(phi / 2)];
  // Fixed points satisfy (I − L)p = t; the midpoint of any point and its image is on the axis.
  const p: Vec2 = [m.tx / 2, m.ty / 2];
  // A glide moves the midpoint along d; require the midpoint to be fixed.
  const q = apply(m, p);
  if (Math.hypot(q[0] - p[0], q[1] - p[1]) > SNAP) return null;
  return { p, d: normalize(d) };
}

/** The move that takes a facet from its `from` place to its `to` place: `to ∘ from⁻¹`. */
export const moveOf = (from: FlatState, to: FlatState, id: number): Iso2 =>
  compose(xfOf(to, id), invert(xfOf(from, id)));

const opMv = (op: Op): Mv | undefined =>
  op.kind === 'fold' || op.kind === 'foldUnfold' || op.kind === 'tuck' ? op.mv : undefined;

/** The flaps of a hinge group: its facets, joined by the creases between them that do not change. */
function flapsOf(
  ids: readonly number[],
  creases: readonly Crease[],
  changed: readonly Crease[],
): number[][] {
  const flap = new Map(ids.map((id) => [id, id]));
  const top = (id: number): number => {
    let at = id;
    while (flap.get(at) !== at) at = flap.get(at)!;
    return at;
  };
  for (const c of creases) {
    const [f, g] = c.facets;
    if (flap.has(f) && flap.has(g) && !changed.includes(c)) flap.set(top(f), top(g));
  }
  const out = new Map<number, number[]>();
  for (const id of ids) out.set(top(id), [...(out.get(top(id)) ?? []), id]);
  return [...out.values()];
}

/**
 * The sense one flap of a hinge group shows by itself, or null when it shows none: valley when
 * it ends over all the still paper it covers, mountain when under all of it, judged in the `to`
 * state, or in `from` when it covers none in `to`.
 */
function senseOf(
  facets: readonly Facet[],
  from: FlatState,
  to: FlatState,
  moving: ReadonlySet<number>,
  flap: readonly number[],
): Mv | null {
  for (const state of [to, from]) {
    let above = 0;
    let below = 0;
    for (const m of flap) {
      const poly = planePoly(facets, state, m);
      for (const s of state.leaves) {
        if (moving.has(s) || !overlaps(poly, planePoly(facets, state, s))) continue;
        if (rankOf(state, m) > rankOf(state, s)) above++;
        else below++;
      }
    }
    if (above > 0 && below > 0) return null;
    if (above + below > 0) return above > 0 ? 'valley' : 'mountain';
  }
  return null;
}

/**
 * Classify one phase. Both states must be on the same leaves (the final topology).
 * - `none`: nothing moves and no crease angle changes.
 * - `global`: every facet moves by the same rigid move.
 * - `hinge`: the moving facets are all reflected across one line, and every changed crease lies
 *   on it.
 * - `hinges`: several such groups on different lines, sharing no facet or changed crease; or on
 *   one line, when flaps there turn opposite ways, one to the front and one to the back.
 * - `open`: a `shape` whose named creases hinge rigid flaps on the root's part, or that opens a mouth or pockets (`shapes.ts`).
 * - `solved`: anything else, and every `tuck` (the pocket's cover must lift). No rigid motion
 *   describes it; once the model is whole, `chooseTracks` (`tracks.ts`) makes it `guided` where
 *   a guide applies and leaves the rest to the solver.
 */
export function classifyPhase(
  facets: readonly Facet[],
  creases: readonly Crease[],
  op: Op,
  from: FlatState,
  to: FlatState,
): Transition {
  const moves = new Map(from.leaves.map((id) => [id, moveOf(from, to, id)]));
  const changed = from.leaves.filter((id) => !isIdentity(moves.get(id)!));
  const changedCreases = creases.filter(
    (c) => Math.abs((from.angle.get(c.id) ?? 0) - (to.angle.get(c.id) ?? 0)) > SNAP,
  );
  // A shape ends non-flat: rigid flaps opening on hinges, the paper turning up
  // whole, a mouth, or pockets round a center. No other motion ends in a shape.
  if (op.kind === 'shape') {
    const open = openShape(facets, creases, op, from);
    if (!open) {
      throw new Error(
        'shape: its named creases do not cut the paper into flaps that turn rigidly, so no ' +
          'motion makes it',
      );
    }
    return open;
  }
  if (changed.length === 0 && changedCreases.length === 0) return { kind: 'none' };
  // A tuck is a reflection, but its flap ends under a layer that stays: a rigid hinge would pass
  // through the pocket's cover, which must lift to let it in.
  if (op.kind === 'tuck') return { kind: 'solved' };

  if (changed.length === from.leaves.length) {
    const first = moves.get(changed[0]!)!;
    if (changed.every((id) => isoEquals(moves.get(id)!, first, SAME_MOVE))) {
      const motion =
        op.kind === 'rotate' ? 'rotate' : op.kind === 'turnOver' ? 'turnOver' : 'place';
      return { kind: 'global', motion, move: first };
    }
  }

  // Group the moving facets by their move; each group must be a reflection across a line.
  const groups: { move: Iso2; line: Line; ids: number[] }[] = [];
  for (const id of changed) {
    const m = moves.get(id)!;
    const g = groups.find((x) => isoEquals(x.move, m, SAME_MOVE));
    if (g) {
      g.ids.push(id);
      continue;
    }
    const line = reflectionAxis(m);
    if (!line) return { kind: 'solved' };
    groups.push({ move: m, line, ids: [id] });
  }

  for (let i = 0; i < groups.length; i++) {
    for (let j = i + 1; j < groups.length; j++) {
      if (sameLine(groups[i]!.line, groups[j]!.line, SNAP)) return { kind: 'solved' };
    }
  }

  // Flaps that are mirrored in one line need not turn the same way: of two brims, one comes up
  // in front and one behind. A fold names its sense; elsewhere each flap (the group's facets
  // joined by creases that stay as they are) shows its own, and a group whose flaps disagree is
  // parted into one hinge for each sense.
  const authored = opMv(op);
  const parts: { line: Line; mv: Mv; ids: number[] }[] = [];
  for (const g of groups) {
    const moving = new Set(g.ids);
    const mv = authored ?? inferMv(facets, from, to, moving);
    const senses = authored
      ? []
      : flapsOf(g.ids, creases, changedCreases).map(
          (flap) => [flap, senseOf(facets, from, to, moving, flap)] as const,
        );
    const against = senses.filter(([, sense]) => sense !== null && sense !== mv);
    if (against.length === 0) {
      parts.push({ line: g.line, mv, ids: g.ids });
      continue;
    }
    const other = new Set(against.flatMap(([flap]) => flap));
    parts.push({ line: g.line, mv, ids: g.ids.filter((id) => !other.has(id)) });
    parts.push({
      line: g.line,
      mv: mv === 'valley' ? 'mountain' : 'valley',
      ids: g.ids.filter((id) => other.has(id)),
    });
  }

  // Every changed crease lies on the line of the one hinge that holds one of its facets.
  const partCreases = parts.map(() => [] as number[]);
  for (const c of changedCreases) {
    const [a, b] = creaseSegment(from, c);
    const owners = parts
      .map((g, i) =>
        Math.abs(side(g.line, a)) <= SNAP &&
        Math.abs(side(g.line, b)) <= SNAP &&
        (parts.length === groups.length || c.facets.some((id) => g.ids.includes(id)))
          ? i
          : -1,
      )
      .filter((i) => i >= 0);
    if (owners.length !== 1) return { kind: 'solved' };
    partCreases[owners[0]!]!.push(c.id);
  }

  const hinges: HingeGroup[] = parts.map((g, i) => {
    // Direct the line so the moving facets start on its left.
    const c = centroid(planePoly(facets, from, g.ids[0]!));
    const line: Line =
      side(g.line, c) >= 0 ? g.line : { p: g.line.p, d: [-g.line.d[0], -g.line.d[1]] };
    return { line, mv: g.mv, moving: g.ids, creases: partCreases[i]! };
  });
  if (hinges.length === 1) return { kind: 'hinge', group: hinges[0]! };
  return { kind: 'hinges', groups: hinges };
}
