// `npm run bake`, in two parts on a pool of worker processes
// (`bake-pool.ts`, `bake-worker.ts`).
//
// The solves: every catalog model's solved phases, one task each, written as
// `<id>.baked.json`, which the page plays: in `public/models/` for a published model, which the
// build copies, and in `src/lab/baked/` for the others (`bakedName` in `verdict.ts`). A phase whose motion is not
// sound (a solve or a guide whose frames miss the soundness target, a length residual ≤ 1e-3, or a guide
// that cannot make its fold) fails the bake before any file is written: there is
// nothing else for the page to play. Models with no solved phase get no file, and a file left
// from one that lost its solved phases, or that has moved to the other folder, is removed.
// Each file is checked against its size and quantization budgets. The solve time is
// written as 0 so the files change only when the motion does.
//
// The openness: for every resting state of every model, how open each side of the drawn paper is
// at each vertex, and for every step which covers last through the fold (`openness.ts`), one
// state or step a task on fresh workers that never solve, written as
// `<id>.open.baked.json` in the same place, which the page shades the paper with. Every model gets
// one. Each file is checked against its budget (`bake-budgets.ts`).
//
// The framing sets: for every model, the corners of the paper that decide a camera's fit in each
// resting state and over each step (`framing.ts`), one task a model on the same workers, written as
// `<id>.frame.baked.json` in the same place. Checked against its budget (`bake-budgets.ts`).
//
// The finished paper: for every whole model (`wholeModels`), the drawn mesh as it rests on the
// last step (`finished.ts`), one task a model on the same workers, written as
// `<id>.end.baked.json` in the same place. Checked against its budget (`bake-budgets.ts`).
//
// The bloom: for every published model, the finished paper opened into its sheet in one motion
// (`bloom.ts`), one task a model on the same workers, written as `<id>.bloom.baked.json` in the
// same place. Checked against its budget (`bake-budgets.ts`).
//
// The drawn verdict: on fresh workers, which read the baked files and never solve, the standing
// control of the pass-through test and the known-bad fixture (`bake-control.ts`), which must
// read paper through paper, and every phase with motion as it is drawn (`verdict.ts`), written
// to `scripts/verdict.json`, which `npm run guard` judges.
//
// A model whose inputs did not change is skipped: when `scripts/verdict.json` holds, for a model,
// the digest of that model's inputs as they are now (`modelDigests` in `bake-inputs.ts`: the code
// a worker of the bake runs, the model's own script files, both as the import graph gives them, and
// its baked files) and a reading for each of its phases, and this script and this Node are what
// measured them, the model is neither solved nor measured, its other baked files are kept, and its
// readings are carried over as they stand. An edit to code the workers run (the engine as far as it
// moves or measures paper, the mesh builder, the bake's scripts) changes every model's digest, so
// everything is measured then; a model added to the catalog is measured alone. The control and
// the fixture run in every bake. `--all` skips nothing.
//
// A model that is not skipped is compiled, solved and posed again in full. The costly measures
// taken of its poses (a phase's readings, the openness of a resting state, a step's holds, a
// bloom's solve and its pairs through each other) go through the store of measures
// (`bake-store.ts`): one whose poses came out the same, to the last bit, is answered from it. So
// an engine edit that moves no paper costs the posing alone. `--all` measures everything and fails
// when the store holds another result for the same poses; `--no-store` leaves the store alone.
//
// The code's digest is taken before the first worker starts and must still hold when the solves
// end and when the last reading is in, and the whole digest (the code and the baked files) is
// taken before the first verdict worker and checked after the last: an edit made while the bake
// runs fails it. A worker that fails, is killed or runs past its limit fails it too, and no
// verdict is written. None is written either when a baked file is over its budget, so the guard
// stays stale and the next bake solves that model again instead of carrying its readings over.
// A `scripts/verdict.json` or a baked file that cannot be read counts here as absent: the bake
// measures what it would have carried. `npm run guard` still fails on such a file.
//
//   node scripts/bake.ts [--jobs=N]    in N worker processes (the machine's cores less two, at
//       most eight, unless given)
//   node scripts/bake.ts --all         solve and measure every model, changed or not, and compare
//       each measure with the store's
//   node scripts/bake.ts --no-store    measure every stale model without reading or filling the store
//   node scripts/bake.ts --clear-store empty the store first
//   node scripts/bake.ts --samples=N   measure only, `thru` between N moments instead of the
//       usual count, from the baked files as they are: prints the readings that differ from
//       `scripts/verdict.json` and writes nothing
//   node scripts/bake.ts --poses=FILE  also write a fingerprint of every pose each phase was
//       measured at, one JSON line a phase, with whether the store answered for it
//       (`scripts/verdict-prove.ts poses FILE` compares them with a fresh process per phase)
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { availableParallelism, loadavg } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BLOOM_FORMAT } from '../src/engine/bloomConstants.ts';
import type { BakedBloom } from '../src/engine/motion/bloom.ts';
import { compile } from '../src/engine/compile.ts';
import { BAKED_QUANT_MAX } from '../src/engine/constants.ts';
import { BAKED_FORMAT, type BakedModel } from '../src/engine/motion/baked.ts';
import { isPrepared } from '../src/engine/motion/coarse.ts';
import type { BakedFraming } from '../src/engine/motion/framingSets.ts';
import { hashString, modelHash } from '../src/engine/motion/hash.ts';
import type { Model } from '../src/engine/types.ts';
import { catalog, published, wholeModels } from '../src/models/index.ts';
import { BUDGET_KB, gzipKb } from './bake-budgets.ts';
import { codeDigest, modelDigests, sourceDigest } from './bake-inputs.ts';
import { writeSteps } from './steps-file.ts';
import type { ControlResult } from './bake-control.ts';
import { runTasks, type Pooled, type Task } from './bake-pool.ts';
import { clearStore, pruneStore, type StoreMode } from './bake-store.ts';
import type { SolveResult, VerdictResult } from './bake-worker.ts';
import { readBloom, type BloomPart } from './bloom.ts';
import { finishedFile, readFinished, type FinishedPose } from './finished.ts';
import { readFraming } from './framing.ts';
import { opennessFile, readOpenness, type OpennessResult } from './openness.ts';
import { sunFault } from './sun-reach.ts';
import {
  bakedFiles,
  bakedName,
  bakedPath,
  fitsModel,
  movingPhases,
  readVerdicts,
  verdictPath,
  type PhaseVerdict,
  type Verdicts,
} from './verdict.ts';

