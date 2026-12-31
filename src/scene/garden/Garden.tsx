import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import {
  Frustum,
  Matrix4,
  Vector3,
  type Camera,
  type Group,
  type Mesh,
  type PerspectiveCamera,
  type ShaderMaterial,
  type Vector2,
} from 'three';
import { gardenStill, takePetalBurst, type BurstFrame } from '../../state/garden.ts';
import {
  gardenAsleep,
  gardenDrawing,
  keepDrawing,
  lastActivity,
  lastPresence,
} from '../../state/redraw.ts';
import { useTier } from '../../state/tier.ts';
import { atEndOf } from '../../state/visit.ts';
import { DRAW, TIERS } from '../view.ts';
import { GRANITE, GRAVEL, PETALS, SKY, SLAB, TREE } from './numbers.ts';
import { PETAL_BURST } from '../../design/pages.ts';
import { makeGraniteMaterial, tendGranite } from './granite.ts';
import {
  makeGravelMaterial,
  markOf,
  makeHedgeMaterial,
  makeSkyGeometry,
  makeSkyMaterial,
  makeSlabGeometry,
} from './materials.ts';
import { makeRockMaterial } from './moss.ts';
import {
  makeBurstGeometry,
  makeFallenGeometry,
  makeFallenMaterial,
  makePetalGeometry,
  makePetalMaterial,
  NO_BURST,
  writeSkyline,
  type PetalClock,
} from './petals.ts';
import { makeHedgeGeometry, makeRocksGeometry } from './rocks.ts';
import { tendMark } from './mark.ts';
import { tendSand } from './sand.ts';
import { endWash, MIRRORED, tendWash } from './wash.ts';
import { buildTree, makeBarkMaterial, makeBlossomMaterial } from './tree.ts';

/**
 * The granite slab the paper rests on: a block of fine crystals with a narrow worked edge,
 * top at y = 0. It takes the paper's shadow and casts none: the gravel paints the slab's shade
 * (`slabShade`).
 */
export function Slab({ washed = false }: { washed?: boolean }) {
  const geometry = useMemo(() => makeSlabGeometry(), []);
  const gl = useThree((s) => s.gl);
  const low = useTier((s) => s.tier) === 'low';
  const material = useMemo(
    () =>
      makeGraniteMaterial(
        gl,
        low ? GRANITE.tileSize.low : GRANITE.tileSize.high,
        washed ? (low ? 'plain' : 'full') : null,
      ),
    [gl, low, washed],
  );
  useFrame(({ scene, camera }, dt) => {
    if (washed) tendWash(gl, scene, camera);
    if (tendGranite(gl, dt)) keepDrawing();
  });
  useEffect(() => (washed ? endWash : undefined), [washed]);
  useEffect(
    () => () => {
      geometry.dispose();
      material.dispose();
    },
    [geometry, material],
  );
  return (
    <mesh
      position={[0, -SLAB.height / 2, 0]}
      geometry={geometry}
      material={material}
      receiveShadow
    />
  );
}

/** The raked sand the slab stands on. */
export function Gravel() {
  const material = useMemo(() => makeGravelMaterial(), []);
  useFrame((_, dt) => {
    if (tendSand()) keepDrawing();
    if (tendMark(markOf(material), dt * 1000)) keepDrawing();
  });
  useEffect(() => () => material.dispose(), [material]);
  return (
    <mesh
      position={[0, -SLAB.height, 0]}
      rotation={[-Math.PI / 2, 0, 0]}
      material={material}
      receiveShadow
    >
      <circleGeometry args={[GRAVEL.radius, GRAVEL.segments]} />
    </mesh>
  );
}

/** The sky dome, drawn first and behind everything. It never moves. */
export function Sky() {
  const geometry = useMemo(() => makeSkyGeometry(), []);
  const material = useMemo(() => makeSkyMaterial(), []);
  useEffect(
    () => () => {
      geometry.dispose();
      material.dispose();
    },
    [geometry, material],
  );
  return (
    <mesh
      geometry={geometry}
      material={material}
      renderOrder={-1}
      frustumCulled={false}
      userData={MIRRORED}
    />
  );
}

