// A tree of axis-aligned boxes over numbered items, in flat arrays, asked with a box: which items'
// boxes can meet it. It knows nothing about paper. The caller keeps the boxes (six numbers an
// item: least x, y, z, then greatest) and their centers, and names the items a tree holds; one
// set of boxes can serve several trees.
//
// The answer is a superset, never a subset: a node's box is the union of its items' boxes, so an
// item whose box meets the asked box always sits in a leaf that is reached. Boxes are told apart
// only by a comparison that holds, so an asked box holding NaN is given every item; an item whose
// own box holds NaN adds nothing to its node's box and may be left out.

import { BOX_TREE_LEAF } from '../metricConstants.ts';

export interface BoxTree {
  /** The items held, as the caller's ids: fill `order[0..count)`, then `buildBoxTree`. */
  order: Int32Array;
  /** Per node: its box. */
  box: Float64Array;
  /**
   * Per node, two numbers: the left child (the right is the next node) and 0, or for a leaf
   * −(first + 1) and its item count, `first` being a place in `order`.
   */
  link: Int32Array;
  /** Node count; 0 for an empty tree. */
  nodes: number;
  /** The items of the leaves the last `askBoxTree` reached, as ids. Grows when full. */
  found: Int32Array;
  /** Nodes still to visit while asking. Grows when full. */
  stack: Int32Array;
}

/** An empty tree with room for `capacity` items. */
export function boxTree(capacity: number): BoxTree {
  const maxNodes = 2 * capacity + 4;
  return {
    order: new Int32Array(capacity),
    box: new Float64Array(maxNodes * 6),
    link: new Int32Array(maxNodes * 2),
    nodes: 0,
    found: new Int32Array(64),
    stack: new Int32Array(256),
  };
}

/**
 * Builds the tree over the items `tree.order[0..count)`: `boxes` holds each item's box at
 * `id * 6`, `centers` its center at `id * 3`. Splits at the middle of the centers' widest span;
 * `order` is rearranged so that every leaf is a run of it.
 */
export function buildBoxTree(
  tree: BoxTree,
  boxes: Float64Array,
  centers: Float64Array,
  count: number,
): void {
  const { order, box, link } = tree;
  tree.nodes = 0;
  if (count === 0) return;
  // Ranges still to make into nodes: node, first, end.
  const todo: number[] = [0, 0, count];
  let nodes = 1;
  while (todo.length) {
    const hi = todo.pop()!;
    const lo = todo.pop()!;
    const node = todo.pop()!;
    const B = node * 6;
    let x0 = Infinity;
    let y0 = Infinity;
    let z0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    let z1 = -Infinity;
    let cx0 = Infinity;
    let cy0 = Infinity;
    let cz0 = Infinity;
    let cx1 = -Infinity;
    let cy1 = -Infinity;
    let cz1 = -Infinity;
    for (let i = lo; i < hi; i++) {
      const t = order[i]!;
      const o = t * 6;
      if (boxes[o]! < x0) x0 = boxes[o]!;
      if (boxes[o + 1]! < y0) y0 = boxes[o + 1]!;
      if (boxes[o + 2]! < z0) z0 = boxes[o + 2]!;
      if (boxes[o + 3]! > x1) x1 = boxes[o + 3]!;
      if (boxes[o + 4]! > y1) y1 = boxes[o + 4]!;
      if (boxes[o + 5]! > z1) z1 = boxes[o + 5]!;
      const c = t * 3;
      if (centers[c]! < cx0) cx0 = centers[c]!;
      if (centers[c + 1]! < cy0) cy0 = centers[c + 1]!;
      if (centers[c + 2]! < cz0) cz0 = centers[c + 2]!;
      if (centers[c]! > cx1) cx1 = centers[c]!;
      if (centers[c + 1]! > cy1) cy1 = centers[c + 1]!;
      if (centers[c + 2]! > cz1) cz1 = centers[c + 2]!;
    }
    box[B] = x0;
    box[B + 1] = y0;
    box[B + 2] = z0;
    box[B + 3] = x1;
    box[B + 4] = y1;
    box[B + 5] = z1;
    const n = hi - lo;
    const dx = cx1 - cx0;
    const dy = cy1 - cy0;
    const dz = cz1 - cz0;
    const axis = dx >= dy && dx >= dz ? 0 : dy >= dz ? 1 : 2;
    const span = axis === 0 ? dx : axis === 1 ? dy : dz;
    if (n <= BOX_TREE_LEAF || !(span > 0)) {
      link[node * 2] = -(lo + 1);
      link[node * 2 + 1] = n;
      continue;
    }
    const mid = (axis === 0 ? cx0 + cx1 : axis === 1 ? cy0 + cy1 : cz0 + cz1) / 2;
    let i = lo;
    let j = hi - 1;
    while (i <= j) {
      if (centers[order[i]! * 3 + axis]! < mid) i++;
      else {
        const s = order[i]!;
        order[i] = order[j]!;
        order[j] = s;
        j--;
      }
    }
    if (i === lo || i === hi) i = (lo + hi) >> 1;
    const left = nodes;
    nodes += 2;
    link[node * 2] = left;
    link[node * 2 + 1] = 0;
    todo.push(left, lo, i, left + 1, i, hi);
  }
  tree.nodes = nodes;
}

/**
 * Asks the tree with a box (least x, y, z, then greatest): writes to `tree.found` every item of
 * every leaf whose box meets it and returns how many. An item's own box may still miss the asked
 * one: the caller tests it.
 */
export function askBoxTree(
  tree: BoxTree,
  x0: number,
  y0: number,
  z0: number,
  x1: number,
  y1: number,
  z1: number,
): number {
  if (tree.nodes === 0) return 0;
  const { order, box, link } = tree;
  let stack = tree.stack;
  let found = tree.found;
  let count = 0;
  let top = 0;
  stack[top++] = 0;
  while (top > 0) {
    const node = stack[--top]!;
    const B = node * 6;
    if (
      x1 < box[B]! ||
      x0 > box[B + 3]! ||
      y1 < box[B + 1]! ||
      y0 > box[B + 4]! ||
      z1 < box[B + 2]! ||
      z0 > box[B + 5]!
    )
      continue;
    const l = link[node * 2]!;
    if (l >= 0) {
      if (top + 2 > stack.length) {
        const grown = new Int32Array(stack.length * 2);
        grown.set(stack);
        stack = tree.stack = grown;
      }
      stack[top++] = l;
      stack[top++] = l + 1;
      continue;
    }
    const first = -l - 1;
    const n = link[node * 2 + 1]!;
    if (count + n > found.length) {
      const grown = new Int32Array(Math.max(found.length * 2, count + n));
      grown.set(found);
      found = tree.found = grown;
    }
    for (let q = first; q < first + n; q++) found[count++] = order[q]!;
  }
  return count;
}
