// Hinge motion: the moving facets turn rigidly about one plane line, lifted
// to an axis height, with the paper rolling over a soft curve near the crease mid-fold. This file
// prepares a hinge once per phase and turns one point at a time; `pose.ts` drives it per frame.
import {
  LIFT_CLEARANCE,
  ROLL_INNER,
  ROLL_LAG,
  ROLL_ROWS,
  ROLL_SLIP,
  ROLL_WIDTH,
  SNAP,
  TH,
  TH_LIFT_FACTOR,
} from '../constants.ts';
import { applyLine, invert } from '../geom/iso.ts';
import { side } from '../geom/line.ts';
import { facetOf, planePoly, xfOf } from '../state.ts';
import type { Facet, FlatState, HingeGroup, Line, Model, Vec2 } from '../types.ts';

/** A hinge ready to turn points: its axis in plane space and height, and its direction. */
export interface HingeRig {
  /** A point on the axis and its unit direction (plane space). */
  px: number;
  py: number;
  dx: number;
  dy: number;
  /** The axis's left normal: the side the moving facets start on. */
  nx: number;
  ny: number;
  /** Axis height, paper units above the slab. */
  h0: number;
  /** +1 turns the moving side up toward the viewer (valley), −1 down (mountain). */
  sign: 1 | -1;
  /** Farthest reach of the moving facets from the axis, paper units. */
  reach: number;
}

export function rigFromLine(line: Line, h0: number, sign: 1 | -1, reach: number): HingeRig {
  const [dx, dy] = line.d;
  return { px: line.p[0], py: line.p[1], dx, dy, nx: -dy, ny: dx, h0, sign, reach };
}

/** True when the polygon has an edge lying on the line. */
function hasEdgeOn(poly: readonly Vec2[], line: Line): boolean {
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]!;
    const b = poly[(i + 1) % poly.length]!;
    if (Math.abs(side(line, a)) <= SNAP && Math.abs(side(line, b)) <= SNAP) return true;
  }
  return false;
}

/**
 * Prepares one hinge group. `shift` is how far the still facets on the line rise over the
 * phase (a mountain fold slides the moving stack under them). Less that, a layer at height h_from
 * lands at h_to, turned over about the middle of the two; the axis is the middle of the innermost
 * layer's, so the whole stack stays on one side of it and never passes through the still paper.
 * For one sheet folded in half it is half a layer above the still facet.
 */
export function prepareHinge(
  model: Pick<Model, 'facets' | 'creases'>,
  from: FlatState,
  levelsFrom: ReadonlyMap<number, number>,
  levelsTo: ReadonlyMap<number, number>,
  group: HingeGroup,
): HingeRoll {
  const { facets } = model;
  const moving = new Set(group.moving);
  const line = group.line;
  const sign = group.mv === 'valley' ? 1 : -1;
  const onLine = (id: number): boolean => hasEdgeOn(planePoly(facets, from, id), line);
  const still = from.leaves.filter((id) => !moving.has(id) && onLine(id));
  const rise = (id: number): number => (levelsTo.get(id) ?? 0) - (levelsFrom.get(id) ?? 0);
  // Under the paper it slides below, a mountain fold's stack rises with the facet that rises most.
  const rises = still.map(rise);
  const middle = !rises.length
    ? 0
    : sign < 0
      ? Math.max(0, ...rises)
      : rises.reduce((sum, r) => sum + r, 0) / rises.length;
  const shift = sign > 0 ? riseOfBed(model, from, levelsFrom, levelsTo, group, middle) : middle;
  // Levels the way the fold goes, the still paper on the line held.
  const start = (id: number): number => sign * (levelsFrom.get(id) ?? 0);
  const land = (id: number): number => sign * ((levelsTo.get(id) ?? 0) - shift);
  const movingOn = group.moving.filter(onLine);
  const ids = movingOn.length ? movingOn : group.moving;
  // A fold lands its layers on top, so the innermost starts highest; an unfold the other way.
  const way = ids.reduce((sum, id) => sum + land(id) - start(id), 0) >= 0 ? 1 : -1;
  const innerFrom = way * Math.max(...ids.map((id) => way * start(id)));
  const innerTo = way * Math.min(...ids.map((id) => way * land(id)));
  const axis = (innerFrom + innerTo) / 2;
  // Every layer's distance from the curve, at both ends.
  const offs = group.moving.flatMap((id) => [start(id) - axis, axis - land(id)]);
  const spread = (Math.max(...offs) - Math.min(...offs)) * TH;
  const step = coplanarStep(model, from, group, start, land) * TH;
  return {
    hinge: rigFromLine(line, sign * axis * TH, sign, hingeReach(facets, from, group)),
    shift: shift * TH,
    most: Math.min(
      ROLL_LAG,
      spread > 0 ? ((1 - ROLL_INNER) * ROLL_WIDTH) / spread : ROLL_LAG,
      step > 0 ? ROLL_SLIP / step : ROLL_LAG,
    ),
    depth: -Math.min(...offs) * TH,
    past: way * Math.max(0, (way * (innerFrom - innerTo)) / 2) * TH,
    cos: 1,
    sin: 0,
    lag: 0,
    inner: ROLL_WIDTH,
    curve: 0,
    phi0: 0,
    cos0: 1,
    sin0: 0,
    endX: 0,
    endZ: 0,
    out: 0,
  };
}

