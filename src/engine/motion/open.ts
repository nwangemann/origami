// A rigid `open` shape checked exactly, on ideal zero-thickness paper.
// Pure engine code.
//
// An `open` phase moves no solver mesh: each flap turns rigidly about its hinge and the whole
// paper may turn to stand up (`shapes.ts` finds the flaps, `pose.ts` plays them). A shape that
// opens a mouth bends its walls along straight lines, and is a set of rigid strips; one that opens
// pockets round a center (`pockets.ts`) is a ring of rigid sectors. So its shape is checked on the motion itself, sampled along the progress, with every layer at height 0, on
// rigid pieces: whole facets, or the strips the end state's `bends` cut them into:
//
// - every piece moves as an isometry (all distances between its corners kept, no mirror);
// - the paper stays joined: both sides of every crease and bend put its ends in the same place;
// - it starts where the paper was: on the flat state, or where the shape before it ended;
// - at the end each named crease and each bend is folded to its angle, valley or mountain, and
//   every other crease keeps its own;
// - no ordered pair is crossed: where two layers that move apart overlap in the flat state, the
//   upper one leaves upward the moment they part, and from then on no corner passes through another facet
//   (`passThrough`, the direct test exact motions use);
// - where layers of a shape in a chain come to lie on each other, they have one order, which agrees
//   with the way every crease between them is folded (`chainStack`).
import { OPEN_CHECK_SAMPLES, SHAPE_REACH_MAX, SNAP } from '../constants.ts';
import { METRIC_THROUGH_MARGIN, METRIC_THROUGH_STILL } from '../metricConstants.ts';
import { apply, det } from '../geom/iso.ts';
import { lineThrough, side } from '../geom/line.ts';
import { centroid, clipConvex, overlaps, splitConvex } from '../geom/poly.ts';
import { add, lerp, normalize, perp, scale, sub } from '../geom/vec.ts';
import { planePoly, rankOf, xfOf } from '../state.ts';
import type { Line, Model, Phase, Vec2 } from '../types.ts';
import { passThrough, type ThroughMesh } from './penetration.ts';
import { chainBefore, chainStack } from './chain.ts';
import { openMotion, type OpenMotion } from './shapes.ts';

const DEG = Math.PI / 180;

/** What the exact check of an `open` phase found; every field is 0 for a sound shape. */
export interface OpenCheck {
  /** Largest change of a distance between two corners of one facet, paper units. */
  isometry: number;
  /** Facets whose orientation flips (a mirror is no rigid motion). */
  mirrored: number;
  /** Largest distance between the two facets' images of a crease end, paper units. */
  joined: number;
  /** Largest distance of a crease's end angle from its target, radians. */
  angle: number;
  /** Largest distance of a corner at the start from where the last phase left it, paper units. */
  start: number;
  /** What keeps layers that meet from lying in one order (`ChainStack.faults`). */
  landing: string[];
  /** Overlapping pairs whose upper layer starts to move down through the lower. */
  wrongSide: number;
  /** Facet pairs found passing through each other between samples. */
  crossed: number;
}

/** Writes body `b`'s pose of plane point p, and its turned up direction, into pt (6 numbers). */
function poseInto(b: number, xf: Float64Array, p: Vec2, pt: Float64Array): void {
  const o = b * 12;
  pt[0] = xf[o]! * p[0] + xf[o + 1]! * p[1] + xf[o + 9]!;
  pt[1] = xf[o + 3]! * p[0] + xf[o + 4]! * p[1] + xf[o + 10]!;
  pt[2] = xf[o + 6]! * p[0] + xf[o + 7]! * p[1] + xf[o + 11]!;
  pt[3] = xf[o + 2]!;
  pt[4] = xf[o + 5]!;
  pt[5] = xf[o + 8]!;
}

/** A part of a leaf that moves as one rigid body: the whole leaf, or a strip between its bends. */
interface Piece {
  id: number;
  body: number;
  /** Plane space. */
  poly: Vec2[];
}

/** Points where two bodies must agree, with the angle the paper is folded to between them. */
interface Joint {
  a: number;
  b: number;
  /** Plane-space ends, seen from either side (the two sides lie on each other there). */
  ends: [Vec2, Vec2];
  /** Which way the two sides' fronts face in the flat state: +1 the same way, −1 opposite. */
  facing: number;
  /** Radians folded at the end, positive for a valley seen from the paper's front. */
  want: number;
  /** Plane space: the way into the second side from the joint, laid open. */
  into: Vec2;
  /** +1 where the first side's front faces up in the flat state, −1 where down. */
  front: number;
}

