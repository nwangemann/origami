// Seams of the drawn paper: every facet (and every separately gridded piece of one) has its own
// vertices, so two that meet along a line are drawn a little apart wherever their heights, their
// offsets or their grids differ. The paper itself is one sheet, so each such line is closed here by
// a strip of triangles between the two rows of vertices, and each point where several meet by a
// small fan over their corners, with a triangle across each end of a middle row. A strip has no area on flat paper and stands as the paper's own thickness round a
// fold. Between two facets it runs over a middle row of vertices of its own, which `writeSeams`
// pushes out of the fold by half the gap, so the paper of an outer fold wraps round the folds
// inside it as real layers do. Inside one facet it joins the facet's own vertices and costs
// nothing to pose.
import { edgeUses } from '../geom/edges.ts';
import { side } from '../geom/line.ts';
import { angleOf } from '../geom/vec.ts';
import type { Line, Vec2 } from '../types.ts';
import { MESH } from './constants.ts';

export interface Seams {
  /** Triangles over the mesh's own vertices, wound like the paper (front up where it lies flat). */
  index: Uint32Array;
  /** Per triangle: the two facet slots it joins (the same slot twice inside one facet). */
  slots: Int32Array;
  /** Paper-space (u, v) of the middle rows' vertices, which follow the mesh's own in number. */
  midPaper: number[];
  /**
   * Per middle vertex: the two rim vertices it lies between on the left facet, then on the right
   * one (each pair in order along the seam). `midWeights` has three numbers a vertex: how far
   * from the first to the second of each pair, then how it stands out of the fold (`MID_ROW`,
   * `MID_END`, or 0 for an end that stays between the rims).
   */
  midRefs: Int32Array;
  midWeights: Float32Array;
}

/** A middle vertex along its row: pushed out of the fold by half the gap. */
const MID_ROW = 1;
/**
 * A row's last vertex. It stands out like the rest where the paper's front is the outside of the
 * fold, and stays between the rims where the front is inside: the strips of such a fold close to
 * a point at its end, and do not stand out through the folds that meet it there.
 */
const MID_END = 2;

/** A line's point and direction in a row. */
const numbersOf = (l: Line): number[] => [l.p[0], l.p[1], l.d[0], l.d[1]];

/** How far apart two rows of places are numbered: more than there are places across a sheet. */
const PLACES = 2 ** 26;

/** What the seams are built from: the gridded facets, in paper space. */
export interface SeamInput {
  /** Paper-space (u, v) of every vertex. */
  paper: ArrayLike<number>;
  index: ArrayLike<number>;
  vertexStart: Int32Array;
  vertexCount: Int32Array;
  indexStart: Int32Array;
  indexCount: Int32Array;
  /** Lines the grids were cut along (facet edges and cuts), so short edges find their line. */
  lines: readonly Line[];
  /** Two points nearer than this are one place, and a point this near a line is on it. */
  snap: number;
}

/** One edge on a facet's rim, lying on a line: its ends by their place along the line. */
interface RimEdge {
  t0: number;
  t1: number;
  v0: number;
  v1: number;
}

/** A row of rim vertices along a line with no gap in it. */
interface Run {
  v: number[];
  t: number[];
}

/**
 * Rim edges on one side of a line, joined into rows. A row ends where the paper's edge does, and
 * where another facet takes over: the corners of facets that meet at a point are joined by a fan.
 * Pieces of one facet carry on in one row.
 */
function runsOf(edges: RimEdge[], snap: number, slotOf: Int32Array): Run[] {
  const runs: Run[] = [];
  let run: Run | null = null;
  // Places nearer than `snap` are one place: which of two such edges comes first is not left to
  // the last bit of their ends.
  const order = (p: number, q: number): number => (Math.abs(p - q) <= snap ? 0 : p - q);
  const sorted = edges.toSorted(
    (p, q) => order(p.t0, q.t0) || order(p.t1, q.t1) || p.v0 - q.v0 || p.v1 - q.v1,
  );
  for (const e of sorted) {
    const last = run?.v.at(-1);
    if (!run || e.t0 > run.t.at(-1)! + snap || (last !== e.v0 && slotOf[last!] !== slotOf[e.v0])) {
      run = { v: [e.v0], t: [e.t0] };
      runs.push(run);
    } else if (last !== e.v0) {
      // Another piece of the facet carries on from the same place with a vertex of its own.
      run.v.push(e.v0);
      run.t.push(e.t0);
    }
    run.v.push(e.v1);
    run.t.push(e.t1);
  }
  return runs;
}

