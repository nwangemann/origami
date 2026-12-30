// The drawn verdict: what `npm run bake` measures on the paper as the page draws it, and what
// `npm run guard` holds every phase to. For each phase with motion, on the render mesh at paper
// scale with the baked motions put in:
//   - `strain`: the largest relative change in an edge's length at every 60 Hz frame;
//   - `thru`: the facet pairs whose drawn paper passes through each other between
//     `METRIC_PENETRATION_SAMPLES` even moments;
//   - `pen`: at those moments, how deep a facet lies on the wrong side of one it lies on at both
//     ends of the phase, in layers of the played paper.
// `scripts/verdict.json` holds the readings, a digest of everything they and the baked files
// depend on, and one digest per model, which is what lets a bake carry a model's readings over
// (`bake-inputs.ts` says what is in them).
// `npm run bake` (`bake.ts`) hands the phases to worker processes, which call `contextOf` once
// per model and `measurePhase` per phase.
//
//   node scripts/verdict.ts <model> <step.phase>   measure one phase, print it as JSON
import { BLOOM_FORMAT } from '../src/engine/bloomConstants.ts';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compile } from '../src/engine/compile.ts';
import { FINISHED_FORMAT, FRAMING_FORMAT, OPENNESS_FORMAT, TH } from '../src/engine/constants.ts';
import { METRIC_PENETRATION_SAMPLES } from '../src/engine/metricConstants.ts';
import { BAKED_FORMAT, motionFromBaked, type BakedModel } from '../src/engine/motion/baked.ts';
import { modelHash } from '../src/engine/motion/hash.ts';
import { throughOfDrawn, type ThroughMesh } from '../src/engine/motion/penetration.ts';
import { penetrationRig } from '../src/engine/motion/penetrationPairs.ts';
import { phaseFrames } from '../src/engine/motion/phaseStrain.ts';
import { poseAt } from '../src/engine/motion/pose.ts';
import { modelTiming } from '../src/engine/motion/timing.ts';
import { pbdMeshOf, setMotionMaker, setSolvedMotion } from '../src/engine/motion/prepared.ts';
import { strainRig, type StrainRig } from '../src/engine/motion/strain.ts';
import type { Model } from '../src/engine/types.ts';
import { catalog, published } from '../src/models/index.ts';
import { buildPaperMesh, type PaperMeshData } from '../src/engine/mesh/buildMesh.ts';
import { measured } from './bake-store.ts';
import { BAKED_DIRS } from './lab-files.ts';
import { phaseMeasure } from './measures/phase.ts';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..');
export const verdictPath = join(here, 'verdict.json');

/** A model's baked files, with the format each is written in. */
export const BAKED_KINDS = {
  motions: { suffix: '.baked.json', format: BAKED_FORMAT },
  openness: { suffix: '.open.baked.json', format: OPENNESS_FORMAT },
  framing: { suffix: '.frame.baked.json', format: FRAMING_FORMAT },
  finished: { suffix: '.end.baked.json', format: FINISHED_FORMAT },
  bloom: { suffix: '.bloom.baked.json', format: BLOOM_FORMAT },
} as const;
export type BakedKind = keyof typeof BAKED_KINDS;

/**
 * A model's baked file, from the repository's root: under `public/` for a published model, which
 * the build copies, and beside the lab for the others.
 */
export const bakedName = (id: string, kind: BakedKind): string =>
  `${BAKED_DIRS[published.some((e) => e.id === id) ? 'published' : 'exercises']}/${id}${BAKED_KINDS[kind].suffix}`;

export const bakedPath = (id: string, kind: BakedKind): string => join(root, bakedName(id, kind));

/** Whether a baked file was made for a model with this hash (`modelHash`), in today's format. */
export const fitsModel = (
  file: { format: number; hash: string },
  kind: BakedKind,
  hash: string,
): boolean => file.format === BAKED_KINDS[kind].format && file.hash === hash;

/** Every baked file there is, as paths from the root: those of no model of the catalog too. */
export const bakedFiles = (): string[] =>
  Object.values(BAKED_DIRS)
    .filter((dir) => existsSync(join(root, dir)))
    .flatMap(filesUnder)
    .filter((f) => f.endsWith('.baked.json'));

/** Decimals kept for a strain (a fraction: 0.005 is 0.5%). */
const STRAIN_PLACES = 6;
/** Decimals kept for a depth in layers. */
const PEN_PLACES = 3;

export interface PhaseVerdict {
  /** Facet pairs whose drawn paper passes through each other. */
  thru: number;
  /** Largest relative change in an edge's length. */
  strain: number;
  /**
   * How deep a facet's drawn paper lies on the wrong side of a facet it lies on, on the same
   * side, at both ends of the phase (`penetrationRig`): the deepest point at the sampled moments,
   * in layers (the depth over the spacing of the played layers at that moment).
   */
  pen: number;
}

export interface Verdicts {
  /** Digest of the source and baked files the readings were taken from (`sourceDigest` in `bake-inputs.ts`). */
  digest: string;
  /** Per model, the digest of what its own readings were taken from (`modelDigests`). */
  inputs?: Record<string, string>;
  /** What ran the bake when it measured (`bake.ts` and Node); only the bake reads it. */
  tool?: string;
  /** Per model, per phase ("step.phase", 1-based), every phase with motion. */
  models: Record<string, Record<string, PhaseVerdict>>;
}

