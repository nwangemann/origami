// Stacking (docs/adr/0006-motion-tracks.md): every track poses ideal, zero-thickness paper, and
// playback gives it thickness here. A layer's height in a flat state is its level × TH; between
// two states a rule says where the layer is carried. The rules:
// - by its own normal: a facet is offset along its drawn normal, turning about a height between
//   its two levels (solved collapses, a free flap's inside fold);
// - about an axis: every facet of a moving body keeps its distance from one axis or curve (hinges,
//   turn-overs, rigid flaps, the outside reverse fold);
// - straight up: every facet is offset vertically by its level, the layers of a part that turns
//   over passing one shared height (the inside fold of a flap in a body, the tuck);
// - whole: every layer is the shape of the paper under it, moved off it along the root's normal
//   (the mouth's walls, pockets round a center);
// - by its own normal, from the height it starts at to the one it lands at (shapes of a chain).
// A track names its rule and supplies the rule's parameters from its rig; playback calls the
// functions below and holds no rule of its own. Pure engine code; the per-frame functions
// allocate nothing.
import {
  OPEN_STACK_END,
  SOFT_LAND_HOLD_END,
  SOFT_LAND_HOLD_FROM,
  SOFT_LAND_HOLD_TO,
  SOFT_TIP_EASE,
  TH,
} from '../constants.ts';
import { overlaps } from '../geom/poly.ts';
import { computeLevels, planePoly, rankOf } from '../state.ts';
import type { FlatState, Model, Phase, Vec2 } from '../types.ts';
import { chainStack } from './chain.ts';
import { smootherstep, smoothstep } from './ease.ts';
import type { HingeRoll } from './hinge.ts';
import type { OpenMotion } from './shapes.ts';

// --- Flat layers and rigid turns ---------------------------------------------------------------

/**
 * A layer that stays in its plane, or turns with the whole model: how far it has moved from its
 * `from` height `hf` to its `to` height `ht` at level-blend weight `s`.
 */
export const levelShift = (s: number, hf: number, ht: number): number => s * (ht - hf);

/**
 * A layer of a model turned over about the height `h0`: the full turn leaves it at 2 · h0 − hf,
 * and it moves from there to its `to` height `ht` at level-blend weight `s`.
 */
export const turnedShift = (s: number, h0: number, hf: number, ht: number): number =>
  s * (ht - (2 * h0 - hf));

/**
 * About an axis, a hinge: a layer's distance from the hinge's curve in the `from` state, by its
 * height there. The roll (`rollPoint` in `hinge.ts`) keeps every layer at its own distance.
 */
export const rollFrom = (r: HingeRoll, h: number): number => r.hinge.sign * (h - r.hinge.h0);
/** The same in the `to` state, where the stack lies turned over and risen by the shift. */
export const rollTo = (r: HingeRoll, h: number): number =>
  -r.hinge.sign * (h - r.shift - r.hinge.h0);

// --- Guided and solved phases ------------------------------------------------------------------

/** The two tip halves of an inside fold of a flap in a body, per layout slot. */
export interface TipHalves {
  /** 1 for the facets of the halves. */
  slots: Uint8Array;
  /** The height all their layers pass through together as the halves stand upright. */
  level: number;
  /** The layer's place in its half along its own front (`PoseInfo.order`). */
  order: Float32Array;
  /** How far off its end height a tip facet is held while it lands. */
  landHold: Float64Array;
}

/** A flap that faces every way at once (a tuck's roll) and so moves whole, per layout slot. */
export interface WholeFlap {
  /** 1 for the flap's facets. */
  slots: Uint8Array;
  /** How far it has risen to its end level at a moment of the motion, 0 to 1. */
  seated: (u: number) => number;
}

/**
 * A flap of several layers bowed over its line (`slide.ts`), per layout slot. All its layers follow
 * one curve, each moved off it by its distance from the line's axis, in one direction for the
 * whole flap: across the middle of the curve. So no layer bends to another length, and since no
 * strip leans a right angle or more from that middle, none crosses its neighbor.
 */
