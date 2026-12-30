// The outside reverse fold in a body: the whole
// model opens like a book about its folded edge, lies flat, and closes again with the tip wrapped
// round the outside. Pure engine code.
//
// A tip folded double can leave its place only with the paper round the line's foot lying flat
// (`soft.ts`), and in a model folded in half the halves of the body are the halves of the flap: when
// the body opens, the flap does. So every facet stays rigid. The folded edge may already turn a
// corner or two, where earlier outside reverse folds left it (a swan's neck, when its head is
// folded). Each corner is one vertex with the edge running on through it: its rigid motion has one
// freedom, and the edge folds by the same angle on both sides. So one angle moves them all.
//
// The pose is written from the straight model, before any reverse fold. Its two halves turn about
// the straight edge. A reverse fold's line has one image in each half; the paper beyond it is the
// straight model's, mirrored in the plane of the two. Mirrored once more for each further fold, that
// is the paper where a tree of hinges would put it, with no loop to close.
import * as BOOK from '../bookConstants.ts';
import { BOOK_CLOSE_START, BOOK_MS, BOOK_OPEN_END } from '../bookConstants.ts';
import { SNAP } from '../constants.ts';
import { apply, compose, det, identity, invert, isoEquals, reflectAcross } from '../geom/iso.ts';
import { cross, dot, len, mid, normalize, sub } from '../geom/vec.ts';
import { rankOf, xfOf } from '../state.ts';
import type { Crease, FlatState, Iso2, Line, Model, Phase, Vec2 } from '../types.ts';
import { smootherstep } from './ease.ts';
import type { Guide } from './guide.ts';
import type { PbdMesh } from './pbdMesh.ts';
import { heightBetween } from './stacking.ts';

/** How near two places count as one, paper units: a few snaps, for sums of rounded numbers. */
const NEAR = SNAP * 10;

/** A reverse fold's line on the straight model: through `at` on the edge, along `c` of it and `s` across. */
interface Corner {
  at: number;
  c: number;
  s: number;
}

/** One state of the model: its folded edge's corners, the still end's first, and what lies past them. */
interface Shape {
  corners: Corner[];
  /** Per facet, how many corners lie between it and the still end. */
  past: Map<number, number>;
}

interface BookRig {
  /** A point of the still end's edge, plane space, the way along it, and across it into the paper. */
  o: Vec2;
  e: Vec2;
  f: Vec2;
  /** The facets of the front half; the others are the back half's. */
  front: Set<number>;
  /** Per facet, its place on the straight model, plane space. */
  straight: Map<number, Iso2>;
  from: Shape;
  to: Shape;
}

/**
 * The rig of an outside reverse fold in a model folded in half, or null when the phase is no such
 * fold: some paper belongs to neither half, or the halves do not mirror each other's folds.
 */
function findBook(model: Model, phase: Phase): BookRig | null {
  const { op, from, to } = phase;
  if (op.kind !== 'reverseFold' || op.reverse !== 'outside') return null;
  // The halves: as many facets over the edge as under it, before and after.
  const byRank = from.leaves.toSorted((a, b) => rankOf(from, a) - rankOf(from, b));
  if (byRank.length % 2 !== 0) return null;
  const back = byRank.slice(0, byRank.length / 2);
  const front = new Set(byRank.slice(byRank.length / 2));
  for (const s of [from, to]) {
    const under = Math.max(...back.map((id) => rankOf(s, id)));
    if (under >= Math.min(...[...front].map((id) => rankOf(s, id)))) return null;
  }
  // The edge: every crease that joins the halves, in one line on the sheet.
  const edge = model.creases.filter((c) => front.has(c.facets[0]) !== front.has(c.facets[1]));
  if (edge.length === 0) return null;
  const p0 = edge[0]!.a;
  const d = normalize(sub(edge[0]!.b, p0));
  for (const c of edge)
    for (const p of [c.a, c.b]) if (Math.abs(cross(d, sub(p, p0))) > NEAR) return null;
  const place = (c: Crease): number => dot(sub(mid(c.a, c.b), p0), d);
  const run = edge.toSorted((a, b) => place(a) - place(b));
  const still = (c: Crease): boolean =>
    c.facets.every((id) => isoEquals(xfOf(from, id), xfOf(to, id), SNAP));
  if (!still(run[0]!)) run.reverse();
  if (!still(run[0]!)) return null;

  // The still end's frame: along its edge toward the rest, and across it into the paper.
  const xf = xfOf(from, run[0]!.facets[0]);
  const o = apply(xf, mid(run[0]!.a, run[0]!.b));
  const e = normalize(sub(apply(xf, mid(run.at(-1)!.a, run.at(-1)!.b)), o));
  const a = shapeOf(model, from, front, run, o, e);
  const b = shapeOf(model, to, front, run, o, e);
  if (!a || !b) return null;
  let side = 0;
  for (const f of model.facets) {
    const at = a.straight.get(f.id);
    if (!at) continue;
    if (!isoEquals(at, b.straight.get(f.id)!, NEAR)) return null;
    // The straight model lies on one side of its edge.
    for (const p of f.poly) {
      const y = cross(e, sub(apply(at, p), o));
      if (Math.abs(y) <= NEAR) continue;
      if (side !== 0 && Math.sign(y) !== side) return null;
      side = Math.sign(y);
    }
  }
  if (side === 0) return null;
  const facing = (s: Shape): Shape => ({
    ...s,
    corners: s.corners.map((k) => ({ ...k, s: k.s * side })),
  });
  return {
    o,
    e,
    f: [-e[1] * side, e[0] * side],
    front,
    straight: a.straight,
    from: facing(a.shape),
    to: facing(b.shape),
  };
}

