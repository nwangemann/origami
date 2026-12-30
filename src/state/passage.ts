// A passage: the way a paper that rests on the stone in one view takes to a state of its own in
// another view, on the same canvas and in the same visit of the scene (docs/adr/0018). The page
// that is left starts it and changes the address; the view that is come to takes it, says where
// the paper ends, and from then on the paper is drawn from the passage's playhead while the eye
// glides from where it stood to the new view's own place. The player is not asked: it holds the
// state the passage ends on from the start, so the new page's words are true at once.
import { smootherstep } from '../engine/motion/ease.ts';
import type { CameraPose } from '../engine/motion/framing.ts';
import type { Model } from '../engine/types.ts';
import { PASSAGE } from '../design/pages.ts';
import { bloomOf, bloomPending } from './bloom.ts';
import { readP, readProgress } from './player.ts';
import { keepDrawing, requestRedraw } from './redraw.ts';

/**
 * How a paper is held off its own place as a passage starts (turned in the hand, lifted, beside
 * its place): a turn about `center`, as a quaternion x, y, z, w, and a shift, meters.
 */
export interface PaperPlace {
  q: [number, number, number, number];
  center: [number, number, number];
  off: [number, number, number];
}

/** What the page that is left gives. */
export interface PassageStart {
  /** The model on the stone; the page come to must show the same one. */
  model: Model;
  /** Where the picture is seen from as the passage starts. */
  from: CameraPose;
  /** The playhead the paper is drawn at as it starts. */
  fromP: number;
  /** The paper off its own place: the view come to lays it down as it sets out. */
  place?: PaperPlace | null | undefined;
}

interface Live extends PassageStart {
  /** The playhead it ends on; null until the view come to has taken the passage. */
  toP: number | null;
  /** Ms the passage has run since it was taken, at its own rate. */
  t: number;
  /** Ms the paper has had since then: it waits while its motions are on their way. */
  paperT: number;
  /** How long the paper takes, ms, and the eye. */
  paperMs: number;
  eyeMs: number;
  rate: number;
  /** When it was started, ms on the page's clock: a passage nobody takes ends by itself. */
  startedAt: number;
  /** How dry the stone was as it started, 0 to 1. */
  fromDry: number;
  /** Turned round on the way: for the view it came from to take. */
  back: boolean;
  /** The paper sets out this long after the eye, ms: at once in a passage that was turned round. */
  delay: number;
  /** How fast the paper was still going the other way as it was turned round, playhead per ms. */
  speed: number;
  /**
   * Whether the paper opens (or closes) in one motion instead of through its steps; null until it
   * is decided, as the paper sets out.
   */
  bloom: boolean | null;
  /** How long the paper has waited for that motion's file, ms. */
  waited: number;
}

let live: Live | null = null;
/** The stone is at least this dry: a model's page that was come to by a passage keeps it dry. */
let dry = 0;

const clone = (p: CameraPose): CameraPose => ({
  target: [...p.target],
  azimuth: p.azimuth,
  elevation: p.elevation,
  distance: p.distance,
});

/** The page that is left: the paper and the eye as they are. Change the address next. */
export function startPassage(start: PassageStart, back = false, speed = 0): void {
  const n = Math.max(1, start.model.steps.length);
  // One that begins in the middle of a bloom goes on in it: the paper is in no step's pose.
  const inBloom = passageBlooms(start.model) && start.fromP > 0 && start.fromP < n;
  live = {
    ...start,
    back,
    delay: back ? 0 : PASSAGE.paperDelayMs,
    speed,
    bloom: inBloom || null,
    waited: 0,
    from: clone(start.from),
    place: start.place && {
      q: [...start.place.q],
      center: [...start.place.center],
      off: [...start.place.off],
    },
    toP: null,
    t: 0,
    paperT: 0,
    paperMs: 0,
    eyeMs: PASSAGE.eyeMs,
    rate: 1,
    startedAt: performance.now(),
    fromDry: Math.max(dry, start.fromP / n),
  };
  requestRedraw();
}

/** A passage is started or running for this model (any model when none is named). */
export function passageOf(model?: Model | null): boolean {
  if (!live) return false;
  // Only one that nobody took: once taken it ends by its own clock, however slow the frames.
  if (live.toP === null && performance.now() - live.startedAt > PASSAGE.giveUpMs) {
    live = null;
    return false;
  }
  return !model || live.model === model;
}

/** The running passage of `model` is drawn from its bloom, at `1 - shownP() / steps` of the way. */
export const passageBlooms = (model: Model): boolean =>
  live?.model === model && live.bloom === true && bloomOf(model) !== null;

