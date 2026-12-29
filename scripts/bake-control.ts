// The bake's standing control. Every phase of the catalog reads no paper through paper, so the
// readings alone cannot tell a pass-through test that works from one that has stopped finding
// anything. This runs the test on pose pairs known to cross: the outside reverse fold's motion
// taken in a few large strides and compared across one or more of them, so that paper moves
// straight through paper. The tree path of `passThrough` (the one the
// drawn verdict uses) must return the direct loop's list on every pair, entry by entry, and the
// pairs must hold at least the crossings counted when the control was set.
//
// The tree path keeps planes, boxes and a tree of the unmoved triangles from one call to the
// next, and the pairs above never make it use them with a different set of triangles at rest.
// So the control goes on, on the same rig, with a chain of calls that each start where the last
// ended: out in one stride; back with the facets that were crossed held where they are; on with
// those let go and the others held; and the same once more, which is the one call that keeps
// the tree. Each link must again return the direct loop's list, the chain must hold the
// crossings counted when it was set, and the tree must be kept on the last link only.
//
// The layer measure has a fast path too: `penetrationOf` finds depths through a grid and carries
// them from pose to pose, and must return what the direct loop (`penetrationOfDirect`) does for
// every pair of facets, on the same strides. Paper in order reads a depth of 0 on every pair, which
// a measure that found nothing would read too, so the strides are read twice: as they are, and with
// every pair's side turned round, where each layer lies as deep on the wrong side as it is apart.
//
// `npm run bake` fails otherwise. The control runs on a worker of its own beside the first
// phases; nothing is written when it fails.
//
// The control shows the tests alone. The known-bad fixture (`runFixture`) shows the whole chain,
// from a motion to a reading: one fold is given a motion known to be wrong, every point going
// in a straight line from where the fold starts to where it ends, and is then measured by
// `measurePhase`, the code that measures every real phase, through the pose and its stacking
// rules at the usual moments. It must read paper through paper, or the bake fails. The fixture
// is a motion in one worker's memory: no baked file holds it, the page never plays it and its
// reading is not written to `scripts/verdict.json`.
//
//   node scripts/bake-control.ts   run both alone and print what they found
import { fileURLToPath } from 'node:url';
import { compile } from '../src/engine/compile.ts';
import { METRIC_THROUGH_MARGIN, METRIC_THROUGH_STILL } from '../src/engine/metricConstants.ts';
import {
  passThrough,
  penetrationOf,
  penetrationOfDirect,
  throughOfDrawn,
  throughRig,
  type PenetrationRig,
  type Through,
  type ThroughMesh,
} from '../src/engine/motion/penetration.ts';
import { penetrationRig } from '../src/engine/motion/penetrationPairs.ts';
import { poseAt } from '../src/engine/motion/pose.ts';
import { modelTiming } from '../src/engine/motion/timing.ts';
import { readySolvedMotion, setSolvedMotion } from '../src/engine/motion/prepared.ts';
import { catalog } from '../src/models/index.ts';
import { buildPaperMesh } from '../src/engine/mesh/buildMesh.ts';
import { contextOf, measurePhase, playBaked, type PhaseVerdict } from './verdict.ts';

/** The phase the control strides through: model, step and phase (1-based). */
const CONTROL_MODEL = 'reverse-outside';
const CONTROL_STEP = 3;
const CONTROL_PHASE = 1;
/** Strides the phase is taken in, and the pairs of moments compared (0 is the phase's start). */
const CONTROL_STRIDES = 6;
const CONTROL_PAIRS: [number, number][] = [
  [0, 5],
  [1, 5],
  [3, 5],
  [3, 4],
];
/** The least the pose pairs must show: crossed facet pairs, summed over them. */
const CONTROL_CROSSED = 37;
/** The chain's strides: out to the first, back to the second, on to the third, then the first. */
const CHAIN_STRIDES: [number, number, number] = [5, 0, 3];
/** The least the chain's links must show: crossed facet pairs, summed over them. */
const CHAIN_CROSSED = 28;
/** The least the layer measure must show with the sides turned round: pair readings over 0. */
const LAYER_DEEP = 46;
/** The phase the known-bad fixture replaces the motion of: model, step and phase (1-based). */
const FIXTURE_MODEL = 'reverse-outside';
const FIXTURE_STEP = 3;
const FIXTURE_PHASE = 1;

export interface ControlResult {
  /** Pose pairs tested, and those with a crossing. */
  pairs: number;
  crossing: number;
  /** Crossed facet pairs, summed over the pose pairs. */
  crossed: number;
  /** The chain on one rig: its links, and the crossed facet pairs summed over them. */
  links: number;
  chained: number;
  /** The layer measure: pair readings compared, and those over 0. */
  layers: number;
  deep: number;
}