export interface SlidingFlap {
  /** 1 for the flap's facets. */
  slots: Uint8Array;
  /** The axis' height: halfway between the innermost layer's start and end. */
  height: number;
  /** Unit, in the plane: from the line to the side the flap starts on. */
  away: Vec2;
  /** How far the middle of the curve has turned about the line at a moment of the motion, 0 to π. */
  turn: (u: number) => number;
}

/**
 * How a guided or solved phase's layers are stacked on its ideal-paper pose: one object a phase,
 * supplied by its track (`stackingOf` in `tracks.ts`).
 * - `normal`: each facet by its own normal.
 * - `axis`: every facet turns rigidly about the plane at `height`, which goes to `heightTo` with
 *   the levels where the two states' stacks have their middles at different heights; `turned` says
 *   when its level goes from its start to its end, if not on the motion's eased clock.
 * - `upright`: facets that keep their facing straight up by their level; the tip halves and a
 *   flap that moves whole or bows, when the phase has them, as their own parts; any other facet that turns over by
 *   its own normal.
 */
export type StackRule =
  | { kind: 'normal' }
  | { kind: 'axis'; height: number; heightTo?: number; turned?: (u: number) => number }
  | { kind: 'upright'; tips: TipHalves | null; flap: WholeFlap | SlidingFlap | null };

/** The rule of a phase whose track names no other. */
export const BY_NORMAL: StackRule = { kind: 'normal' };

/**
 * The height an outside fold's layers turn about, paper units: halfway between the top of the back
 * half and the bottom of the front half in one state (`h`: each layout slot's height there), where
 * the spine hinges. NaN when a half has no slot.
 */
export function heightBetween(
  front: ReadonlySet<number>,
  back: ReadonlySet<number>,
  facets: readonly number[],
  h: Float64Array,
): number {
  let top = -Infinity;
  let bottom = Infinity;
  facets.forEach((id, i) => {
    if (back.has(id)) top = Math.max(top, h[i]!);
    if (front.has(id)) bottom = Math.min(bottom, h[i]!);
  });
  return Number.isFinite(top) && Number.isFinite(bottom) ? (top + bottom) / 2 : Number.NaN;
}

/** What a rule reads of the moment being played, set once a frame (`setStackMoment`). */
export interface StackMoment {
  /** The motion's eased clock, e(τ), or an axis rule's own. */
  clock: number;
  /** The weight of the landing holds. */
  hold: number;
  /** How far a whole flap is seated. */
  seated: number;
  /** A bowed flap's turn, radians. */
  turn: number;
}

export const stackMoment = (): StackMoment => ({ clock: 0, hold: 0, seated: 0, turn: 0 });

/** Brings a rule's moment to phase time `t`, with `clock` the moment of the motion played then. */
export function setStackMoment(rule: StackRule, m: StackMoment, t: number, clock: number): void {
  m.clock = rule.kind === 'axis' && rule.turned ? rule.turned(clock) : smootherstep(clock);
  if (rule.kind === 'upright' && rule.flap) {
    if ('turn' in rule.flap) m.turn = rule.flap.turn(clock);
    else m.seated = rule.flap.seated(clock);
  }
  m.hold =
    smoothstep(SOFT_LAND_HOLD_FROM, SOFT_LAND_HOLD_TO, t) *
    (1 - smoothstep(SOFT_LAND_HOLD_END, 1, t));
}

/** The order of touching layers a rule gives the renderer (`PoseInfo.order`), or null. */
export const stackOrder = (rule: StackRule): Float32Array | null =>
  rule.kind === 'upright' && rule.tips ? rule.tips.order : null;

/** Which pose a layer is stacked on: the motion's first, its last, or the one being played. */
export const STACK_FIRST = 0;
export const STACK_LAST = 1;
export const STACK_NOW = 2;

