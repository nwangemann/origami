// Easing curves.

/** Smootherstep `t³(t(6t − 15) + 10)` on [0, 1]: zero velocity and acceleration at both ends. */
export function smootherstep(t: number): number {
  const x = t <= 0 ? 0 : t >= 1 ? 1 : t;
  return x * x * x * (x * (6 * x - 15) + 10);
}

/** Hermite smoothstep of `x` between `a` and `b` (a < b). */
export function smoothstep(a: number, b: number, x: number): number {
  if (x <= a) return 0;
  if (x >= b) return 1;
  const t = (x - a) / (b - a);
  return t * t * (3 - 2 * t);
}
