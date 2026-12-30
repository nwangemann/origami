// `collapse`: the general multi-crease operation. Split along every new crease
// line through the named layers, set the crease angles (new ones from valley/mountain as seen,
// converted per facet orientation), place every facet by forward kinematics from a root
// facet that stays still, check that the creases close, then find the layer order with the layer
// solver. `place` is a final rigid move of the whole model, recorded as a phase of its own.
import { CLOSURE_GAP, SNAP } from '../constants.ts';

/** A placing rotation closer than this to the identity is no move (largest entry difference). */
const PLACE_SAME = 1e-12;
import {
  apply,
  compose,
  det,
  isoEquals,
  isUpFacing,
  reflectAcross,
  rotateAbout,
} from '../geom/iso.ts';
import { lineThrough, side } from '../geom/line.ts';
import { containsPoint } from '../geom/poly.ts';
import { angleOf, dist, dot, sub } from '../geom/vec.ts';
import type { BuildContext } from '../dsl/context.ts';
import { buildLayerProblem, solveLayers } from '../layers.ts';
import { cloneState, deriveAngles, facetOf, planePoly, rankOf, xfOf } from '../state.ts';
import type {
  CollapseCrease,
  CollapseTrace,
  Crease,
  CreaseSelect,
  Direction,
  FlatState,
  Iso2,
  Line,
  PlaceSpec,
  Vec2,
} from '../types.ts';
import { splitAlong } from './fold.ts';
import { modelCenter } from './global.ts';

export interface CollapseSpec {
  creases: CollapseCrease[];
  /** A paper point on the root facet. */
  root: Vec2;
  flip: CreaseSelect[];
  flatten: CreaseSelect[];
  /** Facet ids bottom to top: checked instead of searched. */
  order?: number[];
  /** Changed facets against still ones: which answer the layer search tries first. */
  side?: 'front' | 'back';
}

export interface CollapseResult {
  trace: CollapseTrace;
  flip: number[];
  flatten: number[];
  /** The crease ids each selection named, in the spec's order: its `creases`, `flip`, `flatten`. */
  selected: { creases: number[][]; flip: number[][]; flatten: number[][] };
}

const fmt = (p: Vec2): string => `(${p[0].toFixed(4)}, ${p[1].toFixed(4)})`;

/** Where the line meets the convex polygon, as parameters along `line.d` from `line.p`; null if it misses. */
function chord(poly: readonly Vec2[], line: Line): [number, number] | null {
  const ts: number[] = [];
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i]!;
    const q = poly[(i + 1) % poly.length]!;
    const sp = side(line, p);
    const sq = side(line, q);
    if (Math.abs(sp) <= SNAP) ts.push(dot(sub(p, line.p), line.d));
    if ((sp > SNAP && sq < -SNAP) || (sp < -SNAP && sq > SNAP)) {
      const t = sp / (sp - sq);
      const x: Vec2 = [p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1])];
      ts.push(dot(sub(x, line.p), line.d));
    }
  }
  if (ts.length < 2) return null;
  const lo = Math.min(...ts);
  const hi = Math.max(...ts);
  return hi - lo > SNAP ? [lo, hi] : null;
}

/** The segment's ends as parameters along the line. */
const segmentRange = (line: Line, seg: [Vec2, Vec2]): [number, number] => {
  const a = dot(sub(seg[0], line.p), line.d);
  const b = dot(sub(seg[1], line.p), line.d);
  return [Math.min(a, b), Math.max(a, b)];
};

/**
 * The leaves a crease line runs through: every leaf the line crosses or runs along, within the
 * segment when one is given. A leaf the segment ends inside is an error (it cannot be split).
 */
function leavesOnLine(ctx: BuildContext, state: FlatState, sel: CreaseSelect): number[] {
  const range = sel.segment ? segmentRange(sel.line, sel.segment) : null;
  const out: number[] = [];
  for (const id of state.leaves) {
    const c = chord(planePoly(ctx.facets, state, id), sel.line);
    if (!c) continue;
    if (range) {
      if (c[1] <= range[0] + SNAP || c[0] >= range[1] - SNAP) continue;
      if (c[0] < range[0] - SNAP || c[1] > range[1] + SNAP) {
        throw new Error(
          `collapse: the crease segment ends inside facet ${id}; end it on an edge or a crease`,
        );
      }
    }
    out.push(id);
  }
  return out;
}

/**
 * The layers a crease line names (`layers`, read for a crease that runs through a stack):
 * a layer is a set of leaves on the line joined by flat (0°) creases. `all` takes every leaf on the
 * line; `top` / `bottom` the layer of the highest / lowest leaf; `{ top: n }` the n highest
 * layers; `{ through }` the layers holding those paper points.
 */