/**
 * How far a layer of a tip half is from the common height to its own, by its tilt (±1 flat, 0
 * upright): linear but for a smooth start, so the height does not jerk as the half passes upright.
 */
const tipShare = (tilt: number): number => {
  const c = Math.min(1, Math.abs(tilt));
  return (c * c * (1 + SOFT_TIP_EASE)) / (c + SOFT_TIP_EASE);
};

/** Scratch for `stackOffset`: the normal of a layer stacked straight up. */
const UPRIGHT = new Float64Array(3);

/**
 * How far every point of a layout slot is moved off an ideal-paper pose to give its layer its
 * height, into `out` (x, y, z). The same for the whole slot, so the offset moves the facet
 * without stretching it.
 *
 * `at` says which pose (`STACK_*`); `fn` holds the pose's unit facet normals, the slot's at `cs`;
 * `rise` and `fall` are the weights of a facet that keeps its facing (`stackRise`, `stackFall` in
 * `prepared.ts`); `hf`, `ht` are the slot's heights and `sf`, `st` its facings (±1) in the phase's two
 * states.
 *
 * With h a height and σ a facing, a facet stacked by its own normal is drawn at
 *   S + H · up + (d − H · n_up) · n,   d = (1 − w) · σ_from · h_from + w · σ_to · h_to,
 * S its zero-thickness pose and n its drawn front normal. Along n the offset is d, so layers that
 * move together keep their order along their shared normal; H only slides a tilted facet in its
 * own plane, keeping its hinge at its height in the stack instead of on the slab.
 * - A facet that turns over takes w from its own normal (0 facing as it started, 1 facing as it
 *   ends) and H = (h_from + h_to) / 2: a rigid turn about a hinge halfway up, as a hinge fold
 *   turns (every turned point lands at 2 · h0 − h).
 * - One that keeps its facing has H = min(h_from, h_to) and rises early and sinks late: w is
 *   `rise` when its level grows, `fall` when it drops. Mid-fold it sits at the higher of its two
 *   levels, so it is already above what it ends above, and two such facets that keep their order
 *   keep it throughout.
 */
