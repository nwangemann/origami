// The paper's pose at any playhead value: `poseAt(model, p, …)`
// writes the world position of every render vertex (and of any line points) for p = step index
// plus progress. Everything a phase needs is prepared once per model and layout; a call only
// reads typed arrays and allocates nothing.
import { LEVEL_BLEND_START, OPEN_REST_SAMPLES, OPEN_STACK_END, ROLL_WIDTH } from '../constants.ts';
import { LEVEL_PASS_START } from '../hingeConstants.ts';
import { facetOf, stateBounds } from '../state.ts';
import type { FlatState, Model, Phase } from '../types.ts';
import { smootherstep, smoothstep } from './ease.ts';
import { prepareSpin, prepareTurn, spinBy, turnRise, turnSpin, type SpinRig } from './global.ts';
import {
  mountainLift,
  prepareHinge,
  rollPoint,
  rollReach,
  setRoll,
  stillPasses,
  turnAbout,
  type HingeRig,
  type HingeRoll,
} from './hinge.ts';
import { levelsOf } from './levels.ts';
import {
  flatX,
  flatY,
  stateRig,
  type PoseLayout,
  type PoseLines,
  type StateRig,
} from './poseLayout.ts';
import { openMotion, type OpenMotion } from './shapes.ts';
import {
  moveSolved,
  poseSolved,
  solvedPoint,
  solvedRest,
  solvedRig,
  solvedTable,
  type SolvedRig,
  type SolvedTable,
} from './solvedPlayer.ts';
import {
  levelShift,
  openAxis,
  openHeights,
  openStacking,
  rollFrom,
  rollTo,
  stackOrder,
  turnedShift,
  type OpenStacking,
} from './stacking.ts';
import { modelTiming } from './timing.ts';

/** What a pose call found, reused between calls (read it before the next call). */
export interface PoseInfo {
  /** The step playing (0-based), or the step that ends at a resting integer p. */
  step: number;
  /** Progress through that step, 0..1. */
  f: number;
  /** True when no phase is moving: the paper lies flat in `from` (= `to`). */
  rest: boolean;
  /** The state the current motion starts from and the one it ends in. */
  from: FlatState;
  to: FlatState;
  /** Per slot: +1 or −1 when the facet lies flat facing up or down, 0 while it turns or bends. */
  facing: Int8Array;
  /**
   * Per slot: 1 when the facet is turning but stays a rigid plane (no vertex is rolled), so its
   * world normal in `normal` is exact and the mesh needs no per-triangle normals for it.
   */
  rigid: Uint8Array;
  /** Per slot: world normal (x, y, z) of a rigid turning facet. */
  normal: Float32Array;
  /**
   * Per slot: the facet's place among layers that touch at this moment, along its own front (0
   * where none do). Touching layers have no order in the positions, so the renderer needs it to
   * draw the nearest one in front.
   */
  order: Float32Array;
}

// --- The rig: everything prepared per model and layout -----------------------------------------

type PhaseKind = 'none' | 'hinge' | 'turn' | 'spin' | 'solved' | 'open';

interface PhaseRig {
  kind: PhaseKind;
  start: number;
  dur: number;
  from: StateRig;
  to: StateRig;
  /** Per slot: the hinge it turns with, or −1 when it stays (hinge and turn). */
  group: Int16Array;
  /** Per slot: the nearest any vertex lies to its hinge's crease, paper units (hinge). */
  minDist: Float64Array;
  /** Per slot: its layer's distance from the roll's curve at the start and the end (hinge). */
  offFrom: Float64Array;
  offTo: Float64Array;
  /** The axis of each hinge group, or of the rigid turn-over. */
  hinges: HingeRig[];
  /** Each hinge group's turn; empty for the turn-over. */
  rolls: HingeRoll[];
  /** Lift (mountain) or rise (turn-over) amplitude, paper units. */
  lift: number;
  /** When the paper that stays starts to move to its new level, a share of the phase. */
  blendStart: number;
  /** The most any hinge group's still paper rises over the phase, paper units (0 when it sinks). */
  settle: number;
  spin: SpinRig | null;
  solved: SolvedRig | null;
  /** An `open` shape: each hinge's full angle (radians), and the whole model's turn, if any. */
  open: {
    motion: OpenMotion;
    /** Every body's transform at the frame's progress (`OpenMotion.at`). */
    xf: Float64Array;
    /** Per slot: its body. */
    slotBody: Int16Array;
    /** With a mouth, whose facets bend: per slot its leaf, for the body of each point. */
    slotLeaf: Int32Array;
    /** With a mouth: how far its walls have closed on each other at the moment. */
    sealed: number;
    /** How far a layer that moves whole goes for each unit of its height at the moment. */
    spread: number;
    /** How far the paper rises to rest on the slab, at `OPEN_REST_SAMPLES` + 1 even steps of e. */
    rest: Float64Array;
    /** Where each layer and each hinge's axis is stacked (`stacking.ts`). */
    stack: OpenStacking;
  } | null;
  /** The phase ends in a shape: the paper rests on its last moment, not on a flat state. */
  rests: boolean;
  /**
   * It starts from a shape too: it plays from its first moment on, or, a pause, holds the last
   * moment of the shape before it.
   */
  shaped: boolean;
  held: boolean;
}

