// What the interface needs to know about the camera: whether the visitor has
// moved it away from the step's view, and a way to send it back. The director (a per-frame
// component) writes `off` only when it changes and registers the reset handler.
import { requestRedraw } from './redraw.ts';
import { create } from 'zustand';
import { atEndOf, heldFor } from './visit.ts';

/**
 * `off`: the visitor has moved the camera away from the step's view. `under`: a fold is playing
 * and its paper reaches the corner box of the way back, which steps back meanwhile.
 */
export const useCameraView = create<{ off: boolean; under: boolean }>(() => ({
  off: false,
  under: false,
}));
atEndOf('view', () => useCameraView.setState({ off: false, under: false }));

let handler: (() => void) | null = null;

/** The director registers how to glide back; returns the unregister. */
export function setResetHandler(fn: (() => void) | null): void {
  handler = fn;
}

/** Glides the camera back to the step's view ("Reset view"). */
export function resetView(): void {
  handler?.();
}

/**
 * Interface that covers part of the scene, in pixels of the canvas: the director fits the paper
 * into what is left. The lab sets it from its controls; the tutorial sets it from its card.
 */
export interface CameraInsetPx {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

export const cameraInset = heldFor('page', (): CameraInsetPx => ({
  top: 0,
  bottom: 0,
  left: 0,
  right: 0,
}));

/**
 * A box in a top corner of the stage that the paper keeps out of (the way back: top left, or top
 * right beside a card that stands in a column), in pixels from that corner, and the clear space
 * the paper keeps from it. The director frames a step as if the box were not there; only where
 * the paper at rest would reach it is the paper framed under the box's row or beside its column,
 * whichever leaves it larger. `row` is set where the finished model stays under the box's whole
 * row whether it would reach the box or not (a phone held upright). Zero when there is no such box.
 */
export const cameraCorner = heldFor('page', () => ({
  width: 0,
  height: 0,
  clear: 0,
  right: false,
  row: false,
}));

export function setCameraCorner(
  width: number,
  height: number,
  clear: number,
  right = false,
  row = false,
): void {
  cameraCorner.width = width;
  cameraCorner.height = height;
  cameraCorner.clear = clear;
  cameraCorner.right = right;
  cameraCorner.row = row;
  requestRedraw();
}

/** Sets the covered margins (pixels); the director notices on its next frame and glides. */
export function setCameraInset(next: Partial<CameraInsetPx>): void {
  Object.assign(cameraInset, next);
  requestRedraw();
}