export function stackOffset(
  rule: StackRule,
  m: StackMoment,
  at: number,
  fn: Float64Array,
  cs: number,
  rise: number,
  fall: number,
  hf: number,
  ht: number,
  sf: number,
  st: number,
  slot: number,
  out: Float64Array,
): void {
  if (rule.kind === 'upright') {
    const tips = rule.tips;
    if (tips !== null && sf !== st && tips.slots[slot] === 1) {
      // A tip half turns over as one stack offset straight up, like the layers it turns between:
      // an offset along its own normal would slide its layers across the line and the spine into
      // the paper beside them. Its height goes from its start to one height that every layer of
      // both halves passes as the half stands upright, and on to its end, by its own normal's
      // tilt n_z. So facets joined in the half do not slide over each other there, two layers of a
      // half swap places exactly as their facing turns, and a layer of one half stays on its side
      // of the other's all the way.
      const tilt = sf * fn[cs + 2]!;
      // A landing hold moves the end height itself, so it grows with the same tilt: added on another
      // scale, it would carry a half-turned layer past its neighbor in the half, which lies closer
      // then than it will at the end.
      let end = tilt > 0 ? hf : ht;
      if (at === STACK_NOW && tilt < 0) end += m.hold * tips.landHold[slot]!;
      out[0] = 0;
      out[1] = 0;
      out[2] = tips.level + tipShare(tilt) * (end - tips.level);
      return;
    }
    if (rule.flap !== null && rule.flap.slots[slot] === 1) {
      if ('turn' in rule.flap) {
        // Off its axis, a layer stands up at the start, leans over with the flap and hangs down at
        // the end; its distance from the axis goes from its start to its end as the flap turns.
        const { height, away } = rule.flap;
        const turn = at === STACK_FIRST ? 0 : at === STACK_LAST ? Math.PI : m.turn;
        const cos = Math.cos(turn);
        const part = (1 - cos) / 2;
        const off = (1 - part) * (hf - height) + part * (height - ht);
        const side = -off * Math.sin(turn);
        out[0] = side * away[0];
        out[1] = side * away[1];
        out[2] = height + off * cos;
        return;
      }
      // A tuck's flap rolls over, facing every way at once: it moves whole, straight up.
      const w = at === STACK_FIRST ? 0 : at === STACK_LAST ? 1 : m.seated;
      out[0] = 0;
      out[1] = 0;
      out[2] = (1 - w) * hf + w * ht;
      return;
    }
    if (sf === st) {
      // Layers that curl together keep their order straight up, as long as none turns past
      // upright; along each facet's own mean normal, a facet that only partly curls would slide
      // across the creases joining it to layers that stay.
      UPRIGHT[2] = sf;
      fn = UPRIGHT;
      cs = 0;
    }
  }
  // A facet that turns over takes its weight from its own normal (a rigid turn about a hinge
  // halfway between its levels); one that keeps its facing rises early and sinks late.
  const w =
    sf !== st ? Math.min(1, Math.max(0, (1 - sf * fn[cs + 2]!) / 2)) : ht > hf ? rise : fall;
  let d = (1 - w) * sf * hf + w * st * ht;
  let H = sf !== st ? (hf + ht) / 2 : Math.min(hf, ht);
  if (rule.kind === 'axis') {
    // A motion whose layers turn and come back (the outside reverse fold): every facet turns
    // rigidly about the plane at the axis height, at its level along its own normal, the level
    // moving from its start to its end on the motion's clock. A point at d along a normal facing
    // down lies at 2 · axis − d, so each end level is written for the facing the facet has there,
    // about that state's own axis.
    const { height, heightTo = height } = rule;
    H = height + m.clock * (heightTo - height);
    const ds = sf > 0 ? hf - height : height - hf;
    const de = st > 0 ? ht - heightTo : heightTo - ht;
    d = (1 - m.clock) * ds + m.clock * de + H * fn[cs + 2]!;
  }
  const k = d - H * fn[cs + 2]!;
  out[0] = k * fn[cs]!;
  out[1] = k * fn[cs + 1]!;
  out[2] = H + k * fn[cs + 2]!;
}

// --- Shapes that open --------------------------------------------------------------------------

/** The heights an `open` shape's layers and hinge axes are stacked by, per slot and per body. */
export interface OpenStacking {
  /** Moved off its body whole (a mouth, pockets) instead of about its hinge's axis (rigid flaps). */
  whole: boolean;
  /** Per slot: its height once each rigid part is stacked on its own (`partStacks`). */
  hOpen: Float64Array;
  /** Per body: its hinge's axis height on the `from` levels and on the parts' own stacks. */
  aFrom: Float64Array;
  aOpen: Float64Array;
  /** A shape of a chain: per slot, its layer's height as the motion starts (`hOpen` as it ends). */
  hStart: Float64Array | null;
  /**
   * With a mouth: per slot, how far its wall closes on the other across the layer between them,
   * so the walls end edge to edge where they join.
   */
  seam: Float64Array;
}

/**
 * The stacking of an `open` shape for a layout's slots: `leaves[i]` is slot i's leaf among the
 * motion's bodies, `levels` the `from` state's.
 */
