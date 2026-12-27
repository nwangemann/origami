// The guided tuck: a single layer folds over its line and slides into a pocket, exactly
// isometric at every moment. Pure engine code.
//
// The pocket is two facets, a cover and a floor, joined along a crease (the pocket's closed side)
// and each hinged on the paper that stays along one common line; the two lines meet at the
// pocket's corner Q, and the rest of its outline is raw edge. The guide has two parts:
//
// - The pocket opens as a cone from Q. The floor lies flat but for a strip beside the closed side,
//   which curls up on a fan of rays and brings that side in and up; the cover, whose sector at Q is
//   as wide as the floor's, spans the shorter way back to the hinge line and so bulges up.
// - The flap rolls over: strips parallel to its line, each turned a little against the last. It
//   curls into a loop that starts on the line and comes back down to it heading into the pocket
//   (the loop lies wholly on the line's other side), and beyond the loop it is flat on the floor.
//   As the loop shrinks to nothing the tip slides in, and at the end the line is the only crease.
//
// The part of the flap that is in the pocket lies short of its final place by the loop's length,
// so it keeps clear of the curled strip as long as the strip is narrower than that: the strip
// narrows with the loop, and the cover comes down as the flap seats.
import {
  SNAP,
  SOFT_TUCK_COVER_RAYS,
  SOFT_TUCK_CURL_DEG,
  SOFT_TUCK_CURL_MAX_DEG,
  SOFT_TUCK_CURL_ROOM,
  SOFT_TUCK_CUT_FIRST,
  SOFT_TUCK_CUT_GROWTH,
  SOFT_TUCK_CUT_MAX,
  SOFT_TUCK_FLOOR_RAYS,
  SOFT_TUCK_FRAMES,
  SOFT_TUCK_LOOP_END,
  SOFT_TUCK_LEAD_STEPS,
  SOFT_TUCK_LOOP_LEAD_MAX,
  SOFT_TUCK_LOOP_SPLIT,
  SOFT_TUCK_MS,
  SOFT_TUCK_OPEN_END,
  SOFT_TUCK_SEAT,
  SOFT_TUCK_SLIDE_DECAY,
  SOFT_TUCK_SLIDE_START,
  TH,
} from '../constants.ts';
import { apply, invert } from '../geom/iso.ts';
import { overlaps } from '../geom/poly.ts';
import { computeLevels, planePoly, rankOf, xfOf } from '../state.ts';
import type { Crease, Model, Phase, Vec2 } from '../types.ts';
import { smootherstep, smoothstep } from './ease.ts';
import { cross2, rot, type V3 } from './flap.ts';
import type { Guide } from './guide.ts';
import type { PbdMesh } from './pbdMesh.ts';

const DEG = Math.PI / 180;

/** A guided tuck, ready to move. Plane space of `from`. */
interface TuckRig {
  kind: 'tuck';
  /** The facets that roll into the pocket. */
  moving: Set<number>;
  cover: number;
  floor: number;
  /** The pocket's corner. */
  q: Vec2;
  /** Unit, from the corner along the hinge line and along the closed side, and the angle between. */
  hinge: Vec2;
  side: Vec2;
  sector: number;
  /** A point of the fold line, and the unit normal from the line into the pocket. */
  line: Vec2;
  into: Vec2;
  /** The flap's reach from the line. */
  reach: number;
  /** How much higher the flap lies in the pocket than where it starts, paper units. */
  rise: number;
  /** Distances from the line at which the flap is cut. */
  joints: number[];
  /** The fans' rays, as angles from the hinge line, ascending. */
  floorRays: number[];
  coverRays: number[];
  /** The curled strip's widest angle at the corner, radians. */
  curl: number;
  /** Per facet, the cuts in paper space. */
  cuts: Map<number, [Vec2, Vec2][]>;
}

