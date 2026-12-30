// The bloom, solved: every crease of a finished model lets go in one motion and the paper opens
// into its sheet. `npm run bake` runs this; the page only plays what it wrote (`bloom.ts`).
//
// The creases are led back through the model's folds, last fold first, several folds at once
// (`BLOOM_OVERLAP`). At each step the paper takes the shape of least energy near the one before:
// its lengths are stiff, its creases and the flatness of its facets soft. Each step is one damped
// Gauss-Newton step on the coarse mesh, solved by a dense Cholesky factorization. The frames are
// then turned so that the paper has no spin but the one that brings it to the flat sheet's own
// place, set on the slab, and laid evenly along the way traveled.
import {
  BLOOM_CREASE,
  BLOOM_DRAG,
  BLOOM_FACET,
  BLOOM_LAYERS_GO,
  BLOOM_LENGTH,
  BLOOM_LENGTH_MANY,
  BLOOM_LIFT_SPAN,
  BLOOM_MANY,
  BLOOM_OVERLAP,
  BLOOM_OVERLAP_MANY,
  BLOOM_REST_STEPS,
  BLOOM_SLIVER,
  BLOOM_SPANS,
  BLOOM_STEP_MAX,
  BLOOM_STEPS,
  BLOOM_STILL,
  BLOOM_WINDOW,
} from '../bloomConstants.ts';
import { smootherstep } from './ease.ts';
import { dihedral, G, type PbdMesh } from './pbdMesh.ts';

type Quat = [number, number, number, number];
type Vec3 = [number, number, number];

export interface SolvedBloom {
  /** `BLOOM_SPANS + 1` poses of the coarse mesh, plane space in paper units, xyz a vertex. */
  frames: Float64Array[];
  /** Per frame, how much of the finished paper's own shape is left (`BakedBloom.layers`). */
  layers: number[];
  /** The largest crease angle left at the end, radians. */
  left: number;
  /** The largest relative change of a coarse edge's length in any frame. */
  strain: number;
}

/** Times a step is tried with more drag before it is taken as it is. */
const TRIES = 7;
/** Edges shorter than this count as this long in a strain. */
const SHORT = 0.05;

const twiceArea = (p: Float64Array, a: number, b: number, c: number): number =>
  Math.abs(
    (p[b * 2]! - p[a * 2]!) * (p[c * 2 + 1]! - p[a * 2 + 1]!) -
      (p[b * 2 + 1]! - p[a * 2 + 1]!) * (p[c * 2]! - p[a * 2]!),
  );

/**
 * Solves H y = −g in place of `y` for a dense symmetric H (`M`, overwritten); false if not positive.
 * Each row of the factor starts where the row of H does (its first entry that is not 0): what lies
 * left of it stays 0 and is passed over, which leaves every other number the same to the last bit.
 */
function cholesky(M: Float64Array, g: Float64Array, y: Float64Array): boolean {
  const n = g.length;
  const first = new Int32Array(n);
  for (let i = 0; i < n; i++) {
    const io = i * n;
    let k = 0;
    while (k < i && M[io + k] === 0) k++;
    first[i] = k;
  }
  for (let i = 0; i < n; i++) {
    const io = i * n;
    for (let j = first[i]!; j < i; j++) {
      const jo = j * n;
      let t = M[io + j]!;
      for (let k = Math.max(first[i]!, first[j]!); k < j; k++) t -= M[io + k]! * M[jo + k]!;
      M[io + j] = t / M[jo + j]!;
    }
    let s = M[io + i]!;
    for (let k = first[i]!; k < i; k++) s -= M[io + k]! ** 2;
    if (!(s > 0)) return false;
    M[io + i] = Math.sqrt(s);
  }
  for (let i = 0; i < n; i++) {
    let t = -g[i]!;
    for (let k = first[i]!; k < i; k++) t -= M[i * n + k]! * y[k]!;
    y[i] = t / M[i * n + i]!;
  }
  for (let i = n - 1; i >= 0; i--) {
    let t = y[i]!;
    for (let k = i + 1; k < n; k++) if (first[k]! <= i) t -= M[k * n + i]! * y[k]!;
    y[i] = t / M[i * n + i]!;
  }
  return true;
}

function turned(q: Quat, p: Vec3): Vec3 {
  const [x, y, z, w] = q;
  const a = 2 * (y * p[2] - z * p[1]);
  const b = 2 * (z * p[0] - x * p[2]);
  const c = 2 * (x * p[1] - y * p[0]);
  return [p[0] + w * a + y * c - z * b, p[1] + w * b + z * a - x * c, p[2] + w * c + x * b - y * a];
}