/** Reads a state's corners off its folded edge, and lays every facet on the straight model. */
function shapeOf(
  model: Model,
  state: FlatState,
  front: ReadonlySet<number>,
  run: readonly Crease[],
  o: Vec2,
  e: Vec2,
): { shape: Shape; straight: Map<number, Iso2> } | null {
  const frontOf = (c: Crease): Iso2 =>
    xfOf(
      state,
      c.facets.find((id) => front.has(id))!,
    );
  const corners: Corner[] = [];
  /** The corners' lines as they lie in the state. */
  const lines: Line[] = [];
  /** Per number of corners passed: from the straight model to the state. */
  const bent = [identity()];
  const past = new Map<number, number>();
  for (const [i, c] of run.entries()) {
    if (i > 0) {
      const last = run[i - 1]!;
      const foot = [c.a, c.b].find((q) => [last.a, last.b].some((r) => len(sub(q, r)) <= NEAR));
      if (!foot) return null;
      const m = compose(frontOf(c), invert(frontOf(last)));
      if (!isoEquals(m, identity(), NEAR)) {
        if (det(m) > 0) return null;
        // A mirror's line runs along (1 + a, c), or along (b, 1 + d) when that is nothing.
        const along = 1 + m.a > 1 ? normalize([1 + m.a, m.c]) : normalize([m.b, 1 + m.d]);
        const back = invert(bent.at(-1)!);
        const p = apply(frontOf(last), foot);
        const at = apply(back, p);
        const flat = sub(apply(back, [p[0] + along[0], p[1] + along[1]]), at);
        const line: Line = { p, d: along };
        lines.push(line);
        corners.push({ at: dot(sub(at, o), e), c: dot(flat, e), s: cross(e, flat) });
        bent.push(compose(reflectAcross(line), bent.at(-1)!));
      }
    }
    for (const id of c.facets) past.set(id, corners.length);
  }
  // Every other facet lies past as many corners as the paper it is joined to, one more or one less
  // across a corner's line.
  const onLine = (c: Crease, l: Line): boolean =>
    [c.a, c.b].every(
      (p) => Math.abs(cross(l.d, sub(apply(xfOf(state, c.facets[0]), p), l.p))) <= NEAR,
    );
  const stack = [...past.keys()];
  while (stack.length) {
    const id = stack.pop()!;
    const n = past.get(id)!;
    for (const c of model.creases) {
      if (!c.facets.includes(id)) continue;
      const other = c.facets[0] === id ? c.facets[1] : c.facets[0];
      if (front.has(id) !== front.has(other)) continue;
      let k = n;
      if ((state.angle.get(c.id) ?? 0) !== 0) {
        if (n < lines.length && onLine(c, lines[n]!)) k = n + 1;
        else if (n > 0 && onLine(c, lines[n - 1]!)) k = n - 1;
      }
      if (past.has(other)) {
        if (past.get(other) !== k) return null;
        continue;
      }
      past.set(other, k);
      stack.push(other);
    }
  }
  if (past.size !== state.leaves.length) return null;
  const straight = new Map(
    [...past].map(([id, n]) => [id, compose(invert(bent[n]!), xfOf(state, id))]),
  );
  return { shape: { corners, past }, straight };
}

