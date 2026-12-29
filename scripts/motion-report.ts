// Motion metrics per phase, sampled from `poseAt` in Node:
//   node scripts/motion-report.ts [model] [step.phase ...] [--samples=60] [--jobs=6]
//        [--out=<folder>]
// (all models when none is named, all phases when none is listed). Writes motion-<model>.json into
// reports/, or the folder given, when a whole model is measured, and prints a table per step and
// phase. Speeds are in paper units per second at playback speed 1; jerk in paper units per second
// cubed. Phases are measured in separate processes, `--jobs` at a time. The paper plays the baked
// file when it matches the model, as the page does; `--solve` (or no matching file) solves afresh.
import { execFile } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compile } from '../src/engine/compile.ts';
import { TH } from '../src/engine/constants.ts';
import {
  METRIC_BOUNDARY_FRACTION,
  METRIC_BOUNDARY_SAMPLES,
  METRIC_FPS,
  METRIC_JERK_SAMPLES,
  METRIC_PENETRATION_SAMPLES,
  METRIC_THROUGH_MARGIN,
  METRIC_THROUGH_STILL,
  METRIC_SETTLE_FRACTION,
  METRIC_SPEED_WINDOW_S,
} from '../src/engine/metricConstants.ts';
import { isPrepared } from '../src/engine/motion/coarse.ts';
import { cornersOf } from '../src/engine/motion/focus.ts';
import {
  passThrough,
  penetrationOf,
  throughOfDrawn,
  throughRig,
} from '../src/engine/motion/penetration.ts';
import { orderChangingPairs, penetrationRig } from '../src/engine/motion/penetrationPairs.ts';
import { setSolveOnDemand, solvedMotionOf } from '../src/engine/motion/solve.ts';
import { phaseStrain } from '../src/engine/motion/phaseStrain.ts';
import { strainRig } from '../src/engine/motion/strain.ts';
import { poseAt } from '../src/engine/motion/pose.ts';
import { modelTiming } from '../src/engine/motion/timing.ts';
import type { Model } from '../src/engine/types.ts';
import { classOf } from '../src/lab/labFormat.ts';
import { buildPaperMesh } from '../src/engine/mesh/buildMesh.ts';
import { catalog } from '../src/models/index.ts';
import { playBaked } from './verdict.ts';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
setSolveOnDemand(true);

interface PhaseMetrics {
  step: number;
  phase: number;
  class: string;
  durationMs: number;
  /**
   * Deepest layer penetration of the played render mesh in multiples of the local layer gap (TH,
   * or the played spacing of a solve), the playhead where it happens, its depth in paper units
   * and the gap there.
   */
  maxPenetration: number;
  maxPenetrationAt: number;
  maxPenetrationDepth: number;
  maxPenetrationGap: number;
  /**
   * A solved phase: the facet pairs (leaf ids) whose order changes, which the penetration measure
   * skips (they must part and pass round each other).
   */
  orderChanging: [number, number][] | null;
  /** Facet pairs (leaf ids) whose drawn paper passes through each other; null for global phases. */
  crossed: string[] | null;
  /**
   * Largest relative change in an edge's length of the played render mesh (|length / rest − 1|),
   * over every 60 Hz frame of the phase, the playhead where it happens and whether that edge is
   * stretched (+1) or shortened (−1).
   */
  maxStrain: number;
  maxStrainAt: number;
  maxStrainSign: number;
  /** The lowest drawn point over the phase, paper units above the slab (negative: below it). */
  lowest: number;
  /** The most the whole paper is off the slab at any moment: the largest lowest point, paper units. */
  clear: number;
  /** The farthest any drawn vertex moves within 0.02 ms of the phase's start or end, paper units. */
  jump: number;
  boundaryVelocityStart: number;
  boundaryVelocityEnd: number;
  boundaryVelocity: number;
  peakSpeed: number;
  peakJerk: number;
  framesToSettle: number;
}

