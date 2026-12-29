import { useLayoutEffect } from 'react';
import {
  motionPoints,
  restPoints,
  type CameraPose,
  type FramingPoints,
} from '../engine/motion/framing.ts';
import type { Model } from '../engine/types.ts';
import { setFlourishHeight } from '../state/finish.ts';
import { landingMoment, landingState, type LandingMoment } from '../state/landing.ts';
import { reducedMotion } from '../state/reducedMotion.ts';
import { hasSandName, wantName, type NameLay } from '../state/sandName.ts';
import { eye, showView } from './cameraViews.ts';
import type { StageSize } from './cornerBox.ts';
import { flourishHeight } from './flourishLift.ts';
import {
  landingPoseAt,
  landingViews,
  nameAtFirst,
  nameAtRest,
  type LandingViews,
} from './landingViews.ts';
import { passageOf } from '../state/passage.ts';
import { withPassage, type TakePassage } from './withPassage.ts';

/** Every state of the model at rest, as one set of framing points. */
function allStates(model: Model): FramingPoints {
  const parts = Array.from({ length: model.steps.length + 1 }, (_, k) => restPoints(model, k));
  const points = new Float64Array(parts.reduce((s, p) => s + p.points.length, 0));
  const min: [number, number, number] = [Infinity, Infinity, Infinity];
  const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  let at = 0;
  for (const p of parts) {
    points.set(p.points, at);
    at += p.points.length;
    for (let a = 0; a < 3; a++) {
      min[a] = Math.min(min[a]!, p.min[a]!);
      max[a] = Math.max(max[a]!, p.max[a]!);
    }
  }
  return { points, min, max };
}

/** Every corner of the paper over the whole motion of every step, xyz triples. */
function reachOf(model: Model): Float64Array {
  const parts = model.steps.map((_, j) => motionPoints(model, j).points);
  const out = new Float64Array(parts.reduce((s, p) => s + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

/** The landing's three views for one screen shape. */
interface Views extends LandingViews {
  key: string;
  /** Where the name lies in the sand of the first view and of the last, if it does. */
  names: { first: NameLay | null; rest: NameLay | null };
}

/**
 * The name lies in the sand while the view stands: in the first view until the camera is down,
 * and beside the crane at rest. Between them, as the paper folds, there is none; nor on the way
 * back from another page (`passing`), whose eye and paper are not home yet.
 */
function layName({ names }: Views, { phase, atRest, t }: LandingMoment, passing: boolean): void {
  const hidden = phase === 'loading' || phase === 'out';
  const high = phase === 'descent' || (phase === 'loading' && !atRest);
  const low = phase === 'rest' || phase === 'out' || (phase === 'loading' && atRest);
  const lay = passing ? null : high ? names.first : low ? names.rest : null;
  // A replay starts its descent hidden as well.
  const atOnce = hidden || (high && t === 0) || reducedMotion();
  wantName(lay && { view: high ? 'first' : 'rest', lay, atOnce });
}

const pose: CameraPose = { target: [0, 0, 0], azimuth: 0, elevation: 0, distance: 1 };

/** What the view keeps between frames. */
interface Memory {
  views: Views | null;
  /** Every point the paper passes through as it folds, once its solved motions are in. */
  reach: Float64Array | null;
}

/** The model's paper, as the views are fitted to it. */
interface Paper {
  model: Model;
  /** Every state at rest. */
  states: FramingPoints;
  finished: FramingPoints;
}

/** One frame of the view: the moment the clock shows, from the views for the picture's shape. */
function aim(
  m: Memory,
  { model, states, finished }: Paper,
  size: StageSize,
  take: TakePassage,
): CameraPose | null {
  const aspect = size.width / Math.max(1, size.height);
  const { phase, solved, model: shown } = landingState();
  // Left in a passage: the eye stays where it is until the scene is taken over.
  if (!shown && passageOf(model)) {
    wantName(null);
    return null;
  }
  // The paper's reach is read once the solved motions are in (they change it); nothing folds
  // before that.
  const key = `${Math.round(aspect * 100)}:${size.height}:${solved ? 1 : 0}`;
  if (m.views?.key !== key) {
    if (solved) m.reach ??= reachOf(model);
    const views = landingViews(
      states,
      finished,
      m.reach ?? states.points,
      eye.fov,
      aspect,
      size.height,
    );
    const sand = hasSandName(aspect);
    m.views = {
      key,
      ...views,
      names: {
        first: sand ? nameAtFirst(aspect) : null,
        rest: sand ? nameAtRest(views.end, eye.fov, aspect) : null,
      },
    };
  }
  const moment = landingMoment();
  landingPoseAt(m.views, moment, pose);
  // The clock has just begun the flourish: the crane rises as far as the glide leaves it room to.
  if (moment.phase === 'fold' && phase === 'flourish') {
    setFlourishHeight(flourishHeight(finished.points, pose, m.views.end, eye.fov));
  }
  // Come back to in a passage (Back or Escape on the way to a model): the eye glides home.
  const passing = shown !== null && take(model, model.steps.length) !== null;
  layName(m.views, moment, passing);
  return pose;
}

/**
 * The landing's view: drifts down from high over the garden to the slab, turns slowly while the
 * crane folds itself, eases to the end view through the flourish, and holds.
 */
export function LandingCamera({ model }: { model: Model }) {
  useLayoutEffect(() => {
    const paper = {
      model,
      states: allStates(model),
      finished: restPoints(model, model.steps.length),
    };
    const m: Memory = { views: null, reach: null };
    return showView(withPassage({ aim: ({ size }, take) => aim(m, paper, size, take) }));
  }, [model]);
  return null;
}
