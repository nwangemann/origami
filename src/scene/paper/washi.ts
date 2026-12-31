// The procedural washi texture: soft isotropic mottle and short fibers on a
// canvas, made once at start-up. The mottle (red) multiplies the paper color and gives a mild
// relief (as `bumpMap`); the fibers (blue, as a mask) are toned by the paper's shader. No image
// files.
import {
  CanvasTexture,
  NoColorSpace,
  RepeatWrapping,
  SRGBColorSpace,
  type ColorSpace,
  type Texture,
} from 'three';
import { PAPER_TONE, WASHI } from './numbers.ts';

/** A small deterministic generator (mulberry32), so every load draws the same paper. */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Tileable isotropic mottle in [0, 1] over a `size`² grid: soft round spots of random sign and
 * size, wrapped at the edges. Unlike lattice value noise it has no grid axes, so a bump map made
 * from it shows no stripes or moiré at any distance.
 */
function mottle(size: number, rand: () => number): Float32Array {
  const sum = new Float32Array(size * size);
  for (const { radiusPx, count, weight } of WASHI.spots) {
    for (let n = 0; n < count; n++) {
      const cx = rand() * size;
      const cy = rand() * size;
      const r = radiusPx * (0.6 + 0.8 * rand());
      const w = weight * (rand() < 0.5 ? -1 : 1);
      const r2 = r * r;
      const ri = Math.ceil(r);
      for (let dy = -ri; dy <= ri; dy++) {
        for (let dx = -ri; dx <= ri; dx++) {
          const px = Math.floor(cx) + dx;
          const py = Math.floor(cy) + dy;
          const ex = px + 0.5 - cx;
          const ey = py + 0.5 - cy;
          const q = 1 - (ex * ex + ey * ey) / r2;
          if (q <= 0) continue;
          const x = ((px % size) + size) % size;
          const y = ((py % size) + size) % size;
          sum[y * size + x]! += w * q * q;
        }
      }
    }
  }
  let lo = Infinity;
  let hi = -Infinity;
  for (const v of sum) {
    lo = Math.min(lo, v);
    hi = Math.max(hi, v);
  }
  const span = hi - lo || 1;
  for (let k = 0; k < sum.length; k++) sum[k] = (sum[k]! - lo) / span;
  return sum;
}

/** Draws the washi canvas: near-white mottle, with the fibers taken from its blue channel. */
export function drawWashi(): HTMLCanvasElement {
  const size = WASHI.size;
  const rand = rng(WASHI.seed);
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('washi: no 2D canvas');
  const sum = mottle(size, rand);
  const img = ctx.createImageData(size, size);
  const span = WASHI.noiseHigh - WASHI.noiseLow;
  for (let k = 0; k < sum.length; k++) {
    const g = Math.round((WASHI.noiseLow + span * sum[k]!) * 255);
    img.data[k * 4] = g;
    img.data[k * 4 + 1] = g;
    img.data[k * 4 + 2] = g;
    img.data[k * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  // The fibers go into the blue channel alone: the paper's shader reads them back as a mask and
  // draws them in a shade of the paper's own color, paler than it on dark paper.
  ctx.lineCap = 'round';
  ctx.lineWidth = WASHI.fiberWidthPx;
  ctx.globalCompositeOperation = 'multiply';
  ctx.strokeStyle = `rgb(255, 255, ${Math.round(PAPER_TONE.fiberInk * 255)})`;
  for (let f = 0; f < WASHI.fibers; f++) {
    const x = rand() * size;
    const y = rand() * size;
    const len = WASHI.fiberMinPx + rand() * (WASHI.fiberMaxPx - WASHI.fiberMinPx);
    const ang = rand() * Math.PI * 2;
    const bend = (rand() - 0.5) * len * WASHI.fiberBend;
    const ex = x + Math.cos(ang) * len;
    const ey = y + Math.sin(ang) * len;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(
      (x + ex) / 2 - Math.sin(ang) * bend,
      (y + ey) / 2 + Math.cos(ang) * bend,
      ex,
      ey,
    );
    ctx.stroke();
  }
  return canvas;
}

let drawn: HTMLCanvasElement | null = null;
let color: Texture | null = null;
let relief: Texture | null = null;

function texture(space: ColorSpace): Texture {
  drawn ??= drawWashi();
  const tex = new CanvasTexture(drawn);
  tex.colorSpace = space;
  tex.wrapS = RepeatWrapping;
  tex.wrapT = RepeatWrapping;
  tex.anisotropy = WASHI.anisotropy;
  return tex;
}

/** The washi texture as color (`map`), made on first use and shared by every paper material. */
export function washiMap(): Texture {
  color ??= texture(SRGBColorSpace);
  return color;
}

/** The same canvas as non-color data, for `bumpMap`. */
export function washiBump(): Texture {
  relief ??= texture(NoColorSpace);
  return relief;
}
