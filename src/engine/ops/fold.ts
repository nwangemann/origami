// The fold operation: select the moving layers, split them
// along the line, reflect them across it, re-rank, and warn when a stationary layer blocks the way.
import { SNAP } from '../constants.ts';
import { apply, applyLine, compose, invert, reflectAcross } from '../geom/iso.ts';
import { intersectLines, lineThrough, side } from '../geom/line.ts';
import { centroid, containsPoint, overlaps, splitConvex } from '../geom/poly.ts';
import { dist, dot } from '../geom/vec.ts';
import type { BuildContext } from '../dsl/context.ts';
import { cloneState, facetOf, planePoly, rankOf, withDerivedAngles, xfOf } from '../state.ts';
import type { Crease, FlatState, FoldSpec, LayerSelect, Line, Vec2 } from '../types.ts';

export interface FoldResult {
  /** The facets that moved (leaves of the new state). */
  moving: number[];
  /** The facets made by splitting along the line. */
  made: number[];
}

/** The ends of a paper polygon's edge that lies on `line`, ordered along it. */
function chordOn(poly: readonly Vec2[], line: Line): [Vec2, Vec2] {
  const on = poly.filter((p) => Math.abs(side(line, p)) <= SNAP);
  const sorted = on.toSorted((p, q) => dot(p, line.d) - dot(q, line.d));
  if (sorted.length < 2) throw new Error('fold: a split left no shared edge');
  return [sorted[0]!, sorted.at(-1)!];
}

/**
 * Hand an existing crease of facet `f` to the child that holds it, splitting the crease where
 * the split line crosses it. Returns the new crease when one is made.
 */
function reassignCrease(
  ctx: BuildContext,
  c: Crease,
  f: number,
  paperLine: Line,
  left: number,
  right: number,
): Crease | null {
  const slot = c.facets[0] === f ? 0 : 1;
  const sa = side(paperLine, c.a);
  const sb = side(paperLine, c.b);
  if (sa >= -SNAP && sb >= -SNAP) {
    c.facets[slot] = left;
    return null;
  }
  if (sa <= SNAP && sb <= SNAP) {
    c.facets[slot] = right;
    return null;
  }
  const x = ctx.registry.snap(intersectLines(lineThrough(c.a, c.b), paperLine)!);
  const tail: Crease = {
    id: ctx.nextCreaseId++,
    a: x,
    b: c.b,
    facets: [...c.facets],
    firstCreasedStep: c.firstCreasedStep,
  };
  ctx.creaseOrigin.set(tail.id, c.id);
  c.b = x;
  c.facets[slot] = sa > 0 ? left : right;
  tail.facets[slot] = sb > 0 ? left : right;
  return tail;
}

/**
 * Split every leaf whose plane image the line crosses (only those in `only`, when given);
 * returns the new facets' ids.
 */
export function splitAlong(
  ctx: BuildContext,
  state: FlatState,
  line: Line,
  only?: ReadonlySet<number>,
): number[] {
  const made: number[] = [];
  const before = state.leaves.slice(); // the loop splices state.leaves
  for (const f of before) {
    if (only && !only.has(f)) continue;
    const xf = xfOf(state, f);
    const paperLine = applyLine(invert(xf), line);
    const [l, r] = splitConvex(facetOf(ctx.facets, f).poly, paperLine, ctx.registry);
    if (l.length === 0 || r.length === 0) continue;
    const left = ctx.facets.length;
    const right = left + 1;
    ctx.facets.push({ id: left, poly: l, parent: f }, { id: right, poly: r, parent: f });
    const rank = rankOf(state, f);
    state.leaves.splice(state.leaves.indexOf(f), 1, left, right);
    state.xf.delete(f);
    state.rank.delete(f);
    for (const id of [left, right]) {
      state.xf.set(id, { ...xf });
      state.rank.set(id, rank);
    }
    const added: Crease[] = [];
    for (const c of ctx.creases) {
      if (c.facets[0] !== f && c.facets[1] !== f) continue;
      const tail = reassignCrease(ctx, c, f, paperLine, left, right);
      if (tail) added.push(tail);
    }
    const [a, b] = chordOn(l, paperLine);
    added.push({ id: ctx.nextCreaseId++, a, b, facets: [left, right], firstCreasedStep: null });
    ctx.creases.push(...added);
    made.push(left, right);
  }
  return made;
}

/** True when the facet's plane image has an edge of positive length on the line. */
function touchesLine(poly: readonly Vec2[], line: Line): boolean {
  const on = poly.filter((p) => Math.abs(side(line, p)) <= SNAP);
  return on.some((p) => on.some((q) => dist(p, q) > SNAP));
}

/** The paper beyond a line in a state, found by clipping: nothing is cut. */
export interface Beyond {
  /** Per leaf that reaches beyond the line: its part there, in plane space. */
  parts: Map<number, Vec2[]>;
  /** Those leaves' neighbors among them, across creases that reach beyond the line. */
  next: Map<number, number[]>;
}

/** Each leaf's part on side `sign` of the line (+1 left, −1 right), and how the parts join. */
export function paperBeyond(ctx: BuildContext, state: FlatState, line: Line, sign: number): Beyond {
  const past = (p: Vec2): boolean => sign * side(line, p) > SNAP;
  const parts = new Map<number, Vec2[]>();
  for (const id of state.leaves) {
    const [left, right] = splitConvex(planePoly(ctx.facets, state, id), line);
    const part = sign > 0 ? left : right;
    if (part.length > 0 && past(centroid(part))) parts.set(id, part);
  }
  const next = new Map<number, number[]>([...parts.keys()].map((id) => [id, []]));
  for (const c of ctx.creases) {
    const [f, g] = c.facets;
    if (!parts.has(f) || !parts.has(g)) continue;
    const xf = xfOf(state, f);
    if (!past(apply(xf, c.a)) && !past(apply(xf, c.b))) continue;
    next.get(f)!.push(g);
    next.get(g)!.push(f);
  }
  return { parts, next };
}

