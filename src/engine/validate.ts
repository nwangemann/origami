// Validators: the checks every compiled model must pass. Errors mean a state is
// not a real flat-foldable state of the sheet; warnings flag steps worth a look. They are part of
// the engine: a model that fails one is wrong, never the check.
import { OPEN_EXACT_MAX, SHAPE_REACH_MAX, SNAP, SOLVED_RESIDUAL_MAX } from './constants.ts';
import { apply, det, isIsometry } from './geom/iso.ts';
import { lineThrough, side } from './geom/line.ts';
import { area } from './geom/poly.ts';
import { dist, sub } from './geom/vec.ts';
import { buildLayerProblem, checkLayerOrder, solveLayers } from './layers.ts';
import { checkOpenShape } from './motion/open.ts';
import { isPrepared } from './motion/coarse.ts';
import { readySolvedMotion } from './motion/prepared.ts';
import { deriveAngle, deriveAngles, facetOf, rankOf, xfOf } from './state.ts';
import type { FlatState, Model, Phase, Vec2 } from './types.ts';

/** Tolerances: area sum, isometry, closure, and Kawasaki's angle sum in radians. */
export const AREA_TOL = 1e-9;
export const ISO_TOL = 1e-9;
export const CLOSURE_TOL = 1e-6;
export const KAWASAKI_TOL = 1e-6;
/** Longest instruction, in words. */
export const MAX_WORDS = 22;

export type IssueKind =
  | 'area'
  | 'leaves'
  | 'isometry'
  | 'closure'
  | 'crease-order'
  | 'tie'
  | 'kept-order'
  | 'taco-tortilla'
  | 'taco-taco'
  | 'tortilla-tortilla'
  | 'maekawa'
  | 'kawasaki'
  | 'solved-residual'
  | 'solved-slab'
  | 'no-motion'
  | 'after-shape'
  | 'open-shape'
  | 'blocked'
  | 'layer-solver'
  | 'long-text';

export interface Issue {
  kind: IssueKind;
  /** Where: "state 3", "step 2 'right-corner' phase 1", … */
  where: string;
  message: string;
}

export interface ValidationReport {
  errors: Issue[];
  warnings: Issue[];
}

/** A state to check and how to name it. */
interface Labeled {
  state: FlatState;
  where: string;
}

const fmt = (p: Vec2): string => `(${p[0].toFixed(4)}, ${p[1].toFixed(4)})`;

/** Facet areas sum to the sheet's area; every final leaf has a transform and rank. */
function checkArea(model: Model, { state, where }: Labeled, out: Issue[]): void {
  const want = new Set(model.finalLeaves);
  const missing = model.finalLeaves.filter((id) => !state.xf.has(id) || !state.rank.has(id));
  if (
    state.leaves.length !== want.size ||
    state.leaves.some((id) => !want.has(id)) ||
    missing.length
  ) {
    out.push({
      kind: 'leaves',
      where,
      message: `the state's leaves are not the final leaves${missing.length ? ` (no transform or rank: ${missing.join(', ')})` : ''}`,
    });
    return;
  }
  const sheet = area(model.sheet);
  const sum = state.leaves.reduce((acc, id) => acc + area(facetOf(model.facets, id).poly), 0);
  if (Math.abs(sum - sheet) > AREA_TOL) {
    out.push({ kind: 'area', where, message: `facet areas sum to ${sum} (sheet ${sheet})` });
  }
}

/** Every transform is an isometry. */
function checkIsometry({ state, where }: Labeled, out: Issue[]): void {
  for (const id of state.leaves) {
    const m = xfOf(state, id);
    if (!isIsometry(m, ISO_TOL)) {
      out.push({
        kind: 'isometry',
        where,
        message: `facet ${id}'s transform is not an isometry (det ${det(m).toFixed(12)})`,
      });
    }
  }
}

