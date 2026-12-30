// The app's playback state: one playhead per loaded model, advanced each
// frame by `tickPlayer` from a `useFrame`. The playhead itself is a mutable object (the engine's
// `stepPlayhead` writes it without allocating); the store mirrors what the interface shows and
// changes only when those values change.
import { create } from 'zustand';
import { modelHelpers } from '../engine/complexity.ts';
import { PREVIEW_HOLD_END_MS } from '../engine/previewConstants.ts';
import {
  atRest,
  jumpTo,
  makePlayhead,
  playheadModel,
  release,
  scrubTo,
  setTarget,
  setTargetAt,
  stepPlayhead,
  type PlayheadModel,
  type PlayheadState,
} from '../engine/motion/playhead.ts';
import { phaseStops } from '../engine/motion/timing.ts';
import type { Model } from '../engine/types.ts';
import { HELPERS, TUTORIAL } from '../design/pages.ts';
import { callOffTheRest, hurryTheRest, waitsToMove } from './finished.ts';
import { keepDrawing, requestRedraw } from './redraw.ts';
import { reducedMotion, useReducedMotion } from './reducedMotion.ts';
import { restsBeforeFolds } from './restSwitch.ts';
import { watchSettling } from './settling.ts';

export interface PlayerState {
  /** Step index plus progress, 0..N. */
  p: number;
  /** The integer step p is heading for. */
  target: number;
  /** The step the interface names (0..n): the target, or under a drag the fold in hand. */
  step: number;
  /** Number of steps. */
  n: number;
  scrubbing: boolean;
  /** Speed multiplier (the lab's control). */
  speed: number;
  /** Keep stepping forward one step at a time until the end. */
  playing: boolean;
  /** The step playing may show its preview: forward, at normal speed. */
  preview: boolean;
  /** The step (0-based) whose fold lines stand on the resting paper, else −1 (`?rest=1` only). */
  standing: number;
  /** The paper is still before the fold of the step named, which is shown or rests (`?rest=1` only). */
  before: boolean;
  /**
   * "Step through": the part of the step the next tap plays (1-based), or 0 when the step
   * is not being stepped through.
   */
  throughNext: number;
}

export const usePlayer = create<PlayerState>(() => ({
  p: 0,
  target: 0,
  step: 0,
  n: 0,
  scrubbing: false,
  speed: 1,
  playing: false,
  preview: false,
  standing: -1,
  before: false,
  throughNext: 0,
}));

/** The live playhead and its model; read by per-frame code. */
const live: {
  head: PlayheadState;
  model: PlayheadModel;
  source: Model | null;
  stepSpeed: ((j: number) => number) | null;
} = {
  head: makePlayhead(),
  model: {
    n: 0,
    forward: new Float64Array(0),
    backward: new Float64Array(0),
    previews: new Uint8Array(0),
  },
  source: null,
  stepSpeed: null,
};

/**
 * The playhead model of `source`, with each step sped up by `stepSpeed` and no previews when it
 * is given (the landing's auto-fold).
 */
function prepare(source: Model): PlayheadModel {
  const pm = playheadModel(source, reducedMotion());
  const speed = live.stepSpeed;
  if (!speed) return pm;
  for (let j = 0; j < pm.n; j++) {
    const f = speed(j);
    pm.forward[j] = pm.forward[j]! / f;
    pm.backward[j] = pm.backward[j]! / f;
    pm.previews[j] = 0;
  }
  return pm;
}

/** The live playhead (read-only outside this module): p, v and the preview flag. */
export const playhead = (): Readonly<PlayheadState> => live.head;

/** Reads p for the paper each frame. */
export const readP = (): number => live.head.p;

/** How far through the model the playhead is, 0 on the bare sheet to 1 finished, for the light. */
export const readProgress = (): number => (live.model.n > 0 ? live.head.p / live.model.n : 0);

/**
 * The step the interface shows as the target: a replay's step while the paper unfolds before
 * playing it again, the step after it once Next was asked for meanwhile, and the whole step while "Step through" pauses part way.
 */
const shownTarget = (): number =>
  rest ? rest.named : nextAfter || Math.ceil(again ? again.to : live.head.target);

/** The step (1-based) a helper plays: the one named, or on the bare sheet the fold rested before. */
const stepToPlay = (): number => rest?.k ?? shownTarget();

/**
 * Where the steps line has its knob for the playhead `p`: there, or, where the paper rests before a
 * fold, at the step named, which p is one behind.
 */
