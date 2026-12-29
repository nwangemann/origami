// A model's framing sets as `npm run bake` writes them (`<id>.frame.baked.json`): for every resting
// state and for every step's whole motion, the corners of the paper a camera can be stopped by. A
// camera's fit looks only for the outermost points, and whatever the view those lie on the convex
// hull, so the hull's corners give the camera that all the sampled corners give.
// The corners are kept to the last bit as they were posed. Rounded to a ten-thousandth of a
// millimeter the cameras move by less than a hundredth of a pixel, and that still changes the
// finest grain of the gravel.
import { FRAMING_FORMAT } from '../constants.ts';
import type { Model } from '../types.ts';
import { fromBase64, toBase64 } from './baked.ts';
import type { FramingPoints, FramingSets } from './framing.ts';

export interface BakedFraming {
  format: number;
  model: string;
  /** `modelHash` of the model the paper was posed from. */
  hash: string;
  /**
   * The corners of each resting state (the flat sheet, then after each step): world xyz, meters,
   * Float32 little-endian, base64. A corner is 16 characters, so the many that sets share compress.
   */
  rest: string[];
  /** The same for each step's whole motion. */
  motion: string[];
}

/** Bytes of one corner. */
const CORNER = 12;

/** One set's text; `points` are xyz triples. */
export function encodeCorners(points: readonly number[]): string {
  const view = new DataView(new ArrayBuffer(points.length * 4));
  points.forEach((x, i) => view.setFloat32(i * 4, x, true));
  return toBase64(new Uint8Array(view.buffer));
}

/** What `encodeCorners` wrote, with the set's bounds. */
export function decodeCorners(text: string): FramingPoints {
  const bytes = fromBase64(text);
  if (bytes.length === 0 || bytes.length % CORNER !== 0) throw new Error('a set cut short');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const points = new Float64Array(bytes.length / 4);
  const min: [number, number, number] = [Infinity, Infinity, Infinity];
  const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < points.length; i++) {
    const x = view.getFloat32(i * 4, true);
    if (!Number.isFinite(x)) throw new Error('a place that is not a number');
    const a = i % 3;
    points[i] = x;
    min[a] = Math.min(min[a]!, x);
    max[a] = Math.max(max[a]!, x);
  }
  return { points, min, max };
}

/** Reads a model's sets back; throws when the file is not one for this model's states and steps. */
export function decodeFraming(file: BakedFraming, model: Model): FramingSets {
  if (file.format !== FRAMING_FORMAT) throw new Error(`format ${file.format}`);
  if (file.model !== model.id) throw new Error(`made for ${file.model}`);
  if (file.rest?.length !== model.states.length) throw new Error('another number of states');
  if (file.motion?.length !== model.steps.length) throw new Error('another number of steps');
  return { rest: file.rest.map(decodeCorners), motion: file.motion.map(decodeCorners) };
}