const sub = (a: Vec2, b: Vec2): Vec2 => [a[0] - b[0], a[1] - b[1]];
const dot2 = (a: Vec2, b: Vec2): number => a[0] * b[0] + a[1] * b[1];
const unit = (a: Vec2): Vec2 => {
  const n = Math.hypot(a[0], a[1]);
  return [a[0] / n, a[1] / n];
};
const turn2 = (a: Vec2, th: number): Vec2 => [
  a[0] * Math.cos(th) - a[1] * Math.sin(th),
  a[0] * Math.sin(th) + a[1] * Math.cos(th),
];
const otherSide = (c: Crease, id: number): number => c.facets[c.facets[0] === id ? 1 : 0];
const count = (at: readonly number[], x: number): number => at.filter((a) => a < x - SNAP).length;
const near = (a: Vec2, b: Vec2): boolean => Math.hypot(a[0] - b[0], a[1] - b[1]) <= SNAP * 10;

/**
 * The rig of a tuck on its view's facets, or null when its flap or pocket is not the kind the
 * guide moves (see the file comment); the phase is then left to the solver.
 */
function findTuck(model: Model, phase: Phase): TuckRig | null {
  const { op, from, to } = phase;
  if (op.kind !== 'tuck' || op.mv !== 'valley') return null;
  const poly = (id: number): Vec2[] => planePoly(model.facets, from, id);
  const landed = (id: number): Vec2[] => planePoly(model.facets, to, id);
  const moves = (id: number): boolean =>
    poly(id).some((p, i) => {
      const r = landed(id)[i]!;
      return !near(p, r);
    });
  const moving = new Set(from.leaves.filter(moves));
  const still = from.leaves.filter((id) => !moving.has(id));
  if (moving.size === 0) return null;

  // One layer, with nothing on top of it before it folds.
  for (const m of moving)
    for (const id of from.leaves)
      if (id !== m && rankOf(from, id) >= rankOf(from, m) && overlaps(poly(id), poly(m)))
        return null;

  // The cover: the one layer over the flap's place in the pocket.
  const over = still.filter((id) =>
    [...moving].some((m) => rankOf(to, id) > rankOf(to, m) && overlaps(poly(id), landed(m))),
  );
  if (over.length !== 1) return null;
  const cover = over[0]!;
  const creasesOf = (id: number): Crease[] => model.creases.filter((c) => c.facets.includes(id));
  const ends = (c: Crease, id: number): [Vec2, Vec2] => {
    const xf = xfOf(from, id);
    return [apply(xf, c.a), apply(xf, c.b)];
  };
  const mine = creasesOf(cover);
  if (mine.length !== 2) return null;
  for (const closed of mine) {
    const floor = otherSide(closed, cover);
    const theirs = creasesOf(floor);
    if (moving.has(floor) || theirs.length !== 2) continue;
    if ([...moving].some((m) => rankOf(to, floor) >= rankOf(to, m))) continue;
    const hingeUp = mine.find((c) => c !== closed)!;
    const hingeDown = theirs.find((c) => c !== closed)!;
    const [a, b] = ends(closed, cover);
    const [c, d] = ends(hingeUp, cover);
    const down = ends(hingeDown, floor);
    // Both hinge on one line, over paper that stays.
    if (![c, d].every((p) => down.some((r) => near(p, r)))) continue;
    if (moving.has(otherSide(hingeUp, cover)) || moving.has(otherSide(hingeDown, floor))) continue;
    const q = [a, b].find((p) => near(p, c) || near(p, d));
    if (!q) continue;
    const hinge = unit(sub(near(q, c) ? d : c, q));
    const side = unit(sub(near(q, a) ? b : a, q));
    const sector = Math.acos(Math.max(-1, Math.min(1, dot2(hinge, side))));

    // The line, and the pocket on its far side.
    const line = op.line.p;
    const along = unit(op.line.d);
    let into: Vec2 = [-along[1], along[0]];
    const far = [...moving].flatMap(landed).map((p) => dot2(sub(p, line), into));
    if (Math.min(...far) < -Math.max(...far)) into = [-into[0], -into[1]];
    const reach = Math.max(...far.map(Math.abs));
    for (const id of [cover, floor])
      if (poly(id).some((p) => dot2(sub(p, line), into) < -SNAP * 10)) return null;

    const [m] = moving;
    const level = (s: Phase['from']): number => computeLevels(model, s).get(m!) ?? 0;
    const rise = (level(to) - level(from)) * TH;
    const turnOf = Math.sign(cross2(hinge, side)) || 1;
    // How far the flap draws away from the closed side per unit of loop.
    const clear = Math.abs(cross2(side, into));
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const curl = Math.min(
      SOFT_TUCK_CURL_MAX_DEG * DEG,
      (SOFT_TUCK_CURL_ROOM * reach * clear) / length,
      sector / 2,
    );
    if (curl < DEG) return null;

    const joints = [0];
    for (let w = 0, step = SOFT_TUCK_CUT_FIRST; w + step < reach - step / 2;) {
      w += step;
      joints.push(w);
      step = Math.min(step * SOFT_TUCK_CUT_GROWTH, SOFT_TUCK_CUT_MAX);
    }
    const floorRays: number[] = [];
    for (let k = SOFT_TUCK_FLOOR_RAYS; k >= 1; k--)
      floorRays.push(sector - curl * (k / (SOFT_TUCK_FLOOR_RAYS + 0.5)) ** 2);
    const coverRays: number[] = [];
    for (let k = 0; k < SOFT_TUCK_COVER_RAYS; k++)
      coverRays.push((sector * (k + 0.5)) / SOFT_TUCK_COVER_RAYS);

    const cuts = new Map<number, [Vec2, Vec2][]>();
    const cut = (id: number, p: Vec2, dir: Vec2): void => {
      const seg = chord(poly(id), p, dir);
      if (!seg) return;
      const back = invert(xfOf(from, id));
      if (!cuts.has(id)) cuts.set(id, []);
      cuts.get(id)!.push([apply(back, seg[0]), apply(back, seg[1])]);
    };
    for (const id of moving)
      for (const w of joints.slice(1))
        cut(id, [line[0] - into[0] * w, line[1] - into[1] * w], along);
    for (const th of floorRays) cut(floor, q, turn2(hinge, turnOf * th));
    for (const th of coverRays) cut(cover, q, turn2(hinge, turnOf * th));
    return {
      kind: 'tuck',
      moving,
      cover,
      floor,
      q,
      hinge,
      side,
      sector,
      line,
      into,
      reach,
      rise,
      joints,
      floorRays,
      coverRays,
      curl,
      cuts,
    };
  }
  return null;
}