export function lineP(p: number): number {
  const { scrubbing, target } = live.head;
  if (!restOrder || scrubbing) return p;
  if (rest) return Math.min(p + 1, rest.k);
  return target === live.model.n && p > target - 1 ? target : p;
}

/**
 * The step named while p is dragged: the one whose fold the paper is in, either way. `named`, the
 * step named until now, stays until p is `TUTORIAL.wordsEdge` past an end of its fold, so a finger
 * that trembles on a step's edge does not change the words back and forth. The steps line begins
 * at step 1 folded, which is always step 1.
 */
function stepInHand(p: number, named: number): number {
  if (p <= 1) return Math.ceil(p);
  const past = TUTORIAL.wordsEdge;
  return p >= named - 1 - past && p <= named + past ? named : Math.ceil(p);
}

/**
 * The step whose fold lines stand (0-based), else −1: the paper rests before it, or has just been
 * sent into it. None on the landing, nor where the step before is about to play again.
 */
function standingStep(h: PlayheadState): number {
  const stands =
    restsBeforeFolds &&
    !passing &&
    !live.stepSpeed &&
    !loop.pending &&
    !h.scrubbing &&
    h.v === 0 &&
    Number.isInteger(h.p) &&
    h.p < live.model.n &&
    h.target >= h.p &&
    h.target <= h.p + 1 &&
    (!rest || h.p === rest.k - 1);
  return stands ? h.p : -1;
}

/** A control moved the playhead from outside the frame: the scene draws again. */
function moved(): void {
  requestRedraw();
  publish();
}

function publish(): void {
  const h = live.head;
  const s = usePlayer.getState();
  const target = shownTarget();
  const step = h.scrubbing ? stepInHand(h.p, s.step) : target;
  const throughNext = through ? through.next + 1 : 0;
  const standing = standingStep(h);
  const before = rest !== null;
  if (
    s.p !== h.p ||
    s.target !== target ||
    s.step !== step ||
    s.scrubbing !== h.scrubbing ||
    s.preview !== h.preview ||
    s.standing !== standing ||
    s.before !== before ||
    s.speed !== baseSpeed ||
    s.n !== live.model.n ||
    s.throughNext !== throughNext
  ) {
    usePlayer.setState({
      p: h.p,
      target,
      step,
      scrubbing: h.scrubbing,
      preview: h.preview,
      standing,
      before,
      speed: baseSpeed,
      n: live.model.n,
      throughNext,
    });
  }
}

/**
 * A replay in progress (Replay, "Watch slowly", the first-arrival loop, the first part of "Step
 * through"): once the paper has gone back to the step's start, it plays forward to `to` at
 * `speed` × the base speed.
 */
let again: { to: number; speed: number } | null = null;
/** The step (1-based) that a replay is playing again, until the paper rests on it; else 0. */
let repeating = 0;
/** Next was asked for during a step's repeat: the step to go on to once the paper rests, else 0. */
let nextAfter = 0;
/** The playhead runs at a helper's speed until it next rests. */
let slowUntilRest = false;
/** The speed the lab chose (1 in the tutorial); helpers scale the playhead's speed from it. */
let baseSpeed = 1;
/** "Step through": the step (1-based), its pauses (absolute p) and the index of the next one. */
let through: { k: number; stops: number[]; next: number } | null = null;

/** The guide band's first-arrival loop: on, the steps already looped, and a pending one. */
const loop = {
  enabled: false,
  seen: new Set<string>(),
  /** The integer p of the last rest, and whether the move that left it was a plain one. */
  lastRest: 0,
  plain: false,
  pending: null as { k: number; waited: number } | null,
};

/**
 * The resting order (`?rest=1`): each fold is shown once, then the paper goes back and rests before
 * it, its lines standing, and Next makes the fold and shows the one after. `k` is the step (1-based)
 * whose fold the paper is before and `named` the step the interface names: the same, but 0 on a
 * bare sheet that nothing has been done to, which has no place in the address and is not saved.
 * Null in the usual order, and once the last fold is made.
 */
let rest: {
  k: number;
  named: number;
  /** The fold is still to be shown, once the paper rests before it. */
  show: boolean;
  /** How long the paper keeps still first, ms. */
  wait: number;
  /** How long the paper has stood on the fold shown, ms. */
  stood: number;
} | null = null;
/** The model loaded is folded in the resting order. */
let restOrder = false;
/** The paper as drawn is still on its way in a passage, whatever the playhead says. */
let passing = false;