export function openStacking(
  model: Model,
  phase: Phase,
  motion: OpenMotion,
  levels: Map<number, number>,
  leaves: Int32Array,
): OpenStacking {
  const { from } = phase;
  if (motion.lands) {
    const lands = chainStack(model, phase);
    const none = new Float64Array(motion.bodies);
    return {
      whole: false,
      hStart: Float64Array.from(leaves, (id) => (lands.from.get(id) ?? 0) * TH),
      hOpen: Float64Array.from(leaves, (id) => (lands.to.get(id) ?? 0) * TH),
      aFrom: none,
      aOpen: none,
      seam: new Float64Array(0),
    };
  }
  if (motion.pivots) {
    const axes = motion.pivots.map((p) => p * TH);
    return {
      whole: false,
      hStart: null,
      hOpen: Float64Array.from(leaves, (id) => (levels.get(id) ?? 0) * TH),
      aFrom: axes,
      aOpen: axes,
      seam: new Float64Array(0),
    };
  }
  // Layers that move whole keep their flat stack.
  const stack = motion.whole ? null : partStacks(model, from, motion);
  const hOpen = Float64Array.from(leaves, (id) => ((stack?.levels ?? levels).get(id) ?? 0) * TH);
  // A body's anchor: the height of its hinge's axis. In the flat state, midway between the
  // crease's two layers; on the parts' own stacks, between the body and the stack it lies
  // against, so every layer of the flap turns on its own side of the axis.
  const aFrom = new Float64Array(motion.bodies);
  const aOpen = new Float64Array(motion.bodies);
  for (let k = 1; k < motion.bodies && !motion.whole; k++) {
    const [f, g] = model.creases.find((x) => x.id === motion.hinge[k])!.facets;
    aFrom[k] = (((levels.get(f) ?? 0) + (levels.get(g) ?? 0)) / 2) * TH;
    aOpen[k] = stack
      ? stack.anchor[k]! * TH
      : (((levels.get(f) ?? 0) + (levels.get(g) ?? 0)) / 2) * TH;
  }
  return {
    whole: motion.whole,
    hStart: null,
    hOpen,
    aFrom,
    aOpen,
    seam: motion.walls ? wallSeam(model, motion.walls, levels, leaves) : new Float64Array(0),
  };
}

/**
 * A point of an `open` shape at eased progress `e`: its layer's height into `out[0]` and the
 * height of the axis it is measured from into `out[1]`, for slot `slot` (height `hf` in the `from`
 * state) in body `body`, with `sealed` how far a mouth's walls have closed on each other
 * and `spread` how far a layer that moves whole goes for its height (`OpenMotion.spread`).
 *
 * Early on, each layer moves from its level in the flat state to its height in its own part's
 * stack, so every part is rigid (one sheet's facets at one height) before it has turned far. What
 * lies on a bent wall, or on a ring of sectors, is moved off it whole, along the root's normal, so
 * each layer keeps the exact shape under it: lifted along its own strips' or sectors' normals it
 * would part at every bend and run into its neighbor at every fold.
 */
export function openHeights(
  os: OpenStacking,
  slot: number,
  body: number,
  hf: number,
  e: number,
  sealed: number,
  spread: number,
  out: Float64Array,
): void {
  if (os.whole) {
    const h = (hf + (os.seam.length > 0 ? sealed * os.seam[slot]! : 0)) * spread;
    out[0] = h;
    out[1] = h;
    return;
  }
  if (os.hStart) {
    const start = os.hStart[slot]!;
    out[0] = start + smootherstep(e) * (os.hOpen[slot]! - start);
    out[1] = 0;
    return;
  }
  const w = smootherstep(Math.min(1, e / OPEN_STACK_END));
  out[0] = hf + w * (os.hOpen[slot]! - hf);
  out[1] = os.aFrom[body]! + w * (os.aOpen[body]! - os.aFrom[body]!);
}

/**
 * The height of a body's hinge axis at eased progress `e`, as `openHeights` gives it for the
 * body of a point: asked for the bodies a flap hinged on a flap is carried by.
 */
export function openAxis(os: OpenStacking, body: number, e: number): number {
  const w = smootherstep(Math.min(1, e / OPEN_STACK_END));
  return os.aFrom[body]! + w * (os.aOpen[body]! - os.aFrom[body]!);
}

/**
 * Per slot, half the gap between a mouth's two walls, toward the other wall. Drawn a layer apart,
 * the walls would leave a slit along the bottom edge and up both sides that lets the sun through.
 * The walls are the two facets the bottom crease joins, or those a mouth without one names. Paper
 * that stands between them stays where it is.
 */