interface StepRig {
  phases: PhaseRig[];
  total: number;
}

/** Per active phase per frame: t, e, θ, a spare, s, lift, cos θ, sin θ, spin cos and sin. */
const FRAME_STRIDE = 10;

interface Rig {
  model: Model;
  layout: PoseLayout;
  steps: StepRig[];
  /** The resting rig of `model.states[k]`. */
  rest: StateRig[];
  // Per-frame scratch.
  base: StateRig;
  active: PhaseRig[];
  activeCount: number;
  frame: Float64Array;
  pt: Float64Array;
  /** Scratch point for carrying a normal through the active phases. */
  nt: Float64Array;
  info: PoseInfo;
  /** The tables of the solved phase last played (`solvedTable`), until another phase plays. */
  table: SolvedTable | null;
}

function phaseRig(
  model: Model,
  layout: PoseLayout,
  phase: Phase,
  start: number,
  dur: number,
  rigOf: (s: FlatState) => StateRig,
): PhaseRig {
  const n = layout.facets.length;
  const slot = new Map(layout.facets.map((id, i) => [id, i]));
  const from = rigOf(phase.from);
  const to = rigOf(phase.to);
  const group = new Int16Array(n).fill(-1);
  const out: PhaseRig = {
    kind: 'none',
    start,
    dur,
    from,
    to,
    group,
    minDist: new Float64Array(n),
    offFrom: new Float64Array(n),
    offTo: new Float64Array(n),
    hinges: [],
    rolls: [],
    lift: 0,
    blendStart: LEVEL_BLEND_START,
    settle: 0,
    spin: null,
    solved: null,
    open: null,
    rests: phase.to.shape !== undefined,
    shaped: phase.from.shape !== undefined,
    held: false,
  };
  const [x0, y0, x1, y1] = stateBounds(model.facets, phase.from);
  const extent = Math.max(x1 - x0, y1 - y0);
  const levels = levelsOf(model, phase.from);
  const levelsTo = levelsOf(model, phase.to);
  const tr = phase.transition;
  switch (tr.kind) {
    case 'none':
      return out;
    case 'hinge':
    case 'hinges': {
      const groups = tr.kind === 'hinge' ? [tr.group] : tr.groups;
      out.kind = 'hinge';
      groups.forEach((g, gi) => {
        const roll = prepareHinge(model, phase.from, levels, levelsTo, g);
        const h = roll.hinge;
        out.rolls.push(roll);
        out.hinges.push(h);
        out.lift = Math.max(out.lift, mountainLift(h, extent));
        out.settle = Math.max(out.settle, roll.shift);
        if (g.mv === 'valley' && stillPasses(model, phase.from, phase.to, levels, levelsTo, g))
          out.blendStart = LEVEL_PASS_START;
        for (const id of g.moving) group[slot.get(id)!] = gi;
      });
      for (let i = 0; i < n; i++) {
        if (group[i]! < 0) continue;
        const h = out.hinges[group[i]!]!;
        let nearest = Infinity;
        const v1 = layout.vertexStart[i]! + layout.vertexCount[i]!;
        for (let v = layout.vertexStart[i]!; v < v1; v++) {
          const u = layout.paper[v * 2]!;
          const w = layout.paper[v * 2 + 1]!;
          const d = Math.abs(
            (flatX(from, i, u, w) - h.px) * h.nx + (flatY(from, i, u, w) - h.py) * h.ny,
          );
          nearest = Math.min(nearest, d);
        }
        out.minDist[i] = nearest;
        const roll = out.rolls[group[i]!]!;
        out.offFrom[i] = rollFrom(roll, from.h[i]!);
        out.offTo[i] = rollTo(roll, to.h[i]!);
      }
      return out;
    }
    case 'global':
      if (tr.motion === 'turnOver') {
        const turn = prepareTurn(model.facets, phase.from, levels, tr.move);
        out.kind = 'turn';
        out.hinges.push(turn.hinge);
        out.lift = turn.rise;
        group.fill(0);
      } else {
        out.kind = 'spin';
        out.spin = prepareSpin(tr.move);
      }
      return out;
    case 'open': {
      // A rigid shape: every body turns as `openMotion` says, on ideal paper; each layer
      // keeps its height along its body's turned normal, measured from the hinge's axis.
      out.kind = 'open';
      const motion = openMotion(phase)!;
      const leafOf = (id: number): number => {
        let cur: number | null = id;
        while (cur !== null && !motion.body.has(cur)) cur = facetOf(model.facets, cur).parent;
        return cur ?? id;
      };
      const slotBody = new Int16Array(n);
      layout.facets.forEach((id, i) => (slotBody[i] = motion.body.get(leafOf(id)) ?? 0));
      const slotLeaf = Int32Array.from(layout.facets, leafOf);
      out.open = {
        motion,
        xf: new Float64Array(motion.bodies * 12),
        slotBody,
        slotLeaf,
        sealed: 0,
        spread: 1,
        rest: new Float64Array(OPEN_REST_SAMPLES + 1),
        stack: openStacking(model, phase, motion, levels, slotLeaf),
      };
      const given = givenRests.get(phase);
      if (given && fitsLayout(given, layout)) out.open.rest.set(given.rest);
      else fillOpenRest(out, layout);
      return out;
    }
    case 'guided':
    case 'solved':
      out.kind = 'solved';
      out.solved = solvedRig(model, layout, phase, from, to);
      return out;
  }
}

