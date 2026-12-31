// Flat states: the starting sheet, cloning, levels and
// derived crease angles.
import { SNAP } from './constants.ts';
import {
  apply,
  compose,
  det,
  identity,
  isUpFacing,
  reflectAcross,
  rotateAbout,
  translate,
} from './geom/iso.ts';
import { bounds, overlaps, transformPoly } from './geom/poly.ts';
import type { VertexRegistry } from './geom/registry.ts';
import { dist } from './geom/vec.ts';
import type { Crease, Facet, FlatState, Iso2, Vec2 } from './types.ts';

/** Which side of the sheet faces the viewer at the start. */
export type StartSide = 'front-up' | 'back-up';

export interface SheetStart {
  /** Paper proportions; the short side becomes 1. Default: a square. */
  paper?: { width: number; height: number };
  side?: StartSide;
  /** Degrees counter-clockwise about the sheet center, applied after turning the sheet back-up. */
  rotate?: number;
}

export interface InitialSheet {
  facets: Facet[];
  state: FlatState;
}

/** The sheet's outline in paper space, counter-clockwise from the bottom-left corner. */
export function sheetPoly(
  paper: { width: number; height: number } = { width: 1, height: 1 },
): Vec2[] {
  if (!(paper.width > 0 && paper.height > 0)) throw new Error('sheetPoly: paper must have size');
  const short = Math.min(paper.width, paper.height);
  const w = paper.width / short;
  const h = paper.height / short;
  return [
    [0, 0],
    [w, 0],
    [w, h],
    [0, h],
  ];
}

/**
 * `states[0]`: one facet (the sheet), rank 0, no creases. The sheet's center sits at the
 * plane origin. Back-up reflects across the vertical line through the center (the same as turning
 * over, so the corners appear in clockwise order); `rotate` then turns the sheet counter-clockwise
 * as seen from above.
 */
export function createInitialState(
  start: SheetStart = {},
  registry?: VertexRegistry,
): InitialSheet {
  const raw = sheetPoly(start.paper);
  const poly = registry ? raw.map((p) => registry.snap(p)) : raw;
  const [, , w, h] = bounds(poly);
  const center: Vec2 = [w / 2, h / 2];
  let xf: Iso2 = identity();
  if (start.side === 'back-up') xf = reflectAcross({ p: center, d: [0, 1] });
  if (start.rotate) xf = compose(rotateAbout(center, (start.rotate * Math.PI) / 180), xf);
  xf = compose(translate([-center[0], -center[1]]), xf);
  const sheet: Facet = { id: 0, poly, parent: null };
  return {
    facets: [sheet],
    state: {
      leaves: [0],
      xf: new Map([[0, xf]]),
      rank: new Map([[0, 0]]),
      angle: new Map(),
    },
  };
}

/** A deep copy whose maps and transforms can be changed without touching the original. */
export function cloneState(s: FlatState): FlatState {
  const out: FlatState = {
    leaves: [...s.leaves],
    xf: new Map([...s.xf].map(([id, m]) => [id, { ...m }])),
    rank: new Map(s.rank),
    angle: new Map(s.angle),
  };
  if (s.shape) out.shape = new Map(s.shape);
  if (s.bends) out.bends = s.bends.map((b) => ({ ...b }));
  if (s.chained) out.chained = true;
  return out;
}

export function facetOf(facets: readonly Facet[], id: number): Facet {
  const f = facets[id];
  if (!f || f.id !== id) throw new Error(`no facet ${id}`);
  return f;
}

export function xfOf(state: FlatState, id: number): Iso2 {
  const m = state.xf.get(id);
  if (!m) throw new Error(`facet ${id} has no transform in this state`);
  return m;
}

export function rankOf(state: FlatState, id: number): number {
  const r = state.rank.get(id);
  if (r === undefined) throw new Error(`facet ${id} has no rank in this state`);
  return r;
}

/** The facet's image in plane space, counter-clockwise. */
export const planePoly = (facets: readonly Facet[], state: FlatState, id: number): Vec2[] =>
  transformPoly(xfOf(state, id), facetOf(facets, id).poly);

/** Plane-space bounds of the whole state: [minX, minY, maxX, maxY]. */
export function stateBounds(
  facets: readonly Facet[],
  state: FlatState,
): [number, number, number, number] {
  const pts: Vec2[] = [];
  for (const id of state.leaves) {
    const m = xfOf(state, id);
    for (const p of facetOf(facets, id).poly) pts.push(apply(m, p));
  }
  return bounds(pts);
}

const boxesTouch = (
  a: readonly [number, number, number, number],
  b: readonly [number, number, number, number],
): boolean => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];

