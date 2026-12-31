// Openness of the drawn paper at rest: for every vertex and each side of the sheet, how much of
// the sky that side sees, and how far the vertex lies from the outline of a layer lying over it.
// `npm run bake` computes both for every resting state (`scripts/openness.ts`) and the page shades
// the paper with them; nothing here runs in a frame.
//
// Two numbers a side, because one cannot carry both jobs on a grid of 3 mm triangles:
//   - `wide`: the share of a hemisphere of short rays that leaves the model, 0 to 1. It is smooth
//     (the shade inside a valley fold, under a lifted flap, toward the stone), so a value a
//     vertex is enough. A vertex under a layer takes its value from its open neighbors, as if the
//     layer were not there: the cover is the other number's job.
//   - `edge`: the signed distance, along the paper, to where a covering layer ends: positive on
//     open paper, negative under the layer, cut off at `OPENNESS_EDGE_RANGE`. A distance to a
//     straight line is linear, so the triangles carry it exactly and the page finds the layer's
//     outline in each pixel where it crosses zero: a straight line, whatever the grid.
// Between two resting states the page mixes their values; which covers last through the fold is
// asked of a few poses on the way (`coveredSides`, the file's `holds`).
// Pure engine code: typed arrays in, bytes out.
import {
  OPENNESS_COVER_LAYERS,
  OPENNESS_EDGE_CORNER_OPEN,
  OPENNESS_EDGE_DIRECTIONS,
  OPENNESS_EDGE_FIT_ANGLE,
  OPENNESS_EDGE_FIT_REACH,
  OPENNESS_EDGE_FIT_TOLERANCE,
  OPENNESS_EDGE_RANGE,
  OPENNESS_EDGE_REFINE,
  OPENNESS_EDGE_RINGS,
  OPENNESS_GRID_EDGE,
  OPENNESS_GRID_MAX,
  OPENNESS_NUDGE,
  OPENNESS_SMOOTH,
  OPENNESS_START,
  OPENNESS_WIDE_RAYS,
  OPENNESS_WIDE_REACH,
  TH,
} from '../constants.ts';
import { fromBase64, toBase64 } from './base64.ts';

/** Bytes a vertex: wide of the front, wide of the back, edge of the front, edge of the back. */
export const OPENNESS_STRIDE = 4;

/** A model's openness as `npm run bake` writes it (`<id>.open.baked.json`). */
export interface BakedOpenness {
  /** `OPENNESS_FORMAT`. */
  format: number;
  model: string;
  /** The model's hash (`modelHash`), as in its baked motions. */
  hash: string;
  /**
   * Vertices of each facet of the mesh the values were computed on, in mesh order. A reader
   * whose mesh differs must not use the values: they are per vertex.
   */
  counts: number[];
  /** One entry per resting state (the flat sheet, then the state after each step): `encodeOpenness`. */
  states: string[];
  /**
   * One entry per step: a bit for each side of every vertex (bit 2v the front of vertex v, bit
   * 2v + 1 its back, the lowest bit of a byte first), 1 where a layer covers that side at both
   * ends of the step and at `OPENNESS_HOLD_SAMPLES` moments between; base64. Such paper keeps its cover through the fold (layers that move together, paper that
   * does not move); what opens on the way and closes again does not.
   */
  holds: string[];
  /** The size of the mesh the values were computed on (`PoseLayout`), meters. */
  sheetMeters: number;
  baseMeters: number;
  /**
   * One entry per `open` phase, by 1-based step and phase: how far the paper rises to rest on the
   * slab through it (`OpenRest` in `pose.ts`), read on that mesh. The page hands it to the phase so
   * that the first pose need not work it out.
   */
  rests: { step: number; phase: number; rest: number[] }[];
}

/**
 * The states' bytes as text. Each state is written as four planes (every vertex's first byte,
 * then every second, ...), each byte less the same byte of the state before (modulo 256), base64:
 * most of the paper keeps its value from one step to the next, so the file compresses well.
 */
export function encodeOpenness(states: readonly Uint8Array[]): string[] {
  let before: Uint8Array | null = null;
  return states.map((state) => {
    const n = state.length / OPENNESS_STRIDE;
    const planes = new Uint8Array(state.length);
    for (let v = 0; v < n; v++) {
      for (let c = 0; c < OPENNESS_STRIDE; c++) {
        const at = v * OPENNESS_STRIDE + c;
        planes[c * n + v] = (state[at]! - (before ? before[at]! : 0)) & 255;
      }
    }
    before = state;
    return toBase64(planes);
  });
}

