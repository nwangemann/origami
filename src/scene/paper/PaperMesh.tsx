import { paperOf, stepPaperColor } from '../../state/paperColor.ts';
import { paperNow } from '../../state/paperNow.ts';
import { useFrame } from '@react-three/fiber';
import { use, useEffect, useLayoutEffect, useMemo, useRef, type ReactNode } from 'react';
import type { Group, MeshStandardMaterial } from 'three';
import { decodeFinished, type FinishedPaper } from '../../engine/motion/finished.ts';
import { bloomLayers, poseBloom } from '../../engine/motion/bloom.ts';
import { stepMovers } from '../../engine/motion/focus.ts';
import type { PoseInfo } from '../../engine/motion/pose.ts';
import { solvedVersion } from '../../engine/motion/prepared.ts';
import type { Model } from '../../engine/types.ts';
import { ensureBloom } from '../../state/bloom.ts';
import { finishedFile, hurryTheRest, needTheRest, waitsToMove } from '../../state/finished.ts';
import { milestone } from '../../state/milestones.ts';
import { passageBlooms, passageOf } from '../../state/passage.ts';
import { keepDrawing } from '../../state/redraw.ts';
import {
  ensureOpenness,
  opennessHold,
  opennessOf,
  opennessState,
  reportOpenness,
} from '../../state/openness.ts';
import { stepPrint } from '../../state/pattern.ts';
import { useStage } from '../../state/stage.ts';
import { useTier } from '../../state/tier.ts';
import { OPENNESS, PAPER } from './numbers.ts';
import { PASSAGE } from '../../design/pages.ts';
import { setSunWide, sheetWide } from '../sunReach.ts';
import {
  visibleCreaseCount,
  writeFinished,
  writeNormals,
  writeOrder,
  writePose,
  writeSeamPose,
  type PaperMeshData,
} from '../../engine/mesh/buildMesh.ts';
import {
  disposePaper,
  disposeXray,
  makePaperGeometries,
  makePaperMaterial,
  makeXrayGeometries,
  makeXrayMaterial,
  setCreaseStep,
  setOpennessMix,
  setPaperColors,
  setPrint,
  setXraySubset,
  uploadOpenness,
  uploadPose,
  type PaperGeometries,
} from './paperMaterial.ts';
import { FoldPreviews } from './FoldPreview.tsx';
import { buildPaperLines, lineSets } from './paperLines.ts';
import { RestingPetal } from './RestingPetal.tsx';
import { SampleCard } from './SampleCard.tsx';
import { siteOf } from '../../modelSites.ts';
import { poseStats, recordPose } from './poseStats.ts';
import { readyPaper } from './readyPaper.ts';
import { paperBloomOf, paperCodeArrived, paperMeshOf, type PaperBloom } from './sharedMesh.ts';

milestone('paper-chunk');
paperCodeArrived();

/** The paper as it is drawn, for what lies over it. */
export interface DrawnPaper {
  model: Model;
  mesh: PaperMeshData;
  geoms: PaperGeometries;
  material: MeshStandardMaterial;
  playhead: () => number;
}

interface Props {
  model: Model;
  /** Reads the playhead p (step index plus progress) each frame. */
  playhead: () => number;
  /** Draws over the paper, in its group: the lab's overlays, which only the lab loads. */
  renderOverlay?: (paper: DrawnPaper) => ReactNode;
  /**
   * X-ray: the 0-based step whose moving facets stay solid while the rest of the
   * paper turns translucent; null or left out for the plain paper.
   */
  xrayStep?: number | null;
  /**
   * Reads how far the whole paper is raised above its pose each frame, meters (the flourish's
   * rise).
   */
  lift?: () => number;
  /**
   * The paper only rests here (the chooser): what it needs to fold is not brought in, and no
   * fold is previewed on it.
   */
  still?: boolean;
}

/**
 * What the last frame wrote, so an unchanged playhead costs nothing. `solved` is the
 * `solvedVersion()` it was written at: a newly arrived (or newly played) solve re-poses a still
 * playhead.
 */
interface Written {
  mesh: PaperMeshData;
  p: number;
  solved: number;
  facing: Int8Array;
  /** The step whose two resting states' openness is in the geometry (−1: none yet). */
  openStep: number;
  /** Whether the baked openness fits this mesh; null until it has arrived and been compared. */
  openFits: boolean | null;
  /** The shade in the geometry is of a step the paper has left with no other to follow: it goes. */
  openLeft: boolean;
  /** How far the shade has come in since the baked openness arrived, 0 to 1. */
  openAmount: number;
  /** The pose is the finished paper's file's: it stands until the playhead moves. */
  fromFile: boolean;
  /** The pose is the bloom's: the step's own is written once the bloom is over. */
  bloomed: boolean;
  /** The bloom's two ends are the openness in the geometry. */
  openBloom: boolean;
  /** The pose's step and progress through it, as last written. */
  step: number;
  f: number;
}