/**
 * How far the layers have gone from their first heights to their last: all of it while the model
 * lies flat. Past a corner the edge folds the other way afterwards, so layers that lay outside it
 * lie inside; with the halves at an angle they would run through each other beside the edge.
 */
const bookTurned = (u: number): number =>
  smootherstep(Math.min(1, Math.max(0, (u - BOOK_OPEN_END) / (BOOK_CLOSE_START - BOOK_OPEN_END))));

/** Writes the pose at u (0..1) on the phase's coarse mesh: plane space, paper with no thickness. */
function bookPose(
  rig: BookRig,
  mesh: PbdMesh,
): (u: number, out: Float64Array | Float32Array) => void {
  const { o, e, f } = rig;
  const nV = mesh.vertexCount;
  // Per vertex: its place along the straight edge and across it, its half, and its corners passed.
  const x = new Float64Array(nV);
  const y = new Float64Array(nV);
  const half = new Int8Array(nV);
  const past = [new Uint8Array(nV), new Uint8Array(nV)] as const;
  for (let v = 0; v < nV; v++) {
    const id = mesh.facets[mesh.vertFacets[mesh.vertFacetStart[v]!]!]!;
    const q = sub(apply(rig.straight.get(id)!, [mesh.paper[v * 2]!, mesh.paper[v * 2 + 1]!]), o);
    x[v] = dot(q, e);
    y[v] = dot(q, f);
    half[v] = rig.front.has(id) ? 1 : -1;
    past[0][v] = rig.from.past.get(id)!;
    past[1][v] = rig.to.past.get(id)!;
  }
  return (u, out) => {
    const opening = u <= BOOK_OPEN_END;
    // Half the angle between the halves.
    const w =
      (Math.PI / 2) *
      smootherstep(Math.min(1, opening ? u / BOOK_OPEN_END : (1 - u) / (1 - BOOK_CLOSE_START)));
    const cw = Math.cos(w);
    const sw = Math.sin(w);
    const { corners } = opening ? rig.from : rig.to;
    const beyond = past[opening ? 0 : 1];
    for (let v = 0; v < nV; v++) {
      // Along the edge, across it in the plane between the halves, and up from that plane.
      let a = x[v]!;
      let b = y[v]! * cw;
      const c = half[v]! * y[v]! * sw;
      // The two images of a corner's line lie as far above the plane between the halves as below
      // it, so the plane through them stands upright on that one.
      for (let k = beyond[v]! - 1; k >= 0; k--) {
        const { at, c: along, s } = corners[k]!;
        const l = Math.hypot(along, s * cw);
        const n0 = -(s * cw) / l;
        const n1 = along / l;
        const t = 2 * ((a - at) * n0 + b * n1);
        a -= t * n0;
        b -= t * n1;
      }
      // The back half of the still end lies on the slab.
      const across = b * cw - c * sw;
      out[v * 3] = o[0] + e[0] * a + f[0] * across;
      out[v * 3 + 1] = o[1] + e[1] * a + f[1] * across;
      out[v * 3 + 2] = b * sw + c * cw;
    }
  };
}

/** The frames: `frames + 1` even moments. */
function bookFrames(rig: BookRig, mesh: PbdMesh, frames: number): Float32Array {
  const stride = mesh.vertexCount * 3;
  const out = new Float32Array((frames + 1) * stride);
  const pose = bookPose(rig, mesh);
  for (let k = 0; k <= frames; k++) pose(k / frames, out.subarray(k * stride, (k + 1) * stride));
  return out;
}

/** The guide's record. Every facet turns about the height of the folded edge, in either state. */
export const reverseBook: Guide<BookRig> = {
  name: 'reverseBook',
  find: findBook,
  // Rigid facets and no bends: nothing to cut.
  cuts: () => new Map(),
  frames: (rig, _phase, mesh, n) => bookFrames(rig, mesh, n),
  exact: (rig, _phase, mesh) => bookPose(rig, mesh),
  stacking(rig, { leaves, facets, hFrom, hTo }) {
    const front = leaves(rig.front);
    const back = new Set(facets.filter((id) => !front.has(id)));
    return {
      kind: 'axis',
      height: heightBetween(front, back, facets, hFrom),
      heightTo: heightBetween(front, back, facets, hTo),
      turned: bookTurned,
    };
  },
  durationMs: BOOK_MS,
  numbers: BOOK,
};
