// Global motion: the whole model turns over about a line in the plane, or
// turns about a vertical axis (rotate, place). Prepared once per phase; `pose.ts` applies it.
import {
  LIFT_CLEARANCE,
  TH,
  TURN_RISE_POWER,
  TURN_RISE_SAMPLES,
  TURN_SPIN_END,
  TURN_SPIN_START,
} from '../constants.ts';
import { smootherstep } from './ease.ts';
import { side } from '../geom/line.ts';
import { angleOf } from '../geom/vec.ts';
import { planePoly } from '../state.ts';
import type { Facet, FlatState, Iso2 } from '../types.ts';
import { reflectionAxis } from './classify.ts';
import { rigFromLine, type HingeRig } from './hinge.ts';

/** A turn-over: a hinge carrying every facet, and how high the model rises at mid-turn. */
export interface TurnRig {
  hinge: HingeRig;
  /** Rise amplitude, paper units. */
  rise: number;
}

/** The turn-over's half-turn progress at phase time t: eased inside the spin window. */
export const turnSpin = (t: number): number =>
  smootherstep(Math.min(1, Math.max(0, (t - TURN_SPIN_START) / (TURN_SPIN_END - TURN_SPIN_START))));

/** The turn-over's rise profile at phase time t, 0..1..0: sin(π·e(t))^TURN_RISE_POWER, at rest at both ends. */
export const turnRise = (t: number): number =>
  Math.sin(Math.PI * smootherstep(t)) ** TURN_RISE_POWER;

/**
 * Prepares a turn-over: a half turn about the mirror line of the move, at half the stack's
 * height. The paper lifts first, turns inside the spin window, and is set down, so the rise
 * leads the turn. The rise amplitude is the smallest that keeps the side swinging down above the
 * slab, with `LIFT_CLEARANCE` to spare while it hangs below the axis.
 */
export function prepareTurn(
  facets: readonly Facet[],
  from: FlatState,
  levels: ReadonlyMap<number, number>,
  move: Iso2,
): TurnRig {
  const line = reflectionAxis(move);
  if (!line) throw new Error('turnOver: the move is not a mirror across a line');
  let maxLevel = 0;
  for (const l of levels.values()) maxLevel = Math.max(maxLevel, l);
  const h0 = (maxLevel * TH) / 2;
  // A positive turn lifts the left of the axis and swings the right down under it.
  let down = 0;
  for (const id of from.leaves) {
    for (const p of planePoly(facets, from, id)) down = Math.max(down, -side(line, p));
  }
  const hinge = rigFromLine(line, h0, 1, down);
  let rise = 0;
  for (let i = 1; i < TURN_RISE_SAMPLES; i++) {
    const t = i / TURN_RISE_SAMPLES;
    const sin = Math.sin(Math.PI * turnSpin(t));
    rise = Math.max(rise, ((down + LIFT_CLEARANCE) * sin - h0) / turnRise(t));
  }
  return { hinge, rise };
}

/** A turn about a vertical axis through (cx, cy) by `angle`, or a slide by (tx, ty). */
export interface SpinRig {
  cx: number;
  cy: number;
  /** Radians, counter-clockwise seen from above. */
  angle: number;
  tx: number;
  ty: number;
}

/** Below this angle a move is a slide (a pure translation), radians. */
const SLIDE = 1e-12;

/** Prepares a rotate or place from the move every facet makes. */
export function prepareSpin(move: Iso2): SpinRig {
  const angle = angleOf([move.a, move.c]);
  if (Math.abs(angle) < SLIDE) return { cx: 0, cy: 0, angle: 0, tx: move.tx, ty: move.ty };
  // The fixed point c solves (I − R) c = t.
  const a = 1 - move.a;
  const b = -move.b;
  const c = -move.c;
  const d = 1 - move.d;
  const k = a * d - b * c;
  return {
    cx: (d * move.tx - b * move.ty) / k,
    cy: (-c * move.tx + a * move.ty) / k,
    angle,
    tx: 0,
    ty: 0,
  };
}

/**
 * Turns or slides `pt` = [x, y, z, nx, ny, nz] by the fraction `e` of the spin; `cos` and `sin`
 * are of `angle · e`, computed once per frame.
 */
export function spinBy(pt: Float64Array, s: SpinRig, e: number, cos: number, sin: number): void {
  if (s.angle === 0) {
    pt[0] = pt[0]! + e * s.tx;
    pt[1] = pt[1]! + e * s.ty;
    return;
  }
  const qx = pt[0]! - s.cx;
  const qy = pt[1]! - s.cy;
  pt[0] = s.cx + qx * cos - qy * sin;
  pt[1] = s.cy + qx * sin + qy * cos;
  const nx = pt[3]!;
  const ny = pt[4]!;
  pt[3] = nx * cos - ny * sin;
  pt[4] = nx * sin + ny * cos;
}

/** Degrees a spin turns, for its duration. */
export const spinDegrees = (s: SpinRig): number => (Math.abs(s.angle) * 180) / Math.PI;