function report(model: Model, only: string, samples: number): PhaseMetrics[] {
  const timing = modelTiming(model);
  const c = cornersOf(model);
  const n = c.a.length;
  const bufs = [c.a, c.b];
  /** Corner positions at time `tau` ms into a step, written into `out`. */
  const sample = (j: number, tauMs: number, out: Float32Array): void => {
    const f = Math.min(1, Math.max(0, tauMs / timing[j]!.total));
    poseAt(model, j + f, c.layout, out);
  };
  const speedAt = (j: number, tauMs: number): number => {
    const h = (METRIC_SPEED_WINDOW_S * 1000) / 2;
    sample(j, tauMs - h, bufs[0]!);
    sample(j, tauMs + h, bufs[1]!);
    let best = 0;
    for (let k = 0; k < n; k += 3) {
      best = Math.max(
        best,
        Math.hypot(
          bufs[1]![k]! - bufs[0]![k]!,
          bufs[1]![k + 1]! - bufs[0]![k + 1]!,
          bufs[1]![k + 2]! - bufs[0]![k + 2]!,
        ),
      );
    }
    return best / METRIC_SPEED_WINDOW_S;
  };
  // The render mesh at paper scale (sheet = 1 unit), for penetration.
  const mesh = buildPaperMesh(model, 1);
  const strain = strainRig(mesh);
  const through = throughRig(throughOfDrawn(mesh));
  const out: PhaseMetrics[] = [];
  model.steps.forEach((step, j) => {
    step.phases.forEach((ph, i) => {
      if (`${j + 1}.${i + 1}` !== only) return;
      const t0 = timing[j]!.start[i]!;
      const dur = timing[j]!.dur[i]!;
      // Boundary velocity: fastest corner in the first and last 2% of the phase.
      let vStart = 0;
      let vEnd = 0;
      for (let s = 0; s <= METRIC_BOUNDARY_SAMPLES; s++) {
        const w = (s / METRIC_BOUNDARY_SAMPLES) * METRIC_BOUNDARY_FRACTION * dur;
        vStart = Math.max(vStart, speedAt(j, t0 + w));
        vEnd = Math.max(vEnd, speedAt(j, t0 + dur - w));
      }
      // Peak jerk and speed from evenly spaced samples across the phase.
      const m = METRIC_JERK_SAMPLES;
      const dt = dur / 1000 / m;
      const xs: Float32Array[] = [];
      for (let s = 0; s <= m; s++) {
        const x = new Float32Array(n);
        sample(j, t0 + (s / m) * dur, x);
        xs.push(x);
      }
      const speeds: number[] = [];
      let peakSpeed = 0;
      for (let s = 0; s < m; s++) {
        let best = 0;
        for (let k = 0; k < n; k += 3) {
          best = Math.max(
            best,
            Math.hypot(
              xs[s + 1]![k]! - xs[s]![k]!,
              xs[s + 1]![k + 1]! - xs[s]![k + 1]!,
              xs[s + 1]![k + 2]! - xs[s]![k + 2]!,
            ),
          );
        }
        speeds.push(best / dt);
        peakSpeed = Math.max(peakSpeed, best / dt);
      }
      let peakJerk = 0;
      for (let s = 1; s < m - 1; s++) {
        for (let k = 0; k < n; k++) {
          // Acceleration at samples s and s + 1 (second differences), then their change.
          const a0 = (xs[s + 1]![k]! - 2 * xs[s]![k]! + xs[s - 1]![k]!) / (dt * dt);
          const a1 = (xs[s + 2]![k]! - 2 * xs[s + 1]![k]! + xs[s]![k]!) / (dt * dt);
          peakJerk = Math.max(peakJerk, Math.abs(a1 - a0) / dt);
        }
      }
      // Penetration: the render mesh posed at even moments of the phase, as it is drawn, in
      // multiples of the local layer gap.
      const sm = isPrepared(ph.transition) ? solvedMotionOf(model, ph) : null;
      const rig = penetrationRig(model, ph, mesh);
      let pen = 0;
      let penDepth = 0;
      let penGap = TH;
      let penAt = j + t0 / timing[j]!.total;
      let lowest = Infinity;
      let clear = 0;
      // The direct test (every phase but global ones, which are rigid): paper passing through
      // paper between samples, any pair.
      const direct = ph.transition.kind !== 'global' && ph.transition.kind !== 'none';
      const crossed = new Set<string>();
      const prev = new Float32Array(mesh.positions.length);
      for (let s = 0; s <= samples; s++) {
        const t = s / samples;
        const p = j + (t0 + t * dur) / timing[j]!.total;
        poseAt(model, Math.min(j + 1, p), mesh, mesh.positions);
        if (direct && s > 0) {
          for (const x of passThrough(
            through,
            prev,
            mesh.positions,
            METRIC_THROUGH_MARGIN,
            METRIC_THROUGH_STILL,
          ))
            crossed.add([mesh.facets[x.f]!, mesh.facets[x.g]!].toSorted((a, b) => a - b).join('/'));
        }
        prev.set(mesh.positions);
        const r = penetrationOf(rig, mesh);
        const gap = TH;
        if (r.layer / gap > pen) {
          pen = r.layer / gap;
          penDepth = r.layer;
          penGap = gap;
          penAt = p;
        }
        const low = lowestOf(mesh);
        lowest = Math.min(lowest, low);
        clear = Math.max(clear, low);
      }
      // The two ends: no vertex may leap as the phase takes over or hands on.
      let jump = 0;
      for (const at of [t0, t0 + dur]) {
        const f = (d: number): number => Math.min(1, Math.max(0, (at + d) / timing[j]!.total));
        poseAt(model, j + f(-0.01), mesh, prev);
        poseAt(model, j + f(0.01), mesh, mesh.positions);
        for (let k = 0; k < prev.length; k++)
          jump = Math.max(jump, Math.abs(mesh.positions[k]! - prev[k]!));
      }
      // Strain: the render mesh posed at every 60 Hz frame of the phase, both ends included.
      const str = phaseStrain(model, j, i, mesh, strain);
      // Frames to settle: how long the paper creeps below the settle fraction of its peak speed
      // before the phase ends, in 60 Hz frames.
      let creep = 0;
      for (let s = m - 1; s >= 0 && speeds[s]! <= peakSpeed * METRIC_SETTLE_FRACTION; s--) creep++;
      out.push({
        step: j + 1,
        phase: i + 1,
        class: classOf(ph.transition),
        durationMs: dur,
        maxPenetration: pen,
        maxPenetrationAt: penAt,
        maxPenetrationDepth: penDepth,
        maxPenetrationGap: penGap,
        maxStrain: str.value,
        maxStrainAt: str.at,
        maxStrainSign: str.sign,
        orderChanging: sm ? orderChangingPairs(model, ph) : null,
        crossed: direct ? [...crossed] : null,
        lowest,
        clear,
        jump,
        boundaryVelocityStart: vStart,
        boundaryVelocityEnd: vEnd,
        boundaryVelocity: Math.max(vStart, vEnd),
        peakSpeed,
        peakJerk,
        framesToSettle: Math.round(creep * dt * METRIC_FPS),
      });
    });
  });
  return out;
}