/**
 * An `open` phase's rest table as a bake read it (`fillOpenRest`), with the mesh it was read on:
 * the table is the lowest point over that mesh's own vertices, at that mesh's size.
 */
export interface OpenRest {
  /** Vertices of each facet of the mesh, in mesh order. */
  counts: ArrayLike<number>;
  sheetMeters: number;
  baseMeters: number;
  /** `OPEN_REST_SAMPLES` + 1 rises, meters. */
  rest: ArrayLike<number>;
}

const givenRests = new WeakMap<Phase, OpenRest>();

/**
 * Hands an `open` phase its rest table, so that the first pose of its model need not work it out
 * (a tenth of a second and more on a phone). It is used by a rig built afterwards on the mesh it
 * was read on; any other rig fills its own table.
 */
export function setOpenRest(phase: Phase, given: OpenRest): void {
  givenRests.set(phase, given);
}

function fitsLayout(given: OpenRest, layout: PoseLayout): boolean {
  if (given.rest.length !== OPEN_REST_SAMPLES + 1) return false;
  if (given.sheetMeters !== layout.sheetMeters || given.baseMeters !== layout.baseMeters) {
    return false;
  }
  if (given.counts.length !== layout.vertexCount.length) return false;
  for (let i = 0; i < given.counts.length; i++) {
    if (given.counts[i] !== layout.vertexCount[i]) return false;
  }
  return true;
}

/** Every `open` phase's rest table on this mesh, by 0-based step and phase, as a bake stores it. */
export function openRestTables(
  model: Model,
  layout: PoseLayout,
): { step: number; phase: number; rest: number[] }[] {
  const rig = rigFor(model, layout);
  return rig.steps.flatMap((s, j) =>
    s.phases.flatMap((ph, i) =>
      ph.open && !ph.held ? [{ step: j, phase: i, rest: [...ph.open.rest] }] : [],
    ),
  );
}

