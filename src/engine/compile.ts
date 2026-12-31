// Compile a model script into a `Model`: run its steps in order against a
// build context, then re-express every state on the final leaves, so one mesh serves every step,
// and classify each phase's motion.
import { createContext } from './dsl/context.ts';
import type { DslOp } from './dsl/ops.ts';
import { runOp, type RunPhase } from './dsl/ops.ts';
import { classifyPhase } from './motion/classify.ts';
import { chooseTracks } from './motion/tracks.ts';
import { facetOf, withDerivedAngles, type SheetStart } from './state.ts';
import type {
  CameraView,
  Crease,
  Facet,
  FlatState,
  HelperFlags,
  Model,
  ModelMeta,
  Phase,
  SolveHints,
  Step,
} from './types.ts';

/** The optional parts of a step beyond its id, text and operations. */
export interface StepOptions {
  tip?: string;
  view?: CameraView;
  /** A second view for the guide band's "Other angle" helper. */
  altView?: CameraView;
  helpers?: Partial<HelperFlags>;
  /** 0–0.5 for every phase after the first: how far it starts before the previous one ends. */
  overlap?: number;
  /**
   * How the step's solved phases drive their creases: crease stages and via states, and which
   * track plays the phases no rigid motion describes. A crease is named by its id as
   * `compile-model` prints it, or by the `name` a collapse gave a crease selection, which stands
   * for every crease that selection found and every piece later steps cut from them. A hint that
   * would change nothing is a compile error.
   */
  solve?: SolveOptions;
}

/** A crease in `solve` hints: its final id, or the name of a collapse's crease selection. */
export type CreaseKey = number | string;

/** `SolveHints` as a script writes them, with creases by id or by name. */
export interface SolveOptions {
  stages?: readonly { creases: readonly CreaseKey[]; start: number; end: number }[];
  via?: readonly { t: number; angles: Readonly<Record<string, number>> }[];
  /** Overrides the engine's choice between a guide and the solver (`SolveHints.track`). */
  track?: 'guided' | 'solved';
}

/** One authored step, before it runs. */
export interface ScriptStep {
  id: string;
  text: string;
  ops: DslOp[];
  opts: StepOptions;
}

/** What a script wrote: how the sheet starts and its steps in order. */
export interface ModelScript {
  start: SheetStart;
  steps: ScriptStep[];
}

/** A model as `defineModel` returns it: an id and a function that writes its script. */
export interface ModelDefinition {
  id: string;
  /** Runs the script's body and returns what it wrote. */
  script: () => ModelScript;
}

/** The nearest ancestor of `id` (or `id` itself) that is a leaf of `state`. */
function leafAncestor(facets: readonly Facet[], state: FlatState, id: number): number {
  let cur: number | null = id;
  while (cur !== null) {
    if (state.xf.has(cur)) return cur;
    cur = facetOf(facets, cur).parent;
  }
  throw new Error(`facet ${id} has no ancestor among that state's leaves`);
}

/**
 * The state re-expressed on the final leaves: each final leaf takes the transform and rank
 * of its ancestor that was a leaf then; split siblings therefore share a rank. Crease angles are
 * derived again over the final creases.
 */
export function reexpress(
  facets: readonly Facet[],
  creases: readonly Crease[],
  finalLeaves: readonly number[],
  state: FlatState,
): FlatState {
  const out: FlatState = {
    leaves: [...finalLeaves],
    xf: new Map(),
    rank: new Map(),
    angle: new Map(),
  };
  for (const id of finalLeaves) {
    const anc = leafAncestor(facets, state, id);
    out.xf.set(id, { ...state.xf.get(anc)! });
    out.rank.set(id, state.rank.get(anc)!);
  }
  if (state.shape) out.shape = new Map(state.shape);
  if (state.bends) out.bends = state.bends.map((b) => ({ ...b }));
  if (state.chained) out.chained = true;
  return withDerivedAngles(out, creases);
}

/** The named crease selections of a step's phases, merged. */
function namesOf(phases: readonly RunPhase[]): Map<string, number[]> {
  const out = new Map<string, number[]>();
  for (const p of phases) {
    for (const [name, ids] of p.names ?? []) out.set(name, [...(out.get(name) ?? []), ...ids]);
  }
  return out;
}