/** Height of the lowest of the paper's own vertices in the posed mesh above the slab, paper units. */
function lowestOf(mesh: {
  positions: Float32Array;
  ownVertices: number;
  baseMeters: number;
  sheetMeters: number;
}) {
  let low = Infinity;
  for (let i = 1; i < mesh.ownVertices * 3; i += 3) low = Math.min(low, mesh.positions[i]!);
  return (low - mesh.baseMeters) / mesh.sheetMeters;
}

const args = process.argv.slice(2);
const flags = args.filter((a) => a.startsWith('--'));
const [only, ...named] = args.filter((a) => !a.startsWith('--'));
const part = flags.includes('--part');
const number = (name: string, or: number): number =>
  Number(flags.find((a) => a.startsWith(`--${name}=`))?.split('=')[1] ?? or);

/** Measures one phase in a process of its own. */
const measure = (id: string, name: string): Promise<PhaseMetrics[]> =>
  new Promise((done, fail) => {
    const argv = [fileURLToPath(import.meta.url), id, name, '--part', ...flags];
    execFile(process.execPath, argv, { maxBuffer: 1 << 26 }, (error, out, err) => {
      if (err) process.stderr.write(err);
      if (error) fail(error);
      else done(JSON.parse(out) as PhaseMetrics[]);
    });
  });

