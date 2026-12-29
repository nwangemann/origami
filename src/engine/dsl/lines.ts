// DSL lines: the Huzita–Hatori axioms 1–5, a line at an angle, and lines
// read off the current outline. Every line is directed; the moving side of a fold can be named by
// a landmark, so the direction only matters to `side: 'left' | 'right'` in the plane.
import { EPS, SNAP } from '../constants.ts';
import { apply, det, invert } from '../geom/iso.ts';
import { lineAt as lineAtDeg, lineThrough, project, sameLine, side } from '../geom/line.ts';
import { containsPoint } from '../geom/poly.ts';
import {
  add,
  cross,
  dist,
  dot,
  mid as midPoint,
  normalize,
  perp as perpVec,
  scale,
  sub,
} from '../geom/vec.ts';
import { planePoly, rankOf, stateBounds, xfOf } from '../state.ts';
import type { Line, Vec2 } from '../types.ts';
import type { BuildContext, LineRef, PointRef } from './context.ts';

/** How far outside an edge the outline probe looks (plane units). */
const PROBE = SNAP * 10;

/** The fold that takes `p` onto `q`: the perpendicular bisector, directed so `p` is on its left. */
function bisectorOf(p: Vec2, q: Vec2): Line {
  return { p: midPoint(p, q), d: normalize(perpVec(sub(q, p))) };
}

/** Through `p` and `q`, directed from `p` to `q` (axiom 1). */
export function line(p: PointRef, q: PointRef): LineRef {
  const label = `line(${p.label}, ${q.label})`;
  return {
    kind: 'line',
    label,
    resolve: (ctx) => {
      const a = p.resolve(ctx);
      const b = q.resolve(ctx);
      if (dist(a, b) < SNAP) throw new Error(`${label}: the points coincide`);
      return lineThrough(a, b);
    },
  };
}

/** The crease that folds `p` onto `q` (axiom 2), with `p` on its left. */
export function bisector(p: PointRef, q: PointRef): LineRef {
  const label = `bisector(${p.label}, ${q.label})`;
  return {
    kind: 'line',
    label,
    resolve: (ctx) => {
      const a = p.resolve(ctx);
      const b = q.resolve(ctx);
      if (dist(a, b) < SNAP) throw new Error(`${label}: the points coincide`);
      return bisectorOf(a, b);
    },
  };
}

/**
 * The crease that folds `l1` onto `l2` (axiom 3). Crossing lines have two bisectors: the one
 * nearer `near` wins; without `near`, the one between the two lines' directions. Parallel lines
 * give the midline, directed as `l1`.
 */
export function angleBisector(l1: LineRef, l2: LineRef, near?: PointRef): LineRef {
  const label = `angleBisector(${l1.label}, ${l2.label})`;
  return {
    kind: 'line',
    label,
    resolve: (ctx) => {
      const a = l1.resolve(ctx);
      const b = l2.resolve(ctx);
      if (Math.abs(cross(a.d, b.d)) < EPS) {
        if (sameLine(a, b)) throw new Error(`${label}: the lines are the same`);
        return { p: midPoint(a.p, project(b, a.p)), d: a.d };
      }
      const t = cross(sub(b.p, a.p), b.d) / cross(a.d, b.d);
      const x = add(a.p, scale(a.d, t));
      const inner: Line = { p: x, d: normalize(add(a.d, b.d)) };
      const outer: Line = { p: x, d: perpVec(inner.d) };
      if (!near) return inner;
      const n = near.resolve(ctx);
      const di = Math.abs(side(inner, n));
      const dout = Math.abs(side(outer, n));
      if (Math.abs(di - dout) < SNAP) throw new Error(`${label}: ${near.label} is as near both`);
      return di < dout ? inner : outer;
    },
  };
}

/** Through `p`, perpendicular to `l` (axiom 4); its direction is `l`'s turned a quarter left. */
export function perp(l: LineRef, p: PointRef): LineRef {
  return {
    kind: 'line',
    label: `perp(${l.label}, ${p.label})`,
    resolve: (ctx) => ({ p: p.resolve(ctx), d: perpVec(l.resolve(ctx).d) }),
  };
}

/**
 * The crease through `through` that folds `p` onto `l` (axiom 5), with `p` on its left. There
 * are up to two: the one landing `p` nearer `near` wins, else the one landing it nearer itself.
 */
export function pointOntoLine(
  p: PointRef,
  l: LineRef,
  through: PointRef,
  near?: PointRef,
): LineRef {
  const label = `pointOntoLine(${p.label}, ${l.label}, ${through.label})`;
  return {
    kind: 'line',
    label,
    resolve: (ctx) => {
      const a = p.resolve(ctx);
      const target = l.resolve(ctx);
      const t = through.resolve(ctx);
      const r = dist(a, t);
      const foot = project(target, t);
      const h2 = r * r - dist(t, foot) ** 2;
      if (h2 < -EPS) throw new Error(`${label}: the point cannot reach the line`);
      const h = Math.sqrt(Math.max(0, h2));
      const landings = [add(foot, scale(target.d, h)), add(foot, scale(target.d, -h))].filter(
        (q) => dist(q, a) > SNAP,
      );
      if (landings.length === 0) throw new Error(`${label}: the point is already on the line`);
      const goal = near ? near.resolve(ctx) : a;
      // Of two as near, the first.
      const reach = Math.min(...landings.map((q) => dist(q, goal))) + SNAP;
      return bisectorOf(
        a,
        landings.find((q) => dist(q, goal) <= reach)!,
      );
    },
  };
}

/** Through `p` at `deg` degrees counter-clockwise from +x. */
export function lineAt(p: PointRef, deg: number): LineRef {
  return {
    kind: 'line',
    label: `lineAt(${p.label}, ${deg})`,
    resolve: (ctx) => lineAtDeg(p.resolve(ctx), deg),
  };
}

