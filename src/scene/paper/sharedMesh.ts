// The page's paper meshes. Building one takes over a tenth of a second for the crane, and React
// asks for it more than once: a scene that is thrown away before it mounts, the landing and then
// the tutorial, the contact sheet's many views. A model's mesh is therefore built once a page and
// kept, never posed; every use gets its own copy of the arrays a pose is written into and shares
// the rest, which nothing writes to once the mesh is built.
import { boxHeights } from '../../engine/box.ts';
import { bloomRig, type BloomRig } from '../../engine/motion/bloom.ts';
import { levelsOf } from '../../engine/motion/levels.ts';
import type { Model } from '../../engine/types.ts';
import { bloomOf, dropBloom } from '../../state/bloom.ts';
import { WAIT } from '../../design/pages.ts';
import { buildPaperMesh, writePose, type PaperMeshData } from '../../engine/mesh/buildMesh.ts';

const built = new WeakMap<Model, PaperMeshData>();

function keptMeshOf(model: Model): PaperMeshData {
  let kept = built.get(model);
  if (!kept) {
    kept = buildPaperMesh(model);
    built.set(model, kept);
  }
  return kept;
}

let paperCodeIsIn = false;

/** The paper's component has loaded, and three.js with it: the scene builds the mesh itself now. */
export function paperCodeArrived(): void {
  paperCodeIsIn = true;
}

/**
 * Builds a model's mesh ahead of the scene that draws it, in a task of its own, if the scene's
 * code is still on its way a moment after the model is ready: on a slow network the page has
 * nothing else to do then. Where the code comes at once the build would only hold the scene back.
 * A build that throws is left to the scene, which builds again and has a boundary to say so.
 * Returns what calls the build off, for a page that is left before it starts.
 */
export function buildMeshAhead(model: Model): () => void {
  const timer = setTimeout(() => {
    if (paperCodeIsIn) return;
    try {
      keptMeshOf(model);
    } catch {
      // Thrown again by `paperMeshOf`, where the page can tell the visitor.
    }
  }, WAIT.meshAheadMs);
  return () => clearTimeout(timer);
}

/**
 * Gets a model's first pose done, on a copy nobody sees: what a pose needs is made once a model and
 * kept (`rigs` in `src/engine/motion/pose.ts`), and the next copy is posed in no time.
 */
export function poseAhead(model: Model): void {
  writePose(paperMeshOf(model), model, model.steps.length);
}

/** A model's paper mesh at the page's scale, to be posed by its caller alone. */
export function paperMeshOf(model: Model): PaperMeshData {
  const kept = keptMeshOf(model);
  const creasePositions = kept.creasePositions.slice();
  const edgePositions = kept.edgePositions.slice();
  const [creases, edges] = kept.lineSets;
  return {
    ...kept,
    positions: kept.positions.slice(),
    normals: kept.normals.slice(),
    order: kept.order.slice(),
    creasePositions,
    edgePositions,
    lineSets: [
      { ...creases, out: creasePositions },
      { ...edges, out: edgePositions },
    ],
  };
}

/** A model's bloom, ready to pose: it writes into arrays of its own, which the drawn mesh copies. */
export interface PaperBloom {
  rig: BloomRig;
  mesh: PaperMeshData;
  /** The finished paper's place among touching layers, per facet (`PoseInfo.order`). */
  order: Float32Array;
  /** Its place in the whole stack, per facet: 0 the bottom to 1 the top, minus where face down. */
  stack: Float32Array;
}

/** Where each facet of the finished paper lies in its stack (`PaperBloom.stack`). */
function stackOf(model: Model, mesh: PaperMeshData): Float32Array {
  const last = model.states.at(-1)!;
  const { xf } = last;
  const opened = model.steps.at(-1)?.phases.at(-1)?.transition;
  const box = opened?.kind === 'open' ? opened.box : undefined;
  if (box) {
    // The corners of a box lie folded shut on its ends, which the flat stack does not say.
    const heights = boxHeights(box, levelsOf(model, last));
    const most = Math.max(1, ...[...heights.values()].map(Math.abs));
    return Float32Array.from(mesh.facets, (id) => {
      const t = xf.get(id)!;
      return (Math.sign(t.a * t.d - t.b * t.c) * heights.get(id)!) / most;
    });
  }
  const { rank } = last;
  const top = Math.max(1, ...rank.values());
  return Float32Array.from(mesh.facets, (id) => {
    const t = xf.get(id)!;
    return (Math.sign(t.a * t.d - t.b * t.c) * rank.get(id)!) / top;
  });
}

const blooms = new WeakMap<Model, PaperBloom>();

/**
 * A model's bloom, bound the first time it is asked for, which takes up to a tenth of a second; null
 * without its file, or with one that does not fit. The model's motions must be in play.
 */
export function paperBloomOf(model: Model): PaperBloom | null {
  const kept = blooms.get(model);
  if (kept) return kept;
  const file = bloomOf(model);
  if (!file) return null;
  try {
    const mesh = paperMeshOf(model);
    const order = writePose(mesh, model, model.steps.length).order.slice();
    const bloom = { rig: bloomRig(file, model, mesh), mesh, order, stack: stackOf(model, mesh) };
    blooms.set(model, bloom);
    return bloom;
  } catch (e) {
    dropBloom(model, e instanceof Error ? e.message : String(e));
    return null;
  }
}