/** The part `t` of a turn, the short way round. */
function partOf(q: Quat, t: number): Quat {
  const s = q[3] < 0 ? -1 : 1;
  const half = Math.acos(Math.min(1, s * q[3])) * t;
  const l = (s * Math.sin(half)) / (Math.hypot(q[0], q[1], q[2]) || 1);
  return [q[0] * l, q[1] * l, q[2] * l, Math.cos(half)];
}

/** How much of the finished paper's own shape is left at step `k` of the solve. */
const kept = (k: number): number =>
  1 - smootherstep(Math.min(1, k / BLOOM_STEPS / BLOOM_LAYERS_GO));

/** The frames the lift is evened over at frame `f`: as many before it as after. */
const around = (f: number): number[] => {
  const r = Math.min(BLOOM_LIFT_SPAN, f, BLOOM_SPANS - f);
  return Array.from({ length: 2 * r + 1 }, (_, k) => f - r + k);
};

/** All of a model that its solve reads (`bloomInputs.ts` reads them from the model). */
export interface BloomInputs {
  mesh: PbdMesh;
  /** How many resting states the model has. */
  states: number;
  /** The finished paper at rest and the flat sheet, at the coarse vertices. */
  end: Float64Array;
  flat: Float64Array;
  /** The angles of every hinge in each state, last state first, states like the one before left out. */
  angles: Float64Array[];
}

