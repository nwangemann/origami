// The proof that `passThrough` finds the same crossings through its box trees (given a rig) as
// by its direct loop (given a mesh): both run on the same pose pairs of the drawn mesh and their
// lists are compared entry by entry. After every call it also checks the rig's trees: each
// triangle inside a facet's range sits in exactly one leaf of the tree it belongs to, no other
// triangle is in a tree, and every node's box holds its triangles' boxes.
//
//   node scripts/verdict-prove.ts [--jobs=N] [--samples=N]   everything below, in parallel
//   node scripts/verdict-prove.ts phase <model> <step.phase> [--samples=N]
//       every pair of consecutive moments of a phase, as the drawn verdict takes them
//   node scripts/verdict-prove.ts jump <model> [--gaps=0.4,1.3]
//       poses that far apart on the playhead: paper moved straight through paper, on purpose
//   node scripts/verdict-prove.ts synthetic <model> [--rounds=N] [--seed=N]
//       pairs the engine never makes, one rig kept throughout: facets frozen at random, single
//       vertices moved, chains in which each call starts where the last ended while the frozen
//       set stays, grows and shrinks, a call repeated or an unrelated one between two links, the
//       same pose twice, -0 and NaN in coordinates, and a mesh whose last facet is left out, so
//       that its triangles lie outside every facet's range
//   node scripts/verdict-prove.ts poses <file> [--jobs=N]
//       a different proof: that the bake's workers, which measure many phases in one process,
//       measured the paper a fresh process sees. <file> is what `node scripts/bake.ts
//       --poses=<file>` wrote, a fingerprint per phase of every pose it was measured at; each
//       phase is measured again alone in a process of its own (`pose <model> <step.phase>`) and
//       the fingerprints and readings are compared
// Each part prints one line of JSON; `differ` and `treeFaults` must be 0. The whole run costs
// about an hour of processor time, nearly all of it the direct loop, and exits non-zero on any
// difference. It writes nothing. Run it after a change to `passThrough` or the box tree.
import { execFile } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { compile } from '../src/engine/compile.ts';
import {
  METRIC_PENETRATION_SAMPLES,
  METRIC_THROUGH_MARGIN,
  METRIC_THROUGH_STILL,
} from '../src/engine/metricConstants.ts';
import {
  passThrough,
  throughOfDrawn,
  throughRig,
  type ThroughMesh,
  type ThroughRig,
} from '../src/engine/motion/penetration.ts';
import { poseAt } from '../src/engine/motion/pose.ts';
import { modelTiming } from '../src/engine/motion/timing.ts';
import { catalog } from '../src/models/index.ts';
import { buildPaperMesh } from '../src/engine/mesh/buildMesh.ts';
import { poseFingerprint } from './bake-pool.ts';
import { contextOf, measurePhase, movingPhases, playBaked } from './verdict.ts';

/** Models the costly parts run fewer rounds on: the direct loop takes seconds a call there. */
const LARGE_TRIANGLES = 30000;
/** Rounds of synthetic pairs on a small model and on a large one. */
const ROUNDS = 40;
const ROUNDS_LARGE = 2;
/** Playhead gaps of the far-apart pairs, in steps, and where they start and how they advance. */
const GAPS = [0.4, 1.3];
const JUMP_FROM = 0.15;
const JUMP_STEP = 0.5;

const args = process.argv.slice(2);
const option = (key: string, fallback: string): string =>
  args.find((a) => a.startsWith(`--${key}=`))?.slice(key.length + 3) ?? fallback;
const plain = args.filter((a) => !a.startsWith('--'));

const cpuMs = (): number => {
  const c = process.cpuUsage();
  return (c.user + c.system) / 1000;
};

async function load(id: string) {
  const entry = catalog.find((e) => e.id === id);
  if (!entry) throw new Error(`no model ${id}`);
  const { definition, meta } = await entry.load();
  const model = compile(definition, meta);
  if (!playBaked(model)) throw new Error(`${id}: the baked file is stale (run npm run bake)`);
  const mesh = buildPaperMesh(model, 1);
  return { model, mesh, through: throughOfDrawn(mesh) };
}