function layerSet(ctx: BuildContext, state: FlatState, sel: CreaseSelect): Set<number> {
  const on = leavesOnLine(ctx, state, sel);
  if (on.length === 0) throw new Error('collapse: a crease line misses the paper');
  const { layers } = sel;
  if (layers === 'all') return new Set(on);
  const inSet = new Set(on);
  const next = new Map<number, number[]>(on.map((id) => [id, []]));
  for (const c of ctx.creases) {
    const [f, g] = c.facets;
    if (!inSet.has(f) || !inSet.has(g) || (state.angle.get(c.id) ?? 0) !== 0) continue;
    next.get(f)!.push(g);
    next.get(g)!.push(f);
  }
  const compOf = new Map<number, number[]>();
  for (const start of on) {
    if (compOf.has(start)) continue;
    const comp: number[] = [];
    const stack = [start];
    compOf.set(start, comp);
    while (stack.length) {
      const id = stack.pop()!;
      comp.push(id);
      for (const n of next.get(id)!) {
        if (compOf.has(n)) continue;
        compOf.set(n, comp);
        stack.push(n);
      }
    }
  }
  const out = new Set<number>();
  const take = (id: number): void => {
    for (const x of compOf.get(id)!) out.add(x);
  };
  if (typeof layers === 'object' && 'through' in layers) {
    for (const p of layers.through) {
      const hit = on.find((id) => containsPoint(facetOf(ctx.facets, id).poly, p, SNAP));
      if (hit === undefined) {
        throw new Error(`collapse: paper point ${fmt(p)} is not on the crease line's layers`);
      }
      take(hit);
    }
    return out;
  }
  const byRank = on.toSorted((a, b) => rankOf(state, a) - rankOf(state, b) || a - b);
  if (layers === 'bottom') {
    take(byRank[0]!);
    return out;
  }
  const n = layers === 'top' ? 1 : layers.top;
  const seen = new Set<number[]>();
  for (const id of byRank.toReversed()) {
    const comp = compOf.get(id)!;
    if (seen.has(comp)) continue;
    if (seen.size >= n) break;
    seen.add(comp);
    take(id);
  }
  return out;
}

/** True when `id` is in `roots` or descends from one of them. */
function descendsFrom(ctx: BuildContext, id: number, roots: ReadonlySet<number>): boolean {
  let cur: number | null = id;
  while (cur !== null) {
    if (roots.has(cur)) return true;
    cur = facetOf(ctx.facets, cur).parent;
  }
  return false;
}

/** The current creases on the selection's line (and segment) whose two facets are both in `set`. */
function creasesOn(
  ctx: BuildContext,
  state: FlatState,
  sel: CreaseSelect,
  set: ReadonlySet<number>,
): Crease[] {
  const range = sel.segment ? segmentRange(sel.line, sel.segment) : null;
  return ctx.creases.filter((c) => {
    if (!descendsFrom(ctx, c.facets[0], set) || !descendsFrom(ctx, c.facets[1], set)) return false;
    const xf = xfOf(state, c.facets[0]);
    const a = apply(xf, c.a);
    const b = apply(xf, c.b);
    if (Math.abs(side(sel.line, a)) > SNAP || Math.abs(side(sel.line, b)) > SNAP) return false;
    if (!range) return true;
    const [lo, hi] = segmentRange(sel.line, [a, b]);
    return lo >= range[0] - SNAP && hi <= range[1] + SNAP;
  });
}

/**
 * The current creases a selection names (of a `collapse` or a `shape`): those whose plane image lies on the
 * line (within the segment), between two facets of the chosen layers.
 */
export function selectCreases(ctx: BuildContext, state: FlatState, sel: CreaseSelect): Crease[] {
  return creasesOn(ctx, state, sel, layerSet(ctx, state, sel));
}

/** The leaf holding the root paper point: the highest-ranked one, then the lowest id. */
export function rootLeaf(ctx: BuildContext, state: FlatState, p: Vec2): number {
  const hits = state.leaves
    .filter((id) => containsPoint(facetOf(ctx.facets, id).poly, p, SNAP))
    .toSorted((a, b) => rankOf(state, b) - rankOf(state, a) || a - b);
  if (hits.length === 0) throw new Error(`collapse: the root point ${fmt(p)} is not on the paper`);
  return hits[0]!;
}

/**
 * `collapse`. Replaces `ctx.state`. Throws, naming the crease, when the creases do not
 * close (the assignment is not flat-foldable) and when no layer order meets the layer rules.
 */
