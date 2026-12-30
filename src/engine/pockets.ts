// Pockets round a center: a flat square of folded paper (or any regular polygon), creased from its
// center to every corner and every edge's middle, with a loose pocket over each corner on one side.
// It stands up on its corners as the pockets open, as a fortune teller does. Pure engine code,
// exact on ideal paper.
//
// It is one rigid motion from the flat state, with one degree of freedom. The body is 2n equal
// sectors round the center. Its n corners (the tips) turn out of the plane, away from the pockets,
// all by one angle; the edges' middles follow by the angle that keeps every sector as wide as it
// was. A pocket is two sectors joined along the line to its tip and hung on the body along the two
// half edges beside that tip. Each half is the mirror image of the body's sector under it, in the
// plane through the tip and the two middles beside it, so it keeps its size and stays joined at
// every moment. Every other layer rides on its own sector of the body.
import { SNAP } from './constants.ts';
import { apply, isUpFacing } from './geom/iso.ts';
import { centroid, containsPoint } from './geom/poly.ts';
import { dist, mid, normalize, sub } from './geom/vec.ts';
import type { V3 } from './geom/xf3.ts';
import { facetOf, planePoly, rankOf, xfOf } from './state.ts';
import type { Crease, Facet, FlatState, ShapePockets, Vec2 } from './types.ts';

const RAD = Math.PI / 180;

export interface PocketsSpec {
  /** The center the creases run from, plane space. */
  at: Vec2;
  /** Degrees each tip turns out of the plane, away from the pockets: 0 is flat, 90 tips together. */
  lean: number;
}

/** The bodies that move: the body's sectors, then the pocket half over each. */
export const pocketBodies = (p: ShapePockets): number => p.tips.length * 4;

const dot3 = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub3 = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross3 = (a: V3, b: V3): V3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const unit3 = (a: V3): V3 => {
  const l = Math.hypot(...a);
  return [a[0] / l, a[1] / l, a[2] / l];
};

/**
 * The slope of the edges' middles (radians out of the plane) when the tips lean by `lean`: two
 * neighboring rays stay as far apart as in the plane, cos φ = sin t · sin m + cos t · cos m · cos φ
 * for tips at t and middles at m, with φ = π / n. Of its two answers, the one where the middles
 * lean less than the tips. Written so that it stays exact as everything goes flat.
 */
const middleLean = (lean: number, phi: number): number =>
  Math.atan2(Math.sin(lean), Math.cos(phi) * Math.cos(lean)) -
  Math.atan2(Math.sin(lean) * Math.sin(phi), Math.cos(phi));

/** How every body's normal leans from the upright, as a cosine: the same for all the sectors. */
export function pocketTilt(p: ShapePockets, lean: number): number {
  const phi = Math.PI / p.tips.length;
  const t = lean * RAD;
  const m = middleLean(t, phi);
  // The upright part of the cross product of the two rays, over their fixed angle's sine.
  return Math.cos(t) * Math.cos(m);
}

/**
 * Writes every body's transform with the tips leaning `lean` degrees (plane space, z up, the
 * center still), 12 numbers each: the 2n sectors counter-clockwise from the first tip, then the
 * pocket half over each.
 */