/**
 * The step the eye frames when nothing is dragged: the one named, but the first on a bare sheet
 * whose fold is about to be shown, which would leave the sheet's own picture.
 */
export const viewStep = (): number =>
  rest && rest.named === 0 && rest.wait <= 0 && live.head.p <= 1 ? 1 : usePlayer.getState().target;

/** Forward from the resting paper: the lines have stood there, so nothing waits for them. */
function leaveRest(h: PlayheadState, to: number, speed: number): void {
  if (atRest(h)) h.hold = PREVIEW_HOLD_END_MS;
  setTargetAt(h, to, live.model);
  h.speed = baseSpeed * speed;
  slowUntilRest = true;
}

/** Names step `named` and sends the paper to rest before step `k`; with `show` the fold plays first. */
function restBefore(k: number, named: number, show: boolean): void {
  const h = live.head;
  dropHelpers();
  rest = { k, named, show, wait: 0, stood: 0 };
  // One fold on is the visitor's own, just made: it lands, its lines fading, and need not be watched.
  if (h.p < k - 1 && h.p >= k - 2) leaveRest(h, k - 1, HELPERS.landSpeed);
  else setTarget(h, k - 1, live.model);
}

/** A move in the resting order, to step `to`, by one or by any number of steps. */
function moveInRestOrder(to: number): void {
  const { n } = live.model;
  const from = shownTarget();
  if (rest && rest.k === n && to > n) {
    // The last fold: it lands, and the usual finish follows.
    dropHelpers();
    rest = null;
    leaveRest(live.head, n, HELPERS.landSpeed);
  } else if (rest || to !== from) {
    const named = Math.min(n, Math.max(0, to));
    restBefore(Math.max(1, named), named, named > from || (named === 0 && from > 1));
  }
}

/** The resting order's part of a frame at rest: the fold is shown, stood on, and taken back. */
function tickRest(h: PlayheadState, dtMs: number): void {
  if (!rest) return;
  if (h.p === rest.k) {
    rest.stood += dtMs;
    if (rest.stood < HELPERS.loopPauseMs) return;
    rest.stood = 0;
    setTarget(h, rest.k - 1, live.model);
  } else if (rest.show && h.p === rest.k - 1) {
    if (reducedMotion()) rest.show = false;
    else if (rest.wait > 0) rest.wait -= dtMs;
    else setTarget(h, rest.k, live.model);
    if (h.target === rest.k) rest.show = false;
  }
}

/** Drops every helper in progress (any control the visitor uses does). */
function dropHelpers(): void {
  again = null;
  repeating = 0;
  nextAfter = 0;
  through = null;
  loop.pending = null;
  if (slowUntilRest) {
    slowUntilRest = false;
    live.head.speed = baseSpeed;
  }
}

/**
 * The steps line is being dragged, and the drag began while the paper waited for its motions: it
 * goes from step to step until it is let go, so motions that come meanwhile move nothing at once.
 */
let dragBySteps = false;
/** A move waits for the model's motions. */
let moveWaits = false;

/** Options for `loadPlayer`. */
export interface LoadOptions {
  /** Play a guide step again, slower, the first time the visitor arrives at it (the tutorial). */
  firstArrivalLoop?: boolean;
  /**
   * With `?rest=1`, folds in the resting order: `p` is then the step to name, and the paper rests
   * before its fold unless `made` (a finished model).
   */
  restOrder?: { made: boolean };
  /**
   * Plays step j (0-based) at this multiple of its own speed, with no previews (the landing's
   * auto-fold).
   */
  stepSpeed?: (j: number) => number;
}

/** Loads a model into the player, at `p` (default 0), at rest. */
export function loadPlayer(model: Model, p = 0, opts: LoadOptions = {}): void {
  live.source = model;
  live.stepSpeed = opts.stepSpeed ?? null;
  live.model = prepare(model);
  dropHelpers();
  restOrder = restsBeforeFolds && opts.restOrder !== undefined;
  rest = null;
  let at = Math.min(model.steps.length, Math.max(0, p));
  if (restOrder && !opts.restOrder?.made) {
    const k = Math.max(1, at);
    // The picture of the page as it opens fades first.
    rest = { k, named: at, show: true, wait: HELPERS.loopPauseMs, stood: 0 };
    at = k - 1;
  }
  live.head = makePlayhead(at);
  live.head.speed = baseSpeed;
  dragBySteps = false;
  moveWaits = false;
  loop.enabled = !restOrder && (opts.firstArrivalLoop ?? false);
  loop.lastRest = live.head.p;
  loop.plain = false;
  usePlayer.setState({ playing: false });
  moved();
}