/**
 * The part of a row between two places along its line, with the next vertex beyond each place
 * where the row has none there, so that what faces it is covered to its ends.
 */
function within(run: Run, lo: number, hi: number, snap: number): Run {
  let first = run.t.findIndex((t) => t >= lo - snap);
  let last = run.t.findLastIndex((t) => t <= hi + snap);
  if (run.t[first]! > lo + snap && first > 0) first--;
  if (run.t[last]! < hi - snap && last + 1 < run.t.length) last++;
  return { v: run.v.slice(first, last + 1), t: run.t.slice(first, last + 1) };
}

/**
 * Triangles between a row on the left of a line and the row facing it on the right, each taking
 * the next vertex of whichever row is behind. Wound so that the strip carries the left facet's
 * front on across the line. Where both rows have a vertex at one place the left one goes first.
 */
function zip(left: Run, right: Run, snap: number, out: number[]): void {
  let i = 0;
  let j = 0;
  const nl = left.v.length - 1;
  const nr = right.v.length - 1;
  while (i < nl || j < nr) {
    if (j === nr || (i < nl && left.t[i + 1]! <= right.t[j + 1]! + snap)) {
      out.push(left.v[i + 1]!, left.v[i]!, right.v[j]!);
      i++;
    } else {
      out.push(left.v[i]!, right.v[j]!, right.v[j + 1]!);
      j++;
    }
  }
}

/** The rim vertices a row has on each side of place `t` (never one place twice), and the share. */
function locate(run: Run, t: number, snap: number): [number, number, number] {
  let best = -1;
  for (let i = 0; i + 1 < run.t.length; i++) {
    if (run.t[i + 1]! - run.t[i]! <= snap) continue;
    best = i;
    if (run.t[i + 1]! >= t - snap) break;
  }
  const t0 = run.t[best]!;
  const w = Math.min(1, Math.max(0, (t - t0) / (run.t[best + 1]! - t0)));
  return [run.v[best]!, run.v[best + 1]!, w];
}

