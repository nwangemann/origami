// Reduced motion's camera move: instead of gliding, the camera cuts to its
// new place while a still of the old view fades out over it (a cross-fade). The still is a 2D
// canvas laid over the scene; the camera director fills it just before it moves the camera. The
// landing's skip uses the same cross-fade, longer, to the finished crane.
import type { Camera, Object3D, WebGLRenderer } from 'three';
import { REDUCED_MOTION_CAMERA_FADE_MS } from '../engine/constants.ts';
import { atEndOf } from '../state/visit.ts';

let overlay: HTMLCanvasElement | null = null;
let fading: Animation | null = null;

/** The 2D canvas over the scene that holds the still (set by the stage; null on unmount). */
export function setFadeOverlay(el: HTMLCanvasElement | null): void {
  endFade();
  overlay = el;
}

/** Takes the still away at once. */
function endFade(): void {
  fading?.cancel();
  fading = null;
}
// The page it lay over is left.
atEndOf('visit', endFade);

/**
 * Draws the view the camera has now into the overlay and fades the overlay out. Call it in a
 * frame callback just before the camera cuts: it renders the scene once itself, so the still is
 * read from a fresh drawing buffer. Returns false when there is no overlay (the caller glides).
 */
export function crossFade(
  gl: WebGLRenderer,
  scene: Object3D,
  camera: Camera,
  durationMs: number = REDUCED_MOTION_CAMERA_FADE_MS,
): boolean {
  const el = overlay;
  const ctx = el?.getContext('2d');
  if (!el || !ctx) return false;
  const src = gl.domElement;
  gl.render(scene, camera);
  if (el.width !== src.width || el.height !== src.height) {
    el.width = src.width;
    el.height = src.height;
  }
  // A still that has not gone yet stays over the picture as far as it is seen, so nothing jumps.
  const left = fading?.playState === 'running' ? Number(getComputedStyle(el).opacity) : 0;
  ctx.globalCompositeOperation = 'destination-in';
  ctx.fillStyle = `rgb(0 0 0 / ${left})`;
  ctx.fillRect(0, 0, el.width, el.height);
  ctx.globalCompositeOperation = 'destination-over';
  ctx.drawImage(src, 0, 0);
  fading?.cancel();
  // Opacity only: the still never moves.
  fading = el.animate([{ opacity: 1 }, { opacity: 0 }], {
    duration: durationMs,
    easing: 'ease-out',
  });
  return true;
}
