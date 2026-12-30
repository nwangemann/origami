// The openness part of `npm run bake`: for every resting state of a model (the flat sheet and the
// state after each step), how open each side of the drawn paper is at every vertex
// (`src/engine/motion/openness.ts`), written as the model's `<id>.open.baked.json` (`bakedPath`), which the
// page shades the paper with. The values are per vertex of the mesh the page draws, so they are
// computed on that mesh, at the page's scale, in the pose the page rests in. The bake's workers
// compute one state a task, and one step's holds a task (which covers last through the fold); the
// bake puts a model's file together.
//
//   node scripts/openness.ts <model> <state>   compute one state, print how long it took
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { compile } from '../src/engine/compile.ts';
import { OPENNESS_FORMAT, OPENNESS_HOLD_SAMPLES } from '../src/engine/constants.ts';
import { fromBase64, toBase64 } from '../src/engine/motion/baked.ts';
import {
  encodeOpenness,
  type BakedOpenness,
  type OpennessMesh,
} from '../src/engine/motion/openness.ts';
import { openRestTables, poseAt } from '../src/engine/motion/pose.ts';
import { setMotionMaker } from '../src/engine/motion/prepared.ts';
import type { Model } from '../src/engine/types.ts';
import { catalog } from '../src/models/index.ts';
import {
  buildPaperMesh,
  writeNormals,
  writeSeamPose,
  type PaperMeshData,
} from '../src/engine/mesh/buildMesh.ts';
import { measured } from './bake-store.ts';
import { holdMeasure } from './measures/hold.ts';
import { openMeasure } from './measures/open.ts';
import { bakedPath, playBaked } from './verdict.ts';

/** What one process keeps to compute a model's states: the model and the mesh the page draws. */
export interface OpennessContext {
  model: Model;
  mesh: PaperMeshData;
  facing: Int8Array;
}

/** Compiles a catalog model, puts its baked motions in and builds the mesh at the page's scale. */
export async function opennessContextOf(id: string): Promise<OpennessContext> {
  setMotionMaker(null);
  const entry = catalog.find((e) => e.id === id);
  if (!entry) throw new Error(`openness: no model ${id}`);
  const { definition, meta } = await entry.load();
  const model = compile(definition, meta);
  if (!playBaked(model)) throw new Error(`${id}: the baked file is stale (run npm run bake)`);
  const mesh = buildPaperMesh(model);
  return { model, mesh, facing: new Int8Array(mesh.facets.length) };
}

/**
 * The same context on a mesh built afresh. The bake's worker asks for one after it has built a
 * mesh of another size (the bloom's, a sheet of side 1): see "Two meshes of two sizes" in
 * `docs/development.md`.
 */
export const remeshed = (context: OpennessContext): OpennessContext => ({
  ...context,
  mesh: buildPaperMesh(context.model),
});

export interface OpennessResult {
  /** The state's bytes (`OPENNESS_STRIDE` a vertex), base64. */
  data: string;
  /** Vertices of each facet of the mesh, in mesh order. */
  counts: number[];
  /** With the flat sheet (state 0) only: the mesh's size and its `open` phases' rest tables. */
  mesh?: Pick<BakedOpenness, 'sheetMeters' | 'baseMeters' | 'rests'>;
}

/** What the file says of the mesh besides its values: its size, and each `open` phase's rest table. */
function meshPart(context: OpennessContext): NonNullable<OpennessResult['mesh']> {
  const { model, mesh } = context;
  return {
    sheetMeters: mesh.sheetMeters,
    baseMeters: mesh.baseMeters,
    rests: openRestTables(model, mesh).map((t) => ({ ...t, step: t.step + 1, phase: t.phase + 1 })),
  };
}

/**
 * How far a rest table's number may be from the one worked out here, in meters: the same room the
 * finished paper's check leaves a vertex (`finished.ts`). Two platforms round a sine differently in
 * its last bit, which comes to far less; a table read on another mesh or another fold is off by
 * far more.
 */
const REST_TOLERANCE = 1e-7;

/** The largest difference between two lists of rest tables, or Infinity when they do not pair up. */
function restGap(a: BakedOpenness['rests'], b: BakedOpenness['rests']): number {
  if (a.length !== b.length) return Infinity;
  let gap = 0;
  for (let i = 0; i < a.length; i++) {
    const x = a[i]!;
    const y = b[i]!;
    if (x.step !== y.step || x.phase !== y.phase || x.rest.length !== y.rest.length) {
      return Infinity;
    }
    for (let k = 0; k < x.rest.length; k++) {
      const d = Math.abs(x.rest[k]! - y.rest[k]!);
      if (!(d <= gap)) gap = Number.isNaN(d) ? Infinity : d;
    }
  }
  return gap;
}

/**
 * How a model's file differs from the paper as posed here: its rest tables must be those a rig
 * works out by itself on the page's mesh, to within `REST_TOLERANCE`. Empty when they are.
 */