/** Poses the paper at `p` and pushes it to the GPU, timing the update. */
function update(
  mesh: PaperMeshData,
  geoms: PaperGeometries,
  model: Model,
  p: number,
  w: Written,
): void {
  const t0 = performance.now();
  const info = writePose(mesh, model, p);
  const t1 = performance.now();
  writeNormals(mesh, info, w.facing);
  writeSeamPose(mesh);
  uploadPose(geoms, mesh.visibleCreases, writeOrder(mesh, info));
  if (import.meta.env.DEV) recordPose(poseStats, t1 - t0, performance.now() - t0);
  w.p = p;
  w.fromFile = false;
  w.bloomed = false;
  w.solved = solvedVersion();
  w.step = info.step;
  w.f = info.f;
}

/** What a bloom's pose says of its facets: none lies flat, and each is shaded from its triangles. */
const turning = (facets: number, order: Float32Array): BloomPose => ({
  facing: new Int8Array(facets),
  rigid: new Uint8Array(facets),
  normal: new Float32Array(0),
  order,
});
type BloomPose = Pick<PoseInfo, 'facing' | 'rigid' | 'normal' | 'order'>;
const bloomPoses = new WeakMap<PaperBloom, BloomPose>();

/** The depth a bloom's stack is drawn with at the share `u` of the way, meters. */
function stackDepth(u: number): number {
  const [from, to] = PAPER.bloomStackGoes;
  const comes = Math.min(1, u / PAPER.bloomStackIn);
  const goes = Math.min(1, Math.max(0, (u - from) / (to - from)));
  return PAPER.bloomStackMeters * comes * (1 - goes);
}

/** Poses the paper in the running passage's bloom, at the playhead `p`, and uploads it. */
function updateBloom(
  mesh: PaperMeshData,
  geoms: PaperGeometries,
  model: Model,
  bloom: PaperBloom,
  p: number,
  w: Written,
): void {
  const n = model.steps.length;
  const u = 1 - p / n;
  poseBloom(bloom.rig, u);
  mesh.positions.set(bloom.mesh.positions);
  mesh.creasePositions.set(bloom.mesh.creasePositions);
  mesh.edgePositions.set(bloom.mesh.edgePositions);
  let pose = bloomPoses.get(bloom);
  if (!pose) {
    pose = turning(mesh.facets.length, bloom.order.slice());
    bloomPoses.set(bloom, pose);
  }
  // Touching layers lose their order as they part; the stack's holds until the paper is open.
  const layers = bloomLayers(bloom.rig, u);
  const stack = stackDepth(u) / PAPER.orderStepMeters;
  for (let slot = 0; slot < pose.order.length; slot++)
    pose.order[slot] = bloom.order[slot]! * layers + bloom.stack[slot]! * stack;
  writeNormals(mesh, pose, w.facing);
  writeSeamPose(mesh);
  mesh.visibleCreases = visibleCreaseCount(mesh, Math.ceil(p));
  uploadPose(geoms, mesh.visibleCreases, writeOrder(mesh, pose));
  w.p = p;
  w.fromFile = false;
  w.bloomed = true;
  w.solved = solvedVersion();
  w.step = Math.min(n - 1, Math.floor(p));
  w.f = p - w.step;
}

/**
 * Puts the finished paper on the mesh from its file, its shade with it, as the end of the last step.
 */
function rest(
  mesh: PaperMeshData,
  geoms: PaperGeometries,
  model: Model,
  paper: FinishedPaper,
  w: Written,
): void {
  const n = model.steps.length;
  w.p = n;
  w.fromFile = true;
  w.bloomed = false;
  w.step = n - 1;
  w.f = 1;
  const reordered = writeFinished(mesh, model, paper);
  uploadPose(geoms, mesh.visibleCreases, reordered);
  uploadOpenness(geoms, mesh, ...paper.open, paper.hold);
  w.openStep = w.step;
  w.openAmount = 1;
}

/** The finished paper a waiting model rests from, or null when its file is of another mesh. */
function finishedPaper(model: Model, mesh: PaperMeshData): FinishedPaper | null {
  const file = finishedFile(model);
  if (!file) return null;
  try {
    return decodeFinished(file, model, mesh);
  } catch (e) {
    if (import.meta.env.DEV) console.warn(`[finished] ${model.id}: ${(e as Error).message}.`);
    return null;
  }
}