/** Builds the strips and fans that close a gridded mesh's seams. */
export function buildSeams(m: SeamInput): Seams {
  const { paper, index, snap } = m;
  const count = paper.length / 2;
  const at = (v: number): Vec2 => [paper[v * 2]!, paper[v * 2 + 1]!];
  // One number a place: the sheet is a few units wide, so the two halves never meet. The step is a
  // power of two, so halves, quarters and so on of the sheet lie in the middle of a step, not on
  // the edge between two, where their last bit would choose.
  const step = 2 ** Math.round(Math.log2(snap));
  const placeOf = (v: number): number =>
    Math.round(paper[v * 2]! / step) * PLACES + Math.round(paper[v * 2 + 1]! / step);
  const slotOf = new Int32Array(count);
  m.vertexStart.forEach((v0, slot) => slotOf.fill(slot, v0, v0 + m.vertexCount[slot]!));

  // Rim edges: used by one triangle of their facet. Each keeps that triangle's third corner.
  const rim: [number, number, number][] = [];
  for (let slot = 0; slot < m.vertexStart.length; slot++) {
    const i0 = m.indexStart[slot]!;
    const i1 = i0 + m.indexCount[slot]!;
    const { uses, at: edge } = edgeUses(index, i0, i1, m.vertexStart[slot]!, m.vertexCount[slot]!);
    for (let i = i0; i < i1; i += 3)
      for (let k = 0; k < 3; k++)
        if (uses[edge[i - i0 + k]!] === 1)
          rim.push([index[i + k]!, index[i + ((k + 1) % 3)]!, index[i + ((k + 2) % 3)]!]);
  }

  // Each rim edge goes to the line it lies on, on the side its facet is.
  const lines: Line[] = [...m.lines];
  const sides: [RimEdge[], RimEdge[]][] = lines.map(() => [[], []]);
  // The first line both ends lie on, `side` written out in plain numbers: every rim edge tries
  // line after line, a few hundred thousand times for the crane.
  const plain = lines.flatMap(numbersOf);
  const lineOf = (ax: number, ay: number, bx: number, by: number): number => {
    for (let o = 0; o < plain.length; o += 4) {
      const px = plain[o]!;
      const py = plain[o + 1]!;
      const dx = plain[o + 2]!;
      const dy = plain[o + 3]!;
      if (Math.abs(dx * (ay - py) - dy * (ax - px)) > snap) continue;
      if (Math.abs(dx * (by - py) - dy * (bx - px)) <= snap) return o / 4;
    }
    return -1;
  };
  for (const [a, b, c] of rim) {
    const pa = at(a);
    const pb = at(b);
    let k = lineOf(pa[0], pa[1], pb[0], pb[1]);
    if (k < 0) {
      const len = Math.hypot(pb[0] - pa[0], pb[1] - pa[1]);
      if (len <= snap) continue;
      k = lines.length;
      lines.push({ p: pa, d: [(pb[0] - pa[0]) / len, (pb[1] - pa[1]) / len] });
      plain.push(...numbersOf(lines[k]!));
      sides.push([[], []]);
    }
    const l = lines[k]!;
    const along = (p: Vec2): number => (p[0] - l.p[0]) * l.d[0] + (p[1] - l.p[1]) * l.d[1];
    const ta = along(pa);
    const tb = along(pb);
    const e = ta <= tb ? { t0: ta, t1: tb, v0: a, v1: b } : { t0: tb, t1: ta, v0: b, v1: a };
    sides[k]![side(l, at(c)) > 0 ? 0 : 1].push(e);
  }

  // The rim vertices at each place, in the order the rim meets them, and for each vertex the way
  // into its piece from there.
  const intoX = new Float64Array(count);
  const intoY = new Float64Array(count);
  const met = new Uint8Array(count);
  const corners = new Map<number, number[]>();
  for (const [a, b, c] of rim) {
    const midX = (paper[a * 2]! + paper[b * 2]! + paper[c * 2]!) / 3;
    const midY = (paper[a * 2 + 1]! + paper[b * 2 + 1]! + paper[c * 2 + 1]!) / 3;
    for (let k = 0; k < 2; k++) {
      const v = k === 0 ? a : b;
      intoX[v] = intoX[v]! + midX - paper[v * 2]!;
      intoY[v] = intoY[v]! + midY - paper[v * 2 + 1]!;
      if (met[v] === 1) continue;
      met[v] = 1;
      const place = placeOf(v);
      const group = corners.get(place);
      if (group) group.push(v);
      else corners.set(place, [v]);
    }
  }

  const tris: number[] = [];
  const midPaper: number[] = [];
  const midRefs: number[] = [];
  const midWeights: number[] = [];
  sides.forEach(([l, r], k) => {
    const line = lines[k]!;
    const right = runsOf(r, snap, slotOf);
    for (const whole of runsOf(l, snap, slotOf)) {
      for (const other of right) {
        const lo = Math.max(whole.t[0]!, other.t[0]!);
        const hi = Math.min(whole.t.at(-1)!, other.t.at(-1)!);
        if (hi - lo <= snap) continue;
        const a = within(whole, lo, hi, snap);
        const b = within(other, lo, hi, snap);
        const slot = slotOf[a.v[0]!]!;
        if ([...a.v, ...b.v].every((v) => slotOf[v] === slot)) {
          zip(a, b, snap, tris);
          continue;
        }
        // Two facets: a middle row with a vertex wherever either side has one, end to end.
        const mid: Run = { v: [], t: [] };
        const places = [lo, hi, ...a.t, ...b.t].filter((t) => t >= lo && t <= hi);
        for (const t of places.toSorted((p, q) => p - q)) {
          if (mid.t.length > 0 && t - mid.t.at(-1)! <= snap) continue;
          const [la, lb, wl] = locate(a, t, snap);
          const [ra, rb, wr] = locate(b, t, snap);
          mid.v.push(count + midPaper.length / 2);
          mid.t.push(t);
          midPaper.push(line.p[0] + t * line.d[0], line.p[1] + t * line.d[1]);
          midRefs.push(la, lb, ra, rb);
          midWeights.push(wl, wr, MID_ROW);
        }
        // Round a fold the two strips stand apart like a tube, open at each end of the row: a
        // triangle over the two rims' last vertices and the row's closes each end, facing as the
        // strips do. `writeSeams` treats a row's last vertex as an end (`MID_END`).
        for (const last of [false, true]) {
          const e = last ? -1 : 0;
          const [va, vb, vm] = [a.v.at(e)!, b.v.at(e)!, mid.v.at(e)!];
          const t = last ? hi : lo;
          const there = Math.abs(a.t.at(e)! - t) <= snap && Math.abs(b.t.at(e)! - t) <= snap;
          midWeights[(vm - count) * 3 + 2] = there ? MID_END : 0;
          if (!there) continue;
          if (last) tris.push(va, vm, vb);
          else tris.push(va, vb, vm);
        }
        zip(a, mid, snap, tris);
        zip(mid, b, snap, tris);
      }
    }
  });

  // Where three or more pieces meet at a point, the strips leave a hole between their corners:
  // a fan over the corners, in their order round the point.
  for (const group of corners.values()) {
    if (group.length < 3) continue;
    const round = group
      .map((v) => ({ v, angle: angleOf([intoX[v]!, intoY[v]!]) }))
      .toSorted((p, q) => p.angle - q.angle);
    for (let k = 1; k + 1 < round.length; k++) tris.push(round[0]!.v, round[k]!.v, round[k + 1]!.v);
  }

  // A middle vertex belongs to the two facets it lies between.
  const mids = midPaper.length / 2;
  const low = new Int32Array(count + mids);
  low.set(slotOf);
  const high = low.slice();
  for (let v = 0; v < mids; v++) {
    const left = slotOf[midRefs[v * 4]!]!;
    const right = slotOf[midRefs[v * 4 + 2]!]!;
    low[count + v] = Math.min(left, right);
    high[count + v] = Math.max(left, right);
  }
  const slots = new Int32Array((tris.length / 3) * 2);
  for (let t = 0; t < tris.length / 3; t++) {
    const a = tris[t * 3]!;
    const b = tris[t * 3 + 1]!;
    const c = tris[t * 3 + 2]!;
    slots[t * 2] = Math.min(low[a]!, low[b]!, low[c]!);
    slots[t * 2 + 1] = Math.max(high[a]!, high[b]!, high[c]!);
  }
  return {
    index: Uint32Array.from(tris),
    slots,
    midPaper,
    midRefs: Int32Array.from(midRefs),
    midWeights: Float32Array.from(midWeights),
  };
}

