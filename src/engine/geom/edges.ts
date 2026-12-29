// The edges of a run of triangles, told apart by their ends. Building the drawn mesh asks which
// edges are on a rim (used by one triangle) thousands of times over, so they are kept in flat
// arrays, chained by their lower vertex, and nothing is allocated an edge.

export interface EdgeUses {
  /** How many different edges there are. */
  count: number;
  /** Per edge, in the order they are first met: its lower and its higher vertex. */
  lo: Int32Array;
  hi: Int32Array;
  /** Per edge: how many triangles use it. */
  uses: Int32Array;
  /** Per corner of the run: the edge from it to the triangle's next corner. */
  at: Int32Array;
}

/**
 * The edges of the triangles `index[start..end)`, whose vertices lie from `first` on, `vertices` of
 * them.
 */
export function edgeUses(
  index: ArrayLike<number>,
  start: number,
  end: number,
  first: number,
  vertices: number,
): EdgeUses {
  const corners = end - start;
  const lo = new Int32Array(corners);
  const hi = new Int32Array(corners);
  const uses = new Int32Array(corners);
  const at = new Int32Array(corners);
  const head = new Int32Array(vertices).fill(-1);
  const next = new Int32Array(corners);
  let count = 0;
  for (let i = 0; i < corners; i++) {
    const a = index[start + i]!;
    const b = index[start + (i % 3 === 2 ? i - 2 : i + 1)]!;
    const low = a < b ? a : b;
    const high = a < b ? b : a;
    let e = head[low - first]!;
    while (e >= 0 && hi[e] !== high) e = next[e]!;
    if (e < 0) {
      e = count++;
      lo[e] = low;
      hi[e] = high;
      next[e] = head[low - first]!;
      head[low - first] = e;
    }
    uses[e] = uses[e]! + 1;
    at[i] = e;
  }
  return { count, lo, hi, uses, at };
}
