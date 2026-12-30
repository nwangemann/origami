import { useFrame, type RootState } from '@react-three/fiber';
import { PerspectiveCamera } from 'three';
import { followEye, readyEye, shownView, type ViewFrame } from './cameraViews.ts';

/** What the view is told, one object for every frame. */
let frame: ViewFrame | null = null;

function frameOf({ size, gl, scene }: RootState, camera: PerspectiveCamera, dt: number): ViewFrame {
  frame ??= { dtMs: 0, size, gl, scene, camera };
  frame.dtMs = dt * 1000;
  frame.size = size;
  frame.gl = gl;
  frame.scene = scene;
  frame.camera = camera;
  return frame;
}

/**
 * The camera's one writer. It asks the view that is shown (`cameraViews.ts`) where the picture is
 * seen from, early in the frame and again once the paper is posed, and brings the camera there.
 */
export function CameraDirector() {
  useFrame((state, dt) => {
    const { camera } = state;
    if (!(camera instanceof PerspectiveCamera)) return;
    readyEye(camera);
    shownView()?.aim(frameOf(state, camera, dt));
  }, -3);
  // After the orbit controls' own update (priority -1), before anything that reads the camera.
  useFrame((state, dt) => {
    const { camera } = state;
    const view = shownView();
    if (!view || !(camera instanceof PerspectiveCamera)) return;
    view.settle?.(frameOf(state, camera, dt));
    followEye(camera);
  }, -0.5);
  return null;
}