/** The part of the line through p along d inside convex poly `q`, or null when shorter than SNAP. */
function chord(q: readonly Vec2[], p: Vec2, d: Vec2): [Vec2, Vec2] | null {
  const at: number[] = [];
  for (let i = 0; i < q.length; i++) {
    const a = q[i]!;
    const e = sub(q[(i + 1) % q.length]!, a);
    const den = cross2(d, e);
    if (Math.abs(den) < 1e-12) continue;
    const w = sub(a, p);
    const u = cross2(w, d) / den;
    if (u >= -SNAP && u <= 1 + SNAP) at.push(cross2(w, e) / den);
  }
  if (at.length < 2) return null;
  const lo = Math.min(...at);
  const hi = Math.max(...at);
  if (hi - lo <= SNAP) return null;
  return [
    [p[0] + d[0] * lo, p[1] + d[1] * lo],
    [p[0] + d[0] * hi, p[1] + d[1] * hi],
  ];
}

// --- The flap's roll ---------------------------------------------------------------------------

/** Share of a lobe's turning done by x (0..1), at rest at both ends. */
const lobe = (x: number): number => {
  const u = Math.min(1, Math.max(0, x));
  return u - Math.sin(2 * Math.PI * u) / (2 * Math.PI);
};

/** How a loop turns: flat for `lead` of its length, then over by π + `over`, then back by `over`. */
interface Loop {
  length: number;
  lead: number;
  over: number;
}