/** What the bake does for one model: every list below is that model's alone. */
interface ModelPlan {
  id: string;
  model: Model;
  hash: string;
  /** Its solved phases and its phases with motion, as "step.phase", in order. */
  solved: string[];
  moving: string[];
  /** Whether it is folded to a finished form, and not an exercise: its finished paper is baked. */
  whole: boolean;
  /** Whether the site has it: a page opens on it finished and unfolds it, so its bloom is baked. */
  published: boolean;
  /** How many resting states it has: the flat sheet and one after each step. */
  states: number;
  /** A rough cost of measuring it, to order the models by: phases with motion times facets. */
  weight: number;
}

/** Two cores are left to whatever else runs on the machine, and more than eight workers gain little. */
const MOST_JOBS = 8;
const DEFAULT_JOBS = Math.max(1, Math.min(MOST_JOBS, availableParallelism() - 2));
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const option = (key: string): string | undefined =>
  process.argv.find((a) => a.startsWith(`--${key}=`))?.slice(key.length + 3);
const jobs = Number(option('jobs') ?? DEFAULT_JOBS);
const samples = option('samples') === undefined ? undefined : Number(option('samples'));
const posesPath = option('poses');
const everything = process.argv.includes('--all');
/** How the workers' measures use the store (`bake-store.ts`); they read it from the environment. */
const storeMode: StoreMode = process.argv.includes('--no-store')
  ? 'off'
  : everything
    ? 'check'
    : 'use';
