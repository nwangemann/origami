// A box pulled up from a flat strip: the sheet's two long sides lie folded in on top of it, and the
// ends rise as the sides part. Pure engine code, exact on ideal paper.
//
// It is one rigid motion from the flat state, with one degree of freedom. The floor stays. Each
// side stands up on the strip's folded edge and becomes a long wall; each end stands up on a crease
// across the strip, and what lies beyond the wall's height turns out again as a handle. At each
// corner the side's square of paper is cut by a diagonal into two gussets: the one by the end rides
// on it, folded over it as it was, and the one by the wall folds shut on the diagonal against it.
// With an end raised by b, a wall stands at 2 atan(sin b): the one angle at which the gusset
// between them keeps its size. Driven by the walls instead, the ends would start at endless speed.
import { SNAP } from './constants.ts';
import { det } from './geom/iso.ts';
import { reflectPoint, side } from './geom/line.ts';
import { ccw, overlaps } from './geom/poly.ts';
import { add, dot, normalize, perp, scale, sub } from './geom/vec.ts';
import { xfCompose, xfIdentity, xfRotation, type V3, type Xf } from './geom/xf3.ts';
import { foldedAngles } from './pockets.ts';
import { planePoly, rankOf, xfOf } from './state.ts';
import type { Crease, Facet, FlatState, Line, ShapeBox, Vec2 } from './types.ts';

const RIGHT = Math.PI / 2;
const RIGHT_DEG = 90;

export interface BoxSpec {
  /** The two creases across the strip that the ends stand up on, plane space. */
  ends: [Line, Line];
}

// --- The bodies --------------------------------------------------------------------------------

/** The floor, the two walls, then an end, its handle and its two loose gussets, twice. */
const FLOOR = 0;
const WALL = 1;
const END = 3;
const PER_END = 4;
export const BOX_BODIES = END + 2 * PER_END;

/** A side's or an end's number: 0 across or along the strip, 1 the other way. */
type Which = 0 | 1;
const which = (x: number): Which => (x > 0 ? 0 : 1);
const signOf = (w: number): 1 | -1 => (w === 0 ? 1 : -1);
const wall = (x: Which): number => WALL + x;
const end = (y: number): number => END + y * PER_END;
const handle = (y: number): number => end(y) + 1;
const gusset = (y: number, x: number): number => end(y) + 2 + x;

/** Per body: the body it turns on. */
export const boxParents = (): Int32Array =>
  Int32Array.from({ length: BOX_BODIES }, (_, b) => {
    const part = b < END ? 0 : (b - END) % PER_END;
    return part === 0 ? FLOOR : b - part;
  });

/** Whether a body is a gusset that folds shut against its end. */
export const isGusset = (b: number): boolean => b >= END && (b - END) % PER_END >= 2;

/** Whether a body is the paper beyond the top of an end. */
export const isHandle = (b: number): boolean => b >= END && (b - END) % PER_END === 1;

/**
 * Per body: how high the axis it turns about lies, in layers up the body it turns on. The strip is
 * at 0 and the sides at 1: a wall turns between the two, an end and a handle on the strip itself,
 * and a gusset above the layer it folds shut on, so that it lands on top of that.
 */
export const boxPivots = (): Float64Array =>
  Float64Array.from({ length: BOX_BODIES }, (_, b) =>
    b === FLOOR ? 0 : b < END ? 0.5 : isGusset(b) ? 1.5 : 0,
  );

// --- The motion --------------------------------------------------------------------------------

