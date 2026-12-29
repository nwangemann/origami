// The paper mesh as plain typed arrays: every final facet is cut into its own
// triangle grid, with its own vertices, so a facet can sit at its own height and creases stay
// crisp. No three.js here: the engine's `poseAt` writes positions straight into these arrays, so
// Node scripts can pose the paper too.
import { AREA_EPS, SHEET_METERS, SNAP } from '../constants.ts';
import type { FinishedPaper } from '../motion/finished.ts';
import { rollLines } from '../motion/hinge.ts';
import { bentGrids, drawnCuts } from '../motion/cuts.ts';
import { levelsOf } from '../motion/levels.ts';
import { poseAt, type PoseInfo } from '../motion/pose.ts';
import type { PoseLines } from '../motion/poseLayout.ts';
import { edgeUses } from '../geom/edges.ts';
import { intersectLines, lineThrough, project, sameLine, side } from '../geom/line.ts';
import { splitConvex } from '../geom/poly.ts';
import { VertexRegistry } from '../geom/registry.ts';
import { facetOf } from '../state.ts';
import type { FlatState, Line, Model, Vec2 } from '../types.ts';
import { MESH } from './constants.ts';
import { buildSeams, writeSeams } from './seams.ts';

/** One line segment drawn on a facet's surface, in paper space. */
interface LineSeg {
  /** Index into `PaperMeshData.facets`. */
  facet: number;
  a: Vec2;
  b: Vec2;
  /** +1 lifts along the facet's normal, −1 against it (a crease shows on both sides of paper). */
  lift: 1 | -1;
  /** For creases: the crease id and the step that first folded it. */
  crease?: number;
  firstCreasedStep?: number;
  /** For creases: true on the copies drawn on the crease's second facet. */
  second?: boolean;
  /** For creases: the facet on the crease's other side (index into `PaperMeshData.facets`). */
  other?: number;
}

export interface PaperMeshData {
  /** Final leaf ids, in mesh order. */
  facets: number[];
  /** Per facet: first vertex, vertex count, first index (into `index`) and index count. */
  vertexStart: Int32Array;
  vertexCount: Int32Array;
  indexStart: Int32Array;
  indexCount: Int32Array;
  /** Paper-space (u, v) of every vertex, float64 so transforms stay exact. */
  paper: Float64Array;
  /** World xyz of every vertex (meters); rewritten for each pose. */
  positions: Float32Array;
  /** World normal of every vertex; rewritten for the facets that turn. */
  normals: Float32Array;
  /** Per vertex: its layer's place among touching layers (`PoseInfo.order`), for the depth. */
  order: Float32Array;
  uvs: Float32Array;
  index: Uint32Array;
  /**
   * Triangles that close the seams between facets (`seams.ts`), drawn after `index`, and the two
   * facet slots each joins. They are no part of the paper's own grid: the motion measures read
   * `index` only.
   */
  seamIndex: Uint32Array;
  seamSlots: Int32Array;
  /**
   * How many vertices are the facets' own. The seams' middle rows follow them in every vertex
   * array; `writeSeamPose` places those (`midRefs`, and three `midWeights` each: see `seams.ts`).
   */
  ownVertices: number;
  midRefs: Int32Array;
  midWeights: Float32Array;
  /** Crease segments, sorted by the step that first folded them. */
  creases: LineSeg[];
  /** World xyz pairs for `creases`. */
  creasePositions: Float32Array;
  /** Raw paper edges (the sheet's outline). */
  edges: LineSeg[];
  edgePositions: Float32Array;
  /** Sheet short side in meters. */
  sheetMeters: number;
  /** Height of a level-0 facet above the slab, meters. */
  baseMeters: number;
  /** The crease and edge segments as the engine poses them (their `out` are the arrays above). */
  lineSets: [PoseLines, PoseLines];
  /** Crease segments showing after the last `writePose`. */
  visibleCreases: number;
  /** Per state: which crease segments are hidden second copies. */
  hidden: WeakMap<FlatState, Uint8Array>;
}

/** The engine's view of a line set: slots, paper ends and lifts, and where to write. */
function poseLines(segs: readonly LineSeg[], out: Float32Array): PoseLines {
  const facet = new Int32Array(segs.length);
  const uv = new Float64Array(segs.length * 4);
  const lift = new Float64Array(segs.length);
  segs.forEach((g, k) => {
    facet[k] = g.facet;
    uv.set([g.a[0], g.a[1], g.b[0], g.b[1]], k * 4);
    lift[k] = g.lift * MESH.lineLift;
  });
  return { facet, uv, lift, out };
}

/** The height of a grid row over the length of its divisions: equilateral triangles. */
const GRID_ROW = Math.sqrt(3) / 2;
/** Rows are never closer than this share of a division, however a piece's sides lean to them. */
const GRID_LEAN = 0.25;

