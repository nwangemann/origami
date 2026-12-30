// Compiles one model and prints each state: facets, ranks, levels, folded creases, where the
// landmarks are, the phase's motion class, and the validator's errors and warnings.
//   node scripts/compile-model.ts <id>            a model in the catalog
//   node scripts/compile-model.ts <path/to/x.ts>  a script exporting a definition (default) and `meta`
//   --layers                                       also dump each state's layer constraints
//   --stacks                                       also list the stacks under every facet, top to bottom
//   --creases                                      also list every crease (id, paper ends, facets) and
//                                                  each solved phase's crease angles (for `solve` hints)
// A collapse phase also prints its forward-kinematics tree, closure gap and layer search.
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { compile } from '../src/engine/compile.ts';
import type { ModelDefinition } from '../src/engine/dsl/index.ts';
import { containsPoint, overlaps } from '../src/engine/geom/poly.ts';
import { buildLayerProblem, describeLayerProblem } from '../src/engine/layers.ts';
import { computeLevels, facetOf, planePoly, rankOf, xfOf } from '../src/engine/state.ts';
import { apply, det } from '../src/engine/geom/iso.ts';
import type { FlatState, Model, ModelMeta, Op, Transition, Vec2 } from '../src/engine/types.ts';
import { setSolveOnDemand } from '../src/engine/motion/solve.ts';
import { validateModel, type Issue } from '../src/engine/validate.ts';
import { catalog, type ModelSource } from '../src/models/index.ts';

async function load(arg: string): Promise<ModelSource> {
  if (arg.endsWith('.ts')) {
    const mod = (await import(pathToFileURL(resolve(arg)).href)) as {
      default: ModelDefinition;
      meta: ModelMeta;
    };
    return { definition: mod.default, meta: mod.meta };
  }
  const entry = catalog.find((e) => e.id === arg);
  if (!entry) {
    const ids = catalog.map((e) => e.id).join(', ') || 'none';
    throw new Error(`no model '${arg}' in the catalog (models: ${ids})`);
  }
  return entry.load();
}

const n = (x: number): string => (Math.abs(x) < 5e-13 ? 0 : x).toFixed(4);
const pt = (p: Vec2): string => `(${n(p[0])}, ${n(p[1])})`;

function describe(t: Transition): string {
  switch (t.kind) {
    case 'none':
      return 'none';
    case 'global':
      return `global ${t.motion}`;
    case 'hinge':
      return `hinge ${t.group.mv}, ${t.group.moving.length} facets, ${t.group.creases.length} creases`;
    case 'hinges':
      return `hinges ×${t.groups.length}`;
    case 'open':
      if (t.chain) {
        const turns = t.chain.links.filter((l) => l.from !== l.to).length;
        return `open chain, ${turns} creases turn`;
      }
      return `open ×${t.groups.length}${t.turn ? `, turn ${t.turn.angle}°` : ''}${t.mouth ? `, mouth ${t.mouth.lean}°` : ''}${t.pockets ? `, pockets ${t.pockets.lean}°` : ''}${t.box ? ', box' : ''}`;
    case 'guided':
      return `guided ${t.guide}`;
    case 'solved':
      return 'solved';
  }
}

/** Each landmark's plane images, top layer first; one entry when all images coincide. */
function landmarks(model: Model, state: FlatState): string {
  const parts: string[] = [];
  for (const [name, paper] of model.landmarks) {
    const images = state.leaves
      .filter((id) => containsPoint(facetOf(model.facets, id).poly, paper, 1e-7))
      .toSorted((a, b) => rankOf(state, b) - rankOf(state, a))
      .map((id) => apply(xfOf(state, id), paper));
    const distinct = images.filter(
      (p, i) => images.findIndex((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 1e-7) === i,
    );
    parts.push(`${name}=${distinct.map(pt).join('|')}`);
  }
  return parts.join(' ');
}

/**
 * Which face of the paper shows from above and from below: the facets nothing overlaps from that
 * side, counted by the face they show (front = the colored side).
 */
function faces(model: Model, state: FlatState): string {
  const polys = new Map(state.leaves.map((id) => [id, planePoly(model.facets, state, id)]));
  const count = (fromAbove: boolean): string => {
    let front = 0;
    let back = 0;
    for (const f of state.leaves) {
      const covered = state.leaves.some(
        (g) =>
          g !== f &&
          (fromAbove ? rankOf(state, g) > rankOf(state, f) : rankOf(state, g) < rankOf(state, f)) &&
          overlaps(polys.get(f)!, polys.get(g)!),
      );
      if (covered) continue;
      // Front up (det > 0) shows the front from above; front down shows it from below.
      if (det(xfOf(state, f)) > 0 === fromAbove) front++;
      else back++;
    }
    return `${front} front, ${back} back`;
  };
  return `faces from above: ${count(true)} · from below: ${count(false)}`;
}

const sign = (a: number): string => (a > 0 ? `+${a}` : `${a}`);

/** A collapse's forward-kinematics tree, closure gap and layer search. */
function printCollapse(op: Op): void {
  if (op.kind !== 'collapse') return;
  const t = op.trace;
  console.log(
    `    FK from root ${t.root}: ${t.tree.map((e) => `${e.parent}→${e.facet} (c${e.crease} ${sign(e.angle)})`).join(', ')}`,
  );
  console.log(
    `    assigned ${t.assigned.map(([c, a]) => `c${c} ${sign(a)}`).join(', ')}` +
      `${op.flip ? ` · flip ${op.flip.join(', ')}` : ''}${op.flatten ? ` · flatten ${op.flatten.join(', ')}` : ''}`,
  );
  console.log(
    `    closure gap ${t.closureGap.toExponential(2)} · ${t.changed} facets moved · layer search ${t.nodes} nodes${op.order ? ' (order given)' : ''}`,
  );
}

/** Every distinct stack under a facet's centroid, top to bottom: facet id and the face it shows up. */
function stacks(model: Model, state: FlatState): string {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const id of state.leaves) {
    const p = apply(xfOf(state, id), centroidOf(model, id));
    const here = state.leaves
      .filter((g) => containsPoint(planePoly(model.facets, state, g), p, 1e-9))
      .toSorted((a, b) => rankOf(state, b) - rankOf(state, a));
    const key = here.join(',');
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(here.map((g) => `${g}${det(xfOf(state, g)) > 0 ? 'F' : 'B'}`).join(' '));
  }
  return out.join(' | ');
}