/**
 * One state `encodeOpenness` wrote, `OPENNESS_STRIDE` bytes a vertex. `before` is the decoded
 * state before it (null for the first): a reader decodes them in order, as far as it needs.
 */
export function decodeOpennessState(text: string, before: Uint8Array | null): Uint8Array {
  const planes = fromBase64(text);
  const n = planes.length / OPENNESS_STRIDE;
  const state = new Uint8Array(planes.length);
  for (let v = 0; v < n; v++) {
    for (let c = 0; c < OPENNESS_STRIDE; c++) {
      const at = v * OPENNESS_STRIDE + c;
      state[at] = (planes[c * n + v]! + (before ? before[at]! : 0)) & 255;
    }
  }
  return state;
}

export interface OpennessMesh {
  /** World xyz of every vertex of the pose, the seams' middle rows included. */
  positions: Float32Array;
  /** The facets' own triangles: they give the sides their normals and the vertices their neighbors. */
  index: Uint32Array;
  /** Triangles that close the seams: they stop rays like the paper, and are not shaded here. */
  seamIndex: Uint32Array;
  /** How many vertices are the facets' own; only these get values. */
  ownVertices: number;
  /** The sheet's short side, in the positions' unit. */
  sheetMeters: number;
}

interface Grid {
  min: [number, number, number];
  cell: [number, number, number];
  dims: [number, number, number];
  starts: Int32Array;
  items: Int32Array;
}

/** A grid of boxes over the triangles, with cells of their own size along each axis. */
function buildGrid(pos: Float32Array, tris: Uint32Array, least: [number, number, number]): Grid {
  const triCount = tris.length / 3;
  const min: [number, number, number] = [Infinity, Infinity, Infinity];
  const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < tris.length; i++) {
    const o = tris[i]! * 3;
    for (let a = 0; a < 3; a++) {
      min[a] = Math.min(min[a]!, pos[o + a]!);
      max[a] = Math.max(max[a]!, pos[o + a]!);
    }
  }
  const cell: [number, number, number] = [0, 0, 0];
  const dims: [number, number, number] = [1, 1, 1];
  for (let a = 0; a < 3; a++) {
    cell[a] = Math.max(least[a]!, (max[a]! - min[a]!) / OPENNESS_GRID_MAX);
    min[a] = min[a]! - cell[a]! * 0.5;
    dims[a] = Math.max(1, Math.ceil((max[a]! - min[a]!) / cell[a]! + 0.5));
  }
  const cells = dims[0] * dims[1] * dims[2];
  const counts = new Int32Array(cells + 1);
  const range = new Int32Array(6);
  const span = (t: number): void => {
    for (let a = 0; a < 3; a++) {
      let lo = Infinity;
      let hi = -Infinity;
      for (let k = 0; k < 3; k++) {
        const v = pos[tris[t * 3 + k]! * 3 + a]!;
        lo = Math.min(lo, v);
        hi = Math.max(hi, v);
      }
      range[a * 2] = Math.max(0, Math.floor((lo - min[a]!) / cell[a]!));
      range[a * 2 + 1] = Math.min(dims[a]! - 1, Math.floor((hi - min[a]!) / cell[a]!));
    }
  };
  for (let t = 0; t < triCount; t++) {
    span(t);
    for (let z = range[4]!; z <= range[5]!; z++)
      for (let y = range[2]!; y <= range[3]!; y++)
        for (let x = range[0]!; x <= range[1]!; x++) counts[x + dims[0] * (y + dims[1] * z) + 1]!++;
  }
  for (let c = 0; c < cells; c++) counts[c + 1] = counts[c + 1]! + counts[c]!;
  const items = new Int32Array(counts[cells]!);
  const fill = counts.slice(0, cells);
  for (let t = 0; t < triCount; t++) {
    span(t);
    for (let z = range[4]!; z <= range[5]!; z++)
      for (let y = range[2]!; y <= range[3]!; y++)
        for (let x = range[0]!; x <= range[1]!; x++) {
          const c = x + dims[0] * (y + dims[1] * z);
          items[fill[c]!] = t;
          fill[c] = fill[c]! + 1;
        }
  }
  return { min, cell, dims, starts: counts, items };
}