/** The passage a view has taken goes from the finished model to its flat sheet or the other way. */
function endToEnd(l: Live): boolean {
  const n = l.model.steps.length;
  return n > 0 && ((l.fromP === n && l.toP === 0) || (l.fromP === 0 && l.toP === n));
}

/** Whether the running passage blooms, or will if the file comes in time. */
export const passageMayBloom = (): boolean =>
  !!live &&
  (live.bloom ?? (endToEnd(live) && (bloomOf(live.model) !== null || bloomPending(live.model))));

/** Settles whether the paper blooms, as it sets out; false while its file is still waited for. */
function settleBloom(l: Live, dtMs: number): boolean {
  if (l.bloom !== null) return true;
  const waits = endToEnd(l) && bloomOf(l.model) === null && bloomPending(l.model);
  if (waits && l.waited < PASSAGE.bloomWaitMs) {
    l.waited += dtMs;
    return false;
  }
  l.bloom = endToEnd(l) && bloomOf(l.model) !== null;
  return true;
}

/** A passage was started and no view has taken it yet. */
export const passageWaits = (): boolean => passageOf() && live!.toP === null;

/**
 * The view come to takes the passage for `model`, ending on the playhead `toP`: the eye's place
 * as it started, to glide from, or null when there is none to take. A passage that turned round
 * (`turnPassage`) is taken with `back`. A view that can be come to both ways asks for both; the
 * landing, which only starts passages, takes none but one that turned round.
 */
export function takePassage(model: Model, toP: number, back = false): CameraPose | null {
  if (!passageOf(model) || !live || live.back !== back) return null;
  if (live.toP === null) {
    const n = Math.max(1, model.steps.length);
    const share = Math.abs(live.fromP - toP) / n;
    live.toP = toP;
    // A bloom ends at one of its two ends.
    if (live.bloom && toP !== 0 && toP !== n) live.bloom = false;
    live.paperMs = share === 0 ? 0 : Math.max(PASSAGE.paperLeastMs, PASSAGE.paperMs * share);
    // A paper that opens grows: the eye is back from it sooner.
    live.eyeMs = toP < live.fromP ? PASSAGE.eyeOpenMs : PASSAGE.eyeMs;
    // A paper that folds on shrinks: it is folded before the eye is near, which comes in last.
    if (toP > live.fromP) {
      live.paperMs = Math.min(live.paperMs, PASSAGE.foldedBy * live.eyeMs - live.delay);
    }
  }
  return live.from;
}

/**
 * What a frame of `ms` counts for: as a passage sets out the page come to is made, and a frame
 * held up by it counts as a short one, so that the eye and the paper begin their way at its start.
 */
export const passageFrame = (ms: number): number =>
  live && live.t < PASSAGE.outMs ? Math.min(ms, PASSAGE.outFrameMs) : ms;

/**
 * Each frame of the view come to, before the paper is posed. `paperCan` is false while the paper
 * cannot move yet (its motions are on their way): the eye goes on, and the paper sets out when it can.
 */
export function tickPassage(dtMs: number, paperCan = true): void {
  if (!live || live.toP === null) return;
  const ms = passageFrame(dtMs) * live.rate;
  live.t += ms;
  if (paperCan) {
    const next = live.paperT + ms;
    live.paperT = next < live.delay || settleBloom(live, dtMs) ? next : live.delay;
  }
  if (
    live.t >= Math.max(live.eyeMs, PASSAGE.settleMs) &&
    live.paperT >= live.delay + live.paperMs
  ) {
    // Where a passage ends the stone is dry; a page with a wet stone says so (`wetStone`).
    dry = 1;
    live = null;
    requestRedraw();
    return;
  }
  keepDrawing();
}

/** The place the paper was held off as the running passage started, or null. */
export const passagePlace = (): PaperPlace | null => (passageOf() && live?.place) || null;

/** How much of that is left, 1 to 0: the paper is laid down in `PASSAGE.settleMs`, eased. */
export function passageHeld(): number {
  if (!live?.place) return 0;
  if (live.toP === null) return 1;
  const c = Math.min(1, live.t / PASSAGE.settleMs);
  return 1 - c * c * (3 - 2 * c);
}

/** How far the eye has gone from where it stood to the new view's own place, 0 to 1, eased. */
export function passageEye(): number {
  if (!live) return 1;
  if (live.toP === null) return 0;
  const u = Math.min(1, live.t / live.eyeMs);
  return smootherstep(live.toP > live.fromP && !live.back ? u ** PASSAGE.eyeLag : u);
}

