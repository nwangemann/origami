// A model's finish. In the tutorial the paper rests on the last step as on any other until the
// visitor asks for the finish; then the flourish plays, and the finished card comes. The landing
// asks for nothing: its flourish follows the last fold. Per-frame code reads the mutable state
// through the getters; the store mirrors only the phase, which the card and the camera follow.
import { create } from 'zustand';
import { REDUCED_MOTION_CAMERA_FADE_MS } from '../engine/constants.ts';
import { smootherstep } from '../engine/motion/ease.ts';
import { atRest, type PlayheadState } from '../engine/motion/playhead.ts';
import { FLOURISH } from '../design/pages.ts';
import { startPetalBurst, type BurstFrame } from './garden.ts';
import { letPetalFall, sendPetalOff } from './petal.ts';
import { keepDrawing, requestRedraw } from './redraw.ts';
import { atEndOf } from './visit.ts';

/**
 * `none`: not resting on the last step. `waiting`: the last fold has played, and the step waits
 * for the visitor. `flourish`: the flourish is playing. `done`: the model rests finished, seen
 * from its finished view, with the finished card.
 */
export type FinishPhase = 'none' | 'waiting' | 'flourish' | 'done';

export const useFinish = create<{ phase: FinishPhase }>(() => ({ phase: 'none' }));

/** A finish that nothing has been loaded for. */
const fresh = () => ({
  phase: 'none' as FinishPhase,
  /** Ms since the flourish began, or −1. Runs to its end even when the visitor moves away. */
  t: -1,
  /** The running flourish keeps the paper still (reduced motion). */
  still: false,
  /** How long the running flourish's camera move and card wait take, ms. */
  duration: FLOURISH.durationMs as number,
  /** The height of the running flourish's rise, meters. */
  height: FLOURISH.liftMaxMeters as number,
  /** The visitor has asked for the finish and has not gone back from it. */
  asked: false,
  model: '',
  /** Where the flourish's petals fly for the loaded model (worked out only when they do). */
  burstFrame: null as (() => BurstFrame) | null,
  /**
   * The last step waits for `askFinish`, and the flourish plays once a page visit (the tutorial).
   * The landing's comes by itself, every time, and never counts as the tutorial's.
   */
  waits: true,
});

const live = fresh();

/** Models whose flourish has played since the site was opened. */
const played = new Set<string>();

function setPhase(phase: FinishPhase): void {
  if (live.phase === phase) return;
  live.phase = phase;
  useFinish.setState({ phase });
}

/** The phase, for per-frame readers. */
export const finishPhase = (): FinishPhase => live.phase;

/** Whether a phase shows the finished model: its view, whether or not the flourish has ended. */
export const showsFinish = (phase: FinishPhase): boolean =>
  phase === 'flourish' || phase === 'done';

/** The visitor asks for the finish. It answers only once the last fold has played. */
export function askFinish(): void {
  if (live.phase !== 'waiting') return;
  live.asked = true;
  requestRedraw();
}

/** Back from the finish: the last step waits again, with its words. False when it was not on. */
export function leaveFinish(): boolean {
  if (!showsFinish(live.phase)) return false;
  live.asked = false;
  setPhase('waiting');
  requestRedraw();
  return true;
}

/**
 * A model loads. With `finished` it opens finished at once, without the flourish: nothing was
 * just folded. With `waits` false (the landing) the flourish follows the last fold by itself,
 * plays every time and does not count as the model's flourish for this page visit.
 */
export function loadFinish(
  id: string,
  finished: boolean,
  burstFrame?: () => BurstFrame,
  waits = true,
): void {
  live.model = id;
  live.waits = waits;
  live.burstFrame = burstFrame ?? null;
  live.t = -1;
  live.asked = finished;
  setPhase(finished ? 'done' : 'none');
}

// The page is left: the scene stops warming and lifting, and the petal goes.
atEndOf('page', () => {
  sendPetalOff();
  setPhase('none');
  Object.assign(live, fresh());
});

/**
 * Called once per frame after the playhead moved. Once the paper rests on the last step and the
 * finish is asked for, the flourish plays, the first time in this page visit; later finishes go
 * straight to the finished view. Folding any part of it again takes the asking back.
 */
export function tickFinish(
  dt: number,
  h: Readonly<PlayheadState>,
  n: number,
  reduced: boolean,
): void {
  if (live.t >= 0) {
    live.t += dt * 1000;
    if (live.t >= Math.max(live.duration, FLOURISH.sunMs)) live.t = -1;
    // The flourish lifts the paper and warms the sun: every frame of it is drawn.
    keepDrawing();
  }
  const atEnd = n > 0 && atRest(h) && h.p === n;
  if (!atEnd) {
    sendPetalOff();
    live.asked = false;
    setPhase('none');
    return;
  }
  if (live.waits && !live.asked) {
    setPhase('waiting');
    return;
  }
  if (!showsFinish(live.phase)) {
    if (live.waits && played.has(live.model)) {
      setPhase('done');
      return;
    }
    if (live.waits) played.add(live.model);
    live.t = 0;
    live.still = reduced;
    live.duration = reduced ? REDUCED_MOTION_CAMERA_FADE_MS : FLOURISH.durationMs;
    // The extra petals drift across the slab; with reduced motion there is no burst.
    if (!reduced && live.burstFrame) startPetalBurst(live.burstFrame());
    if (live.waits) letPetalFall(live.model, reduced);
    setPhase('flourish');
    return;
  }
  if (live.phase === 'flourish' && (live.t < 0 || live.t >= live.duration)) setPhase('done');
}

/** How long the flourish's camera move takes, ms (shorter with reduced motion). */
export const flourishDuration = (): number => live.duration;

/**
 * Sets how high the running flourish lifts the model, meters. The camera's director calls it in
 * the frame it starts its glide, before the model has moved.
 */
export function setFlourishHeight(meters: number): void {
  live.height = meters;
}

/** The rise's curve over the flourish, 0..1 for `u` in 0..1: up and back, smootherstep each way. */
export const flourishRise = (u: number): number =>
  u < 0.5 ? smootherstep(u * 2) : 1 - smootherstep(u * 2 - 1);

/** The finished model's rise above the slab, meters. */
export function flourishLift(): number {
  if (live.t < 0 || live.still) return 0;
  const u = live.t / FLOURISH.durationMs;
  return u >= 1 ? 0 : flourishRise(u) * live.height;
}

/** How far the sun has warmed, 0..1: up over `sunRiseMs`, back by `sunMs`. */
export function sunWarmth(): number {
  const t = live.t;
  if (t < 0) return 0;
  if (t < FLOURISH.sunRiseMs) return smootherstep(t / FLOURISH.sunRiseMs);
  return 1 - smootherstep((t - FLOURISH.sunRiseMs) / (FLOURISH.sunMs - FLOURISH.sunRiseMs));
}
