import {
  addAfterEffect,
  addEffect,
  Canvas,
  useFrame,
  useThree,
  type RootState,
} from '@react-three/fiber';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Color, PCFShadowMap, type Camera, type DirectionalLight, type Scene } from 'three';
import { useCameraView } from '../state/camera.ts';
import { useReducedMotion } from '../state/reducedMotion.ts';
import { sunWarmth, useFinish } from '../state/finish.ts';
import { useHelperToggles } from '../state/helpers.ts';
import { useLanding } from '../state/landing.ts';
import { milestone } from '../state/milestones.ts';
import { shownProgress } from '../state/passage.ts';
import { usePlayer } from '../state/player.ts';
import {
  keepDrawing,
  lastActivity,
  notePresence,
  requestRedraw,
  setFrameAsker,
} from '../state/redraw.ts';
import { useScene } from '../state/scene.ts';
import { stageBroke, stageDrew, stageGone, stageLost, useStage } from '../state/stage.ts';
import { settleTier, useTier } from '../state/tier.ts';
import { atEndOf } from '../state/visit.ts';
import { chooseSunFilter } from './sunFilter.ts';
import { sunReach } from './sunReach.ts';
import { CameraDirector } from './CameraDirector.tsx';
import { setFadeOverlay } from './cameraFade.ts';
import { Garden } from './garden/Garden.tsx';
import { setPictureSource } from './picture.ts';
import { RENDERER } from './renderer.ts';
import {
  CAMERA,
  DEFAULT_CAMERA_OFFSET,
  DRAW,
  LIGHTS,
  SCENE_BACKGROUND,
  SUN_OFFSET,
  SUN_SHADOW,
  sunShadow,
  TIERS,
} from './view.ts';
import { FLOURISH, TIER_PROBE } from '../design/pages.ts';

milestone('scene-chunk');

/** The light's eased share of the fold counts as arrived this close to its goal. */
const SHARE_SETTLED = 1e-4;

interface LightsProps {
  /** How far through the model the paper is, 0 to 1; read each frame. */
  progress: () => number;
}

/**
 * The sky's fill and the sun (`LIGHTS`). The sun's color follows the fold, cool on the bare sheet
 * and warm on the finished model, eased so that it never cuts, and warms a little more during
 * the flourish. Its direction never changes. The sun's shadow map is fitted to the paper
 * (`SUN_SHADOW`): only the paper casts into it.
 */