/**
 * Whether the baked openness fits this mesh: it is per vertex, so every facet must have the
 * number of vertices it was computed on.
 */
const fits = (counts: readonly number[], mesh: PaperMeshData): boolean =>
  counts.length === mesh.vertexCount.length && counts.every((n, k) => n === mesh.vertexCount[k]);

/**
 * The paper at the playhead. Its creases and raw edges are drawn by its own shader.
 */
export function PaperMesh({
  model,
  playhead,
  renderOverlay,
  xrayStep = null,
  lift,
  still = false,
}: Props) {
  const group = useRef<Group>(null);
  const mesh = useMemo(() => paperMeshOf(model), [model]);
  const wide = useMemo(() => sheetWide(model), [model]);
  const end = useMemo(() => finishedPaper(model, mesh), [model, mesh]);
  // A file this browser's mesh does not fit: the scene waits for the motions, as for any step.
  if (!end && waitsToMove(model)) use(needTheRest(model));
  const geoms = useMemo(
    () => makePaperGeometries(mesh, buildPaperLines(mesh, model)),
    [mesh, model],
  );
  const material = useMemo(
    () =>
      makePaperMaterial(
        model.meta.colorFront,
        model.meta.colorBack,
        lineSets(mesh, model),
        model.sheet,
      ),
    [mesh, model],
  );
  const written = useRef<Written | null>(null);
  const xrayMaterial = useMemo(
    () =>
      makeXrayMaterial(
        model.meta.colorFront,
        model.meta.colorBack,
        lineSets(mesh, model),
        model.sheet,
      ),
    [mesh, model],
  );
  // The color last written to the two materials: none while they hold the model's own.
  const dyed = useRef({ material, key: '' });
  const settled = useTier((s) => s.settled);
  const inSight = useStage((s) => s.drew) && settled;
  useEffect(() => {
    if (!waitsToMove(model)) {
      void ensureOpenness(model);
      void ensureBloom(model);
      return;
    }
    if (!inSight || still) return;
    let gone = false;
    // A failure here is told when a move is wanted (`hurryTheRest`).
    readyPaper(model, () => gone).catch(() => {});
    return () => {
      gone = true;
    };
  }, [model, inSight, still]);

  useFrame((_, delta) => {
    let w = written.current;
    if (w?.mesh !== mesh) {
      w = {
        mesh,
        p: Number.NaN,
        solved: -1,
        facing: new Int8Array(mesh.facets.length),
        openStep: -1,
        openFits: null,
        openLeft: false,
        openAmount: 0,
        fromFile: false,
        bloomed: false,
        openBloom: false,
        step: 0,
        f: 0,
      };
      written.current = w;
    }
    const p = playhead();
    const waits = waitsToMove(model);
    if (waits && end && p === model.steps.length) {
      if (p !== w.p) rest(mesh, geoms, model, end, w);
    } else if (waits) {
      hurryTheRest(model);
    } else if (passageBlooms(model) && paperBloomOf(model)) {
      if (p !== w.p || !w.bloomed) updateBloom(mesh, geoms, model, paperBloomOf(model)!, p, w);
    } else if (w.bloomed || p !== w.p || (w.solved !== solvedVersion() && !w.fromFile)) {
      update(mesh, geoms, model, p, w);
    }
    // While a passage runs, its paper alone is the paper as drawn (the chooser holds others).
    if (!passageOf() || passageOf(model)) {
      paperNow.positions = mesh.positions;
      paperNow.count = mesh.ownVertices * 3;
      // A paper that only rests is folded, and lies within the reach of a square.
      setSunWide(still && !passageOf(model) ? 0 : wide);
    }
    // The openness of the two resting states the step lies between, once it has arrived.
    const open = opennessOf(model);
    if (open && w.openFits === null) {
      w.openFits = fits(open.counts, mesh);
      if (!w.openFits) reportOpenness(model, 'the file was baked on another mesh');
    }
    // The finished paper's file has the shade of the last step alone. Paper that leaves that step
    // before the other states' has come loses it slowly, held as it was where the step began.
    if (!w.bloomed && w.openBloom) {
      w.openBloom = false;
      w.openStep = -1;
    }
    if (w.openStep >= 0 && w.openStep !== w.step && !(open && w.openFits)) w.openLeft = true;
    if (w.openLeft && w.openAmount === 0) w.openLeft = false;
    if (w.openLeft) {
      keepDrawing();
      w.openAmount = Math.max(0, w.openAmount - delta / OPENNESS.arriveSeconds);
      setOpennessMix(material, 0, w.openAmount);
      setOpennessMix(xrayMaterial, 0, w.openAmount);
    } else if (w.bloomed && open && w.openFits) {
      const n = model.steps.length;
      if (!w.openBloom) {
        uploadOpenness(geoms, mesh, opennessState(open, n), opennessState(open, 0), null);
        w.openBloom = true;
        w.openStep = w.step;
      }
      if (w.openAmount < 1) keepDrawing();
      w.openAmount = Math.min(1, w.openAmount + delta / OPENNESS.arriveSeconds);
      setOpennessMix(material, 1 - p / n, w.openAmount);
      setOpennessMix(xrayMaterial, 1 - p / n, w.openAmount);
    } else if (w.fromFile) {
      setOpennessMix(material, w.f, w.openAmount);
      setOpennessMix(xrayMaterial, w.f, w.openAmount);
    } else if ((open && w.openFits) || w.openStep === w.step) {
      if (open && w.openStep !== w.step) {
        // A step's two ends; past the last state `opennessState` gives the last again.
        uploadOpenness(
          geoms,
          mesh,
          opennessState(open, w.step),
          opennessState(open, w.step + 1),
          opennessHold(open, w.step),
        );
        w.openStep = w.step;
      }
      // The shading eases in once its file has arrived: drawn until it is whole.
      if (w.openAmount < 1) keepDrawing();
      w.openAmount = Math.min(1, w.openAmount + delta / OPENNESS.arriveSeconds);
      setOpennessMix(material, w.f, w.openAmount);
      setOpennessMix(xrayMaterial, w.f, w.openAmount);
    }
    setCreaseStep(material, w.step, w.f);
    setCreaseStep(xrayMaterial, w.step, w.f);
    const dye = stepPaperColor();
    const key = dye.to || dye.mix < 1 ? `${dye.from}:${dye.to}:${dye.mix}` : '';
    if (dyed.current.material !== material) dyed.current = { material, key: '' };
    if (dyed.current.key !== key) {
      dyed.current.key = key;
      const from = paperOf(model.meta, dye.from);
      const to = paperOf(model.meta, dye.to);
      setPaperColors(material, from, to, dye.mix);
      setPaperColors(xrayMaterial, from, to, dye.mix);
    }
    const print = stepPrint();
    const folded = w.step === model.steps.length - 1 ? w.f : 0;
    setPrint(material, model.id, print.pattern, print.amount, folded);
    setPrint(xrayMaterial, model.id, print.pattern, print.amount, folded);
    if (lift && group.current) group.current.position.y = lift();
  }, -1);

  // X-ray: two meshes over the paper's own arrays; the split by facet changes only with the step.
  const xrayParts = useMemo(() => makeXrayGeometries(geoms), [geoms]);
  // Before the frame that first shows the x-ray, so its meshes are never drawn empty.
  useLayoutEffect(() => {
    if (xrayStep !== null) setXraySubset(xrayParts, mesh, stepMovers(model, xrayStep));
  }, [xrayParts, mesh, model, xrayStep]);
  useEffect(() => () => disposeXray(xrayParts), [xrayParts]);
  useEffect(() => () => xrayMaterial.dispose(), [xrayMaterial]);
  const showXray = xrayStep !== null;
  const card = siteOf(model.id)?.card;

  useEffect(() => () => disposePaper(geoms), [geoms]);
  useEffect(
    () => () => {
      paperNow.positions = null;
    },
    [],
  );
  // A little after the paper has gone: the next page's paper, drawn first in between, then finds
  // the shader's program still there, where it would be compiled again in that frame.
  useEffect(
    () => () => {
      setTimeout(() => material.dispose(), PASSAGE.shaderKeptMs);
    },
    [material],
  );

  return (
    <group ref={group}>
      <mesh
        geometry={geoms.surface}
        material={material}
        castShadow
        receiveShadow
        visible={!showXray}
      />
      {showXray ? (
        <>
          <mesh geometry={xrayParts.moving} material={material} castShadow receiveShadow />
          <mesh geometry={xrayParts.rest} material={xrayMaterial} receiveShadow />
        </>
      ) : null}
      {renderOverlay?.({ model, mesh, geoms, material, playhead })}
      <RestingPetal model={model.id} paper={mesh} />
      {card ? <SampleCard model={model} place={card} playhead={playhead} /> : null}
      {still ? null : (
        <FoldPreviews model={model} sheetMeters={mesh.sheetMeters} baseMeters={mesh.baseMeters} />
      )}
    </group>
  );
}
