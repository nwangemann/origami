// A mouth: two walls joined along a bottom edge and up two side creases bow apart, as a paper cup
// opens. Pure engine code, exact on ideal paper.
//
// No rigid motion of the facets does this (the bottom corners lock while the paper folded over the
// side creases stays folded), so the walls bend. Each wall keeps a flat middle, which leans out
// about the bottom edge, and is bent along a fan of rays from each bottom corner, by the same angle
// at every ray, until the side crease is back in the plane the walls started in. The two walls are
// mirror images in that plane, so they agree along the bottom edge and both sides whatever the
// lean, and since paper bent along straight lines keeps every length, nothing stretches. Whatever
// is folded onto a wall (the side flaps, a turned-down rim) lies on it in the flat state and is
// bent along the same lines, so it stays on it: a point of the flat stack goes where its wall
// takes it.
//
// The bottom edge may have no length. A folded helmet's two walls are joined by no crease: they meet
// at the point at its top, and the two slanted folds that close them both run from there. Each wall
// is then bent into a cone from that one point, its flat middle a triangle, and all else is the same.
//
// Paper may stand between the walls, as the sail of a paper boat does between the sides of its hull.
// It is joined to them along the bottom edge alone, which does not move, so it stays as it is, in the
// plane the walls started in. The walls bow away from that plane on either side of it.
import { MOUTH_FLAT_RIM, MOUTH_RAYS, SNAP } from './constants.ts';
import { apply, invert, isUpFacing } from './geom/iso.ts';
import { lineThrough, side } from './geom/line.ts';
import { centroid, overlaps, splitConvex } from './geom/poly.ts';
import { add, cross, dist, dot, lerp, normalize, scale, sub } from './geom/vec.ts';
import { xfCompose, xfRotation, type V3 } from './geom/xf3.ts';
import { planePoly, rankOf, xfOf } from './state.ts';
import type { Bend, Crease, Facet, FlatState, Line, MouthFan, ShapeMouth, Vec2 } from './types.ts';

const RAD = Math.PI / 180;

export interface MouthSpec {
  /**
   * The bottom edge both walls hang on, plane space; for walls that meet at a point, the line
   * through it that their middles lean about.
   */
  line: Line;
  /** Degrees each wall's middle leans out. */
  lean: number;
}

const axis = (d: Vec2): V3 => [d[0], d[1], 0];

/** Strips of one wall: its flat middle, then the first fan's, then the second's. */
export const mouthStrips = (m: ShapeMouth): number =>
  1 + m.fans[0].rays.length + m.fans[1].rays.length;

/** The strip that holds plane point `p`: how many rays of a fan lie between it and the middle. */
export function stripAt(m: ShapeMouth, p: ArrayLike<number>): number {
  let before = 1;
  for (const { apex, rays, turn } of m.fans) {
    let k = 0;
    while (
      k < rays.length &&
      turn * (rays[k]![0] * (p[1]! - apex[1]) - rays[k]![1] * (p[0]! - apex[0])) > 0
    )
      k++;
    if (k > 0) return before + k - 1;
    before += rays.length;
  }
  return 0;
}

const TURN = new Float64Array(12);

/**
 * Writes one wall's strips (from index `o`, 12 numbers each): the middle leaning by `lean`
 * radians (up when positive), each fan bent by `curl` radians at every ray, back toward the plane.
 */
function wallInto(
  m: ShapeMouth,
  lean: number,
  curl: readonly [number, number],
  out: Float64Array,
  o: number,
): void {
  xfRotation(m.base.p, axis(m.base.d), lean, out, o);
  let k = 1;
  m.fans.forEach((fan, i) => {
    let before = 0;
    for (const ray of fan.rays) {
      xfRotation(fan.apex, axis(ray), -fan.turn * curl[i]!, TURN, 0);
      xfCompose(out, o + before * 12, TURN, 0, out, o + k * 12);
      before = k;
      k++;
    }
  });
}