/** Writes every body's transform at progress e (plane space, z up, the floor still). */
export function boxPose(box: ShapeBox): (e: number, out: Xf) => void {
  const { at, along, length, width, height } = box;
  // Worked out about the floor's middle, the strip running along y, and brought into place after.
  const place = new Float64Array(12);
  const back = new Float64Array(12);
  const turn = Math.atan2(-along[0], along[1]);
  xfRotation([0, 0], [0, 0, 1], turn, place, 0);
  xfRotation([0, 0], [0, 0, 1], -turn, back, 0);
  place[9] = at[0];
  place[10] = at[1];
  for (let i = 0; i < 2; i++) back[9 + i] = -(back[i * 3]! * at[0] + back[i * 3 + 1]! * at[1]);
  const own = new Float64Array(BOX_BODIES * 12);
  const moved = new Float64Array(12);
  const X: V3 = [1, 0, 0];
  const Y: V3 = [0, 1, 0];
  return (e, out) => {
    const b = e * RIGHT;
    const stand = 2 * Math.atan(Math.sin(b));
    const [cw, sw, ce, se] = [Math.cos(stand), Math.sin(stand), Math.cos(b), Math.sin(b)];
    xfIdentity(own, 0);
    for (const x of [0, 1] as const)
      xfRotation([signOf(x) * width, 0], Y, signOf(x) * stand, own, wall(x) * 12);
    for (const y of [0, 1] as const) {
      const sy = signOf(y);
      xfRotation([0, sy * length], X, sy * b, own, end(y) * 12);
      xfRotation([0, sy * (length + height)], X, -sy * b, moved, 0);
      xfCompose(own, end(y) * 12, moved, 0, own, handle(y) * 12);
      for (const x of [0, 1] as const) {
        const sx = signOf(x);
        // The gusset's edge on the wall goes up with it, and its diagonal lies on the end: so the
        // way along the strip is the diagonal less that edge.
        const ex = cw;
        const ez = -sx * sw;
        const [fx, fy, fz] = [sx * sy * (cw - 1), ce, sy * (se - sw)];
        const o = gusset(y, x) * 12;
        own.set([ex, fx, -ez * fy, 0, fy, ez * fx - ex * fz, ez, fz, ex * fy], o);
        const corner = [sx * width, sy * length, 0];
        for (let i = 0; i < 3; i++)
          own[o + 9 + i] =
            corner[i]! - own[o + i * 3]! * corner[0]! - own[o + i * 3 + 1]! * corner[1]!;
      }
    }
    for (let k = 0; k < BOX_BODIES; k++) {
      xfCompose(own, k * 12, back, 0, moved, 0);
      xfCompose(place, 0, moved, 0, out, k * 12);
    }
  };
}

// --- Reading a flat state ----------------------------------------------------------------------

/** Why a flat state is no box to pull up. */
const fail = (why: string): never => {
  throw new Error(`shape: the box ${why}`);
};

/** Finds the box between the two end creases in a flat state, or says why there is none. */
export function readBox(
  facets: readonly Facet[],
  state: FlatState,
  spec: BoxSpec,
  root: number,
): ShapeBox {
  const [first, second] = spec.ends;
  if (Math.abs(first.d[0] * second.d[1] - first.d[1] * second.d[0]) > SNAP)
    fail('needs two end creases that run the same way');
  const polys = new Map(state.leaves.map((id) => [id, planePoly(facets, state, id)]));
  const facing = (id: number): number => Math.sign(det(xfOf(state, id)));
  // The strip shows one face of the paper and the sides folded in over it the other.
  const sides = state.leaves.filter((id) => facing(id) !== facing(root));
  const strip = state.leaves.filter((id) => facing(id) === facing(root));
  for (const layer of [sides, strip])
    layer.forEach((f, i) => {
      if (layer.slice(i + 1).some((g) => overlaps(polys.get(f)!, polys.get(g)!)))
        fail('needs a strip of one layer with one layer folded in over it from each side');
    });
  for (const f of sides)
    for (const g of strip)
      if (overlaps(polys.get(f)!, polys.get(g)!) && rankOf(state, f) < rankOf(state, g))
        fail('needs its sides folded in on top');

  // Along the strip to the first end, and across it.
  const away = side(first, second.p);
  const along = scale(perp(first.d), away > 0 ? -1 : 1);
  const across: Vec2 = [along[1], -along[0]];
  const xs = [...polys.values()].flat().map((p) => dot(p, across));
  const width = (Math.max(...xs) - Math.min(...xs)) / 2;
  const middle = (Math.max(...xs) + Math.min(...xs)) / 2;
  const length = Math.abs(away) / 2;
  const y0 = (dot(first.p, along) + dot(second.p, along)) / 2;
  const at: Vec2 = [middle * across[0] + y0 * along[0], middle * across[1] + y0 * along[1]];
  /** From the strip's folded edge inward, and from the end's crease outward. */
  const reach = (p: Vec2): { u: number; v: number; x: number; y: number } => {
    const q = sub(p, at);
    const [x, y] = [dot(q, across), dot(q, along)];
    return { x, y, u: width - Math.abs(x), v: Math.abs(y) - length };
  };
  const height = Math.max(0, ...sides.flatMap((id) => polys.get(id)!.map((p) => reach(p).u)));
  if (length <= SNAP || height <= SNAP) fail('has no floor or no walls');

  const part = new Map<number, number>();
  for (const id of state.leaves) {
    const pts = polys.get(id)!.map(reach);
    const all = (test: (r: (typeof pts)[number]) => boolean): boolean => pts.every(test);
    const mean = (k: 'x' | 'y'): number => pts.reduce((s, r) => s + r[k], 0);
    const [x, y] = [which(mean('x')), which(mean('y'))];
    const folded = facing(id) !== facing(root);
    // A side's paper stays on its own half, and all but the floor on its own end.
    const own =
      (!folded || all((r) => r.x * signOf(x) >= -SNAP)) &&
      (all((r) => r.v <= SNAP) || all((r) => r.y * signOf(y) >= 0));
    if (own && all((r) => r.v <= SNAP)) part.set(id, folded ? wall(x) : FLOOR);
    else if (own && all((r) => r.v >= height - SNAP)) part.set(id, handle(y));
    else if (own && all((r) => r.v >= -SNAP && r.v <= height + SNAP)) {
      if (!folded || all((r) => r.v >= r.u - SNAP)) part.set(id, end(y));
      else if (all((r) => r.v <= r.u + SNAP)) part.set(id, gusset(y, x));
    }
    if (!part.has(id))
      fail(
        `cannot open: facet ${id} is not creased at its ends, a wall’s height beyond them and on the diagonal of every corner`,
      );
  }
  if (part.get(root) !== FLOOR) fail('needs its root on the floor');
  return { at, along, length, width, height, part };
}