process.env.BAKE_STORE_MODE = storeMode;
const usage = `usage: npm run bake [-- <options>]
  --jobs=N      bake in N worker processes (default ${DEFAULT_JOBS} on this machine)
  --all         solve and measure every model, changed or not, and compare with the store
  --no-store    measure without reading or filling the store of measures
  --clear-store empty the store of measures first
  --samples=N   measure only, between N moments, and write nothing
  --poses=FILE  also write a fingerprint of every measured pose
  --help        print this`;
if (process.argv.includes('--help') || process.argv.includes('-h')) {
  console.log(usage);
  process.exit(0);
}
if (!(jobs >= 1) || (samples !== undefined && !(samples >= 1))) {
  console.error(usage);
  process.exit(1);
}

const seconds = (ms: number): string => (ms / 1000).toFixed(1);
const load = (): string =>
  loadavg()
    .map((l) => l.toFixed(1))
    .join(' ');
const stale = (when: string): Error =>
  new Error(`bake: the source changed ${when}; run npm run bake again`);

async function plansOf(): Promise<ModelPlan[]> {
  const plans: ModelPlan[] = [];
  for (const entry of catalog) {
    const { definition, meta } = await entry.load();
    // The pool and the files go by the catalog's id, the model by its script's: were they two, the
    // model would be taken for another, or for none, and not baked.
    if (definition.id !== entry.id) {
      throw new Error(
        `bake: the catalog says '${entry.id}' and its script '${definition.id}': give both one id`,
      );
    }
    const model = compile(definition, meta);
    const moving = movingPhases(model);
    plans.push({
      id: model.id,
      model,
      hash: modelHash(model),
      solved: model.steps.flatMap((s, j) =>
        s.phases.flatMap((ph, i) => (isPrepared(ph.transition) ? [`${j + 1}.${i + 1}`] : [])),
      ),
      moving,
      whole: wholeModels.includes(entry),
      published: published.includes(entry),
      states: model.states.length,
      weight: moving.length * model.finalLeaves.length,
    });
  }
  return plans;
}

/** This script, which no worker runs and the digests of `bake-inputs.ts` leave out, and Node. */
const toolDigest = (): string =>
  hashString(`${readFileSync(join(root, 'scripts/bake.ts'), 'utf8')}\n${process.version}`);

/** A JSON file's value, or null when the file is absent or cannot be read as JSON. */
function readOrNull<T>(read: () => T | null, what: string): T | null {
  try {
    return read();
  } catch (error) {
    console.log(`${what} cannot be read (${(error as Error).message}): taken as absent`);
    return null;
  }
}

/**
 * The models whose kept readings still stand: measured by this bake and this Node from the
 * inputs the model has now, one reading for each of its phases and no other, its baked file
 * there exactly when it has solved phases, its openness there for each of its resting states
 * and its framing sets for each of those and each step, its finished paper there exactly when it
 * is a whole model. In doubt a model is measured.
 */