/** The facet pairs of two lists are the same, in the same order. */
const sameList = (want: Through[], got: Through[]): boolean =>
  want.length === got.length && want.every((w, k) => w.f === got[k]!.f && w.g === got[k]!.g);

/** Pose `to` with the vertices of `facets` left where they are in `from`. */
function held(
  through: ThroughMesh,
  from: Float32Array,
  to: Float32Array,
  facets: Iterable<number>,
): Float32Array {
  const out = Float32Array.from(to);
  for (const f of facets) {
    for (let i = through.vertStart[f]!; i < through.vertStart[f + 1]!; i++) {
      const v = through.verts[i]! * 3;
      out[v] = from[v]!;
      out[v + 1] = from[v + 1]!;
      out[v + 2] = from[v + 2]!;
    }
  }
  return out;
}

/** Runs the control; throws when the tree path differs from the direct loop or finds too little. */
export async function runControl(): Promise<ControlResult> {
  const entry = catalog.find((e) => e.id === CONTROL_MODEL)!;
  const { definition, meta } = await entry.load();
  const model = compile(definition, meta);
  if (!playBaked(model)) throw new Error(`control: ${CONTROL_MODEL}'s baked file is stale`);
  const mesh = buildPaperMesh(model, 1);
  const through = throughOfDrawn(mesh);
  const rig = throughRig(through);
  const j = CONTROL_STEP - 1;
  const timing = modelTiming(model)[j]!;
  const poses: Float32Array[] = [];
  for (let s = 0; s <= CONTROL_STRIDES; s++) {
    const t =
      timing.start[CONTROL_PHASE - 1]! + (s / CONTROL_STRIDES) * timing.dur[CONTROL_PHASE - 1]!;
    poseAt(model, Math.min(j + 1, j + t / timing.total), mesh, mesh.positions);
    poses.push(Float32Array.from(mesh.positions));
  }
  const pairs = CONTROL_PAIRS;
  const result: ControlResult = {
    pairs: pairs.length,
    crossing: 0,
    crossed: 0,
    links: 0,
    chained: 0,
    layers: 0,
    deep: 0,
  };
  const direct = new Map<string, Through[]>();
  for (const [x, y] of pairs) {
    const want = passThrough(
      through,
      poses[x]!,
      poses[y]!,
      METRIC_THROUGH_MARGIN,
      METRIC_THROUGH_STILL,
    );
    const got = passThrough(rig, poses[x]!, poses[y]!, METRIC_THROUGH_MARGIN, METRIC_THROUGH_STILL);
    direct.set(`${x},${y}`, want);
    if (!sameList(want, got)) {
      throw new Error(
        `control: between strides ${x} and ${y} the tree path of passThrough finds ${got.length} ` +
          `crossed pairs and the direct loop ${want.length}, or other ones`,
      );
    }
    result.crossed += got.length;
    if (got.length) result.crossing++;
  }
  if (result.crossing < pairs.length || result.crossed < CONTROL_CROSSED) {
    throw new Error(
      `control: ${result.crossed} crossed pairs on ${result.crossing} of ${pairs.length} pose ` +
        `pairs, where every pair is known to cross and at least ${CONTROL_CROSSED} in all: ` +
        'passThrough no longer sees paper going through paper (or the control fold changed: ' +
        'count again and say why)',
    );
  }

  // The chain, on the same rig. Each link starts at the pose the last one ended on, so the rig
  // may keep its state; the set of triangles at rest changes from link to link until the last.
  const [out, back, on] = CHAIN_STRIDES;
  const kept: boolean[] = [];
  let from = poses[0]!;
  const link = (name: string, to: Float32Array, known?: Through[]): Through[] => {
    const want =
      known ?? passThrough(through, from, to, METRIC_THROUGH_MARGIN, METRIC_THROUGH_STILL);
    const got = passThrough(rig, from, to, METRIC_THROUGH_MARGIN, METRIC_THROUGH_STILL);
    if (!sameList(want, got)) {
      throw new Error(
        `control: on the chain's link "${name}" the tree path of passThrough finds ${got.length} ` +
          `crossed pairs and the direct loop ${want.length}, or other ones: what the tree path ` +
          'keeps from one call to the next is wrong',
      );
    }
    kept.push(rig.kept);
    result.links++;
    result.chained += got.length;
    from = to;
    return got;
  };
  // The first link's start is not the pose the pairs above ended on: everything is made afresh.
  // Where it is one of the pairs above, the direct loop's list for it is the one already made.
  const first = link('out', poses[out]!, direct.get(`0,${out}`));
  const crossedFacets = new Set(first.map((x) => x.g));
  const others = Array.from({ length: through.facets }, (_, f) => f).filter(
    (f) => !crossedFacets.has(f),
  );
  link('back, the crossed facets held', held(through, from, poses[back]!, crossedFacets));
  link('on, the others held', held(through, from, poses[on]!, others));
  link('on again, the others held', held(through, from, poses[out]!, others));
  if (result.chained < CHAIN_CROSSED || kept.join() !== 'false,false,false,true') {
    throw new Error(
      `control: the chain shows ${result.chained} crossed pairs where at least ${CHAIN_CROSSED} ` +
        `are known, and the tree was kept on links ${kept.join()} where only the last should ` +
        'keep it: the chain no longer tries what the tree path keeps (or the control fold ' +
        'changed: count again and say why)',
    );
  }

  // The layer measure, one rig from stride to stride, so that it carries what it may.
  const ordered = penetrationRig(model, model.steps[j]!.phases[CONTROL_PHASE - 1]!, mesh);
  const pairsTurned = ordered.pairs.map((p) => ({ ...p, side: p.side === 1 ? -1 : 1 }) as const);
  const turned: PenetrationRig = {
    pairs: pairsTurned,
    targets: ordered.targets,
    byTarget: ordered.targets.map((g) => ({ g, sources: pairsTurned.filter((p) => p.g === g) })),
  };
  const slots = mesh.facets.length;
  for (const layers of [ordered, turned]) {
    const byGrid = new Float64Array(slots * slots);
    const byLoop = new Float64Array(slots * slots);
    poses.forEach((pose, s) => {
      mesh.positions.set(pose);
      penetrationOf(layers, mesh, byGrid);
      penetrationOfDirect(layers, mesh, byLoop);
      for (const { f, g } of layers.pairs) {
        const k = f * slots + g;
        if (byGrid[k] !== byLoop[k]) {
          throw new Error(
            `control: at stride ${s} the grid path of penetrationOf puts slot ${f} ${byGrid[k]} ` +
              `deep on the wrong side of slot ${g} and the direct loop ${byLoop[k]}`,
          );
        }
        result.layers++;
        if (byLoop[k]! > 0) result.deep++;
      }
    });
  }
  if (result.deep < LAYER_DEEP) {
    throw new Error(
      `control: with the sides turned round ${result.deep} pair readings of the layer measure are ` +
        `over 0 where at least ${LAYER_DEEP} are known: it no longer sees a layer on the wrong ` +
        'side (or the control fold changed: count again and say why)',
    );
  }
  return result;
}

