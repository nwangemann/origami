// The geometry of a reverse fold's flap at its foot, shared by the
// reverse-fold guides (`soft.ts`) and the tucks (`tuck.ts`, `slide.ts`), with their small vector helpers.
// Pure engine code.
//
// A flap folded along its spine has, where the spine meets the reverse fold's line (the foot P),
// one vertex per sheet with four creases: the spine on either side of P and the line in each
// half. With the rest of the model held still, the paper round P cannot move rigidly at all: both
// tip halves hinge on the same line (the still halves lie on each other), and two planes through
// one line that share the spine are the same plane. So the guides bend the paper beside the line
// instead, as a hand does.
import { SNAP } from '../constants.ts';
import { apply } from '../geom/iso.ts';
import { centroid } from '../geom/poly.ts';
import { planePoly, rankOf, xfOf } from '../state.ts';
import type { Model, Phase, Vec2 } from '../types.ts';
import { moveOf } from './classify.ts';

export type V3 = [number, number, number];

export const cross2 = (p: Vec2, q: Vec2): number => p[0] * q[1] - p[1] * q[0];
export const unit2 = (p: Vec2): Vec2 => {
  const l = Math.hypot(p[0], p[1]);
  return [p[0] / l, p[1] / l];
};
export const dot3 = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross3 = (a: V3, b: V3): V3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
/** The part of the line through p along d inside convex poly `q`, or null when shorter than SNAP. */
export function chord(q: readonly Vec2[], p: Vec2, d: Vec2): [Vec2, Vec2] | null {
  const at: number[] = [];
  for (let i = 0; i < q.length; i++) {
    const a = q[i]!;
    const b = q[(i + 1) % q.length]!;
    const e: Vec2 = [b[0] - a[0], b[1] - a[1]];
    const den = cross2(d, e);
    if (Math.abs(den) < 1e-12) continue;
    const w: Vec2 = [a[0] - p[0], a[1] - p[1]];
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
/** Rotates x about unit axis k by angle th (Rodrigues). */
export function rot(k: V3, th: number, x: V3): V3 {
  const c = Math.cos(th);
  const s = Math.sin(th);
  const kx = cross3(k, x);
  const kd = dot3(k, x) * (1 - c);
  return [
    x[0] * c + kx[0] * s + k[0] * kd,
    x[1] * c + kx[1] * s + k[1] * kd,
    x[2] * c + kx[2] * s + k[2] * kd,
  ];
}
/** True when v lies strictly inside the sector from a to b (less than a half turn). */
const between = (a: Vec2, b: Vec2, v: Vec2): boolean =>
  Math.sign(cross2(a, v)) === Math.sign(cross2(a, b)) &&
  Math.sign(cross2(v, b)) === Math.sign(cross2(a, b));
const isIdentity = (m: { a: number; b: number; c: number; d: number; tx: number; ty: number }) =>
  Math.abs(m.a - 1) +
    Math.abs(m.b) +
    Math.abs(m.c) +
    Math.abs(m.d - 1) +
    Math.abs(m.tx) +
    Math.abs(m.ty) <=
  1e-9;

/** A reverse fold's flap at its foot: the geometry the reverse-fold guides share. */
export interface FlapGeometry {
  /** The line's foot on the spine, plane space of the `from` state. */
  p: Vec2;
  /** Along the line, from P into the paper (the side whose sector with the spine holds the tip). */
  l: Vec2;
  /** Along the spine, from P to the tip. */
  s0: Vec2;
  /** The tip's sector angle at P, between the line and the spine (radians). */
  beta: number;
  moving: Set<number>;
  tipFront: Set<number>;
  tipBack: Set<number>;
  /** Facets across the line from each tip half. */
  frontStill: Set<number>;
  backStill: Set<number>;
}

/**
 * The flap of a reverse fold (either kind): the foot, the line and spine directions, and the tip
 * and still halves. Null when the phase is not a reverse fold, its spine beyond the line is not a
 * single run from the foot, or its tip does not split into two halves along the spine.
 */
export function flapGeometry(model: Model, phase: Phase): FlapGeometry | null {
  const { op, from, to } = phase;
  if (op.kind !== 'reverseFold') return null;
  const moving = new Set(from.leaves.filter((id) => !isIdentity(moveOf(from, to, id))));
  if (moving.size === 0) return null;
  const angle = (s: typeof from, id: number): number => s.angle.get(id) ?? 0;
  // The spine beyond the line: creases inside the tip whose sign flips.
  const spine = model.creases.filter(
    (c) =>
      moving.has(c.facets[0]) &&
      moving.has(c.facets[1]) &&
      angle(from, c.id) !== 0 &&
      Math.abs(angle(from, c.id) + angle(to, c.id)) <= SNAP,
  );
  if (spine.length === 0) return null;
  const onLine = (q: Vec2): boolean =>
    Math.abs(cross2(op.line.d, [q[0] - op.line.p[0], q[1] - op.line.p[1]])) <= SNAP * 10;
  // The spine may be cut into several collinear runs (by creases later steps make): one run has
  // its end on the line (the foot), and the tip end is the run end farthest from it.
  const ends: Vec2[] = [];
  let p: Vec2 | null = null;
  for (const c of spine) {
    const xf = xfOf(from, c.facets[0]);
    const a = apply(xf, c.a);
    const b = apply(xf, c.b);
    ends.push(a, b);
    for (const q of [a, b]) {
      if (!onLine(q)) continue;
      if (p && Math.hypot(q[0] - p[0], q[1] - p[1]) > SNAP * 10) return null;
      p = q;
    }
  }
  if (!p) return null;
  const foot: Vec2 = p;
  const tipEnd = ends.reduce((far, q) =>
    Math.hypot(q[0] - foot[0], q[1] - foot[1]) > Math.hypot(far[0] - foot[0], far[1] - foot[1])
      ? q
      : far,
  );
  const s0 = unit2([tipEnd[0] - p[0], tipEnd[1] - p[1]]);
  // Every run lies on the one ray from the foot.
  for (const q of ends) {
    const w: Vec2 = [q[0] - p[0], q[1] - p[1]];
    if (Math.abs(cross2(s0, w)) > SNAP * 10 || s0[0] * w[0] + s0[1] * w[1] < -SNAP * 10)
      return null;
  }

  // The halves: a rank cut with every spine crease across it and every other crease of the tip
  // on one side.
  const inner = model.creases.filter(
    (c) => moving.has(c.facets[0]) && moving.has(c.facets[1]) && angle(from, c.id) !== 0,
  );
  const ranks = [...new Set([...moving].map((id) => rankOf(from, id)))].toSorted((x, y) => y - x);
  let cut = -1;
  for (let i = 1; i < ranks.length && cut < 0; i++) {
    const thr = ranks[i - 1]!;
    const ok = inner.every((c) => {
      const above = c.facets.map((f) => rankOf(from, f) >= thr);
      return spine.includes(c) ? above[0] !== above[1] : above[0] === above[1];
    });
    if (ok) cut = thr;
  }
  if (cut < 0) return null;
  const tipFront = new Set([...moving].filter((id) => rankOf(from, id) >= cut));
  const tipBack = new Set([...moving].filter((id) => rankOf(from, id) < cut));

  // The still halves: across the line from each tip half.
  const frontStill = new Set<number>();
  const backStill = new Set<number>();
  for (const c of model.creases) {
    const [f, g] = c.facets;
    if (moving.has(f) === moving.has(g)) continue;
    const [still, tip] = moving.has(f) ? [g, f] : [f, g];
    (tipFront.has(tip) ? frontStill : backStill).add(still);
  }

  // The line from P into the paper: the side whose sector with the spine holds the tip.
  const d = unit2(op.line.d);
  const tipAt = unit2(
    ((c) => [c[0] - p[0], c[1] - p[1]] as Vec2)(
      centroid(planePoly(model.facets, from, [...moving][0]!)),
    ),
  );
  const l = between(s0, d, tipAt) ? d : ([-d[0], -d[1]] as Vec2);
  const beta = Math.acos(Math.max(-1, Math.min(1, s0[0] * l[0] + s0[1] * l[1])));
  return { p, l, s0, beta, moving, tipFront, tipBack, frontStill, backStill };
}