/**
 * The mossy rocks on their places in the gravel, one merged mesh: three far off and two
 * small ones just behind the slab. They neither cast nor receive the sun's shadow; the gravel
 * shades itself around them instead.
 */
export function Rocks() {
  const geometry = useMemo(() => makeRocksGeometry(), []);
  const material = useMemo(() => makeRockMaterial(), []);
  useEffect(
    () => () => {
      geometry.dispose();
      material.dispose();
    },
    [geometry, material],
  );
  return <mesh position={[0, -SLAB.height, 0]} geometry={geometry} material={material} />;
}

/** The low hedge ring beyond the gravel, softened by the fog. */
export function Hedge() {
  const geometry = useMemo(() => makeHedgeGeometry(), []);
  const material = useMemo(() => makeHedgeMaterial(), []);
  useEffect(
    () => () => {
      geometry.dispose();
      material.dispose();
    },
    [geometry, material],
  );
  return (
    <mesh
      position={[0, -SLAB.height, 0]}
      geometry={geometry}
      material={material}
      userData={MIRRORED}
    />
  );
}

/** Longest a frame may advance the garden's clock, s (a hidden tab does not fling the petals). */
const MAX_DT_S = 0.1;
const DEG = Math.PI / 180;

interface Living {
  clock: PetalClock;
  tree: Group | null;
  petals: ShaderMaterial;
  burst: ShaderMaterial;
  burstMesh: Mesh | null;
  /** A burst waiting for the flourish's camera to arrive: when it starts (clock s), and where. */
  pending: { at: number; frame: BurstFrame } | null;
  /** How far the wind has died down, 0 (blowing) to 1 (still), before easing. */
  calm: number;
  look: Vector3;
  ray: Vector3;
}

const toClip = new Matrix4();
const view = new Frustum();

/**
 * The burst begins: its paths are laid out from the camera as it is now, over the finished model's
 * skyline and a little beyond it, and stay fixed in the world from then on.
 */
function beginBurst(l: Living, camera: Camera, frame: BurstFrame, heightPx: number): void {
  const u = l.burst.uniforms;
  const cam = camera as PerspectiveCamera;
  const pos = u.uCamPos!.value as Vector3;
  const f = u.uCamF!.value as Vector3;
  const r = u.uCamR!.value as Vector3;
  cam.getWorldPosition(pos);
  // Horizontal: forward to the model, and right as wide as half the view at the model's distance.
  f.set(frame.x - pos.x, 0, frame.z - pos.z);
  const dist = l.look.set(frame.x, frame.top, frame.z).distanceTo(pos);
  const up = Math.tan(((cam.fov ?? 35) * DEG) / 2);
  const half = up * dist * (cam.aspect ?? 1);
  r.set(-f.z, 0, f.x).normalize().multiplyScalar(half);
  (u.uViewUp!.value as Vector2).x = up;
  u.uLengthPx!.value = (PETALS.length * heightPx) / (2 * up);
  // Paths are counted from the model, and beside a card the model stands off the middle of the
  // view: the view's own right and left edges, in half widths from the model.
  const [right, left] = view
    .setFromProjectionMatrix(toClip.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse))
    .planes.map((p) => p.distanceToPoint(l.look) / Math.abs(p.normal.dot(r)));
  (u.uEdges!.value as Vector2).set(left! - 1, (left! + right!) / 2);
  writeSkyline(u.uSkyline!.value as number[], frame.points, pos, f, r);
  u.uStart!.value = l.clock.value;
}

/** The view's four corners, in clip space. */
const CORNERS = [
  [-1, -1],
  [1, -1],
  [-1, 1],
  [1, 1],
] as const;
/** Everything that lives in the garden (drifting petals, the tree) is at least this far out, m. */
const LIVING_FROM = Math.min(PETALS.keepOutRadius, GRAVEL.radius) - DRAW.viewMargin;

