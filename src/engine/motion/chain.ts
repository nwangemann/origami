// Shapes that follow one another (docs/adr/0033-a-shape-may-follow-a-shape.md). The last flat state
// stays the sheet's record. A shape over it is an angle for every crease, and the paper's place in
// space follows from the angles: each facet turns about the crease that joins it to the one before
// it, out from the root facet that stays on the slab. So a second shape starts from exactly the
// angles the first ended with, and needs no other state.
//
// A crease turns evenly from its angle to its next one. Creases that join facets already placed are
// not followed; the exact check (`open.ts`) holds the paper to staying joined along them all the same.
//
// Where facets come to lie on each other in space, their flat ranks say nothing of their order, so
// `chainStack` reads it from the motion: a layer lies on the side it came from. Pure engine code.
import { SNAP } from '../constants.ts';
import { det } from '../geom/iso.ts';
import { side } from '../geom/line.ts';
import { centroid, clipConvex, overlaps } from '../geom/poly.ts';
import { normalize, sub } from '../geom/vec.ts';
import { xfCompose, xfIdentity, xfRotation, type V3, type Xf } from '../geom/xf3.ts';
import { deriveAngle, planePoly, rankOf, xfOf } from '../state.ts';
import type { ChainLink, Crease, Facet, FlatState } from '../types.ts';
import type { Line, Model, Phase, ShapeChain, Vec2 } from '../types.ts';
import { CHAIN_LANDING, CHAIN_TOUCH } from './chainConstants.ts';
import { creaseSegment } from './creases.ts';
import { levelsOf } from './levels.ts';

const DEG = Math.PI / 180;

// --- The tree ----------------------------------------------------------------------------------

/** Reads a shape of a chain: how each facet turns on the one before it, out from the root. */
export function readChain(
  facets: readonly Facet[],
  creases: readonly Crease[],
  from: FlatState,
  angles: ReadonlyMap<number, number>,
  root: number,
): ShapeChain {
  const links: ChainLink[] = [];
  const reached = new Set([root]);
  for (const on of reached) {
    for (const c of creases) {
      if (!c.facets.includes(on)) continue;
      const leaf = c.facets[0] === on ? c.facets[1] : c.facets[0];
      if (reached.has(leaf)) continue;
      reached.add(leaf);
      // A facet folded shut lies on the side of the crease that its neighbor is on; opened, it is
      // on the other. The line runs with that open side on its left, which a positive turn lifts.
      const [p, q] = creaseSegment(from, c);
      const line: Line = { p, d: normalize(sub(q, p)) };
      if (side(line, centroid(planePoly(facets, from, on))) > 0) line.d = [-line.d[0], -line.d[1]];
      const flat = deriveAngle(from, c);
      const up = det(xfOf(from, on)) > 0 ? 1 : -1;
      const now = from.angle.get(c.id) ?? 0;
      links.push({
        crease: c.id,
        leaf,
        on,
        line,
        from: up * (now - flat),
        to: up * ((angles.get(c.id) ?? now) - flat),
      });
    }
  }
  if (reached.size !== from.leaves.length)
    throw new Error('shape: some paper is not joined to the rest');
  return { root, links };
}

/** Writes every body's transform at progress e: body 0 is the root facet, body k link k − 1's leaf. */
export function chainPose(chain: ShapeChain): (e: number, out: Xf) => void {
  const place = new Map([[chain.root, 0], ...chain.links.map((l, k) => [l.leaf, k + 1] as const)]);
  const on = chain.links.map((l) => place.get(l.on)! * 12);
  const axes = chain.links.map((l): V3 => [l.line.d[0], l.line.d[1], 0]);
  const turned = new Float64Array(12);
  return (e, out) => {
    xfIdentity(out, 0);
    chain.links.forEach((l, k) => {
      const a = l.from === l.to ? l.to : l.from + (l.to - l.from) * e;
      xfRotation(l.line.p, axes[k]!, a * DEG, turned, 0);
      xfCompose(out, on[k]!, turned, 0, out, (k + 1) * 12);
    });
  };
}

// --- Layers that land --------------------------------------------------------------------------

/** Two facets that lie on each other in space. */
export interface Contact {
  f: number;
  g: number;
  /** +1 when their flat state's upper sides face the same way there, −1 when opposite. */
  facing: 1 | -1;
  /** The middle of the paper they share, on each of them (plane space). */
  onF: Vec2;
  onG: Vec2;
}

/** The poses of a chain's leaves at one moment. */
interface Posed {
  leaves: readonly number[];
  polys: Map<number, Vec2[]>;
  xf: Xf;
  body: ReadonlyMap<number, number>;
}

