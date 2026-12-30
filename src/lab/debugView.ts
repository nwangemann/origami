// The lab's overlays on the paper: which are on, and the painter that writes
// vertex colors (levels, the moving set) and crease colors (angles) into the paper's buffers.
import {
  BufferAttribute,
  type BufferGeometry,
  Color,
  type LineBasicMaterial,
  type MeshStandardMaterial,
} from 'three';
import { focusAt, movingFacets, type Focus } from '../engine/motion/focus.ts';
import { levelsOf } from '../engine/motion/levels.ts';
import type { FlatState, Model } from '../engine/types.ts';
import { LAB_COLORS } from './numbers.ts';
import { PAPER } from '../scene/paper/numbers.ts';
import type { PaperMeshData } from '../engine/mesh/buildMesh.ts';
import {
  setVertexColors,
  setWireframe,
  tintPaper,
  type PaperGeometries,
} from '../scene/paper/paperMaterial.ts';

export interface DebugView {
  wireframe: boolean;
  ids: boolean;
  levels: boolean;
  angles: boolean;
  moving: boolean;
  hinge: boolean;
  /** The solver's coarse mesh while a solved phase plays (lab only). */
  solver: boolean;
}

export const NO_DEBUG: DebugView = {
  wireframe: false,
  ids: false,
  levels: false,
  angles: false,
  moving: false,
  hinge: false,
  solver: false,
};

/** What a painter has written, so an unchanged view costs nothing. */
export interface Painter {
  mesh: PaperMeshData;
  geoms: PaperGeometries;
  surface: MeshStandardMaterial;
  creases: LineBasicMaterial;
  focus: Focus;
  facetKey: unknown[];
  creaseKey: unknown[];
  colors: Float32Array;
  lineColors: Float32Array;
}

/** The geometry's color buffer, added (all white) on first use. */
function colorArray(g: BufferGeometry, length: number): Float32Array {
  const have = g.getAttribute('color');
  if (have) return have.array as Float32Array;
  const array = new Float32Array(length).fill(1);
  g.setAttribute('color', new BufferAttribute(array, 3));
  return array;
}

/** Adds the color attributes to the paper's geometries. */
export function makePainter(
  mesh: PaperMeshData,
  geoms: PaperGeometries,
  surface: MeshStandardMaterial,
  creases: LineBasicMaterial,
): Painter {
  // Strict mode builds a painter twice: the second must share the first's buffers.
  const colors = colorArray(geoms.surface, mesh.positions.length);
  const lineColors = colorArray(geoms.creases, mesh.creasePositions.length);
  return {
    mesh,
    geoms,
    surface,
    creases,
    focus: {} as Focus,
    facetKey: [],
    creaseKey: [],
    colors,
    lineColors,
  };
}

const sameKey = (a: readonly unknown[], b: readonly unknown[]): boolean =>
  a.length === b.length && a.every((x, i) => x === b[i]);

const low = new Color(LAB_COLORS.levelLow);
const high = new Color(LAB_COLORS.levelHigh);
const neutral = new Color(LAB_COLORS.neutral);
const tint = new Color(LAB_COLORS.moving);
const valley = new Color(LAB_COLORS.valley);
const mountain = new Color(LAB_COLORS.mountain);
const flat = new Color(LAB_COLORS.flat);
const work = new Color();

function levelRange(model: Model, state: FlatState): [number, number] {
  const levels = levelsOf(model, state);
  let lo = Infinity;
  let hi = -Infinity;
  for (const id of model.finalLeaves) {
    const l = levels.get(id) ?? 0;
    lo = Math.min(lo, l);
    hi = Math.max(hi, l);
  }
  return Number.isFinite(lo) ? [lo, hi] : [0, 0];
}

function paintFacets(pt: Painter, model: Model, view: DebugView, focus: Focus): void {
  const { mesh, colors } = pt;
  const levels = view.levels ? levelsOf(model, focus.nearest) : null;
  const [lo, hi] = levels ? levelRange(model, focus.nearest) : [0, 0];
  const mover = view.moving ? movingFacets(focus.phaseRef) : null;
  mesh.facets.forEach((id, slot) => {
    if (levels) work.copy(low).lerp(high, hi === lo ? 0 : ((levels.get(id) ?? 0) - lo) / (hi - lo));
    else work.copy(neutral);
    if (mover?.has(id)) work.lerp(tint, LAB_COLORS.movingMix);
    const v0 = mesh.vertexStart[slot]!;
    const v1 = v0 + mesh.vertexCount[slot]!;
    for (let v = v0; v < v1; v++) {
      colors[v * 3] = work.r;
      colors[v * 3 + 1] = work.g;
      colors[v * 3 + 2] = work.b;
    }
  });
  pt.geoms.surface.getAttribute('color').needsUpdate = true;
}

function paintCreases(pt: Painter, state: FlatState): void {
  const { mesh, lineColors } = pt;
  mesh.creases.forEach((seg, k) => {
    const angle = state.angle.get(seg.crease ?? -1) ?? 0;
    const c = angle > 0.5 ? valley : angle < -0.5 ? mountain : flat;
    for (let e = 0; e < 2; e++) {
      lineColors[k * 6 + e * 3] = c.r;
      lineColors[k * 6 + e * 3 + 1] = c.g;
      lineColors[k * 6 + e * 3 + 2] = c.b;
    }
  });
  pt.geoms.creases.getAttribute('color').needsUpdate = true;
}

/**
 * Applies `view` to the paper for playhead `p`. Cheap when nothing changed: it compares a small
 * key of what the colors depend on (the state and phase nearest the playhead, and the flags).
 */
export function paintDebug(pt: Painter, model: Model, view: DebugView, p: number): void {
  setWireframe(pt.surface, view.wireframe);
  const paintSurface = view.levels || view.moving;
  setVertexColors(pt.surface, paintSurface);
  tintPaper(pt.surface, paintSurface ? '#ffffff' : null);
  setVertexColors(pt.creases, view.angles);
  pt.creases.color.set(view.angles ? '#ffffff' : PAPER.creaseColor);
  pt.creases.opacity = view.angles ? LAB_COLORS.creaseOpacity : PAPER.creaseOpacity;
  if (!paintSurface && !view.angles) return;
  const focus = focusAt(model, p, pt.focus);
  if (!focus) return;
  const facetKey = [paintSurface, view.levels, view.moving, focus.nearest, focus.phaseRef, model];
  if (paintSurface && !sameKey(facetKey, pt.facetKey)) {
    pt.facetKey = facetKey;
    paintFacets(pt, model, view, focus);
  }
  const creaseKey = [view.angles, focus.nearest, model];
  if (view.angles && !sameKey(creaseKey, pt.creaseKey)) {
    pt.creaseKey = creaseKey;
    paintCreases(pt, focus.nearest);
  }
}