/**
 * Whether the camera can see any of the garden's living parts. They all lie outside the petals'
 * keep-out circle round the slab and above the gravel, so when the camera stands inside that
 * circle and each corner of its view meets the gravel inside it, nothing that moves is in view.
 */
function livingInView(camera: Camera, eye: Vector3, ray: Vector3): boolean {
  camera.getWorldPosition(eye);
  if (Math.hypot(eye.x, eye.z) >= LIVING_FROM) return true;
  for (const [x, y] of CORNERS) {
    ray.set(x, y, 0.5).unproject(camera).sub(eye);
    if (ray.y >= -1e-6) return true;
    const t = (-SLAB.height - eye.y) / ray.y;
    if (Math.hypot(eye.x + ray.x * t, eye.z + ray.z * t) >= LIVING_FROM) return true;
  }
  return false;
}

const smootherstep = (x: number): number => x * x * x * (x * (x * 6 - 15) + 10);

/**
 * The wind's calm this frame, eased, 0 to 1. It rises once nothing has marked the scene and nobody
 * has been at the page for `DRAW.calmAfterMs`, and falls again from wherever it is at the first
 * sign of either, so the garden never stops or starts at a stroke.
 */
function stepCalm(l: Living, dtS: number, still: boolean): number {
  if (still) return setCalm(l, 0);
  const idle = performance.now() - Math.max(lastActivity(), lastPresence()) >= DRAW.calmAfterMs;
  const step = (dtS * 1000) / (idle ? DRAW.calmFadeMs : -DRAW.wakeFadeMs);
  return smootherstep(setCalm(l, Math.min(1, Math.max(0, l.calm + step))));
}

function setCalm(l: Living, calm: number): number {
  l.calm = calm;
  return calm;
}

/** A page has come: the wind blows as on a first visit, and no petal of the last page's flourish flies. */
function beginAfresh(l: Living): void {
  l.clock.value = 0;
  l.pending = null;
  l.burst.uniforms.uStart!.value = NO_BURST;
  setCalm(l, 0);
}

/** One frame of the garden's life: its clock, the tree's sway, the still flag and the burst. */
function tickLiving(l: Living, dt: number, camera: Camera, heightPx: number): void {
  const still = gardenStill();
  l.petals.uniforms.uStill!.value = still ? 1 : 0;
  const step = Math.min(dt, MAX_DT_S);
  const calm = stepCalm(l, step, still);
  l.petals.uniforms.uCalm!.value = calm;
  // With the wind quite still the clock stands too: a petal on the gravel lies as it is.
  if (!still && calm < 1) l.clock.value += step;
  const t = l.clock.value;
  if (l.tree) {
    const w = (2 * Math.PI * t) / TREE.swayPeriodS;
    const a = still ? 0 : TREE.swayDeg * DEG * (1 - calm);
    l.tree.rotation.set(a * 0.5 * Math.sin(w * 0.77 + 1.3), 0, a * Math.sin(w));
  }
  const frame = takePetalBurst();
  if (frame && !still) l.pending = { at: t + PETAL_BURST.delayS, frame };
  // Reduced motion, switched on during the flourish: its petals go. The clock has stopped, so a
  // burst left waiting or flying would never end, and would keep the scene drawing.
  if (still) {
    l.pending = null;
    l.burst.uniforms.uStart!.value = NO_BURST;
  }
  if (l.pending && t >= l.pending.at) {
    beginBurst(l, camera, l.pending.frame, heightPx);
    l.pending = null;
  }
  const since = t - (l.burst.uniforms.uStart!.value as number);
  const bursting = since >= 0 && since <= PETAL_BURST.lifeS + PETAL_BURST.staggerS;
  if (l.burstMesh) l.burstMesh.visible = bursting;
  // Drawing on demand: the flourish's petals ask for every frame, the garden's own for its
  // slower ones, and only while the camera can see them and the wind has not died down. This
  // frame, drawn with the calm at 1, is then the last: no petal is left faint in the air.
  if (bursting || l.pending) keepDrawing();
  else if (!still && calm < 1 && livingInView(camera, l.look, l.ray)) gardenDrawing();
  gardenAsleep(!still && calm >= 1);
}

