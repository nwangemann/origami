// The finished paper as `npm run bake` writes it (`<id>.end.baked.json`): everything the last
// step's resting pose puts on the drawn mesh, so that a page can show a finished model without its
// motions, without a pose rig and without the openness of the states before. The mesh itself
// (triangles, paper coordinates, line distances) is not here: the page builds it.
// Every number is kept to the last bit as it is posed, so a page that rests from the file and then
// plays from the motions shows the same paper.
import { FINISHED_FORMAT, FINISHED_STRETCH, FINISHED_STRETCH_FROM } from '../constants.ts';
import type { Model } from '../types.ts';
import { fromBase64, toBase64 } from './baked.ts';
import type { FramingPoints } from './framing.ts';
import { decodeCorners } from './framingSets.ts';
import { decodeOpennessState, OPENNESS_STRIDE } from './openness.ts';

export interface BakedFinished {
  /** `FINISHED_FORMAT`. */
  format: number;
  model: string;
  /** The model's hash (`modelHash`), as in its baked motions. */
  hash: string;
  /** How many steps the model has. */
  steps: number;
  /**
   * Vertices of each facet of the mesh that was posed, in mesh order. A reader whose mesh differs
   * must not use the file: its values are per vertex.
   */
  counts: number[];
  /** World xyz of every vertex, the seams' middle rows included, meters: `encodeFloats`. */
  positions: string;
  /** The normals of the same vertices: `encodeFloats`. */
  normals: string;
  /** Each facet's place in the drawing order (`PoseInfo.order`): `encodeFloats`. */
  order: string;
  /**
   * The openness of the last two states: `encodeOpenness` of those two alone. The paper at rest is
   * drawn as the end of its last step, from both: where an outline crosses a pixel the shader reads
   * a little beyond the triangle, and the state before still shows in it.
   */
  open: [string, string];
  /** The last step's holds (`BakedOpenness.holds`). */
  hold: string;
  /** The corners the finished view is fitted to: the framing file's last resting set. */
  view: string;
}

/** The finished paper, read back. */
export interface FinishedPaper {
  steps: number;
  counts: readonly number[];
  positions: Float32Array;
  normals: Float32Array;
  order: Float32Array;
  /** The last two states', `OPENNESS_STRIDE` bytes a vertex of the facets' own. */
  open: readonly [Uint8Array, Uint8Array];
  hold: Uint8Array;
  view: FramingPoints;
}

/** Bytes of a Float32. */
const FLOAT = 4;

/**
 * Float32 numbers as base64, little-endian, to the last bit. A vertex's three are 16 characters,
 * so what neighbors share compresses; the numbers' bytes sorted by their place compress worse.
 */
export function encodeFloats(values: Float32Array): string {
  const view = new DataView(new ArrayBuffer(values.length * FLOAT));
  values.forEach((x, i) => view.setFloat32(i * FLOAT, x, true));
  return toBase64(new Uint8Array(view.buffer));
}

/** What `encodeFloats` wrote; throws unless it holds `count` numbers, all finite. */
export function decodeFloats(text: string, count: number): Float32Array {
  const bytes = fromBase64(text);
  if (bytes.length !== count * FLOAT) throw new Error('an array of another length');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const out = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    out[i] = view.getFloat32(i * FLOAT, true);
    if (!Number.isFinite(out[i]!)) throw new Error('a value that is not a number');
  }
  return out;
}

/** What a reader's mesh must tell of itself. */
export interface FinishedMesh {
  vertexCount: ArrayLike<number>;
  indexCount: ArrayLike<number>;
  /** Triangles, facet after facet, before the seams'. */
  index: ArrayLike<number>;
  /** Paper coordinates of the facets' own vertices, xy pairs, and the sheet's side in meters. */
  paper: ArrayLike<number>;
  sheetMeters: number;
  ownVertices: number;
  positions: { length: number };
}

/**
 * Whether a side of a triangle would be longer than it is on the paper. Paper never stretches, so
 * then the file was made on a mesh with as many vertices at other points (`FINISHED_STRETCH`).
 */
export function stretched(positions: Float32Array, mesh: FinishedMesh): boolean {
  const { index, paper, sheetMeters } = mesh;
  let count = 0;
  for (let k = 0; k < mesh.indexCount.length; k++) count += mesh.indexCount[k]!;
  for (let i = 0; i < count; i++) {
    const a = index[i]!;
    const b = index[i % 3 === 2 ? i - 2 : i + 1]!;
    const flat = Math.hypot(paper[a * 2]! - paper[b * 2]!, paper[a * 2 + 1]! - paper[b * 2 + 1]!);
    const drawn = Math.hypot(
      positions[a * 3]! - positions[b * 3]!,
      positions[a * 3 + 1]! - positions[b * 3 + 1]!,
      positions[a * 3 + 2]! - positions[b * 3 + 2]!,
    );
    if (drawn > flat * sheetMeters * (1 + FINISHED_STRETCH) + FINISHED_STRETCH_FROM) return true;
  }
  return false;
}

/**
 * Reads a model's file back for a mesh of `vertices` vertices, the seams' included; throws when
 * the file is not one for this model and mesh.
 */
export function decodeFinished(
  file: BakedFinished,
  model: Model,
  mesh: FinishedMesh,
): FinishedPaper {
  if (file.format !== FINISHED_FORMAT) throw new Error(`format ${file.format}`);
  if (file.model !== model.id) throw new Error(`made for ${file.model}`);
  if (file.steps !== model.steps.length) throw new Error('another number of steps');
  if (
    file.counts.length !== mesh.vertexCount.length ||
    file.counts.some((n, k) => n !== mesh.vertexCount[k])
  )
    throw new Error('made on another mesh');
  const before = decodeOpennessState(file.open[0], null);
  const open = decodeOpennessState(file.open[1], before);
  if (before.length !== mesh.ownVertices * OPENNESS_STRIDE || open.length !== before.length)
    throw new Error('openness cut short');
  const positions = decodeFloats(file.positions, mesh.positions.length);
  if (stretched(positions, mesh)) throw new Error('made on a mesh cut at other points');
  return {
    steps: file.steps,
    counts: file.counts,
    positions,
    normals: decodeFloats(file.normals, mesh.positions.length),
    order: decodeFloats(file.order, file.counts.length),
    open: [before, open],
    hold: fromBase64(file.hold),
    view: decodeCorners(file.view),
  };
}