/**
 * Measures the known-bad fixture as a real phase is measured and returns its reading; throws
 * when it reads no paper through paper. The model is compiled here and dropped, so the motion
 * put in reaches no other measurement.
 */
export async function runFixture(): Promise<PhaseVerdict> {
  const context = await contextOf(FIXTURE_MODEL);
  const { model } = context;
  const phase = model.steps[FIXTURE_STEP - 1]!.phases[FIXTURE_PHASE - 1]!;
  const baked = readySolvedMotion(model, phase);
  if (!baked) throw new Error(`fixture: ${FIXTURE_MODEL} has no baked motion to replace`);
  const { exact: _exact, ...motion } = baked;
  const n = motion.mesh.vertexCount * 3;
  const last = (motion.frameCount - 1) * n;
  const frames = new Float32Array(motion.frames.length);
  for (let f = 0; f < motion.frameCount; f++) {
    const w = f / (motion.frameCount - 1);
    for (let k = 0; k < n; k++) {
      frames[f * n + k] = (1 - w) * motion.frames[k]! + w * motion.frames[last + k]!;
    }
  }
  setSolvedMotion(phase, { ...motion, frames });
  // Never answered by the bake's store: this tests the measure itself.
  const reading = measurePhase(context, FIXTURE_STEP - 1, FIXTURE_PHASE - 1, { fresh: true });
  if (!(reading.thru > 0)) {
    throw new Error(
      `fixture: ${FIXTURE_MODEL} ${FIXTURE_STEP}.${FIXTURE_PHASE} played in a straight line ` +
        `from its start to its end reads thru ${reading.thru}, where its paper is known to pass ` +
        'through itself: the drawn verdict no longer sees a motion that is wrong',
    );
  }
  return reading;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  console.log(JSON.stringify({ control: await runControl(), fixture: await runFixture() }));
}