/** The posed mesh, as far as the middle rows need it. */
interface SeamPose {
  positions: Float32Array;
  normals: Float32Array;
  /** How many vertices are the facets' own; the middle rows' follow. */
  ownVertices: number;
  midRefs: Int32Array;
  midWeights: Float32Array;
}

/**
 * Places the middle rows after a pose and its normals are written: each vertex halfway between
 * the two rims, pushed out of the fold by half the gap between them (nothing where the paper lies
 * flat, the full half where it is folded shut; a row's end only where the front is outside), with
 * the normal of the paper going round the fold.
 */
export function writeSeams(m: SeamPose): void {
  const X = m.positions;
  const N = m.normals;
  const refs = m.midRefs;
  for (let k = 0; k < refs.length / 4; k++) {
    const la = refs[k * 4]! * 3;
    const lb = refs[k * 4 + 1]! * 3;
    const ra = refs[k * 4 + 2]! * 3;
    const rb = refs[k * 4 + 3]! * 3;
    const wl = m.midWeights[k * 3]!;
    const wr = m.midWeights[k * 3 + 1]!;
    const kind = m.midWeights[k * 3 + 2]!;
    const lx = X[la]! + wl * (X[lb]! - X[la]!);
    const ly = X[la + 1]! + wl * (X[lb + 1]! - X[la + 1]!);
    const lz = X[la + 2]! + wl * (X[lb + 2]! - X[la + 2]!);
    const rx = X[ra]! + wr * (X[rb]! - X[ra]!);
    const ry = X[ra + 1]! + wr * (X[rb + 1]! - X[ra + 1]!);
    const rz = X[ra + 2]! + wr * (X[rb + 2]! - X[ra + 2]!);
    // Along the seam, as each side has it.
    let ex = X[lb]! - X[la]!;
    let ey = X[lb + 1]! - X[la + 1]!;
    let ez = X[lb + 2]! - X[la + 2]!;
    const el = Math.hypot(ex, ey, ez) || 1;
    ex /= el;
    ey /= el;
    ez /= el;
    let fx = X[rb]! - X[ra]!;
    let fy = X[rb + 1]! - X[ra + 1]!;
    let fz = X[rb + 2]! - X[ra + 2]!;
    const fl = Math.hypot(fx, fy, fz) || 1;
    fx /= fl;
    fy /= fl;
    fz /= fl;
    // Out of each facet across the seam, in the facet's own plane: e × n on the left, n × e on
    // the right. The two cancel on flat paper and agree where it is folded shut.
    const ax = N[la]!;
    const ay = N[la + 1]!;
    const az = N[la + 2]!;
    const bx = N[ra]!;
    const by = N[ra + 1]!;
    const bz = N[ra + 2]!;
    const ox = ey * az - ez * ay + (by * fz - bz * fy);
    const oy = ez * ax - ex * az + (bz * fx - bx * fz);
    const oz = ex * ay - ey * ax + (bx * fy - by * fx);
    const gap = Math.hypot(rx - lx, ry - ly, rz - lz);
    // The front faces out of the fold where the left facet lies on the right one's front side.
    const s = gap > 0 ? ((lx - rx) * ax + (ly - ry) * ay + (lz - rz) * az) / gap : 0;
    const out = (kind === MID_END ? Math.min(1, Math.max(0, s)) : kind) / 4;
    const o = (m.ownVertices + k) * 3;
    // Where paper that lies level steps from one height to another, every layer of the stack steps
    // on the same line, and walls in one plane would show through each other. There the row goes to
    // the foot of the step and a little out over the lower side: the walls lean alike, whichever
    // way their layers face, so each stays behind the wall of the layer above it.
    // It gives way as soon as the paper folds there, whose layers then part by themselves.
    const [none, whole] = MESH.stepFlat;
    const flat = (ax * bx + ay * by + az * bz - none) / (whole - none);
    const level = kind === 0 ? 0 : Math.min(1, Math.max(0, flat)) * ay;
    // The right side's height over the left one's, as far as the paper lies level.
    const rise = ((rx - lx) * ax + (ry - ly) * ay + (rz - lz) * az) * level;
    const foot = 0.5 - 0.5 * Math.sign(rise) * Math.abs(level);
    // Into the lower side, in its own plane.
    const lean = -rise * MESH.stepLean;
    const inX = rise > 0 ? ey * az - ez * ay : fy * bz - fz * by;
    const inY = rise > 0 ? ez * ax - ex * az : fz * bx - fx * bz;
    const inZ = rise > 0 ? ex * ay - ey * ax : fx * by - fy * bx;
    X[o] = lx + foot * (rx - lx) + gap * out * ox + lean * inX;
    X[o + 1] = ly + foot * (ry - ly) + gap * out * oy + lean * inY;
    X[o + 2] = lz + foot * (rz - lz) + gap * out * oz + lean * inZ;
    const nx = ax + bx + s * ox;
    const ny = ay + by + s * oy;
    const nz = az + bz + s * oz;
    const nl = Math.hypot(nx, ny, nz);
    N[o] = nl > 0 ? nx / nl : ax;
    N[o + 1] = nl > 0 ? ny / nl : ay;
    N[o + 2] = nl > 0 ? nz / nl : az;
  }
}