/** Segment ab cut where the lines cross it. */
function cutAt(a: Vec2, b: Vec2, lines: readonly Line[]): [Vec2, Vec2][] {
  const at = [0, 1];
  for (const l of lines) {
    const da = side(l, a);
    const db = side(l, b);
    if (Math.min(da, db) < -SNAP && Math.max(da, db) > SNAP) at.push(da / (da - db));
  }
  const p = at.toSorted((x, y) => x - y).map((t) => lerp(a, b, t));
  return p.slice(1).map((q, i) => [p[i]!, q]);
}

/**
 * How far the paper jumps as the phase starts: from its place in the flat state, or from where the
 * shape before it left it.
 */
function startGap(
  model: Model,
  phase: Phase,
  rig: OpenMotion,
  pieces: readonly Piece[],
  points: (piece: number) => readonly Vec2[],
): number {
  const before = phase.from.shape ? chainBefore(model, phase) : null;
  if (phase.from.shape && !before) return Infinity;
  const last = before && openMotion(before)!;
  const now = new Float64Array(rig.bodies * 12);
  const then = new Float64Array((last?.bodies ?? 0) * 12);
  rig.at(0, now);
  last?.at(1, then);
  const a = new Float64Array(6);
  const b = new Float64Array(6);
  let gap = 0;
  pieces.forEach(({ id, body }, k) => {
    for (const p of points(k)) {
      poseInto(body, now, p, a);
      if (last) poseInto(last.body.get(id)!, then, p, b);
      else b.set([p[0], p[1], 0]);
      gap = Math.max(gap, Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!));
    }
  });
  return gap;
}