function buildRig(model: Model, layout: PoseLayout): Rig {
  const states = new Map<FlatState, StateRig>();
  const rigOf = (s: FlatState): StateRig => {
    let r = states.get(s);
    if (!r) {
      r = stateRig(model, layout, s);
      states.set(s, r);
    }
    return r;
  };
  const timing = modelTiming(model);
  let shape: PhaseRig | null = null;
  const steps = model.steps.map((step, j) => {
    const t = timing[j]!;
    return {
      phases: step.phases.map((ph, i) => {
        const made = phaseRig(model, layout, ph, t.start[i]!, t.dur[i]!, rigOf);
        // A pause on a shape is that shape's last moment, held.
        if (made.kind === 'none' && made.shaped && shape)
          return { ...shape, start: made.start, dur: made.dur, shaped: true, held: true };
        if (made.kind === 'open') shape = made;
        return made;
      }),
      total: t.total,
    };
  });
  const rest = model.states.map(rigOf);
  const maxPhases = Math.max(1, ...steps.map((s) => s.phases.length));
  const first = rest[0]!;
  return {
    model,
    layout,
    steps,
    rest,
    base: first,
    active: Array.from({ length: maxPhases }, () => steps[0]?.phases[0] as PhaseRig),
    activeCount: 0,
    frame: new Float64Array(maxPhases * FRAME_STRIDE),
    pt: new Float64Array(6),
    info: {
      step: 0,
      f: 0,
      rest: true,
      from: first.state,
      to: first.state,
      facing: new Int8Array(layout.facets.length),
      rigid: new Uint8Array(layout.facets.length),
      normal: new Float32Array(layout.facets.length * 3),
      order: new Float32Array(layout.facets.length),
    },
    nt: new Float64Array(6),
    table: null,
  };
}

/**
 * Rigs by the paper coordinates they pose. Copies of one mesh share those, so a page that shows a
 * model again, on another copy, has its rig at once. Every call chooses its moment afresh and
 * writes to the arrays it is given, so copies may be posed in turn; the `PoseInfo` a call returns
 * is the rig's own and holds until the next call.
 */
const rigs = new WeakMap<Float64Array, Rig>();

function rigFor(model: Model, layout: PoseLayout): Rig {
  let r = rigs.get(layout.paper);
  if (!r || r.model !== model) {
    const { facets, vertexStart, vertexCount, paper, sheetMeters, baseMeters } = layout;
    // Only what a rig reads: it outlives the copy it was first asked for.
    r = buildRig(model, { facets, vertexStart, vertexCount, paper, sheetMeters, baseMeters });
    rigs.set(paper, r);
  }
  return r;
}

// --- Per frame ---------------------------------------------------------------------------------

/**
 * Chooses the base state and the active phases for step `j` at progress `f`, and fills each
 * active phase's per-frame numbers. Phases that have ended are folded into the base; a phase
 * waiting to start (a foldUnfold hold) leaves the paper resting on its `from`.
 */