const put = (x: Xf, o: number, p: Vec2): V3 => [
  x[o]! * p[0] + x[o + 1]! * p[1] + x[o + 9]!,
  x[o + 3]! * p[0] + x[o + 4]! * p[1] + x[o + 10]!,
  x[o + 6]! * p[0] + x[o + 7]! * p[1] + x[o + 11]!,
];
/** The point of a body's plane under a point of space. */
const back = (x: Xf, o: number, w: V3): Vec2 => {
  const d = [w[0] - x[o + 9]!, w[1] - x[o + 10]!, w[2] - x[o + 11]!] as const;
  return [
    x[o]! * d[0] + x[o + 3]! * d[1] + x[o + 6]! * d[2],
    x[o + 1]! * d[0] + x[o + 4]! * d[1] + x[o + 7]! * d[2],
  ];
};
/** How far a point of space lies off a body's plane, up its turned normal. */
const above = (x: Xf, o: number, w: V3): number =>
  (w[0] - x[o + 9]!) * x[o + 2]! +
  (w[1] - x[o + 10]!) * x[o + 5]! +
  (w[2] - x[o + 11]!) * x[o + 8]!;

function contactsOf({ leaves, polys, xf, body }: Posed): Contact[] {
  const out: Contact[] = [];
  leaves.forEach((f, i) => {
    const a = body.get(f)! * 12;
    for (const g of leaves.slice(i + 1)) {
      const b = body.get(g)! * 12;
      const along = xf[a + 2]! * xf[b + 2]! + xf[a + 5]! * xf[b + 5]! + xf[a + 8]! * xf[b + 8]!;
      const outline = polys.get(f)!.map((p) => put(xf, a, p));
      if (Math.abs(along) < 0.5 || outline.some((w) => Math.abs(above(xf, b, w)) > CHAIN_TOUCH))
        continue;
      const image = outline.map((w) => back(xf, b, w));
      if (along < 0) image.reverse();
      const poly = polys.get(g)!;
      if (!overlaps(image, poly)) continue;
      const onG = centroid(clipConvex(image, poly));
      out.push({ f, g, facing: along > 0 ? 1 : -1, onF: back(xf, a, put(xf, b, onG)), onG });
    }
  });
  return out;
}

/** A pair of facets that lie on each other, and which is above, up the second one's normal. */
export interface OrderedContact extends Contact {
  /** +1 when `f` lies above `g` along the way `g`'s flat upper side faces, −1 below. */
  above: 1 | -1;
}

const ordered = (c: Contact, value: number): OrderedContact => ({
  ...c,
  above: value > 0 ? 1 : -1,
});

/** How a shape of a chain stacks its layers. Heights are in layers, up each facet's own normal. */
export interface ChainStack {
  /** Leaf id → height as the motion starts, and as it ends. */
  from: Map<number, number>;
  to: Map<number, number>;
  /** The facets that lie on each other at the start and at the end. */
  start: OrderedContact[];
  end: OrderedContact[];
  /** What keeps the paper from landing in one order; empty for a sound shape. */
  faults: string[];
}

const stacks = new WeakMap<Phase, ChainStack>();

/** The chain phase before this one, when this one starts from a shape. */
export function chainBefore(model: Model, phase: Phase): Phase | null {
  let last: Phase | null = null;
  for (const step of model.steps)
    for (const p of step.phases) {
      if (p === phase) return last;
      if (p.transition.kind === 'open' && p.transition.chain) last = p;
    }
  return null;
}

/** The stacks a chain phase starts from and lands in (kept per phase). */
export function chainStack(model: Model, phase: Phase): ChainStack {
  const kept = stacks.get(phase);
  if (kept) return kept;
  const chain = (phase.transition as { chain: ShapeChain }).chain;
  const { leaves } = phase.from;
  const prev = chainBefore(model, phase);
  const from = prev ? chainStack(model, prev).to : levelsOf(model, phase.from);
  const polys = new Map(leaves.map((id) => [id, planePoly(model.facets, phase.from, id)]));
  const body = new Map([[chain.root, 0], ...chain.links.map((l, k) => [l.leaf, k + 1] as const)]);
  const pose = chainPose(chain);
  const at = (e: number): Xf => {
    const xf = new Float64Array(body.size * 12);
    pose(e, xf);
    return xf;
  };
  const faults: string[] = [];
  /** The order the heights at the start give two layers. */
  const before = (c: Contact): number =>
    Math.sign(c.facing * from.get(c.f)! - from.get(c.g)!) ||
    c.facing * Math.sign(rankOf(phase.from, c.f) - rankOf(phase.from, c.g));
  const start = contactsOf({ leaves, polys, xf: at(0), body }).map((c) => ordered(c, before(c)));
  const near = at(1 - CHAIN_LANDING);
  const end = contactsOf({ leaves, polys, xf: at(1), body }).map((c) => {
    const a = put(near, body.get(c.f)! * 12, c.onF);
    const apart = above(near, body.get(c.g)! * 12, a);
    return ordered(c, Math.abs(apart) > CHAIN_TOUCH ? apart : before(c));
  });
  const to = heightsOf(model, phase, chain, from, end, faults);
  // A crease folded shut says which of its two facets is in front of the other.
  for (const c of model.creases) {
    const angle = phase.to.angle.get(c.id) ?? 0;
    if (Math.abs(angle) < 180 - SNAP) continue;
    const met = end.find((x) => c.facets.includes(x.f) && c.facets.includes(x.g));
    if (!met) continue;
    const front = det(xfOf(phase.from, met.g)) > 0 ? 1 : -1;
    if (met.above * front !== Math.sign(angle))
      faults.push(`crease ${c.id} folds shut to the other side than its angle says`);
  }
  const out = { from, to, start, end, faults };
  stacks.set(phase, out);
  return out;
}