/**
 * How far a valley fold's stack rises with the still paper: `middle`, the mean rise of the still
 * facets on the line, unless the paper it lands on moves otherwise. The paper on the line's two
 * sides can rise by different amounts, as where a flap's lower layer opens flat under the paper
 * beside it. About the mean, the innermost layer would then turn less than half a layer above the
 * paper it lands on, and pass through it; the stack goes with that paper instead.
 */
function riseOfBed(
  model: Pick<Model, 'facets' | 'creases'>,
  from: FlatState,
  levelsFrom: ReadonlyMap<number, number>,
  levelsTo: ReadonlyMap<number, number>,
  group: HingeGroup,
  middle: number,
): number {
  const { line } = group;
  const moving = new Set(group.moving);
  const flap = group.moving.flatMap((id) => spanOn(planePoly(model.facets, from, id), line));
  // The topmost still facet on the landing side, along the part of the line the flap turns on.
  let bed: number | null = null;
  for (const id of from.leaves) {
    if (moving.has(id)) continue;
    const poly = planePoly(model.facets, from, id);
    if (poly.some((p) => side(line, p) > SNAP)) continue;
    const meets = spanOn(poly, line).some(([a, b]) =>
      flap.some(([c, d]) => Math.min(b, d) - Math.max(a, c) > SNAP),
    );
    if (meets && (bed === null || (levelsFrom.get(id) ?? 0) > (levelsFrom.get(bed) ?? 0))) bed = id;
  }
  if (bed === null) return middle;
  const top = levelsFrom.get(bed) ?? 0;
  const hinged = group.moving.filter((id) => hasEdgeOn(planePoly(model.facets, from, id), line));
  // Only a flap that lies over that paper before and after folds onto it.
  const innerFrom = Math.max(...hinged.map((id) => levelsFrom.get(id) ?? 0));
  const innerTo = Math.min(...hinged.map((id) => levelsTo.get(id) ?? 0));
  const rise = (levelsTo.get(bed) ?? 0) - top;
  if (hinged.length === 0 || innerFrom < top || innerTo <= top + rise) return middle;
  return (innerFrom + innerTo - middle) / 2 < top + 1 / 2 - SNAP ? rise : middle;
}

const folded = (state: FlatState, crease: number): boolean => (state.angle.get(crease) ?? 0) !== 0;