/** The loop's heading at s (0..1 along it), from 0 to π: it leaves the line flat and ends flat. */
const heading = (s: number, { lead, over }: Loop): number =>
  (Math.PI + over) * lobe((s - lead) / (SOFT_TUCK_LOOP_SPLIT - lead)) -
  over * lobe((s - SOFT_TUCK_LOOP_SPLIT) / (1 - SOFT_TUCK_LOOP_SPLIT));

/**
 * The loop's length at u, paper units: the flap's whole reach until it slides in, then shrinking
 * by a nearly even share of itself at a time, so the paper never turns faster in a small loop
 * than in a large one, to nothing. (Playback brings the clock itself to rest at the end.)
 */
function loopAt(rig: TuckRig, u: number): number {
  const x = Math.max(0, (u - SOFT_TUCK_SLIDE_START) / (1 - SOFT_TUCK_SLIDE_START));
  const k = SOFT_TUCK_SLIDE_DECAY;
  return (rig.reach * Math.expm1(k * (1 - x * x * (2 - x)))) / Math.expm1(k);
}

/**
 * How far the flap has risen from its start level to its level in the pocket at u, 0 to 1. The
 * paper at the line stays at its start level, under the pocket's raw edge, while the loop holds
 * the rest at its level in the pocket; it rises only as the loop vanishes.
 */
const seatedAt = (rig: TuckRig, u: number): number =>
  1 - smoothstep(SOFT_TUCK_SEAT / 2, SOFT_TUCK_SEAT, loopAt(rig, u));

/** The flap's section: per joint, its place (away from the line, up) and its strip's heading. */
interface Section {
  y: Float64Array;
  z: Float64Array;
  h: Float64Array;
}

/** The section with a loop, bent by the share `bend` of its turning. */
function sectionOf(rig: TuckRig, loop: Loop, bend: number): Section {
  const { joints } = rig;
  const n = joints.length;
  const out = { y: new Float64Array(n), z: new Float64Array(n), h: new Float64Array(n) };
  for (let j = 0; j < n; j++) {
    // Each joint takes the turning of the paper halfway to its neighbors.
    const end = j + 1 < n ? (joints[j]! + joints[j + 1]!) / 2 : Infinity;
    out.h[j] = bend * (end >= loop.length ? Math.PI : heading(end / loop.length, loop));
    if (j === 0) continue;
    const w = joints[j]! - joints[j - 1]!;
    out.y[j] = out.y[j - 1]! + w * Math.cos(out.h[j - 1]!);
    out.z[j] = out.z[j - 1]! + w * Math.sin(out.h[j - 1]!);
  }
  return out;
}

/** Bisects an f that falls from above 0 to below it over [lo, hi]; the nearer end when it does not. */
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
 * The loop of a length that comes down to height `z` above where it starts, right over the line:
 * its overshoot sets the height, its lead the place.
 */
function loopOf(rig: TuckRig, length: number, z: number): Loop {
  const n = rig.joints.length - 1;
  const past = rig.joints[n]! - length;
  const overOf = (lead: number): number =>
    fallsAt((over) => sectionOf(rig, { length, lead, over }, 1).z[n]! - z, 0, Math.PI / 2, 40);
  // The paper past the loop runs flat into the pocket, so the last joint tells where it ends.
  const lead = fallsAt(
    (x) => -(sectionOf(rig, { length, lead: x, over: overOf(x) }, 1).y[n]! + past),
    0,
    SOFT_TUCK_LOOP_LEAD_MAX,
    SOFT_TUCK_LEAD_STEPS,
  );
  return { length, lead, over: overOf(lead) };
}

// --- The pocket's cone -------------------------------------------------------------------------

type M3 = readonly [V3, V3, V3];
const IDENT: M3 = [
  [1, 0, 0],
  [0, 1, 0],
  [0, 0, 1],
];
const mulV = (m: M3, x: V3): V3 => [
  m[0][0] * x[0] + m[1][0] * x[1] + m[2][0] * x[2],
  m[0][1] * x[0] + m[1][1] * x[1] + m[2][1] * x[2],
  m[0][2] * x[0] + m[1][2] * x[1] + m[2][2] * x[2],
];
/** m followed on its right by a turn of th about k (columns are images of the axes). */
const turned = (m: M3, k: V3, th: number): M3 =>
  IDENT.map((e) => mulV(m, rot(k, th, e as V3))) as unknown as M3;
