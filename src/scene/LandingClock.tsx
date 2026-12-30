import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import { PLAYHEAD_HALF_LIFE_MS } from '../engine/constants.ts';
import { stepDurationMs } from '../engine/motion/timing.ts';
import type { Model } from '../engine/types.ts';
import { finishPhase, tickFinish } from '../state/finish.ts';
import {
  finishSkip,
  landingSpeed,
  landingState,
  markLandingSeen,
  restartLanding,
  setLandingPhase,
  showMoment,
  type LandingPhase,
} from '../state/landing.ts';
import { passageWaits, tickPassage } from '../state/passage.ts';
import { playhead, tickPlayer, togglePlay } from '../state/player.ts';
import { keepDrawing } from '../state/redraw.ts';
import { tierSettled } from '../state/tier.ts';
import { reducedMotion } from '../state/reducedMotion.ts';
import { crossFade } from './cameraFade.ts';
import { FLOURISH, LANDING } from '../design/pages.ts';

/**
 * How long the auto-fold should take, ms: every step at its landing speed, plus the moment the
 * playhead's speed spring takes to get going again after each step (about its half-life / ln 2).
 */
function plannedFoldMs(model: Model): number {
  let ms = 0;
  for (let j = 0; j < model.steps.length; j++) {
    ms += stepDurationMs(model, j) / landingSpeed(model, j) + PLAYHEAD_HALF_LIFE_MS / Math.LN2;
  }
  return ms;
}

/** What the clock keeps between frames. */
interface Memory {
  /** The phase the clock `t` belongs to. */
  phase: LandingPhase;
  /** Ms in the current phase. */
  t: number;
  /** The warm-up: frames in a row that came soon enough, and ms since the first frame. */
  warm: number;
  waited: number;
  /** How far through the fold's planned time the fold is, or was when the flourish began. */
  foldShare: number;
}

/**
 * The landing's clocks: the player, the flourish and the sequence's phases. Waits, with the scene
 * hidden, until the page's start-up work is over; then the descent, the fold, the flourish and the
 * rest follow each other. A skip lays a cross-fade from the view as it is to the finished crane.
 * Where each moment is seen from is the camera's (`LandingCamera.tsx`), which runs after it.
 */
export function LandingClock({ model }: { model: Model }) {
  const foldMs = useMemo(() => plannedFoldMs(model), [model]);
  const mem = useRef<Memory>({ phase: 'loading', t: 0, warm: 0, waited: 0, foldShare: 1 });

  useFrame(({ gl, scene, camera }, dt) => {
    const m = mem.current;
    const live = landingState();
    const dtMs = dt * 1000;
    // Left in a passage: the page is gone, and its clocks stand until the scene is taken over.
    if (passageWaits() && !live.model) {
      keepDrawing();
      return;
    }
    tickPassage(dtMs);

    tickPlayer(dt);
    tickFinish(dt, playhead(), model.steps.length, reducedMotion());
    if (m.phase !== live.phase) {
      m.phase = live.phase;
      m.t = 0;
    } else {
      m.t += dtMs;
    }

    // A skip: a still of the view as it is fades out over the finished crane at its end view.
    if (live.skip) {
      crossFade(gl, scene, camera, LANDING.skipFadeMs);
      finishSkip();
      setLandingPhase('rest');
      markLandingSeen();
    }

    if (live.phase === 'fold') m.foldShare = m.t / foldMs;
    // This frame shows the phase as it stands now; the next begins with the next frame.
    showMoment(m.t, m.foldShare);

    switch (live.phase) {
      case 'loading': {
        // Wait for frames that come on time, so nothing moves while start-up work still runs.
        m.waited += dtMs;
        m.warm = dtMs <= LANDING.warmGapMs ? m.warm + 1 : 0;
        const warm = m.warm >= LANDING.warmFrames || m.waited >= LANDING.warmMaxMs;
        // The tier is chosen on these hidden frames, so the scene is shown as it will stay.
        if (warm && tierSettled() && (live.solved || live.atRest)) {
          setLandingPhase(live.atRest ? 'rest' : 'descent');
        }
        break;
      }
      case 'descent':
        if (m.t - LANDING.descentHoldMs >= LANDING.descentMs) {
          setLandingPhase('fold');
          togglePlay();
        }
        break;
      case 'fold':
        if (finishPhase() === 'flourish') setLandingPhase('flourish');
        break;
      case 'flourish':
        if (m.t >= FLOURISH.durationMs && finishPhase() === 'done') {
          setLandingPhase('rest');
          markLandingSeen();
        }
        break;
      case 'rest':
        break;
      case 'out':
        if (m.t >= LANDING.sceneFadeMs) {
          restartLanding();
          setLandingPhase('descent');
        }
        break;
    }
    // Drawing on demand: every phase but the rest moves the camera or waits on a clock.
    if (live.phase !== 'rest') keepDrawing();
  }, -4);

  return null;
}