/** Per own vertex, its neighbors along the facets' own triangle edges, as one flat list. */
function neighborsOf(index: Uint32Array, count: number): { start: Int32Array; list: Int32Array } {
  const start = new Int32Array(count + 1);
  for (let i = 0; i < index.length; i++) start[index[i]! + 1] = start[index[i]! + 1]! + 2;
  for (let v = 0; v < count; v++) start[v + 1] = start[v + 1]! + start[v]!;
  const list = new Int32Array(start[count]!);
  const fill = start.slice(0, count);
  for (let t = 0; t < index.length; t += 3) {
    for (let k = 0; k < 3; k++) {
      const a = index[t + k]!;
      list[fill[a]!] = index[t + ((k + 1) % 3)]!;
      list[fill[a]! + 1] = index[t + ((k + 2) % 3)]!;
      fill[a] = fill[a]! + 2;
    }
  }
  return { start, list };
}

/**
 * Per vertex and side, 1 when a vertex with the other answer lies within `reach` on the same
 * level (within `level` along the normal), its matching side turned the same way: only there can
 * a layer's outline be near, and only there is it looked for.
 */
function mixedNear(
  pos: Float32Array,
  nor: Float32Array,
  covered: Uint8Array,
  count: number,
  reach: number,
  level: number,
): Uint8Array {
  const out = new Uint8Array(count * 2);
  const cells = new Map<number, number[]>();
  const key = (x: number, z: number): number =>
    Math.floor(x / reach) * 4096 + Math.floor(z / reach);
  for (let v = 0; v < count; v++) {
    const k = key(pos[v * 3]!, pos[v * 3 + 2]!);
    const list = cells.get(k);
    if (list) list.push(v);
    else cells.set(k, [v]);
  }
  const r2 = reach * reach;
  for (let v = 0; v < count; v++) {
    const p = v * 3;
    const nx = nor[p]!;
    const ny = nor[p + 1]!;
    const nz = nor[p + 2]!;
    const k = key(pos[p]!, pos[p + 2]!);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const list = cells.get(k + dx * 4096 + dz);
        if (!list) continue;
        for (const w of list) {
          const q = w * 3;
          const ex = pos[q]! - pos[p]!;
          const ey = pos[q + 1]! - pos[p + 1]!;
          const ez = pos[q + 2]! - pos[p + 2]!;
          if (ex * ex + ey * ey + ez * ez > r2) continue;
          if (Math.abs(ex * nx + ey * ny + ez * nz) > level) continue;
          // The other vertex's front may be this one's back.
          const same = nx * nor[q]! + ny * nor[q + 1]! + nz * nor[q + 2]! > 0;
          for (let side = 0; side < 2; side++) {
            if (covered[v * 2 + side] !== covered[w * 2 + (same ? side : 1 - side)])
              out[v * 2 + side] = 1;
          }
        }
      }
    }
  }
  return out;
}

/** The angle to either side of the nearest direction at which an outline is tried for straightness. */
const FIT_COS = Math.cos(OPENNESS_EDGE_FIT_ANGLE);
const FIT_SIN = Math.sin(OPENNESS_EDGE_FIT_ANGLE);

const toByte = (x: number): number => Math.round(Math.min(1, Math.max(0, x)) * 255);

/**
 * Writes `OPENNESS_STRIDE` bytes for each of the mesh's own vertices into `out`, from the pose in
 * `mesh.positions` (seams placed). The stone's top is the plane y = 0 and stops rays like paper.
 */
export function computeOpenness(mesh: OpennessMesh, out: Uint8Array): void {
  trace(mesh, out);
}

/**
 * Per own vertex and side (front, then back), 1 where a layer lies over the paper in the pose in
 * `mesh.positions`: the first answer `computeOpenness` takes, alone. It is cheap enough to ask
 * part way through a fold.
 */
export const coveredSides = (mesh: OpennessMesh): Uint8Array => trace(mesh, null);