/** Adds `start` and every leaf whose paper beyond the line is joined to its own. */
export function joinBeyond({ next }: Beyond, start: number, into: Set<number>): void {
  const stack = [start];
  while (stack.length) {
    const id = stack.pop()!;
    if (into.has(id)) continue;
    into.add(id);
    stack.push(...next.get(id)!);
  }
}

/** The leaves whose paper beyond the line moves. */
function selectLayers(
  state: FlatState,
  beyond: Beyond,
  line: Line,
  layers: LayerSelect,
): Set<number> {
  const { parts } = beyond;
  if (layers === 'all') return new Set(parts.keys());
  const out = new Set<number>();
  if (typeof layers === 'object' && 'through' in layers) {
    for (const p of layers.through) {
      const hit = [...parts].find(([id, part]) =>
        containsPoint(part, apply(xfOf(state, id), p), SNAP),
      );
      if (!hit) throw new Error(`fold: paper point (${p[0]}, ${p[1]}) is not on the moving side`);
      joinBeyond(beyond, hit[0], out);
    }
    return out;
  }
  const touching = [...parts]
    .filter(([, part]) => touchesLine(part, line))
    .map(([id]) => id)
    .toSorted((a, b) => rankOf(state, a) - rankOf(state, b) || a - b);
  if (touching.length === 0) throw new Error('fold: no layer on the moving side meets the line');
  const seeds =
    layers === 'bottom'
      ? [touching[0]!]
      : touching.toReversed().slice(0, layers === 'top' ? 1 : layers.top);
  for (const id of seeds) joinBeyond(beyond, id, out);
  return out;
}

/** Ranks 0… for the distinct rank values of `ids`, ascending (or descending), ties kept. */
function denseRanks(
  state: FlatState,
  ids: readonly number[],
  descending: boolean,
): Map<number, number> {
  const values = [...new Set(ids.map((id) => rankOf(state, id)))].toSorted((a, b) =>
    descending ? b - a : a - b,
  );
  const index = new Map(values.map((v, i) => [v, i]));
  return new Map(ids.map((id) => [id, index.get(rankOf(state, id))!]));
}

/**
 * Fold: find the chosen layers on the moving side, split them along the line, reflect them
 * across it, and stack them on top (valley) or underneath (mountain) in reversed order. A layer
 * the line merely crosses stays whole: a cut there would never fold. Replaces `ctx.state`; creases
 * opened along the line record `ctx.step` as their first folded step.
 */
export function applyFold(ctx: BuildContext, spec: FoldSpec): FoldResult {
  const state = cloneState(ctx.state);
  const { line } = spec;
  const sign = spec.side === 'left' ? 1 : -1;
  const beyond = paperBeyond(ctx, state, line, sign);
  const { parts } = beyond;
  if (parts.size === 0) throw new Error('fold: no paper on the moving side of the line');
  const chosen = selectLayers(state, beyond, line, spec.layers);
  const valley = spec.mv === 'valley';

  // Blocked: a stationary layer on the moving side lies over (valley) or under
  // (mountain) part of what moves, so the moving layers would pass through it.
  const blockers = [...parts.keys()].filter(
    (s) =>
      !chosen.has(s) &&
      [...chosen].some(
        (m) =>
          (valley ? rankOf(state, s) > rankOf(state, m) : rankOf(state, s) < rankOf(state, m)) &&
          overlaps(parts.get(s)!, parts.get(m)!),
      ),
  );
  if (blockers.length > 0) {
    ctx.warnings.push({
      step: ctx.step,
      kind: 'blocked',
      message: `${blockers.length} stationary layer(s) lie ${valley ? 'over' : 'under'} the moving layers`,
    });
  }

  const made = splitAlong(ctx, state, line, chosen);
  const cut = new Set(made);
  const moving = state.leaves.filter(
    (id) =>
      (chosen.has(id) || cut.has(id)) &&
      sign * side(line, centroid(planePoly(ctx.facets, state, id))) > SNAP,
  );
  const inM = new Set(moving);

  const mirror = reflectAcross(line);
  for (const id of moving) state.xf.set(id, compose(mirror, xfOf(state, id)));
  const staying = state.leaves.filter((id) => !inM.has(id));
  const movedRanks = denseRanks(state, moving, true);
  const stayRanks = denseRanks(state, staying, false);
  const stayTop = staying.length ? Math.max(...stayRanks.values()) + 1 : 0;
  const movedTop = moving.length ? Math.max(...movedRanks.values()) + 1 : 0;
  for (const [id, r] of stayRanks) state.rank.set(id, valley ? r : r + movedTop);
  for (const [id, r] of movedRanks) state.rank.set(id, valley ? r + stayTop : r);

  for (const c of ctx.creases) {
    if (c.firstCreasedStep === null && inM.has(c.facets[0]) !== inM.has(c.facets[1])) {
      c.firstCreasedStep = ctx.step;
    }
  }
  ctx.state = withDerivedAngles(state, ctx.creases);
  return { moving, made };
}