/**
 * The page come to is left again before the passage is over (Back, Escape): it turns round from
 * where the eye and the paper are, for the page gone back to to take.
 */
export function turnPassage(from: CameraPose): void {
  if (!live) return;
  const ms = PASSAGE.outFrameMs;
  const speed = ((shownP() - shownP(-ms)) / ms) * live.rate;
  startPassage({ model: live.model, from, fromP: shownP() }, true, speed);
}

/** The passage for `model`, whichever way it runs, ending on `toP` (see `takePassage`). */
export const takeAnyPassage = (model: Model, toP: number): CameraPose | null =>
  takePassage(model, toP) ?? takePassage(model, toP, true);

/** The running passage opens the paper: it ends on an earlier step than it started from. */
export const passageOpens = (): boolean => !!live && live.toP !== null && live.toP < live.fromP;

/** How long the paper is on its way in the running passage, from the tap, ms. */
export const passagePaperMs = (): number =>
  (live?.delay ?? PASSAGE.paperDelayMs) + (live?.paperMs ?? 0);

/** How long the eye's move takes in the running passage, ms. */
export const passageEyeMs = (): number => live?.eyeMs ?? PASSAGE.eyeMs;

/** How much faster than set the passage runs: 1, or more once it was hurried. */
export const passageRate = (): number => live?.rate ?? 1;

/** A second tap or a key: the rest runs faster, through the same states. */
export function hurryPassage(): void {
  if (live) live.rate = PASSAGE.hurry;
}

/** Called off, or the page that held it is gone: the paper is drawn from the player again. */
export function endPassage(): void {
  live = null;
}

/** Smoothstep of `u`, held to 0 and 1. */
const ease = (u: number): number => {
  const c = Math.min(1, Math.max(0, u));
  return c * c * (3 - 2 * c);
};

/** The playhead the paper is drawn at: the passage's while one runs, else the player's. */
export function shownP(aheadMs = 0): number {
  if (!passageOf() || !live) return readP();
  if (live.toP === null) return live.fromP;
  const t = live.paperT + aheadMs - live.delay;
  const u = live.paperMs === 0 ? 1 : t / live.paperMs;
  // The gentler of the two eases: the paper passes many states, and none of them in a hurry.
  const c = Math.min(1, Math.max(0, u));
  const span = live.fromP - live.toP;
  // Turned round, the paper brakes and goes back in the one move: it never stands.
  if (live.back) {
    const b = Math.min(1, Math.max(0, t) / PASSAGE.brakeMs);
    const on = live.speed * b * PASSAGE.brakeMs * (1 - b) ** 2;
    return Math.min(live.model.steps.length, Math.max(0, live.fromP - span * ease(c) + on));
  }
  // One motion, one ease.
  if (live.bloom) return live.fromP - span * ease(c);
  // A paper that opens ends on its largest moves, the sheet's last folds: they have their own
  // share of the time. The folds before them gather pace and are not slowed at their end, where
  // a sheet that is turned over would stand tall in the picture.
  if (span > PASSAGE.lastSteps) {
    const b = Math.min(1, c / PASSAGE.lastFrom);
    const before = b * b * (span - PASSAGE.lastSteps);
    const last = ease((c - PASSAGE.lastFrom) / (1 - PASSAGE.lastFrom)) * PASSAGE.lastSteps;
    return live.fromP - before - last;
  }
  return live.fromP + (live.toP - live.fromP) * ease(c);
}

/** The model of a passage that a view has taken and the playhead it ends on; null otherwise. */
export const passageTo = (): { model: Model; toP: number } | null =>
  live && live.toP !== null && passageOf() ? (live as { model: Model; toP: number }) : null;

/** How far through the model the paper as drawn is, 0 to 1 (the light and the stone read it). */
export function shownProgress(): number {
  const n = live ? live.model.steps.length : 0;
  return !live || n === 0 ? readProgress() : shownP() / n;
}

/** The stone is at least this dry, 0 to 1: it dries as a passage to a model's page runs. */
export function stoneDry(): number {
  if (!live || live.toP === null) return live ? live.fromDry : dry;
  if (live.toP >= live.model.steps.length) return live.fromDry;
  return live.fromDry + (1 - live.fromDry) * Math.min(1, live.t / live.eyeMs);
}

/** A page with a wet stone of its own begins (the landing): nothing is held dry. */
export function wetStone(): void {
  dry = 0;
}
