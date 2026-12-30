// The landing sequence: the scene fades in, the camera drifts down to the
// slab, the crane folds itself, the flourish plays, and the crane rests. The landing's clock
// (`src/scene/LandingClock.tsx`) runs it frame by frame; this module holds what the page, the
// clock and the camera's view share: the phase, the visitor's requests (skip, replay) and the "seen" flag.
import { SEEN_KEY } from './seenKey.ts';
import { create } from 'zustand';
import { isPrepared } from '../engine/motion/coarse.ts';
import type { Model } from '../engine/types.ts';
import { LANDING } from '../design/pages.ts';
import { loadFinish } from './finish.ts';
import { askAgain, hurryTheRest } from './finished.ts';
import { burstFrameOf } from './garden.ts';
import { milestone } from './milestones.ts';
import { wetStone } from './passage.ts';
import { jump, loadPlayer } from './player.ts';
import { atEndOf } from './visit.ts';

/**
 * `loading`: the scene is hidden while the page's start-up work finishes. `descent`: the camera
 * drifts down to the slab. `fold`: the crane folds itself. `flourish`: its flourish plays. `rest`: the crane
 * rests finished. `out`: the scene fades out before the sequence plays again.
 */
export type LandingPhase = 'loading' | 'descent' | 'fold' | 'flourish' | 'rest' | 'out';

export const useLanding = create<{ phase: LandingPhase }>(() => ({ phase: 'loading' }));

/** The visitor has seen the landing before. Storage that is blocked reads as no. */
export function landingSeen(): boolean {
  try {
    return localStorage.getItem(SEEN_KEY) === '1';
  } catch {
    return false;
  }
}

/** Remembers that the landing has been seen; storage that is blocked or full is ignored. */
export function markLandingSeen(): void {
  try {
    localStorage.setItem(SEEN_KEY, '1');
  } catch {
    // Nothing to keep: the next visit plays the landing again.
  }
}

/** A sequence that has not begun. */
const fresh = () => ({
  phase: 'loading' as LandingPhase,
  model: null as Model | null,
  /** The sequence starts with the crane already finished (a returning visitor, reduced motion). */
  atRest: false,
  /** The solved motions have arrived, so the fold can play without waiting. */
  solved: false,
  skip: false,
  replay: false,
});

const live = fresh();

/** Read by the clock each frame. */
export const landingState = (): Readonly<typeof live> => live;

/** The moment of the sequence that a frame shows. */
export interface LandingMoment {
  phase: LandingPhase;
  /** The sequence starts with the crane finished. */
  atRest: boolean;
  /** Ms in the phase. */
  t: number;
  /** How far through the fold's planned time the folding view is, or was as the flourish began. */
  foldShare: number;
}

const moment: LandingMoment = { phase: 'loading', atRest: false, t: 0, foldShare: 1 };

/** Read by the camera's view once the clock has run. */
export const landingMoment = (): Readonly<LandingMoment> => moment;

/** The clock's word on what this frame shows. */
export function showMoment(t: number, foldShare: number): void {
  moment.phase = live.phase;
  moment.atRest = live.atRest;
  moment.t = t;
  moment.foldShare = foldShare;
}

export function setLandingPhase(phase: LandingPhase): void {
  if (live.phase === phase) return;
  live.phase = phase;
  if (phase !== 'loading') milestone('landing-shown');
  useLanding.setState({ phase });
}

/** Step j (0-based) of the auto-fold plays this many times faster than in the tutorial. */
export function landingSpeed(model: Model, j: number): number {
  const solved = model.steps[j]?.phases.some((ph) => isPrepared(ph.transition)) ?? false;
  return solved ? LANDING.solvedSpeed : LANDING.foldSpeed;
}

/**
 * Puts the crane on the slab: flat (it will fold itself) or, with `atRest`, finished. The
 * landing's flourish never counts as the crane's flourish in the tutorial.
 */
function placeCrane(model: Model, atRest: boolean): void {
  loadPlayer(model, atRest ? model.steps.length : 0, { stepSpeed: (j) => landingSpeed(model, j) });
  loadFinish(model.id, atRest, () => burstFrameOf(model), false);
}

/**
 * The page has the crane: the sequence waits, hidden, until the scene is warm and solved. A page
 * come back to in a passage (`passage.ts`) has the crane at rest at once.
 */
export function beginLanding(model: Model, atRest: boolean, arriving = false): void {
  Object.assign(live, fresh(), { phase: live.phase, model, atRest });
  placeCrane(model, atRest);
  // Come back to in a passage: the scene is in sight and warm, and nothing waits.
  setLandingPhase(arriving ? 'rest' : 'loading');
  if (!arriving) wetStone();
}

/** The crane's solved motions have all arrived. */
export function landingSolved(): void {
  live.solved = true;
  if (live.replay && live.phase === 'rest') setLandingPhase('out');
}

/**
 * Any key but Tab, a click or tap on the scene, a scroll, or Begin: go to the flourish's end state.
 * Before the scene shows, it simply starts at rest; once it moves, the clock cross-fades.
 */
export function skipLanding(): void {
  const m = live.model;
  if (!m) return;
  if (live.phase === 'loading') {
    if (!live.atRest) {
      live.atRest = true;
      jump(m.steps.length);
      loadFinish(m.id, true, () => burstFrameOf(m), false);
    }
    return;
  }
  if (live.phase === 'descent' || live.phase === 'fold' || live.phase === 'flourish') {
    live.skip = true;
  }
}

/** The clock's part of a skip, once it has laid the cross-fade: the crane rests finished. */
export function finishSkip(): void {
  const m = live.model;
  live.skip = false;
  if (!m) return;
  jump(m.steps.length);
  loadFinish(m.id, true, () => burstFrameOf(m), false);
}

/** "Watch the crane fold": the scene fades out, then the whole sequence plays again. */
export function replayLanding(): void {
  if (!live.model || live.phase !== 'rest') return;
  live.replay = true;
  // A crane that rests from its own file cannot fold yet: the scene goes on once it can.
  if (live.solved) setLandingPhase('out');
  else {
    askAgain(live.model.id);
    hurryTheRest(live.model);
  }
}

/** The clock's part of a replay, once the scene has faded out: a flat sheet again. */
export function restartLanding(): void {
  wetStone();
  const m = live.model;
  live.replay = false;
  live.atRest = false;
  if (m) placeCrane(m, false);
}

// The page leaves: the sequence stops where it is, and the next visit to `/` begins it afresh.
atEndOf('page', () => {
  setLandingPhase('loading');
  Object.assign(live, fresh());
});

/** The state of `/` a link opens: the garden (the landing, and the crane at rest with Begin). */
export type LandingView = 'garden';

/** The history state that opens `/` in `view` (for links and `navigate`). */
export const landingView = (view: LandingView): { view: LandingView } => ({ view });