/**
 * Levels: how many layers lie under each piece of paper, along the longest chain:
 * `level(P) = 1 + max(level(Q))` over the pieces Q that P lies on somewhere, else 0. A piece is
 * the paper as it lies in this state: leaves joined across creases at angle 0 are one flat sheet
 * and have one level, whether the crease between them lies open or is only made later.
 *
 * Joined pieces can lie on each other in a ring (A on B at one end, B on A at the other), where no
 * one level each would do. Leaves of one rank never cause one, so they are joined first; then the
 * other creases, longest first, each only if it closes no ring. What a ring leaves apart keeps its
 * own levels. The result depends on nothing but the state, so a state has the same heights where
 * it ends one phase and where it starts the next.
 */
export function computeLevels(
  model: { facets: readonly Facet[]; creases: readonly Crease[] },
  state: FlatState,
): Map<number, number> {
  const order = state.leaves.toSorted((a, b) => rankOf(state, a) - rankOf(state, b) || a - b);
  const index = new Map(order.map((id, i) => [id, i]));
  const ranks = order.map((id) => rankOf(state, id));
  const polys = order.map((id) => planePoly(model.facets, state, id));
  const boxes = polys.map(bounds);
  // Per piece (named by one of its leaves): its leaves, and the pieces some leaf of it lies on.
  const piece = order.map((_, i) => i);
  const under = order.map((_, i) => {
    const on = new Set<number>();
    for (let j = 0; j < i && ranks[j]! < ranks[i]!; j++) {
      if (boxesTouch(boxes[i]!, boxes[j]!) && overlaps(polys[i]!, polys[j]!)) on.add(j);
    }
    return on;
  });
  const join = (p: number, q: number): void => {
    for (let i = 0; i < piece.length; i++) if (piece[i] === q) piece[i] = p;
    for (const r of under[q]!) under[p]!.add(r);
    under[q]!.clear();
    for (const on of under) if (on.delete(q)) on.add(p);
  };
  /** True when `p` lies on `q`, directly or through other pieces. */
  const restsOn = (p: number, q: number): boolean => {
    const seen = new Set<number>([p]);
    for (const r of seen) {
      if (under[r]!.has(q)) return true;
      for (const n of under[r]!) seen.add(n);
    }
    return false;
  };
  const open = model.creases
    .filter((c) => state.angle.get(c.id) === 0 && c.facets.every((id) => index.has(id)))
    .map((c) => {
      const [f, g] = [index.get(c.facets[0])!, index.get(c.facets[1])!];
      return {
        id: c.id,
        f,
        g,
        even: ranks[f] === ranks[g],
        length: dist(c.a, c.b),
      };
    })
    .toSorted((a, b) => {
      // Lengths that differ by less than SNAP are the same length.
      const longer = b.length - a.length;
      return Number(b.even) - Number(a.even) || (Math.abs(longer) > SNAP ? longer : a.id - b.id);
    });
  for (const c of open) {
    const p = piece[c.f]!;
    const q = piece[c.g]!;
    if (p !== q && (c.even || (!restsOn(p, q) && !restsOn(q, p)))) join(p, q);
  }
  const levels = new Map<number, number>();
  const levelOf = (p: number): number => {
    let l = levels.get(p);
    if (l === undefined) {
      l = 0;
      for (const q of under[p]!) l = Math.max(l, levelOf(q) + 1);
      levels.set(p, l);
    }
    return l;
  };
  return new Map(order.map((id, i) => [id, levelOf(piece[i]!)]));
}

/**
 * Levels counted facet by facet, whatever sheet a facet belongs to: how many layers lie under that
 * spot, not how high the sheet is held elsewhere.
 */
export const facetLevels = (facets: readonly Facet[], state: FlatState): Map<number, number> =>
  computeLevels({ facets, creases: [] }, state);

/**
 * The derived angle of one crease: 0 when both facets face the same way; otherwise
 * +180 when the up-facing facet lies under the down-facing one (a valley seen from the front),
 * else −180.
 */
export function deriveAngle(state: FlatState, crease: Crease): number {
  const [f, g] = crease.facets;
  const mf = xfOf(state, f);
  const mg = xfOf(state, g);
  if (Math.sign(det(mf)) === Math.sign(det(mg))) return 0;
  const [u, w] = isUpFacing(mf) ? [f, g] : [g, f];
  return rankOf(state, u) < rankOf(state, w) ? 180 : -180;
}

/** Every crease's derived angle in this state. */
export function deriveAngles(state: FlatState, creases: readonly Crease[]): Map<number, number> {
  return new Map(creases.map((c) => [c.id, deriveAngle(state, c)]));
}

/** Sets `state.angle` from the creases, returning the state. */
export function withDerivedAngles(state: FlatState, creases: readonly Crease[]): FlatState {
  state.angle = deriveAngles(state, creases);
  // A shape state is flat only where it is not shaped: its named creases keep their angles.
  if (state.shape) for (const [id, a] of state.shape) state.angle.set(id, a);
  return state;
}