/** The exact check of an `open` phase (see the file comment), or null for any other phase. */
export function checkOpenShape(model: Model, phase: Phase): OpenCheck | null {
  const rig = openMotion(phase);
  if (!rig) return null;
  const xf = new Float64Array(rig.bodies * 12);
  const { from, to } = phase;
  const leaves = from.leaves;
  const leafSet = new Set(leaves);
  const sign = new Map(leaves.map((id) => [id, det(xfOf(from, id)) > 0 ? 1 : -1]));
  const target = to.shape ?? new Map<number, number>();
  const creases = model.creases.filter((c) => leafSet.has(c.facets[0]) && leafSet.has(c.facets[1]));
  const out: OpenCheck = {
    isometry: 0,
    mirrored: 0,
    joined: 0,
    angle: 0,
    start: 0,
    landing: [],
    wrongSide: 0,
    crossed: 0,
  };
  const pt = new Float64Array(6);
  const q = new Float64Array(6);

  // The rigid pieces: each leaf cut along the bends the end state names. Any other place where the
  // motion changes body inside a piece would tear or bend the paper unannounced.
  const bends = (to.bends ?? []).map((b) => {
    const x = xfOf(from, b.facet);
    return { ...b, a: apply(x, b.a), b: apply(x, b.b) };
  });
  const linesOf = (id: number): Line[] =>
    bends.filter((b) => b.facet === id).map((b) => lineThrough(b.a, b.b));
  const pieces: Piece[] = leaves.flatMap((id) => {
    let polys: Vec2[][] = [planePoly(model.facets, from, id)];
    for (const l of linesOf(id))
      polys = polys.flatMap((p) => splitConvex(p, l).filter((r) => r.length >= 3));
    return polys.map((poly) => ({ id, poly, body: rig.bodyAt(id, centroid(poly)) }));
  });

  // Where the paper must stay joined: every crease, in the parts its two facets' bends cut it
  // into, and every bend.
  const joints: Joint[] = [];
  for (const c of creases) {
    const [f, g] = c.facets;
    const want = (target.get(c.id) ?? from.angle.get(c.id) ?? 0) * DEG;
    const a = apply(xfOf(from, f), c.a);
    const b = apply(xfOf(from, f), c.b);
    for (const ends of cutAt(a, b, [...linesOf(f), ...linesOf(g)])) {
      const m = lerp(ends[0], ends[1], 0.5);
      const facing = sign.get(f)! * sign.get(g)!;
      const into = sub(centroid(planePoly(model.facets, from, g)), m);
      const front = sign.get(f)!;
      joints.push({ a: rig.bodyAt(f, m), b: rig.bodyAt(g, m), ends, facing, want, into, front });
    }
  }
  for (const b of bends) {
    const m = lerp(b.a, b.b, 0.5);
    const n = scale(perp(normalize(sub(b.b, b.a))), METRIC_THROUGH_STILL);
    joints.push({
      a: rig.bodyAt(b.facet, add(m, n)),
      b: rig.bodyAt(b.facet, sub(m, n)),
      ends: [b.a, b.b],
      facing: 1,
      want: b.angle * DEG,
      into: scale(n, -1),
      front: sign.get(b.facet)!,
    });
  }

  // The through mesh: each piece fanned from its first corner, its corners its own vertices, and
  // one point inside each fan triangle. A corner can only ever meet another facet's corner or edge
  // when the two are mirror images (two flaps on one hinge), so the inner points catch those.
  const pts: Vec2[][] = [];
  const vertStart = new Int32Array(pieces.length + 1);
  const triStart = new Int32Array(pieces.length + 1);
  const verts: number[] = [];
  const tri: number[] = [];
  let nV = 0;
  pieces.forEach(({ id, body, poly }, f) => {
    const n = poly.length;
    const inner: Vec2[] = [];
    for (let k = 1; k < n - 1; k++) {
      const [a, b, c] = [poly[0]!, poly[k]!, poly[k + 1]!];
      inner.push([0.2 * a[0] + 0.3 * b[0] + 0.5 * c[0], 0.2 * a[1] + 0.3 * b[1] + 0.5 * c[1]]);
    }
    if (inner.some((p) => rig.bodyAt(id, p) !== body)) out.isometry = Infinity;
    pts.push([...poly, ...inner]);
    vertStart[f] = verts.length;
    triStart[f] = tri.length / 3;
    for (let k = 0; k < n + inner.length; k++) verts.push(nV + k);
    for (let k = 1; k < n - 1; k++) tri.push(nV, nV + k, nV + k + 1);
    nV += n + inner.length;
  });
  vertStart[pieces.length] = verts.length;
  triStart[pieces.length] = tri.length / 3;
  const thru: ThroughMesh = {
    facets: pieces.length,
    vertStart,
    verts: Int32Array.from(verts),
    triStart,
    tri: Int32Array.from(tri),
  };
  const poseAll = (e: number, x: Float64Array): void => {
    rig.at(e, xf);
    let v = 0;
    pieces.forEach(({ body }, f) => {
      for (const p of pts[f]!) {
        poseInto(body, xf, p, pt);
        x[v * 3] = pt[0]!;
        x[v * 3 + 1] = pt[1]!;
        x[v * 3 + 2] = pt[2]!;
        v++;
      }
    });
  };

  // Pairs of layers on different bodies that overlap in the flat state, until they part.
  let closed: { f: number; g: number; at: Vec2; on: Vec2; above: number }[] = [];
  const lands = rig.lands ? chainStack(model, phase) : null;
  // A shape in a chain starts from layers that meet in space, not from the flat stack.
  if (lands) {
    out.landing = lands.faults;
    for (const c of lands.start) {
      const [f, g] = [rig.body.get(c.f)!, rig.body.get(c.g)!];
      closed.push({ f, g, at: c.onF, on: c.onG, above: c.above });
    }
  }
  const flat = lands ? [] : pieces;
  for (let i = 0; i < flat.length; i++) {
    for (let j = i + 1; j < flat.length; j++) {
      const f = pieces[i]!;
      const g = pieces[j]!;
      if (f.id === g.id || f.body === g.body || !overlaps(f.poly, g.poly)) continue;
      const above = rankOf(from, f.id) > rankOf(from, g.id) ? 1 : -1;
      const at = centroid(clipConvex(f.poly, g.poly));
      closed.push({ f: f.body, g: g.body, at, on: at, above });
    }
  }

  let prev = new Float64Array(nV * 3);
  let cur = new Float64Array(nV * 3);
  poseAll(0, prev);
  out.start = startGap(model, phase, rig, pieces, (f) => pts[f]!);
  for (let k = 1; k <= OPEN_CHECK_SAMPLES; k++) {
    const e = k / OPEN_CHECK_SAMPLES;
    poseAll(e, cur);
    // Isometry and orientation, piece by piece.
    let v = 0;
    pieces.forEach(({ body }, f) => {
      const poly = pts[f]!;
      const n = poly.length;
      for (let i = 0; i < n; i++) {
        for (let j = i + 1; j < n; j++) {
          const d2 = Math.hypot(poly[j]![0] - poly[i]![0], poly[j]![1] - poly[i]![1]);
          const a = (v + i) * 3;
          const b = (v + j) * 3;
          const d3 = Math.hypot(
            cur[b]! - cur[a]!,
            cur[b + 1]! - cur[a + 1]!,
            cur[b + 2]! - cur[a + 2]!,
          );
          out.isometry = Math.max(out.isometry, Math.abs(d3 - d2));
        }
      }
      // The posed corners turn the same way round as the plane's, seen along the posed up.
      poseInto(body, xf, poly[0]!, q);
      const a = v * 3;
      const b = (v + 1) * 3;
      const c = (v + 2) * 3;
      const ux = cur[b]! - cur[a]!;
      const uy = cur[b + 1]! - cur[a + 1]!;
      const uz = cur[b + 2]! - cur[a + 2]!;
      const wx = cur[c]! - cur[a]!;
      const wy = cur[c + 1]! - cur[a + 1]!;
      const wz = cur[c + 2]! - cur[a + 2]!;
      const turnSense =
        (uy * wz - uz * wy) * q[3]! + (uz * wx - ux * wz) * q[4]! + (ux * wy - uy * wx) * q[5]!;
      const planeSense =
        (poly[1]![0] - poly[0]![0]) * (poly[2]![1] - poly[0]![1]) -
        (poly[1]![1] - poly[0]![1]) * (poly[2]![0] - poly[0]![0]);
      if (Math.sign(turnSense) !== Math.sign(planeSense)) out.mirrored++;
      v += n;
    });
    // The paper stays joined along every crease and bend.
    for (const x of joints) {
      for (const p of x.ends) {
        poseInto(x.a, xf, p, pt);
        poseInto(x.b, xf, p, q);
        out.joined = Math.max(
          out.joined,
          Math.hypot(pt[0]! - q[0]!, pt[1]! - q[1]!, pt[2]! - q[2]!),
        );
      }
    }
    // Order where layers part: the first time two overlapping layers come apart, the upper one
    // must leave upward (along the lower's turned up direction) and the lower downward.
    closed = closed.filter(({ f, g, at, on, above }) => {
      poseInto(f, xf, at, pt);
      poseInto(g, xf, on, q);
      const dx = pt[0]! - q[0]!;
      const dy = pt[1]! - q[1]!;
      const dz = pt[2]! - q[2]!;
      if (Math.hypot(dx, dy, dz) <= METRIC_THROUGH_STILL) return true;
      if (above * (dx * q[3]! + dy * q[4]! + dz * q[5]!) < -METRIC_THROUGH_STILL) out.wrongSide++;
      return false;
    });
    // Passing through, between this sample and the last (none can start from coincident layers:
    // the first step is the order check above).
    if (k > 1) {
      out.crossed += passThrough(
        thru,
        prev,
        cur,
        METRIC_THROUGH_MARGIN,
        METRIC_THROUGH_STILL,
      ).length;
    }
    [prev, cur] = [cur, prev];
  }

  // End angles: the angle between the two sides' front normals is how far the paper is folded.
  rig.at(1, xf);
  for (const x of joints) {
    poseInto(x.a, xf, x.ends[0], pt);
    poseInto(x.b, xf, x.ends[0], q);
    const dot = x.facing * (pt[3]! * q[3]! + pt[4]! * q[4]! + pt[5]! * q[5]!);
    const folded = Math.acos(Math.max(-1, Math.min(1, dot)));
    // Which way: the second side runs from the joint toward the first one's front in a valley.
    const o = x.b * 12;
    const rise =
      x.front *
      (pt[3]! * (xf[o]! * x.into[0] + xf[o + 1]! * x.into[1]) +
        pt[4]! * (xf[o + 3]! * x.into[0] + xf[o + 4]! * x.into[1]) +
        pt[5]! * (xf[o + 6]! * x.into[0] + xf[o + 7]! * x.into[1]));
    // Open flat or folded shut, the angle alone says nothing of the way.
    const way = Math.min(folded, Math.PI - folded) > SHAPE_REACH_MAX ? Math.sign(rise) : 0;
    const off = way === 0 ? Math.abs(folded - Math.abs(x.want)) : Math.abs(way * folded - x.want);
    out.angle = Math.max(out.angle, off);
  }
  return out;
}
