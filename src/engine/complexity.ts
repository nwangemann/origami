// Step complexity: a score from the step's phases and a band that decides which
// helpers show. Pure: no React, three or DOM.

import {
  COMPLEXITY_CARE,
  COMPLEXITY_GUIDE,
  COMPLEXITY_HIDDEN,
  COMPLEXITY_HINGE,
  COMPLEXITY_LAYER,
  COMPLEXITY_LAYERS_FREE,
  COMPLEXITY_MULTI,
  COMPLEXITY_ROUND,
  COMPLEXITY_SOLVED,
  COMPLEXITY_TURN,
  COMPLEXITY_WORDS,
  COMPLEXITY_WORDS_FREE,
} from './complexityConstants.ts';
import { overlaps } from './geom/poly.ts';
import { movingFacets } from './motion/focus.ts';
import { facetLevels, planePoly, rankOf } from './state.ts';
import type { Facet, FlatState, HelperFlags, Model, Phase, Step } from './types.ts';

export type Band = 'calm' | 'care' | 'guide';

/** The score's terms, for the lab and for tuning. */
export interface Complexity {
  score: number;
  band: Band;
  hinge: number;
  solved: number;
  hidden: boolean;
  layers: number;
  turn: boolean;
  wordy: boolean;
  multi: boolean;
}

const wordCount = (text: string): number => text.trim().split(/\s+/).filter(Boolean).length;

export function bandOf(score: number): Band {
  return score >= COMPLEXITY_GUIDE ? 'guide' : score >= COMPLEXITY_CARE ? 'care' : 'calm';
}

interface Region {
  hidden: boolean;
  layers: number;
}

/**
 * At a phase's start: does a moving facet lie under a facet that stays (higher rank, overlapping)?
 * And how many layers stack at the moving region (the deepest stack of any facet that overlaps a
 * moving facet, itself included)?
 */
function regionOf(facets: readonly Facet[], phase: Phase, moving: ReadonlySet<number>): Region {
  const state: FlatState = phase.from;
  if (moving.size === 0) return { hidden: false, layers: 0 };
  const levels = facetLevels(facets, state);
  const poly = new Map(state.leaves.map((id) => [id, planePoly(facets, state, id)]));
  let hidden = false;
  let layers = 0;
  for (const m of moving) {
    const pm = poly.get(m)!;
    layers = Math.max(layers, (levels.get(m) ?? 0) + 1);
    for (const g of state.leaves) {
      if (g === m || !overlaps(pm, poly.get(g)!)) continue;
      layers = Math.max(layers, (levels.get(g) ?? 0) + 1);
      if (!moving.has(g) && rankOf(state, g) > rankOf(state, m)) hidden = true;
    }
  }
  return { hidden, layers };
}

/** The score of step `index` (0-based) of `model`. */
export function stepComplexity(model: Model, index: number): Complexity {
  const step: Step = model.steps[index]!;
  let hinge = 0;
  let solved = 0;
  let hidden = false;
  let layers = 0;
  let turn = false;
  for (const ph of step.phases) {
    const k = ph.transition.kind;
    if (k === 'hinge' || k === 'hinges' || k === 'open') hinge++;
    else if (k === 'guided' || k === 'solved') solved++;
    if (ph.op.kind === 'turnOver' || ph.op.kind === 'rotate') turn = true;
    const r = regionOf(model.facets, ph, movingFacets(ph));
    hidden ||= r.hidden;
    layers = Math.max(layers, r.layers);
  }
  const wordy = wordCount(step.text) > COMPLEXITY_WORDS_FREE;
  const multi = step.phases.length > 1;
  const raw =
    hinge * COMPLEXITY_HINGE +
    solved * COMPLEXITY_SOLVED +
    (hidden ? COMPLEXITY_HIDDEN : 0) +
    Math.max(0, layers - COMPLEXITY_LAYERS_FREE) * COMPLEXITY_LAYER +
    (turn ? COMPLEXITY_TURN : 0) +
    (wordy ? COMPLEXITY_WORDS : 0) +
    (multi ? COMPLEXITY_MULTI : 0);
  const score = Math.round(raw / COMPLEXITY_ROUND) * COMPLEXITY_ROUND;
  return { score, band: bandOf(score), hinge, solved, hidden, layers, turn, wordy, multi };
}

/** The helper flags of a step: its band's set, then the script's overrides. */
export function stepHelpers(step: Step, band: Band): HelperFlags {
  const care = band !== 'calm';
  const guide = band === 'guide';
  return {
    watchSlowly: care,
    tip: care,
    xray: guide,
    altAngle: guide,
    stepThrough: guide,
    loop: guide,
    ...step.helpers,
  };
}

const helperCache = new WeakMap<Model, readonly HelperFlags[]>();

/** Every step's helper flags (its band's set plus the script's overrides), computed once per model. */
export function modelHelpers(model: Model): readonly HelperFlags[] {
  let h = helperCache.get(model);
  if (!h) {
    h = model.steps.map((s, j) => stepHelpers(s, stepComplexity(model, j).band));
    helperCache.set(model, h);
  }
  return h;
}
