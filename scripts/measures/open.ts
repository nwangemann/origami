// A measure of the bake (`../bake-store.ts`): how open each side of the paper is at every vertex
// of one resting pose. `openness.ts` poses the paper and hands the posed mesh over.
import {
  computeOpenness,
  OPENNESS_STRIDE,
  type OpennessMesh,
} from '../../src/engine/motion/openness.ts';
import type { Measure } from '../bake-store.ts';

/** The pose's bytes, `OPENNESS_STRIDE` a vertex. */
export const openMeasure: Measure<OpennessMesh, Uint8Array> = {
  name: 'open',
  url: import.meta.url,
  run(mesh) {
    const out = new Uint8Array(mesh.ownVertices * OPENNESS_STRIDE);
    computeOpenness(mesh, out);
    return out;
  },
};