/** Both facets of every crease put its endpoints at the same plane points. */
function checkClosure(model: Model, { state, where }: Labeled, out: Issue[]): void {
  for (const c of model.creases) {
    const [f, g] = c.facets;
    const mf = xfOf(state, f);
    const mg = xfOf(state, g);
    const gap = Math.max(
      dist(apply(mf, c.a), apply(mg, c.a)),
      dist(apply(mf, c.b), apply(mg, c.b)),
    );
    if (gap > CLOSURE_TOL) {
      out.push({
        kind: 'closure',
        where,
        message: `crease ${c.id} (facets ${f}, ${g}) opens by ${gap.toExponential(2)}`,
      });
    }
  }
}

/**
 * The layer rules on one state, as a checker (the ranks are the claimed order): stored angles match
 * the ranks, overlapping facets never tie, nothing lies inside a fold that it crosses, collinear
 * folds nest, and collinear flat creases keep their layers paired. The rules come from
 * `layers.ts`, the same module the layer solver searches with.
 */
function checkLayers(model: Model, { state: given, where }: Labeled, out: Issue[]): void {
  // A shape state is not flat: its layers are the flat state it opens from, with the
  // angles the ranks give. The shape's own check is `checkShape`.
  const state = given.shape ? { ...given, angle: deriveAngles(given, model.creases) } : given;
  const problem = buildLayerProblem({ facets: model.facets, creases: model.creases, state });
  for (const v of checkLayerOrder(problem, (id) => rankOf(state, id))) {
    out.push({ kind: v.rule, where, message: v.message });
  }
}

/** The side a phase's moving paper goes to, for the solver's first answer. */
function phaseSide(p: Phase): 'front' | 'back' {
  const { op, transition: t } = p;
  if ('mv' in op) return op.mv === 'valley' ? 'front' : 'back';
  if (t.kind === 'hinge') return t.group.mv === 'valley' ? 'front' : 'back';
  if (t.kind === 'hinges') return t.groups[0]!.mv === 'valley' ? 'front' : 'back';
  return 'front';
}

/**
 * Across one phase: still paper keeps its order (two overlapping facets that did not move), then
 * the layer solver run from the phase's start with the moved facets as the changed set. Its order
 * must exist; where it differs from the operation's on an overlapping pair, the rules alone allow
 * both (a warning: the operation chose).
 */
function checkPhaseLayers(model: Model, p: Phase, where: string, report: ValidationReport): void {
  const { from, to } = p;
  const problem = buildLayerProblem({
    facets: model.facets,
    creases: model.creases,
    state: to,
    prev: from,
  });
  for (const v of checkLayerOrder(problem, (id) => rankOf(to, id))) {
    if (v.rule === 'kept-order') report.errors.push({ kind: v.rule, where, message: v.message });
  }
  const solved = solveLayers(problem, { side: phaseSide(p) });
  if (!solved.ok) {
    report.errors.push({
      kind: 'layer-solver',
      where,
      message: `the layer solver finds no order from the phase's start: ${solved.reason} (${solved.nodes} nodes)`,
    });
    return;
  }
  const differ = problem.overlap.filter(
    ([f, g]) =>
      Math.sign(solved.rank.get(f)! - solved.rank.get(g)!) !==
      Math.sign(rankOf(to, f) - rankOf(to, g)),
  );
  if (differ.length) {
    report.warnings.push({
      kind: 'layer-solver',
      where,
      message: `the layer rules also allow another order: the solver differs on ${differ.length} pairs (${differ
        .slice(0, 4)
        .map(([f, g]) => `${f}/${g}`)
        .join(', ')}${differ.length > 4 ? ', …' : ''})`,
    });
  }
}

/** Vertices of the crease pattern that lie strictly inside the sheet. */
function interiorVertices(model: Model): Vec2[] {
  const out: Vec2[] = [];
  const onBoundary = (p: Vec2): boolean =>
    model.sheet.some((a, i) => {
      const b = model.sheet[(i + 1) % model.sheet.length]!;
      return Math.abs(side(lineThrough(a, b), p)) <= SNAP;
    });
  for (const c of model.creases) {
    for (const p of [c.a, c.b]) {
      if (onBoundary(p) || out.some((q) => dist(p, q) <= SNAP)) continue;
      out.push(p);
    }
  }
  return out;
}

