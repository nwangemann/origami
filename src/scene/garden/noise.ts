// Seeded randomness and value noise for the garden's CPU-built geometry (rocks, hedge, tree).

/** A small seeded generator (mulberry32) in [0, 1). */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash3(x: number, y: number, z: number, seed: number): number {
  let h = seed ^ Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

export const smooth = (t: number) => t * t * (3 - 2 * t);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
export const smoothstep = (a: number, b: number, v: number) => smooth(clamp01((v - a) / (b - a)));

/** Three-dimensional value noise in [-1, 1]. */
export function noise3(x: number, y: number, z: number, seed: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const iz = Math.floor(z);
  const u = smooth(x - ix);
  const v = smooth(y - iy);
  const w = smooth(z - iz);
  const x1 = ix + 1;
  const y1 = iy + 1;
  const z1 = iz + 1;
  const x00 = lerp(hash3(ix, iy, iz, seed), hash3(x1, iy, iz, seed), u);
  const x10 = lerp(hash3(ix, y1, iz, seed), hash3(x1, y1, iz, seed), u);
  const x01 = lerp(hash3(ix, iy, z1, seed), hash3(x1, iy, z1, seed), u);
  const x11 = lerp(hash3(ix, y1, z1, seed), hash3(x1, y1, z1, seed), u);
  return lerp(lerp(x00, x10, v), lerp(x01, x11, v), w) * 2 - 1;
}

/** Fractal sum of `octaves` octaves of value noise, each at twice the frequency and `gain` the weight. */
export function fbm3(x: number, y: number, z: number, seed: number, octaves: number, gain: number) {
  let sum = 0;
  let amp = 1;
  let norm = 0;
  let f = 1;
  for (let o = 0; o < octaves; o++) {
    sum += amp * noise3(x * f, y * f, z * f, seed + o * 101);
    norm += amp;
    amp *= gain;
    f *= 2;
  }
  return sum / norm;
}
