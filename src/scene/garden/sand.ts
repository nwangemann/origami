// The sand's tile: one small repeating picture, made in code from a fixed seed, that holds the slope
// and tone of a pile of tiny grains and a smooth noise for the clumps. A texture, not noise in the
// shader, because mipmaps and anisotropic filtering keep its detail at low views, where a pattern
// faded by pixel size goes flat, and keep it still as the view moves. The rocks read it too.
import {
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  NoColorSpace,
  RepeatWrapping,
  RGBAFormat,
  UnsignedByteType,
} from 'three';
import { SAND } from './numbers.ts';
import { rng } from './noise.ts';

/**
 * The tile, `size`² of RGBA: slope along u (red) and v (green), tone (blue), each 0.5 at rest, and
 * smooth noise (alpha). Grains are little domes dropped at random heights; the highest shows.
 * Drawn in steps of a few milliseconds each, so that a page can spread them over its first frames.
 */
function* sandSteps(): Generator<undefined, Uint8Array> {
  const look = SAND;
  const size = look.tileSize;
  const [small, large] = look.grainRadius;
  const rand = rng(look.seed);
  const mask = size - 1;
  const height = new Float32Array(size * size).fill(-9);
  const tone = new Float32Array(size * size);
  const drop = (n: number) => {
    for (let k = 0; k < n; k++) {
      const x = rand() * size;
      const y = rand() * size;
      const r = small + (large - small) * rand();
      const up = rand() * 1.1;
      const odd = rand();
      const t =
        odd < look.darkShare
          ? look.darkTone
          : odd < look.darkShare + look.paleShare
            ? look.paleTone
            : (rand() - 0.5) * look.spread;
      const rr = r * r;
      const x1 = Math.ceil(x + r);
      const y1 = Math.ceil(y + r);
      for (let j = Math.floor(y - r); j < y1; j++) {
        const dy = j + 0.5 - y;
        const row = (j & mask) * size;
        for (let i = Math.floor(x - r); i < x1; i++) {
          const dx = i + 0.5 - x;
          const d = dx * dx + dy * dy;
          if (d >= rr) continue;
          const h = up + 0.55 * Math.sqrt(rr - d);
          const at = row + (i & mask);
          if (h > height[at]!) {
            height[at] = h;
            tone[at] = t;
          }
        }
      }
    }
  };
  // In portions, so that the browser compiles the loop early on.
  const total = Math.round(size * size * look.grainsPerTexel);
  for (let k = 0; k < 32; k++) {
    drop(total >> 5);
    if (k % 4 === 3) yield;
  }
  // Low places between grains are a little darker; bare spots, if any, lie low.
  let sum = 0;
  for (let i = 0; i < height.length; i++) {
    if (height[i]! < 0) height[i] = 0.3;
    tone[i] = tone[i]! * 0.5 + (height[i]! - 1.5) * look.hollow;
    sum += tone[i]!;
  }
  const mean = sum / height.length;
  yield;

  // The clumps: smooth noise that repeats, in two sizes.
  const clump = new Float32Array(size * size);
  for (const [cell, weight] of look.clumps) {
    const n = size / cell;
    const g = Float32Array.from({ length: n * n }, () => rand() * 2 - 1);
    const at = new Int32Array(size);
    const mix = new Float32Array(size);
    for (let x = 0; x < size; x++) {
      const f = (x % cell) / cell;
      at[x] = Math.floor(x / cell);
      mix[x] = f * f * (3 - 2 * f);
    }
    for (let y = 0; y < size; y++) {
      const a = at[y]! * n;
      const b = ((at[y]! + 1) % n) * n;
      const v = mix[y]!;
      for (let x = 0; x < size; x++) {
        const i = at[x]!;
        const j = (i + 1) % n;
        const u = mix[x]!;
        const p = g[a + i]! + (g[a + j]! - g[a + i]!) * u;
        const q = g[b + i]! + (g[b + j]! - g[b + i]!) * u;
        clump[y * size + x]! += weight * (p + (q - p) * v);
      }
    }
    yield;
  }

  const out = new Uint8ClampedArray(size * size * 4);
  const perSlope = 127.5 / look.slopeRange;
  for (let y = 0; y < size; y++) {
    if (y === size >> 1) yield;
    const row = y * size;
    const up = ((y - 1) & mask) * size;
    const down = ((y + 1) & mask) * size;
    for (let x = 0; x < size; x++) {
      const at = (row + x) * 4;
      out[at] =
        127.5 + (height[row + ((x + 1) & mask)]! - height[row + ((x - 1) & mask)]!) * perSlope;
      out[at + 1] = 127.5 + (height[down + x]! - height[up + x]!) * perSlope;
      out[at + 2] = 127.5 + 127.5 * (tone[row + x]! - mean);
      out[at + 3] = 127.5 + 127.5 * clump[row + x]!;
    }
  }
  return new Uint8Array(out.buffer);
}

const { tileSize } = SAND;
/** The tile's texels, one array for the page: level and even until `tendSand` has drawn them. */
const texels = new Uint8Array(tileSize * tileSize * 4).fill(128);
let steps: Generator<undefined, Uint8Array> | null = null;
let drawn = false;
/** Textures made before the texels were drawn, to be sent to the GPU again. */
const waiting = new Set<DataTexture>();

/**
 * The tile as a repeating, mipmapped texture, for the caller to dispose of. Each material has one
 * of its own over the page's one array: a texture shared by every page's scene would keep the
 * renderers of the scenes that are gone.
 */
export function makeSandTexture(): DataTexture {
  const tex = new DataTexture(texels, tileSize, tileSize, RGBAFormat, UnsignedByteType);
  tex.colorSpace = NoColorSpace;
  tex.wrapS = RepeatWrapping;
  tex.wrapT = RepeatWrapping;
  tex.magFilter = LinearFilter;
  tex.minFilter = LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = SAND.anisotropy;
  tex.needsUpdate = true;
  if (!drawn) waiting.add(tex);
  return tex;
}

/**
 * A frame's share of drawing the tile: steps until `SAND.frameBudgetMs` is spent. True while there
 * is more to do, so that the caller keeps drawing.
 */
export function tendSand(): boolean {
  if (drawn) return false;
  steps ??= sandSteps();
  const from = performance.now();
  do {
    const step = steps.next();
    if (!step.done) continue;
    texels.set(step.value);
    for (const tex of waiting) tex.needsUpdate = true;
    waiting.clear();
    steps = null;
    drawn = true;
    break;
  } while (performance.now() - from < SAND.frameBudgetMs);
  return true;
}