/**
 * Whether still paper beside the crease goes from under a layer of the flap to over it. It does
 * where the flap's upper layer folds and its lower one opens flat: the lower layer lies over the
 * upper one after the turn, and the sheet it is part of comes up with it. A fold whose creases all
 * close, or all open, has no such sheet.
 */
export function stillPasses(
  model: Pick<Model, 'facets'>,
  from: FlatState,
  to: FlatState,
  levelsFrom: ReadonlyMap<number, number>,
  levelsTo: ReadonlyMap<number, number>,
  group: HingeGroup,
): boolean {
  if (!group.creases.some((id) => folded(from, id) && !folded(to, id))) return false;
  if (!group.creases.some((id) => !folded(from, id) && folded(to, id))) return false;
  const { line } = group;
  const moving = new Set(group.moving);
  const spans = (id: number): [number, number][] => spanOn(planePoly(model.facets, from, id), line);
  const flap = group.moving.map((id) => ({ id, on: spans(id) }));
  return from.leaves.some((id) => {
    if (moving.has(id)) return false;
    const on = spans(id);
    return flap.some(
      (layer) =>
        layer.on.some(([c, d]) => on.some(([a, b]) => Math.min(b, d) - Math.max(a, c) > SNAP)) &&
        (levelsFrom.get(id) ?? 0) < (levelsFrom.get(layer.id) ?? 0) &&
        (levelsTo.get(id) ?? 0) > (levelsTo.get(layer.id) ?? 0),
    );
  });
}

/** The stretches of a polygon's edges that lie on the line, by distance along it. */
function spanOn(poly: readonly Vec2[], line: Line): [number, number][] {
  const out: [number, number][] = [];
  const along = (p: Vec2): number =>
    (p[0] - line.p[0]) * line.d[0] + (p[1] - line.p[1]) * line.d[1];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]!;
    const b = poly[(i + 1) % poly.length]!;
    if (Math.abs(side(line, a)) > SNAP || Math.abs(side(line, b)) > SNAP) continue;
    const [s, t] = [along(a), along(b)];
    out.push([Math.min(s, t), Math.max(s, t)]);
  }
  return out;
}

/**
 * The largest step in level, at either end of the phase, between two moving facets of one sheet
 * that lie side by side across an open crease: rolling, they slip apart by it times the lag.
 */
function coplanarStep(
  model: Pick<Model, 'facets' | 'creases'>,
  from: FlatState,
  group: HingeGroup,
  start: (id: number) => number,
  land: (id: number) => number,
): number {
  const moving = new Set(group.moving);
  const mover = (id: number): number | null => {
    let cur: number | null = id;
    while (cur !== null && !moving.has(cur)) cur = facetOf(model.facets, cur).parent;
    return cur;
  };
  let step = 0;
  for (const c of model.creases) {
    if (Math.abs(from.angle.get(c.id) ?? 0) > SNAP) continue;
    const f = mover(c.facets[0]);
    const g = mover(c.facets[1]);
    if (f === null || g === null || f === g) continue;
    step = Math.max(step, Math.abs(start(f) - start(g)), Math.abs(land(f) - land(g)));
  }
  return step;
}

/** Farthest reach of a group's moving facets from its line in `from`, paper units. */
export function hingeReach(facets: readonly Facet[], from: FlatState, group: HingeGroup): number {
  let reach = 0;
  for (const id of group.moving) {
    for (const p of planePoly(facets, from, id)) {
      reach = Math.max(reach, Math.abs(side(group.line, p)));
    }
  }
  return reach;
}

/**
 * The amplitude of the whole-model lift during a mountain hinge:
 * `TH_LIFT_FACTOR · extent`, raised to the moving paper's reach below the axis plus a clearance,
 * so the paper never passes through the slab. Zero when nothing would go below the slab.
 */
export function mountainLift(h: HingeRig, extent: number): number {
  if (h.sign > 0 || h.reach <= h.h0) return 0;
  return Math.max(TH_LIFT_FACTOR * extent, h.reach - h.h0 + LIFT_CLEARANCE);
}