/** The angles, in signed degrees, of every crease the box leaves other than it was. */
export function boxEnd(
  facets: readonly Facet[],
  creases: readonly Crease[],
  state: FlatState,
  box: ShapeBox,
): Map<number, number> {
  const pose = boxPose(box);
  const [last, half] = [new Float64Array(BOX_BODIES * 12), new Float64Array(BOX_BODIES * 12)];
  pose(1, last);
  pose(1 / 2, half);
  const angles = foldedAngles(facets, creases, state, box.part, last, half);
  // Everything in the finished box is square or shut.
  for (const [id, a] of angles) angles.set(id, Math.round(a / RIGHT_DEG) * RIGHT_DEG);
  return angles;
}

// --- The finished layers -----------------------------------------------------------------------

/**
 * The pairs of leaves that come to lie on each other: each leaf of a gusset that folds shut, and
 * every one of its end's that lies where the diagonal mirrors it to.
 */
export function boxLandings(
  facets: readonly Facet[],
  state: FlatState,
  box: ShapeBox,
): [number, number][] {
  const { at, along, length, width } = box;
  const across: Vec2 = [along[1], -along[0]];
  const parents = boxParents();
  return [...box.part].flatMap(([f, b]): [number, number][] => {
    if (!isGusset(b)) return [];
    const y = signOf((b - END) / PER_END >= 1 ? 1 : 0);
    const x = signOf(((b - END) % PER_END) - 2);
    const diagonal: Line = {
      p: add(at, add(scale(across, x * width), scale(along, y * length))),
      d: normalize(sub(scale(along, y), scale(across, x))),
    };
    const image = ccw(planePoly(facets, state, f).map((p) => reflectPoint(diagonal, p)));
    return [...box.part].flatMap(([g, on]): [number, number][] =>
      on === parents[b] && overlaps(image, planePoly(facets, state, g)) ? [[f, g]] : [],
    );
  });
}

/** The heights of the finished box's layers, up each facet's own flat upper side. */
export const boxHeights = (box: ShapeBox, levels: ReadonlyMap<number, number>) =>
  new Map(
    [...box.part].map(([id, b]) => {
      const h = levels.get(id) ?? 0;
      // A gusset is turned over about an axis above it.
      return [id, isGusset(b) ? h - 2 * boxPivots()[b]! : h];
    }),
  );