export function pocketsPose(p: ShapePockets, lean: number, out: Float64Array): void {
  const n = p.tips.length;
  const phi = Math.PI / n;
  const t = lean * RAD;
  const m = middleLean(t, phi);
  const [cx, cy] = p.at;
  // The tips and the edges' middles as they stand, and their directions, all measured from the center.
  const ray = (q: Vec2, a: number): { dir: V3; at: V3 } => {
    const d = normalize(sub(q, p.at));
    const r = dist(q, p.at);
    const dir: V3 = [d[0] * Math.cos(a), d[1] * Math.cos(a), -p.side * Math.sin(a)];
    return { dir, at: [dir[0] * r, dir[1] * r, dir[2] * r] };
  };
  const tips = p.tips.map((q) => ray(q, t));
  const middles = p.tips.map((q, k) => ray(mid(q, p.tips[(k + 1) % n]!), m));
  const put = (o: number, x: V3, y: V3, z: V3, at: V3): void => {
    for (let i = 0; i < 3; i++) {
      out[o + i * 3] = x[i]!;
      out[o + i * 3 + 1] = y[i]!;
      out[o + i * 3 + 2] = z[i]!;
      out[o + 9 + i] = at[i]!;
    }
  };
  for (let s = 0; s < 2 * n; s++) {
    // Sector 2k runs from tip k to the middle after it, sector 2k + 1 from there to tip k + 1.
    const k = s >> 1;
    const next = (k + 1) % n;
    const tip = s % 2 === 0 ? k : next;
    const turn = s % 2 === 0 ? 1 : -1;
    const u = tips[tip]!.dir;
    // The sector's own frame: along its tip's ray, square to it on the paper, and up.
    const up = unit3(cross3(u, middles[k]!.dir).map((x) => x * turn) as V3);
    const v = cross3(up, u);
    const d = normalize(sub(p.tips[tip]!, p.at));
    // Plane x and y in that frame (d is the ray's direction in the plane).
    const x = u.map((c, i) => c * d[0] - v[i]! * d[1]) as V3;
    const y = u.map((c, i) => c * d[1] + v[i]! * d[0]) as V3;
    put(s * 12, x, y, up, [
      cx - x[0] * cx - y[0] * cy,
      cy - x[1] * cx - y[1] * cy,
      -x[2] * cx - y[2] * cy,
    ]);
    // The pocket half: the same sector mirrored in the plane through the tip and the two middles
    // beside it. A mirror image of flat paper is the paper turned over, so its up is turned back.
    const q = tips[tip]!.at;
    const before = middles[(tip + n - 1) % n]!.at;
    const after = middles[tip]!.at;
    const w = unit3(cross3(sub3(before, q), sub3(after, q)));
    const flip = (a: V3): V3 => {
      const h = 2 * dot3(a, w);
      return [a[0] - h * w[0], a[1] - h * w[1], a[2] - h * w[2]];
    };
    const px = flip(x);
    const py = flip(y);
    // The center itself, mirrored: the pocket's free corner.
    const h = 2 * dot3(q, w);
    put((2 * n + s) * 12, px, py, cross3(px, py), [
      cx + h * w[0] - px[0] * cx - py[0] * cy,
      cy + h * w[1] - px[1] * cx - py[1] * cy,
      h * w[2] - px[2] * cx - py[2] * cy,
    ]);
  }
}

/** Why a flat state has no pockets to open. */
const fail = (why: string): never => {
  throw new Error(`shape: the pockets ${why}`);
};

/** Finds the pockets round `spec.at` in a flat state, or says why there are none. */
export function readPockets(
  facets: readonly Facet[],
  creases: readonly Crease[],
  state: FlatState,
  spec: PocketsSpec,
): ShapePockets {
  if (!(spec.lean > 0 && spec.lean < 90)) fail(`lean ${spec.lean}°; use 0 < lean < 90`);
  const { at } = spec;
  const polys = new Map(state.leaves.map((id) => [id, planePoly(facets, state, id)]));

  // The tips: the outline's farthest corners, evenly round the center.
  const points = [...polys.values()].flat();
  const reach = Math.max(...points.map((q) => dist(q, at)));
  const turnOf = (q: Vec2): number => Math.atan2(q[1] - at[1], q[0] - at[0]);
  const tips: Vec2[] = [];
  for (const q of points)
    if (dist(q, at) > reach - SNAP && !tips.some((r) => dist(q, r) <= SNAP)) tips.push(q);
  tips.sort((q, r) => turnOf(q) - turnOf(r));
  const n = tips.length;
  const side = 2 * reach * Math.sin(Math.PI / n);
  if (n < 3 || tips.some((q, k) => Math.abs(dist(q, tips[(k + 1) % n]!) - side) > SNAP))
    fail('need an outline with equal sides and corners round their center');

  // Every leaf lies in one sector, or the paper would have to bend inside it.
  const sectors = tips.flatMap((q, k): Vec2[][] => {
    const next = tips[(k + 1) % n]!;
    const m = mid(q, next);
    return [
      [at, q, m],
      [at, m, next],
    ];
  });
  const sector = new Map<number, number>();
  for (const [id, poly] of polys) {
    const s = sectors.findIndex((tri) => poly.every((q) => containsPoint(tri, q, SNAP)));
    if (s < 0)
      fail(
        `cannot open: facet ${id} is not creased along every line from the center to the corners and edges`,
      );
    sector.set(id, s);
  }

  // Paper joined without crossing the outline's edge. A pocket is such a piece over the two sectors
  // beside one tip, outermost on its side; the rest rides on the body.
  const piece = new Map(state.leaves.map((id) => [id, id]));
  const find = (id: number): number => {
    let r = id;
    while (piece.get(r) !== r) r = piece.get(r)!;
    return r;
  };
  const onRim = (c: Crease): boolean => {
    const x = xfOf(state, c.facets[0]);
    const [a, b] = [apply(x, c.a), apply(x, c.b)];
    return tips.some((q, k) => {
      const next = tips[(k + 1) % n]!;
      return [a, b].every((r) => Math.abs(dist(r, q) + dist(r, next) - side) <= SNAP);
    });
  };
  for (const c of creases) {
    if (!polys.has(c.facets[0]) || !polys.has(c.facets[1]) || onRim(c)) continue;
    piece.set(find(c.facets[0]), find(c.facets[1]));
  }
  const outermost = (s: number, up: 1 | -1): number =>
    state.leaves
      .filter((id) => sector.get(id) === s)
      .toSorted((f, g) => up * (rankOf(state, g) - rankOf(state, f)))[0]!;
  const pocketsOn = (up: 1 | -1): number[] | null => {
    const out: number[] = [];
    for (let k = 0; k < n; k++) {
      const own = [(2 * k + 2 * n - 1) % (2 * n), 2 * k];
      const p = find(outermost(own[0]!, up));
      const ids = state.leaves.filter((id) => find(id) === p);
      if (find(outermost(own[1]!, up)) !== p) return null;
      if (ids.some((id) => !own.includes(sector.get(id)!))) return null;
      out.push(...ids);
    }
    return out;
  };
  const top = pocketsOn(1);
  const loose = top ?? pocketsOn(-1);
  if (!loose) return fail('need a loose pocket over every corner on one side of the paper');
  return { at, lean: spec.lean, side: top ? 1 : -1, tips, sector, loose };
}