function selectFrame(rig: Rig, j: number, f: number): void {
  const step = rig.steps[j]!;
  const tau = f * step.total;
  rig.activeCount = 0;
  let base: StateRig | null = null;
  let last: StateRig = step.phases[0]!.from;
  for (const [k, ph] of step.phases.entries()) {
    const end = ph.start + ph.dur;
    last = ph.to;
    // A shape's end is not a flat pose: the paper rests on the phase's last frame, so the last
    // phase stays active at t = 1 instead of folding into the base.
    // Before the next shape of the step begins, the paper rests on this one.
    const next = step.phases[k + 1];
    const resting = ph.rests && (!next || (next.shaped && tau <= next.start));
    if (tau >= end && !resting) continue;
    base ??= ph.from;
    if (tau <= ph.start && !(ph.shaped && k === 0)) continue;
    const t = ph.held ? 1 : Math.min(1, Math.max(0, (tau - ph.start) / ph.dur));
    const e = smootherstep(t);
    // The lift follows sin(π·e), not sin(π·t), so it starts and ends at rest.
    const arc = Math.sin(Math.PI * e);
    // A turn-over turns inside a narrower window than its rise (lift, turn, set down).
    const turn = ph.kind === 'turn';
    const theta = Math.PI * (turn ? turnSpin(t) : e);
    const o = rig.activeCount * FRAME_STRIDE;
    const fr = rig.frame;
    fr[o] = t;
    fr[o + 1] = e;
    fr[o + 2] = theta;
    for (const roll of ph.rolls) setRoll(roll, theta);
    fr[o + 4] = smoothstep(ph.blendStart, 1, t);
    // A motion that eases its own parts (a mouth's: stand, open) runs on plain time.
    const run = ph.open?.motion.ownClock ? t : e;
    fr[o + 5] = ph.open ? openRest(ph, run) : ph.lift * (turn ? turnRise(t) : arc);
    // The moving stack takes its landing order with cos θ, before the still paper has risen to make
    // room under it: the whole model rises by what is missing, so no layer dips under the slab.
    // A rolled flap also hangs deeper past upright than a flat one, which the lift allows for.
    if (ph.kind === 'hinge' && ph.lift > 0) {
      let reach = -Infinity;
      for (const roll of ph.rolls)
        if (roll.hinge.sign < 0) reach = Math.max(reach, rollReach(roll));
      fr[o + 5]! += reach;
    }
    if (ph.settle > 0) fr[o + 5]! += ph.settle * ((1 - Math.cos(theta)) / 2 - fr[o + 4]!);
    if (ph.open) turnOpen(ph, openTurn(ph, run));
    fr[o + 6] = Math.cos(theta);
    fr[o + 7] = Math.sin(theta);
    const spinAngle = ph.spin ? ph.spin.angle * e : 0;
    fr[o + 8] = Math.cos(spinAngle);
    fr[o + 9] = Math.sin(spinAngle);
    if (ph.solved) {
      moveSolved(ph.solved, t);
      fr[o + 5] = solvedRest(ph.solved.rest, t);
    }
    rig.active[rig.activeCount++] = ph;
  }
  rig.base = base ?? last;
  const info = rig.info;
  info.step = j;
  info.f = f;
  const only = rig.active[0]!;
  info.rest =
    rig.activeCount === 0 ||
    (tau >= Math.min(step.total, only.start + only.dur) && only.rests) ||
    (only.shaped && (only.held || tau <= only.start));
  info.from = rig.base.state;
  info.to = rig.activeCount > 0 ? rig.active[rig.activeCount - 1]!.to.state : rig.base.state;
}

/** Poses one paper point into `rig.pt` = [x, y, z, nx, ny, nz] (plane space, paper units). */
function posePoint(rig: Rig, slot: number, u: number, v: number): void {
  const pt = rig.pt;
  const base = rig.base;
  pt[0] = flatX(base, slot, u, v);
  pt[1] = flatY(base, slot, u, v);
  pt[2] = base.h[slot]!;
  pt[3] = 0;
  pt[4] = 0;
  pt[5] = base.sign[slot]!;
  const fr = rig.frame;
  for (let k = 0; k < rig.activeCount; k++) {
    const ph = rig.active[k]!;
    const o = k * FRAME_STRIDE;
    const s = fr[o + 4]!;
    const hf = ph.from.h[slot]!;
    const ht = ph.to.h[slot]!;
    switch (ph.kind) {
      case 'hinge': {
        const g = ph.group[slot]!;
        if (g < 0) {
          pt[2] = pt[2]! + levelShift(s, hf, ht);
          break;
        }
        const roll = ph.rolls[g]!;
        const h = roll.hinge;
        const a =
          (flatX(ph.from, slot, u, v) - h.px) * h.nx + (flatY(ph.from, slot, u, v) - h.py) * h.ny;
        rollPoint(pt, roll, a, ph.offFrom[slot]!, ph.offTo[slot]!);
        pt[2] = pt[2]! + s * roll.shift;
        break;
      }
      case 'turn': {
        const h = ph.hinges[0]!;
        turnAbout(pt, h, fr[o + 6]!, h.sign * fr[o + 7]!);
        pt[2] = pt[2]! + turnedShift(s, h.h0, hf, ht);
        break;
      }
      case 'spin':
        spinBy(pt, ph.spin!, fr[o + 1]!, fr[o + 8]!, fr[o + 9]!);
        pt[2] = pt[2]! + levelShift(s, hf, ht);
        break;
      case 'open':
        openPoint(pt, ph, slot, fr[o + 1]!);
        break;
      case 'solved':
        solvedPoint(pt, ph.solved!, slot, u, v);
        break;
      case 'none':
        pt[2] = pt[2]! + levelShift(s, hf, ht);
        break;
    }
    pt[2] = pt[2]! + fr[o + 5]!;
  }
}