// The setting changed while a model is loaded: its steps take their other times from here on.
useReducedMotion.subscribe(() => {
  if (live.source) live.model = prepare(live.source);
});

/**
 * The first-arrival loop: when a plain move forward by one step comes to rest on a guide
 * step not looped before (not the last step), wait, then play it once more, slower. Called at
 * every rest.
 */
function watchArrival(h: PlayheadState, dtMs: number): void {
  const k = h.p;
  if (k !== loop.lastRest) {
    const from = loop.lastRest;
    loop.lastRest = k;
    const plain = loop.plain;
    loop.plain = false;
    const src = live.source;
    // The last step never loops: the flourish takes its place.
    if (!loop.enabled || !plain || from !== k - 1 || k < 1 || k >= live.model.n || !src) return;
    if (reducedMotion() || !modelHelpers(src)[k - 1]?.loop) return;
    const key = `${src.id}:${k}`;
    if (loop.seen.has(key)) return;
    loop.seen.add(key);
    loop.pending = { k, waited: 0 };
    return;
  }
  const w = loop.pending;
  if (!w || w.k !== k) return;
  w.waited += dtMs;
  if (w.waited < HELPERS.loopPauseMs) return;
  loop.pending = null;
  playAgain(k, k, HELPERS.loopSpeed);
}

/**
 * Advances the playhead by `dt` seconds. Call once per frame, before the paper reads p. While the
 * paper is on its way in a passage (`onItsWay`), no fold is shown yet and no line stands.
 */
export function tickPlayer(dt: number, onItsWay = false): void {
  passing = onItsWay;
  const h = live.head;
  if (live.source && waitsToMove(live.source)) {
    // Finished, and its motions not in yet: the playhead stays, and a move plays once they are.
    if (!atRest(h)) {
      moveWaits = true;
      hurryTheRest(live.source);
    } else if (moveWaits) {
      moveWaits = false;
      callOffTheRest(live.source);
    }
    publish();
    return;
  }
  stepPlayhead(h, dt, live.model);
  watchSettling(live.source, h);
  const s = usePlayer.getState();
  if (atRest(h)) {
    if (slowUntilRest && !again) {
      slowUntilRest = false;
      h.speed = baseSpeed;
    }
    if (h.p === repeating && !again) repeating = 0;
    if (nextAfter) {
      const to = nextAfter;
      nextAfter = 0;
      setTarget(h, to, live.model);
      // A plain move from here on, as if Next had been pressed on the resting paper.
      loop.lastRest = h.p;
      loop.plain = true;
    } else if (again) {
      const { to, speed } = again;
      again = null;
      setTargetAt(h, to, live.model);
      if (speed !== 1) {
        h.speed = baseSpeed * speed;
        slowUntilRest = true;
      }
    } else if (rest) {
      if (!passing) tickRest(h, dt * 1000);
    } else if (Number.isInteger(h.p)) {
      watchArrival(h, dt * 1000);
    }
  }
  if (through && atRest(h) && h.p === through.k) through = null;
  if (s.playing && atRest(h)) {
    if (h.target < live.model.n) setTarget(h, h.target + 1, live.model);
    else usePlayer.setState({ playing: false });
  }
  // Drawing on demand: the paper is moving, or a replay or the first-arrival loop is waiting to.
  const showing = rest && (rest.show || h.p === rest.k);
  if (!atRest(h) || again || loop.pending || showing || usePlayer.getState().playing) keepDrawing();
  publish();
}

/** A move the visitor asked for: helpers in progress stop, and a plain move may start the loop. */
function moveTo(k: number): void {
  if (restOrder) {
    moveInRestOrder(k);
    usePlayer.setState({ playing: false });
    moved();
    return;
  }
  const j = repeating;
  dropHelpers();
  if (j > 0 && k === j + 1 && live.model.previews[j] === 1) {
    // Next while step j plays again: the next step's fold line is drawn on resting paper only, so
    // the repeat is finished first, faster, and the paper goes on from its rest.
    setTarget(live.head, j, live.model);
    live.head.speed = baseSpeed * HELPERS.hurrySpeed;
    slowUntilRest = true;
    nextAfter = k;
  } else {
    setTarget(live.head, k, live.model);
    loop.plain = true;
  }
  usePlayer.setState({ playing: false });
  moved();
}

