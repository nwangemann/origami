// What the paper's shader needs to draw creases and raw edges itself, in the paper's own tone:
// for every vertex, how far it lies from each side of its facet, and what each side is. A facet
// is convex and mostly has three or four sides, so a vertex carries one distance a side, and four
// more only in a model with a facet of five to eight sides; a distance to a straight line is linear across a triangle, so every pixel knows exactly how far it is from each
// line, whatever the grid. A side's kind is the same at all of a facet's vertices. No three.js.
import { facetOf } from '../../engine/state.ts';
import type { Model, Vec2 } from '../../engine/types.ts';
import type { PaperMeshData } from '../../engine/mesh/buildMesh.ts';

/** Sides in one set, which fills one shader attribute; and the sets a facet may need. */
export const LINE_SIDES = 4;
const LINE_SETS = 2;
/** A side's kind where it is a raw edge of the sheet, and where nothing is ever drawn. */
export const LINE_RAW = 250;
export const LINE_NONE = 255;
/** A distance no line reaches, paper units. */
const FAR = 9;
/** A point this near a segment is on it, paper units. */
const ON = 1e-6;

/** One set of sides, for every vertex. */
export interface LineSet {
  /** Per vertex, `LINE_SIDES` distances to its facet's sides, paper units. */
  distance: Float32Array;
  /**
   * Per vertex and side: the step that first folds the crease on that side (0-based, so the
   * crease shows from that step on), `LINE_RAW` or `LINE_NONE`.
   */
  kind: Uint8Array;
}

export interface PaperLines {
  /** The facets' first four sides, then, where a facet has more, the next four. */
  sets: LineSet[];
  /** Per vertex: 255 on a seam's middle row, 0 on the facets' own vertices. */
  seam: Uint8Array;
}

function segmentDistance(p: Vec2, a: Vec2, b: Vec2): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const l2 = dx * dx + dy * dy || 1;
  const t = Math.min(1, Math.max(0, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2));
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
}

/** True when a point lies on the sheet's outline. */
function onOutline(sheet: readonly Vec2[], p: Vec2): boolean {
  return sheet.some((a, i) => segmentDistance(p, a, sheet[(i + 1) % sheet.length]!) < ON);
}

/** How many sets of sides the mesh needs: a second one only where a facet has over four. */
export function lineSets(mesh: PaperMeshData, model: Model): number {
  const most = Math.max(...mesh.facets.map((id) => facetOf(model.facets, id).poly.length));
  if (most > LINE_SETS * LINE_SIDES) throw new Error(`a facet has ${most} sides`);
  return Math.ceil(most / LINE_SIDES);
}

/** The lines of a model's mesh: every facet's sides, as its vertices see them. */
export function buildPaperLines(mesh: PaperMeshData, model: Model): PaperLines {
  const count = mesh.positions.length / 3;
  const sets = Array.from({ length: lineSets(mesh, model) }, () => ({
    distance: new Float32Array(count * LINE_SIDES).fill(FAR),
    kind: new Uint8Array(count * LINE_SIDES).fill(LINE_NONE),
  }));
  const seam = new Uint8Array(count);
  seam.fill(255, mesh.ownVertices);
  mesh.facets.forEach((id, slot) => {
    const poly = facetOf(model.facets, id).poly;
    const v0 = mesh.vertexStart[slot]!;
    const v1 = v0 + mesh.vertexCount[slot]!;
    poly.forEach((a, k) => {
      const b = poly[(k + 1) % poly.length]!;
      const mid: Vec2 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      let what = LINE_NONE;
      if (onOutline(model.sheet, mid)) {
        what = LINE_RAW;
      } else {
        for (const c of model.creases) {
          if (c.firstCreasedStep === null || !c.facets.includes(id)) continue;
          if (segmentDistance(mid, c.a, c.b) < ON) what = Math.min(what, c.firstCreasedStep);
        }
      }
      if (what === LINE_NONE) return;
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const nx = (b[1] - a[1]) / len;
      const ny = (a[0] - b[0]) / len;
      const { distance, kind } = sets[Math.floor(k / LINE_SIDES)]!;
      const side = k % LINE_SIDES;
      for (let v = v0; v < v1; v++) {
        const d = (mesh.paper[v * 2]! - a[0]) * nx + (mesh.paper[v * 2 + 1]! - a[1]) * ny;
        distance[v * LINE_SIDES + side] = Math.abs(d);
        kind[v * LINE_SIDES + side] = what;
      }
    });
  });
  return { sets, seam };
}