export function Lights({ progress }: LightsProps) {
  const sun = useRef<DirectionalLight>(null);
  const colors = useMemo(
    () => ({
      cool: new Color(LIGHTS.sunColor),
      warm: new Color(LIGHTS.sunColorWarm),
      flourish: new Color(FLOURISH.sunWarmColor),
    }),
    [],
  );
  /** The eased share of the fold (−1 before the first frame) and the flourish's warmth drawn. */
  const drawn = useRef({ share: -1, warmth: 0, rise: 0, wide: 0 });
  // A new visit has its light at once, not eased from the last one's.
  useLayoutEffect(
    () =>
      atEndOf('visit', () => {
        drawn.current.share = -1;
      }),
    [],
  );
  useFrame((_, dt) => {
    const light = sun.current;
    if (!light) return;
    // Paper held high asks the shadow map to see higher, a long sheet farther (`sunReach.ts`).
    if (sunReach.rise !== drawn.current.rise || sunReach.wide !== drawn.current.wide) {
      drawn.current.rise = sunReach.rise;
      drawn.current.wide = sunReach.wide;
      const seen = sunShadow(LIGHTS.shadowReach + sunReach.wide);
      const el = LIGHTS.sunElevationDeg * (Math.PI / 180);
      const camera = light.shadow.camera;
      camera.left = seen.left;
      camera.right = seen.right;
      camera.bottom = seen.bottom;
      camera.top = seen.top + sunReach.rise * Math.cos(el);
      camera.near = seen.near - sunReach.rise * Math.sin(el);
      camera.far = seen.far;
      light.shadow.bias = seen.bias;
      camera.updateProjectionMatrix();
    }
    const to = Math.min(1, Math.max(0, progress()));
    const was = drawn.current.share;
    const eased =
      was < 0 ? to : was + (to - was) * (1 - Math.exp((-dt * 1000) / LIGHTS.sunFollowMs));
    const share = Math.abs(to - eased) < SHARE_SETTLED ? to : eased;
    const w = sunWarmth();
    if (share === was && w === drawn.current.warmth) return;
    // The light is still on its way: the scene keeps drawing until it has arrived.
    keepDrawing();
    drawn.current.share = share;
    drawn.current.warmth = w;
    light.color.lerpColors(colors.cool, colors.warm, share).lerp(colors.flourish, w);
    light.intensity =
      (LIGHTS.sunIntensity + (LIGHTS.sunIntensityWarm - LIGHTS.sunIntensity) * share) *
      (1 + FLOURISH.sunWarmGain * w);
  });
  // The tier sets the shadow map's size; three keeps a map once made, so drop it on a change.
  const tier = useTier((t) => t.tier);
  const { shadowMapSize, shadowRadius } = TIERS[tier];
  useEffect(() => {
    const shadow = sun.current?.shadow;
    if (!shadow?.map || shadow.map.width === shadowMapSize) return;
    shadow.map.dispose();
    releaseMap(shadow);
  }, [shadowMapSize]);
  return (
    <>
      <hemisphereLight args={[LIGHTS.hemiSky, LIGHTS.hemiGround, LIGHTS.hemiIntensity]} />
      <directionalLight
        ref={sun}
        position={SUN_OFFSET}
        color={LIGHTS.sunColor}
        intensity={LIGHTS.sunIntensity}
        castShadow
        shadow-mapSize={[shadowMapSize, shadowMapSize]}
        shadow-camera-left={SUN_SHADOW.left}
        shadow-camera-right={SUN_SHADOW.right}
        shadow-camera-top={SUN_SHADOW.top}
        shadow-camera-bottom={SUN_SHADOW.bottom}
        shadow-camera-near={SUN_SHADOW.near}
        shadow-camera-far={SUN_SHADOW.far}
        shadow-bias={SUN_SHADOW.bias}
        shadow-radius={shadowRadius}
        shadow-normalBias={LIGHTS.shadowNormalBias}
      />
    </>
  );
}

function releaseMap(shadow: DirectionalLight['shadow']): void {
  shadow.map = null;
}

/** The camera's place and lens as last drawn, to tell when either has moved. */
interface Keeper {
  seen: Float64Array;
  frameAt: number;
  timer: ReturnType<typeof setTimeout> | null;
}

/** Copies the camera's matrices into `seen`; true when any number changed. */
function cameraMoved(camera: Camera, seen: Float64Array): boolean {
  const world = camera.matrixWorld.elements;
  const lens = camera.projectionMatrix.elements;
  let moved = false;
  for (let i = 0; i < 16; i++) {
    if (seen[i] !== world[i] || seen[16 + i] !== lens[i]) moved = true;
    seen[i] = world[i]!;
    seen[16 + i] = lens[i]!;
  }
  return moved;
}

function markFrame(k: Keeper, at: number): void {
  k.frameAt = at;
}

function setTimer(k: Keeper, timer: Keeper['timer']): void {
  if (k.timer !== null) clearTimeout(k.timer);
  k.timer = timer;
}

/** A press, a drag, a key or a scroll may move anything: draw, and let what moved keep it going. */
function onInput(e: Event): void {
  notePresence();
  if (e.type === 'pointermove' && (e as PointerEvent).buttons === 0) return;
  requestRedraw();
}
const INPUTS = ['pointerdown', 'pointermove', 'pointerup', 'wheel', 'keydown', 'keyup'] as const;

