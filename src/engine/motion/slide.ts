// The guided tuck of several layers: a flap folds over its line, bowed, and its tip slides into a
// pocket. Pure engine code.
//
// The flap is a stack of layers that turn as one; the pocket is whatever covers the flap's tip
// where it lands: a hem, a band, a turned corner. A stiff flap would come down through the cover.
// So the flap is cut into strips along its line and bows, as a strip of card does when its end is
// pushed toward the crease:
//
// - It turns over the line, each strip further than the last, until its tip lies flat on the
//   paper just short of the pocket's mouth.
// - The bow then flattens. The tip, flat ahead of it, slides straight into the pocket, and
//   at the end the line is the only crease.
//
// Every strip is rigid and turns about lines level with the crease, so no length changes. The
// pocket's cover only makes room by the thickness of what comes in. All layers follow one curve:
// playback stacks them across it (`SlidingFlap` in `stacking.ts`), and because the curve never
// turns by as much as a half turn between one strip and another, layers moved apart by one shared
// offset keep their order all along it.
import { SNAP } from '../constants.ts';
import { apply, invert } from '../geom/iso.ts';
import { clipConvex, overlaps } from '../geom/poly.ts';
import * as SLIDE from '../slideConstants.ts';
import { facetOf, planePoly, rankOf, xfOf } from '../state.ts';
import type { Model, Phase, Vec2 } from '../types.ts';
import { smootherstep } from './ease.ts';
import { chord, cross2 } from './flap.ts';
import type { Guide } from './guide.ts';
import type { PbdMesh } from './pbdMesh.ts';

const DEG = Math.PI / 180;
/** Tolerance on places in the plane. */
const FIT = SNAP * 10;

/** A flap ready to slide into its pocket. Plane space of `from`. */
interface SlideRig {
  moving: Set<number>;
  /** A point of the fold line, and the unit normal from the line toward the pocket. */
  line: Vec2;
  into: Vec2;
  /** The flap's reach from the line. */
  reach: number;
  /** How far the tip is from its place when it comes down. */
  gap: number;
  /** Where each strip starts, from the line on; the last entry is the reach. */
  joints: number[];
  /** Per facet, the cuts in paper space. */
  cuts: Map<number, [Vec2, Vec2][]>;
  /** The strips' turns at the last moment asked for: a frame asks twice (`turnsAt`). */
  last: { u: number; turns: Float64Array };
}

const sub = (a: Vec2, b: Vec2): Vec2 => [a[0] - b[0], a[1] - b[1]];
const dot2 = (a: Vec2, b: Vec2): number => a[0] * b[0] + a[1] * b[1];
const near = (a: Vec2, b: Vec2): boolean => Math.hypot(a[0] - b[0], a[1] - b[1]) <= FIT;

/** One side of the convex outline of sorted points, without its last point. */
function half(from: readonly Vec2[]): Vec2[] {
  const out: Vec2[] = [];
  for (const q of from) {
    while (out.length > 1 && cross2(sub(out.at(-1)!, out.at(-2)!), sub(q, out.at(-1)!)) <= 0)
      out.pop();
    out.push(q);
  }
  return out.slice(0, -1);
}

/** The convex outline of some points, counter-clockwise. */
function outline(points: readonly Vec2[]): Vec2[] {
  const p = points.toSorted((a, b) => a[0] - b[0] || a[1] - b[1]);
  return [...half(p), ...half(p.toReversed())];
}

/** Whether segment a–b has a stretch properly inside a convex counter-clockwise outline. */
function enters(poly: readonly Vec2[], a: Vec2, b: Vec2): boolean {
  let lo = 0;
  let hi = 1;
  const d = sub(b, a);
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i]!;
    const e = sub(poly[(i + 1) % poly.length]!, p);
    const n = Math.hypot(e[0], e[1]);
    // How far inside this edge's line the segment's ends lie, less the tolerance.
    const at = cross2(e, sub(a, p)) / n - FIT;
    const slope = cross2(e, d) / n;
    if (Math.abs(slope) < 1e-15) {
      if (at < 0) return false;
      continue;
    }
    const t = -at / slope;
    if (slope > 0) lo = Math.max(lo, t);
    else hi = Math.min(hi, t);
  }
  return (hi - lo) * Math.hypot(d[0], d[1]) > FIT;
}

