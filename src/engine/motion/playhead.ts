// The playhead: one number p ∈ [0, N] that chases an integer target.
// Its velocity follows a critically damped spring toward ±1 / duration(step) per second, so a
// change of direction mid-step decelerates and reverses. p crosses integers freely: every step's
// motion is eased and at rest at both ends, so the paper is still at each integer however
// fast p passes it, and p may stop on an integer at once. `stepPlayhead` mutates the state it is
// given and allocates nothing.
import {
  BACKWARD_DURATION_FACTOR,
  MULTI_STEP_MAX,
  MULTI_STEP_SLOPE,
  PLAYHEAD_HALF_LIFE_MS,
  PLAYHEAD_MAX_DT_S,
  REDUCED_MOTION_DURATION_FACTOR,
} from '../constants.ts';
import { PREVIEW_HOLD_END_MS, PREVIEW_SKIP_SPEED } from '../previewConstants.ts';
import type { Model } from '../types.ts';
import { stepDurationMs } from './timing.ts';
import { hasCreaseLines } from './creaseLines.ts';
import { hasMoveArrows } from './moveArrows.ts';
import { hasPreview } from './preview.ts';

/** What the playhead needs from a model: the number of steps and each step's durations. */
export interface PlayheadModel {
  n: number;
  /** Per step: forward duration in seconds (reduced motion already applied). */
  forward: Float64Array;
  /** Per step: backward duration in seconds (0.85 of forward). */
  backward: Float64Array;
  /** Per step: 1 when moving forward into it first shows a preview, else 0. */
  previews: Uint8Array;
}

export interface PlayheadState {
  /** Step index plus progress, 0..N. */
  p: number;
  /** dp/dt, steps per second. */
  v: number;
  /** dv/dt, the spring's second state. */
  a: number;
  /** An integer in 0..N. */
  target: number;
  /** While true, p is set directly (`scrubTo`) and the spring is idle. */
  scrubbing: boolean;
  /** Playback speed multiplier (the lab's speed control; 1 in the tutorial). */
  speed: number;
  /**
   * |v| as a multiple of the current step's own speed (1 = normal playback), signed by
   * direction. Written by `stepPlayhead`.
   */
  rate: number;
  /**
   * True when the step playing may show its preview. Set as p enters a step going
   * forward, when that step ends on the target and p moves at no more than `PREVIEW_SKIP_SPEED`
   * × normal; cleared when it goes faster, turns back, is scrubbed or comes to rest.
   */
  preview: boolean;
  /**
   * Milliseconds the playhead has held on an integer while the preview draws (0..800).
   * It stays at 800 through the fold's first part so the preview can fade out, and is 0 when
   * `preview` is false.
   */
  hold: number;
}

/** Reduced motion: hinge and solved motions run at 0.6 of their duration. */
function slowsUnderReducedMotion(model: Model, j: number): boolean {
  return model.steps[j]!.phases.some((ph) => {
    const k = ph.transition.kind;
    return k === 'hinge' || k === 'hinges' || k === 'open' || k === 'guided' || k === 'solved';
  });
}

/**
 * Prepares a model's step durations for the playhead. A harder fold that has lines or an arrow of
 * its own to show (`creaseLines.ts`) holds for them as a hinge fold does, and so does a turn on the
 * table or an opening for its arrows (`moveArrows.ts`).
 */
export function playheadModel(model: Model, reducedMotion = false): PlayheadModel {
  const n = model.steps.length;
  const forward = new Float64Array(n);
  const backward = new Float64Array(n);
  const previews = new Uint8Array(n);
  for (let j = 0; j < n; j++) {
    const factor =
      reducedMotion && slowsUnderReducedMotion(model, j) ? REDUCED_MOTION_DURATION_FACTOR : 1;
    forward[j] = (stepDurationMs(model, j) * factor) / 1000;
    backward[j] = forward[j]! * BACKWARD_DURATION_FACTOR;
    // Reduced motion shows no preview arrow.
    previews[j] =
      !reducedMotion &&
      (hasPreview(model, j) || hasCreaseLines(model, j) || hasMoveArrows(model, j))
        ? 1
        : 0;
  }
  return { n, forward, backward, previews };
}

export function makePlayhead(p = 0): PlayheadState {
  return {
    p,
    v: 0,
    a: 0,
    target: Math.round(p),
    scrubbing: false,
    speed: 1,
    rate: 0,
    preview: false,
    hold: 0,
  };
}

/** Spring damping y = 2·ln 2 / half-life (critically damped: x(t) = (j0 + j1·t)·e^(−y·t)). */
const DAMPING = (2 * Math.LN2) / (PLAYHEAD_HALF_LIFE_MS / 1000);

const clampInt = (k: number, n: number): number => Math.min(n, Math.max(0, Math.round(k)));

/** The step p is in when moving in direction `dir` (an integer p belongs to the step ahead). */
function stepAhead(p: number, dir: number, n: number): number {
  const j = dir > 0 ? Math.floor(p) : Math.ceil(p) - 1;
  return Math.min(n - 1, Math.max(0, j));
}

/** Sets the target step (an integer, clamped to 0..N). Ends any scrub. */
export function setTarget(s: PlayheadState, k: number, model: PlayheadModel): PlayheadState {
  s.target = clampInt(k, model.n);
  s.scrubbing = false;
  return s;
}

/**
 * Sets a target part way through a step ("Step through"): `p` is clamped to 0..N but not
 * rounded. Use only a pause from `phaseStops`, where the paper is at rest. Ends any scrub.
 */
export function setTargetAt(s: PlayheadState, p: number, model: PlayheadModel): PlayheadState {
  s.target = Math.min(model.n, Math.max(0, p));
  s.scrubbing = false;
  return s;
}