let ran = 0;
for (const entry of catalog) {
  if (only && entry.id !== only) continue;
  const { definition, meta } = await entry.load();
  const model = compile(definition, meta);
  if (part) {
    if (!flags.includes('--solve') && !playBaked(model))
      console.error(`${model.id}: the baked file is stale; solving afresh`);
    const rows = report(model, named[0]!, number('samples', METRIC_PENETRATION_SAMPLES));
    process.stdout.write(JSON.stringify(rows));
    ran++;
    continue;
  }
  const names = model.steps
    .flatMap((s, j) => s.phases.map((_, i) => `${j + 1}.${i + 1}`))
    .filter((x) => !named.length || named.includes(x));
  const found = new Map<string, PhaseMetrics[]>();
  const queue = [...names];
  await Promise.all(
    Array.from({ length: number('jobs', 6) }, async () => {
      for (let x = queue.shift(); x; x = queue.shift()) found.set(x, await measure(entry.id, x));
    }),
  );
  const rows = names.flatMap((x) => found.get(x)!);
  if (!named.length) {
    const given = flags.find((f) => f.startsWith('--out='))?.slice('--out='.length);
    const dir = resolve(root, given ?? 'reports');
    mkdirSync(dir, { recursive: true });
    writeFileSync(
      join(dir, `motion-${entry.id}.json`),
      `${JSON.stringify({ model: entry.id, units: 'paper units, seconds; maxPenetration in layer gaps; maxStrain relative', phases: rows }, null, 2)}\n`,
    );
  }
  console.log(`\n${entry.id}`);
  console.log(
    'step.ph  class             ms  pen/gap  pen 1e-5     at  thru  strain %     at  low 1e-5  clear 1e-5  jump 1e-5  bound v   peak v  peak jerk  settle',
  );
  for (const r of rows) {
    console.log(
      `${`${r.step}.${r.phase}`.padEnd(7)}  ${r.class.padEnd(14)} ${r.durationMs.toFixed(0).padStart(5)}  ` +
        `${r.maxPenetration.toFixed(2).padStart(7)}  ${(r.maxPenetrationDepth * 1e5).toFixed(1).padStart(8)}  ${r.maxPenetrationAt.toFixed(3).padStart(6)}  ` +
        `${r.crossed === null ? '    ' : String(r.crossed.length).padStart(4)}  ` +
        `${(r.maxStrain < 5e-6 ? 0 : r.maxStrainSign * r.maxStrain * 100).toFixed(3).padStart(8)}  ${r.maxStrainAt.toFixed(3).padStart(6)}  ` +
        `${(r.lowest * 1e5).toFixed(1).padStart(8)}  ${(r.clear * 1e5).toFixed(1).padStart(10)}  ${(r.jump * 1e5).toFixed(2).padStart(9)}  ` +
        `${r.boundaryVelocity.toFixed(4).padStart(8)}  ` +
        `${r.peakSpeed.toFixed(3).padStart(7)}  ${r.peakJerk.toFixed(1).padStart(9)}  ${String(r.framesToSettle).padStart(5)}`,
    );
  }
  for (const r of rows) {
    if (!r.crossed?.length) continue;
    console.log(
      `${r.step}.${r.phase} passes through (${r.crossed.length}): ${r.crossed.join(' ')}`,
    );
  }
  for (const r of rows) {
    if (!r.orderChanging?.length) continue;
    const pairs = r.orderChanging.map(([f, g]) => `${f}/${g}`).join(' ');
    console.log(`${r.step}.${r.phase} order changes (${r.orderChanging.length}): ${pairs}`);
  }
  ran++;
}
if (!ran) {
  console.error(`no model '${only ?? ''}' in the catalog`);
  process.exit(1);
}