/** The body (`pocketsPose`) that holds a leaf. */
export const pocketBody = (p: ShapePockets, loose: ReadonlySet<number>, id: number): number =>
  p.sector.get(id)! + (loose.has(id) ? 2 * p.tips.length : 0);

/** The angles, in signed degrees, of every crease the opened pockets leave other than it was. */
export function pocketsEnd(
  facets: readonly Facet[],
  creases: readonly Crease[],
  state: FlatState,
  p: ShapePockets,
): Map<number, number> {
  const xf = new Float64Array(pocketBodies(p) * 12);
  pocketsPose(p, p.lean, xf);
  const loose = new Set(p.loose);
  const body = new Map([...p.sector.keys()].map((id) => [id, pocketBody(p, loose, id)]));
  return foldedAngles(facets, creases, state, body, xf);
}

/** The front normal of paper on the body at `o` that faces up in the plane (`up` 1) or down (−1). */
const front = (x: Float64Array, o: number, up: number): V3 => [
  up * x[o + 2]!,
  up * x[o + 5]!,
  up * x[o + 8]!,
];

/**
 * The angles, in signed degrees, of every crease between two bodies that a pose leaves other than
 * the flat state has it. `body` says which transform of `xf` holds a leaf. Which way a crease goes
 * is read from `ways`: a pose on the way, where the end folds one shut and itself does not tell.
 */
export function foldedAngles(
  facets: readonly Facet[],
  creases: readonly Crease[],
  state: FlatState,
  body: ReadonlyMap<number, number>,
  xf: Float64Array,
  ways: Float64Array = xf,
): Map<number, number> {
  const angles = new Map<number, number>();
  /** The direction in space from plane point `a` to `b` on a body. */
  const along = (o: number, a: Vec2, b: Vec2): V3 => {
    const d = sub(b, a);
    return [0, 1, 2].map((i) => ways[o + i * 3]! * d[0] + ways[o + i * 3 + 1]! * d[1]) as V3;
  };
  for (const c of creases) {
    const [f, g] = c.facets;
    const [kf, kg] = [body.get(f), body.get(g)];
    if (kf === undefined || kg === undefined || kf === kg) continue;
    const [bf, bg] = [kf * 12, kg * 12];
    const up = (id: number): number => (isUpFacing(xfOf(state, id)) ? 1 : -1);
    const cos = dot3(front(xf, bf, up(f)), front(xf, bg, up(g)));
    const folded = Math.acos(Math.max(-1, Math.min(1, cos))) / RAD;
    if (Math.abs(folded - Math.abs(state.angle.get(c.id) ?? 0)) <= SNAP) continue;
    // A valley when the neighbor stands up on this facet's front.
    const x = xfOf(state, g);
    const to = along(bg, apply(x, c.a), apply(x, centroid(facetOf(facets, g).poly)));
    angles.set(c.id, Math.sign(dot3(to, front(ways, bf, up(f)))) * folded);
  }
  return angles;
}
