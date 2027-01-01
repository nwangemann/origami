// The lab's path to the solver: the solved motion under the playhead, as
// the paper plays it. It comes from the baked file or, for a model no file fits, from a solve made
// in the page (`src/state/solved.ts`).
import { modelTiming } from '../engine/motion/timing.ts';
import { isPrepared } from '../engine/motion/coarse.ts';
import { readySolvedMotion, type SolvedMotion } from '../engine/motion/prepared.ts';
import type { Model, Phase } from '../engine/types.ts';
import { solveStatus } from '../state/solved.ts';

/** A solved phase under the playhead: 1-based step and phase, and the time through it. */
interface SolvedPhaseAt {
  phase: Phase;
  step: number;
  index: number;
  /** 0..1 through the phase. */
  t: number;
}

/** Where the playhead is inside a solved phase: its motion, its time and the frame position. */
export interface SolvedAt {
  phase: Phase;
  run: SolvedMotion;
  /** 0..1 through the phase. */
  t: number;
  /** 0..frameCount − 1, fractional. */
  frame: number;
}

function solvedPhaseAt(model: Model, p: number): SolvedPhaseAt | null {
  const n = model.steps.length;
  if (n === 0) return null;
  const q = Math.min(n, Math.max(0, p));
  const j = Math.min(n - 1, Math.floor(q));
  const f = q === n ? 1 : q - j;
  const timing = modelTiming(model)[j]!;
  const tau = f * timing.total;
  const phases = model.steps[j]!.phases;
  for (let i = 0; i < phases.length; i++) {
    const start = timing.start[i]!;
    const end = start + timing.dur[i]!;
    if (tau < start || tau > end) continue;
    const ph = phases[i]!;
    if (!isPrepared(ph.transition)) continue;
    return { phase: ph, step: j + 1, index: i + 1, t: (tau - start) / timing.dur[i]! };
  }
  return null;
}

/** The solved phase playing at `p` with its motion, or null (not solved, or not arrived yet). */
export function solvedAt(model: Model, p: number): SolvedAt | null {
  const at = solvedPhaseAt(model, p);
  if (!at) return null;
  const run = readySolvedMotion(model, at.phase);
  if (!run || run.frameCount === 0) return null;
  return { phase: at.phase, run, t: at.t, frame: at.t * (run.frameCount - 1) };
}

/**
 * Where the solved motion came from and what it cost the main thread: for the phase under the
 * playhead, else a count over the model's solved phases.
 */
export function solveSourceText(model: Model, p: number): string {
  const status = solveStatus(model);
  if (!status || status.phases.length === 0) return '—';
  const at = solvedPhaseAt(model, p);
  const e = at ? status.phases.find((s) => s.step === at.step && s.phase === at.index) : undefined;
  if (e) {
    if (!e.source) return `${e.step}.${e.phase} solving… · hash ${status.hash}`;
    return (
      `${e.step}.${e.phase} from ${e.source} · ${e.mainMs.toFixed(1)} ms on the main ` +
      `thread · hash ${status.hash}`
    );
  }
  const counts = new Map<string, number>();
  for (const s of status.phases) {
    const k = s.source ?? 'solving';
    counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  return `${[...counts].map(([k, n]) => `${n} ${k}`).join(', ')} · hash ${status.hash}`;
}