function unchanged(plans: ModelPlan[], kept: Verdicts | null, tool: string): Set<string> {
  const out = new Set<string>();
  if (everything || samples !== undefined || posesPath || !kept || kept.tool !== tool) return out;
  const inputs = modelDigests();
  for (const plan of plans) {
    const readings = kept.models?.[plan.id];
    const was = kept.inputs?.[plan.id];
    if (!readings || was === undefined || was !== inputs[plan.id]) continue;
    const keys = Object.keys(readings);
    const whole =
      keys.length === plan.moving.length &&
      plan.moving.every((key) => {
        const v = readings[key];
        return (
          v !== undefined &&
          Number.isFinite(v.thru) &&
          Number.isFinite(v.strain) &&
          Number.isFinite(v.pen)
        );
      });
    const path = bakedPath(plan.id, 'motions');
    const baked = readOrNull(
      () => (existsSync(path) ? (JSON.parse(readFileSync(path, 'utf8')) as BakedModel) : null),
      bakedName(plan.id, 'motions'),
    );
    const fits =
      plan.solved.length === 0
        ? !existsSync(path)
        : baked !== null &&
          fitsModel(baked, 'motions', plan.hash) &&
          Array.isArray(baked.phases) &&
          baked.phases.map((p) => `${p.step}.${p.phase}`).join() === plan.solved.join();
    const open = readOrNull(() => readOpenness(plan.id), bakedName(plan.id, 'openness'));
    const shaded =
      open !== null &&
      fitsModel(open, 'openness', plan.hash) &&
      Array.isArray(open.states) &&
      open.states.length === plan.states &&
      Array.isArray(open.holds) &&
      open.holds.length === plan.states - 1 &&
      Array.isArray(open.rests);
    const frame = readOrNull(() => readFraming(plan.id), bakedName(plan.id, 'framing'));
    const framed =
      frame !== null &&
      fitsModel(frame, 'framing', plan.hash) &&
      Array.isArray(frame.rest) &&
      frame.rest.length === plan.states &&
      Array.isArray(frame.motion) &&
      frame.motion.length === plan.states - 1;
    const end = readOrNull(() => readFinished(plan.id), bakedName(plan.id, 'finished'));
    const finished = plan.whole
      ? end !== null && fitsModel(end, 'finished', plan.hash) && end.steps === plan.states - 1
      : end === null;
    const bloom = readOrNull(() => readBloom(plan.id), bakedName(plan.id, 'bloom'));
    const blooms = plan.published
      ? bloom !== null && fitsModel(bloom, 'bloom', plan.hash)
      : bloom === null;
    if (whole && fits && shaded && framed && finished && blooms) out.add(plan.id);
  }
  return out;
}

/** The models' task lists for the pool: the costliest model first, its last phases first. */
const listsOf = (
  plans: ModelPlan[],
  tasks: (plan: ModelPlan) => Task[],
  weight = (plan: ModelPlan): number => plan.weight,
): Task[][] =>
  plans.toSorted((a, b) => weight(b) - weight(a)).map((plan) => tasks(plan).toReversed());

/**
 * A model's weight where blooms are solved. A bloom's solve is the longest task of all and grows
 * as the cube of the facets, so the largest start first and no worker waits for one at the end.
 */
const bloomWeight = (plan: ModelPlan): number =>
  plan.weight + (plan.published ? plan.model.finalLeaves.length ** 3 : 0);

/** What the store answered and what was measured, per measure, as a line. */
const storeLine = (store: Pooled['store']): string =>
  storeMode === 'off'
    ? 'the store of measures was not used'
    : `store of measures: ${
        Object.entries(store)
          .map(([name, [kept, made]]) =>
            storeMode === 'check'
              ? `${name} ${made} measured and compared`
              : `${name} ${kept} kept and ${made} measured`,
          )
          .join(', ') || 'nothing asked of it'
      }`;

/** Solves the models' solved phases and writes their baked files; false when one is over budget. */
async function solveModels(plans: ModelPlan[]): Promise<{ ok: boolean; cpuMs: number }> {
  const lists = listsOf(plans, (plan) =>
    plan.solved.map((phase): Task => ({ kind: 'solve', id: plan.id, phase })),
  );
  const { results, cpuMs } = await runTasks('solve', lists, jobs);
  const found = new Map<string, SolveResult>();
  for (const [task, result] of results)
    found.set(`${task.id} ${task.phase}`, result as SolveResult);
  const unsound = [...found].filter(([, s]) => !s.sound).map(([name]) => name);
  if (unsound.length) {
    throw new Error(
      `bake: no sound motion for ${unsound.join(', ')} (npm run validate:models says why); ` +
        'nothing was written',
    );
  }
  let ok = true;
  for (const plan of plans) {
    if (plan.solved.length === 0) continue;
    const solves = plan.solved.map((phase) => found.get(`${plan.id} ${phase}`)!);
    const file: BakedModel = {
      format: BAKED_FORMAT,
      model: plan.id,
      hash: plan.hash,
      phases: solves.map((s) => s.baked),
    };
    const path = bakedPath(plan.id, 'motions');
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, `${JSON.stringify(file)}\n`);
    const kb = (statSync(path).size / 1024).toFixed(1);
    const gz = gzipKb(path);
    const quant = Math.max(...solves.map((s) => s.quant));
    const over = quant >= BAKED_QUANT_MAX || gz > BUDGET_KB.motions;
    if (over) ok = false;
    const notes = solves.map((s, k) => `${plan.solved[k]} baked (${s.ms.toFixed(0)} ms)`);
    console.log(
      `${plan.id}: ${file.hash}, ${kb} KB (${gz.toFixed(1)} KB gzipped), quantization ${quant.toExponential(2)}${over ? ' OVER BUDGET' : ''}, ${notes.join(', ')}`,
    );
  }
  return { ok, cpuMs };
}

