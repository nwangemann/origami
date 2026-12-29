// The bloom's part of `npm run bake`: for every published model, the finished paper opened into its
// flat sheet in one motion (`src/engine/motion/bloomSolve.ts`), written as the model's
// `<id>.bloom.baked.json` and measured as it is drawn. `npm run guard` plays the file on the drawn
// mesh again: its two ends must be the resting paper, and its strain the one written in it. The
// facets that pass through each other are counted in the bake alone: no limit applies to them
// (ADR 18), and the count is most of the measuring time.
import { existsSync, readFileSync } from 'node:fs';
import { BLOOM_FORMAT, BLOOM_SAMPLES } from '../src/engine/bloomConstants.ts';
import { encodeFrames } from '../src/engine/motion/baked.ts';
import { bloomRig, poseBloom, type BakedBloom } from '../src/engine/motion/bloom.ts';
import { bloomInputs } from '../src/engine/motion/bloomInputs.ts';
import { modelHash } from '../src/engine/motion/hash.ts';
import { throughOfDrawn, type ThroughMesh } from '../src/engine/motion/penetration.ts';
import { poseAt } from '../src/engine/motion/pose.ts';
import { strainOf, strainRig } from '../src/engine/motion/strain.ts';
import type { Model } from '../src/engine/types.ts';
import { buildPaperMesh, type PaperMeshData } from '../src/engine/mesh/buildMesh.ts';
import { measured } from './bake-store.ts';
import { bloomSolveMeasure } from './measures/bloom-solve.ts';
import { bloomThroughMeasure } from './measures/bloom-through.ts';
import { bakedPath, fitsModel } from './verdict.ts';

/** The file without what the bake writes round it. */
export type BloomPart = Omit<BakedBloom, 'format' | 'model' | 'hash'>;

/** Decimals kept for a strain (a fraction) and for the layers' share. */
const PLACES = 4;
/** How far an end may be from the resting paper there, sheet sides. */
const END_TOLERANCE = 1e-5;
/** How far a strain measured again may be from the one written: another platform's last bits. */
const STRAIN_TOLERANCE = 1e-3;

/**
 * Plays a file on a sheet of side 1 and reads its strain and its ends as drawn; throws when it is
 * not finite. `posed` is called with the mesh at every sample, in order.
 */
function measure(
  file: BakedBloom,
  model: Model,
  posed?: (mesh: PaperMeshData, k: number) => void,
): { strain: number; ends: number[] } {
  const mesh = buildPaperMesh(model, 1);
  const rig = bloomRig(file, model, mesh);
  const count = mesh.ownVertices * 3;
  const ends = [
    [model.steps.length, 0],
    [0, 1],
  ].map(([p, u]) => {
    poseAt(model, p!, mesh, mesh.positions, mesh.lineSets);
    const rest = mesh.positions.slice(0, count);
    poseBloom(rig, u!);
    return rest.reduce((m, x, i) => Math.max(m, Math.abs(x - mesh.positions[i]!)), 0);
  });
  const lengths = strainRig(mesh);
  let strain = 0;
  for (let k = 0; k <= BLOOM_SAMPLES; k++) {
    poseBloom(rig, k / BLOOM_SAMPLES);
    if (!mesh.positions.every(Number.isFinite)) throw new Error('the paper is not finite');
    strain = Math.max(strain, strainOf(lengths, mesh).value);
    posed?.(mesh, k);
  }
  return { strain: Number(strain.toFixed(PLACES)), ends };
}

/** A file's readings: its strain, and the facet pairs that pass through each other as it plays. */
function statsOf(file: BakedBloom, model: Model): BakedBloom['stats'] {
  let through: ThroughMesh | null = null;
  let poses = new Float32Array(0);
  const { strain } = measure(file, model, (mesh, k) => {
    const stride = mesh.positions.length;
    if (k === 0) {
      through = throughOfDrawn(mesh);
      poses = new Float32Array((BLOOM_SAMPLES + 1) * stride);
    }
    poses.set(mesh.positions, k * stride);
  });
  const stride = poses.length / (BLOOM_SAMPLES + 1);
  return { strain, thru: measured(bloomThroughMeasure, { through: through!, stride, poses }) };
}

/**
 * Solves a model's bloom and measures it, both through the bake's store (`bake-store.ts`). The
 * motions its last state needs must be in play.
 */
export function bloomPart(model: Model): BloomPart {
  const { frames, layers } = measured(bloomSolveMeasure, bloomInputs(model));
  const vertices = frames[0]!.length / 3;
  const all = new Float32Array(frames.length * vertices * 3);
  frames.forEach((frame, k) => all.set(frame, k * vertices * 3));
  const part: BloomPart = {
    ...encodeFrames(all, frames.length, vertices),
    layers: layers.map((x) => Number(x.toFixed(PLACES))),
    stats: { strain: 0, thru: 0 },
  };
  const file: BakedBloom = { format: BLOOM_FORMAT, model: model.id, hash: '', ...part };
  return { ...part, stats: statsOf(file, model) };
}

/** A model's file as it is on disk, or null when there is none. */
export function readBloom(id: string): BakedBloom | null {
  const path = bakedPath(id, 'bloom');
  return existsSync(path) ? (JSON.parse(readFileSync(path, 'utf8')) as BakedBloom) : null;
}

/** What is wrong with a model's file, one line each. The model's motions must be in play. */
export function bloomFaults(model: Model): string[] {
  const file = readBloom(model.id);
  if (!file) return ['the file is missing'];
  if (!fitsModel(file, 'bloom', modelHash(model))) return ['made for another model'];
  try {
    const { strain, ends } = measure(file, model);
    const faults: string[] = [];
    if (Math.max(...ends) > END_TOLERANCE)
      faults.push(`its ends are ${ends.map((e) => e.toExponential(1)).join(' and ')} off the rest`);
    if (Math.abs(strain - file.stats.strain) > STRAIN_TOLERANCE)
      faults.push(`its strain is ${strain}, written as ${file.stats.strain}`);
    return faults;
  } catch (error) {
    return [(error as Error).message];
  }
}