const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** A cone's regions, from the hinge line on: ray k at `rays[k]` turned by `turns[k]` (+ up). */
function cone(rig: TuckRig, rays: readonly number[], turns: readonly number[], first: M3): M3[] {
  const s = Math.sign(cross2(rig.hinge, rig.side)) || 1;
  const out: M3[] = [first];
  rays.forEach((th, k) => {
    const d = turn2(rig.hinge, s * th);
    // About the ray, up for the paper beyond it.
    out.push(turned(out[k]!, [d[0], d[1], 0], s * turns[k]!));
  });
  return out;
}

/**
 * The pocket with a strip `curl` wide (radians) beside the closed side turned up by `lift` in all:
 * the floor's and the cover's regions. The cover turns evenly over its fan by just what makes its
 * edge reach the closed side's place, on an arch over the floor.
 */
function pocketAt(rig: TuckRig, curl: number, lift: number): { floor: M3[]; cover: M3[] } {
  const { floorRays, coverRays, sector } = rig;
  const from = (th: number): number => sector - th;
  const turns = floorRays.map((th, k) => {
    if (curl <= 0) return 0;
    const hi = k > 0 ? (from(th) + from(floorRays[k - 1]!)) / 2 : Infinity;
    const lo = k + 1 < floorRays.length ? (from(th) + from(floorRays[k + 1]!)) / 2 : 0;
    return (lift * Math.max(0, Math.min(hi, curl) - lo)) / curl;
  });
  const floor = cone(rig, floorRays, turns, IDENT);
  const side: V3 = [rig.side[0], rig.side[1], 0];
  const r: V3 = [rig.hinge[0], rig.hinge[1], 0];
  const at = mulV(floor.at(-1)!, side);
  const arch = (g: number, first: M3): M3[] =>
    cone(
      rig,
      coverRays,
      coverRays.map(() => -g / coverRays.length),
      first,
    );
  const want = dot(at, r);
  let lo = 0;
  let hi = Math.PI;
  if (want - Math.cos(sector) <= 1e-15) return { floor, cover: arch(0, IDENT) };
  for (let k = 0; k < 60; k++) {
    const mid = (lo + hi) / 2;
    if (dot(mulV(arch(mid, IDENT).at(-1)!, side), r) < want) lo = mid;
    else hi = mid;
  }
  const g = (lo + hi) / 2;
  const end = mulV(arch(g, IDENT).at(-1)!, side);
  // Turn the arch about the hinge line until its edge meets the closed side.
  const u: V3 = [-r[1], r[0], 0];
  const angle = (v: V3): number => Math.atan2(v[2], dot(v, u));
  return { floor, cover: arch(g, turned(IDENT, r, wrap(angle(at) - angle(end)))) };
}

/** An angle in (−π, π]. */
const wrap = (a: number): number =>
  a - 2 * Math.PI * Math.ceil((a - Math.PI) / (2 * Math.PI) - SNAP);

/**
 * The tuck on the phase's coarse mesh: writes the pose at u (0..1) into its second argument
 * (vertexCount × 3, plane space, ideal paper). `phase` is the phase's view (`coarse.ts`). `rise`
 * is how high the loop sets the flap down: its own rise in the stack, as playback stacks the other
 * layers but leaves the paper at the line at its start level (`seatedAt`), or 0 for paper alone.
 */