/** Scratch for `openPoint`: its layer's height and its axis's (`openHeights`). */
const HEIGHTS = new Float64Array(2);

/**
 * An `open` shape's point at eased progress `e`: its flap turns about its hinge by e of the
 * flap's angle, then the whole model turns about the shape's turn line by e of the turn.
 */
function openPoint(pt: Float64Array, ph: PhaseRig, slot: number, e: number): void {
  const op = ph.open!;
  // Where the leaves bend, the strip this point lies in is its body (on a bend, either side's).
  const b = op.motion.bends ? op.motion.bodyAt(op.slotLeaf[slot]!, pt) : op.slotBody[slot]!;
  openHeights(op.stack, slot, b, ph.from.h[slot]!, e, op.sealed, op.spread, HEIGHTS);
  const h = HEIGHTS[0]!;
  const a = HEIGHTS[1]!;
  const x = op.xf;
  const o = b * 12;
  const px = pt[0]!;
  const py = pt[1]!;
  // On ideal paper, then lifted along the body's own normal from its hinge's axis, and along the
  // root's normal to that axis (a turn about an axis at height a, applied on ideal paper).
  const up = h - a;
  const carrier = op.motion.parent[b]!;
  if (carrier === 0) {
    pt[0] = x[o]! * px + x[o + 1]! * py + x[o + 9]! + up * x[o + 2]! + a * x[2]!;
    pt[1] = x[o + 3]! * px + x[o + 4]! * py + x[o + 10]! + up * x[o + 5]! + a * x[5]!;
    pt[2] = x[o + 6]! * px + x[o + 7]! * py + x[o + 11]! + up * x[o + 8]! + a * x[8]!;
  } else {
    // A flap hinged on a flap: each body that carries it adds the step from its own axis to the
    // axis of the body it carries, along its own normal, down to the root's part.
    let qx = x[o]! * px + x[o + 1]! * py + x[o + 9]! + up * x[o + 2]!;
    let qy = x[o + 3]! * px + x[o + 4]! * py + x[o + 10]! + up * x[o + 5]!;
    let qz = x[o + 6]! * px + x[o + 7]! * py + x[o + 11]! + up * x[o + 8]!;
    let axis = a;
    for (let k = carrier; ; k = op.motion.parent[k]!) {
      const own = k === 0 ? 0 : openAxis(op.stack, k, e);
      const step = axis - own;
      qx += step * x[k * 12 + 2]!;
      qy += step * x[k * 12 + 5]!;
      qz += step * x[k * 12 + 8]!;
      if (k === 0) break;
      axis = own;
    }
    pt[0] = qx;
    pt[1] = qy;
    pt[2] = qz;
  }
  const sg = ph.from.sign[slot]!;
  pt[3] = sg * x[o + 2]!;
  pt[4] = sg * x[o + 5]!;
  pt[5] = sg * x[o + 8]!;
}

/**
 * How far an `open` shape rises so that its lowest point rests on the slab: a person holds
 * the model and the slab carries whatever hangs lowest, as the paper turns. At each of
 * `OPEN_REST_SAMPLES` + 1 even steps of the eased progress, the lowest render point's depth below
 * the slab (0 when nothing is below). A vertical shift moves the whole paper rigidly.
 */
function fillOpenRest(ph: PhaseRig, layout: PoseLayout): void {
  const pt = new Float64Array(6);
  const rest = ph.open!.rest;
  for (let k = 0; k <= OPEN_REST_SAMPLES; k++) {
    const e = k / OPEN_REST_SAMPLES;
    turnOpen(ph, openTurn(ph, e));
    let low = 0;
    for (let slot = 0; slot < layout.facets.length; slot++) {
      const v1 = layout.vertexStart[slot]! + layout.vertexCount[slot]!;
      for (let v = layout.vertexStart[slot]!; v < v1; v++) {
        const u = layout.paper[v * 2]!;
        const w = layout.paper[v * 2 + 1]!;
        pt[0] = flatX(ph.from, slot, u, w);
        pt[1] = flatY(ph.from, slot, u, w);
        pt[2] = ph.from.h[slot]!;
        openPoint(pt, ph, slot, e);
        low = Math.min(low, pt[2]!);
      }
    }
    rest[k] = -low;
  }
}