/** Faults in the rig's trees after a call: see the head of this file. */
function treeFaults(rig: ThroughRig): number {
  const { mesh, trees, tb, triMoved } = rig;
  const nT = mesh.tri.length / 3;
  const first = mesh.triStart[0]!;
  const end = mesh.triStart[mesh.facets]!;
  const seen = new Int8Array(nT).fill(-1);
  let faults = 0;
  trees.forEach((tree, w) => {
    if (tree.nodes === 0) return;
    const todo = [0];
    while (todo.length) {
      const node = todo.pop()!;
      const link = tree.link[node * 2]!;
      if (link >= 0) {
        todo.push(link, link + 1);
        // A child's box lies inside its parent's.
        for (const child of [link, link + 1])
          for (let k = 0; k < 3; k++)
            if (
              tree.box[child * 6 + k]! < tree.box[node * 6 + k]! ||
              tree.box[child * 6 + 3 + k]! > tree.box[node * 6 + 3 + k]!
            )
              faults++;
        continue;
      }
      const from = -link - 1;
      for (let q = from; q < from + tree.link[node * 2 + 1]!; q++) {
        const t = tree.order[q]!;
        if (t < first || t >= end || seen[t] !== -1 || triMoved[t] !== 1 - w) faults++;
        seen[t] = w;
        for (let k = 0; k < 3; k++)
          if (
            tb[t * 6 + k]! < tree.box[node * 6 + k]! ||
            tb[t * 6 + 3 + k]! > tree.box[node * 6 + 3 + k]!
          )
            faults++;
      }
    }
  });
  for (let t = 0; t < nT; t++) if ((seen[t] !== -1) !== (t >= first && t < end)) faults++;
  return faults;
}

interface Tally {
  calls: number;
  withCrossings: number;
  crossedPairs: number;
  differ: number;
  kept: number;
  treeFaults: number;
  directMs: number;
  treeMs: number;
}
const tally = (): Tally => ({
  calls: 0,
  withCrossings: 0,
  crossedPairs: 0,
  differ: 0,
  kept: 0,
  treeFaults: 0,
  directMs: 0,
  treeMs: 0,
});

/** Runs both paths on one pose pair and adds the outcome to `t`. */
function compare(
  t: Tally,
  through: ThroughMesh,
  rig: ThroughRig,
  a: Float32Array,
  b: Float32Array,
): void {
  let c = cpuMs();
  const want = passThrough(through, a, b, METRIC_THROUGH_MARGIN, METRIC_THROUGH_STILL);
  t.directMs += cpuMs() - c;
  c = cpuMs();
  const got = passThrough(rig, a, b, METRIC_THROUGH_MARGIN, METRIC_THROUGH_STILL);
  t.treeMs += cpuMs() - c;
  t.calls++;
  t.crossedPairs += want.length;
  if (want.length) t.withCrossings++;
  if (rig.kept) t.kept++;
  if (want.length !== got.length || want.some((w, k) => w.f !== got[k]!.f || w.g !== got[k]!.g))
    t.differ++;
  t.treeFaults += treeFaults(rig);
}

const rounded = (t: Tally) => ({
  ...t,
  directMs: Math.round(t.directMs),
  treeMs: Math.round(t.treeMs),
});

async function provePhase(id: string, name: string, samples: number) {
  const { model, mesh, through } = await load(id);
  const [step, phase] = name.split('.').map(Number) as [number, number];
  const j = step - 1;
  const timing = modelTiming(model)[j]!;
  const t0 = timing.start[phase - 1]!;
  const dur = timing.dur[phase - 1]!;
  const rig = throughRig(through);
  const prev = new Float32Array(mesh.positions.length);
  const t = tally();
  for (let s = 0; s <= samples; s++) {
    const p = j + (t0 + (s / samples) * dur) / timing.total;
    poseAt(model, Math.min(j + 1, p), mesh, mesh.positions);
    if (s > 0) compare(t, through, rig, prev, mesh.positions);
    prev.set(mesh.positions);
  }
  return { part: 'phase', id, phase: name, samples, ...rounded(t) };
}

async function proveJump(id: string, gaps: number[]) {
  const { model, mesh, through } = await load(id);
  const rig = throughRig(through);
  const a = new Float32Array(mesh.positions.length);
  const t = tally();
  for (const gap of gaps) {
    for (let p = JUMP_FROM; p + gap <= model.steps.length; p += JUMP_STEP) {
      poseAt(model, p, mesh, mesh.positions);
      a.set(mesh.positions);
      poseAt(model, p + gap, mesh, mesh.positions);
      compare(t, through, rig, a, mesh.positions);
    }
  }
  return { part: 'jump', id, gaps, ...rounded(t) };
}

