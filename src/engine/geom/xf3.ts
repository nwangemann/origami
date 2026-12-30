// Rigid transforms of space, as flat arrays so per-frame code allocates nothing.
import type { Vec2 } from '../types.ts';

export type V3 = [number, number, number];

/** A rigid transform: rotation rows r[0..8], then translation r[9..11]. */
export type Xf = Float64Array;

export const xfIdentity = (out: Xf, o: number): void => {
  out.fill(0, o, o + 12);
  out[o] = 1;
  out[o + 4] = 1;
  out[o + 8] = 1;
};

/** Writes the rotation by `a` about the axis through p along unit d (right-handed) into out. */
export function xfRotation(p: Vec2, d: V3, a: number, out: Xf, o: number): void {
  const c = Math.cos(a);
  const s = Math.sin(a);
  const k = 1 - c;
  const [x, y, z] = d;
  const r = [
    c + x * x * k,
    x * y * k - z * s,
    x * z * k + y * s,
    y * x * k + z * s,
    c + y * y * k,
    y * z * k - x * s,
    z * x * k - y * s,
    z * y * k + x * s,
    c + z * z * k,
  ];
  for (let i = 0; i < 9; i++) out[o + i] = r[i]!;
  // t = p − R p (p on the slab).
  for (let i = 0; i < 3; i++)
    out[o + 9 + i] = (i < 2 ? p[i]! : 0) - (r[i * 3]! * p[0] + r[i * 3 + 1]! * p[1]);
}

/** out[o..] = a[ao..] ∘ b[bo..] (out may not alias either). */
export function xfCompose(a: Xf, ao: number, b: Xf, bo: number, out: Xf, o: number): void {
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 3; j++) {
      out[o + i * 3 + j] =
        a[ao + i * 3]! * b[bo + j]! +
        a[ao + i * 3 + 1]! * b[bo + 3 + j]! +
        a[ao + i * 3 + 2]! * b[bo + 6 + j]!;
    }
    out[o + 9 + i] =
      a[ao + i * 3]! * b[bo + 9]! +
      a[ao + i * 3 + 1]! * b[bo + 10]! +
      a[ao + i * 3 + 2]! * b[bo + 11]! +
      a[ao + 9 + i]!;
  }
}