function tuckPose(
  rig: TuckRig,
  phase: Phase,
  mesh: PbdMesh,
  rise = rig.rise,
): (u: number, out: Float64Array | Float32Array) => void {
  const nV = mesh.vertexCount;
  const s = Math.sign(cross2(rig.hinge, rig.side)) || 1;
  const place = Array.from({ length: nV }, (_, v) => {
    const ids: number[] = [];
    for (let k = mesh.vertFacetStart[v]!; k < mesh.vertFacetStart[v + 1]!; k++)
      ids.push(mesh.facets[mesh.vertFacets[k]!]!);
    const p = apply(xfOf(phase.from, ids[0]!), [mesh.paper[v * 2]!, mesh.paper[v * 2 + 1]!]);
    const body = ids.find((id) => rig.moving.has(id) || id === rig.cover || id === rig.floor);
    const w = -dot2(sub(p, rig.line), rig.into);
    const off = sub(p, rig.q);
    const th = s * Math.atan2(cross2(rig.hinge, off), dot2(rig.hinge, off));
    if (body === undefined) return { p, off, body: 'still' as const, region: 0, w };
    if (rig.moving.has(body))
      return { p, off, body: 'flap' as const, region: Math.max(0, count(rig.joints, w) - 1), w };
    if (body === rig.cover)
      return { p, off, body: 'cover' as const, region: count(rig.coverRays, th), w };
    return { p, off, body: 'floor' as const, region: count(rig.floorRays, th), w };
  });
  return (u, out) => {
    const open = smootherstep(Math.min(1, u / SOFT_TUCK_OPEN_END));
    const bend = smootherstep(Math.min(1, u / SOFT_TUCK_LOOP_END));
    const loop = loopAt(rig, u);
    const flap = sectionOf(rig, loopOf(rig, loop, rise * (1 - seatedAt(rig, u))), bend);
    const wide = Math.max(0, (loop - SOFT_TUCK_SEAT) / (rig.reach - SOFT_TUCK_SEAT));
    const { floor, cover } = pocketAt(
      rig,
      rig.curl * wide,
      SOFT_TUCK_CURL_DEG * DEG * open * wide * (2 - wide),
    );
    for (let v = 0; v < nV; v++) {
      const { p, off, body, region, w } = place[v]!;
      let y: V3 = [p[0], p[1], 0];
      if (body === 'flap') {
        const d = w - rig.joints[region]!;
        const far = flap.y[region]! + d * Math.cos(flap.h[region]!);
        y = [
          p[0] + rig.into[0] * (w - far),
          p[1] + rig.into[1] * (w - far),
          flap.z[region]! + d * Math.sin(flap.h[region]!),
        ];
      } else if (body !== 'still') {
        const at = mulV((body === 'cover' ? cover : floor)[region]!, [off[0], off[1], 0]);
        y = [rig.q[0] + at[0], rig.q[1] + at[1], at[2]];
      }
      out[v * 3] = y[0];
      out[v * 3 + 1] = y[1];
      out[v * 3 + 2] = y[2];
    }
  };
}

/** The tuck's frames: `frames + 1` even moments of paper with no thickness. */
function tuckFrames(rig: TuckRig, phase: Phase, mesh: PbdMesh, frames: number): Float32Array {
  const stride = mesh.vertexCount * 3;
  const out = new Float32Array((frames + 1) * stride);
  const pose = tuckPose(rig, phase, mesh, 0);
  for (let k = 0; k <= frames; k++) pose(k / frames, out.subarray(k * stride, (k + 1) * stride));
  return out;
}

/**
 * The guide's record. The layers keep their order straight up; the flap, which faces every way at
 * once in its loop, rises to its end level as a whole.
 */
export const tuckGuide: Guide<TuckRig> = {
  name: 'tuck',
  find: findTuck,
  cuts: (rig) => rig.cuts,
  count: SOFT_TUCK_FRAMES,
  frames: tuckFrames,
  exact: (rig, phase, mesh) => tuckPose(rig, phase, mesh),
  stacking(rig, { leaves, facets }) {
    const moving = leaves(rig.moving);
    const slots = Uint8Array.from(facets, (id) => (moving.has(id) ? 1 : 0));
    return { kind: 'upright', tips: null, flap: { slots, seated: (u) => seatedAt(rig, u) } };
  },
  durationMs: SOFT_TUCK_MS,
};
