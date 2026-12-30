// The one camera and who aims it. A view (a tutorial's steps, the landing's sequence) never touches
// the scene's camera: each frame it puts the eye, a camera of its own that draws nothing, where the
// picture is to be seen from, and the director (`CameraDirector.tsx`) alone brings the scene's camera
// there. A visitor's hand moves the eye too: the orbit controls are given it, not the camera.
import { PerspectiveCamera, type WebGLRenderer, type Scene } from 'three';
import type { CameraPose } from '../engine/motion/framing.ts';
import { offsetOf } from './cameraMath.ts';
import { CAMERA } from './view.ts';

/** What a view is told each frame. */
export interface ViewFrame {
  /** Time since the last frame, ms. */
  dtMs: number;
  /** The canvas, px. */
  size: { width: number; height: number };
  /** What a cross-fade draws the old picture with. */
  gl: WebGLRenderer;
  scene: Scene;
  /** The scene's camera as the last frame left it, to read. */
  camera: PerspectiveCamera;
}

export interface CameraView {
  /** Puts the eye where this frame is seen from. Runs before the paper is posed. */
  aim(frame: ViewFrame): void;
  /** The last word on the eye, once the paper is posed and a hand's drag has moved it. */
  settle?(frame: ViewFrame): void;
}

/** Where the picture is seen from. Its lens is the scene's camera's, but for the near distance. */
export const eye = new PerspectiveCamera();

let shown: CameraView | null = null;

/**
 * Gives the camera to a view, with the usual near distance; it keeps it until the view that is
 * returned here is taken away or another is shown.
 */
export function showView(view: CameraView): () => void {
  shown = view;
  eye.near = CAMERA.near;
  eye.updateProjectionMatrix();
  return () => {
    if (shown === view) shown = null;
  };
}

/** The view that has the camera, or null. */
export const shownView = (): CameraView | null => shown;

/** Puts the eye at `p`. */
export function lookFrom(p: CameraPose): void {
  offsetOf(p, off);
  const [x, y, z] = p.target;
  eye.position.set(x + off[0], y + off[1], z + off[2]);
  eye.lookAt(x, y, z);
}
const off: [number, number, number] = [0, 0, 0];

/** Before a view aims: the eye has the camera's lens, and its matrices are the last frame's. */
export function readyEye(camera: PerspectiveCamera): void {
  if (eye.fov !== camera.fov || eye.aspect !== camera.aspect || eye.far !== camera.far) {
    eye.fov = camera.fov;
    eye.aspect = camera.aspect;
    eye.far = camera.far;
    eye.updateProjectionMatrix();
  }
  eye.updateMatrixWorld();
}

/** The scene's camera goes where the eye is. Nothing else moves it. */
export function followEye(camera: PerspectiveCamera): void {
  camera.position.copy(eye.position);
  camera.quaternion.copy(eye.quaternion);
  if (camera.near === eye.near) return;
  camera.near = eye.near;
  camera.updateProjectionMatrix();
}