/**
 * Draws the scene on demand. A mark (`src/state/redraw.ts`) asks for the next frame as it is made,
 * and after the last one, or the camera's last move, the scene draws for `DRAW.settleMs` more;
 * while only the garden's petals and tree move, and are in view, it draws at the garden's slower
 * pace; otherwise it rests and draws nothing. Input, a change in any of the interface's stores, a
 * new tier or a change of the reduced-motion setting starts it again. Parked, between two pages, it
 * listens to nothing and no mark reaches it.
 */
function DrawOnDemand({ parked }: { parked: boolean }) {
  const invalidate = useThree((s) => s.invalidate);
  const clock = useThree((s) => s.clock);
  const keeper = useMemo<Keeper>(
    () => ({ seen: new Float64Array(32), frameAt: Number.NEGATIVE_INFINITY, timer: null }),
    [],
  );
  useEffect(() => {
    if (parked) return;
    const release = setFrameAsker({
      wake: () => {
        // After a rest the clock's next step would be the whole rest: start it afresh.
        if (performance.now() - keeper.frameAt > DRAW.idleGapMs) clock.getDelta();
        invalidate();
      },
      next: invalidate,
      gardenNext: () => {
        if (keeper.timer !== null) return;
        const later = () => {
          setTimer(keeper, null);
          invalidate();
        };
        setTimer(keeper, setTimeout(later, DRAW.gardenFrameMs - DRAW.frameLeadMs));
      },
    });
    for (const type of INPUTS) window.addEventListener(type, onInput, { passive: true });
    document.addEventListener('visibilitychange', requestRedraw);
    const stores = [
      usePlayer,
      useFinish,
      useLanding,
      useHelperToggles,
      useCameraView,
      useTier,
      useReducedMotion,
    ];
    const off = stores.map((store) => store.subscribe(requestRedraw));
    requestRedraw();
    return () => {
      release();
      setTimer(keeper, null);
      for (const type of INPUTS) window.removeEventListener(type, onInput);
      document.removeEventListener('visibilitychange', requestRedraw);
      for (const stop of off) stop();
    };
  }, [parked, invalidate, clock, keeper]);
  useFrame((state) => {
    const now = performance.now();
    markFrame(keeper, now);
    if (cameraMoved(state.camera, keeper.seen)) keepDrawing();
    if (now - lastActivity() < DRAW.settleMs) state.invalidate();
  });
  return null;
}

const nothing = (): void => {};

/** Marks the end of the scene's next render, once. */
function markNextRender(scene: Scene, drawn: () => void): void {
  scene.onAfterRender = () => {
    scene.onAfterRender = nothing;
    drawn();
    milestone('first-draw');
    stageDrew();
  };
}

/**
 * Canvases that have had a visit, and whether one holds a picture: what a page left stays in it
 * until something is drawn over it.
 */
const visited = new WeakMap<HTMLCanvasElement, boolean>();

/** The canvas takes the size of the stage it is in now, without waiting to be measured. */
function fitStage({ gl, size, setSize }: RootState): void {
  const at = gl.domElement.parentElement?.getBoundingClientRect();
  if (!at || at.width === 0 || at.height === 0) return;
  if (at.width !== size.width || at.height !== size.height) {
    setSize(at.width, at.height, at.top, at.left);
  }
}

/**
 * Mounts with the visit's paper and camera, so the render it marks is the first to draw them. On a
 * stage kept from page to page it also opens and ends the visit: the last page's picture is out of
 * sight until that render, and from the moment the page leaves no frame runs, so its clocks and
 * its camera are never heard again.
 */