function wallSeam(
  model: Model,
  walls: NonNullable<OpenMotion['walls']>,
  levels: Map<number, number>,
  leaves: Int32Array,
): Float64Array {
  const above = new Set(walls.above);
  const [f, g] = walls.walls ?? model.creases.find((c) => c.id === walls.crease)!.facets;
  const half = (Math.abs((levels.get(f) ?? 0) - (levels.get(g) ?? 0)) / 2) * TH;
  const standing = new Set(walls.standing);
  return Float64Array.from(leaves, (id) => (standing.has(id) ? 0 : above.has(id) ? -half : half));
}

/**
 * The levels of an `open` shape's layers once each rigid part is stacked on its own: the root's
 * part from level 0, every other body on top of all the root's layers (one that lies over every
 * root layer it overlaps) or under all of them, in their flat order. The flat state's levels count
 * overlaps across the whole model, so one sheet of a flap can step by many levels where it leaves
 * the paper under it; turned out of the plane, such a step would show as a tear. Null, keeping the
 * flat levels, when some body lies between root layers.
 *
 * A flap hinged on a flap that covers none of the root's part is on its carrier's side. Its
 * axis lies beside its own stack: toward the root where its carrier is nearer the root than it
 * is, and away from the root where the flap lies between its carrier and the root.
 */
function partStacks(
  model: Model,
  from: FlatState,
  m: OpenMotion,
): { levels: Map<number, number>; anchor: Float64Array } | null {
  const of = (b: number): number[] => from.leaves.filter((id) => m.body.get(id) === b);
  const root = of(0);
  const out = computeLevels(model, { ...from, leaves: root });
  const anchor = new Float64Array(m.bodies);
  const polys = new Map(from.leaves.map((id) => [id, planePoly(model.facets, from, id)]));
  const sideOf = (b: number): number | null => {
    let s: number | null = null;
    for (const f of of(b))
      for (const r of root) {
        if (!overlaps(polys.get(f)!, polys.get(r)!)) continue;
        const t = rankOf(from, f) > rankOf(from, r) ? 1 : -1;
        if (s !== null && s !== t) return 0;
        s = t;
      }
    return s;
  };
  const others = Array.from({ length: m.bodies - 1 }, (_, k) => k + 1);
  // A body comes after the one it hinges on, so its carrier's side is known.
  const sides: number[] = [];
  for (const b of others)
    sides.push(sideOf(b) ?? (m.parent[b]! > 0 ? sides[m.parent[b]! - 1]! : 0));
  if (sides.some((x) => x === 0)) return null;
  const mean = (b: number): number => {
    const ids = of(b);
    return ids.reduce((s, id) => s + rankOf(from, id), 0) / ids.length;
  };
  let top = Math.max(0, ...out.values());
  let bottom = 0;
  const above = others.filter((_, k) => sides[k] === 1).toSorted((p, q) => mean(p) - mean(q));
  const below = others.filter((_, k) => sides[k] === -1).toSorted((p, q) => mean(q) - mean(p));
  // Whether a body's carrier is stacked on its side and farther from the root than it is.
  const within = (order: readonly number[], b: number): boolean =>
    order.indexOf(m.parent[b]!) > order.indexOf(b);
  for (const b of above) {
    const own = computeLevels(model, { ...from, leaves: of(b) });
    for (const [id, l] of own) out.set(id, l + top + 1);
    const height = Math.max(0, ...own.values()) + 1;
    anchor[b] = within(above, b) ? top + height + 0.5 : top + 0.5;
    top += height;
  }
  for (const b of below) {
    const own = computeLevels(model, { ...from, leaves: of(b) });
    const height = Math.max(0, ...own.values()) + 1;
    for (const [id, l] of own) out.set(id, l + bottom - height);
    anchor[b] = within(below, b) ? bottom - height - 0.5 : bottom - 0.5;
    bottom -= height;
  }
  return { levels: out, anchor };
}