/** How far out of the plane the end of the side crease is once the fan has bent by `curl`. */
function sideHeight(m: ShapeMouth, fan: MouthFan, lean: number, curl: number): number {
  // The side's direction carried back through the bends, last ray first, then the middle's lean.
  let v: V3 = axis(fan.side);
  const turn = (d: Vec2, a: number): void => {
    const c = Math.cos(a);
    const s = Math.sin(a);
    const k = (d[0] * v[0] + d[1] * v[1]) * (1 - c);
    v = [
      v[0] * c + d[1] * v[2] * s + d[0] * k,
      v[1] * c - d[0] * v[2] * s + d[1] * k,
      v[2] * c + (d[0] * v[1] - d[1] * v[0]) * s,
    ];
  };
  for (let i = fan.rays.length - 1; i >= 0; i--) turn(fan.rays[i]!, -fan.turn * curl);
  turn(m.base.d, lean);
  return v[2];
}

/** The bend at each ray that brings the side crease back to the plane: the smallest one. */
function curlFor(m: ShapeMouth, fan: MouthFan, lean: number): number {
  if (lean <= 0) return 0;
  const step = lean / fan.rays.length ** 2;
  let lo = 0;
  let hi = step;
  while (sideHeight(m, fan, lean, hi) > 0) {
    lo = hi;
    hi += step;
    if (hi * fan.rays.length > Math.PI)
      throw new Error(`shape: a mouth cannot lean ${(lean / RAD).toFixed(1)}° with these sides`);
  }
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    if (sideHeight(m, fan, lean, mid) > 0) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

const curls = (m: ShapeMouth, lean: number): [number, number] => [
  curlFor(m, m.fans[0], lean),
  curlFor(m, m.fans[1], lean),
];

/**
 * Every strip's transform with the walls leaning `lean` degrees (plane space, z up): the lower
 * wall's strips, then the upper wall's, 12 numbers each.
 */
export function mouthPose(m: ShapeMouth, lean: number, out: Float64Array): void {
  const a = lean * RAD;
  const curl = curls(m, a);
  wallInto(m, -a, [-curl[0], -curl[1]], out, 0);
  wallInto(m, a, curl, out, mouthStrips(m) * 12);
}

/** Why a flat state has no mouth to open. */
const fail = (why: string): never => {
  throw new Error(`shape: the mouth ${why}`);
};

/**
 * The fan at one bottom corner: from the wall's flat middle, which keeps a share of the rim (`end`
 * to `far`), to the side crease that ends at `end`.
 */
const fanAt = (apex: Vec2, end: Vec2, far: Vec2): MouthFan => {
  const first = normalize(sub(lerp(end, far, (1 - MOUTH_FLAT_RIM) / 2), apex));
  const last = normalize(sub(end, apex));
  const spread = Math.atan2(cross(first, last), dot(first, last));
  const rays = Array.from({ length: MOUTH_RAYS }, (_, k): Vec2 => {
    const a = (spread * k) / MOUTH_RAYS;
    const c = Math.cos(a);
    const s = Math.sin(a);
    return [c * first[0] - s * first[1], s * first[0] + c * first[1]];
  });
  return { apex, rays, side: last, turn: spread > 0 ? 1 : -1 };
};

/** Two walls of a flat state that meet at a point, and the two creases that close their sides. */
interface PointedWalls {
  base: Line;
  walls: [number, number];
  above: number[];
  /** Per side: the point its crease runs from, and the end farthest from it. */
  sides: [{ apex: Vec2; end: Vec2 }, { apex: Vec2; end: Vec2 }];
}

/**
 * The walls of a mouth that closes at a point, when no folded crease lies along `line`: a cut of the
 * stack into the layers above it and the rest, joined only by creases that run from one point of the
 * line, along two directions. Null when the stack has no such cut.
 */
function wallsAtPoint(
  facets: readonly Facet[],
  state: FlatState,
  live: readonly Crease[],
  ends: (c: Crease) => [Vec2, Vec2],
  line: Line,
): PointedWalls | null {
  const ranked = state.leaves.toSorted((f, g) => rankOf(state, f) - rankOf(state, g));
  const found: PointedWalls[] = [];
  for (let cut = 1; cut < ranked.length; cut++) {
    const above = ranked.slice(cut);
    const upper = new Set(above);
    const between = live.filter((c) => upper.has(c.facets[0]) !== upper.has(c.facets[1]));
    const apex = between[0] && ends(between[0]).find((p) => Math.abs(side(line, p)) <= SNAP);
    if (!apex) continue;
    // One end a direction, the farthest; a crease that misses the point rules the cut out.
    const far: Vec2[] = [];
    const joined = between.every((c) => {
      const [a, b] = ends(c);
      const end = dist(apex, a) <= SNAP ? b : a;
      if (end === a && dist(apex, b) > SNAP) return false;
      const k = far.findIndex((p) => Math.abs(cross(sub(p, apex), sub(end, apex))) <= SNAP);
      if (k < 0) far.push(end);
      else if (dist(apex, end) > dist(apex, far[k]!)) far[k] = end;
      return true;
    });
    const walls: [number, number] = [ranked[cut - 1]!, ranked[cut]!];
    const [low, high] = walls.map((id) => planePoly(facets, state, id)) as [Vec2[], Vec2[]];
    if (!joined || far.length !== 2 || !overlaps(low, high)) continue;
    const d = side(line, centroid(high)) > 0 ? line.d : scale(line.d, -1);
    const [first, second] = far.toSorted((a, b) => dot(d, sub(a, b))) as [Vec2, Vec2];
    found.push({
      base: { p: apex, d },
      walls,
      above,
      sides: [
        { apex, end: first },
        { apex, end: second },
      ],
    });
  }
  if (found.length > 1) fail('could open between more than one pair of layers');
  const mouth = found[0];
  if (!mouth) return null;
  // The bends are whole lines through the point, so paper behind it would be bent as well.
  if (
    state.leaves.some((id) => planePoly(facets, state, id).some((p) => side(mouth.base, p) < -SNAP))
  )
    fail('has paper behind the point its walls meet at');
  return mouth;
}

/** The layers of the upper of two walls that one crease joins along the bottom edge. */
function layersAbove(state: FlatState, bottom: Crease): number[] {
  const [floor, roof] = bottom.facets.map((id) => rankOf(state, id)).toSorted((a, b) => a - b) as [
    number,
    number,
  ];
  if (state.leaves.some((id) => rankOf(state, id) > floor && rankOf(state, id) < roof))
    fail('has paper between its walls');
  return state.leaves.filter((id) => rankOf(state, id) >= roof);
}

/** Two walls joined along their sides, with paper between them that stands on the bottom edge. */
interface PartedWalls {
  /** The bottom edge's ends, plane space. */
  ends: [Vec2, Vec2];
  /** The two walls' layers next to the paper between them, lower then upper. */
  walls: [number, number];
  above: number[];
  standing: number[];
}

/**
 * The walls of a mouth with paper standing between them, when several folded creases (`bottoms`)
 * lie along its bottom edge: cut there, the stack must fall into the two walls, which hold its
 * lowest and its highest layer, and paper that lies between them throughout.
 */
function wallsRoundPaper(
  state: FlatState,
  live: readonly Crease[],
  ends: (c: Crease) => [Vec2, Vec2],
  line: Line,
  bottoms: readonly Crease[],
): PartedWalls {
  const cut = new Set(bottoms);
  const ranked = state.leaves.toSorted((f, g) => rankOf(state, f) - rankOf(state, g));
  const walls = new Set([ranked[0]!]);
  for (const id of walls)
    for (const c of live) {
      if (cut.has(c) || !c.facets.includes(id)) continue;
      walls.add(c.facets[0] === id ? c.facets[1] : c.facets[0]);
    }
  const standing = ranked.filter((id) => !walls.has(id));
  if (standing.length === 0 || !walls.has(ranked.at(-1)!))
    return fail('has several folded creases along its line, but no two walls with paper between');
  const floor = rankOf(state, standing[0]!);
  const roof = rankOf(state, standing.at(-1)!);
  if ([...walls].some((id) => rankOf(state, id) > floor && rankOf(state, id) < roof))
    fail('has a wall’s paper among the layers that stand between its walls');
  if (bottoms.some((c) => walls.has(c.facets[0]) === walls.has(c.facets[1])))
    fail('has a crease along its line that does not join a wall to the paper between');
  const hull = ranked.filter((id) => walls.has(id));
  const above = hull.filter((id) => rankOf(state, id) > roof);
  const along = bottoms.flatMap(ends).toSorted((a, b) => dot(line.d, sub(a, b)));
  return {
    ends: [along[0]!, along.at(-1)!],
    walls: [hull[hull.length - above.length - 1]!, above[0]!],
    above,
    standing,
  };
}

/** Finds the mouth over the bottom edge `spec.line` in a flat state, or says why there is none. */
export function readMouth(
  facets: readonly Facet[],
  creases: readonly Crease[],
  state: FlatState,
  spec: MouthSpec,
): ShapeMouth {
  if (!(spec.lean > 0 && spec.lean < 90)) fail(`leans ${spec.lean}°; use 0 < lean < 90`);
  const here = new Set(state.leaves);
  const live = creases.filter((c) => here.has(c.facets[0]) && here.has(c.facets[1]));
  const ends = (c: Crease): [Vec2, Vec2] => {
    const x = xfOf(state, c.facets[0]);
    return [apply(x, c.a), apply(x, c.b)];
  };
  const bottoms = live.filter(
    (c) =>
      Math.abs(state.angle.get(c.id) ?? 0) > SNAP &&
      ends(c).every((p) => Math.abs(side(spec.line, p)) <= SNAP),
  );
  if (bottoms.length === 0) {
    const found = wallsAtPoint(facets, state, live, ends, spec.line);
    if (!found)
      return fail(
        'needs one folded crease along its line, or side creases that run from one point of it',
      );
    const { sides, ...rest } = found;
    const [s, t] = sides;
    return {
      ...rest,
      lean: spec.lean,
      fans: [fanAt(s.apex, s.end, t.end), fanAt(t.apex, t.end, s.end)],
    };
  }
  const bottom = bottoms.length === 1 ? bottoms[0]! : null;
  const parted = bottom ? null : wallsRoundPaper(state, live, ends, spec.line, bottoms);
  const above = parted ? parted.above : layersAbove(state, bottom!);
  const upper = new Set(above);

  // The bottom edge, with the walls on its left.
  let [p, q] = parted ? parted.ends : ends(bottom!);
  if (side(lineThrough(p, q), centroid(planePoly(facets, state, above[0]!))) < 0) [p, q] = [q, p];
  const base = lineThrough(p, q);

  // The side creases: everything else that joins the two walls runs from a bottom corner.
  const corners: { apex: Vec2; end: Vec2 | null }[] = [
    { apex: p, end: null },
    { apex: q, end: null },
  ];
  for (const c of live) {
    if (bottoms.includes(c) || upper.has(c.facets[0]) === upper.has(c.facets[1])) continue;
    const [a, b] = ends(c);
    const from = corners.find((k) => dist(k.apex, a) <= SNAP || dist(k.apex, b) <= SNAP);
    if (!from) {
      fail(`is closed by crease ${c.id}, which does not run from a bottom corner`);
      continue;
    }
    const far = dist(from.apex, a) <= SNAP ? b : a;
    if (from.end && Math.abs(cross(sub(from.end, from.apex), sub(far, from.apex))) > SNAP)
      fail('has two side creases at one corner');
    if (!from.end || dist(from.apex, far) > dist(from.apex, from.end)) from.end = far;
  }
  const [left, right] = corners as [(typeof corners)[0], (typeof corners)[0]];
  if (!left.end || !right.end) return fail('needs a side crease at both ends of its bottom edge');

  return {
    base,
    ...(bottom ? { crease: bottom.id } : {}),
    lean: spec.lean,
    above,
    ...(parted ? { walls: parted.walls, standing: parted.standing } : {}),
    fans: [fanAt(left.apex, left.end, right.end), fanAt(right.apex, right.end, left.end)],
  };
}

/**
 * Lines (plane space) that cut the walls' strips into cells no larger than about `edge`: across the
 * walls, level with the bottom edge, and between the fans, dividing the flat middle.
 */
export function mouthGrid(
  facets: readonly Facet[],
  state: FlatState,
  m: ShapeMouth,
  edge: number,
): Line[] {
  const up: Vec2 = [-m.base.d[1], m.base.d[0]];
  const reach = Math.max(
    ...state.leaves.flatMap((id) => planePoly(facets, state, id).map((p) => side(m.base, p))),
  );
  const rows = Math.ceil(reach / edge - SNAP);
  const out: Line[] = [];
  for (let k = 1; k < rows; k++) {
    const h = (reach * k) / rows;
    out.push({ p: [m.base.p[0] + up[0] * h, m.base.p[1] + up[1] * h], d: m.base.d });
  }
  // The middle runs from the bottom edge to the rim, between the fans' first rays.
  const [a, b] = m.fans;
  const rim = (f: MouthFan): Vec2 => add(f.apex, scale(f.rays[0]!, reach / dot(f.rays[0]!, up)));
  const columns = Math.ceil(Math.max(dist(a.apex, b.apex), dist(rim(a), rim(b))) / edge - SNAP);
  for (let k = 1; k < columns; k++)
    out.push(lineThrough(lerp(a.apex, b.apex, k / columns), lerp(rim(a), rim(b), k / columns)));
  // Paper that reaches past a side crease (a helmet's horns) rides on the last strip: more rays.
  for (const { apex, side: last, turn } of m.fans) {
    let spread = 0;
    let far = 0;
    for (const id of state.leaves)
      for (const p of planePoly(facets, state, id)) {
        const v = sub(p, apex);
        const past = turn * Math.atan2(cross(last, v), dot(last, v));
        if (past <= SNAP || dot(v, v) <= SNAP) continue;
        spread = Math.max(spread, past);
        far = Math.max(far, dist(p, apex));
      }
    const rays = Math.ceil((spread * far) / edge - SNAP);
    for (let k = 0; k < rays; k++) {
      const c = Math.cos((spread * k) / rays);
      const s = turn * Math.sin((spread * k) / rays);
      out.push({ p: apex, d: [c * last[0] - s * last[1], s * last[0] + c * last[1]] });
    }
  }
  return out;
}

/** What a mouth leaves behind: the angles of the creases it opens, and every bend it makes. */
export function mouthEnd(
  facets: readonly Facet[],
  creases: readonly Crease[],
  state: FlatState,
  m: ShapeMouth,
): { angles: Map<number, number>; bends: Bend[] } {
  const strips = mouthStrips(m);
  const xf = new Float64Array(strips * 2 * 12);
  mouthPose(m, m.lean, xf);
  const curl = curls(m, m.lean * RAD);
  const upper = new Set(m.above);
  const standing = new Set(m.standing);
  const here = new Set(state.leaves);

  // A crease between the walls is open by twice its strip's angle to the plane, and one between a
  // wall and the paper that stands there by its middle's lean.
  const angles = new Map<number, number>();
  for (const c of creases) {
    if (!here.has(c.facets[0]) || !here.has(c.facets[1])) continue;
    if (standing.has(c.facets[0]) !== standing.has(c.facets[1])) {
      angles.set(c.id, Math.sign(state.angle.get(c.id) ?? 0) * (180 - m.lean));
      continue;
    }
    if (upper.has(c.facets[0]) === upper.has(c.facets[1])) continue;
    let strip = 0;
    if (c.id !== m.crease) {
      const x = xfOf(state, c.facets[0]);
      const mid = lerp(apply(x, c.a), apply(x, c.b), 0.5);
      const first = m.fans[0];
      const onFirst = Math.abs(cross(first.side, sub(mid, first.apex))) <= SNAP;
      strip = onFirst ? first.rays.length : strips - 1;
    }
    const tilt = Math.acos(Math.min(1, xf[(strips + strip) * 12 + 8]!)) / RAD;
    if (tilt >= 90) throw new Error('shape: the mouth opens its sides past flat; lean it less');
    angles.set(c.id, Math.sign(state.angle.get(c.id) ?? 0) * (180 - 2 * tilt));
  }

  // The upper wall bends down from its middle, a mountain seen from above; the lower wall up.
  const bends: Bend[] = [];
  for (const id of state.leaves) {
    if (standing.has(id)) continue;
    const poly = planePoly(facets, state, id);
    const x = xfOf(state, id);
    const back = invert(x);
    const sign = (upper.has(id) ? -1 : 1) * (isUpFacing(x) ? 1 : -1);
    m.fans.forEach((fan, i) => {
      for (const ray of fan.rays) {
        const line: Line = { p: fan.apex, d: ray };
        const [l, r] = splitConvex(poly, line);
        if (l.length < 3 || r.length < 3) continue;
        const on = l
          .filter((p) => Math.abs(side(line, p)) <= SNAP)
          .toSorted((a, b) => dot(ray, a) - dot(ray, b));
        bends.push({
          facet: id,
          a: apply(back, on[0]!),
          b: apply(back, on.at(-1)!),
          angle: (sign * curl[i]!) / RAD,
        });
      }
    });
  }
  return { angles, bends };
}