async function proveSynthetic(id: string, rounds: number, firstSeed: number) {
  const { model, mesh, through } = await load(id);
  let seed = firstSeed;
  const rnd = (): number => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const steps = model.steps.length;
  const nF = through.facets;
  const rig = throughRig(through);
  // The same mesh without its last facet: that facet's triangles are then outside every range.
  const less: ThroughMesh = {
    ...through,
    facets: nF - 1,
    vertStart: through.vertStart.slice(0, nF),
    triStart: through.triStart.slice(0, nF),
  };
  const lessRig = throughRig(less);
  const poseOf = (p: number): Float32Array => {
    poseAt(model, Math.max(0, Math.min(steps, p)), mesh, mesh.positions);
    return Float32Array.from(mesh.positions);
  };
  const freeze = (a: Float32Array, b: Float32Array, set: Set<number>): Float32Array => {
    const out = Float32Array.from(b);
    for (const f of set)
      for (let i = through.vertStart[f]!; i < through.vertStart[f + 1]!; i++) {
        const v = through.verts[i]! * 3;
        out[v] = a[v]!;
        out[v + 1] = a[v + 1]!;
        out[v + 2] = a[v + 2]!;
      }
    return out;
  };
  const someFacets = (share: number): Set<number> => {
    const s = new Set<number>();
    for (let f = 0; f < nF; f++) if (rnd() < share) s.add(f);
    return s;
  };
  const kinds: Record<string, Tally> = {};
  const check = (kind: string, a: Float32Array, b: Float32Array): void =>
    compare((kinds[kind] ??= tally()), through, rig, a, b);
  for (let r = 0; r < rounds; r++) {
    const p = rnd() * (steps - 0.5);
    const gap = [0.01, 0.03, 0.1, 0.4][Math.floor(rnd() * 4)]!;
    const a = poseOf(p);
    const b = poseOf(p + gap);
    check('frozen', a, freeze(a, b, someFacets(rnd())));
    const jit = Float32Array.from(rnd() < 0.5 ? a : b);
    for (let k = 0; k < 200; k++) {
      const v = Math.floor(rnd() * mesh.ownVertices) * 3;
      for (let c = 0; c < 3; c++) jit[v + c]! += (rnd() - 0.5) * 0.02;
    }
    check('jitter', a, jit);
    const still = someFacets(0.5);
    let from = a;
    for (let s = 1; s <= 5; s++) {
      if (s === 3) for (let f = 0; f < nF; f++) if (rnd() < 0.2) still.add(f);
      if (s === 5) for (const f of still) if (rnd() < 0.3) still.delete(f);
      const to = freeze(from, poseOf(p + (gap * s) / 5 + 0.05 * s), still);
      check('chain', from, to);
      if (rnd() < 0.3) check('chain-break', b, jit);
      if (rnd() < 0.3) check('chain-repeat', from, to);
      from = to;
    }
    check('same', from, from);
    check('after-same', from, b);
    const odd = Float32Array.from(b);
    for (let k = 0; k < 20; k++) odd[Math.floor(rnd() * odd.length)] = k % 2 ? NaN : -0;
    check('odd', a, odd);
    check('odd-still', odd, odd);
    check('odd-chain', odd, a);
    compare((kinds.outside ??= tally()), less, lessRig, a, b);
    compare(kinds.outside, less, lessRig, b, jit);
  }
  const all = tally();
  for (const t of Object.values(kinds))
    for (const key of Object.keys(all) as (keyof Tally)[]) all[key] += t[key];
  return {
    part: 'synthetic',
    id,
    rounds,
    seed: firstSeed,
    ...rounded(all),
    kinds: Object.fromEntries(Object.entries(kinds).map(([k, t]) => [k, rounded(t)])),
  };
}

interface PoseLine {
  id: string;
  phase: string;
  thru: number;
  strain: number;
  poses: string;
}

/** One phase measured alone in this process, with the fingerprint of its poses. */
async function posesOf(id: string, name: string): Promise<PoseLine> {
  const context = await contextOf(id);
  const [step, phase] = name.split('.').map(Number) as [number, number];
  const print = poseFingerprint(context.mesh.positions, context.mesh.ownVertices * 3);
  const reading = measurePhase(context, step - 1, phase - 1, { posed: print.add });
  return { id, phase: name, ...reading, poses: print.done() };
}