/** Maekawa and Kawasaki at every interior vertex where at least one crease is folded. */
function checkVertices(
  model: Model,
  vertices: readonly Vec2[],
  { state, where }: Labeled,
  out: Issue[],
): void {
  for (const v of vertices) {
    const rays: { dir: number; angle: number }[] = [];
    for (const c of model.creases) {
      const angle = deriveAngle(state, c);
      if (angle === 0) continue;
      const other = dist(c.a, v) <= SNAP ? c.b : dist(c.b, v) <= SNAP ? c.a : null;
      if (!other) continue;
      const d = sub(other, v);
      rays.push({ dir: Math.atan2(d[1], d[0]), angle });
    }
    if (rays.length === 0) continue;
    const m = rays.filter((r) => r.angle < 0).length;
    const vCount = rays.length - m;
    if (Math.abs(m - vCount) !== 2) {
      out.push({
        kind: 'maekawa',
        where,
        message: `vertex ${fmt(v)}: ${m} mountain and ${vCount} valley folds (|M − V| must be 2)`,
      });
    }
    const sorted = rays.map((r) => r.dir).toSorted((a, b) => a - b);
    let alt = 0;
    for (let i = 0; i < sorted.length; i++) {
      const next = i + 1 < sorted.length ? sorted[i + 1]! : sorted[0]! + 2 * Math.PI;
      alt += (i % 2 === 0 ? 1 : -1) * (next - sorted[i]!);
    }
    if (sorted.length % 2 === 1 || Math.abs(alt) > KAWASAKI_TOL) {
      out.push({
        kind: 'kawasaki',
        where,
        message: `vertex ${fmt(v)}: alternate angles around ${sorted.length} folds differ by ${((alt * 180) / Math.PI).toFixed(6)}°`,
      });
    }
  }
}

/**
 * The motion check for a guided or solved phase, on its coarse motion. The phase has no other motion to
 * play, so one that is not sound is an error: a motion whose edge-length residual is above 1e-3,
 * or a guide that cannot make the fold (it writes no frames). The coarse motion has no measure of
 * paper passing through paper; every phase is judged for that as it is drawn (the bake's
 * verdict). A solve that goes below its floor is a warning.
 */
function checkSolved(model: Model, phase: Phase, where: string, report: ValidationReport): void {
  const { errors, warnings } = report;
  const m = readySolvedMotion(model, phase);
  if (!m) {
    errors.push({ kind: 'no-motion', where, message: 'the motion was not loaded' });
    return;
  }
  const before = errors.length;
  if (!Number.isFinite(m.residual.length)) {
    errors.push({
      kind: 'no-motion',
      where,
      message: 'the guide cannot make this fold: it wrote no frames',
    });
  } else if (m.residual.length > SOLVED_RESIDUAL_MAX) {
    errors.push({
      kind: 'solved-residual',
      where,
      message: `the motion stretches an edge by ${m.residual.length.toExponential(1)} (at most ${SOLVED_RESIDUAL_MAX})`,
    });
  }
  if (!m.sound && errors.length === before) {
    errors.push({ kind: 'no-motion', where, message: 'the motion is not sound' });
  }
  if (m.slab > SNAP) {
    warnings.push({
      kind: 'solved-slab',
      where,
      message: `the solve goes ${m.slab.toExponential(1)} below its floor`,
    });
  }
}

/**
 * The motion check for a rigid `open` shape: checked exactly on its motion (`checkOpenShape`). Each facet moves
 * as an isometry and keeps its orientation, the paper stays joined along every crease, every
 * crease ends at its angle and folded the right way (named ones at the shape's, within
 * `SHAPE_REACH_MAX`), the motion starts where the paper was, layers that meet lie in one order, and
 * no ordered pair is crossed. Any failure is an error.
 */