/**
 * The lines a grid vertex must stay on while the grid is fitted to the lines it is cut along:
 * none inside a piece, the side it lies on for a vertex on a piece's rim, and two for one that
 * may not move (a corner, or where two lines cross).
 */
type Held = readonly Line[];
const FREE: Held = [];

/**
 * Whether a length is within a limit. Grids and cuts are spaced in round numbers, so a length often
 * equals its limit but for the last bit: it then counts as within, on every machine.
 */
const within = (length: number, limit: number): boolean => length <= limit + SNAP;

/** The fan of a convex polygon from its first corner: the grid of a piece too thin for rows. */
function fan(poly: readonly Vec2[], verts: number[], tris: number[], held: Held[]): void {
  const base = verts.length / 2;
  const n = poly.length;
  const sides = poly.map((p, k) => lineThrough(p, poly[(k + 1) % n]!));
  poly.forEach((p, k) => {
    verts.push(p[0], p[1]);
    held.push([sides[(k + n - 1) % n]!, sides[k]!]);
  });
  for (let t = 1; t + 1 < n; t++) tris.push(base, base + t, base + t + 1);
}

/**
 * Triangulates one convex polygon into a grid of near-equilateral triangles with sides of about
 * `edge` at most, appending to the arrays. The grid is laid in rows, with a row through every
 * corner, each row divided evenly along its own length and every other row shifted by half a
 * division, so a piece gets as many triangles as its area asks for, however thin it is. The rows
 * run along a side or square to one, whichever way the other sides stand steepest to them, and
 * lie closer where a side still leans, so the rim is cut as finely as the inside. The triangles
 * turn the way the polygon does. `held` gets, for every new vertex, the lines it lies on.
 */
function gridConvex(
  poly: readonly Vec2[],
  edge: number,
  verts: number[],
  tris: number[],
  held: Held[],
): void {
  const n = poly.length;
  const least = MESH.gridShortest;
  const sides = poly.map((p, k) => lineThrough(p, poly[(k + 1) % n]!));
  const lengths = poly.map((p, k) =>
    Math.hypot(poly[(k + 1) % n]![0] - p[0], poly[(k + 1) % n]![1] - p[1]),
  );
  // The way the rows run: the sine of the shallowest side to it is the largest there is.
  let along: Vec2 | null = null;
  let steep = 0;
  let longest = 0;
  for (let k = 0; k < n; k++) {
    if (lengths[k]! < least) continue;
    const d = sides[k]!.d;
    for (const way of [d, [-d[1], d[0]]] as const) {
      let sine = 1;
      for (let j = 0; j < n; j++) {
        const x = Math.abs(way[0] * sides[j]!.d[1] - way[1] * sides[j]!.d[0]);
        if (lengths[j]! >= least && x > SNAP) sine = Math.min(sine, x);
      }
      // Among equals, along the longest side.
      const length = way === d ? lengths[k]! : 0;
      if (sine > steep + SNAP || (sine > steep - SNAP && length > longest + SNAP)) {
        along = way;
        steep = sine;
        longest = length;
      }
    }
  }
  const o = poly[0]!;
  const heights = along ? poly.map((p) => along[0] * (p[1] - o[1]) - along[1] * (p[0] - o[0])) : [];
  const low = Math.min(...heights);
  const high = Math.max(...heights);
  if (!along || high - low < least) return fan(poly, verts, tris, held);
  // The two sides of the piece, each from the lowest corners up to the highest: one found going
  // on round the polygon and one going back.
  const isLow = (k: number): boolean => heights[(k + n) % n]! <= low + least;
  const isHigh = (k: number): boolean => heights[(k + n) % n]! >= high - least;
  let bottom = heights.indexOf(low);
  let top = heights.indexOf(high);
  const onward: number[] = [];
  while (isLow(bottom + 1)) bottom = (bottom + 1) % n;
  while (isHigh(top - 1)) top = (top + n - 1) % n;
  for (let k = bottom; ; k = (k + 1) % n) {
    onward.push(k);
    if (k === top) break;
  }
  const back: number[] = [];
  while (isLow(bottom - 1)) bottom = (bottom + n - 1) % n;
  while (isHigh(top + 1)) top = (top + 1) % n;
  for (let k = bottom; ; k = (k + n - 1) % n) {
    back.push(k);
    if (k === top) break;
  }
  const corner = (k: number): Held => [sides[(k + n - 1) % n]!, sides[k]!];
  /**
   * Where a side is at height t, and what holds that point: a corner itself when t is its height,
   * to within `least`.
   */
  const on = (chain: readonly number[], t: number): [Vec2, Held] => {
    let q = 0;
    while (q + 1 < chain.length && heights[chain[q]!]! < t - least) q++;
    const k = chain[q]!;
    if (q === 0 || heights[k]! <= t + least) return [poly[k]!, corner(k)];
    const from = chain[q - 1]!;
    const f = (t - heights[from]!) / (heights[k]! - heights[from]!);
    const [p, b] = [poly[k]!, poly[from]!];
    // The side between two corners starts at whichever comes first round the polygon.
    const line = sides[chain === onward ? from : k]!;
    return [[b[0] + (p[0] - b[0]) * f, b[1] + (p[1] - b[1]) * f], [line]];
  };
  // Row heights: every corner's, those within `least` of each other as one, and even rows between.
  const gap = edge * Math.min(GRID_ROW, Math.max(steep, GRID_LEAN));
  const levels = [low];
  for (const h of heights.toSorted((a, b) => a - b)) {
    const last = levels.at(-1)!;
    if (h - last < least) continue;
    const rows = Math.max(1, Math.ceil((h - last) / gap - SNAP));
    for (let r = 1; r <= rows; r++) levels.push(r === rows ? h : last + ((h - last) * r) / rows);
  }
  const span = (p: number, q: number): number =>
    Math.hypot(verts[p * 2]! - verts[q * 2]!, verts[p * 2 + 1]! - verts[q * 2 + 1]!);
  let below: number[] = [];
  levels.forEach((t, row) => {
    const [a, heldA] = on(back, t);
    const [b, heldB] = on(onward, t);
    const width = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const most = Math.floor(width / least);
    const parts = Math.max(1, Math.min(most, Math.ceil(width / edge - SNAP)));
    const at: number[] = [];
    const add = (f: number, hold: Held): void => {
      at.push(verts.length / 2);
      verts.push(a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f);
      held.push(hold);
    };
    add(0, heldA);
    if (width >= SNAP) {
      // The lowest and the highest row may lie along a side of the piece.
      const rim = heldA.find((l) => heldB.includes(l));
      const inside: Held = rim ? [rim] : FREE;
      const shift = row % 2 === 1 && parts > 1 ? 0.5 : 0;
      for (let q = shift === 0 ? 1 : 0; q < parts; q++) add((q + shift) / parts, inside);
      add(1, heldB);
    }
    // Join this row to the one below, each time by the shorter of the two edges across. In an even
    // grid they are equal but for the last bit, so equal means to within `SNAP`.
    const under = below;
    below = at;
    if (row === 0) return;
    let i = 0;
    let j = 0;
    while (i + 1 < under.length || j + 1 < at.length) {
      const forward =
        j + 1 >= at.length ||
        (i + 1 < under.length && span(under[i + 1]!, at[j]!) <= span(under[i]!, at[j + 1]!) + SNAP);
      if (forward) tris.push(under[i]!, under[++i]!, at[j]!);
      else tris.push(under[i]!, at[j + 1]!, at[j++]!);
    }
  });
}

