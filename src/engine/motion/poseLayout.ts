// What the paper is posed on: the mesh's layout by facet ("slot"), the line points posed with it,
// and a flat state flattened onto its slots. Pure engine code.
import { TH } from '../constants.ts';
import { det } from '../geom/iso.ts';
import { xfOf } from '../state.ts';
import type { FlatState, Model } from '../types.ts';
import { levelsOf } from './levels.ts';

/** Where the render vertices are: the paper mesh's layout, as the scene builds it. */
export interface PoseLayout {
  /** Final leaf ids in mesh order ("slots"). */
  facets: readonly number[];
  /** Per slot: first vertex and vertex count. */
  vertexStart: Int32Array;
  vertexCount: Int32Array;
  /** Paper-space (u, v) per vertex. */
  paper: Float64Array;
  /** Sheet short side in meters. */
  sheetMeters: number;
  /** Height of a level-0 facet above the slab, meters. */
  baseMeters: number;
}

/** Points on facets to pose as line segments (creases, edges), lifted off the surface. */
export interface PoseLines {
  /** Per segment: the slot of its facet. */
  facet: Int32Array;
  /** Per segment: (u, v) of both ends. */
  uv: Float64Array;
  /** Per segment: signed lift along the facet's front normal, paper units. */
  lift: Float64Array;
  /** Per segment: world xyz of both ends (written). */
  out: Float32Array;
}

/** A flat state flattened into slot arrays. */
export interface StateRig {
  state: FlatState;
  /** Per slot: a, b, c, d, tx, ty. */
  xf: Float64Array;
  /** Per slot: height in paper units (level · TH). */
  h: Float64Array;
  /** Per slot: +1 front up, −1 turned over. */
  sign: Int8Array;
}

export function stateRig(model: Model, layout: PoseLayout, state: FlatState): StateRig {
  const n = layout.facets.length;
  const xf = new Float64Array(n * 6);
  const h = new Float64Array(n);
  const sign = new Int8Array(n);
  const levels = levelsOf(model, state);
  layout.facets.forEach((id, i) => {
    const m = xfOf(state, id);
    xf.set([m.a, m.b, m.c, m.d, m.tx, m.ty], i * 6);
    h[i] = (levels.get(id) ?? 0) * TH;
    sign[i] = det(m) > 0 ? 1 : -1;
  });
  return { state, xf, h, sign };
}

/** Writes the from-flat plane point of a slot's (u, v) under a state rig into x, y. */
export function flatX(s: StateRig, slot: number, u: number, v: number): number {
  const o = slot * 6;
  return s.xf[o]! * u + s.xf[o + 1]! * v + s.xf[o + 4]!;
}
export function flatY(s: StateRig, slot: number, u: number, v: number): number {
  const o = slot * 6;
  return s.xf[o + 2]! * u + s.xf[o + 3]! * v + s.xf[o + 5]!;
}