/**
 * Computes the models' openness, one resting state a task, and their framing sets, finished
 * paper and blooms, one model a task, and writes their files; false when one is over budget or a
 * model's paper leaves the sun's shadow map.
 */
async function shadeModels(
  plans: ModelPlan[],
): Promise<{ ok: boolean; cpuMs: number; store: Pooled['store'] }> {
  const tasksOf = (plan: ModelPlan): Task[] => [
    ...Array.from({ length: plan.states }, (_, k): Task => ({
      kind: 'open',
      id: plan.id,
      phase: String(k),
    })),
    ...Array.from({ length: plan.states - 1 }, (_, j): Task => ({
      kind: 'hold',
      id: plan.id,
      phase: String(j),
    })),
    { kind: 'frame', id: plan.id, phase: '' },
    ...(plan.whole ? [{ kind: 'end', id: plan.id, phase: '' } as const] : []),
    // Last in the list, so first in the pool, which takes a list from its end.
    ...(plan.published ? [{ kind: 'bloom', id: plan.id, phase: '' } as const] : []),
  ];
  const { results, cpuMs, store } = await runTasks(
    'verdict',
    listsOf(plans, tasksOf, bloomWeight),
    jobs,
  );
  let ok = true;
  for (const plan of plans) {
    const found = (kind: Task['kind'], k: number): unknown =>
      results.get(
        [...results.keys()].find(
          (t) => t.kind === kind && t.id === plan.id && t.phase === String(k),
        )!,
      );
    const states = Array.from(
      { length: plan.states },
      (_, k) => found('open', k) as OpennessResult,
    );
    const holds = Array.from({ length: plan.states - 1 }, (_, j) => found('hold', j) as string);
    const path = bakedPath(plan.id, 'openness');
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, `${JSON.stringify(opennessFile(plan.id, plan.hash, states, holds))}\n`);
    const gz = gzipKb(path);
    const over = gz > BUDGET_KB.openness;
    if (over) ok = false;
    console.log(
      `${plan.id}: openness of ${plan.states} resting states, ` +
        `${(statSync(path).size / 1024).toFixed(1)} KB (${gz.toFixed(1)} KB gzipped)` +
        (over ? ' OVER BUDGET' : ''),
    );
    const frame = [...results].find(([t]) => t.kind === 'frame' && t.id === plan.id)![1];
    const { rest, motion } = frame as BakedFraming;
    const framePath = bakedPath(plan.id, 'framing');
    writeFileSync(framePath, `${JSON.stringify(frame)}\n`);
    const frameGz = gzipKb(framePath);
    const frameOver = frameGz > BUDGET_KB.framing;
    if (frameOver) ok = false;
    // Sixteen characters a corner (`framingSets.ts`).
    const corners = [...rest, ...motion].reduce((n, set) => n + set.length / 16, 0);
    console.log(
      `${plan.id}: ${corners} framing corners for ${rest.length} resting states and ` +
        `${motion.length} steps, ${(statSync(framePath).size / 1024).toFixed(1)} KB ` +
        `(${frameGz.toFixed(1)} KB gzipped)${frameOver ? ' OVER BUDGET' : ''}`,
    );
    const cut = sunFault(plan.model, frame as BakedFraming);
    if (cut) {
      ok = false;
      console.error(`${plan.id}: ${cut}`);
    }
    if (!plan.whole) continue;
    const pose = [...results].find(([t]) => t.kind === 'end' && t.id === plan.id)![1];
    const endPath = bakedPath(plan.id, 'finished');
    const end = finishedFile(
      plan.id,
      plan.hash,
      pose as FinishedPose,
      [states.at(-2)!, states.at(-1)!],
      holds.at(-1)!,
      frame as BakedFraming,
    );
    writeFileSync(endPath, `${JSON.stringify(end)}\n`);
    const endGz = gzipKb(endPath);
    const endOver = endGz > BUDGET_KB.finished;
    if (endOver) ok = false;
    console.log(
      `${plan.id}: the finished paper, ${(statSync(endPath).size / 1024).toFixed(1)} KB ` +
        `(${endGz.toFixed(1)} KB gzipped)${endOver ? ' OVER BUDGET' : ''}`,
    );
    if (!plan.published) continue;
    const part = [...results].find(([t]) => t.kind === 'bloom' && t.id === plan.id)![1];
    const bloom: BakedBloom = {
      format: BLOOM_FORMAT,
      model: plan.id,
      hash: plan.hash,
      ...(part as BloomPart),
    };
    const bloomPath = bakedPath(plan.id, 'bloom');
    writeFileSync(bloomPath, `${JSON.stringify(bloom)}\n`);
    const bloomGz = gzipKb(bloomPath);
    const bloomOver = bloomGz > BUDGET_KB.bloom;
    if (bloomOver) ok = false;
    console.log(
      `${plan.id}: the bloom, ${(statSync(bloomPath).size / 1024).toFixed(1)} KB ` +
        `(${bloomGz.toFixed(1)} KB gzipped)${bloomOver ? ' OVER BUDGET' : ''}, drawn strain ` +
        `${(bloom.stats.strain * 100).toFixed(1)}%, ${bloom.stats.thru} facet pairs through each other`,
    );
  }
  return { ok, cpuMs, store };
}