export function applyCollapse(ctx: BuildContext, spec: CollapseSpec): CollapseResult {
  const state = cloneState(ctx.state);

  // 1. Split along every crease line through its layers (chosen before any split).
  const sets = spec.creases.map((c) => layerSet(ctx, state, c));
  spec.creases.forEach((c, k) => {
    const only = new Set(state.leaves.filter((id) => descendsFrom(ctx, id, sets[k]!)));
    splitAlong(ctx, state, c.line, only);
  });

  // 2. Angles: existing creases keep theirs; listed lines get ±180 from valley/mountain as seen.
  const before = deriveAngles(state, ctx.creases);
  const target = new Map(before);
  const assigned = new Map<number, number>();
  const set = (c: Crease, angle: number, why: string): void => {
    const had = assigned.get(c.id);
    if (had !== undefined && had !== angle) {
      throw new Error(`collapse: crease ${c.id} is given ${had}° and ${angle}° (${why})`);
    }
    assigned.set(c.id, angle);
    target.set(c.id, angle);
  };
  const selected: CollapseResult['selected'] = { creases: [], flip: [], flatten: [] };
  spec.creases.forEach((sel, k) => {
    const found = creasesOn(ctx, state, sel, sets[k]!);
    if (found.length === 0) throw new Error(`collapse: crease line ${k + 1} meets no crease`);
    selected.creases.push(found.map((c) => c.id));
    for (const c of found) {
      if (before.get(c.id) !== 0) {
        throw new Error(
          `collapse: crease ${c.id} on crease line ${k + 1} is already folded; name it in flip or flatten`,
        );
      }
      // Valley as seen on an up-facing facet is +180; on a down-facing facet −180.
      const up = isUpFacing(xfOf(state, c.facets[0]));
      set(c, (sel.mv === 'valley') === up ? 180 : -180, `crease line ${k + 1}`);
    }
  });
  const flip: number[] = [];
  const flatten: number[] = [];
  for (const [list, out, kind] of [
    [spec.flip, flip, 'flip'],
    [spec.flatten, flatten, 'flatten'],
  ] as const) {
    list.forEach((sel, k) => {
      const found = creasesOn(ctx, state, sel, layerSet(ctx, state, sel)).filter(
        (c) => before.get(c.id) !== 0,
      );
      if (found.length === 0) throw new Error(`collapse: ${kind} ${k + 1} meets no folded crease`);
      selected[kind].push(found.map((c) => c.id));
      for (const c of found) {
        set(c, kind === 'flip' ? -before.get(c.id)! : 0, `${kind} ${k + 1}`);
        out.push(c.id);
      }
    });
  }

  // 3. Forward kinematics, breadth-first from the root over facet adjacency.
  const root = rootLeaf(ctx, state, spec.root);
  const byFacet = new Map<number, Crease[]>(state.leaves.map((id) => [id, []]));
  for (const c of ctx.creases) {
    byFacet.get(c.facets[0])!.push(c);
    byFacet.get(c.facets[1])!.push(c);
  }
  const xf = new Map<number, Iso2>([[root, { ...xfOf(state, root) }]]);
  const tree: CollapseTrace['tree'] = [];
  const queue = [root];
  for (let qi = 0; qi < queue.length; qi++) {
    const f = queue[qi]!;
    const pf = xf.get(f)!;
    for (const c of byFacet.get(f)!) {
      const g = c.facets[0] === f ? c.facets[1] : c.facets[0];
      if (xf.has(g)) continue;
      const angle = target.get(c.id) ?? 0;
      const mirror = reflectAcross(lineThrough(apply(pf, c.a), apply(pf, c.b)));
      xf.set(g, angle === 0 ? { ...pf } : compose(mirror, pf));
      tree.push({ facet: g, parent: f, crease: c.id, angle });
      queue.push(g);
    }
  }
  const lost = state.leaves.filter((id) => !xf.has(id));
  if (lost.length)
    throw new Error(`collapse: facets ${lost.join(', ')} are not joined to the root`);

  // 4. Closure: both facets of every crease put its ends in the same place, and g lies where the
  // crease's angle says it should from f (reflected across it, or not). The ends alone cannot see
  // a crease whose two facets face the same way across a ±180 crease: the mismatch is then the
  // reflection across the crease itself, which fixes its ends.
  let closureGap = 0;
  const open: string[] = [];
  for (const c of ctx.creases) {
    const [f, g] = c.facets;
    const xf0 = xf.get(f)!;
    const xg = xf.get(g)!;
    const angle = target.get(c.id) ?? 0;
    const want =
      angle === 0
        ? xf0
        : compose(reflectAcross(lineThrough(apply(xf0, c.a), apply(xf0, c.b))), xf0);
    let ends = 0;
    for (const p of [c.a, c.b]) ends = Math.max(ends, dist(apply(xf0, p), apply(xg, p)));
    let body = 0;
    for (const p of facetOf(ctx.facets, g).poly)
      body = Math.max(body, dist(apply(want, p), apply(xg, p)));
    const gap = Math.max(ends, body);
    closureGap = Math.max(closureGap, gap);
    if (gap > CLOSURE_GAP) {
      const what =
        ends > CLOSURE_GAP
          ? `its ends lie ${ends.toExponential(2)} apart`
          : `facet ${g} lies ${body.toExponential(2)} from where the angle puts it`;
      open.push(`crease ${c.id} ${fmt(c.a)}–${fmt(c.b)} at ${angle}° (${what})`);
    }
  }
  if (open.length) {
    throw new Error(
      `collapse: the creases do not close, so the assignment is not flat-foldable: ${open.slice(0, 4).join('; ')}${open.length > 4 ? `; and ${open.length - 4} more` : ''}`,
    );
  }

  // 5. Layer order: the changed facets, the others keeping their relative order.
  const next: FlatState = {
    leaves: [...state.leaves],
    xf,
    rank: new Map(state.rank),
    angle: target,
  };
  const problem = buildLayerProblem({
    facets: ctx.facets,
    creases: ctx.creases,
    state: next,
    angles: target,
    prev: state,
  });
  const solved = solveLayers(problem, {
    side: spec.side ?? 'front',
    ...(spec.order ? { order: spec.order } : {}),
  });
  if (!solved.ok) {
    const why = solved.violations.slice(0, 3).map((v) => `${v.rule}: ${v.message}`);
    throw new Error(
      `collapse: no layer order (${solved.reason})${why.length ? `: ${why.join('; ')}` : ''}`,
    );
  }
  next.rank = solved.rank;
  next.angle = deriveAngles(next, ctx.creases);
  for (const c of ctx.creases) {
    if (next.angle.get(c.id) !== target.get(c.id)) {
      throw new Error(
        `collapse: crease ${c.id} should be ${target.get(c.id)}° but the order gives ${next.angle.get(c.id)}°`,
      );
    }
    if (c.firstCreasedStep === null && next.angle.get(c.id) !== 0) c.firstCreasedStep = ctx.step;
  }

  ctx.state = next;
  return {
    flip,
    flatten,
    selected,
    trace: {
      root,
      tree,
      closureGap,
      assigned: [...assigned],
      changed: problem.changed.size,
      nodes: solved.nodes,
    },
  };
}