// --- The outline ---------------------------------------------------------------------------

/** Named outline edges, by the direction their outward side faces (degrees from +x). */
export const EDGE_DIRECTIONS = {
  right: 0,
  'upper-right': 45,
  top: 90,
  'upper-left': 135,
  left: 180,
  'lower-left': 225,
  bottom: 270,
  'lower-right': 315,
} as const;

export type EdgeName = keyof typeof EDGE_DIRECTIONS;

/** Which layers an outline is read from: every layer, or only what shows from above or below. */
export type OutlineLayer = 'all' | 'top' | 'bottom';

export interface OutlineEdge {
  /** Plane-space endpoints, directed so the paper is on the left. */
  a: Vec2;
  b: Vec2;
  /** The outward direction, degrees in [0, 360). */
  normalDeg: number;
  facet: number;
}

const normDeg = (deg: number): number => ((deg % 360) + 360) % 360;
const angleGap = (a: number, b: number): number => {
  const g = Math.abs(normDeg(a) - normDeg(b));
  return Math.min(g, 360 - g);
};

/** True when the paper edge p→q of facet `id` lies on a crease that is not folded now. */
function onFlatCrease(ctx: BuildContext, id: number, p: Vec2, q: Vec2): boolean {
  const along = lineThrough(p, q);
  const mine = det(xfOf(ctx.state, id)) > 0;
  for (const c of ctx.creases) {
    const [f, g] = c.facets;
    if (f !== id && g !== id) continue;
    if (Math.abs(side(along, c.a)) > SNAP || Math.abs(side(along, c.b)) > SNAP) continue;
    const other = f === id ? g : f;
    if (det(xfOf(ctx.state, other)) > 0 === mine) return true;
  }
  return false;
}

/**
 * The edges of the current outline: raw paper edges and folded edges (never a crease lying
 * flat). With `all`, an edge counts when nothing lies just outside it. With `top` (or `bottom`),
 * an edge counts when no higher (or lower) facet covers it, so a flap's edge shows even inside
 * the outline.
 */
export function outlineEdges(ctx: BuildContext, layer: OutlineLayer = 'all'): OutlineEdge[] {
  const { state, facets } = ctx;
  const images = state.leaves.map((id) => ({
    id,
    rank: rankOf(state, id),
    poly: planePoly(facets, state, id),
  }));
  const out: OutlineEdge[] = [];
  for (const { id, rank, poly } of images) {
    const toPaper = invert(xfOf(state, id));
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i]!;
      const b = poly[(i + 1) % poly.length]!;
      if (dist(a, b) < SNAP) continue;
      if (onFlatCrease(ctx, id, apply(toPaper, a), apply(toPaper, b))) continue;
      const d = normalize(sub(b, a));
      const n: Vec2 = [d[1], -d[0]];
      const m = midPoint(a, b);
      const outside = add(m, scale(n, PROBE));
      const inside = add(m, scale(n, -PROBE));
      const covers = (pt: Vec2) => (o: (typeof images)[number]) =>
        o.id !== id && containsPoint(o.poly, pt);
      let shows: boolean;
      if (layer === 'all') shows = !images.some(covers(outside));
      else {
        const over = images.filter((o) => (layer === 'top' ? o.rank > rank : o.rank < rank));
        shows = !over.some(covers(outside)) && !over.some(covers(inside));
      }
      if (shows) {
        out.push({ a, b, normalDeg: normDeg((Math.atan2(n[1], n[0]) * 180) / Math.PI), facet: id });
      }
    }
  }
  return out;
}

/**
 * The line along a named outline edge (or the edge whose outward side faces `deg` degrees),
 * directed with the paper on its left. Among edges within 22.5° of the direction, the closest in
 * angle wins, then the outermost, then the first in the outline's order.
 */
export function edge(name: EdgeName | number, opts: { layer?: OutlineLayer } = {}): LineRef {
  const target = typeof name === 'number' ? name : EDGE_DIRECTIONS[name];
  const label = `edge(${name}${opts.layer ? `, ${opts.layer}` : ''})`;
  return {
    kind: 'line',
    label,
    resolve: (ctx) => {
      const edges = outlineEdges(ctx, opts.layer);
      const near = edges.filter((e) => angleGap(e.normalDeg, target) <= 22.5 + 1e-6);
      if (near.length === 0) {
        const seen = [...new Set(edges.map((e) => Math.round(e.normalDeg)))].join(', ');
        throw new Error(`${label}: no outline edge faces that way (edges face ${seen})`);
      }
      const best = Math.min(...near.map((e) => angleGap(e.normalDeg, target)));
      const dir = lineAtDeg([0, 0], target).d;
      const facing = near.filter((e) => angleGap(e.normalDeg, target) <= best + 1e-6);
      const out = (e: OutlineEdge): number => dot(midPoint(e.a, e.b), dir);
      const outermost = Math.max(...facing.map(out)) - SNAP;
      const pick = facing.find((e) => out(e) >= outermost)!;
      return lineThrough(pick.a, pick.b);
    },
  };
}

/**
 * The vertical (directed up, +y) or horizontal (directed right, +x) line through the center of
 * the outline's bounding box.
 */
export function centerLine(axis: 'vertical' | 'horizontal'): LineRef {
  return {
    kind: 'line',
    label: `centerLine(${axis})`,
    resolve: (ctx) => {
      const [x0, y0, x1, y1] = stateBounds(ctx.facets, ctx.state);
      const c: Vec2 = [(x0 + x1) / 2, (y0 + y1) / 2];
      return { p: c, d: axis === 'vertical' ? [0, 1] : [1, 0] };
    },
  };
}