/**
 * Removes the baked motions of every model that has no solved phase now, and any baked file that
 * belongs to no model of the catalog or lies where the model's files are no longer kept.
 */
function removeLeftFiles(plans: ModelPlan[]): void {
  const kept = new Set([
    ...plans.filter((p) => p.solved.length > 0).map((p) => bakedName(p.id, 'motions')),
    ...plans.map((p) => bakedName(p.id, 'openness')),
    ...plans.map((p) => bakedName(p.id, 'framing')),
    ...plans.filter((p) => p.whole).map((p) => bakedName(p.id, 'finished')),
    ...plans.filter((p) => p.published).map((p) => bakedName(p.id, 'bloom')),
  ]);
  for (const name of bakedFiles()) {
    if (!kept.has(name)) {
      rmSync(join(root, name));
      console.log(`removed ${name}`);
    }
  }
}

/** Runs the control and the fixture and measures the models' phases as drawn, on fresh workers. */
async function measureModels(plans: ModelPlan[]): Promise<{
  control: ControlResult;
  fixture: PhaseVerdict;
  models: Record<string, Record<string, VerdictResult & { kept: boolean }>>;
  cpuMs: number;
  loads: number;
  store: Pooled['store'];
}> {
  const controlTask: Task = { kind: 'control', id: 'control', phase: '' };
  const fixtureTask: Task = { kind: 'fixture', id: 'fixture', phase: '' };
  const lists = listsOf(plans, (plan) =>
    plan.moving.map((phase): Task => ({
      kind: 'verdict',
      id: plan.id,
      phase,
      samples,
      poses: !!posesPath,
    })),
  );
  // The control and the fixture first: a pass-through test that has stopped finding crossings, or
  // a measure that no longer sees a wrong motion, would read every phase clean.
  const { results, cpuMs, loads, store, made } = await runTasks(
    'verdict',
    [[controlTask], [fixtureTask], ...lists],
    jobs,
  );
  const models: Record<string, Record<string, VerdictResult & { kept: boolean }>> = {};
  for (const plan of plans) {
    models[plan.id] = {};
    for (const phase of plan.moving) {
      const task = [...results.keys()].find((t) => t.id === plan.id && t.phase === phase)!;
      models[plan.id]![phase] = { ...(results.get(task) as VerdictResult), kept: !made.has(task) };
    }
  }
  return {
    control: results.get(controlTask) as ControlResult,
    fixture: results.get(fixtureTask) as PhaseVerdict,
    models,
    cpuMs,
    loads,
    store,
  };
}