function trace(mesh: OpennessMesh, out: Uint8Array | null): Uint8Array {
  const pos = mesh.positions;
  const count = mesh.ownVertices;
  const s = mesh.sheetMeters;
  const start = OPENNESS_START * TH * s;
  const coverReach = OPENNESS_COVER_LAYERS * TH * s;
  const wideReach = OPENNESS_WIDE_REACH * s;
  const edgeRange = OPENNESS_EDGE_RANGE * s;
  const nudge = OPENNESS_NUDGE * TH * s;

  const tris = new Uint32Array(mesh.index.length + mesh.seamIndex.length);
  tris.set(mesh.index);
  tris.set(mesh.seamIndex, mesh.index.length);
  // Flat stacks are thin: cells one cover's reach tall keep a short ray to the few layers near it.
  const flat = edgeRange / OPENNESS_EDGE_RINGS;
  const grid = buildGrid(pos, tris, [flat, coverReach, flat]);
  const { min, cell, dims, starts, items } = grid;
  const stamp = new Int32Array(tris.length / 3);
  let mark = 0;

  /** Distance to the nearest paper (or the stone, when `stone`) along a ray within `far`, or −1. */
  const cast = (
    ox: number,
    oy: number,
    oz: number,
    dx: number,
    dy: number,
    dz: number,
    far: number,
    stone: boolean,
  ): number => {
    mark++;
    let best = far;
    if (stone && dy < -1e-9) {
      const tg = -oy / dy;
      if (tg > 0 && tg < best) best = tg;
    }
    let cx = Math.floor((ox - min[0]) / cell[0]);
    let cy = Math.floor((oy - min[1]) / cell[1]);
    let cz = Math.floor((oz - min[2]) / cell[2]);
    const sx = dx > 0 ? 1 : -1;
    const sy = dy > 0 ? 1 : -1;
    const sz = dz > 0 ? 1 : -1;
    const ix = dx !== 0 ? Math.abs(cell[0] / dx) : Infinity;
    const iy = dy !== 0 ? Math.abs(cell[1] / dy) : Infinity;
    const iz = dz !== 0 ? Math.abs(cell[2] / dz) : Infinity;
    let tx = dx !== 0 ? (min[0] + (cx + (dx > 0 ? 1 : 0)) * cell[0] - ox) / dx : Infinity;
    let ty = dy !== 0 ? (min[1] + (cy + (dy > 0 ? 1 : 0)) * cell[1] - oy) / dy : Infinity;
    let tz = dz !== 0 ? (min[2] + (cz + (dz > 0 ? 1 : 0)) * cell[2] - oz) / dz : Infinity;
    for (;;) {
      const inside = cx >= 0 && cy >= 0 && cz >= 0 && cx < dims[0] && cy < dims[1] && cz < dims[2];
      if (inside) {
        const c = cx + dims[0] * (cy + dims[1] * cz);
        for (let k = starts[c]!; k < starts[c + 1]!; k++) {
          const t = items[k]!;
          if (stamp[t] === mark) continue;
          stamp[t] = mark;
          const a = tris[t * 3]! * 3;
          const b = tris[t * 3 + 1]! * 3;
          const cc = tris[t * 3 + 2]! * 3;
          const e1x = pos[b]! - pos[a]!;
          const e1y = pos[b + 1]! - pos[a + 1]!;
          const e1z = pos[b + 2]! - pos[a + 2]!;
          const e2x = pos[cc]! - pos[a]!;
          const e2y = pos[cc + 1]! - pos[a + 1]!;
          const e2z = pos[cc + 2]! - pos[a + 2]!;
          const px = dy * e2z - dz * e2y;
          const py = dz * e2x - dx * e2z;
          const pz = dx * e2y - dy * e2x;
          const det = e1x * px + e1y * py + e1z * pz;
          if (det > -1e-18 && det < 1e-18) continue;
          const inv = 1 / det;
          const sx0 = ox - pos[a]!;
          const sy0 = oy - pos[a + 1]!;
          const sz0 = oz - pos[a + 2]!;
          const u = (sx0 * px + sy0 * py + sz0 * pz) * inv;
          if (u < 0 || u > 1) continue;
          const qx = sy0 * e1z - sz0 * e1y;
          const qy = sz0 * e1x - sx0 * e1z;
          const qz = sx0 * e1y - sy0 * e1x;
          const v = (dx * qx + dy * qy + dz * qz) * inv;
          if (v < 0 || u + v > 1) continue;
          const th = (e2x * qx + e2y * qy + e2z * qz) * inv;
          if (th > 0 && th < best) best = th;
        }
      }
      const next = Math.min(tx, ty, tz);
      if (next > best) break;
      // Past the grid and heading away from it: nothing more to meet.
      if (
        !inside &&
        ((cx < 0 && sx < 0) ||
          (cy < 0 && sy < 0) ||
          (cz < 0 && sz < 0) ||
          (cx >= dims[0] && sx > 0) ||
          (cy >= dims[1] && sy > 0) ||
          (cz >= dims[2] && sz > 0))
      )
        break;
      if (tx === next) {
        cx += sx;
        tx += ix;
      } else if (ty === next) {
        cy += sy;
        ty += iy;
      } else {
        cz += sz;
        tz += iz;
      }
    }
    return best < far ? best : -1;
  };

  // The front's normal at each vertex, from the winding of its own facet's triangles.
  const nor = new Float32Array(count * 3);
  const index = mesh.index;
  for (let t = 0; t < index.length; t += 3) {
    const a = index[t]! * 3;
    const b = index[t + 1]! * 3;
    const c = index[t + 2]! * 3;
    const ux = pos[b]! - pos[a]!;
    const uy = pos[b + 1]! - pos[a + 1]!;
    const uz = pos[b + 2]! - pos[a + 2]!;
    const wx = pos[c]! - pos[a]!;
    const wy = pos[c + 1]! - pos[a + 1]!;
    const wz = pos[c + 2]! - pos[a + 2]!;
    const nx = uy * wz - uz * wy;
    const ny = uz * wx - ux * wz;
    const nz = ux * wy - uy * wx;
    for (const v of [a, b, c]) {
      nor[v] = nor[v]! + nx;
      nor[v + 1] = nor[v + 1]! + ny;
      nor[v + 2] = nor[v + 2]! + nz;
    }
  }
  const near = neighborsOf(index, count);

  // Ray directions in a vertex's own frame (z along the side's normal).
  const wideRays: number[] = [];
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let k = 0; k < OPENNESS_WIDE_RAYS; k++) {
    const u = (k + 0.5) / OPENNESS_WIDE_RAYS;
    const r = Math.sqrt(u);
    wideRays.push(r * Math.cos(k * golden), r * Math.sin(k * golden), Math.sqrt(1 - u));
  }
  const ring: number[] = [];
  for (let k = 0; k < OPENNESS_EDGE_DIRECTIONS; k++) {
    const az = (k / OPENNESS_EDGE_DIRECTIONS) * Math.PI * 2;
    ring.push(Math.cos(az), Math.sin(az));
  }

  const wide = new Float32Array(count * 2);
  const edge = new Float32Array(count * 2);
  const covered = new Uint8Array(count * 2);

  // First every vertex's own answer on each side, a hair inside its facet: a ray from a rim
  // vertex can slip between two triangles of the layer over it.
  for (let v = 0; v < count; v++) {
    const p = v * 3;
    const len = Math.hypot(nor[p]!, nor[p + 1]!, nor[p + 2]!);
    if (len === 0) continue;
    nor[p] = nor[p]! / len;
    nor[p + 1] = nor[p + 1]! / len;
    nor[p + 2] = nor[p + 2]! / len;
    let mx = 0;
    let my = 0;
    let mz = 0;
    for (let k = near.start[v]!; k < near.start[v + 1]!; k++) {
      const q = near.list[k]! * 3;
      mx += pos[q]! - pos[p]!;
      my += pos[q + 1]! - pos[p + 1]!;
      mz += pos[q + 2]! - pos[p + 2]!;
    }
    const ml = Math.hypot(mx, my, mz);
    const inward = ml > 0 ? nudge / ml : 0;
    for (let side = 0; side < 2; side++) {
      const sg = side === 0 ? 1 : -1;
      const sx = sg * nor[p]!;
      const sy = sg * nor[p + 1]!;
      const sz = sg * nor[p + 2]!;
      covered[v * 2 + side] =
        cast(
          pos[p]! + mx * inward + sx * start,
          pos[p + 1]! + my * inward + sy * start,
          pos[p + 2]! + mz * inward + sz * start,
          sx,
          sy,
          sz,
          coverReach,
          true,
        ) >= 0
          ? 1
          : 0;
    }
  }
  if (!out) return covered;
  const mixed = mixedNear(pos, nor, covered, count, edgeRange + OPENNESS_GRID_EDGE * s, 2 * start);

  for (let v = 0; v < count; v++) {
    const p = v * 3;
    const nx = nor[p]!;
    const ny = nor[p + 1]!;
    const nz = nor[p + 2]!;
    if (nx === 0 && ny === 0 && nz === 0) {
      wide[v * 2] = wide[v * 2 + 1] = 1;
      edge[v * 2] = edge[v * 2 + 1] = edgeRange;
      continue;
    }
    // A frame in the paper, turned by an angle of the vertex's own so neighbors share no ray.
    const hx = Math.abs(nx) < 0.9 ? 1 : 0;
    const hy = Math.abs(nx) < 0.9 ? 0 : 1;
    let tx = hy * nz;
    let ty = -hx * nz;
    let tz = hx * ny - hy * nx;
    const tl = Math.hypot(tx, ty, tz) || 1;
    tx /= tl;
    ty /= tl;
    tz /= tl;
    const bx = ny * tz - nz * ty;
    const by = nz * tx - nx * tz;
    const bz = nx * ty - ny * tx;
    const turn = (((v * 2654435761) >>> 0) / 4294967296) * Math.PI * 2;
    const ca = Math.cos(turn);
    const sa = Math.sin(turn);
    const ax = tx * ca + bx * sa;
    const ay = ty * ca + by * sa;
    const az = tz * ca + bz * sa;
    const cxv = bx * ca - tx * sa;
    const cyv = by * ca - ty * sa;
    const czv = bz * ca - tz * sa;
    for (let side = 0; side < 2; side++) {
      const sg = side === 0 ? 1 : -1;
      const sx = sg * nx;
      const sy = sg * ny;
      const sz = sg * nz;
      /**
       * Whether a layer lies over the paper at a point of this side's plane: 1 covered, 0 open,
       * −1 where no paper of this layer is under the point.
       */
      const probe = (qx: number, qy: number, qz: number): number => {
        const ox = qx + sx * start;
        const oy = qy + sy * start;
        const oz = qz + sz * start;
        if (cast(ox, oy, oz, -sx, -sy, -sz, 2 * start, false) < 0) return -1;
        return cast(ox, oy, oz, sx, sy, sz, coverReach, true) >= 0 ? 1 : 0;
      };
      const own = covered[v * 2 + side]!;

      /** How far along a direction of the paper (in the vertex's frame) the answer changes. */
      const reach = (c: number, sn: number, from: number): number => {
        const ux = ax * c + cxv * sn;
        const uy = ay * c + cyv * sn;
        const uz = az * c + czv * sn;
        for (let i = from; i <= OPENNESS_EDGE_RINGS; i++) {
          const r = (edgeRange * i) / OPENNESS_EDGE_RINGS;
          const found = probe(pos[p]! + ux * r, pos[p + 1]! + uy * r, pos[p + 2]! + uz * r);
          if (found < 0 || found === own) continue;
          let lo = r - edgeRange / OPENNESS_EDGE_RINGS;
          let hi = r;
          for (let b = 0; b < OPENNESS_EDGE_REFINE; b++) {
            const mid = (lo + hi) / 2;
            const at = probe(pos[p]! + ux * mid, pos[p + 1]! + uy * mid, pos[p + 2]! + uz * mid);
            if (at >= 0 && at !== own) hi = mid;
            else lo = mid;
          }
          return (lo + hi) / 2;
        }
        return Infinity;
      };

      // The nearest place along the paper where the answer changes: ring by ring, every
      // direction, until a ring finds one.
      let nearest = edgeRange;
      let best = -1;
      const rings = mixed[v * 2 + side] ? OPENNESS_EDGE_RINGS : 0;
      for (let i = 1; i <= rings && best < 0; i++) {
        const r = (edgeRange * i) / OPENNESS_EDGE_RINGS;
        for (let k = 0; k < ring.length; k += 2) {
          const ux = ax * ring[k]! + cxv * ring[k + 1]!;
          const uy = ay * ring[k]! + cyv * ring[k + 1]!;
          const uz = az * ring[k]! + czv * ring[k + 1]!;
          const found = probe(pos[p]! + ux * r, pos[p + 1]! + uy * r, pos[p + 2]! + uz * r);
          if (found < 0 || found === own) continue;
          const at = reach(ring[k]!, ring[k + 1]!, i);
          if (at < nearest) {
            nearest = at;
            best = k;
          }
        }
      }
      // Is it a straight outline? Along a line at distance d, 1 / reach is cos(angle) / d, so the
      // reaches a set angle to either side of the nearest direction say what the nearest one
      // must be. Where they disagree two outlines meet near the vertex.
      let corner = false;
      if (best >= 0) {
        const c0 = ring[best]!;
        const s0 = ring[best + 1]!;
        const left = reach(c0 * FIT_COS + s0 * FIT_SIN, s0 * FIT_COS - c0 * FIT_SIN, 1);
        const right = reach(c0 * FIT_COS - s0 * FIT_SIN, s0 * FIT_COS + c0 * FIT_SIN, 1);
        const along = (1 / left + 1 / right) / (2 * FIT_COS);
        const across = (1 / right - 1 / left) / (2 * FIT_SIN);
        if (left === Infinity || right === Infinity) {
          // A straight outline this near would have been met on both sides.
          corner = nearest * OPENNESS_EDGE_FIT_REACH < edgeRange;
        } else if (Math.abs(along * nearest - 1) > OPENNESS_EDGE_FIT_TOLERANCE) {
          corner = true;
        } else {
          // The line through the three: nearer the truth than the nearest of a few directions.
          nearest = Math.min(edgeRange, 1 / Math.hypot((along + 1 / nearest) / 2, across));
        }
      }
      // Triangles cannot carry two outlines that meet: the corner between them would be cut off
      // by a straight line. Paper under a layer near such a corner is written as just open, so the
      // error falls under the layer, where it is hidden, and never on paper in view.
      edge[v * 2 + side] = own
        ? corner
          ? edgeRange * OPENNESS_EDGE_CORNER_OPEN
          : -nearest
        : nearest;

      if (own) continue;
      let blocked = 0;
      const ox = pos[p]! + sx * start;
      const oy = pos[p + 1]! + sy * start;
      const oz = pos[p + 2]! + sz * start;
      for (let k = 0; k < wideRays.length; k += 3) {
        const lx = wideRays[k]!;
        const ly = wideRays[k + 1]!;
        const lz = wideRays[k + 2]! * sg;
        const hit = cast(
          ox,
          oy,
          oz,
          ax * lx + cxv * ly + nx * lz,
          ay * lx + cyv * ly + ny * lz,
          az * lx + czv * ly + nz * lz,
          wideReach,
          true,
        );
        if (hit >= 0) blocked += 1 - hit / wideReach;
      }
      wide[v * 2 + side] = 1 - blocked / OPENNESS_WIDE_RAYS;
    }
  }

  // Under a layer the wide value is its open neighbors', ring by ring; a facet with no open
  // vertex on a side is taken as open there (its cover is in `edge`).
  const next = new Float32Array(count);
  for (let side = 0; side < 2; side++) {
    const known = new Uint8Array(count);
    let left = 0;
    for (let v = 0; v < count; v++) {
      known[v] = covered[v * 2 + side] ? 0 : 1;
      if (!known[v]) left++;
    }
    while (left > 0) {
      const found: number[] = [];
      for (let v = 0; v < count; v++) {
        if (known[v]) continue;
        let sum = 0;
        let n = 0;
        for (let k = near.start[v]!; k < near.start[v + 1]!; k++) {
          const q = near.list[k]!;
          if (!known[q]) continue;
          sum += wide[q * 2 + side]!;
          n++;
        }
        if (n > 0) {
          next[v] = sum / n;
          found.push(v);
        }
      }
      if (found.length === 0) break;
      for (const v of found) {
        wide[v * 2 + side] = next[v]!;
        known[v] = 1;
      }
      left -= found.length;
    }
    for (let v = 0; v < count; v++) if (!known[v]) wide[v * 2 + side] = 1;

    // A few rays a vertex are noisy: average each with its neighbors.
    for (let pass = 0; pass < OPENNESS_SMOOTH; pass++) {
      for (let v = 0; v < count; v++) {
        let sum = 0;
        const n = near.start[v + 1]! - near.start[v]!;
        for (let k = near.start[v]!; k < near.start[v + 1]!; k++)
          sum += wide[near.list[k]! * 2 + side]!;
        next[v] = n > 0 ? (wide[v * 2 + side]! + sum / n) / 2 : wide[v * 2 + side]!;
      }
      for (let v = 0; v < count; v++) wide[v * 2 + side] = next[v]!;
    }
  }

  for (let v = 0; v < count; v++) {
    const o = v * OPENNESS_STRIDE;
    out[o] = toByte(wide[v * 2]!);
    out[o + 1] = toByte(wide[v * 2 + 1]!);
    out[o + 2] = toByte(edge[v * 2]! / edgeRange / 2 + 0.5);
    out[o + 3] = toByte(edge[v * 2 + 1]! / edgeRange / 2 + 0.5);
  }
  return covered;
}
