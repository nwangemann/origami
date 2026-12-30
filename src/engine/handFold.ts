// One fold made by hand: a corner of the unit square taken to a place, and the paper following.
// The crease is the line midway between where the corner was and where it is held, so the flap is a
// mirror image and nothing stretches. Pure, and stateless: a place gives one fold, whatever way
// the hand came.
//
// A corner taken outward or sideways off its own edges has no small fold: the crease would swing
// across half the sheet for the first hair's breadth. So the corner keeps to the quarter plane
// its two edges span (`handPlace`), where the flap grows from nothing in every direction.
import { apply, reflectAcross } from './geom/iso.ts';
import { side } from './geom/line.ts';
import { splitConvex, transformPoly } from './geom/poly.ts';
import { add, dist, dot, lerp, scale, sub } from './geom/vec.ts';
import { SNAP } from './constants.ts';
import type { Iso2, Line, Vec2 } from './types.ts';

/** The sheet's corners, counter-clockwise. */
export const HAND_SHEET: readonly Vec2[] = [
  [0, 0],
  [1, 0],
  [1, 1],
  [0, 1],
];

export interface HandFold {
  /** The part that lies still, counter-clockwise. */
  still: Vec2[];
  /** The part folded over, where it lies now, counter-clockwise; empty while the sheet is flat. */
  flap: Vec2[];
  /** The crease with the still part on its left, and the flap's way over it; null while flat. */
  crease: Line | null;
  over: Iso2 | null;
}

const flat = (): HandFold => ({ still: [...HAND_SHEET], flap: [], crease: null, over: null });

/** The sheet with this corner (0..3) taken to `place`. */
export function handFold(corner: number, place: Vec2): HandFold {
  const from = HAND_SHEET[corner]!;
  const d = dist(from, place);
  if (d <= SNAP) return flat();
  const way = scale(sub(place, from), 1 / d);
  // The line's left is the side the corner is taken toward.
  const crease: Line = { p: lerp(from, place, 0.5), d: [way[1], -way[0]] };
  const [still, moved] = splitConvex(HAND_SHEET, crease);
  if (moved.length === 0) return flat();
  const over = reflectAcross(crease);
  return { still, flap: transformPoly(over, moved), crease, over };
}

/** The corner's two edges as axes: from it to the next corner, and to the one before. */
function axes(corner: number): [Vec2, Vec2] {
  const from = HAND_SHEET[corner]!;
  return [sub(HAND_SHEET[(corner + 1) % 4]!, from), sub(HAND_SHEET[(corner + 3) % 4]!, from)];
}

/** A point as lengths along the corner's two edges, and back. */
function toEdges(corner: number, p: Vec2): Vec2 {
  const [u, v] = axes(corner);
  const q = sub(p, HAND_SHEET[corner]!);
  return [dot(q, u), dot(q, v)];
}
function fromEdges(corner: number, [x, y]: Vec2): Vec2 {
  const [u, v] = axes(corner);
  return add(HAND_SHEET[corner]!, add(scale(u, x), scale(v, y)));
}

/**
 * The nearest place the corner can be taken to: within its own two edges' quarter, and at most
 * `reach` along each (below 2, or the whole sheet would turn over). The region is convex, so a
 * straight way between two places stays in it.
 *
 * A narrow strip folded along an edge is touchy: a hand's tremble across the edge swings its far
 * end in and out. So within `guide` of an edge the corner is drawn onto it, softly: fully at the
 * edge, not at all from `guide` on.
 */
export function handPlace(corner: number, hand: Vec2, reach: number, guide = 0): Vec2 {
  const keep = (t: number): number => {
    const k = Math.min(reach, Math.max(0, t));
    const s = k / guide;
    return k < guide ? k * s * s * (3 - 2 * s) : k;
  };
  const [x, y] = toEdges(corner, hand);
  return fromEdges(corner, [keep(x), keep(y)]);
}

/** Half a right angle's cosine: where an edge laid on the diagonal ends. */
const H = Math.SQRT1_2;
/** Where a corner is commonly folded to: the others, the middle, and either edge on the diagonal. */
const MARKS: readonly Vec2[] = [
  [1, 1],
  [1, 0],
  [0, 1],
  [0.5, 0.5],
  [1 - H, H],
  [H, 1 - H],
];

/**
 * Where the corner comes to rest when let go: back flat when it was hardly lifted (`flatWithin`),
 * on a mark or a line that makes an even fold when it is `near` one, and else where it is.
 */
export function handRest(
  corner: number,
  place: Vec2,
  flatWithin: number,
  near: { mark: number; line: number },
): Vec2 {
  const at = toEdges(corner, place);
  if (Math.hypot(at[0], at[1]) <= flatWithin) return HAND_SHEET[corner]!;
  const mid = (at[0] + at[1]) / 2;
  // Its own two edges and the diagonal: the paper's edges then lie on each other.
  const lines: Vec2[] = [
    [at[0], 0],
    [0, at[1]],
    [mid, mid],
  ];
  for (const [set, within] of [
    [MARKS, near.mark],
    [lines, near.line],
  ] as const) {
    const best = set.toSorted((a, b) => dist(a, at) - dist(b, at))[0]!;
    if (dist(best, at) <= within) return fromEdges(corner, best);
  }
  return place;
}

/** A line on the open sheet as it lies once folded: its part on the still paper, and on the flap. */
export function handCarry(
  fold: HandFold,
  a: Vec2,
  b: Vec2,
): { still: [Vec2, Vec2] | null; flap: [Vec2, Vec2] | null } {
  const { crease, over } = fold;
  if (!crease || !over) return { still: [a, b], flap: null };
  const [sa, sb] = [side(crease, a), side(crease, b)];
  if (sa >= -SNAP && sb >= -SNAP) return { still: [a, b], flap: null };
  const turned = (p: Vec2, q: Vec2): [Vec2, Vec2] => [apply(over, p), apply(over, q)];
  if (sa <= SNAP && sb <= SNAP) return { still: null, flap: turned(a, b) };
  const x = lerp(a, b, sa / (sa - sb));
  return sa > 0 ? { still: [a, x], flap: turned(x, b) } : { still: [x, b], flap: turned(a, x) };
}