function FirstDraw({ visit }: { visit?: number }) {
  const get = useThree((s) => s.get);
  useLayoutEffect(() => {
    const { scene, gl, clock } = get();
    const canvas = gl.domElement;
    if (visit !== undefined) {
      if (useScene.getState().request?.visit !== visit) return;
      if (visited.has(canvas)) {
        if (visited.get(canvas)) canvas.style.visibility = 'hidden';
        fitStage(get());
        // The clock's first step is not the time between the pages.
        clock.getDelta();
      } else {
        visited.set(canvas, false);
      }
      // A canvas's first visit too: one that came up while the next page's scene was still on its way
      // was stopped there (`Parked`).
      setFrames(get().internal, true);
      // What was asked for while the frames stood still went unheard: ask again.
      requestRedraw();
    }
    markNextRender(scene, () => {
      visited.set(canvas, true);
      canvas.style.visibility = '';
    });
    if (visit === undefined) return;
    return useScene.subscribe(({ request }) => {
      if (request?.visit === visit) return;
      setFrames(get().internal, false);
      // Before the next page's words are painted: they never stand over this page's picture.
      if (visited.get(canvas)) canvas.style.visibility = 'hidden';
    });
  }, [get, visit]);
  return null;
}

/** Between two pages: a stage whose page left while it was still being set up stops here. */
function Parked() {
  const get = useThree((s) => s.get);
  useEffect(() => setFrames(get().internal, false), [get]);
  return null;
}

/** The frame times the tier is chosen from. */
interface Probe {
  /** When the last frame was drawn, or null when the next gap says nothing about the device. */
  lastAt: number | null;
  /** Gaps still to pass over before any is measured. */
  toSkip: number;
  gaps: number[];
  /** The sum of `gaps`: how long the probe has been measuring, ms. */
  measuredMs: number;
}

function probeFrame(p: Probe, now: number): void {
  const last = p.lastAt;
  p.lastAt = now;
  if (last === null) return;
  if (p.toSkip > 0) {
    p.toSkip--;
    return;
  }
  p.gaps.push(now - last);
  p.measuredMs += now - last;
  const enough = p.gaps.length >= TIER_PROBE.frames;
  if (!enough && p.measuredMs < TIER_PROBE.maxMs) return;
  const sorted = p.gaps.toSorted((a, b) => a - b);
  settleTier(enough ? sorted[Math.floor(sorted.length / 2)]! : null);
}

/** The page was hidden or shown: the gap this falls in is not the device's doing. */
function dropGap(p: Probe): void {
  p.lastAt = null;
}

/**
 * Chooses the tier while the scene is still hidden: draws every frame on the high tier and
 * settles on the median time between them (`TIER_PROBE`).
 */
