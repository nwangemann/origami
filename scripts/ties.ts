// `npm run ties`: whether another browser would make the same paper. The bake runs in Node and the
// page in any browser, and no two of them round a sine alike in its last bit. Many lengths in a
// model are equal, and a choice between equals must not hang on that bit: the page would cut the
// paper another way than the bake did and refuse the baked file.
//
// So every model is compiled and meshed again with each sine, root and arctangent moved by a bit:
// all up, all down, and at random. Its hash and its mesh must stay the same.
import { compile } from '../src/engine/compile.ts';
import { modelHash } from '../src/engine/motion/hash.ts';
import { catalog } from '../src/models/index.ts';
import { buildPaperMesh } from '../src/engine/mesh/buildMesh.ts';

/** How far a point of the mesh may move on the sheet, in sheet widths: rounding, and no more. */
const MOST_MOVED = 1e-9;

const SEEDS = [1, 2, 3];
const NAMES = ['sin', 'cos', 'tan', 'sqrt', 'hypot', 'atan2', 'atan', 'asin', 'acos'] as const;
type Fn = (...args: number[]) => number;
const math = Math as unknown as Record<string, Fn>;
const real = NAMES.map((name) => math[name]!);

const float = new Float64Array(1);
const bits = new BigInt64Array(float.buffer);

/** The next number above (`step` 1n) or below (−1n) in size; zero and the infinities stay. */
function nudged(x: number, step: bigint): number {
  if (x === 0 || !Number.isFinite(x)) return x;
  float[0] = x;
  bits[0] = bits[0]! + step;
  return float[0];
}

/** Moves every result of the functions above by what `step` says, until `restore`. */
function perturb(step: () => bigint): void {
  NAMES.forEach((name, k) => {
    math[name] = (...args) => nudged(real[k]!(...args), step());
  });
}
const restore = (): void => NAMES.forEach((name, k) => (math[name] = real[k]!));

/** A repeatable −1, 0 or 1 at each call. */
function dice(seed: number): () => bigint {
  let s = seed;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return BigInt((s >>> 16) % 3) - 1n;
  };
}

const same = (a: ArrayLike<number>, b: ArrayLike<number>): boolean =>
  a.length === b.length && Array.prototype.every.call(a, (x, i) => x === b[i]);

const RUNS: readonly [string, () => bigint][] = [
  ['up', () => 1n],
  ['down', () => -1n],
  ...SEEDS.map((seed): [string, () => bigint] => [`at random, seed ${seed}`, dice(seed)]),
];

let failing = 0;
for (const entry of catalog) {
  const { definition, meta } = await entry.load();
  const make = () => {
    const model = compile(definition, meta);
    return { hash: modelHash(model), mesh: buildPaperMesh(model) };
  };
  const plain = make();
  const faults: string[] = [];
  for (const [name, step] of RUNS) {
    perturb(step);
    let other: ReturnType<typeof make>;
    try {
      other = make();
    } finally {
      restore();
    }
    const { mesh } = plain;
    if (other.hash !== plain.hash) faults.push(`${name}: another hash`);
    if (!same(mesh.vertexCount, other.mesh.vertexCount)) faults.push(`${name}: other vertices`);
    else if (!same(mesh.index, other.mesh.index)) faults.push(`${name}: other triangles`);
    else if (!same(mesh.seamIndex, other.mesh.seamIndex)) faults.push(`${name}: other seams`);
    else {
      const moved = mesh.paper.reduce(
        (most, x, i) => Math.max(most, Math.abs(x - other.mesh.paper[i]!)),
        0,
      );
      if (moved > MOST_MOVED) faults.push(`${name}: a point moved by ${moved.toExponential(1)}`);
    }
  }
  if (faults.length > 0) failing++;
  for (const fault of faults) console.error(`ties: ${entry.id}: ${fault}`);
}
console.log(
  `ties: ${catalog.length} models made ${RUNS.length} more times with the last bits moved, ${failing} failing`,
);
if (failing > 0) process.exitCode = 1;
