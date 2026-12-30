// The framing part of `npm run bake`: where the paper goes in every resting state and over every
// step's motion, as far as a camera can tell (`src/engine/motion/framingSets.ts`), written as the
// model's `<id>.frame.baked.json`. The page's cameras fit these instead of posing the paper at
// every sampled moment as the scene starts.
//
// Of the corners a set is sampled at, only those of its convex hull are kept, found without facets,
// which the flat states and layers a hair apart would make fragile: a corner is dropped when it lies
// within `FRAMING_HULL_TOLERANCE_METERS` of the hull of those already kept, and one that does not brings in
// the corner farthest out in its direction.
import { existsSync, readFileSync } from 'node:fs';
import { FRAMING_FORMAT, FRAMING_HULL_TOLERANCE_METERS } from '../src/engine/constants.ts';
import { motionPoints, restPoints, type FramingPoints } from '../src/engine/motion/framing.ts';
import { encodeCorners, type BakedFraming } from '../src/engine/motion/framingSets.ts';
import { modelHash } from '../src/engine/motion/hash.ts';
import type { Model } from '../src/engine/types.ts';
import { bakedPath } from './verdict.ts';

type V3 = readonly [number, number, number];

const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const minus = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

/** Steps of the search for a hull's nearest point; it settles in under ten. */
const SEARCH_STEPS = 100;
/** A pivot below this is a set of points in one line or plane, which a smaller set covers. */
const PIVOT_MIN = 1e-30;
/** The first corners kept: the farthest along each axis, which also hold the set's bounds. */
const AXES: readonly V3[] = [
  [1, 0, 0],
  [-1, 0, 0],
  [0, 1, 0],
  [0, -1, 0],
  [0, 0, 1],
  [0, 0, -1],
];

/** Solves the square system `rows` (each with its right side last); null when it is singular. */
function solve(rows: number[][]): number[] | null {
  const n = rows.length;
  for (let i = 0; i < n; i++) {
    let p = i;
    for (let r = i + 1; r < n; r++) if (Math.abs(rows[r]![i]!) > Math.abs(rows[p]![i]!)) p = r;
    [rows[i], rows[p]] = [rows[p]!, rows[i]!];
    if (Math.abs(rows[i]![i]!) < PIVOT_MIN) return null;
    for (let r = 0; r < n; r++) {
      if (r === i) continue;
      const f = rows[r]![i]! / rows[i]![i]!;
      for (let c = i; c <= n; c++) rows[r]![c]! -= f * rows[i]![c]!;
    }
  }
  return rows.map((row, i) => row[n]! / row[i]!);
}

/** The point nearest the origin on the hull of up to four points, and which of them hold it. */
function nearestOnSimplex(s: readonly V3[]): { point: V3; held: V3[] } {
  let best: { point: V3; held: V3[] } = { point: s[0]!, held: [s[0]!] };
  for (let mask = 1; mask < 1 << s.length; mask++) {
    const held = s.filter((_, i) => mask & (1 << i));
    const a = held[0]!;
    const sides = held.slice(1).map((b) => minus(b, a));
    const t = solve(sides.map((x) => [...sides.map((y) => dot(x, y)), -dot(x, a)]));
    if (!t || t.some((x) => x < 0) || t.reduce((x, y) => x + y, 0) > 1) continue;
    const on = (k: 0 | 1 | 2): number => sides.reduce((x, side, i) => x + t[i]! * side[k], a[k]);
    const point: V3 = [on(0), on(1), on(2)];
    if (dot(point, point) < dot(best.point, best.point)) best = { point, held };
  }
  return best;
}

/** The way out of the hull of `kept` to `p`, or null when `p` lies within `tolerance` of it. */
function wayOut(p: V3, kept: readonly V3[], tolerance: number): V3 | null {
  let point = minus(kept[0]!, p);
  let held = [point];
  for (let step = 0; step < SEARCH_STEPS; step++) {
    const length = Math.sqrt(dot(point, point));
    if (length <= tolerance) return null;
    let next = held[0]!;
    let least = Infinity;
    for (const q of kept) {
      const to = minus(q, p);
      const d = dot(to, point);
      if (d < least) [least, next] = [d, to];
    }
    // A plane square to `point` parts the whole hull from `p` by this much.
    if (least / length > tolerance) return minus([0, 0, 0], point);
    // No point of the hull lies nearer, as far as rounding can tell: `p` counts as outside.
    if (held.some((q) => minus(q, next).every((x) => x === 0))) return minus([0, 0, 0], point);
    ({ point, held } = nearestOnSimplex([...held, next]));
  }
  throw new Error('framing: the search for the nearest point did not settle');
}

/** The hull corners of a set, as posed and in their order. */
function cornersOf({ points }: FramingPoints): string {
  const seen = new Set<string>();
  const all: V3[] = [];
  for (let i = 0; i < points.length; i += 3) {
    const p: V3 = [points[i]!, points[i + 1]!, points[i + 2]!];
    if (!p.every(Number.isFinite)) throw new Error('framing: a corner that is not finite');
    const key = p.join();
    if (!seen.has(key)) all.push(p);
    seen.add(key);
  }
  const kept = new Set<V3>();
  const farthest = (way: V3): V3 =>
    all.reduce((a, b) => (dot(b, way) > dot(a, way) ? b : a), all[0]!);
  for (const way of AXES) kept.add(farthest(way));
  for (const p of all) {
    while (!kept.has(p)) {
      const way = wayOut(p, [...kept], FRAMING_HULL_TOLERANCE_METERS);
      if (!way) break;
      const far = farthest(way);
      // Rounding may name a corner already kept: then `p` itself is as far out.
      kept.add(kept.has(far) ? p : far);
    }
  }
  return encodeCorners(all.filter((p) => kept.has(p)).flat());
}

/** A model's file. Its solved motions must be in play. */
export const framingFile = (model: Model): BakedFraming => ({
  format: FRAMING_FORMAT,
  model: model.id,
  hash: modelHash(model),
  rest: model.states.map((_, k) => cornersOf(restPoints(model, k))),
  motion: model.steps.map((_, j) => cornersOf(motionPoints(model, j))),
});

/** A model's file as it is on disk, or null when there is none. */
export function readFraming(id: string): BakedFraming | null {
  const path = bakedPath(id, 'framing');
  return existsSync(path) ? (JSON.parse(readFileSync(path, 'utf8')) as BakedFraming) : null;
}
