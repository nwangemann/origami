// The arrows of a turn and of an opening (`engine/motion/moveArrows.ts`), measured in the view
// they are seen in. The engine draws them on the paper without knowing the camera, and the camera
// moves while they draw. So each frame says, for each arrow: how many pixels a unit of the scene
// is at its depth, from which its shaft and head keep one size on the screen whatever the model's
// scale and the camera's distance; how much of it lies inside the picture; and whether the view
// shows enough of its length to say which way it goes. Pure three.js math, nothing allocated.
import type { Matrix4 } from 'three';
import { PREVIEW } from './numbers.ts';

/** One arrow in the view of the moment. */
export interface ArrowFit {
  /** The share of its path, from the tail, that is drawn: the rest would leave the picture. */
  cut: number;
  /** Pixels to a unit of the scene, at the arrow's middle. */
  scale: number;
  /** From tail to head on the screen, pixels. */
  chord: number;
  /** Long enough on the screen, and seen from far enough off its own line, to read. */
  reads: boolean;
  /** Drawn: set once for the step, early in the hold, so that no arrow comes or goes later. */
  show: boolean;
}

export const makeFit = (): ArrowFit => ({ cut: 0, scale: 1, chord: 0, reads: false, show: false });

/**
 * Measures `arrow` (x, y, z per point) into `out`: `toClip` takes the arrow's own space to clip
 * space, `focal` is the projection's vertical scale (its element 5), and the picture is `width`
 * by `height` pixels. `show` is left as it is.
 */
export function measureArrow(
  arrow: Float64Array,
  toClip: Matrix4,
  focal: number,
  width: number,
  height: number,
  out: ArrowFit,
): void {
  const { marginPx, minLengthPx, minSeen } = PREVIEW.view;
  const e = toClip.elements;
  const n = arrow.length / 3;
  let x0 = 0;
  let y0 = 0;
  let px = 0;
  let py = 0;
  let depth = 0;
  let length = 0;
  let inside = -1;
  let cut = false;
  let left = 0;
  let right = 0;
  let top = 0;
  let bottom = 0;
  let seen = 0;
  for (let i = 0; i < n; i++) {
    const x = arrow[i * 3]!;
    const y = arrow[i * 3 + 1]!;
    const z = arrow[i * 3 + 2]!;
    const w = e[3]! * x + e[7]! * y + e[11]! * z + e[15]!;
    if (w <= 0) break;
    const sx = (((e[0]! * x + e[4]! * y + e[8]! * z + e[12]!) / w + 1) / 2) * width;
    const sy = ((1 - (e[1]! * x + e[5]! * y + e[9]! * z + e[13]!) / w) / 2) * height;
    if (i === 0) {
      x0 = sx;
      y0 = sy;
      // Drawn as far as it stays in the picture, clear of each edge by a margin, or by as much
      // as its tail is where the paper itself lies nearer that edge.
      left = Math.max(0, Math.min(marginPx, sx));
      right = Math.max(0, Math.min(marginPx, width - sx));
      top = Math.max(0, Math.min(marginPx, sy));
      bottom = Math.max(0, Math.min(marginPx, height - sy));
    }
    cut ||= sx < left || sx > width - right || sy < top || sy > height - bottom;
    if (!cut) inside = i;
    if (i > 0)
      length += Math.hypot(x - arrow[i * 3 - 3]!, y - arrow[i * 3 - 2]!, z - arrow[i * 3 - 1]!);
    px = sx;
    py = sy;
    depth += w;
    seen++;
  }
  out.cut = Math.max(0, inside) / Math.max(1, n - 1);
  if (seen < 2) {
    out.chord = 0;
    out.reads = false;
    return;
  }
  // Whether it reads is judged on its whole length: the camera is still drawing back to take in
  // the step while the arrows are chosen, and what the picture's edge cuts then comes into it.
  out.scale = ((height / 2) * focal) / (depth / seen);
  out.chord = Math.hypot(px - x0, py - y0);
  out.reads = out.chord >= minLengthPx && out.chord >= minSeen * length * out.scale;
}

/**
 * Chooses which arrows are drawn: those that read, or, when none does, the one that is longest on
 * the screen, so that the step never loses its mark.
 */
export function chooseArrows(fits: readonly ArrowFit[]): void {
  let best: ArrowFit | null = null;
  let any = false;
  for (const fit of fits) {
    fit.show = fit.reads;
    any ||= fit.reads;
    if (!best || fit.chord > best.chord) best = fit;
  }
  if (!any && best) best.show = true;
}