const DIRECTIONS: Record<Direction, Vec2> = {
  up: [0, 1],
  down: [0, -1],
  left: [-1, 0],
  right: [1, 0],
};

/** The plane image of a paper point: the top layer's, when its images differ. */
function imageOf(ctx: BuildContext, p: Vec2): Vec2 {
  const hits = ctx.state.leaves
    .filter((id) => containsPoint(facetOf(ctx.facets, id).poly, p, SNAP))
    .toSorted((a, b) => rankOf(ctx.state, b) - rankOf(ctx.state, a) || a - b);
  if (hits.length === 0) throw new Error(`place: the point ${fmt(p)} is not on the paper`);
  return apply(xfOf(ctx.state, hits[0]!), p);
}

/** True when the highest facet shows the paper's front (det > 0: front up). */
export function topShowsFront(ctx: BuildContext): boolean {
  const top = ctx.state.leaves.reduce((a, b) =>
    rankOf(ctx.state, b) > rankOf(ctx.state, a) ? b : a,
  );
  return det(xfOf(ctx.state, top)) > 0;
}

/** True when `place` must turn the model over first: its top shows the other face. */
export const placeNeedsTurn = (ctx: BuildContext, spec: PlaceSpec): boolean =>
  spec.face !== undefined && topShowsFront(ctx) !== (spec.face === 'front');

/**
 * `place`, after any turn-over: rotate the model about its center so the point's
 * image lies in the named direction from the center. Returns the rotation, or null (and leaves
 * the state alone) when it turns by nearly nothing.
 */
export function applyPlaceTurn(ctx: BuildContext, spec: PlaceSpec): Iso2 | null {
  const center = modelCenter(ctx);
  const d = sub(imageOf(ctx, spec.point), center);
  if (Math.hypot(d[0], d[1]) <= SNAP) {
    throw new Error('place: the point lies at the model center, so it points nowhere');
  }
  const want = DIRECTIONS[spec.to];
  const rad = Math.atan2(want[1], want[0]) - Math.atan2(d[1], d[0]);
  const turn = rotateAbout(center, angleOf([Math.cos(rad), Math.sin(rad)]));
  if (isoEquals(turn, { a: 1, b: 0, c: 0, d: 1, tx: 0, ty: 0 }, PLACE_SAME)) return null;
  const state = cloneState(ctx.state);
  for (const id of state.leaves) state.xf.set(id, compose(turn, xfOf(state, id)));
  ctx.state = state;
  return turn;
}