/**
 * The weeping cherry, back-right, swaying slowly about its foot, and its petals drifting
 * across the garden; the flourish's extra petals cross the slab when asked. Grown once a
 * page: the bark is one mesh, the blossom and each set of petals one instanced draw each.
 */
export function CherryTree() {
  const tier = useTier((s) => s.tier);
  const built = useMemo(() => buildTree(TIERS[tier].blossom), [tier]);
  const bark = useMemo(() => makeBarkMaterial(), []);
  const blossom = useMemo(() => makeBlossomMaterial(), []);
  const clock = useMemo<PetalClock>(() => ({ value: 0 }), []);
  const petalGeo = useMemo(
    () => makePetalGeometry(built.blossomCenters, TIERS[tier].petals),
    [built, tier],
  );
  const burstGeo = useMemo(() => makeBurstGeometry(), []);
  const petals = useMemo(() => makePetalMaterial(clock, false), [clock]);
  const burst = useMemo(() => makePetalMaterial(clock, true), [clock]);
  const tree = useRef<Group>(null);
  const burstMesh = useRef<Mesh>(null);
  const living = useMemo<Living>(
    () => ({
      clock,
      tree: null,
      petals,
      burst,
      burstMesh: null,
      pending: null,
      calm: 0,
      look: new Vector3(),
      ray: new Vector3(),
    }),
    [clock, petals, burst],
  );
  useEffect(
    () => () => {
      for (const d of [bark, blossom, burstGeo, petals, burst]) d.dispose();
      gardenAsleep(false);
    },
    [bark, blossom, burstGeo, petals, burst],
  );
  useEffect(
    () => () => {
      for (const d of [built.bark, built.blossom, petalGeo]) d.dispose();
    },
    [built, petalGeo],
  );
  useLayoutEffect(() => atEndOf('visit', () => beginAfresh(living)), [living]);
  useFrame((state, dt) => {
    attach(living, tree.current, burstMesh.current);
    tickLiving(living, dt, state.camera, state.size.height);
  });
  return (
    <>
      <group ref={tree} position={[TREE.at[0], -SLAB.height, TREE.at[1]]} userData={MIRRORED}>
        <mesh geometry={built.bark} material={bark} />
        <mesh geometry={built.blossom} material={blossom} />
      </group>
      <mesh geometry={petalGeo} material={petals} frustumCulled={false} />
      <mesh
        ref={burstMesh}
        geometry={burstGeo}
        material={burst}
        frustumCulled={false}
        visible={false}
      />
    </>
  );
}

/**
 * The fallen petals: blossom lying on the gravel, by the slab, down the wind from the tree
 * and under it. One instanced draw; nothing in it moves.
 */
export function FallenPetals() {
  const share = useTier((s) => TIERS[s.tier].fallenShare);
  const geometry = useMemo(() => makeFallenGeometry(share), [share]);
  const material = useMemo(() => makeFallenMaterial(), []);
  useEffect(
    () => () => {
      geometry.dispose();
      material.dispose();
    },
    [geometry, material],
  );
  return <mesh geometry={geometry} material={material} frustumCulled={false} />;
}

function attach(l: Living, tree: Group | null, burstMesh: Mesh | null): void {
  l.tree = tree;
  l.burstMesh = burstMesh;
}

/** The garden: sky, fog, gravel, rocks, hedge, the cherry tree, its petals in the air and on the ground, and the slab. */
export function Garden({ washed = false }: { washed?: boolean }) {
  return (
    <>
      <fog attach="fog" args={[SKY.fogColor, SKY.fogNear, SKY.fogFar]} />
      <Sky />
      <Gravel />
      <Rocks />
      <Hedge />
      <CherryTree />
      <FallenPetals />
      <Slab washed={washed} />
    </>
  );
}