if (process.argv.includes('--clear-store')) {
  clearStore();
  console.log('the store of measures was emptied');
}
const started = performance.now();
const loadBefore = load();
const plans = await plansOf();
// Every worker reads the source as it starts: the code's digest is taken before the first one.
const code = codeDigest();
const tool = toolDigest();
const kept = readOrNull(readVerdicts, 'scripts/verdict.json');
const skipped = unchanged(plans, kept, tool);
const keptInputs = modelDigests();
const todo = plans.filter((p) => !skipped.has(p.id));
if (skipped.size) {
  console.log(
    `unchanged, not solved or measured again: ${[...skipped].join(', ')} ` +
      '(npm run bake -- --all measures every model)',
  );
}
let workersCpu = 0;
let ok = true;

if (samples === undefined) {
  const solved = await solveModels(todo);
  removeLeftFiles(plans);
  workersCpu += solved.cpuMs;
  if (!solved.ok) {
    console.error('bake: a file is over the size or quantization budget');
    ok = false;
  }
  if (codeDigest() !== code) throw stale('while the motions were solved');
  console.log(
    `solved in ${seconds(performance.now() - started)} s (${seconds(solved.cpuMs)} s of processor time)`,
  );
  const shading = performance.now();
  const shaded = await shadeModels(todo);
  workersCpu += shaded.cpuMs;
  if (!shaded.ok) {
    console.error(
      'bake: an openness, framing, finished-paper or bloom file is over the size budget, or a ' +
        'model leaves the shadow map',
    );
    ok = false;
  }
  if (codeDigest() !== code) throw stale('while the openness and the framing sets were computed');
  console.log(
    `openness and framing in ${seconds(performance.now() - shading)} s (${seconds(shaded.cpuMs)} s of processor time); ${storeLine(shaded.store)}`,
  );
}

const digest = sourceDigest();
const measuring = performance.now();
const measured = await measureModels(todo);
workersCpu += measured.cpuMs;
if (sourceDigest() !== digest || codeDigest() !== code) throw stale('while it was measured');
const inputs = modelDigests();
// A skipped model's inputs must be what they were when it was skipped, its baked file included.
if (toolDigest() !== tool || [...skipped].some((id) => inputs[id] !== keptInputs[id])) {
  throw stale('while it was measured');
}

const { control, fixture } = measured;
console.log(
  `control: the pass-through test finds ${control.crossed} crossed pairs on ${control.crossing} of ` +
    `${control.pairs} pose pairs known to cross and ${control.chained} more on a chain of ` +
    `${control.links} calls that changes which paper is at rest, the same by its tree path and ` +
    `its direct loop; the layer measure gives its direct loop's depth on ${control.layers} pair ` +
    `readings, ${control.deep} of them over 0`,
);
console.log(
  `fixture: a fold played in a straight line, known to be wrong, reads thru ${fixture.thru} and ` +
    `strain ${(fixture.strain * 100).toFixed(1)}% as drawn (kept out of scripts/verdict.json)`,
);
const all = Object.entries(measured.models).flatMap(([id, phases]) =>
  Object.entries(phases).map(([key, v]) => ({ id, key, ...v })),
);
const crossing = all.filter((v) => v.thru > 0);
const worst = all.reduce<(typeof all)[number] | null>(
  (a, b) => (a && a.strain >= b.strain ? a : b),
  null,
);
const slowest = all.reduce<(typeof all)[number] | null>(
  (a, b) => (a && a.ms >= b.ms ? a : b),
  null,
);
console.log(
  `verdict: ${all.length} phases as drawn in ${seconds(performance.now() - measuring)} s ` +
    `(${seconds(measured.cpuMs)} s of processor time, ${measured.loads} model loads` +
    (slowest && worst
      ? `, the longest phase ${slowest.id} ${slowest.key} at ${seconds(slowest.ms)} s), ` +
        `${crossing.length} with paper through paper${crossing.length ? ` (${crossing.map((v) => `${v.id} ${v.key}`).join(', ')})` : ''}, ` +
        `largest strain ${(worst.strain * 100).toFixed(2)}% (${worst.id} ${worst.key}), ` +
        `deepest layer on the wrong side ${Math.max(...all.map((v) => v.pen))} layers`
      : ')'),
);