/**
 * Triangulates a facet that rests bent, cut into cells by lines, with a fan in every cell,
 * appending to the arrays. Cells share their corners, so its strips meet point for point and their
 * normals run on smoothly across the bends.
 */
function gridCells(
  poly: readonly Vec2[],
  lines: readonly Line[],
  verts: number[],
  tris: number[],
): void {
  // The facet's own corners come first: they stay where they are. The cells' shared corners are
  // found by distance, not by rounding: a coordinate halfway between two steps rounds either way.
  const ids = new VertexRegistry();
  for (const p of poly) ids.idOf(p);
  for (const cell of splitAlong([[...poly]], lines)) {
    const at = cell.map((p) => ids.idOf(p));
    const n = at.length;
    const o = widestCorner(cell);
    for (let t = 1; t + 1 < n; t++) tris.push(at[o]!, at[(o + t) % n]!, at[(o + t + 1) % n]!);
  }
  for (const p of ids.points) verts.push(...p);
  mergeShort(poly.length, MESH.gridShortest, verts, tris);
}

/**
 * Cuts a facet's triangles along lines, in place. Neighboring triangles share the new vertices,
 * so the pieces still meet point for point. The grid is first fitted to each line: a vertex
 * within `MESH.cutFit` of it moves onto it (along the line that already holds it, if one does),
 * unless that would turn a triangle over or press it flat, so a cut never passes close by a vertex
 * and leaves a sliver there. A vertex within `MESH.cutSnap` that could not move counts as on the
 * line, so no edge comes out too short to keep its length in single precision.
 */
