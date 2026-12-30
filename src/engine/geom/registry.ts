// Vertex registry: every paper-space vertex of a model gets one id after
// snapping, so facets share vertex ids (for the solver mesh and closure checks).
import { SNAP } from '../constants.ts';
import type { Vec2 } from '../types.ts';

/** A cell's side, in tolerances: wide, so that a point's surroundings are nearly always one cell. */
const CELL = 4096;

/**
 * A cell's key: a small whole number, its own for each cell within 6.7 paper units of 0 at the
 * usual tolerance (the longest sheet is 3). Further out two cells may share a key, which only
 * adds candidates that `find` turns down by their distance.
 */
const cellKey = (i: number, j: number): number => i * 2 ** 15 + j;

export class VertexRegistry {
  readonly points: Vec2[] = [];
  private readonly grid = new Map<number, number[]>();
  readonly tol: number;

  constructor(tol = SNAP) {
    this.tol = tol;
  }

  /** The id of an existing vertex within `tol` of `p`, or -1. */
  find(p: Vec2): number {
    const i = Math.floor(p[0] / this.tol);
    const j = Math.floor(p[1] / this.tol);
    const i1 = Math.floor((i + 1) / CELL);
    const j0 = Math.floor((j - 1) / CELL);
    const j1 = Math.floor((j + 1) / CELL);
    let best = -1;
    let bestD = this.tol;
    for (let ci = Math.floor((i - 1) / CELL); ci <= i1; ci++) {
      for (let cj = j0; cj <= j1; cj++) {
        const bucket = this.grid.get(cellKey(ci, cj));
        if (!bucket) continue;
        for (const id of bucket) {
          const q = this.points[id];
          if (!q) continue;
          const d = Math.hypot(q[0] - p[0], q[1] - p[1]);
          if (d <= bestD) {
            best = id;
            bestD = d;
          }
        }
      }
    }
    return best;
  }

  /** The id of `p`, registering it if no vertex lies within `tol`. */
  idOf(p: Vec2): number {
    const found = this.find(p);
    if (found >= 0) return found;
    const id = this.points.length;
    this.points.push([p[0], p[1]]);
    const key = cellKey(
      Math.floor(Math.floor(p[0] / this.tol) / CELL),
      Math.floor(Math.floor(p[1] / this.tol) / CELL),
    );
    const bucket = this.grid.get(key);
    if (bucket) bucket.push(id);
    else this.grid.set(key, [id]);
    return id;
  }

  /** `p` replaced by its registered twin (registering it if new). */
  snap(p: Vec2): Vec2 {
    const q = this.points[this.idOf(p)];
    if (!q) throw new Error('VertexRegistry: lost a vertex');
    return q;
  }

  point(id: number): Vec2 {
    const q = this.points[id];
    if (!q) throw new Error(`VertexRegistry: no vertex ${id}`);
    return q;
  }

  get size(): number {
    return this.points.length;
  }
}
