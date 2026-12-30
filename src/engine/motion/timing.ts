// How long everything takes: each phase's duration, a step's phases laid out in time, and where a
// step can pause between them. Pure engine code.
import {
  FOLD_UNFOLD_BACK_FACTOR,
  FOLD_UNFOLD_HOLD_MS,
  HINGE_MAX_MS,
  HINGE_MIN_MS,
  HINGE_REACH_EXPONENT,
  HINGE_REF_MS,
  HINGE_REF_REACH,
  PAUSE_MS,
  PETAL_MS,
  ROTATE_BASE_MS,
  ROTATE_MS_PER_DEG,
  SNAP,
  SOLVED_MS,
  TURN_OVER_MS,
} from '../constants.ts';
import { facetOf, xfOf } from '../state.ts';
import type { Model, Phase } from '../types.ts';
import { prepareSpin, spinDegrees } from './global.ts';
import { guideNamed } from './guides.ts';
import { hingeReach } from './hinge.ts';
import { openDurationMs } from './shapes.ts';

/** One phase's duration in ms, before any foldUnfold factor. */
function baseDurationMs(phase: Phase, model: Pick<Model, 'facets' | 'creases'>): number {
  const { facets } = model;
  const tr = phase.transition;
  switch (tr.kind) {
    case 'none':
      return PAUSE_MS;
    case 'hinge':
    case 'hinges': {
      // Every flat fold turns by π; the time grows with the square root of the reach.
      const groups = tr.kind === 'hinge' ? [tr.group] : tr.groups;
      let reach = 0;
      for (const g of groups) reach = Math.max(reach, hingeReach(facets, phase.from, g));
      const ms = HINGE_REF_MS * (reach / HINGE_REF_REACH) ** HINGE_REACH_EXPONENT;
      return Math.round(Math.min(HINGE_MAX_MS, Math.max(HINGE_MIN_MS, ms)));
    }
    case 'global':
      return tr.motion === 'turnOver'
        ? TURN_OVER_MS
        : ROTATE_BASE_MS + ROTATE_MS_PER_DEG * spinDegrees(prepareSpin(tr.move));
    case 'open':
      return openDurationMs(tr);
    case 'guided':
      return guideNamed(tr.guide).durationMs;
    case 'solved':
      return movesPartOfPaper(phase, model) ? PETAL_MS : SOLVED_MS;
  }
}

/**
 * A collapse that moves only part of the paper (the petal fold, the slowest motion in a
 * model): some facet keeps its place, borders no crease the collapse changes and is not cut from
 * the root facet. A whole-sheet collapse (the preliminary and waterbomb bases) moves everything
 * but the root and the paper hinged to it.
 */
function movesPartOfPaper(phase: Phase, model: Pick<Model, 'facets' | 'creases'>): boolean {
  if (phase.op.kind !== 'collapse') return false;
  const root = phase.op.trace.root;
  const near = new Set<number>();
  for (const c of model.creases) {
    const a = phase.from.angle.get(c.id);
    const b = phase.to.angle.get(c.id);
    if (a === undefined || b === undefined || Math.abs(a - b) <= SNAP) continue;
    near.add(c.facets[0]);
    near.add(c.facets[1]);
  }
  return phase.from.leaves.some((id) => {
    if (near.has(id)) return false;
    for (let cur: number | null = id; cur !== null; cur = facetOf(model.facets, cur).parent) {
      if (cur === root) return false;
    }
    const a = xfOf(phase.from, id);
    const b = xfOf(phase.to, id);
    return (
      Math.abs(a.a - b.a) <= SNAP &&
      Math.abs(a.b - b.b) <= SNAP &&
      Math.abs(a.c - b.c) <= SNAP &&
      Math.abs(a.d - b.d) <= SNAP &&
      Math.abs(a.tx - b.tx) <= SNAP &&
      Math.abs(a.ty - b.ty) <= SNAP
    );
  });
}

/** A step's phases laid out in time: start and duration of each, and the end of the last. */
export interface StepTiming {
  start: Float64Array;
  dur: Float64Array;
  total: number;
}

/**
 * Lays a step's phases end to end: each starts `overlap × the earlier phase's duration`
 * before the earlier one ends; the unfold of a foldUnfold waits `FOLD_UNFOLD_HOLD_MS` and runs at
 * `FOLD_UNFOLD_BACK_FACTOR` of the fold's duration.
 */
export function stepTiming(
  phases: readonly Phase[],
  model: Pick<Model, 'facets' | 'creases'>,
): StepTiming {
  const n = phases.length;
  const start = new Float64Array(n);
  const dur = new Float64Array(n);
  let end = 0;
  phases.forEach((ph, i) => {
    const isUnfold = ph.op.kind === 'foldUnfold' && ph.op.part === 'unfold' && i > 0;
    dur[i] = isUnfold ? dur[i - 1]! * FOLD_UNFOLD_BACK_FACTOR : baseDurationMs(ph, model);
    if (i === 0) start[i] = 0;
    else if (isUnfold) start[i] = end + FOLD_UNFOLD_HOLD_MS;
    else start[i] = end - (ph.overlap ?? 0) * dur[i - 1]!;
    end = Math.max(end, start[i]! + dur[i]!);
  });
  return { start, dur, total: end };
}

const timings = new WeakMap<Model, StepTiming[]>();

/** Every step's timing, computed once per model. */
export function modelTiming(model: Model): StepTiming[] {
  let t = timings.get(model);
  if (!t) {
    t = model.steps.map((s) => stepTiming(s.phases, model));
    timings.set(model, t);
  }
  return t;
}

/** Forward duration of step `j` (0-based) in ms. */
export const stepDurationMs = (model: Model, j: number): number => modelTiming(model)[j]!.total;

/**
 * Where step `j` can pause between its phases ("Step through"): the fractions of the step,
 * in (0, 1], at which some phase has just ended and no other is part way. Each phase applies
 * e() to its own time, so the paper is at rest there. Always ends with 1; phases that overlap
 * play as one part.
 */
export function phaseStops(model: Model, j: number): number[] {
  const { start, dur, total } = modelTiming(model)[j]!;
  const stops: number[] = [];
  if (total <= 0) return [1];
  for (let i = 0; i < start.length; i++) {
    const end = start[i]! + dur[i]!;
    if (end >= total) continue;
    let busy = false;
    for (let q = 0; q < start.length && !busy; q++) {
      busy = start[q]! < end && end < start[q]! + dur[q]!;
    }
    if (!busy) stops.push(end / total);
  }
  return [...new Set(stops)].toSorted((a, b) => a - b).concat(1);
}