/** The stacks a pose has: per facet, the one of its stack nearest the root, and the way it faces there. */
interface Stacks {
  base: Map<number, number>;
  facing: Map<number, 1 | -1>;
}

/**
 * Facets that touch, or that run on flat across a crease, make one stack. `order` runs out from
 * the root, so a stack is named by its facet nearest the root.
 */
function stacksOf(
  order: readonly number[],
  contacts: readonly Contact[],
  flat: readonly Crease[],
): Stacks {
  const base = new Map<number, number>();
  const facing = new Map<number, 1 | -1>();
  for (const first of order) {
    if (base.has(first)) continue;
    base.set(first, first);
    facing.set(first, 1);
    const members = [first];
    for (const id of members) {
      const meet = (other: number, same: number): void => {
        if (base.has(other)) return;
        base.set(other, first);
        facing.set(other, (facing.get(id)! * same) as 1 | -1);
        members.push(other);
      };
      for (const c of contacts) {
        if (c.f === id) meet(c.g, c.facing);
        if (c.g === id) meet(c.f, c.facing);
      }
      for (const c of flat) {
        if (c.facets[0] === id) meet(c.facets[1], 1);
        if (c.facets[1] === id) meet(c.facets[0], 1);
      }
    }
  }
  return { base, facing };
}

/**
 * The heights layers land at. In a stack a sheet lies one layer above the highest sheet under it,
 * as in a flat state. The root's stack keeps the root's height, so it stays on the slab. Any other
 * grows out of the box: its inner face stays in its plane, so the layers folded in over an end wall
 * push that wall out, and nothing that lies between two walls has to pass through a layer on them.
 */
function heightsOf(
  model: Model,
  phase: Phase,
  chain: ShapeChain,
  from: ReadonlyMap<number, number>,
  end: readonly OrderedContact[],
  faults: string[],
): Map<number, number> {
  const order = [chain.root, ...chain.links.map((l) => l.leaf)];
  const flat = model.creases.filter((c) => Math.abs(phase.to.angle.get(c.id) ?? 0) < SNAP);
  const { base, facing } = stacksOf(order, end, flat);
  /** Leaf → the leaves right under it, up its stack's own way. */
  const under = new Map(order.map((id) => [id, new Set<number>()]));
  for (const c of end) {
    if (c.above * facing.get(c.g)! > 0) under.get(c.f)!.add(c.g);
    else under.get(c.g)!.add(c.f);
  }
  const levels = (join: boolean): Map<number, number> | null => {
    const sheet = new Map(order.map((id) => [id, id]));
    if (join)
      for (const c of flat) {
        const [p, q] = c.facets.map((id) => sheet.get(id)!);
        if (p !== q) for (const [id, s] of sheet) if (s === q) sheet.set(id, p!);
      }
    const level = new Map<number, number>();
    const open = new Set<number>();
    const of = (s: number): number => {
      const had = level.get(s);
      if (had !== undefined) return had;
      if (open.has(s)) return Number.NaN;
      open.add(s);
      let l = 0;
      for (const [id, own] of sheet)
        if (own === s) for (const u of under.get(id)!) l = Math.max(l, of(sheet.get(u)!) + 1);
      open.delete(s);
      level.set(s, l);
      return l;
    };
    const out = new Map(order.map((id) => [id, of(sheet.get(id)!)]));
    return [...out.values()].some(Number.isNaN) ? null : out;
  };
  // Sheets that lie on each other in a ring have no one height each: their facets then have.
  const level = levels(true) ?? levels(false);
  if (!level) {
    faults.push('the layers that meet lie on each other in a ring');
    return new Map(from);
  }
  /** Per stack: the height of its level 0, up the way its first facet faces. */
  const foot = new Map<number, number>([
    [chain.root, from.get(chain.root)! - level.get(chain.root)!],
  ]);
  for (const l of chain.links) {
    if (base.get(l.leaf) !== l.leaf) continue;
    // The box is on the side its facet nearest the root is lifted toward.
    const all = order.filter((id) => base.get(id) === l.leaf).map((id) => level.get(id)!);
    foot.set(l.leaf, l.to > 0 ? -Math.max(...all) : -Math.min(...all));
  }
  return new Map(
    order.map((id) => [id, facing.get(id)! * (level.get(id)! + foot.get(base.get(id)!)!)]),
  );
}