/** Every phase of the bake's fingerprint file against a fresh process of its own. */
async function provePoses(file: string, jobs: number) {
  const lines = readFileSync(file, 'utf8')
    .trim()
    .split('\n')
    .map((l) => JSON.parse(l) as PoseLine);
  const work = [...lines];
  let differ = 0;
  const self = fileURLToPath(import.meta.url);
  await Promise.all(
    Array.from({ length: jobs }, async () => {
      for (let x = work.shift(); x; x = work.shift()) {
        const want = x;
        const got = await new Promise<PoseLine>((done, fail) =>
          execFile(process.execPath, [self, 'pose', want.id, want.phase], (error, out, err) => {
            if (err) process.stderr.write(err);
            if (error) fail(error);
            else done(JSON.parse(out) as PoseLine);
          }),
        );
        if (got.poses !== want.poses || got.thru !== want.thru || got.strain !== want.strain) {
          differ++;
          console.log(`differs: ${JSON.stringify(want)} in the bake, ${JSON.stringify(got)} alone`);
        }
      }
    }),
  );
  console.log(JSON.stringify({ part: 'poses', phases: lines.length, differ }));
  if (differ > 0 || lines.length === 0) {
    console.error('verdict-prove: the bake did not measure what a fresh process measures');
    process.exitCode = 1;
  }
}

const run = (argv: string[]): Promise<Tally & { part: string }> =>
  new Promise((done, fail) => {
    const self = fileURLToPath(import.meta.url);
    execFile(process.execPath, [self, ...argv], { maxBuffer: 1 << 22 }, (error, out, err) => {
      if (err) process.stderr.write(err);
      if (error) fail(error);
      else {
        process.stdout.write(out);
        done(JSON.parse(out) as Tally & { part: string });
      }
    });
  });

async function proveAll(jobs: number, samples: number) {
  // Each model's triangle count orders the work (largest first) and sets its rounds.
  const models: { id: string; triangles: number; phases: string[] }[] = [];
  for (const entry of catalog) {
    const { model, through } = await load(entry.id);
    if (through.triStart[0] !== 0 || through.triStart[through.facets]! * 3 !== through.tri.length)
      console.log(`${entry.id}: some triangles lie outside every facet's range`);
    models.push({
      id: entry.id,
      triangles: through.tri.length / 3,
      phases: movingPhases(model),
    });
  }
  models.sort((a, b) => b.triangles - a.triangles);
  const work: string[][] = [];
  for (const m of models) {
    for (const name of m.phases) work.push(['phase', m.id, name, `--samples=${samples}`]);
    for (const gap of GAPS) work.push(['jump', m.id, `--gaps=${gap}`]);
    const rounds = m.triangles > LARGE_TRIANGLES ? ROUNDS_LARGE : ROUNDS;
    work.push(['synthetic', m.id, `--rounds=${rounds}`]);
  }
  const sum: Record<string, Tally & { parts: number }> = {};
  await Promise.all(
    Array.from({ length: jobs }, async () => {
      for (let x = work.shift(); x; x = work.shift()) {
        const r = await run(x);
        const s = (sum[r.part] ??= { ...tally(), parts: 0 });
        s.parts++;
        for (const key of Object.keys(tally()) as (keyof Tally)[]) s[key] += r[key];
      }
    }),
  );
  console.log(JSON.stringify({ part: 'all', samples, sum }));
  if (Object.values(sum).some((s) => s.differ > 0 || s.treeFaults > 0)) {
    console.error('verdict-prove: the tree path and the direct loop differ');
    process.exitCode = 1;
  }
}

const samples = Number(option('samples', String(METRIC_PENETRATION_SAMPLES)));
if (plain[0] === 'phase' && plain[1] && plain[2]) {
  process.stdout.write(`${JSON.stringify(await provePhase(plain[1], plain[2], samples))}\n`);
} else if (plain[0] === 'jump' && plain[1]) {
  const gaps = option('gaps', GAPS.join(',')).split(',').map(Number);
  process.stdout.write(`${JSON.stringify(await proveJump(plain[1], gaps))}\n`);
} else if (plain[0] === 'synthetic' && plain[1]) {
  const rounds = Number(option('rounds', String(ROUNDS)));
  const seed = Number(option('seed', '1'));
  process.stdout.write(`${JSON.stringify(await proveSynthetic(plain[1], rounds, seed))}\n`);
} else if (plain[0] === 'pose' && plain[1] && plain[2]) {
  process.stdout.write(`${JSON.stringify(await posesOf(plain[1], plain[2]))}\n`);
} else if (plain[0] === 'poses' && plain[1]) {
  await provePoses(
    plain[1],
    Number(option('jobs', String(Math.max(1, availableParallelism() - 2)))),
  );
} else if (plain.length === 0) {
  await proveAll(Number(option('jobs', String(Math.max(1, availableParallelism() - 2)))), samples);
} else {
  console.error(
    'usage: node scripts/verdict-prove.ts [phase|jump|synthetic <model> ...] | poses <file>',
  );
  process.exit(1);
}