/**
 * A hinge group's turn with the paper rolling near the crease. In the plane across the
 * crease (x away from it on the moving side, z the way the fold goes, origin on the axis) the
 * moving stack follows one curve: it leaves the crease at the angle θ − lag, bends evenly over the
 * length `inner`, and runs straight on at θ. Every layer keeps its own distance from that curve
 * and its own arc length, so no layer stretches and none meets its neighbor; the layers slip
 * along each other by their distance times the lag. The lag is 0 at both ends, where this is the
 * flat stack.
 */
export interface HingeRoll {
  hinge: HingeRig;
  /** How far the still paper on the line rises over the phase, paper units; the group rises too. */
  shift: number;
  /**
   * The largest lag, radians: `ROLL_LAG`, less where a thick stack leaves less room to bend, or
   * where facets of one sheet lie side by side at different levels.
   */
  most: number;
  /** How far outside the curve the outermost layer lies, paper units (negative: inside). */
  depth: number;
  /**
   * How far a layer on the line reaches past the axis, paper units: where layers of the stack
   * start or land beside each other at one level, no one axis has them all on its outer side.
   * Positive for a fold, negative for an unfold.
   */
  past: number;
  // The curve at the current moment (`setRoll`).
  /** The cosine and sine of θ. */
  cos: number;
  sin: number;
  lag: number;
  /** Length of the bent part along the curve, and its curvature (lag / inner). */
  inner: number;
  curve: number;
  /** The angle at the crease, with its cosine and sine. */
  phi0: number;
  cos0: number;
  sin0: number;
  /** Where the bent part ends. */
  endX: number;
  endZ: number;
  /** How far the whole stack stands off the crease, so that no layer cuts into the still paper. */
  out: number;
}

/** Brings a roll to the hinge angle θ. */
export function setRoll(r: HingeRoll, theta: number): void {
  r.cos = Math.cos(theta);
  r.sin = Math.sin(theta);
  r.lag = r.most * r.sin;
  r.inner = ROLL_WIDTH - r.depth * r.lag;
  r.curve = r.lag / r.inner;
  r.out = r.past * r.sin;
  if (r.lag <= SNAP) {
    r.lag = 0;
    return;
  }
  r.phi0 = theta - r.lag;
  r.cos0 = Math.cos(r.phi0);
  r.sin0 = Math.sin(r.phi0);
  // The layers' ends at the crease face φ0, not θ.
  r.out = r.past * Math.hypot(r.sin, r.sin0);
  r.endX = (r.sin - r.sin0) / r.curve;
  r.endZ = (r.cos0 - r.cos) / r.curve;
}

/**
 * How much farther out the far edge of a rolled stack reaches than that of one turned flat about
 * the crease, paper units. Past upright the bend makes it hang deeper (positive); before, less deep.
 */
export const rollReach = (r: HingeRoll): number => (r.lag > 0 ? r.endZ - r.inner * r.sin : 0);

/**
 * Turns `pt` (a point and its normal, plane space) with its layer: `a` is the point's distance
 * from the crease in the `from` state, `from` and `to` its layer's distances from the curve at the
 * phase's ends. In between, the distance goes with cos θ, so two layers that start in one order
 * and land turned over never meet.
 */
