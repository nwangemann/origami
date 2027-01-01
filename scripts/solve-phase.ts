// Drives the solved-motion solver over one model's solved phases in Node and
// prints the coarse mesh and the residual of each frame:
//   node scripts/solve-phase.ts <model> [step.phase] [--every N] [--linear]
// Targets follow the phase's schedule (all changed creases together on e(t) unless the
// phase stages them), the frames are smoothed, and the played motion (exact-end blends, slab lift)
// is measured: end speeds, depth below the floor, and the baked format's round-trip error.
// `--linear` drives the bare solver with linear targets instead.
import { compile } from '../src/engine/compile.ts';
import {
  METRIC_BOUNDARY_FRACTION,
  METRIC_BOUNDARY_SAMPLES,
  METRIC_JERK_SAMPLES,
  METRIC_SPEED_WINDOW_S,
} from '../src/engine/metricConstants.ts';
import { apply } from '../src/engine/geom/iso.ts';
import { xfOf } from '../src/engine/state.ts';
import { isPrepared, phaseView } from '../src/engine/motion/coarse.ts';
import { DEFAULT_PBD_OPTIONS, solvePhaseLinear } from '../src/engine/motion/pbd.ts';
import { roundTripError } from '../src/engine/motion/baked.ts';
import { modelTiming } from '../src/engine/motion/timing.ts';
import { pbdMeshOf, playedCoarseAt } from '../src/engine/motion/prepared.ts';
import { setSolveOnDemand, solvePhase } from '../src/engine/motion/solve.ts';
import { catalog } from '../src/models/index.ts';