/**
 * The rig of a tuck on its view's facets, or null when the flap cannot slide straight into its
 * place: something lies on it, the pocket is so deep that the flap would bow too far, or the way
 * in crosses a closed side of the pocket or paper that lies higher.
 */
function findSlide(model: Model, phase: Phase): SlideRig | null {
  const { op, from, to } = phase;
  if (op.kind !== 'tuck' || op.mv !== 'valley') return null;
  const start = new Map(from.leaves.map((id) => [id, planePoly(model.facets, from, id)]));
  const end = new Map(from.leaves.map((id) => [id, planePoly(model.facets, to, id)]));
  // Each corner of a facet, where it starts and where it lands.
  const corners = (id: number): [Vec2, Vec2][] =>
    facetOf(model.facets, id).poly.map((p) => [apply(xfOf(from, id), p), apply(xfOf(to, id), p)]);
  const moving = new Set(from.leaves.filter((id) => corners(id).some(([p, q]) => !near(p, q))));
  const still = from.leaves.filter((id) => !moving.has(id));
  if (moving.size === 0 || still.length === 0) return null;
  const line = op.line.p;
  const length = Math.hypot(op.line.d[0], op.line.d[1]);
  const along: Vec2 = [op.line.d[0] / length, op.line.d[1] / length];
  let into: Vec2 = [-along[1], along[0]];
  const far = (p: Vec2): number => dot2(sub(p, line), into);
  if ([...moving].some((id) => start.get(id)!.some((p) => far(p) > FIT)))
    into = [-into[0], -into[1]];

  // The whole flap turns over the line, and no paper that stays lies on it.
  for (const id of moving) {
    for (const [p, q] of corners(id)) {
      const w = far(p);
      if (w > FIT || !near([p[0] - 2 * w * into[0], p[1] - 2 * w * into[1]], q)) return null;
    }
    for (const s of still)
      if (rankOf(from, s) > rankOf(from, id) && overlaps(start.get(s)!, start.get(id)!))
        return null;
  }
  const reach = Math.max(...[...moving].flatMap((id) => end.get(id)!.map(far)));

  // The pocket: what lies over the flap where it lands, and how much of the tip goes under it.
  const moved = [...moving].map((id) => rankOf(to, id));
  const [lowest, highest] = [Math.min(...moved), Math.max(...moved)];
  let mouth = reach;
  for (const s of still) {
    const r = rankOf(to, s);
    if (r < lowest) continue;
    for (const id of moving) {
      const under = clipConvex(end.get(s)!, end.get(id)!);
      if (under.length < 3 || !overlaps(end.get(s)!, end.get(id)!)) continue;
      // Paper between the flap's own layers is no cover.
      if (r < highest) return null;
      mouth = Math.min(mouth, ...under.map(far));
    }
  }
  if (mouth >= reach - FIT) return null;
  const gap = reach - mouth + SLIDE.SLIDE_SHORT;

  // The tip slides in along `into`: the way it goes must be open.
  const tip: Vec2[] = [];
  const beyond = outline(
    [mouth, reach + 1].flatMap((w) =>
      [-2, 2].map((s): Vec2 => [
        line[0] + into[0] * w + along[0] * s,
        line[1] + into[1] * w + along[1] * s,
      ]),
    ),
  );
  for (const id of moving) tip.push(...clipConvex(end.get(id)!, beyond));
  const way = outline(tip.flatMap((p) => [p, [p[0] - into[0] * gap, p[1] - into[1] * gap]]));
  for (const c of model.creases) {
    const [f, g] = c.facets;
    if (moving.has(f) || moving.has(g)) continue;
    const [p, q] = [rankOf(to, f), rankOf(to, g)];
    if (Math.min(p, q) > highest || Math.max(p, q) < lowest) continue;
    const xf = xfOf(to, f);
    if (enters(way, apply(xf, c.a), apply(xf, c.b))) return null;
  }

  const n = Math.max(2, Math.round(reach / SLIDE.SLIDE_STRIP));
  const joints = Array.from({ length: n + 1 }, (_, k) => (reach * k) / n);
  const last = { u: Number.NaN, turns: new Float64Array(n) };
  const rig: SlideRig = { moving, line, into, reach, gap, joints, cuts: new Map(), last };
  if (bowOf(rig, gap).lean >= SLIDE.SLIDE_BOW_MAX_DEG * DEG - SNAP) return null;
  for (const id of moving) {
    const back = invert(xfOf(from, id));
    const segs = joints.slice(1, -1).flatMap((w): [Vec2, Vec2][] => {
      const seg = chord(start.get(id)!, [line[0] - into[0] * w, line[1] - into[1] * w], along);
      return seg ? [[apply(back, seg[0]), apply(back, seg[1])]] : [];
    });
    if (segs.length > 0) rig.cuts.set(id, segs);
  }
  return rig;
}

