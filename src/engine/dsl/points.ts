// DSL points. A point is a reference that resolves to its plane position in
// the current state when its step runs, so `pt('A')` follows corner A wherever earlier folds took it.
import { SNAP } from '../constants.ts';
import { apply } from '../geom/iso.ts';
import { intersectLines } from '../geom/line.ts';
import { containsPoint } from '../geom/poly.ts';
import { lerp, near } from '../geom/vec.ts';
import { facetOf, rankOf, xfOf } from '../state.ts';
import type { Vec2 } from '../types.ts';
import type { BuildContext, LayerPick, LineRef, PointRef } from './context.ts';

/** Images of one paper point closer than this are the same place (plane units). */
const SAME_PLACE = SNAP * 10;

const fmt = (p: Vec2): string => `(${p[0].toFixed(4)}, ${p[1].toFixed(4)})`;

export interface PointImage {
  facet: number;
  rank: number;
  at: Vec2;
}

/** Every current image of a paper point: one per leaf facet that contains it. */
export function imagesOf(ctx: BuildContext, paper: Vec2): PointImage[] {
  const out: PointImage[] = [];
  for (const id of ctx.state.leaves) {
    if (!containsPoint(facetOf(ctx.facets, id).poly, paper, SNAP)) continue;
    out.push({ facet: id, rank: rankOf(ctx.state, id), at: apply(xfOf(ctx.state, id), paper) });
  }
  return out;
}

/**
 * The plane position of a paper point. Where the point lies on several layers at different
 * places, `layer` picks the highest- or lowest-ranked image; without it that is an error.
 */
export function resolvePaperPoint(
  ctx: BuildContext,
  paper: Vec2,
  layer: LayerPick | undefined,
  label: string,
): Vec2 {
  const images = imagesOf(ctx, paper);
  if (images.length === 0) throw new Error(`point ${label} is not on the paper`);
  if (layer) {
    const sorted = images.toSorted((a, b) => a.rank - b.rank || a.facet - b.facet);
    return (layer === 'top' ? sorted.at(-1)! : sorted[0]!).at;
  }
  const first = images[0]!.at;
  const other = images.find((im) => !near(im.at, first, SAME_PLACE));
  if (other) {
    throw new Error(
      `point ${label} lies at ${fmt(first)} and ${fmt(other.at)} on different layers; ` +
        `add { layer: 'top' | 'bottom' }`,
    );
  }
  return first;
}

/** A named paper landmark (`'A'`…`'D'`, `'O'`) or any paper point `[u, v]`. */
export function pt(name: string | Vec2, opts: { layer?: LayerPick } = {}): PointRef {
  const label = typeof name === 'string' ? name : `paper${fmt(name)}`;
  const fixed = typeof name === 'string' ? undefined : name;
  return {
    kind: 'point',
    label: opts.layer ? `${label}[${opts.layer}]` : label,
    ...(fixed ? { paper: fixed } : { landmark: name as string }),
    resolve: (ctx) => {
      const paper = fixed ?? ctx.landmarks.get(name as string);
      if (!paper) throw new Error(`unknown landmark ${label}`);
      return resolvePaperPoint(ctx, paper, opts.layer, label);
    },
  };
}

/** The paper point a reference names (for layer selection by `through`), resolved in `ctx`. */
export function paperOf(ctx: BuildContext, p: PointRef): Vec2 {
  if (p.paper) return p.paper;
  const landmark = p.landmark ? ctx.landmarks.get(p.landmark) : undefined;
  if (landmark) return landmark;
  throw new Error(`point ${p.label} is not a paper point`);
}

/** A raw plane point. Prefer landmarks: they follow the paper. */
export function plane(x: number, y: number): PointRef {
  const at: Vec2 = [x, y];
  return { kind: 'point', label: `plane${fmt(at)}`, resolve: () => at };
}

/** The point a fraction `t` of the way from `p` to `q`. */
export function along(p: PointRef, q: PointRef, t: number): PointRef {
  return {
    kind: 'point',
    label: `along(${p.label}, ${q.label}, ${t})`,
    resolve: (ctx) => lerp(p.resolve(ctx), q.resolve(ctx), t),
  };
}

/** The midpoint of `p` and `q`. */
export function mid(p: PointRef, q: PointRef): PointRef {
  return { ...along(p, q, 0.5), label: `mid(${p.label}, ${q.label})` };
}

/** Where two lines cross. Parallel lines are an error. */
export function intersect(l1: LineRef, l2: LineRef): PointRef {
  const label = `intersect(${l1.label}, ${l2.label})`;
  return {
    kind: 'point',
    label,
    resolve: (ctx) => {
      const x = intersectLines(l1.resolve(ctx), l2.resolve(ctx));
      if (!x) throw new Error(`${label}: the lines are parallel`);
      return x;
    },
  };
}