function cutGrid(lines: readonly Line[], verts: number[], tris: number[], held: Held[]): void {
  const area = (a: number, b: number, c: number): number =>
    (verts[b * 2]! - verts[a * 2]!) * (verts[c * 2 + 1]! - verts[a * 2 + 1]!) -
    (verts[b * 2 + 1]! - verts[a * 2 + 1]!) * (verts[c * 2]! - verts[a * 2]!);
  const before: number[] = [];
  for (const line of lines) {
    const count = verts.length / 2;
    const [px, py] = line.p;
    const [dx, dy] = line.d;
    // `side`, in plain numbers: this runs for every vertex of a facet and every line across it.
    const sides = new Float64Array(count);
    for (let v = 0; v < count; v++)
      sides[v] = dx * (verts[v * 2 + 1]! - py) - dy * (verts[v * 2]! - px);
    let around: Around | null = null;
    for (let v = 0; v < count; v++) {
      const hold = held[v]!;
      if (!within(Math.abs(sides[v]!), MESH.cutFit) || hold.length > 1) continue;
      const at: Vec2 = [verts[v * 2]!, verts[v * 2 + 1]!];
      const to = hold.length === 0 ? project(line, at) : intersectLines(hold[0]!, line);
      if (!to || !within(Math.hypot(to[0] - at[0], to[1] - at[1]), MESH.cutFit)) continue;
      around ??= trianglesAround(tris, count);
      const from = around.start[v]!;
      const end = around.start[v + 1]!;
      for (let q = from; q < end; q++) {
        const i = around.list[q]!;
        before[q - from] = area(tris[i]!, tris[i + 1]!, tris[i + 2]!);
      }
      verts[v * 2] = to[0];
      verts[v * 2 + 1] = to[1];
      let spoils = false;
      for (let q = from; q < end && !spoils; q++) {
        const i = around.list[q]!;
        const was = before[q - from]!;
        const now = area(tris[i]!, tris[i + 1]!, tris[i + 2]!);
        spoils = now * Math.sign(was) < Math.abs(was) * (MESH.cutFitKeeps - SNAP);
      }
      if (spoils) {
        verts[v * 2] = at[0];
        verts[v * 2 + 1] = at[1];
        continue;
      }
      sides[v] = 0;
      held[v] = [...hold, line];
    }
    for (let v = 0; v < count; v++) {
      if (sides[v] === 0 || !within(Math.abs(sides[v]!), MESH.cutSnap)) continue;
      sides[v] = 0;
      if (held[v]!.length < 2) held[v] = [...held[v]!, line];
    }
    const cut = new Map<number, number>();
    /** The vertex where the line crosses edge ab. */
    const cross = (a: number, b: number): number => {
      const lo = Math.min(a, b);
      const hi = Math.max(a, b);
      const k = lo * count + hi;
      let id = cut.get(k);
      if (id === undefined) {
        const t = sides[lo]! / (sides[lo]! - sides[hi]!);
        id = verts.length / 2;
        verts.push(
          verts[lo * 2]! + t * (verts[hi * 2]! - verts[lo * 2]!),
          verts[lo * 2 + 1]! + t * (verts[hi * 2 + 1]! - verts[lo * 2 + 1]!),
        );
        // An edge that lies on a line keeps its new vertex on it too.
        const shared = held[lo]!.find((l) => held[hi]!.includes(l));
        held.push(shared ? [shared, line] : [line]);
        cut.set(k, id);
      }
      return id;
    };
    const end = tris.length;
    for (let i = 0; i < end; i += 3) {
      const s0 = Math.sign(sides[tris[i]!]!);
      const s1 = Math.sign(sides[tris[i + 1]!]!);
      const s2 = Math.sign(sides[tris[i + 2]!]!);
      if (Math.min(s0, s1, s2) >= 0 || Math.max(s0, s1, s2) <= 0) continue;
      // Turn the triangle so its first corner is on the line, or else alone on its side.
      const on = s0 === 0 ? 0 : s1 === 0 ? 1 : s2 === 0 ? 2 : -1;
      const first = on >= 0 ? on : s0 === s1 ? 2 : s0 === s2 ? 1 : 0;
      const a = tris[i + first]!;
      const b = tris[i + ((first + 1) % 3)]!;
      const c = tris[i + ((first + 2) % 3)]!;
      const m = on >= 0 ? cross(b, c) : cross(a, b);
      const n = on >= 0 ? m : cross(a, c);
      tris[i] = a;
      tris[i + 1] = on >= 0 ? b : m;
      tris[i + 2] = n;
      if (on >= 0) tris.push(a, m, c);
      else tris.push(m, b, c, m, c, n);
    }
  }
}

/** The triangles round every vertex, by their first corner's place: `list[start[v]..start[v + 1])`. */
interface Around {
  start: Int32Array;
  list: Int32Array;
}

function trianglesAround(tris: readonly number[], count: number): Around {
  const start = new Int32Array(count + 1);
  for (const v of tris) start[v + 1] = start[v + 1]! + 1;
  for (let v = 0; v < count; v++) start[v + 1] = start[v + 1]! + start[v]!;
  const next = start.slice();
  const list = new Int32Array(tris.length);
  for (let i = 0; i < tris.length; i++) {
    const v = tris[i]!;
    list[next[v]!] = i - (i % 3);
    next[v] = next[v]! + 1;
  }
  return { start, list };
}