/** The bow that leaves the flap's tip `gap` short of its place. */
interface Bow {
  /** How far from flat it leans back at the line, radians. */
  lean: number;
  /** Per strip, how far from flat it leans, radians: 0 where it lies flat. */
  strips: Float64Array;
}

/** The root of an f that falls from above 0 to below it over [lo, hi], or the nearer end. */
function fallsAt(f: (x: number) => number, lo: number, hi: number, steps: number): number {
  if (f(lo) <= 0) return lo;
  if (f(hi) >= 0) return hi;
  for (let k = 0; k < steps; k++) {
    const mid = (lo + hi) / 2;
    if (f(mid) > 0) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

/**
 * The bow for a gap. Its slope is that of a strip free to turn at the line and held flat where
 * it lies down, cos(k·x) − cos(k): the wave number k brings its foot to the height of its start,
 * the lean at the line brings the tip to its gap.
 */
function bowOf({ reach, gap: first, joints }: SlideRig, gap: number): Bow {
  const n = joints.length - 1;
  const strips = new Float64Array(n);
  if (gap <= 0) return { lean: 0, strips };
  const bent = reach - SLIDE.SLIDE_FLAT - (first - gap);
  const middle = (k: number): number => (joints[k]! + joints[k + 1]!) / 2 / bent;
  const width = reach / n;
  const shape = (lean: number, wave: number): void => {
    const c = Math.cos(wave);
    for (let k = 0; k < n; k++) {
      const x = middle(k);
      strips[k] = x >= 1 ? 0 : (lean * (Math.cos(wave * x) - c)) / (1 - c);
    }
  };
  const sum = (f: (x: number) => number): number => {
    let s = 0;
    for (const a of strips) s += f(a);
    return s * width;
  };
  const shaped = (lean: number): void => {
    const wave = fallsAt(
      (k) => {
        shape(lean, k);
        return sum(Math.sin);
      },
      SLIDE.SLIDE_WAVE_MIN,
      SLIDE.SLIDE_WAVE_MAX,
      SLIDE.SLIDE_WAVE_STEPS,
    );
    shape(lean, wave);
  };
  const lean = fallsAt(
    (a) => {
      if (a > 0) shaped(a);
      else strips.fill(0);
      return sum(Math.cos) - (reach - gap);
    },
    0,
    SLIDE.SLIDE_BOW_MAX_DEG * DEG,
    SLIDE.SLIDE_BOW_STEPS,
  );
  shaped(lean);
  return { lean, strips };
}

/** Per strip, how far it has turned about the line at u (0..1), radians: 0 at first, π at the end. */
function turnsAt(rig: SlideRig, u: number): Float64Array {
  const { last } = rig;
  if (last.u === u) return last.turns;
  const x = Math.max(0, (u - SLIDE.SLIDE_START) / (1 - SLIDE.SLIDE_START));
  // The bow's lean goes with the root of the gap, so it flattens evenly.
  const left = 1 - x * x * (2 - x);
  const down = smootherstep(Math.min(1, u / SLIDE.SLIDE_DOWN_END));
  const { strips } = bowOf(rig, rig.gap * left * left);
  for (let k = 0; k < strips.length; k++) last.turns[k] = down * (Math.PI - strips[k]!);
  last.u = u;
  return last.turns;
}

/** Halfway between the least and the most turned strip at u, radians: what the layers lean by. */
function meanTurn(rig: SlideRig, u: number): number {
  const turns = turnsAt(rig, u);
  return (Math.min(...turns) + Math.max(...turns)) / 2;
}

/**
 * The tuck on the phase's coarse mesh: writes the pose at u (0..1) into its second argument
 * (vertexCount × 3, plane space, ideal paper).
 */
function slidePose(
  rig: SlideRig,
  phase: Phase,
  mesh: PbdMesh,
): (u: number, out: Float64Array | Float32Array) => void {
  const { joints, line, into, moving } = rig;
  const n = joints.length - 1;
  const place = Array.from({ length: mesh.vertexCount }, (_, v) => {
    const ids: number[] = [];
    for (let k = mesh.vertFacetStart[v]!; k < mesh.vertFacetStart[v + 1]!; k++)
      ids.push(mesh.facets[mesh.vertFacets[k]!]!);
    const p = apply(xfOf(phase.from, ids[0]!), [mesh.paper[v * 2]!, mesh.paper[v * 2 + 1]!]);
    const w = -dot2(sub(p, line), into);
    const strip = Math.min(n - 1, Math.max(0, joints.filter((j) => j < w - SNAP).length - 1));
    return { p, w, strip, flap: ids.some((id) => moving.has(id)) };
  });
  const y = new Float64Array(n + 1);
  const z = new Float64Array(n + 1);
  return (u, out) => {
    const turns = turnsAt(rig, u);
    for (let k = 0; k < n; k++) {
      const w = joints[k + 1]! - joints[k]!;
      y[k + 1] = y[k]! + w * Math.cos(turns[k]!);
      z[k + 1] = z[k]! + w * Math.sin(turns[k]!);
    }
    place.forEach(({ p, w, strip, flap }, v) => {
      out[v * 3] = p[0];
      out[v * 3 + 1] = p[1];
      out[v * 3 + 2] = 0;
      if (!flap) return;
      const d = w - joints[strip]!;
      const off = w - (y[strip]! + d * Math.cos(turns[strip]!));
      out[v * 3] = p[0] + into[0] * off;
      out[v * 3 + 1] = p[1] + into[1] * off;
      out[v * 3 + 2] = z[strip]! + d * Math.sin(turns[strip]!);
    });
  };
}

/** The tuck's frames: `frames + 1` even moments of paper with no thickness. */
function slideFrames(rig: SlideRig, phase: Phase, mesh: PbdMesh, frames: number): Float32Array {
  const stride = mesh.vertexCount * 3;
  const out = new Float32Array((frames + 1) * stride);
  const pose = slidePose(rig, phase, mesh);
  for (let k = 0; k <= frames; k++) pose(k / frames, out.subarray(k * stride, (k + 1) * stride));
  return out;
}

/** The guide's record. What stays keeps its order straight up; the flap's layers lean with it. */
export const slideTuck: Guide<SlideRig> = {
  name: 'slideTuck',
  find: findSlide,
  cuts: (rig) => rig.cuts,
  count: SLIDE.SLIDE_FRAMES,
  frames: slideFrames,
  exact: slidePose,
  stacking(rig, { leaves, facets, hFrom, hTo }) {
    const moving = leaves(rig.moving);
    const slots = Uint8Array.from(facets, (id) => (moving.has(id) ? 1 : 0));
    let top = -Infinity;
    let bottom = Infinity;
    slots.forEach((mine, i) => {
      if (mine === 0) return;
      top = Math.max(top, hFrom[i]!);
      bottom = Math.min(bottom, hTo[i]!);
    });
    const height = (top + bottom) / 2;
    const away: Vec2 = [-rig.into[0], -rig.into[1]];
    return {
      kind: 'upright',
      tips: null,
      flap: { slots, height, away, turn: (u) => meanTurn(rig, u) },
    };
  },
  durationMs: SLIDE.SLIDE_MS,
  numbers: SLIDE,
};