export function openRestFaults(context: OpennessContext): string[] {
  const file = readOpenness(context.model.id);
  if (!file) return ['there is no openness file'];
  const now = meshPart(context);
  const faults: string[] = [];
  if (file.counts.join() !== [...context.mesh.vertexCount].join()) faults.push('another mesh');
  if (file.sheetMeters !== now.sheetMeters || file.baseMeters !== now.baseMeters) {
    faults.push('a mesh of another size');
  }
  const gap = restGap(file.rests, now.rests);
  if (gap > REST_TOLERANCE) {
    faults.push(
      Number.isFinite(gap) ? `rest tables off by ${gap.toExponential(2)} m` : 'other rest tables',
    );
  }
  return faults;
}

/** Computes resting state `k` (0 is the flat sheet) as the page rests in it. */
export function opennessOfState(context: OpennessContext, k: number): OpennessResult {
  const { model, mesh } = context;
  pose(context, k);
  for (let i = 0; i < mesh.positions.length; i++) {
    if (!Number.isFinite(mesh.positions[i]!)) {
      throw new Error(`${model.id}: the resting pose of state ${k} is not finite`);
    }
  }
  const out = measured(openMeasure, { ...shapeOf(mesh), positions: mesh.positions });
  return {
    data: toBase64(out),
    counts: [...mesh.vertexCount],
    ...(k === 0 ? { mesh: meshPart(context) } : {}),
  };
}

/**
 * What the openness reads of a mesh besides its pose, named one by one: a measure is handed these
 * and no more, and all of them are its key (`bake-store.ts`).
 */
const shapeOf = (mesh: PaperMeshData): Omit<OpennessMesh, 'positions'> => ({
  index: mesh.index,
  seamIndex: mesh.seamIndex,
  ownVertices: mesh.ownVertices,
  sheetMeters: mesh.sheetMeters,
});

/** Poses the mesh at playhead `p` as the page draws it, seams placed. */
function pose(context: OpennessContext, p: number): void {
  const { model, mesh, facing } = context;
  const info = poseAt(model, p, mesh, mesh.positions);
  // Every normal is written again: the last pose's facing is no guide to this one's.
  facing.fill(2);
  writeNormals(mesh, info, facing);
  writeSeamPose(mesh);
}

/**
 * Step `j` (0-based): per vertex, 1 on each side that a layer covers at both ends of the step
 * and at every sampled moment between, a bit a side, base64 (`BakedOpenness.holds`).
 */
export function holdOfStep(context: OpennessContext, j: number): string {
  const { mesh } = context;
  const n = mesh.ownVertices;
  const stride = mesh.positions.length;
  const poses = new Float32Array((OPENNESS_HOLD_SAMPLES + 2) * stride);
  for (let k = 0; k <= OPENNESS_HOLD_SAMPLES + 1; k++) {
    pose(context, j + k / (OPENNESS_HOLD_SAMPLES + 1));
    poses.set(mesh.positions, k * stride);
  }
  const held = measured(holdMeasure, { mesh: shapeOf(mesh), stride, poses });
  // One bit a side: bit 2v is vertex v's front, bit 2v + 1 its back, lowest bit of a byte first.
  const bits = new Uint8Array(Math.ceil((n * 2) / 8));
  for (let i = 0; i < n * 2; i++) if (held[i]) bits[i >> 3] = bits[i >> 3]! | (1 << (i & 7));
  return toBase64(bits);
}

/** A model's file from its states' results and its steps' holds, in order. */
export function opennessFile(
  id: string,
  hash: string,
  states: OpennessResult[],
  holds: string[],
): BakedOpenness {
  const counts = states[0]!.counts;
  if (states.some((s) => s.counts.join() !== counts.join())) {
    throw new Error(`openness: ${id}'s states were computed on different meshes`);
  }
  return {
    format: OPENNESS_FORMAT,
    model: id,
    hash,
    counts,
    states: encodeOpenness(states.map((s) => fromBase64(s.data))),
    holds,
    ...states[0]!.mesh!,
  };
}

/** A model's file as it is on disk, or null when there is none. */
export function readOpenness(id: string): BakedOpenness | null {
  const path = bakedPath(id, 'openness');
  return existsSync(path) ? (JSON.parse(readFileSync(path, 'utf8')) as BakedOpenness) : null;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [id, state] = process.argv.slice(2);
  if (!id || state === undefined) {
    console.error('usage: node scripts/openness.ts <model> <state>');
    process.exit(1);
  }
  const context = await opennessContextOf(id);
  const t0 = performance.now();
  const result = opennessOfState(context, Number(state));
  console.log(
    `${id} state ${state}: ${context.mesh.ownVertices} vertices, ` +
      `${(performance.now() - t0).toFixed(0)} ms, ${result.data.length} characters`,
  );
}