export function rollPoint(
  pt: Float64Array,
  r: HingeRoll,
  a: number,
  from: number,
  to: number,
): void {
  const h = r.hinge;
  const off = from + ((to - from) * (1 - r.cos)) / 2;
  let cos = r.cos;
  let sin = r.sin;
  let x = a * cos;
  let z = a * sin;
  if (r.lag > 0) {
    // This layer's share of the bend: longer than the curve's outside it, shorter inside.
    const own = r.inner - off * r.lag;
    if (a >= own) {
      x = r.endX + (a - own) * cos;
      z = r.endZ + (a - own) * sin;
    } else {
      const phi = r.phi0 + (r.lag * a) / own;
      cos = Math.cos(phi);
      sin = Math.sin(phi);
      x = (sin - r.sin0) / r.curve;
      z = (r.cos0 - cos) / r.curve;
    }
  }
  const qx = pt[0]! - h.px;
  const qy = pt[1]! - h.py;
  const along = qx * h.dx + qy * h.dy;
  // Where an overlapping phase has already moved the point off its flat place, that carries over.
  const da = qx * h.nx + qy * h.ny - a;
  const db = off + h.sign * (pt[2]! - h.h0) - from;
  x += r.out + da * cos - db * sin;
  z += da * sin + db * cos;
  pt[0] = h.px + along * h.dx + x * h.nx;
  pt[1] = h.py + along * h.dy + x * h.ny;
  pt[2] = h.h0 + h.sign * z;
  const nAlong = pt[3]! * h.dx + pt[4]! * h.dy;
  const na = pt[3]! * h.nx + pt[4]! * h.ny;
  const nb = h.sign * pt[5]!;
  const na2 = na * cos - nb * sin;
  pt[3] = nAlong * h.dx + na2 * h.nx;
  pt[4] = nAlong * h.dy + na2 * h.ny;
  pt[5] = h.sign * (na * sin + nb * cos);
}

/**
 * Per final leaf, the lines (paper space) its drawn mesh is cut along so it can roll: for every
 * hinge fold that moves it, `ROLL_ROWS` lines level with the crease across the band that bends.
 */
export function rollLines(model: Model): Map<number, Line[]> {
  const out = new Map<number, Line[]>();
  for (const { transition: tr, from } of model.steps.flatMap((s) => s.phases)) {
    if (tr.kind !== 'hinge' && tr.kind !== 'hinges') continue;
    const groupOf = new Map<number, HingeGroup>();
    for (const g of tr.kind === 'hinge' ? [tr.group] : tr.groups)
      for (const id of g.moving) groupOf.set(id, g);
    for (const leaf of model.finalLeaves) {
      let id: number | null = leaf;
      while (id !== null && !groupOf.has(id)) id = facetOf(model.facets, id).parent;
      if (id === null) continue;
      const { p, d } = groupOf.get(id)!.line;
      const back = invert(xfOf(from, id));
      const lines = Array.from({ length: ROLL_ROWS }, (_, k) => {
        const a = ((k + 1) * ROLL_WIDTH) / ROLL_ROWS;
        return applyLine(back, { p: [p[0] - d[1] * a, p[1] + d[0] * a], d });
      });
      out.set(leaf, [...(out.get(leaf) ?? []), ...lines]);
    }
  }
  return out;
}

/**
 * Turns `pt` = [x, y, z, nx, ny, nz] (plane space, paper units; a point and its surface normal)
 * by `cos`/`sin` of the signed angle about the hinge's axis, from the left normal toward up.
 */
export function turnAbout(pt: Float64Array, h: HingeRig, cos: number, sin: number): void {
  const qx = pt[0]! - h.px;
  const qy = pt[1]! - h.py;
  const along = qx * h.dx + qy * h.dy;
  const a = qx * h.nx + qy * h.ny;
  const b = pt[2]! - h.h0;
  const a2 = a * cos - b * sin;
  pt[0] = h.px + along * h.dx + a2 * h.nx;
  pt[1] = h.py + along * h.dy + a2 * h.ny;
  pt[2] = h.h0 + a * sin + b * cos;
  const nAlong = pt[3]! * h.dx + pt[4]! * h.dy;
  const na = pt[3]! * h.nx + pt[4]! * h.ny;
  const nb = pt[5]!;
  const na2 = na * cos - nb * sin;
  pt[3] = nAlong * h.dx + na2 * h.nx;
  pt[4] = nAlong * h.dy + na2 * h.ny;
  pt[5] = na * sin + nb * cos;
}