/**
 * `solve` hints with every crease name replaced by the final crease ids it stands for. `isMade`
 * tells whether a number is a crease the paper has when the step ends; `where` names the step.
 */
function resolveSolve(
  o: SolveOptions,
  names: ReadonlyMap<string, readonly number[]>,
  pieces: (id: number) => number[],
  isMade: (id: number) => boolean,
  where: string,
): SolveHints {
  const ids = (key: CreaseKey): number[] => {
    if (typeof key === 'number' || /^\d+$/.test(key)) {
      if (isMade(Number(key))) return [Number(key)];
      throw new Error(
        `${where}: solve names crease ${key}, but the paper has no such crease in this step. ` +
          'Crease numbers change when an earlier step does: list them with ' +
          '`node scripts/compile-model.ts <id> --creases`, or name the crease selection instead',
      );
    }
    const found = names.get(key);
    if (!found) {
      const known = [...names.keys()].map((n) => `'${n}'`).join(', ');
      throw new Error(
        `${where}: solve names no crease selection '${key}'; ` +
          (known ? `the step's selections are ${known}` : 'the step names no selection'),
      );
    }
    return [...new Set(found.flatMap(pieces))].toSorted((a, b) => a - b);
  };
  const out: SolveHints = {};
  if (o.track) out.track = o.track;
  if (o.stages) {
    out.stages = o.stages.map((s) => ({ ...s, creases: s.creases.flatMap(ids) }));
  }
  if (o.via) {
    out.via = o.via.map((v) => {
      if (!(v.t > 0 && v.t < 1)) {
        throw new Error(
          `${where}: solve has a via state at t = ${v.t}, which is never reached: the phase's own ` +
            'angles hold at 0 and 1. Give it a t between them',
        );
      }
      if (Object.keys(v.angles).length === 0) {
        throw new Error(
          `${where}: solve has a via state at t = ${v.t} that names no crease, so it changes ` +
            'nothing. Give it angles, or remove it',
        );
      }
      const angles: Record<number, number> = {};
      for (const [key, deg] of Object.entries(v.angles))
        for (const id of ids(key)) angles[id] = deg;
      return { t: v.t, angles };
    });
  }
  return out;
}

/** What plays a phase, in the words of an error message. */
function playerOf({ transition: t }: Phase): string {
  if (t.kind === 'guided') return `the '${t.guide}' guide`;
  if (t.kind === 'solved') return 'the solver';
  return t.kind === 'none' ? 'nothing, since no paper moves' : `the engine's '${t.kind}' motion`;
}

/**
 * Throws when a step's `solve` hints would change nothing, once every phase has its track: a track
 * that plays no phase of the step, stages or via states on a step the solver does not play, or a
 * stage whose creases all keep their angle.
 */
function checkHints(hints: SolveOptions, phases: readonly Phase[], where: string): void {
  const solved = phases.filter((p) => p.transition.kind === 'solved');
  const players = [...new Set(phases.map(playerOf))].join(' and ');
  if (hints.track === 'guided' && !phases.some((p) => p.transition.kind === 'guided')) {
    throw new Error(
      `${where}: solve names the guided track, but no guide applies to the step, which is played ` +
        `by ${players}. Remove the hint`,
    );
  }
  if (solved.length > 0) {
    hints.stages?.forEach((_, i) => {
      const acts = solved.some(({ solve, from, to }) =>
        solve!.stages![i]!.creases.some(
          (c) =>
            from.angle.get(c) !== to.angle.get(c) ||
            solve!.via?.some((v) => v.angles[c] !== undefined),
        ),
      );
      if (acts) return;
      throw new Error(
        `${where}: stage ${i + 1} of solve.stages does nothing, because none of its creases ` +
          'changes its angle in the step or is named by a via state. Remove it, or name creases ' +
          'that fold',
      );
    });
    return;
  }
  if (hints.track === 'solved') {
    throw new Error(
      `${where}: solve names the solved track, but the step is played by ${players}, which the ` +
        'hint cannot replace with the solver. Remove the hint',
    );
  }
  const steering = [hints.stages && 'solve.stages', hints.via && 'solve.via'].filter(Boolean);
  if (steering.length > 0) {
    throw new Error(
      `${where}: ${steering.join(' and ')} would do nothing, because only the solver reads such ` +
        `hints and the step is played by ${players}. Remove ${steering.length > 1 ? 'them' : 'it'}`,
    );
  }
}

