// Reverse folds: the tip of a flap folds back along a line, inside out
// between the flap's two halves (inside) or wrapped round them (outside). The flap's layers beyond
// the line reflect across it; the ranks follow a formula, checked by the layer rules, and
// the layer solver orders the flap instead when the formula breaks a rule.
import { SNAP } from '../constants.ts';
import { apply, compose, isUpFacing, reflectAcross } from '../geom/iso.ts';
import { lineThrough, side } from '../geom/line.ts';
import { centroid, containsPoint, overlaps } from '../geom/poly.ts';
import type { BuildContext } from '../dsl/context.ts';
import { buildLayerProblem, checkLayerOrder, solveLayers } from '../layers.ts';
import { cloneState, deriveAngles, facetOf, planePoly, rankOf, xfOf } from '../state.ts';
import type { FlatState, Line, Vec2 } from '../types.ts';
import { joinBeyond, paperBeyond, splitAlong, type Beyond } from './fold.ts';

export interface ReverseSpec {
  /** Plane-space line. */
  line: Line;
  reverse: 'inside' | 'outside';
  /** A paper point on the flap's tip. */
  flap: Vec2;
}

export interface ReverseResult {
  /** The facets that moved (the flap beyond the line). */
  moving: number[];
  /** Who ordered the flap: the formula, or the layer solver when the formula broke a rule. */
  rankedBy: 'formula' | 'solver';
  /** Layer search nodes (0 for the formula). */
  nodes: number;
}

const fmt = (p: Vec2): string => `(${p[0].toFixed(4)}, ${p[1].toFixed(4)})`;

/** Ranks from groups listed front to back (bottom group rank 0); empty groups take no rank. */
function rankMap(groups: number[][]): Map<number, number> {
  const out = new Map<number, number>();
  groups
    .filter((g) => g.length > 0)
    .toReversed()
    .forEach((g, k) => {
      for (const id of g) out.set(id, k);
    });
  return out;
}

/**
 * The flap beyond the line, found before anything is cut: the leaves whose parts beyond the line
 * are joined to the tip's across creases that reach beyond the line, plus any other layers whose
 * parts there lie between them and overlap them (paper inside a flap comes along with it).
 */
function flapLeaves(state: FlatState, beyond: Beyond, tip: number): Set<number> {
  const flap = new Set<number>();
  joinBeyond(beyond, tip, flap);
  for (let grew = true; grew;) {
    grew = false;
    const ranks = [...flap].map((id) => rankOf(state, id));
    const lo = Math.min(...ranks);
    const hi = Math.max(...ranks);
    for (const [id, poly] of beyond.parts) {
      if (flap.has(id)) continue;
      const r = rankOf(state, id);
      if (r <= lo || r >= hi) continue;
      if (![...flap].some((f) => overlaps(poly, beyond.parts.get(f)!))) continue;
      joinBeyond(beyond, id, flap);
      grew = true;
    }
  }
  return flap;
}

/**
 * `reverseFold`. Replaces `ctx.state`. Throws when the tip is on the line, when the
 * flap has no folded spine beyond the line (nothing to reverse), or when no layer order meets the
 * rules.
 */