/** Opens a finished model into its flat sheet. Nothing of `inputs` is written to. */
export function solveBloom(inputs: BloomInputs): SolvedBloom {
  const { mesh, flat } = inputs;
  const { edgeV, edgeRest, hingeV, paper } = mesh;
  const nV = mesh.vertexCount;
  const D = nV * 3;
  const nH = mesh.hingeEdge.length;
  const x = Float64Array.from(inputs.end);

  const mass = new Float64Array(nV);
  for (let i = 0; i < mesh.tri.length; i += 3) {
    const t = [mesh.tri[i]!, mesh.tri[i + 1]!, mesh.tri[i + 2]!] as const;
    for (const v of t) mass[v]! += twiceArea(paper, ...t) / 6;
  }
  const total = mass.reduce((a, b) => a + b, 0);
  const weight = Float64Array.from({ length: nH }, (_, h) => {
    const [a, b, c, d] = hingeV.subarray(h * 4, h * 4 + 4) as unknown as [
      number,
      number,
      number,
      number,
    ];
    const L = edgeRest[mesh.hingeEdge[h]!]!;
    const height = Math.min(twiceArea(paper, a, b, c), twiceArea(paper, a, b, d)) / L;
    const k = mesh.hingeIsCrease[h] ? BLOOM_CREASE : BLOOM_FACET;
    return k * L * Math.min(1, (height / BLOOM_SLIVER) ** 2);
  });

  const many = inputs.states >= BLOOM_MANY;
  const stiff = edgeRest.map((L) => (many ? BLOOM_LENGTH_MANY : BLOOM_LENGTH) / L);

  const knots = inputs.angles.map((a) => Float64Array.from(a));
  const last = knots.length - 1;
  const width = many ? BLOOM_OVERLAP_MANY : BLOOM_OVERLAP;
  // The way back starts at the angles the finished paper is drawn with, each the turn of it
  // nearest the model's own.
  for (let h = 0; h < nH; h++) {
    const o = h * 4;
    const t = dihedral(x, hingeV[o]!, hingeV[o + 1]!, hingeV[o + 2]!, hingeV[o + 3]!, false);
    if (!Number.isNaN(t))
      knots[0]![h] = t + 2 * Math.PI * Math.round((knots[0]![h]! - t) / (2 * Math.PI));
  }
  const target = Float64Array.from(knots[0]!);
  /** Leads the creases to the share `s` of the way back. */
  const lead = (s: number): void => {
    const c = s * (last + width) - width / 2;
    target.fill(0);
    let sum = 0;
    for (let i = 0; i < BLOOM_WINDOW; i++) {
      const r = ((i + 0.5) / BLOOM_WINDOW) * 2 - 1;
      const w = 0.5 + 0.5 * Math.cos(Math.PI * r);
      const p = Math.min(last, Math.max(0, c + (r * width) / 2));
      const k = Math.min(last - 1, Math.floor(p));
      sum += w;
      for (let h = 0; h < nH; h++)
        target[h]! += w * (knots[k]![h]! * (1 - p + k) + knots[k + 1]![h]! * (p - k));
    }
    for (let h = 0; h < nH; h++) target[h]! /= sum;
  };

  /** Hinge h's angle, of its turns the one nearest its target; its gradient goes to `G`. */
  const angle = (h: number, grad: boolean): number => {
    const o = h * 4;
    const t = dihedral(x, hingeV[o]!, hingeV[o + 1]!, hingeV[o + 2]!, hingeV[o + 3]!, grad);
    return t + 2 * Math.PI * Math.round((target[h]! - t) / (2 * Math.PI));
  };
  const lengthOf = (p: Float64Array, e: number): number => {
    const a = edgeV[e * 2]! * 3;
    const b = edgeV[e * 2 + 1]! * 3;
    return Math.hypot(p[b]! - p[a]!, p[b + 1]! - p[a + 1]!, p[b + 2]! - p[a + 2]!);
  };
  const chord = Float64Array.from(edgeRest, (_, e) => lengthOf(x, e));
  const long = Float64Array.from(chord);
  const energy = (): number => {
    let e = 0;
    edgeRest.forEach((_, i) => (e += stiff[i]! * (lengthOf(x, i) - long[i]!) ** 2));
    for (let h = 0; h < nH; h++) {
      const t = angle(h, false);
      if (!Number.isNaN(t)) e += weight[h]! * (t - target[h]!) ** 2;
    }
    return e;
  };

  const H = new Float64Array(D * D);
  const M = new Float64Array(D * D);
  const g = new Float64Array(D);
  const y = new Float64Array(D);
  const J = new Float64Array(12);
  const add = (vs: readonly number[], r: number, w: number): void => {
    const n = vs.length * 3;
    const at = (i: number): number => vs[(i / 3) | 0]! * 3 + (i % 3);
    for (let i = 0; i < n; i++) {
      const row = at(i);
      g[row]! += w * J[i]! * r;
      for (let j = 0; j < n; j++) H[row * D + at(j)]! += w * J[i]! * J[j]!;
    }
  };
  let drag = BLOOM_DRAG;
  /** One step towards the targets; returns the longest move of a coordinate. */
  const step = (): number => {
    H.fill(0);
    g.fill(0);
    edgeRest.forEach((_, e) => {
      const a = edgeV[e * 2]!;
      const b = edgeV[e * 2 + 1]!;
      const l = lengthOf(x, e) || 1e-9;
      for (let k = 0; k < 3; k++) {
        J[3 + k] = (x[b * 3 + k]! - x[a * 3 + k]!) / l;
        J[k] = -J[3 + k]!;
      }
      add([a, b], l - long[e]!, stiff[e]!);
    });
    for (let h = 0; h < nH; h++) {
      const t = angle(h, true);
      if (Number.isNaN(t)) continue;
      let steep = 0;
      for (let i = 0; i < 12; i++) steep += (J[i] = G[i + 1]!) ** 2;
      add(
        [...hingeV.subarray(h * 4, h * 4 + 4)],
        t - target[h]!,
        weight[h]! * Math.min(1, 1e6 / steep),
      );
    }
    const old = Float64Array.from(x);
    const before = energy();
    let most = 0;
    for (let n = 0; n < TRIES; n++) {
      M.set(H);
      for (let i = 0; i < D; i++) M[i * D + i]! += drag * (mass[(i / 3) | 0]! * nV + 0.05);
      if (cholesky(M, g, y)) {
        const far = y.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
        const part = Math.min(1, BLOOM_STEP_MAX / far);
        for (let i = 0; i < D; i++) x[i] = old[i]! + part * y[i]!;
        most = far * part;
        if (energy() < before || n === TRIES - 1) break;
        x.set(old);
      }
      drag *= 4;
    }
    drag = Math.max(BLOOM_DRAG, drag / 4);
    return most;
  };

  const raw = [Float64Array.from(x)];
  for (let k = 1; k <= BLOOM_STEPS + BLOOM_REST_STEPS; k++) {
    if (k <= BLOOM_STEPS) {
      lead(k / BLOOM_STEPS);
      const c = kept(k);
      for (let e = 0; e < long.length; e++)
        long[e] = edgeRest[e]! + c * c * (chord[e]! - edgeRest[e]!);
    }
    const moved = step();
    raw.push(Float64Array.from(x));
    if (k >= BLOOM_STEPS && moved < BLOOM_STILL) break;
  }
  let left = 0;
  for (let h = 0; h < nH; h++)
    if (mesh.hingeIsCrease[h]) left = Math.max(left, Math.abs(angle(h, false)));

  // --- Where the paper stands -------------------------------------------------------------
  const middle = (p: Float64Array): Vec3 => {
    const c: Vec3 = [0, 0, 0];
    for (let i = 0; i < D; i++) c[i % 3]! += (mass[(i / 3) | 0]! * p[i]!) / total;
    return c;
  };
  /** `p` turned about its middle, the middle put at `to`. */
  const put = (p: Float64Array, q: Quat, to: Vec3): Float64Array => {
    const c = middle(p);
    const out = new Float64Array(D);
    for (let i = 0; i < D; i += 3) {
      const r = turned(q, [p[i]! - c[0], p[i + 1]! - c[1], p[i + 2]! - c[2]]);
      for (let k = 0; k < 3; k++) out[i + k] = r[k]! + to[k]!;
    }
    return out;
  };
  /** The turn that lays `a` best onto `b` (Horn's quaternion, by power iteration). */
  const fit = (a: Float64Array, b: Float64Array): Quat => {
    const ca = middle(a);
    const cb = middle(b);
    const S = new Float64Array(9);
    for (let v = 0; v < nV; v++)
      for (let i = 0; i < 9; i++) {
        const [r, c] = [(i / 3) | 0, i % 3];
        S[i]! += mass[v]! * (a[v * 3 + r]! - ca[r]!) * (b[v * 3 + c]! - cb[c]!);
      }
    const [xx, xy, xz, yx, yy, yz, zx, zy, zz] = S as unknown as number[] as [
      number,
      number,
      number,
      number,
      number,
      number,
      number,
      number,
      number,
    ];
    const K = [
      [xx - yy - zz, xy + yx, zx + xz, yz - zy],
      [xy + yx, yy - xx - zz, yz + zy, zx - xz],
      [zx + xz, yz + zy, zz - xx - yy, xy - yx],
      [yz - zy, zx - xz, xy - yx, xx + yy + zz],
    ];
    const shift = 1.2 * S.reduce((m, v) => m + Math.abs(v), 0) + 1e-12;
    let q = [0.01, 0.02, 0.03, 1];
    for (let n = 0; n < 4000; n++) {
      const r = K.map((row, k) => row.reduce((s, z, j) => s + z * q[j]!, shift * q[k]!));
      const l = Math.hypot(...r);
      q = r.map((z) => z / l);
    }
    return q as Quat;
  };
  const apart = (a: Float64Array, b: Float64Array): number => {
    let s = 0;
    for (let i = 0; i < D; i++) s += mass[(i / 3) | 0]! * (a[i]! - b[i]!) ** 2;
    return Math.sqrt(s);
  };
  /** The way traveled up to each pose. */
  const wayOf = (poses: Float64Array[]): number[] => {
    const way = [0];
    for (let i = 1; i < poses.length; i++) way.push(way[i - 1]! + apart(poses[i]!, poses[i - 1]!));
    return way;
  };
  // No spin of its own: each pose is turned onto the one before.
  const still = [put(raw[0]!, [0, 0, 0, 1], [0, 0, 0])];
  for (let i = 1; i < raw.length; i++)
    still.push(put(raw[i]!, fit(raw[i]!, still[i - 1]!), [0, 0, 0]));
  // The turn and the way to the flat sheet's own place, spread over the whole motion.
  const turn = fit(still.at(-1)!, flat);
  const from = middle(raw[0]!);
  const to = middle(flat);
  const spun = wayOf(still);
  const placed = still.map((p, i) => {
    const w = smootherstep(spun[i]! / spun.at(-1)!);
    return put(p, partOf(turn, w), from.map((c, k) => c + (to[k]! - c) * w) as Vec3);
  });

  // Frames laid evenly along the way.
  const way = wayOf(placed);
  const frames: Float64Array[] = [];
  const layers: number[] = [];
  for (let f = 0, i = 0; f <= BLOOM_SPANS; f++) {
    const s = (way.at(-1)! * f) / BLOOM_SPANS;
    while (i + 2 < placed.length && way[i + 1]! < s) i++;
    const w = Math.min(1, (s - way[i]!) / (way[i + 1]! - way[i]! || 1));
    layers.push(kept(i) + w * (kept(i + 1) - kept(i)));
    frames.push(placed[i]!.map((v, j) => v + w * (placed[i + 1]![j]! - v)));
  }
  // The lowest point on the slab: its rise is widened, then evened, so that it has no kinks and
  // the paper never goes under. Both ends keep the places they have.
  const low = frames.map((p) =>
    p.reduce((m, v, i) => (i % 3 === 2 ? Math.min(m, v) : m), Infinity),
  );
  const need = low.map((v, f) => low[0]! + ((low.at(-1)! - low[0]!) * f) / BLOOM_SPANS - v);
  const wide = need.map((_, f) => Math.max(...around(f).map((k) => need[k]!)));
  frames.forEach((p, f) => {
    const near = around(f);
    const even = near.reduce((s, k) => s + wide[k]!, 0) / near.length;
    const lift = Math.max(need[f]!, even);
    for (let i = 2; i < D; i += 3) p[i]! += lift;
  });

  let strain = 0;
  for (const p of frames)
    edgeRest.forEach((L, e) => {
      strain = Math.max(strain, Math.abs(lengthOf(p, e) - L) / Math.max(L, SHORT));
    });
  return { frames, layers, left, strain };
}