function TierProbe() {
  const probe = useMemo<Probe>(
    () => ({ lastAt: null, toSkip: TIER_PROBE.skipFrames, gaps: [], measuredMs: 0 }),
    [],
  );
  useEffect(() => {
    const onVisibility = () => dropGap(probe);
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [probe]);
  useFrame(() => {
    keepDrawing();
    probeFrame(probe, performance.now());
  });
  return null;
}

export interface StageProps {
  /** The paper on the slab, the per-frame clocks and the camera's view. */
  children?: ReactNode;
  /**
   * The visit this stage is drawn for (`src/state/scene.ts`), null between two pages. Left out for a
   * stage that belongs to one page and goes with it (the lab's).
   */
  visit?: number | null;
  /** The slab is washed and dries with the fold. */
  washed?: boolean;
  /** Draw every frame, whether or not anything moves (the lab, whose overlays follow no mark). */
  always?: boolean;
  /** The share of the fold the light is set for, 0 to 1; the player's where it is left out. */
  progress?: (() => number) | undefined;
}

/**
 * The canvas with lights and the garden (sky, fog, gravel, slab); `children` are the paper on the
 * slab and the camera's view (`cameraViews.ts`). It stays hidden until the tier is chosen and the
 * scene has been drawn once, and while the browser has taken its context; it draws on demand. Over
 * it lies the still that the camera's cross-fades fade out (`cameraFade.ts`).
 */
export function Stage({ children, ...stage }: StageProps) {
  return (
    <>
      <StageCanvas {...stage}>{children}</StageCanvas>
      <canvas className="camera-fade" ref={setFadeOverlay} aria-hidden="true" />
    </>
  );
}

/**
 * A browser may take a canvas's context away. The page is told, so it can say so; asking the
 * browser to keep the canvas lets the context come back, and the scene then draws again. A canvas
 * that has left the page loses its context too, when its renderer is put away: that is no news.
 */
function watchContext(canvas: HTMLCanvasElement): void {
  canvas.addEventListener('webglcontextlost', (e) => {
    if (!canvas.isConnected) return;
    e.preventDefault();
    stageLost(true);
  });
  canvas.addEventListener('webglcontextrestored', () => {
    if (!canvas.isConnected) return;
    stageLost(false);
    requestRedraw();
  });
}

/** Lets the canvas's loop run, or stops it where it is. */
function setFrames(internal: { active: boolean }, run: boolean): void {
  internal.active = run;
}

/**
 * An error thrown while a frame is drawn reaches no boundary: the loop has already asked for the
 * next frame, and throws again in each. A frame that began and never ended is such a frame: the
 * drawing stops, and the stage fails where a boundary can catch it.
 */
function FrameWatch() {
  const get = useThree((s) => s.get);
  useEffect(() => {
    let drawing = false;
    const before = addEffect(() => {
      const { internal, frameloop } = get();
      if (drawing) {
        setFrames(internal, false);
        stageBroke();
      }
      drawing = internal.active && (frameloop === 'always' || internal.frames > 0);
    });
    const after = addAfterEffect(() => {
      drawing = false;
    });
    return () => {
      before();
      after();
    };
  }, [get]);
  return null;
}

/** Draws the scene afresh, outside its loop, for a picture of it (`picture.ts`). */
function PictureSource() {
  const get = useThree((s) => s.get);
  useEffect(
    () =>
      setPictureSource(() => {
        const { gl, scene, camera } = get();
        gl.render(scene, camera);
        return gl.domElement;
      }),
    [get],
  );
  return null;
}

function StageCanvas({ children, visit, always = false, washed = false, progress }: StageProps) {
  const tier = useTier((t) => t.tier);
  const settled = useTier((t) => t.settled);
  // Once in sight it stays so: between two pages `FirstDraw` hides the last page's picture.
  const drew = useStage((s) => s.drew);
  const [shown, setShown] = useState(false);
  // A frame later, so that the canvas has been hidden on the page and has something to fade from.
  useEffect(() => {
    if (!settled || !drew) return;
    const next = requestAnimationFrame(() => setShown(true));
    return () => cancelAnimationFrame(next);
  }, [settled, drew]);
  useLayoutEffect(() => {
    if (shown) milestone('stage-shown');
  }, [shown]);
  useEffect(() => stageGone, []);
  // A canvas without its context is a blank sheet with the browser's own mark on it: hidden.
  const lost = useStage((s) => s.lost);
  if (useStage((s) => s.broke)) throw new Error('a frame could not be drawn');
  return (
    <Canvas
      className={shown && !lost ? 'stage-canvas' : 'stage-canvas is-warming'}
      frameloop={always ? 'always' : 'demand'}
      shadows={{ type: PCFShadowMap }}
      dpr={[1, TIERS[tier].dprMax]}
      gl={RENDERER}
      onCreated={({ gl }) => {
        chooseSunFilter(gl);
        watchContext(gl.domElement);
      }}
      camera={{
        fov: CAMERA.fov,
        near: CAMERA.near,
        far: CAMERA.far,
        position: DEFAULT_CAMERA_OFFSET,
      }}
    >
      <color attach="background" args={[SCENE_BACKGROUND]} />
      {visit === null ? (
        <Parked />
      ) : (
        <FirstDraw key={`first-${visit}`} {...(visit ? { visit } : {})} />
      )}
      <FrameWatch />
      <PictureSource />
      <CameraDirector />
      {always ? null : <DrawOnDemand parked={visit === null} />}
      {settled || visit === null ? null : <TierProbe key={`probe-${visit}`} />}
      <Lights progress={progress ?? shownProgress} />
      <Garden washed={washed} />
      {children}
    </Canvas>
  );
}