export function applyReverseFold(ctx: BuildContext, spec: ReverseSpec): ReverseResult {
  const state = cloneState(ctx.state);
  const { line } = spec;

  // The tip and the side it is on.
  const holders = state.leaves
    .filter((id) => containsPoint(facetOf(ctx.facets, id).poly, spec.flap, SNAP))
    .toSorted((a, b) => rankOf(state, b) - rankOf(state, a) || a - b);
  if (holders.length === 0) {
    throw new Error(`reverseFold: the flap point ${fmt(spec.flap)} is not on the paper`);
  }
  const tipAt = apply(xfOf(state, holders[0]!), spec.flap);
  const tipSide = side(line, tipAt);
  if (Math.abs(tipSide) <= SNAP) throw new Error('reverseFold: the flap point lies on the line');
  const past = (p: Vec2): boolean => Math.sign(tipSide) * side(line, p) > SNAP;

  // Each leaf's part beyond the line, and the flap among them. Only the flap's own layers are then
  // cut: a layer of the body that the line merely crosses stays whole.
  const beyond = paperBeyond(ctx, state, line, Math.sign(tipSide));
  const tip = holders.find((id) => beyond.parts.has(id));
  if (tip === undefined) throw new Error('reverseFold: the flap point is not beyond the line');
  const flap = flapLeaves(state, beyond, tip);
  const made = new Set(splitAlong(ctx, state, line, flap));
  const moving = new Set(
    state.leaves.filter(
      (id) => (flap.has(id) || made.has(id)) && past(centroid(planePoly(ctx.facets, state, id))),
    ),
  );

  // The flap's layers (rank values), front to back, split into two halves at the spine: the cut
  // between two neighboring layers whose crossing folded creases lie on the fewest edges (a
  // flap's halves are joined only along its folded edge, perhaps by several nested creases); then
  // the cut whose innermost crossing crease joins the layers closest in the flap's own order (the
  // innermost spine; other paper may lie between the flap's layers); then the fewest crossing
  // creases. An outside fold comes before all that: its tip turns out past the spine, so an edge the
  // tip does not cross is not it (a tip as narrow as the flaps folded into it is closed along both
  // its edges). The rule also finds the halves of a tip that was reversed before (the crane's neck
  // before its head): turned inside out, its spine joins its outermost layers.
  const before = deriveAngles(state, ctx.creases);
  const layers = [...new Set([...moving].map((id) => rankOf(state, id)))].toSorted((a, b) => b - a);
  const folded: { hi: number; lo: number; a: Vec2; b: Vec2 }[] = [];
  for (const c of ctx.creases) {
    if (!moving.has(c.facets[0]) || !moving.has(c.facets[1]) || before.get(c.id) === 0) continue;
    const r0 = rankOf(state, c.facets[0]);
    const r1 = rankOf(state, c.facets[1]);
    const xf = xfOf(state, c.facets[0]);
    folded.push({
      hi: Math.max(r0, r1),
      lo: Math.min(r0, r1),
      a: apply(xf, c.a),
      b: apply(xf, c.b),
    });
  }
  let spine: [number, number] | null = null;
  const index = new Map(layers.map((r, i) => [r, i]));
  const mirror = reflectAcross(line);
  const lands = apply(mirror, tipAt);
  const paper = [...moving].map((id) => centroid(planePoly(ctx.facets, state, id)));
  const pastEdge = (l: Line): boolean =>
    paper.every((p) => side(l, p) * side(l, lands) < 0 && Math.abs(side(l, lands)) > SNAP);
  let best = [Infinity, Infinity, Infinity, Infinity];
  for (let i = 1; i < layers.length; i++) {
    const hi = layers[i - 1]!;
    const lo = layers[i]!;
    const crossing = folded.filter((c) => c.hi >= hi && c.lo <= lo);
    if (crossing.length === 0) continue;
    const edges: Line[] = [];
    for (const c of crossing) {
      const on = (l: Line): boolean =>
        Math.abs(side(l, c.a)) <= SNAP && Math.abs(side(l, c.b)) <= SNAP;
      if (!edges.some(on)) edges.push(lineThrough(c.a, c.b));
    }
    const gap = Math.min(...crossing.map((c) => index.get(c.lo)! - index.get(c.hi)!));
    const wrong = spec.reverse === 'outside' && !edges.some(pastEdge) ? 1 : 0;
    const score = [wrong, edges.length, gap, crossing.length];
    const better = score.findIndex((x, k) => x !== best[k]!);
    if (better >= 0 && score[better]! < best[better]!) {
      best = score;
      spine = [hi, lo];
    }
  }
  if (!spine) {
    throw new Error('reverseFold: the flap has no folded edge (spine) beyond the line to reverse');
  }
  const front = (r: number): boolean => r >= spine[0];

  // Reflect the flap.
  const next = cloneState(state);
  for (const id of moving) next.xf.set(id, compose(mirror, xfOf(state, id)));

  // Target angles. Both facets turn over, so a crease inside the flap flips sign when its two
  // layers keep their order and keeps it when they swap. The halves' reflected pieces nest inside
  // out (the formula's order reverses each half), so a crease between two layers of one half keeps its
  // sign and one joining the halves (the spine) flips. A crease on the line: inside, the front
  // half's still layer lies over its reflected piece and the back half's under; outside the other
  // way round.
  const target = new Map(before);
  const newly: number[] = [];
  for (const c of ctx.creases) {
    const [f, g] = c.facets;
    const mf = moving.has(f);
    const mg = moving.has(g);
    if (mf && mg) {
      const oneHalf = front(rankOf(state, f)) === front(rankOf(state, g));
      target.set(c.id, oneHalf ? before.get(c.id)! : -before.get(c.id)!);
    }
    if (mf === mg) continue;
    const [still, moved] = mf ? [g, f] : [f, g];
    const stillAbove = front(rankOf(state, moved)) === (spec.reverse === 'inside');
    const up = isUpFacing(xfOf(next, still)) ? still : moved;
    const upAbove = (up === still) === stillAbove;
    target.set(c.id, upAbove ? -180 : 180);
    newly.push(c.id);
  }

  // The formula's order, front to back. First in place: every layer keeps its place and the reflected
  // pieces go in next to their still halves (inside: between sk and s(k+1); outside: above s1 and
  // below sn), so paper lying between the flap's layers elsewhere (a body the flap hangs from)
  // stays between them. Then as one block where the flap's first layer was, every other layer
  // behind it.
  const byRank = new Map<number, number[]>();
  for (const id of state.leaves) {
    const r = rankOf(state, id);
    byRank.set(r, [...(byRank.get(r) ?? []), id]);
  }
  const still = (r: number): number[] => byRank.get(r)!.filter((id) => !moving.has(id));
  const moved = (r: number): number[] => byRank.get(r)!.filter((id) => moving.has(id));
  const h1 = layers.filter(front);
  const h2 = layers.filter((r) => !front(r));
  const inside = spec.reverse === 'inside';
  const top = (): number[][] => (inside ? [] : h1.toReversed().map(moved));
  const middle = (): number[][] =>
    inside ? [...h1.toReversed().map(moved), ...h2.toReversed().map(moved)] : [];
  const bottom = (): number[][] => (inside ? [] : h2.toReversed().map(moved));
  const ranksDown = [...byRank.keys()].toSorted((x, y) => y - x);
  const local: number[][] = [];
  for (const r of ranksDown) {
    if (r === layers[0]) local.push(...top());
    local.push(still(r));
    if (r === spine[0]) local.push(...middle());
    if (r === layers.at(-1)) local.push(...bottom());
  }
  const block: number[][] = inside
    ? [...h1.map(still), ...middle(), ...h2.map(still)]
    : [...top(), ...h1.map(still), ...h2.map(still), ...bottom()];
  const flapRanks = new Set(layers);
  const blocked: number[][] = [];
  let placed = false;
  for (const r of ranksDown) {
    if (!flapRanks.has(r)) blocked.push(byRank.get(r)!);
    else if (!placed) {
      blocked.push(...block);
      placed = true;
    }
  }

  // Check each formula against the layer rules; if both break one, let the solver order the flap.
  const problem = buildLayerProblem({
    facets: ctx.facets,
    creases: ctx.creases,
    state: next,
    angles: target,
    prev: state,
    changed: moving,
  });
  let rankedBy: ReverseResult['rankedBy'] = 'formula';
  let nodes = 0;
  const legal = (formula: Map<number, number>): boolean => {
    next.rank = formula;
    const derived = deriveAngles(next, ctx.creases);
    if (!ctx.creases.every((c) => derived.get(c.id) === target.get(c.id))) return false;
    return checkLayerOrder(problem, (id) => formula.get(id)!).length === 0;
  };
  if (!legal(rankMap(local)) && !legal(rankMap(blocked))) {
    const solved = solveLayers(problem, { side: 'front' });
    if (!solved.ok) {
      const why = solved.violations.slice(0, 3).map((v) => `${v.rule}: ${v.message}`);
      throw new Error(
        `reverseFold: no layer order (${solved.reason})${why.length ? `: ${why.join('; ')}` : ''}; ` +
          `an ${spec.reverse} reverse fold must send the tip ${spec.reverse === 'inside' ? 'out through the open edge' : 'out past the spine'}`,
      );
    }
    next.rank = solved.rank;
    rankedBy = 'solver';
    nodes = solved.nodes;
  }
  next.angle = deriveAngles(next, ctx.creases);
  for (const id of newly) {
    const c = ctx.creases.find((x) => x.id === id)!;
    if (c.firstCreasedStep === null) c.firstCreasedStep = ctx.step;
  }
  ctx.state = next;
  return { moving: [...moving], rankedBy, nodes };
}