const again = all.filter((v) => !v.kept);
/** Phases named in the line that says which were measured again. */
const NAMED = 40;
console.log(
  storeLine(measured.store) +
    (storeMode === 'use' && again.length > 0 && again.length < all.length
      ? ` (measured: ${again
          .slice(0, NAMED)
          .map((v) => `${v.id} ${v.key}`)
          .join(', ')}${again.length > NAMED ? `, and ${again.length - NAMED} more` : ''})`
      : ''),
);

if (posesPath) {
  const lines = all.map((v) =>
    JSON.stringify({
      id: v.id,
      phase: v.key,
      thru: v.thru,
      strain: v.strain,
      pen: v.pen,
      poses: v.poses,
      kept: v.kept,
    }),
  );
  writeFileSync(posesPath, `${lines.join('\n')}\n`);
}

if (samples === undefined && !ok) {
  // Its readings would let the next bake carry the model over without solving it again.
  console.error('bake: scripts/verdict.json is not written while a model fails the bake');
} else if (samples === undefined) {
  // In catalog order, measured or carried over.
  const models: Verdicts['models'] = {};
  for (const plan of plans) {
    const phases = skipped.has(plan.id) ? kept!.models[plan.id]! : measured.models[plan.id]!;
    const out: Record<string, PhaseVerdict> = {};
    for (const key of plan.moving) {
      const v = phases[key]!;
      // A reading that is not a finite number would be written as null, which the guard cannot
      // judge: nothing is written.
      for (const name of ['thru', 'strain', 'pen'] as const) {
        if (typeof v[name] !== 'number' || !Number.isFinite(v[name])) {
          throw new Error(
            `bake: ${plan.id} ${key} read ${name} as ${String(v[name])}, not a number`,
          );
        }
      }
      out[key] = { thru: v.thru, strain: v.strain, pen: v.pen };
    }
    models[plan.id] = out;
  }
  const verdicts: Verdicts = { digest, inputs, tool, models };
  writeFileSync(verdictPath, `${JSON.stringify(verdicts, null, 2)}\n`);
  await writeSteps();
  console.log(
    `wrote scripts/verdict.json (${todo.length} models measured, ${skipped.size} carried over); ` +
      'npm run guard judges it',
  );
} else {
  const differing = all.filter((v) => {
    const k = kept?.models[v.id]?.[v.key];
    return !k || k.thru !== v.thru || k.strain !== v.strain || k.pen !== v.pen;
  });
  for (const v of differing) {
    const k = kept?.models[v.id]?.[v.key];
    console.log(
      `${v.id} ${v.key}: thru ${v.thru}, strain ${v.strain}, pen ${v.pen} (scripts/verdict.json: ${k ? `thru ${k.thru}, strain ${k.strain}, pen ${k.pen}` : 'none'})`,
    );
  }
  console.log(
    `at ${samples} samples ${differing.length} of ${all.length} readings differ from ` +
      'scripts/verdict.json; nothing written',
  );
}

if (storeMode !== 'off') console.log(`the store of measures holds ${pruneStore()}`);
const own = process.cpuUsage();
console.log(
  `bake: ${seconds(performance.now() - started)} s, ` +
    `${seconds(workersCpu + (own.user + own.system) / 1000)} s of processor time on ${jobs} workers; ` +
    `load average ${loadBefore} before, ${load()} after`,
);
if (!ok) process.exitCode = 1;
