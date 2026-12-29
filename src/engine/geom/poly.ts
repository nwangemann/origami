// Convex polygons. Facets are always convex and counter-clockwise:
// the sheet is convex and every operation splits it by straight lines.
import { AREA_EPS, EPS, SNAP } from '../constants.ts';
import type { Iso2, Line, Vec2 } from '../types.ts';
import { apply } from './iso.ts';
import { intersectLines, lineThrough, side } from './line.ts';
import type { VertexRegistry } from './registry.ts';
import { lerp, near } from './vec.ts';

export type Poly = readonly Vec2[];

/** Signed area by the shoelace formula: positive for counter-clockwise. */
export function signedArea(poly: Poly): number {
  let s = 0;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i]!;
    const q = poly[(i + 1) % poly.length]!;
    s += p[0] * q[1] - q[0] * p[1];
  }
  return s / 2;
}

export const area = (poly: Poly): number => Math.abs(signedArea(poly));

export function centroid(poly: Poly): Vec2 {
  const a = signedArea(poly);
  if (Math.abs(a) < AREA_EPS) {
    let x = 0;
    let y = 0;
    for (const p of poly) {
      x += p[0];
      y += p[1];
    }
    return [x / poly.length, y / poly.length];
  }
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i]!;
    const q = poly[(i + 1) % poly.length]!;
    const k = p[0] * q[1] - q[0] * p[1];
    cx += (p[0] + q[0]) * k;
    cy += (p[1] + q[1]) * k;
  }
  return [cx / (6 * a), cy / (6 * a)];
}

/** The polygon counter-clockwise (reversed if it was clockwise). */
export const ccw = (poly: Poly): Vec2[] => (signedArea(poly) < 0 ? poly.toReversed() : [...poly]);

/** Drop consecutive vertices closer than `tol` and vertices on a straight run. */
export function cleanPoly(poly: Poly, tol = SNAP): Vec2[] {
  const out: Vec2[] = [];
  for (const p of poly) {
    const last = out.at(-1);
    if (!last || !near(last, p, tol)) out.push(p);
  }
  while (out.length > 1 && near(out[0]!, out.at(-1)!, tol)) out.pop();
  // Remove collinear middle vertices.
  let changed = true;
  while (changed && out.length > 3) {
    changed = false;
    for (let i = 0; i < out.length; i++) {
      const a = out[(i + out.length - 1) % out.length]!;
      const b = out[i]!;
      const c = out[(i + 1) % out.length]!;
      if (near(a, c, tol) || Math.abs(side(lineThrough(a, c), b)) <= tol) {
        out.splice(i, 1);
        changed = true;
        break;
      }
    }
  }
  return out;
}

/**
 * Split a convex polygon by a line into [left, right] (either may be empty).
 * Vertices within EPS of the line go to both pieces. A piece whose every vertex lies within
 * SNAP of the line is a sliver and is dropped, leaving the polygon whole on the other side.
 * New vertices are snapped through `registry` when one is given.
 */
export function splitConvex(poly: Poly, line: Line, registry?: VertexRegistry): [Vec2[], Vec2[]] {
  const s = poly.map((p) => side(line, p));
  const maxS = Math.max(...s);
  const minS = Math.min(...s);
  if (minS >= -SNAP) return maxS > SNAP ? [[...poly], []] : [[], []];
  if (maxS <= SNAP) return [[], [...poly]];

  const left: Vec2[] = [];
  const right: Vec2[] = [];
  const snap = (p: Vec2): Vec2 => (registry ? registry.snap(p) : p);
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i]!;
    const q = poly[(i + 1) % poly.length]!;
    const sp = s[i]!;
    const sq = s[(i + 1) % poly.length]!;
    const pOn = Math.abs(sp) <= EPS;
    if (pOn) {
      const pp = snap(p);
      left.push(pp);
      right.push(pp);
    } else if (sp > 0) left.push(p);
    else right.push(p);
    const qOn = Math.abs(sq) <= EPS;
    if (!pOn && !qOn && sp > 0 !== sq > 0) {
      const edge = lineThrough(p, q);
      const x = intersectLines(edge, line) ?? lerp(p, q, sp / (sp - sq));
      const xx = snap(x);
      left.push(xx);
      right.push(xx);
    }
  }
  const l = cleanPoly(left);
  const r = cleanPoly(right);
  return [l.length >= 3 ? l : [], r.length >= 3 ? r : []];
}

/** Clip one polygon to the left of a line, keeping points on it (Sutherland–Hodgman step). */
function clipHalf(poly: Poly, line: Line): Vec2[] {
  const out: Vec2[] = [];
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i]!;
    const q = poly[(i + 1) % poly.length]!;
    const sp = side(line, p);
    const sq = side(line, q);
    if (sp >= -EPS) out.push(p);
    if ((sp > EPS && sq < -EPS) || (sp < -EPS && sq > EPS)) out.push(lerp(p, q, sp / (sp - sq)));
  }
  return out;
}

/** The intersection of two convex counter-clockwise polygons (Sutherland–Hodgman). */
export function clipConvex(a: Poly, b: Poly): Vec2[] {
  let out: Vec2[] = [...a];
  for (let i = 0; i < b.length && out.length > 0; i++) {
    const p = b[i]!;
    const q = b[(i + 1) % b.length]!;
    if (near(p, q)) continue;
    out = clipHalf(out, lineThrough(p, q));
  }
  return out.length >= 3 ? out : [];
}

/** True when the two convex polygons share more than AREA_EPS of area. */
export const overlaps = (a: Poly, b: Poly): boolean => area(clipConvex(a, b)) > AREA_EPS;

/** The polygon's image under a transform, kept counter-clockwise. */
export function transformPoly(m: Iso2, poly: Poly): Vec2[] {
  return ccw(poly.map((p) => apply(m, p)));
}

/** Axis-aligned bounds of a set of points: [minX, minY, maxX, maxY]. */
export function bounds(points: Iterable<Vec2>): [number, number, number, number] {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const p of points) {
    x0 = Math.min(x0, p[0]);
    y0 = Math.min(y0, p[1]);
    x1 = Math.max(x1, p[0]);
    y1 = Math.max(y1, p[1]);
  }
  return [x0, y0, x1, y1];
}

/** True when `pt` lies inside or on the convex counter-clockwise polygon (within `tol`). */
export function containsPoint(poly: Poly, pt: Vec2, tol = EPS): boolean {
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i]!;
    const q = poly[(i + 1) % poly.length]!;
    if (near(p, q)) continue;
    if (side(lineThrough(p, q), pt) < -tol) return false;
  }
  return true;
}