setSolveOnDemand(true);
const args = process.argv.slice(2);
const id = args[0];
if (!id) throw new Error('usage: node scripts/solve-phase.ts <model> [step.phase]');
const only = args[1] && /^\d+\.\d+$/.test(args[1]) ? args[1] : null;
const linear = args.includes('--linear');
const every = Number(args[args.indexOf('--every') + 1]) || 6;
const options = DEFAULT_PBD_OPTIONS;
const entry = catalog.find((e) => e.id === id);
if (!entry) throw new Error(`no model '${id}'`);
const { definition, meta } = await entry.load();
const model = compile(definition, meta);
console.log(
  `${id}: ${model.finalLeaves.length} final facets; each solved phase on its own coarse mesh`,
);
console.log(`options: ${options.substeps} substeps × ${options.iterations} iterations`);
const deg = (r: number): string => ((r * 180) / Math.PI).toFixed(2).padStart(7);
const sci = (x: number): string => x.toExponential(2).padStart(9);
model.steps.forEach((step, j) => {
  step.phases.forEach((ph, i) => {
    if (!isPrepared(ph.transition)) return;
    const tag = `${j + 1}.${i + 1}`;
    if (only && only !== tag) return;
    // The phase's coarse mesh: its facets as they are at that phase (built and timed here).
    const tb = performance.now();
    const mesh = pbdMeshOf(model, ph);
    const buildMs = performance.now() - tb;
    const view = phaseView(model, ph);
    const c = mesh.counts;
    console.log(
      `\nstep ${tag}: coarse mesh ${mesh.facets.length} facets (from ${model.finalLeaves.length} final), ` +
        `${mesh.vertexCount} vertices, ${mesh.triFacet.length} triangles, ` +
        `edges ${c.crease} crease / ${c.boundary} boundary / ${c.diagonal} diagonal, ` +
        `${c.tJunctions} T-junctions; center vertices in facets [${mesh.centered.join(', ')}]; ` +
        `built in ${buildMs.toFixed(1)} ms`,
    );
    const m = linear ? null : solvePhase(model, mesh, ph, options);
    const run = m ?? solvePhaseLinear(view.model, mesh, view.phase, options);
    const p = run.problem;
    console.log(
      `step ${tag} ${ph.op.kind}: ${[...p.changed].filter((x) => x).length} changing crease edges, ` +
        `${p.pinned} pinned (${p.pinRule}), ${run.ms.toFixed(0)} ms for ${run.frameCount} frames`,
    );
    console.log(' frame    t   length   crease°    flat°');
    let worst = { length: 0, crease: 0, flat: 0 };
    for (let k = 0; k < run.frameCount; k++) {
      worst = {
        length: Math.max(worst.length, run.length[k]!),
        crease: Math.max(worst.crease, run.crease[k]!),
        flat: Math.max(worst.flat, run.flat[k]!),
      };
      if (k % every !== 0 && k !== run.frameCount - 1) continue;
      console.log(
        `${String(k).padStart(6)} ${(k / (run.frameCount - 1)).toFixed(3)} ${sci(run.length[k]!)} ` +
          `${deg(run.crease[k]!)} ${deg(run.flat[k]!)}`,
      );
    }
    console.log(`   max       ${sci(worst.length)} ${deg(worst.crease)} ${deg(worst.flat)}`);
    // How far the last frame lies from the `to` state in the plane (heights aside).
    const nV = mesh.vertexCount;
    const last = (run.frameCount - 1) * nV * 3;
    let gap = 0;
    for (let v = 0; v < nV; v++) {
      const k = mesh.vertFacetStart[v]!;
      const fid = mesh.facets[mesh.vertFacets[k]!]!;
      const q = apply(xfOf(view.phase.to, fid), [mesh.paper[v * 2]!, mesh.paper[v * 2 + 1]!]);
      gap = Math.max(
        gap,
        Math.hypot(run.frames[last + v * 3]! - q[0], run.frames[last + v * 3 + 1]! - q[1]),
      );
    }
    console.log(
      `   last frame vs the \`to\` state in the plane: ${gap.toExponential(2)} paper units`,
    );
    if (!m) return;
    // Played speeds (blends and lift applied) in paper units per second over the phase's duration.
    const a = new Float64Array(nV * 3);
    const b = new Float64Array(nV * 3);
    const dur = modelTiming(model)[j]!.dur[i]! / 1000;
    const h = METRIC_SPEED_WINDOW_S / 2 / dur;
    const speed = (t: number): number => {
      playedCoarseAt(m, Math.max(0, t - h), a);
      playedCoarseAt(m, Math.min(1, t + h), b);
      let best = 0;
      for (let q = 0; q < a.length; q += 3) {
        best = Math.max(
          best,
          Math.hypot(b[q]! - a[q]!, b[q + 1]! - a[q + 1]!, b[q + 2]! - a[q + 2]!),
        );
      }
      return best / ((Math.min(1, t + h) - Math.max(0, t - h)) * dur);
    };
    let vStart = 0;
    let vEnd = 0;
    let peak = 0;
    for (let q = 0; q <= METRIC_BOUNDARY_SAMPLES; q++) {
      const w = (q / METRIC_BOUNDARY_SAMPLES) * METRIC_BOUNDARY_FRACTION;
      vStart = Math.max(vStart, speed(w));
      vEnd = Math.max(vEnd, speed(1 - w));
    }
    for (let q = 0; q <= METRIC_JERK_SAMPLES; q++)
      peak = Math.max(peak, speed(q / METRIC_JERK_SAMPLES));
    // Exactness of the ends: the played pose at t = 0 and 1 against the exact coarse poses.
    playedCoarseAt(m, 0, a);
    playedCoarseAt(m, 1, b);
    let e0 = 0;
    let e1 = 0;
    for (let q = 0; q < a.length; q++) {
      e0 = Math.max(e0, Math.abs(a[q]! - m.problem.start[q]!));
      e1 = Math.max(e1, Math.abs(b[q]! - m.problem.end[q]!));
    }
    console.log(
      `   played: end speeds ${vStart.toExponential(2)} / ${vEnd.toExponential(2)} (peak ${peak.toFixed(3)}) /s; ` +
        `ends off by ${e0.toExponential(1)} / ${e1.toExponential(1)}`,
    );
    console.log(
      `   slab lift A ${m.lift.toFixed(4)}; below its floor ${m.slab.toExponential(1)}; ` +
        `sound ${m.sound}; ${m.ms.toFixed(0)} ms`,
    );
    console.log(`   baked round trip: max error ${roundTripError(m).toExponential(2)} paper units`);
  });
});