/** Go to step k (an integer); the steps between play, faster. */
export function goTo(k: number): void {
  moveTo(k);
}

/**
 * One step forward (+1) or back (−1) from the step shown (during a replay, or part way through a
 * step, that is the step being played).
 */
export function nudge(delta: number): void {
  if (restOrder && !rest && delta < 0) {
    // Back from the last fold, made: the paper rests before it, and its words stay.
    restBefore(shownTarget(), shownTarget(), false);
    moved();
  } else moveTo((rest?.k ?? shownTarget()) + delta);
}

/** Scrub: sets p directly while dragging. */
export function scrub(p: number): void {
  // Paper that waits for its motions cannot follow a finger: it goes to the step once they are in.
  if (dragBySteps || (live.source && waitsToMove(live.source))) {
    dragBySteps = true;
    moveTo(Math.round(p));
    return;
  }
  dropHelpers();
  scrubTo(live.head, p, live.model);
  usePlayer.setState({ playing: false });
  moved();
}

/**
 * Sends the paper back to the start of step k (1-based), then plays it forward to `to` at
 * `speed` × normal.
 */
function playAgain(k: number, to: number, speed: number): void {
  if (rest) {
    rest.show = false;
    rest.stood = 0;
  }
  if (rest && atRest(live.head) && live.head.p === k - 1) leaveRest(live.head, to, speed);
  else {
    setTarget(live.head, k - 1, live.model);
    again = { to, speed };
  }
  repeating = k;
  usePlayer.setState({ playing: false });
  moved();
}

/**
 * Plays the current step again: the paper unfolds it (as going back would), then folds it
 * forward. At the bare sheet it plays step 1.
 */
export function replay(): void {
  const k = stepToPlay();
  dropHelpers();
  if (k < 1) {
    goTo(1);
    return;
  }
  playAgain(k, k, 1);
}

/** "Watch slowly": the step again, unfolded first, then folded at half speed. */
export function watchSlowly(): void {
  const k = stepToPlay();
  if (k < 1) return;
  dropHelpers();
  playAgain(k, k, HELPERS.slowSpeed);
}

/**
 * "Step through": the first tap sends the paper back to the step's start and plays its
 * first part; each later tap plays the next part. Parts end where the paper rests between
 * phases (`phaseStops`); the last ends on the step.
 */
export function stepThrough(): void {
  const src = live.source;
  if (!src) return;
  if (through) {
    const at = through.stops[through.next];
    if (at === undefined) return;
    through.next++;
    if (through.next >= through.stops.length) through = null;
    // Still going back to the step's start: play on to this pause instead of the first.
    if (again) again.to = at;
    else setTargetAt(live.head, at, live.model);
    moved();
    return;
  }
  const k = stepToPlay();
  if (k < 1) return;
  dropHelpers();
  const stops = phaseStops(src, k - 1).map((f) => k - 1 + f);
  playAgain(k, stops[0]!, 1);
  through = stops.length > 1 ? { k, stops, next: 1 } : null;
  moved();
}

/** Ends a scrub: p settles to the nearest step. */
export function endScrub(): void {
  dragBySteps = false;
  if (!live.head.scrubbing) return;
  const { step } = usePlayer.getState();
  if (restOrder && Math.round(live.head.p) < live.model.n) {
    // The words stay those of the fold in hand, and the paper rests before it.
    restBefore(Math.max(1, step), step, false);
  } else {
    rest = null;
    release(live.head, live.model);
  }
  moved();
}

/**
 * Puts p on step k at once: the lab's state view, and the landing's skip, which hides the change
 * under a cross-fade. Never in the tutorial.
 */
export function jump(k: number): void {
  dropHelpers();
  rest = null;
  jumpTo(live.head, k, live.model);
  usePlayer.setState({ playing: false });
  moved();
}

export function setSpeed(speed: number): void {
  baseSpeed = speed;
  live.head.speed = slowUntilRest ? live.head.speed : speed;
  moved();
}

/**
 * Play forward step by step to the end, or pause (the step playing finishes). From the end it
 * first plays back to the start, faster, then forward.
 */
export function togglePlay(): void {
  const s = usePlayer.getState();
  if (s.playing) {
    usePlayer.setState({ playing: false });
    return;
  }
  dropHelpers();
  if (live.head.target >= live.model.n) setTarget(live.head, 0, live.model);
  usePlayer.setState({ playing: true });
  moved();
}