/**
 * Merges the ends of edges shorter than `least` that crossing cuts leave, in place, where no
 * triangle turns over or closes to a line for it. Only a vertex the cuts made goes (the first `keep`
 * are the grid's own, which may be fine on purpose), and one on the outline only along it.
 */
function mergeShort(keep: number, least: number, verts: number[], tris: number[]): void {
  const n = verts.length / 2;
  const { count, lo, hi, uses } = edgeUses(tris, 0, tris.length, 0, n);
  const short: number[] = [];
  for (let e = 0; e < count; e++) {
    const a = lo[e]! * 2;
    const b = hi[e]! * 2;
    const length = Math.hypot(verts[a]! - verts[b]!, verts[a + 1]! - verts[b + 1]!);
    if (!within(least, length)) short.push(e);
  }
  const gone = new Uint8Array(tris.length / 3);
  if (short.length > 0) {
    const around: number[][] = Array.from({ length: n }, () => []);
    tris.forEach((v, i) => around[v]!.push(i - (i % 3)));
    const rim = new Uint8Array(n);
    for (let e = 0; e < count; e++) if (uses[e] === 1) rim[lo[e]!] = rim[hi[e]!] = 1;
    const area = (a: number, b: number, c: number): number =>
      (verts[b * 2]! - verts[a * 2]!) * (verts[c * 2 + 1]! - verts[a * 2 + 1]!) -
      (verts[b * 2 + 1]! - verts[a * 2 + 1]!) * (verts[c * 2]! - verts[a * 2]!);
    /** Moves vertex v onto u when that turns no triangle over; true when done. */
    const merge = (v: number, u: number): boolean => {
      const stay = around[v]!.filter((i) => ![tris[i], tris[i + 1], tris[i + 2]].includes(u));
      const flips = stay.some((i) => {
        const t = [tris[i]!, tris[i + 1]!, tris[i + 2]!];
        const m = t.map((w) => (w === v ? u : w));
        const was = area(t[0]!, t[1]!, t[2]!);
        const now = Math.sign(was) * area(m[0]!, m[1]!, m[2]!);
        // A triangle that is a sliver already may stay one, as long as it grows no thinner.
        return now <= AREA_EPS && now < Math.abs(was);
      });
      if (flips) return false;
      for (const i of around[v]!) if (!stay.includes(i)) gone[i / 3] = 1;
      for (const i of stay) for (let k = 0; k < 3; k++) if (tris[i + k] === v) tris[i + k] = u;
      around[u] = [...around[u]!.filter((i) => gone[i / 3] === 0), ...stay];
      around[v] = [];
      return true;
    };
    for (const e of short) {
      const a = lo[e]!;
      const b = hi[e]!;
      const linked = around[a]!.some((i) => [tris[i], tris[i + 1], tris[i + 2]].includes(b));
      if (!linked) continue;
      const along = uses[e] === 1;
      const free = (v: number): boolean => v >= keep && (rim[v] === 0 || along);
      if (!(free(b) && merge(b, a)) && free(a)) merge(a, b);
    }
  }
  // Close the gaps in both lists, the vertices in the order the triangles meet them.
  const id = new Int32Array(n).fill(-1);
  const outV: number[] = [];
  let out = 0;
  for (let i = 0; i < tris.length; i++) {
    if (gone[(i / 3) | 0] === 1) continue;
    const v = tris[i]!;
    if (id[v]! < 0) {
      id[v] = outV.length / 2;
      outV.push(verts[v * 2]!, verts[v * 2 + 1]!);
    }
    tris[out++] = id[v]!;
  }
  tris.length = out;
  verts.length = outV.length;
  for (let k = 0; k < outV.length; k++) verts[k] = outV[k]!;
}

/**
 * The corner of a convex cell with the widest angle, to fan it from. It is the same corner in the
 * mirror image, so two layers that lie on each other are cut alike and roll without one's
 * triangles dipping through the other's. Among corners as wide (a square cell's four) it is the
 * first of the cell.
 */
function widestCorner(cell: readonly Vec2[]): number {
  const n = cell.length;
  let best = 0;
  let least = Infinity;
  cell.forEach((q, i) => {
    const p = cell[(i + n - 1) % n]!;
    const r = cell[(i + 1) % n]!;
    const [ux, uy, vx, vy] = [p[0] - q[0], p[1] - q[1], r[0] - q[0], r[1] - q[1]];
    const cos = (ux * vx + uy * vy) / (Math.hypot(ux, uy) * Math.hypot(vx, vy));
    if (cos < least - SNAP) {
      least = cos;
      best = i;
    }
  });
  return best;
}

/**
 * Convex pieces cut along each line in turn. Most lines miss most pieces: one that lies whole on
 * a line's side, by the measure `splitConvex` uses, is passed on as it is.
 */
