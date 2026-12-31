// What the lab looks at: the step, phase and state a playhead value shows, the
// facets that move in a phase, and how fast the paper's corners move around p. Pure engine code.
import { det } from '../geom/iso.ts';
import type { FlatState, Model, Phase } from '../types.ts';
import { poseAt } from './pose.ts';
import type { PoseLayout } from './poseLayout.ts';
import { modelTiming } from './timing.ts';

export interface Focus {
  /** 0-based step shown. A resting integer p ≥ 1 shows the step that just finished. */
  step: number;
  /** The phase in progress, or the last one when the step is done. */
  phase: number;
  /** Progress through the step, 0..1. */
  f: number;
  /** The phase and the flat state nearer to the playhead (its `from` before half way, else `to`). */
  phaseRef: Phase;
  nearest: FlatState;
}

/** Writes the focus of `p` into `out` and returns it; null when the model has no steps. */
export function focusAt(model: Model, p: number, out: Focus | null = null): Focus | null {
  const n = model.steps.length;
  if (n === 0) return null;
  const q = Math.min(n, Math.max(0, p));
  const whole = Number.isInteger(q) && q >= 1;
  const step = whole ? q - 1 : Math.min(n - 1, Math.floor(q));
  const f = whole ? 1 : q - step;
  const timing = modelTiming(model)[step]!;
  const phases = model.steps[step]!.phases;
  const tau = f * timing.total;
  let phase = phases.length - 1;
  for (let i = 0; i < phases.length; i++) {
    if (tau < timing.start[i]! + timing.dur[i]!) {
      phase = i;
      break;
    }
  }
  const ref = phases[phase]!;
  const half = timing.start[phase]! + timing.dur[phase]! / 2;
  const r = out ?? ({} as Focus);
  r.step = step;
  r.phase = phase;
  r.f = f;
  r.phaseRef = ref;
  r.nearest = tau >= half ? ref.to : ref.from;
  return r;
}

const SAME = 1e-9;
const moving = new WeakMap<Phase, ReadonlySet<number>>();

/** Facets whose place differs between a phase's `from` and `to` (what the folder moves). */
export function movingFacets(phase: Phase): ReadonlySet<number> {
  let set = moving.get(phase);
  if (!set) {
    const ids = new Set<number>();
    for (const id of phase.from.leaves) {
      const a = phase.from.xf.get(id);
      const b = phase.to.xf.get(id);
      if (!a || !b) continue;
      if (
        Math.abs(a.a - b.a) > SAME ||
        Math.abs(a.b - b.b) > SAME ||
        Math.abs(a.c - b.c) > SAME ||
        Math.abs(a.d - b.d) > SAME ||
        Math.abs(a.tx - b.tx) > SAME ||
        Math.abs(a.ty - b.ty) > SAME ||
        Math.sign(det(a)) !== Math.sign(det(b))
      ) {
        ids.add(id);
      }
    }
    moving.set(phase, ids);
    set = ids;
  }
  return set;
}

const stepMoving = new WeakMap<Model, ReadonlySet<number>[]>();

/** Facets that move in any phase of step `j` (0-based): the x-ray's moving set. */
export function stepMovers(model: Model, j: number): ReadonlySet<number> {
  let all = stepMoving.get(model);
  if (!all) {
    all = [];
    stepMoving.set(model, all);
  }
  let set = all[j];
  if (!set) {
    const ids = new Set<number>();
    for (const ph of model.steps[j]?.phases ?? []) for (const id of movingFacets(ph)) ids.add(id);
    all[j] = ids;
    set = ids;
  }
  return set;
}

export interface Corners {
  layout: PoseLayout;
  a: Float32Array;
  b: Float32Array;
}

const corners = new WeakMap<Model, Corners>();

/** A pose layout of just the facets' corners, in paper units (sheet = 1, no base height). */
export function cornersOf(model: Model): Corners {
  let c = corners.get(model);
  if (!c) {
    const vertexStart = new Int32Array(model.finalLeaves.length);
    const vertexCount = new Int32Array(model.finalLeaves.length);
    const uv: number[] = [];
    model.finalLeaves.forEach((id, i) => {
      const poly = model.facets[id]!.poly;
      vertexStart[i] = uv.length / 2;
      vertexCount[i] = poly.length;
      for (const q of poly) uv.push(q[0], q[1]);
    });
    const layout: PoseLayout = {
      facets: model.finalLeaves,
      vertexStart,
      vertexCount,
      paper: Float64Array.from(uv),
      sheetMeters: 1,
      baseMeters: 0,
    };
    const size = (uv.length / 2) * 3;
    c = { layout, a: new Float32Array(size), b: new Float32Array(size) };
    corners.set(model, c);
  }
  return c;
}

/** Window the speed is measured over: one 60 Hz frame, seconds. */
const FRAME_S = 1 / 60;

/**
 * The fastest facet corner at playhead `p`, in paper units per second at playback speed 1: the
 * pose one frame apart (centered on p), so a resting boundary reads 0 when the motion starts and
 * stops cleanly.
 */
export function maxVertexSpeed(model: Model, p: number): number {
  const n = model.steps.length;
  if (n === 0) return 0;
  const focus = focusAt(model, p);
  if (!focus) return 0;
  const total = modelTiming(model)[focus.step]!.total / 1000;
  if (total <= 0) return 0;
  const half = FRAME_S / total / 2;
  const lo = Math.max(0, p - half);
  const hi = Math.min(n, p + half);
  if (hi <= lo) return 0;
  const c = cornersOf(model);
  poseAt(model, lo, c.layout, c.a);
  poseAt(model, hi, c.layout, c.b);
  let best = 0;
  for (let k = 0; k < c.a.length; k += 3) {
    best = Math.max(
      best,
      Math.hypot(c.b[k]! - c.a[k]!, c.b[k + 1]! - c.a[k + 1]!, c.b[k + 2]! - c.a[k + 2]!),
    );
  }
  return best / ((hi - lo) * total);
}