const centroidOf = (model: Model, id: number): Vec2 => {
  const poly = facetOf(model.facets, id).poly;
  const k = poly.length;
  return [poly.reduce((a, p) => a + p[0], 0) / k, poly.reduce((a, p) => a + p[1], 0) / k];
};

function printState(model: Model, state: FlatState, issues: Issue[], where: string): void {
  const levels = computeLevels(model, state);
  const ranks = new Set(state.rank.values());
  const folded = model.creases.filter((c) => (state.angle.get(c.id) ?? 0) !== 0);
  const valley = folded.filter((c) => state.angle.get(c.id)! > 0).length;
  console.log(
    `  facets ${state.leaves.length} · ranks ${ranks.size} · levels 0–${Math.max(...levels.values())}` +
      ` · folded creases ${folded.length} (${valley} at +180, ${folded.length - valley} at −180)`,
  );
  console.log(`  ${landmarks(model, state)}`);
  console.log(`  ${faces(model, state)}`);
  if (showStacks)
    console.log(`  stacks top→bottom (F front up, B back up): ${stacks(model, state)}`);
  for (const i of issues.filter((x) => x.where === where || x.where.startsWith(`${where} `))) {
    console.log(`  ${i.kind}: ${i.message}`);
  }
  if (dumpLayers) {
    const problem = buildLayerProblem({ facets: model.facets, creases: model.creases, state });
    for (const line of describeLayerProblem(problem)) console.log(`  layers: ${line}`);
  }
}

/** A paper point to three decimals. */
const paperPt = (q: readonly number[]): string => `(${q.map((x) => x.toFixed(3)).join(', ')})`;

const args = process.argv.slice(2);
const dumpLayers = args.includes('--layers');
const showStacks = args.includes('--stacks');
const showCreases = args.includes('--creases');
const arg = args.find((a) => !a.startsWith('--'));
if (!arg) {
  console.error('usage: node scripts/compile-model.ts <id | path/to/model.ts> [--layers]');
  process.exit(2);
}
setSolveOnDemand(true);
const { definition, meta } = await load(arg);
const model = compile(definition, meta);
const report = validateModel(model);
const issues = [...report.errors, ...report.warnings];

console.log(
  `${model.id}: ${model.steps.length} steps, ${model.finalLeaves.length} final facets, ` +
    `${model.creases.length} creases (${model.creases.filter((c) => c.firstCreasedStep !== null).length} visible by the end)`,
);
if (showCreases) {
  for (const c of model.creases) {
    console.log(
      `crease ${c.id}: paper ${paperPt(c.a)}–${paperPt(c.b)}, facets ${c.facets.join(' / ')}`,
    );
  }
}
console.log('state 0 (the sheet)');
printState(model, model.states[0]!, issues, 'state 0');
model.steps.forEach((step, k) => {
  console.log(`state ${k + 1} after '${step.id}': ${step.text}`);
  step.phases.forEach((p, i) => {
    console.log(`  phase ${i + 1}: ${p.op.kind} → ${describe(p.transition)}`);
    printCollapse(p.op);
    if (p.op.kind === 'reverseFold') {
      console.log(`    ${p.op.reverse} reverse fold, layers ordered by the ${p.op.rankedBy}`);
    }
    if (showCreases && (p.transition.kind === 'guided' || p.transition.kind === 'solved')) {
      const angles = model.creases
        .map((c) => `${c.id}: ${p.from.angle.get(c.id) ?? 0} → ${p.to.angle.get(c.id) ?? 0}`)
        .join(', ');
      console.log(`    crease angles (degrees, start → end): ${angles}`);
    }
  });
  printState(model, model.states[k + 1]!, issues, `state ${k + 1}`);
  for (const i of issues.filter((x) => x.where.startsWith(`step ${k + 1} '`))) {
    console.log(`  ${i.kind} (${i.where}): ${i.message}`);
  }
});
console.log(`${report.errors.length} errors, ${report.warnings.length} warnings`);
if (report.errors.length) process.exit(1);