/**
 * How far an `open` shape's bodies have turned at eased progress e: not at all while the layers
 * settle into their parts' stacks (`OPEN_STACK_END`), then eased from rest to rest, so no layer
 * turns past another while the heights still change. Layers that move whole keep their stacks, and
 * the walls of a chain or a box carry theirs up with them, so nothing waits for them (and a mouth's
 * motion eases itself).
 */
const openTurn = (ph: PhaseRig, e: number): number =>
  ph.open!.motion.whole || ph.open!.motion.lands || ph.open!.motion.pivots
    ? e
    : smootherstep(Math.min(1, Math.max(0, (e - OPEN_STACK_END) / (1 - OPEN_STACK_END))));

/** Brings an `open` shape's bodies to progress e of their motion. */
function turnOpen(ph: PhaseRig, e: number): void {
  const op = ph.open!;
  op.motion.at(e, op.xf);
  op.sealed = op.motion.opened(e);
  op.spread = op.motion.spread(e);
}

/** The rise of an `open` shape at eased progress e, between its samples. */
function openRest(ph: PhaseRig, e: number): number {
  const rest = ph.open!.rest;
  const x = Math.min(1, Math.max(0, e)) * OPEN_REST_SAMPLES;
  const k = Math.min(OPEN_REST_SAMPLES - 1, Math.floor(x));
  return rest[k]! + (x - k) * (rest[k + 1]! - rest[k]!);
}

/** Per slot: does any active phase turn or bend it? Which turning ones stay rigid planes? */
function fillFacing(rig: Rig): void {
  const info = rig.info;
  const facing = info.facing;
  const rigid = info.rigid;
  facing.set(rig.base.sign);
  rigid.fill(0);
  info.order.fill(0);
  for (let k = 0; k < rig.activeCount; k++) {
    const ph = rig.active[k]!;
    const order = ph.kind === 'solved' ? stackOrder(ph.solved!.rule) : null;
    if (order) info.order.set(order);
    if (ph.kind === 'solved' || ph.kind === 'open') facing.fill(0);
    else if (ph.kind === 'hinge' || ph.kind === 'turn') {
      for (let i = 0; i < facing.length; i++) if (ph.group[i]! >= 0) facing[i] = 0;
    }
  }
  // A turning slot is rigid when every active phase either leaves it or turns it as a plane: a
  // turn-over, or a hinge that is not rolling or whose roll ends short of the slot's nearest vertex.
  const nt = rig.nt;
  const fr = rig.frame;
  for (let i = 0; i < facing.length; i++) {
    if (facing[i] !== 0) continue;
    let ok = true;
    nt[3] = 0;
    nt[4] = 0;
    nt[5] = rig.base.sign[i]!;
    for (let k = 0; k < rig.activeCount && ok; k++) {
      const ph = rig.active[k]!;
      const o = k * FRAME_STRIDE;
      if (ph.kind === 'hinge' || ph.kind === 'turn') {
        const g = ph.group[i]!;
        if (g < 0) continue;
        if (ph.kind === 'hinge' && ph.rolls[g]!.lag > 0 && ph.minDist[i]! < ROLL_WIDTH) {
          ok = false;
        } else {
          const h = ph.hinges[g]!;
          turnAbout(nt, h, fr[o + 6]!, h.sign * fr[o + 7]!);
        }
      } else if (ph.kind === 'spin') {
        spinBy(nt, ph.spin!, fr[o + 1]!, fr[o + 8]!, fr[o + 9]!);
      } else if (ph.kind === 'solved' || ph.kind === 'open') {
        ok = false;
      }
    }
    if (!ok) continue;
    rigid[i] = 1;
    info.normal[i * 3] = nt[3]!;
    info.normal[i * 3 + 1] = nt[5]!;
    info.normal[i * 3 + 2] = -nt[4]!;
  }
}