function splitAlong(pieces: Vec2[][], lines: readonly Line[]): Vec2[][] {
  let out = pieces;
  for (const l of lines) {
    const [px, py] = l.p;
    const [dx, dy] = l.d;
    const next: Vec2[][] = [];
    for (const piece of out) {
      let low = Infinity;
      let high = -Infinity;
      for (const p of piece) {
        const s = dx * (p[1] - py) - dy * (p[0] - px);
        low = Math.min(low, s);
        high = Math.max(high, s);
      }
      if (low >= -SNAP !== high <= SNAP) next.push(piece);
      else for (const q of splitConvex(piece, l)) if (q.length >= 3) next.push(q);
    }
    out = next;
  }
  return out;
}

/** True when both ends of a facet edge lie on the same edge of the sheet's outline. */
function onOutline(sheet: readonly Vec2[], a: Vec2, b: Vec2): boolean {
  for (let i = 0; i < sheet.length; i++) {
    const p = sheet[i]!;
    const q = sheet[(i + 1) % sheet.length]!;
    const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
    const dist = (r: Vec2): number =>
      Math.abs((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])) / len;
    if (dist(a) < 1e-7 && dist(b) < 1e-7) return true;
  }
  return false;
}

/** True when a line passes through a convex polygon, not only along or beside it. */
function crosses(poly: readonly Vec2[], line: Line): boolean {
  const d = poly.map((p) => side(line, p));
  return !within(-Math.min(...d), MESH.cutSnap) && !within(Math.max(...d), MESH.cutSnap);
}

