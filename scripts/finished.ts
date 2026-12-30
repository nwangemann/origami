// The finished-paper part of `npm run bake`: for every whole model, the paper as the page
// draws it once the last step has come to rest (`src/engine/motion/finished.ts`), written as the
// model's `<id>.end.baked.json`. The arrays come from the calls the page itself makes, on the mesh
// it draws, at its scale. The openness of its last step and the corners its view is fitted to are the
// last ones of the model's openness and framing files. `npm run guard` poses the paper again and
// holds the file to it, to a tolerance that no platform's arithmetic reaches and no eye sees.
import { existsSync, readFileSync } from 'node:fs';
import { FINISHED_FORMAT, SHEET_METERS } from '../src/engine/constants.ts';
import { fromBase64 } from '../src/engine/motion/baked.ts';
import {
  decodeFinished,
  encodeFloats,
  stretched,
  type BakedFinished,
} from '../src/engine/motion/finished.ts';
import type { BakedFraming } from '../src/engine/motion/framingSets.ts';
import {
  decodeOpennessState,
  encodeOpenness,
  type BakedOpenness,
} from '../src/engine/motion/openness.ts';
import type { Model } from '../src/engine/types.ts';
import {
  writeNormals,
  writeOrder,
  writePose,
  writeSeamPose,
  type PaperMeshData,
} from '../src/engine/mesh/buildMesh.ts';
import { readFraming } from './framing.ts';
import { readOpenness, type OpennessResult } from './openness.ts';
import { bakedPath } from './verdict.ts';

/** What the resting pose itself gives: the file without its openness, its view and its hash. */
export type FinishedPose = Pick<
  BakedFinished,
  'steps' | 'counts' | 'positions' | 'normals' | 'order'
>;

/** Poses `mesh` at rest on the model's last step, as the page draws it. */
function poseFinished(model: Model, mesh: PaperMeshData): { steps: number; order: Float32Array } {
  const steps = model.steps.length;
  const info = writePose(mesh, model, steps);
  writeNormals(mesh, info, new Int8Array(mesh.facets.length));
  writeSeamPose(mesh);
  writeOrder(mesh, info);
  for (const values of [mesh.positions, mesh.normals, info.order]) {
    if (!values.every(Number.isFinite)) {
      throw new Error(`${model.id}: the finished paper is not finite`);
    }
  }
  return { steps, order: info.order };
}

/**
 * The same as the file holds it. A pose the page would refuse is not returned: one on a sheet of
 * another size than the page's, or one whose paper is longer than the sheet's (`stretched`).
 */
export function finishedPose(model: Model, mesh: PaperMeshData): FinishedPose {
  const { steps, order } = poseFinished(model, mesh);
  if (mesh.sheetMeters !== SHEET_METERS || stretched(mesh.positions, mesh)) {
    throw new Error(
      `${model.id}: the finished paper is not the page's (a sheet of ${mesh.sheetMeters} m, ` +
        `${stretched(mesh.positions, mesh) ? 'stretched' : 'not stretched'})`,
    );
  }
  return {
    steps,
    counts: [...mesh.vertexCount],
    positions: encodeFloats(mesh.positions),
    normals: encodeFloats(mesh.normals),
    order: encodeFloats(order),
  };
}

/** A model's file from its pose, the openness of its last state and its framing sets. */
export function finishedFile(
  id: string,
  hash: string,
  pose: FinishedPose,
  /** The last two states'. */
  open: readonly [OpennessResult, OpennessResult],
  /** The last step's holds. */
  hold: string,
  framing: BakedFraming,
): BakedFinished {
  if (open.some((state) => state.counts.join() !== pose.counts.join())) {
    throw new Error(`finished: ${id}'s openness was computed on another mesh`);
  }
  return {
    format: FINISHED_FORMAT,
    model: id,
    hash,
    ...pose,
    open: encodeOpenness(open.map((state) => fromBase64(state.data))) as [string, string],
    hold,
    view: framing.rest.at(-1)!,
  };
}

/** A model's file as it is on disk, or null when there is none. */
export function readFinished(id: string): BakedFinished | null {
  const path = bakedPath(id, 'finished');
  return existsSync(path) ? (JSON.parse(readFileSync(path, 'utf8')) as BakedFinished) : null;
}

/** The last two states' openness as the finished file holds it, from the chain of all the states. */
function lastOpenness(file: BakedOpenness): string[] {
  const states: Uint8Array[] = [];
  for (const text of file.states) states.push(decodeOpennessState(text, states.at(-1) ?? null));
  return encodeOpenness(states.slice(-2));
}

/**
 * How far a number of the file may be from the one posed here: a vertex's place in meters. Every
 * browser cuts the same mesh (`npm run ties`), and what is left between two platforms, the last bit
 * of a sine, comes to less than a billionth. A changed byte of the file is not looked for here: the
 * verdict's digest covers the file.
 */
const TOLERANCE = 1e-7;
/** The same for a normal, whose own last bit as a Float32 is 1e-7. */
const TURN_TOLERANCE = 1e-6;

/** Says how many of the file's numbers are not those posed here, or nothing. */
function off(what: string, file: Float32Array, posed: Float32Array, most: number): string[] {
  let count = 0;
  let worst = 0;
  file.forEach((x, i) => {
    const gap = Math.abs(x - posed[i]!);
    if (gap > most) count++;
    worst = Math.max(worst, gap);
  });
  return count > 0
    ? [`${what}: ${count} numbers differ, by at most ${worst.toExponential(1)}`]
    : [];
}

/**
 * What in a model's file is not what its paper is now, one line each; none when it is the same
 * paper. `mesh` is the page's mesh for the model, whose motions must be in play; it is posed here.
 */
export function finishedFaults(model: Model, mesh: PaperMeshData): string[] {
  const file = readFinished(model.id);
  const open = readOpenness(model.id);
  const framing = readFraming(model.id);
  if (!file || !open || !framing) return ['a baked file is missing'];
  const { steps, order } = poseFinished(model, mesh);
  const faults: string[] = [];
  if (file.steps !== steps) faults.push('another number of steps');
  if (file.open.join() !== lastOpenness(open).join() || file.hold !== open.holds.at(-1))
    faults.push("openness: not the openness file's last step");

  if (file.view !== framing.rest.at(-1)) faults.push("view: not the framing file's last set");
  try {
    const held = decodeFinished(file, model, mesh);
    faults.push(...off('positions', held.positions, mesh.positions, TOLERANCE));
    faults.push(...off('normals', held.normals, mesh.normals, TURN_TOLERANCE));
    faults.push(...off('drawing order', held.order, order, TOLERANCE));
  } catch (error) {
    faults.push((error as Error).message);
  }
  return faults;
}