/** True when an active phase moves the slot's vertices in plane (x, y), not only their height. */
function slides(rig: Rig, slot: number): boolean {
  for (let k = 0; k < rig.activeCount; k++) {
    const ph = rig.active[k]!;
    switch (ph.kind) {
      case 'hinge':
      case 'turn':
        if (ph.group[slot]! >= 0) return true;
        break;
      case 'spin':
      case 'solved':
      case 'open':
        return true;
      case 'none':
        break;
    }
  }
  return false;
}

/**
 * The pose at playhead `p` ∈ [0, N] (N = the number of steps): p = j + f plays step j (0-based)
 * at progress f, mapped onto its phase chain; an integer p rests exactly on `model.states[p]`.
 * Writes world xyz (meters; plane (x, y) at height h → (x·s, base + h·s, −y·s)) of every layout
 * vertex into `out`, and of every line segment end into each `lines` entry's `out`.
 */
export function poseAt(
  model: Model,
  p: number,
  layout: PoseLayout,
  out: Float32Array,
  lines: readonly PoseLines[] = [],
): PoseInfo {
  const rig = rigFor(model, layout);
  const n = model.steps.length;
  const q = Math.min(n, Math.max(0, p));
  if (n === 0) {
    rig.base = rig.rest[0]!;
    rig.activeCount = 0;
  } else {
    const j = Math.min(n - 1, Math.floor(q));
    selectFrame(rig, j, q - j);
  }
  fillFacing(rig);
  // Another phase playing ends the last solved phase's tables.
  const solved = rig.activeCount > 0 ? rig.active[0]!.solved : null;
  if (rig.table && rig.activeCount > 0 && solved !== rig.table.solved) rig.table = null;
  if (rig.activeCount === 1 && solved) {
    rig.table ??= solvedTable(solved, layout);
    poseSolved(rig.table, layout, rig.frame[5]!, out, lines);
    return rig.info;
  }
  const s = layout.sheetMeters;
  const base = layout.baseMeters;
  const pt = rig.pt;
  const paper = layout.paper;
  const bx = rig.base.xf;
  for (let slot = 0; slot < layout.facets.length; slot++) {
    const start = layout.vertexStart[slot]!;
    const end = start + layout.vertexCount[slot]!;
    if (!slides(rig, slot)) {
      // Staying put in the plane: only the height changes, and it is the same for every vertex.
      posePoint(rig, slot, paper[start * 2]!, paper[start * 2 + 1]!);
      const y = base + pt[2]! * s;
      const o = slot * 6;
      const a = bx[o]!;
      const b = bx[o + 1]!;
      const c = bx[o + 2]!;
      const d = bx[o + 3]!;
      const tx = bx[o + 4]!;
      const ty = bx[o + 5]!;
      for (let v = start; v < end; v++) {
        const u = paper[v * 2]!;
        const w = paper[v * 2 + 1]!;
        out[v * 3] = (a * u + b * w + tx) * s;
        out[v * 3 + 1] = y;
        out[v * 3 + 2] = -(c * u + d * w + ty) * s;
      }
      continue;
    }
    for (let v = start; v < end; v++) {
      posePoint(rig, slot, paper[v * 2]!, paper[v * 2 + 1]!);
      out[v * 3] = pt[0]! * s;
      out[v * 3 + 1] = base + pt[2]! * s;
      out[v * 3 + 2] = -pt[1]! * s;
    }
  }
  for (const set of lines) {
    for (let k = 0; k < set.facet.length; k++) {
      const slot = set.facet[k]!;
      const lift = set.lift[k]!;
      for (let end = 0; end < 2; end++) {
        posePoint(rig, slot, set.uv[k * 4 + end * 2]!, set.uv[k * 4 + end * 2 + 1]!);
        const o = k * 6 + end * 3;
        set.out[o] = (pt[0]! + lift * pt[3]!) * s;
        set.out[o + 1] = base + (pt[2]! + lift * pt[5]!) * s;
        set.out[o + 2] = -(pt[1]! + lift * pt[4]!) * s;
      }
    }
  }
  return rig.info;
}