/** Segment ab cut where the lines cross it, so a line drawn on paper that bends there bends too. */
function cutSegment(a: Vec2, b: Vec2, lines: readonly Line[]): [Vec2, Vec2][] {
  const at = [0, 1];
  for (const line of lines) {
    const da = side(line, a);
    const db = side(line, b);
    if (Math.min(da, db) >= -SNAP || Math.max(da, db) <= SNAP) continue;
    const t = da / (da - db);
    // Several folds may cut along one line.
    if (at.every((x) => Math.abs(x - t) > SNAP)) at.push(t);
  }
  const p = at
    .toSorted((x, y) => x - y)
    .map((t): Vec2 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
  return p.slice(1).map((q, i) => [p[i]!, q]);
}

/** Builds the mesh for a compiled model. Positions are zero until a pose is written. */
export function buildPaperMesh(model: Model, sheetMeters = SHEET_METERS): PaperMeshData {
  const facets = [...model.finalLeaves];
  const slot = new Map(facets.map((id, i) => [id, i]));
  const n = facets.length;
  const vertexStart = new Int32Array(n);
  const vertexCount = new Int32Array(n);
  const indexStart = new Int32Array(n);
  const indexCount = new Int32Array(n);
  const paper: number[] = [];
  const index: number[] = [];
  const edges: LineSeg[] = [];
  const cuts = drawnCuts(model);
  const grids = bentGrids(model, MESH.gridEdge);
  const rolls = rollLines(model);
  // A fold and its unfold roll the paper along the same lines: each is cut once.
  const rollsOf = (id: number, poly: readonly Vec2[]): Line[] => {
    const out: Line[] = [];
    for (const l of rolls.get(id) ?? [])
      if (crosses(poly, l) && !out.some((k) => sameLine(k, l, MESH.seamSnap))) out.push(l);
    return out;
  };
  /** Per slot: every line its paper bends along, where the lines drawn on it are cut. */
  const bends: Line[][] = [];
  facets.forEach((id, i) => {
    const poly = facetOf(model.facets, id).poly;
    const verts: number[] = [];
    const tris: number[] = [];
    // A facet a guide bends along a line is gridded on each side.
    const grid = grids.get(id);
    const roll = rollsOf(id, poly);
    const bent = [...(cuts.get(id) ?? []), ...roll];
    bends.push(bent);
    if (grid) gridCells([...poly], [...(cuts.get(id) ?? []), ...grid, ...roll], verts, tris);
    else {
      const held: Held[] = [];
      for (const piece of splitAlong([[...poly]], cuts.get(id) ?? []))
        gridConvex(piece, MESH.gridEdge, verts, tris, held);
      // A hinge fold rolls it: rows level with each crease.
      const grid0 = verts.length / 2;
      cutGrid(roll, verts, tris, held);
      mergeShort(grid0, MESH.cutSnap, verts, tris);
    }
    const base = paper.length / 2;
    vertexStart[i] = base;
    vertexCount[i] = verts.length / 2;
    indexStart[i] = index.length;
    indexCount[i] = tris.length;
    paper.push(...verts);
    for (const t of tris) index.push(base + t);
    for (let k = 0; k < poly.length; k++) {
      const a = poly[k]!;
      const b = poly[(k + 1) % poly.length]!;
      if (!onOutline(model.sheet, a, b)) continue;
      for (const [p, q] of cutSegment(a, b, bent))
        edges.push({ facet: i, a: p, b: q, lift: 1 }, { facet: i, a: p, b: q, lift: -1 });
    }
  });
  const creases: LineSeg[] = [];
  for (const c of model.creases) {
    if (c.firstCreasedStep === null) continue;
    const slots = c.facets.map((f) => {
      const i = slot.get(f);
      if (i === undefined) throw new Error(`crease ${c.id} names facet ${f}, not a final leaf`);
      return i;
    });
    slots.forEach((facet, which) => {
      for (const [a, b] of cutSegment(c.a, c.b, bends[facet]!)) {
        for (const lift of [1, -1] as const) {
          creases.push({
            facet,
            a,
            b,
            lift,
            crease: c.id,
            firstCreasedStep: c.firstCreasedStep!,
            second: which === 1,
            other: slots[1 - which]!,
          });
        }
      }
    });
  }
  const sorted = creases.toSorted((p, q) => p.firstCreasedStep! - q.firstCreasedStep!);
  // The lines the grids end on: every facet's edges, and the cuts inside a facet.
  const lines: Line[] = [];
  const addLine = (l: Line): void => {
    if (!lines.some((k) => sameLine(k, l, MESH.seamSnap))) lines.push(l);
  };
  for (const id of facets) {
    const poly = facetOf(model.facets, id).poly;
    poly.forEach((a, k) => addLine(lineThrough(a, poly[(k + 1) % poly.length]!)));
    for (const l of cuts.get(id) ?? []) addLine(l);
  }
  const seams = buildSeams({
    paper,
    index,
    vertexStart,
    vertexCount,
    indexStart,
    indexCount,
    lines,
    snap: MESH.seamSnap,
  });
  const ownVertices = paper.length / 2;
  paper.push(...seams.midPaper);
  const vtx = paper.length / 2;
  const uvs = new Float32Array(vtx * 2);
  for (let k = 0; k < vtx * 2; k++) uvs[k] = paper[k]! * MESH.textureRepeat;
  const creasePositions = new Float32Array(sorted.length * 6);
  const edgePositions = new Float32Array(edges.length * 6);
  return {
    facets,
    vertexStart,
    vertexCount,
    indexStart,
    indexCount,
    paper: Float64Array.from(paper),
    positions: new Float32Array(vtx * 3),
    normals: new Float32Array(vtx * 3),
    order: new Float32Array(vtx),
    uvs,
    index: Uint32Array.from(index),
    seamIndex: seams.index,
    seamSlots: seams.slots,
    ownVertices,
    midRefs: seams.midRefs,
    midWeights: seams.midWeights,
    creases: sorted,
    creasePositions,
    edges,
    edgePositions,
    sheetMeters,
    baseMeters: MESH.slabGapMeters,
    lineSets: [poseLines(sorted, creasePositions), poseLines(edges, edgePositions)],
    visibleCreases: 0,
    hidden: new WeakMap(),
  };
}

/** How many crease segments show in state `k` (states[k] = after step k, 1-based). */
export const visibleCreaseCount = (mesh: PaperMeshData, k: number): number => {
  let n = 0;
  while (n < mesh.creases.length && mesh.creases[n]!.firstCreasedStep! < k) n++;
  return n;
};

/**
 * Per crease segment, 1 when it is a second copy that a state hides: a crease between two
 * coplanar facets at one height draws once, so its ink does not double. Cached per state.
 */
function hiddenIn(mesh: PaperMeshData, model: Model, state: FlatState): Uint8Array {
  let h = mesh.hidden.get(state);
  if (h) return h;
  const levels = levelsOf(model, state);
  h = new Uint8Array(mesh.creases.length);
  mesh.creases.forEach((g, k) => {
    const id = mesh.facets[g.facet]!;
    if (
      g.second === true &&
      g.crease !== undefined &&
      state.angle.get(g.crease) === 0 &&
      levels.get(id) === levels.get(mesh.facets[g.other!]!)
    ) {
      h[k] = 1;
    }
  });
  mesh.hidden.set(state, h);
  return h;
}

/**
 * Writes the pose at playhead `p` into the mesh's arrays: vertices, crease and raw-edge
 * lines. An integer `p` is the rest pose of `model.states[p]`. Returns how many crease segments
 * show (the rest are collapsed to points) and the pose's facing per slot, for the normals.
 */
export function writePose(mesh: PaperMeshData, model: Model, p: number): PoseInfo {
  const info = poseAt(model, p, mesh, mesh.positions, mesh.lineSets);
  const k = info.rest && info.f === 0 ? info.step : info.step + 1;
  const visible = visibleCreaseCount(mesh, k);
  const a = hiddenIn(mesh, model, info.from);
  const b = info.to === info.from ? a : hiddenIn(mesh, model, info.to);
  const out = mesh.creasePositions;
  for (let s = 0; s < mesh.creases.length; s++) {
    if (s >= visible || (a[s] === 1 && b[s] === 1)) out.copyWithin(s * 6 + 3, s * 6, s * 6 + 3);
  }
  mesh.visibleCreases = visible;
  return info;
}

function addTo(out: Float32Array, o: number, x: number, y: number, z: number): void {
  out[o] = out[o]! + x;
  out[o + 1] = out[o + 1]! + y;
  out[o + 2] = out[o + 2]! + z;
}

/**
 * The finished paper from its file, as the last step's resting pose writes it: positions and
 * normals with the seams' rows, and the layer order; returns whether the order changed.
 */
export function writeFinished(mesh: PaperMeshData, model: Model, paper: FinishedPaper): boolean {
  mesh.positions.set(paper.positions);
  mesh.normals.set(paper.normals);
  mesh.visibleCreases = visibleCreaseCount(mesh, model.steps.length);
  return writeOrder(mesh, paper);
}

/** Places the seams' middle rows; call it once the pose and its normals are written. */
export const writeSeamPose = (mesh: PaperMeshData): void => writeSeams(mesh);

/** Writes the pose's layer order per vertex; returns whether anything changed. */
export function writeOrder(mesh: PaperMeshData, info: Pick<PoseInfo, 'order'>): boolean {
  let changed = false;
  for (let slot = 0; slot < mesh.facets.length; slot++) {
    const v0 = mesh.vertexStart[slot]!;
    if (mesh.order[v0] === info.order[slot]) continue;
    mesh.order.fill(info.order[slot]!, v0, v0 + mesh.vertexCount[slot]!);
    changed = true;
  }
  return changed;
}

/**
 * Normals for the facets `info.facing` marks as turning (0). A turning facet that stays a rigid
 * plane takes the normal the pose carried through its turns (no per-triangle work); a bent one is
 * area-weighted over its own triangles. A flat facet's normal is world ±y; it is rewritten only
 * when its facing changed since the last call (`last` keeps it). Facets share no vertices, so
 * each is independent.
 */
export function writeNormals(
  mesh: PaperMeshData,
  info: Pick<PoseInfo, 'facing' | 'rigid' | 'normal'>,
  last: Int8Array,
): void {
  const facing = info.facing;
  const pos = mesh.positions;
  const nor = mesh.normals;
  const idx = mesh.index;
  for (let slot = 0; slot < mesh.facets.length; slot++) {
    const f = facing[slot]!;
    const v0 = mesh.vertexStart[slot]!;
    const v1 = v0 + mesh.vertexCount[slot]!;
    if (f !== 0) {
      if (last[slot] === f) continue;
      for (let v = v0; v < v1; v++) {
        nor[v * 3] = 0;
        nor[v * 3 + 1] = f;
        nor[v * 3 + 2] = 0;
      }
      last[slot] = f;
      continue;
    }
    last[slot] = 0;
    if (info.rigid[slot] === 1) {
      const nx = info.normal[slot * 3]!;
      const ny = info.normal[slot * 3 + 1]!;
      const nz = info.normal[slot * 3 + 2]!;
      for (let o = v0 * 3; o < v1 * 3; o += 3) {
        nor[o] = nx;
        nor[o + 1] = ny;
        nor[o + 2] = nz;
      }
      continue;
    }
    nor.fill(0, v0 * 3, v1 * 3);
    const i1 = mesh.indexStart[slot]! + mesh.indexCount[slot]!;
    for (let i = mesh.indexStart[slot]!; i < i1; i += 3) {
      const a = idx[i]! * 3;
      const b = idx[i + 1]! * 3;
      const c = idx[i + 2]! * 3;
      const ux = pos[b]! - pos[a]!;
      const uy = pos[b + 1]! - pos[a + 1]!;
      const uz = pos[b + 2]! - pos[a + 2]!;
      const wx = pos[c]! - pos[a]!;
      const wy = pos[c + 1]! - pos[a + 1]!;
      const wz = pos[c + 2]! - pos[a + 2]!;
      const nx = uy * wz - uz * wy;
      const ny = uz * wx - ux * wz;
      const nz = ux * wy - uy * wx;
      addTo(nor, a, nx, ny, nz);
      addTo(nor, b, nx, ny, nz);
      addTo(nor, c, nx, ny, nz);
    }
    for (let v = v0; v < v1; v++) {
      const o = v * 3;
      const len = Math.hypot(nor[o]!, nor[o + 1]!, nor[o + 2]!) || 1;
      nor[o] = nor[o]! / len;
      nor[o + 1] = nor[o + 1]! / len;
      nor[o + 2] = nor[o + 2]! / len;
    }
  }
}