/** Compile a model script with its meta into a `Model`. Throws with the step id on any failure. */
export function compile(def: ModelDefinition, meta: ModelMeta): Model {
  const script = def.script();
  const ctx = createContext(script.start);
  const states: FlatState[] = [ctx.state];
  const raw: { step: ScriptStep; phases: RunPhase[]; nextCrease: number }[] = [];
  const seen = new Set<string>();
  script.steps.forEach((step, k) => {
    if (seen.has(step.id)) throw new Error(`${def.id}: step id '${step.id}' is used twice`);
    seen.add(step.id);
    if (step.ops.length === 0) throw new Error(`${def.id}: step '${step.id}' has no operation`);
    ctx.step = k;
    ctx.stepId = step.id;
    try {
      const phases = step.ops.flatMap((op) => runOp(ctx, op));
      raw.push({ step, phases, nextCrease: ctx.nextCreaseId });
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      throw new Error(`${def.id}, step ${k + 1} '${step.id}': ${message}`, { cause: e });
    }
    states.push(ctx.state);
  });

  const finalLeaves = [...ctx.state.leaves];
  const creases = ctx.creases;
  // The final pieces of a crease as it was when a step ended: itself and every crease later steps
  // cut from it (crease ids only grow, so those made after the step are the ids from `next` on).
  const originAt = (id: number, next: number): number => {
    let cur = id;
    while (cur >= next && ctx.creaseOrigin.has(cur)) cur = ctx.creaseOrigin.get(cur)!;
    return cur;
  };
  const piecesAfter = (id: number, next: number): number[] =>
    creases.filter((c) => originAt(c.id, next) === id).map((c) => c.id);
  const whereOf = (k: number): string => `${def.id}, step ${k + 1} '${raw[k]!.step.id}'`;
  const memo = new Map<FlatState, FlatState>();
  const onFinal = (s: FlatState): FlatState => {
    let r = memo.get(s);
    if (!r) {
      r = reexpress(ctx.facets, creases, finalLeaves, s);
      memo.set(s, r);
    }
    return r;
  };

  const steps: Step[] = raw.map(({ step, phases, nextCrease }, k) => {
    const out: Step = {
      id: step.id,
      text: step.text,
      phases: phases.map((p, i) => {
        const from = onFinal(p.from);
        const to = onFinal(p.to);
        const phase: Phase = {
          op: p.op,
          from,
          to,
          transition: classifyPhase(ctx.facets, creases, p.op, from, to),
        };
        if (i > 0 && step.opts.overlap !== undefined) phase.overlap = step.opts.overlap;
        if (step.opts.solve && phase.transition.kind === 'solved') {
          const pieces = (id: number) => piecesAfter(id, nextCrease);
          const isMade = (id: number) =>
            creases.some((c) => c.id === id) && originAt(id, nextCrease) < nextCrease;
          phase.solve = resolveSolve(step.opts.solve, namesOf(phases), pieces, isMade, whereOf(k));
        }
        return phase;
      }),
    };
    if (step.opts.tip !== undefined) out.tip = step.opts.tip;
    if (step.opts.view !== undefined) out.view = step.opts.view;
    if (step.opts.altView !== undefined) out.altView = step.opts.altView;
    if (step.opts.helpers !== undefined) out.helpers = step.opts.helpers;
    return out;
  });

  const model: Model = {
    id: def.id,
    title: meta.title,
    meta,
    sheet: ctx.sheet,
    landmarks: ctx.landmarks,
    facets: ctx.facets,
    finalLeaves,
    creases,
    steps,
    states: states.map(onFinal),
    warnings: ctx.warnings,
  };
  // Of the phases no rigid motion describes, the ones a guide applies to are guided; the rest
  // are left to the solver.
  chooseTracks(model);
  raw.forEach(({ step }, k) => {
    if (step.opts.solve) checkHints(step.opts.solve, steps[k]!.phases, whereOf(k));
  });
  return model;
}