/** Scrubbing: sets p directly; the spring is idle until `release`. */
export function scrubTo(s: PlayheadState, p: number, model: PlayheadModel): PlayheadState {
  s.scrubbing = true;
  s.p = Math.min(model.n, Math.max(0, p));
  s.v = 0;
  s.a = 0;
  s.rate = 0;
  s.preview = false;
  s.hold = 0;
  return s;
}

/** Ends a scrub: p settles to the nearest integer. */
export function release(s: PlayheadState, model: PlayheadModel): PlayheadState {
  s.scrubbing = false;
  s.target = clampInt(s.p, model.n);
  return s;
}

/** Puts p on an integer at rest at once. The lab's state view only; never in the tutorial. */
export function jumpTo(s: PlayheadState, k: number, model: PlayheadModel): PlayheadState {
  s.target = clampInt(k, model.n);
  s.p = s.target;
  s.v = 0;
  s.a = 0;
  s.scrubbing = false;
  s.rate = 0;
  s.preview = false;
  s.hold = 0;
  return s;
}

/** True when p sits on its target and nothing moves. */
export const atRest = (s: PlayheadState): boolean => !s.scrubbing && s.p === s.target && s.v === 0;

/**
 * Advances the playhead by `dt` seconds (capped at `PLAYHEAD_MAX_DT_S`) and returns the same
 * state object. The speed target is ±speed / duration(step) × the multi-step multiplier
 * `max(1, min(6, 1 + 0.8·(|target − p| − 1)))`; the spring is integrated exactly, so it is stable
 * at any frame time.
 */
export function stepPlayhead(s: PlayheadState, dt: number, model: PlayheadModel): PlayheadState {
  if (s.scrubbing || model.n === 0) return s;
  const h = Math.min(Math.max(0, dt), PLAYHEAD_MAX_DT_S);
  const gap = s.target - s.p;
  if (gap === 0) {
    s.v = 0;
    s.a = 0;
    s.rate = 0;
    s.preview = false;
    s.hold = 0;
    return s;
  }
  // The velocity the spring chases.
  const dir = Math.sign(gap);
  const jAhead = stepAhead(s.p, dir, model.n);
  const dur = dir > 0 ? model.forward[jAhead]! : model.backward[jAhead]!;
  const multi = Math.max(1, Math.min(MULTI_STEP_MAX, 1 + MULTI_STEP_SLOPE * (Math.abs(gap) - 1)));
  const vStar = (dir * s.speed * multi) / dur;
  // The preview holds the playhead at rest: from rest on an integer, going forward
  // into the step that ends on the target at no more than PREVIEW_SKIP_SPEED × normal, the
  // playhead waits while the line and arrow draw, then the fold starts. Anything else never waits.
  if (
    dir > 0 &&
    gap <= 1 &&
    s.v === 0 &&
    s.a === 0 &&
    Number.isInteger(s.p) &&
    model.previews[jAhead] === 1 &&
    s.speed <= PREVIEW_SKIP_SPEED &&
    s.hold < PREVIEW_HOLD_END_MS
  ) {
    s.hold = Math.min(PREVIEW_HOLD_END_MS, s.hold + h * 1000);
    s.preview = true;
    s.rate = 0;
    if (s.hold < PREVIEW_HOLD_END_MS) return s;
  }
  // Exact critically damped spring on v toward vStar.
  const y = DAMPING;
  const j0 = s.v - vStar;
  const j1 = s.a + y * j0;
  const ey = Math.exp(-y * h);
  const v = vStar + (j0 + j1 * h) * ey;
  const a = (j1 - y * (j0 + j1 * h)) * ey;
  const dp = vStar * h + (j0 * (1 - ey)) / y + (j1 * (1 - ey * (1 + y * h))) / (y * y);
  const p0 = s.p;
  let p = p0 + dp;
  s.v = v;
  s.a = a;
  // Arriving: crossing the target stops on it.
  if ((p0 - s.target) * (p - s.target) <= 0 && Math.sign(dp) === dir) {
    p = s.target;
    s.v = 0;
    s.a = 0;
  } else if (Math.sign(dp) === -dir) {
    // Still carried away from the target while the spring turns round: never enter another step
    // on the way. Stop on the integer it reaches; the paper is at rest there.
    const edge = Number.isInteger(p0) ? p0 : dp > 0 ? Math.ceil(p0) : Math.floor(p0);
    if ((p - edge) * (p0 - edge) <= 0) {
      p = edge;
      s.v = 0;
      s.a = 0;
    }
  }
  s.p = Math.min(model.n, Math.max(0, p));
  if (s.p === 0 || s.p === model.n) {
    if ((s.p === 0 && s.v < 0) || (s.p === model.n && s.v > 0)) {
      s.v = 0;
      s.a = 0;
    }
  }
  // How fast, relative to this step's own speed; the preview flag for the scene.
  if (s.v === 0) {
    s.rate = 0;
  } else {
    const dv = Math.sign(s.v);
    const jNow = stepAhead(s.p, dv, model.n);
    s.rate = s.v * (dv > 0 ? model.forward[jNow]! : model.backward[jNow]!);
  }
  // Decided when p enters a step going forward (from rest on an integer, or crossing one): only
  // the step that ends on the target, at no more than PREVIEW_SKIP_SPEED × normal. Lost for the
  // rest of the step when it goes faster or turns back.
  if (s.rate <= 0) s.preview = false;
  else if (Math.floor(s.p) > Math.floor(p0) || (Number.isInteger(p0) && s.p > p0)) {
    s.preview = s.rate <= PREVIEW_SKIP_SPEED && s.target - Math.floor(s.p) <= 1;
  } else if (s.rate > PREVIEW_SKIP_SPEED) s.preview = false;
  if (!s.preview) s.hold = 0;
  return s;
}