/** Every file under `dir`, as paths from the repository root, sorted. */
function filesUnder(dir: string): string[] {
  return readdirSync(join(root, dir), { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile())
    .map((e) => relative(root, join(e.parentPath, e.name)))
    .toSorted();
}

export function readVerdicts(): Verdicts | null {
  return existsSync(verdictPath)
    ? (JSON.parse(readFileSync(verdictPath, 'utf8')) as Verdicts)
    : null;
}

/** The phases of a model that have motion, as "step.phase". */
export const movingPhases = (model: Model): string[] =>
  model.steps.flatMap((s, j) =>
    s.phases.flatMap((ph, i) => (ph.transition.kind === 'none' ? [] : [`${j + 1}.${i + 1}`])),
  );

/** Puts a model's baked motions in play, when the file matches the model; false when it is stale. */
export function playBaked(model: Model): boolean {
  const path = bakedPath(model.id, 'motions');
  if (!existsSync(path)) return true;
  const file = JSON.parse(readFileSync(path, 'utf8')) as BakedModel;
  if (!fitsModel(file, 'motions', modelHash(model))) return false;
  for (const b of file.phases) {
    if (!b.sound)
      throw new Error(`${model.id} ${b.step}.${b.phase}: the baked motion is not sound`);
    const ph = model.steps[b.step - 1]!.phases[b.phase - 1]!;
    setSolvedMotion(ph, motionFromBaked(model, pbdMeshOf(model, ph), ph, b));
  }
  return true;
}

/** What one process keeps to measure a model's phases: the model as the page plays it, and its mesh. */
export interface VerdictContext {
  model: Model;
  mesh: PaperMeshData;
  through: ThroughMesh;
  strain: StrainRig;
}

/**
 * Compiles a catalog model, puts its baked motions in and builds its drawn mesh. Solving on
 * first use is turned off, as on the page: a solved phase the baked file does not cover is an
 * error here, never a fresh solve that the page would not play.
 */
export async function contextOf(id: string): Promise<VerdictContext> {
  setMotionMaker(null);
  const entry = catalog.find((e) => e.id === id);
  if (!entry) throw new Error(`verdict: no model ${id}`);
  const { definition, meta } = await entry.load();
  const model = compile(definition, meta);
  if (!playBaked(model)) throw new Error(`${id}: the baked file is stale (run npm run bake)`);
  const mesh = buildPaperMesh(model, 1);
  return { model, mesh, through: throughOfDrawn(mesh), strain: strainRig(mesh) };
}

export interface MeasureOptions {
  /** Moments `thru` is taken between; `METRIC_PENETRATION_SAMPLES` when left out. */
  samples?: number | undefined;
  /** Called with every pose that is measured, in order (the mesh's positions are that pose). */
  posed?: (() => void) | undefined;
  /** Measured whatever the bake's store holds: for a test of the measure itself. */
  fresh?: boolean;
}

/**
 * Measures phase `i` of step `j` (0-based) as it is drawn: poses the paper at every moment the
 * readings are taken at, then hands the poses to the measure (`measures/phase.ts`), which the
 * bake's store may answer for (`bake-store.ts`). A pose with a coordinate that is not a finite
 * number throws: both measures would read it as clean.
 */
export function measurePhase(
  context: VerdictContext,
  j: number,
  i: number,
  options: MeasureOptions = {},
): PhaseVerdict {
  const { model, mesh } = context;
  const samples = options.samples ?? METRIC_PENETRATION_SAMPLES;
  const timing = modelTiming(model)[j]!;
  const t0 = timing.start[i]!;
  const dur = timing.dur[i]!;
  const own = mesh.ownVertices * 3;
  const stride = mesh.positions.length;
  /** The paper as drawn at each playhead, one pose after another. */
  const posesAt = (playheads: readonly number[]): Float32Array => {
    const poses = new Float32Array(playheads.length * stride);
    playheads.forEach((p, k) => {
      poseAt(model, p, mesh, mesh.positions);
      for (let c = 0; c < own; c++) {
        if (!Number.isFinite(mesh.positions[c]!)) {
          throw new Error(
            `${model.id} ${j + 1}.${i + 1}: the drawn pose at ${p.toFixed(4)} is not finite ` +
              `(vertex ${Math.floor(c / 3)})`,
          );
        }
      }
      options.posed?.();
      poses.set(mesh.positions, k * stride);
    });
    return poses;
  };
  const moments = posesAt(
    Array.from({ length: samples + 1 }, (_, s) =>
      Math.min(j + 1, j + (t0 + (s / samples) * dur) / timing.total),
    ),
  );
  const frames = posesAt(phaseFrames(model, j, i));
  const { facets, vertexStart, vertexCount, indexStart, indexCount, index, paper } = mesh;
  const reading = measured(
    phaseMeasure,
    {
      // Named one by one: the measure is handed these and no more, and all of them are its key.
      mesh: {
        facets,
        vertexStart,
        vertexCount,
        indexStart,
        indexCount,
        index,
        paper,
        sheetMeters: mesh.sheetMeters,
        baseMeters: mesh.baseMeters,
      },
      through: context.through,
      layers: penetrationRig(model, model.steps[j]!.phases[i]!, mesh),
      edges: context.strain,
      layer: TH,
      stride,
      moments,
      frames,
    },
    options.fresh,
  );
  return {
    thru: reading.thru,
    strain: Number(reading.strain.toFixed(STRAIN_PLACES)),
    pen: Number(reading.pen.toFixed(PEN_PLACES)),
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [id, name] = process.argv.slice(2);
  const [step, phase] = (name ?? '').split('.').map(Number);
  if (!id || !step || !phase) {
    console.error('usage: node scripts/verdict.ts <model> <step.phase>');
    process.exit(1);
  }
  process.stdout.write(JSON.stringify(measurePhase(await contextOf(id), step - 1, phase - 1)));
}