function checkOpen(model: Model, phase: Phase, where: string, errors: Issue[]): void {
  const c = checkOpenShape(model, phase);
  if (!c) return;
  const fail = (message: string): void => {
    errors.push({ kind: 'open-shape', where, message });
  };
  if (c.isometry > OPEN_EXACT_MAX)
    fail(`a facet changes shape by ${c.isometry.toExponential(1)} (at most ${OPEN_EXACT_MAX})`);
  if (c.mirrored > 0) fail(`${c.mirrored} facet poses are mirrored`);
  if (c.joined > OPEN_EXACT_MAX)
    fail(`a crease parts by ${c.joined.toExponential(1)} (at most ${OPEN_EXACT_MAX})`);
  if (c.angle > SHAPE_REACH_MAX)
    fail(`a crease ends ${((c.angle * 180) / Math.PI).toFixed(1)}° from its angle`);
  if (c.start > OPEN_EXACT_MAX)
    fail(`the paper jumps by ${c.start.toExponential(1)} as the motion starts`);
  for (const fault of c.landing) fail(fault);
  if (c.wrongSide > 0) fail(`${c.wrongSide} overlapping pairs start through each other`);
  if (c.crossed > 0) fail(`${c.crossed} facet pairs pass through each other`);
}

const words = (text: string): number => text.trim().split(/\s+/).filter(Boolean).length;

/** Runs every check over a compiled model. */
export function validateModel(model: Model): ValidationReport {
  const errors: Issue[] = [];
  const warnings: Issue[] = [];
  const vertices = interiorVertices(model);

  // Every distinct flat state: the step states and any state between two phases of a step.
  const labeled: Labeled[] = [];
  const seen = new Set<FlatState>();
  const add = (state: FlatState, where: string): void => {
    if (seen.has(state)) return;
    seen.add(state);
    labeled.push({ state, where });
  };
  model.states.forEach((s, k) => add(s, `state ${k}`));
  model.steps.forEach((step, k) =>
    step.phases.forEach((p, i) => add(p.to, `step ${k + 1} '${step.id}' phase ${i + 1}`)),
  );

  for (const l of labeled) {
    const before = errors.length;
    checkArea(model, l, errors);
    if (errors.length > before) continue; // the rest assume a complete state
    checkIsometry(l, errors);
    checkClosure(model, l, errors);
    checkLayers(model, l, errors);
    checkVertices(model, vertices, l, errors);
  }

  let shaped = false;
  model.steps.forEach((step, k) => {
    const where = `step ${k + 1} '${step.id}'`;
    step.phases.forEach((p, i) => {
      if (p.from.shape && p.overlap) {
        const message = 'a phase that starts from a shape cannot overlap the one before it';
        errors.push({ kind: 'after-shape', where, message });
      }
      if (p.op.kind === 'shape') shaped = true;
      else if (shaped && p.op.kind !== 'pause') {
        errors.push({
          kind: 'after-shape',
          where,
          message: `a flat '${p.op.kind}' follows a shape`,
        });
      }
      const report = { errors, warnings };
      if (p.op.kind === 'shape') {
        // No flat phase check: the paper ends non-flat. The motion itself is the shape, checked
        // exactly.
        checkOpen(model, p, `${where} phase ${i + 1}`, errors);
      } else if (seen.has(p.from) && seen.has(p.to) && !p.from.shape && !p.to.shape) {
        checkPhaseLayers(model, p, `${where} phase ${i + 1}`, report);
        if (isPrepared(p.transition)) checkSolved(model, p, `${where} phase ${i + 1}`, report);
      }
    });
    const n = words(step.text);
    if (n > MAX_WORDS) {
      warnings.push({
        kind: 'long-text',
        where,
        message: `the instruction has ${n} words (at most ${MAX_WORDS})`,
      });
    }
  });

  for (const w of model.warnings) {
    const step = model.steps[w.step];
    warnings.push({
      kind: w.kind,
      where: `step ${w.step + 1}${step ? ` '${step.id}'` : ''}`,
      message: w.message,
    });
  }
  return { errors, warnings };
}
