import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import {
  Vector3,
  type Mesh,
  type Object3D,
  type PerspectiveCamera,
  type ShaderMaterial,
} from 'three';
import { cameraCorner } from '../../state/camera.ts';
import { petalGone, restingPetal, tickPetal } from '../../state/petal.ts';
import { keepDrawing } from '../../state/redraw.ts';
import { PETAL_REST } from '../../design/pages.ts';
import { siteOf } from '../../modelSites.ts';
import {
  layPetal,
  makeRestingGeometry,
  makeRestingMaterial,
  petalAt,
  petalOff,
  wayTo,
  type PaperSurface,
  type PetalWay,
} from './petalRest.ts';

/** Longest a frame may carry the petal on, s, as for the garden's own. */
const MAX_DT_S = 0.1;

/**
 * Kept for the page, not for a scene: the page that follows draws the same petal going, and must
 * not compile it anew. `way` is laid out once a fall, from the camera as the fall begins.
 */
let kept: { geometry: ReturnType<typeof makeRestingGeometry>; material: ShaderMaterial } | null =
  null;
let way: PetalWay | null = null;
/** The size of what throws its shadow, against the petal's own. */
let shadowScale = 1;

const SHADOW_SIZE = new Vector3();

/** The sun's own matrix for the petal; the picture's is worked out anew after it. */
function closeShadow(this: Object3D): void {
  this.modelViewMatrix.scale(SHADOW_SIZE.setScalar(shadowScale));
}

const parts = () => (kept ??= { geometry: makeRestingGeometry(), material: makeRestingMaterial() });

function draw(
  m: Mesh,
  model: string,
  paper: PaperSurface,
  camera: PerspectiveCamera,
  size: { width: number; height: number },
): void {
  const petal = restingPetal();
  m.visible = false;
  if (petal.phase === 'none') {
    way = null;
    return;
  }
  const place = siteOf(model)?.petal ?? 'none';
  if (petal.model !== model || place === 'none') return;
  const t = petal.phase === 'lies' ? Infinity : petal.t - PETAL_REST.delayS;
  if (petal.phase !== 'lies') keepDrawing();
  // Out of sight until then, with the camera and the paper still on their way.
  if (t < 0) {
    way = null;
    return;
  }
  const { geometry, material } = parts();
  way ??= wayTo(layPetal(geometry, paper, place), camera, size, cameraCorner);
  petalAt(way, Math.min(1, t / PETAL_REST.fallS), m.position, m.quaternion);
  const gone = petalGone();
  if (gone > 0) petalOff(way, gone, m.position);
  material.uniforms.uAlpha!.value = 1 - gone;
  // A shadow cannot fade: the petal's closes under it as it lets go.
  shadowScale = Math.max(0, 1 - gone / PETAL_REST.shadowGoes);
  m.scale.setScalar(way.scale * (1 - gone * gone));
  m.visible = gone < 1;
}

/**
 * The petal that comes to lie on, or beside, the model just finished. It is drawn in the paper's own
 * group, so it goes wherever the paper goes.
 */
export function RestingPetal({ model, paper }: { model: string; paper: PaperSurface }) {
  const mesh = useRef<Mesh>(null);
  const { geometry, material } = useMemo(() => parts(), []);
  useFrame(({ camera, size }, dt) => {
    if (!mesh.current) return;
    const petal = restingPetal();
    if (petal.phase === 'falls' && petal.model === model) tickPetal(Math.min(dt, MAX_DT_S));
    draw(mesh.current, model, paper, camera as PerspectiveCamera, size);
  });
  return (
    <mesh
      ref={mesh}
      geometry={geometry}
      material={material}
      dispose={null}
      visible={false}
      castShadow
      onBeforeShadow={closeShadow}
    />
  );
}
