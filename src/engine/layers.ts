// Layer order. One module builds the constraints of a flat state's stacking
// order, checks a claimed order against them, and searches for an order that meets them, so the
// validators and the solver read the rules from the same place and can never disagree.
//
// The relation is "above": facet f above facet g means f is nearer the viewer where they overlap.
// Rules: 1 crease (a folded crease fixes which of its two facets is above), 2 kept order (two
// facets that did not move keep their order), 3 taco–tortilla, 4 taco–taco, 5 tortilla–tortilla,
// 6 acyclic (the relation extends to a total order).
import { LAYER_NODE_CAP, SNAP } from './constants.ts';
import { det, isoEquals, isUpFacing } from './geom/iso.ts';
import { lineThrough, segmentOverlap, side } from './geom/line.ts';
import { bounds, centroid, overlaps, type Poly } from './geom/poly.ts';
import { dist } from './geom/vec.ts';
import { moveOf } from './motion/classify.ts';
import { creaseSegment } from './motion/creases.ts';
import { planePoly, rankOf, xfOf } from './state.ts';
import type { Crease, Facet, FlatState, Iso2, Vec2 } from './types.ts';

export type LayerRule =
  'crease-order' | 'kept-order' | 'tie' | 'taco-tortilla' | 'taco-taco' | 'tortilla-tortilla';

export interface LayerInput {
  facets: readonly Facet[];
  creases: readonly Crease[];
  /** Where every facet lies (its transforms). Its ranks are the previous order when `prev` is absent. */
  state: FlatState;
  /** The crease angles the order must give. Default: `state.angle`. */
  angles?: ReadonlyMap<number, number>;
  /** The state before the change: facets that did not move keep its order (rule 2). */
  prev?: FlatState;
  /** Facets whose place changed. Default: those whose transform differs from `prev`'s, or all. */
  changed?: ReadonlySet<number>;
  /** Build only the kept-order rule (the per-phase check). */
  keptOnly?: boolean;
}

/** A crease's part in rule 1: `stored` is the angle the order must give. */
export interface CreaseRule {
  crease: number;
  /** The up-facing and down-facing facet, when the two face opposite ways. */
  up: number;
  down: number;
  folded: boolean;
  stored: number | undefined;
}

/** A fixed pair: `above` lies over `below`. */
export interface LayerFix {
  rule: 'crease-order' | 'kept-order';
  above: number;
  below: number;
  why: string;
}

/**
 * A rule over several pairs. `pairs[k] = [p, q]` asks whether p lies above q; `test` gets those
 * answers and says whether the rule holds.
 */
export interface LayerConstraint {
  rule: 'taco-tortilla' | 'taco-taco' | 'tortilla-tortilla';
  pairs: (readonly [number, number])[];
  test: (above: readonly boolean[]) => boolean;
  why: string;
}

export interface LayerProblem {
  ids: number[];
  /** Overlapping pairs, smaller id first. */
  overlap: (readonly [number, number])[];
  creases: CreaseRule[];
  fixes: LayerFix[];
  constraints: LayerConstraint[];
  changed: Set<number>;
  /** The previous order (ties are broken by it). */
  prevRank: Map<number, number>;
  /** Each changed facet's move from `prev` (absent without `prev`). */
  moves: Map<number, Iso2>;
  /** Rule 1 inputs that cannot hold for any order (an angle that disagrees with facing). */
  issues: LayerViolation[];
}

export interface LayerViolation {
  rule: LayerRule;
  message: string;
}

const IDENTITY: Iso2 = { a: 1, b: 0, c: 0, d: 1, tx: 0, ty: 0 };
const SAME_MOVE = 1e-9;

/** True when the open segment crosses the interior of the convex polygon. */
export function segmentCrossesPoly(s: readonly [Vec2, Vec2], poly: Poly): boolean {
  const line = lineThrough(s[0], s[1]);
  // The polygon must reach both sides of the segment's line.
  let left = false;
  let right = false;
  for (const p of poly) {
    const d = side(line, p);
    if (d > SNAP) left = true;
    if (d < -SNAP) right = true;
  }
  if (!left || !right) return false;
  // Clip the segment's parameter range to the polygon (Cyrus–Beck, CCW polygon).
  const len = dist(s[0], s[1]);
  let lo = 0;
  let hi = len;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]!;
    const b = poly[(i + 1) % poly.length]!;
    const edge = lineThrough(a, b);
    // Inside is the left of each CCW edge: side(edge, s0 + t·u) = s0side + t·rate.
    const s0 = side(edge, s[0]);
    const rate = side(edge, s[1]) - s0;
    const perUnit = rate / len;
    if (Math.abs(perUnit) < 1e-15) {
      if (s0 <= SNAP) return false;
      continue;
    }
    const t = (SNAP - s0) / perUnit;
    if (perUnit > 0) lo = Math.max(lo, t);
    else hi = Math.min(hi, t);
  }
  return hi - lo > SNAP;
}

const boxesTouch = (a: readonly number[], b: readonly number[]): boolean =>
  a[0]! < b[2]! && b[0]! < a[2]! && a[1]! < b[3]! && b[1]! < a[3]!;

/** Not between: h lies above both or below both of a fold's two layers. */
const sameAnswer = (v: readonly boolean[]): boolean => v[0] === v[1];

/**
 * Taco–taco over [f1, g1, f2, g2] with pairs (0,1) (2,3) (0,2) (0,3) (1,2) (1,3): the two folds
 * nest or stack apart, never interleave. A cyclic set of answers fails.
 */
function nests(v: readonly boolean[]): boolean {
  const h = [0, 0, 0, 0];
  TACO_TACO_PAIRS.forEach(([a, b], k) => {
    if (v[k]) h[a]!++;
    else h[b]!++;
  });
  if (new Set(h).size !== 4) return false;
  const [a0, a1] = [h[0]!, h[1]!].toSorted((x, y) => x - y);
  const [b0, b1] = [h[2]!, h[3]!].toSorted((x, y) => x - y);
  return !((a0! < b0! && b0! < a1! && a1! < b1!) || (b0! < a0! && a0! < b1! && b1! < a1!));
}
const TACO_TACO_PAIRS: readonly (readonly [number, number])[] = [
  [0, 1],
  [2, 3],
  [0, 2],
  [0, 3],
  [1, 2],
  [1, 3],
];

interface PlaneCrease {
  c: Crease;
  seg: [Vec2, Vec2];
  folded: boolean;
}

/** The layer order's variables and constraints for one state. */
export function buildLayerProblem(input: LayerInput): LayerProblem {
  const { facets, creases, state, prev } = input;
  const angles = input.angles ?? state.angle;
  const ids = state.leaves;
  const polys = new Map(ids.map((id) => [id, planePoly(facets, state, id)]));
  const boxes = new Map([...polys].map(([id, p]) => [id, bounds(p)]));
  const prevState = prev ?? state;
  const prevRank = new Map(ids.map((id) => [id, rankOf(prevState, id)]));

  const moves = new Map<number, Iso2>();
  let changed: Set<number>;
  if (input.changed) changed = new Set(input.changed);
  else if (prev) {
    changed = new Set(ids.filter((id) => !isoEquals(moveOf(prev, state, id), IDENTITY, SAME_MOVE)));
  } else changed = new Set(ids);
  if (prev) for (const id of changed) moves.set(id, moveOf(prev, state, id));

  const overlap: (readonly [number, number])[] = [];
  const overlapping = new Set<string>();
  for (let i = 0; i < ids.length; i++) {
    for (let j = i + 1; j < ids.length; j++) {
      const f = Math.min(ids[i]!, ids[j]!);
      const g = Math.max(ids[i]!, ids[j]!);
      if (!boxesTouch(boxes.get(f)!, boxes.get(g)!)) continue;
      if (!overlaps(polys.get(f)!, polys.get(g)!)) continue;
      overlap.push([f, g]);
      overlapping.add(`${f},${g}`);
    }
  }

  const fixes: LayerFix[] = [];
  const issues: LayerViolation[] = [];
  const creaseRules: CreaseRule[] = [];
  const constraints: LayerConstraint[] = [];

  // 2. Kept order: overlapping facets that did not move keep their previous order.
  if (prev) {
    for (const [f, g] of overlap) {
      if (changed.has(f) || changed.has(g)) continue;
      const rf = rankOf(prev, f);
      const rg = rankOf(prev, g);
      if (rf === rg) continue;
      const [above, below] = rf > rg ? [f, g] : [g, f];
      fixes.push({
        rule: 'kept-order',
        above,
        below,
        why: `facets ${f} and ${g} did not move`,
      });
    }
  }
  if (input.keptOnly) {
    return {
      ids,
      overlap,
      creases: creaseRules,
      fixes,
      constraints,
      changed,
      prevRank,
      moves,
      issues,
    };
  }

  // 1. Crease: a folded crease's angle fixes which facet is above.
  for (const c of creases) {
    const [f, g] = c.facets;
    const mf = xfOf(state, f);
    const folded = Math.sign(det(mf)) !== Math.sign(det(xfOf(state, g)));
    const [up, down] = isUpFacing(mf) ? [f, g] : [g, f];
    const stored = angles.get(c.id);
    creaseRules.push({ crease: c.id, up, down, folded, stored });
    if (stored === undefined || (folded ? stored === 0 : stored !== 0)) {
      issues.push({
        rule: 'crease-order',
        message: `crease ${c.id} is stored at ${stored ?? 'nothing'}° but its facets face ${folded ? 'opposite ways' : 'the same way'}`,
      });
      continue;
    }
    if (!folded) continue;
    // +180: the up-facing facet lies under the down-facing one.
    const [above, below] = stored > 0 ? [down, up] : [up, down];
    fixes.push({
      rule: 'crease-order',
      above,
      below,
      why: `crease ${c.id} at ${stored}°`,
    });
  }

  const planeCreases: PlaneCrease[] = creases.map((c) => {
    const [f, g] = c.facets;
    return {
      c,
      seg: creaseSegment(state, c),
      folded: Math.sign(det(xfOf(state, f))) !== Math.sign(det(xfOf(state, g))),
    };
  });
  const folded = planeCreases.filter((p) => p.folded);
  const flat = planeCreases.filter((p) => !p.folded);
  /**
   * Which side of the crease's line the facet's paper lies on (+1 left, −1 right). Two creases on
   * one line are both judged by the line of one of them: paper folded across a crease turns half
   * of it round, so their own directions may be opposite.
   */
  const sideOf = (p: PlaneCrease, id: number): number =>
    side(lineThrough(p.seg[0], p.seg[1]), centroid(polys.get(id)!)) > 0 ? 1 : -1;

  /** The facets, neither side of the crease, whose paper runs across it. */
  const across = (p: PlaneCrease): number[] => {
    const [f, g] = p.c.facets;
    const segBox = bounds(p.seg);
    return ids.filter((h) => {
      if (h === f || h === g) return false;
      const hb = boxes.get(h)!;
      if (hb[2] < segBox[0] || segBox[2] < hb[0] || hb[3] < segBox[1] || segBox[3] < hb[1]) {
        return false;
      }
      return segmentCrossesPoly(p.seg, polys.get(h)!);
    });
  };

  // 3. Taco–tortilla: a facet crossing a fold's edge cannot lie between its two layers; nor can
  // a facet joined flat across the same line on the fold's side.
  for (const t of folded) {
    const [f, g] = t.c.facets;
    for (const h of across(t)) {
      constraints.push({
        rule: 'taco-tortilla',
        pairs: [
          [h, f],
          [h, g],
        ],
        test: sameAnswer,
        why: `facet ${h} lies between the layers of fold ${t.c.id} (facets ${f}, ${g}) but crosses its edge`,
      });
    }
    const tacoSide = sideOf(t, f);
    for (const u of flat) {
      if (!segmentOverlap(t.seg, u.seg)) continue;
      const near = u.c.facets.find((id) => sideOf(t, id) === tacoSide);
      if (near === undefined || near === f || near === g) continue;
      constraints.push({
        rule: 'taco-tortilla',
        pairs: [
          [near, f],
          [near, g],
        ],
        test: sameAnswer,
        why: `facet ${near} lies between the layers of fold ${t.c.id} (facets ${f}, ${g}) but runs on across it through crease ${u.c.id}`,
      });
    }
  }

  // 4. Taco–taco: collinear folds on the same side must nest, never interleave.
  for (let i = 0; i < folded.length; i++) {
    for (let j = i + 1; j < folded.length; j++) {
      const p = folded[i]!;
      const q = folded[j]!;
      if (!segmentOverlap(p.seg, q.seg)) continue;
      if (sideOf(p, p.c.facets[0]) !== sideOf(p, q.c.facets[0])) continue;
      const four = [...p.c.facets, ...q.c.facets];
      if (new Set(four).size !== 4) continue;
      constraints.push({
        rule: 'taco-taco',
        pairs: TACO_TACO_PAIRS.map(([a, b]) => [four[a]!, four[b]!] as const),
        test: nests,
        why: `folds ${p.c.id} and ${q.c.id} share an edge but their layers interleave`,
      });
    }
  }

  // 5. Tortilla–tortilla: a facet that runs across a flat crease lies above both of its sides or
  // below both, and collinear flat creases keep the order of their two sides the same.
  for (const u of flat) {
    const [f, g] = u.c.facets;
    for (const h of across(u)) {
      constraints.push({
        rule: 'tortilla-tortilla',
        pairs: [
          [h, f],
          [h, g],
        ],
        test: sameAnswer,
        why: `facet ${h} lies between the two sides of flat crease ${u.c.id} (facets ${f}, ${g}) but runs across it`,
      });
    }
  }
  for (let i = 0; i < flat.length; i++) {
    for (let j = i + 1; j < flat.length; j++) {
      const p = flat[i]!;
      const q = flat[j]!;
      if (!segmentOverlap(p.seg, q.seg)) continue;
      const pl = p.c.facets.find((id) => sideOf(p, id) > 0);
      const pr = p.c.facets.find((id) => sideOf(p, id) < 0);
      const ql = q.c.facets.find((id) => sideOf(p, id) > 0);
      const qr = q.c.facets.find((id) => sideOf(p, id) < 0);
      if (pl === undefined || pr === undefined || ql === undefined || qr === undefined) continue;
      if (pl === ql || pr === qr) continue;
      constraints.push({
        rule: 'tortilla-tortilla',
        pairs: [
          [pl, ql],
          [pr, qr],
        ],
        test: sameAnswer,
        why: `flat creases ${p.c.id} and ${q.c.id} lie on one line but their layers cross over it`,
      });
    }
  }

  return {
    ids,
    overlap,
    creases: creaseRules,
    fixes,
    constraints,
    changed,
    prevRank,
    moves,
    issues,
  };
}

/**
 * Checks a claimed order: every rule over the given ranks. Two facets at
 * the same rank have no order: overlapping ones are a tie, and a rule that needs a tied pair is
 * not judged on it.
 */
export function checkLayerOrder(
  problem: LayerProblem,
  rank: (id: number) => number,
): LayerViolation[] {
  const out: LayerViolation[] = [];
  for (const c of problem.creases) {
    const given = c.folded ? (rank(c.up) < rank(c.down) ? 180 : -180) : 0;
    if (given !== c.stored) {
      out.push({
        rule: 'crease-order',
        message: `crease ${c.crease} is stored at ${c.stored ?? 'nothing'}° but its facets' order and facing give ${given}°`,
      });
    }
  }
  for (const [f, g] of problem.overlap) {
    if (rank(f) === rank(g)) {
      out.push({
        rule: 'tie',
        message: `facets ${f} and ${g} overlap at the same rank ${rank(f)}: their order is undefined`,
      });
    }
  }
  for (const x of problem.fixes) {
    if (x.rule !== 'kept-order' || rank(x.above) > rank(x.below)) continue;
    out.push({
      rule: 'kept-order',
      message: `facets ${Math.min(x.above, x.below)} and ${Math.max(x.above, x.below)} did not move but swapped order`,
    });
  }
  for (const c of problem.constraints) {
    if (c.pairs.some(([p, q]) => rank(p) === rank(q))) continue;
    if (!c.test(c.pairs.map(([p, q]) => rank(p) > rank(q)))) {
      out.push({ rule: c.rule, message: c.why });
    }
  }
  return out;
}

/** The debug dump: every variable count, fix and constraint, one per line. */
export function describeLayerProblem(problem: LayerProblem): string[] {
  const lines = [
    `${problem.ids.length} facets, ${problem.changed.size} changed, ${problem.overlap.length} overlapping pairs, ` +
      `${problem.fixes.length} fixed, ${problem.constraints.length} constraints`,
  ];
  for (const i of problem.issues) lines.push(`  issue ${i.rule}: ${i.message}`);
  for (const x of problem.fixes)
    lines.push(`  fix ${x.rule}: ${x.above} over ${x.below} (${x.why})`);
  for (const c of problem.constraints) {
    lines.push(`  ${c.rule}: ${c.pairs.map(([p, q]) => `${p}|${q}`).join(' ')} (${c.why})`);
  }
  return lines;
}

// --- The search ------------------------------------------------------------------------------

export interface SolveOptions {
  /** Changed facets against still ones: try "changed above" first for `front` (default). */
  side?: 'front' | 'back';
  /** A given order, bottom to top: checked instead of searched. */
  order?: readonly number[];
  nodeCap?: number;
}

export type LayerSolution =
  | {
      ok: true;
      /** Facet ids, bottom to top. */
      order: number[];
      /** Facet id → rank (its position in `order`). */
      rank: Map<number, number>;
      nodes: number;
      /** Pairs left to the search after the first propagation. */
      open: number;
    }
  | { ok: false; reason: string; nodes: number; violations: LayerViolation[] };

/**
 * The "above" relation, kept transitively closed: `above(i, j)` is bit j of row i. Every change
 * saves the row it touches once per search level, so a level can be undone.
 */
class Closure {
  readonly words: number;
  readonly rows: Uint32Array;
  private readonly savedAt: Int32Array;
  private readonly trail: { row: number; copy: Uint32Array; savedAt: number }[] = [];
  level = 0;

  readonly n: number;

  constructor(n: number) {
    this.n = n;
    this.words = Math.ceil(n / 32) || 1;
    this.rows = new Uint32Array(n * this.words);
    this.savedAt = new Int32Array(n).fill(-1);
  }

  above(i: number, j: number): boolean {
    return ((this.rows[i * this.words + (j >>> 5)]! >>> (j & 31)) & 1) === 1;
  }

  mark(): number {
    return this.trail.length;
  }

  undo(mark: number): void {
    while (this.trail.length > mark) {
      const t = this.trail.pop()!;
      this.rows.set(t.copy, t.row * this.words);
      this.savedAt[t.row] = t.savedAt;
    }
  }

  /**
   * Adds i above j and everything it implies. Returns false on a cycle. Calls `onNew(x, y)` for
   * every newly decided pair.
   */
  add(i: number, j: number, onNew: (x: number, y: number) => void): boolean {
    if (i === j || this.above(j, i)) return false;
    if (this.above(i, j)) return true;
    const w = this.words;
    const below = this.rows.slice(j * w, j * w + w);
    below[j >>> 5]! |= 1 << (j & 31);
    const sources = [i];
    for (let x = 0; x < this.n; x++) if (x !== i && this.above(x, i)) sources.push(x);
    for (const x of sources) {
      for (let k = 0; k < w; k++) {
        const fresh = below[k]! & ~this.rows[x * w + k]!;
        if (!fresh) continue;
        if (this.savedAt[x] !== this.level) {
          this.trail.push({
            row: x,
            copy: this.rows.slice(x * w, x * w + w),
            savedAt: this.savedAt[x]!,
          });
          this.savedAt[x] = this.level;
        }
        this.rows[x * w + k]! |= fresh;
        let bits = fresh;
        while (bits) {
          const b = 31 - Math.clz32(bits & -bits);
          bits &= bits - 1;
          onNew(x, k * 32 + b);
        }
      }
    }
    return true;
  }
}

/** Searches (or checks) an order that meets every rule. */
export function solveLayers(problem: LayerProblem, opts: SolveOptions = {}): LayerSolution {
  const { ids } = problem;
  if (problem.issues.length) {
    return {
      ok: false,
      reason: 'crease angles disagree with facing',
      nodes: 0,
      violations: problem.issues,
    };
  }
  if (opts.order) {
    const given = new Map(opts.order.map((id, k) => [id, k]));
    const missing = ids.filter((id) => !given.has(id));
    if (missing.length) {
      return {
        ok: false,
        reason: `the given order leaves out facets ${missing.join(', ')}`,
        nodes: 0,
        violations: [],
      };
    }
    const violations = checkLayerOrder(problem, (id) => given.get(id)!);
    if (violations.length) {
      return { ok: false, reason: 'the given order breaks the rules', nodes: 0, violations };
    }
    const order = ids.toSorted((a, b) => given.get(a)! - given.get(b)!);
    return { ok: true, order, rank: new Map(order.map((id, k) => [id, k])), nodes: 0, open: 0 };
  }

  const n = ids.length;
  const index = new Map(ids.map((id, k) => [id, k]));
  const ix = (id: number): number => index.get(id)!;
  const key = (i: number, j: number): number => (i < j ? i * n + j : j * n + i);
  const closure = new Closure(n);

  // Constraints in index form, watched by every pair they read.
  const cons = problem.constraints.map((c) => ({
    pairs: c.pairs.map(([p, q]) => [ix(p), ix(q)] as const),
    test: c.test,
  }));
  const watch = new Map<number, number[]>();
  cons.forEach((c, k) => {
    for (const [p, q] of c.pairs) {
      const list = watch.get(key(p, q));
      if (list) list.push(k);
      else watch.set(key(p, q), [k]);
    }
  });

  const queue: number[] = [];
  const onNew = (x: number, y: number): void => {
    const list = watch.get(key(x, y));
    if (list) for (const k of list) queue.push(k);
  };

  /** One constraint: fails when no answer to its open pairs satisfies it; forces agreed ones. */
  const revise = (k: number): boolean => {
    const c = cons[k]!;
    const vals = c.pairs.map(([p, q]) => (closure.above(p, q) ? 1 : closure.above(q, p) ? 0 : -1));
    const open: number[] = [];
    vals.forEach((v, m) => {
      if (v < 0) open.push(m);
    });
    const answer = vals.map((v) => v === 1);
    if (open.length === 0) return c.test(answer);
    let sat = 0;
    let allTrue = (1 << open.length) - 1;
    let allFalse = allTrue;
    for (let combo = 0; combo < 1 << open.length; combo++) {
      open.forEach((m, b) => {
        answer[m] = ((combo >>> b) & 1) === 1;
      });
      if (!c.test(answer)) continue;
      sat++;
      allTrue &= combo;
      allFalse &= ~combo;
    }
    if (sat === 0) return false;
    for (let b = 0; b < open.length; b++) {
      const [p, q] = c.pairs[open[b]!]!;
      if ((allTrue >>> b) & 1) {
        if (!closure.add(p, q, onNew)) return false;
      } else if ((allFalse >>> b) & 1) {
        if (!closure.add(q, p, onNew)) return false;
      }
    }
    return true;
  };

  const propagate = (): boolean => {
    while (queue.length) {
      if (!revise(queue.pop()!)) {
        queue.length = 0;
        return false;
      }
    }
    return true;
  };

  const assign = (i: number, j: number): boolean => {
    if (!closure.add(i, j, onNew)) {
      queue.length = 0;
      return false;
    }
    return propagate();
  };

  for (const x of problem.fixes) {
    if (!assign(ix(x.above), ix(x.below))) {
      return {
        ok: false,
        reason: `the fixed pairs contradict each other at ${x.why}`,
        nodes: 0,
        violations: [],
      };
    }
  }
  for (let k = 0; k < cons.length; k++) queue.push(k);
  if (!propagate()) {
    return {
      ok: false,
      reason: 'the constraints contradict the fixed pairs',
      nodes: 0,
      violations: [],
    };
  }

  // Variables: every overlapping pair and every pair a constraint reads, most constrained first.
  const vars = new Map<number, [number, number]>();
  for (const [f, g] of problem.overlap) vars.set(key(ix(f), ix(g)), [ix(f), ix(g)]);
  for (const c of cons) for (const [p, q] of c.pairs) vars.set(key(p, q), [p, q]);
  const ordered = [...vars.entries()]
    .map(([k, pair]) => ({ pair, score: watch.get(k)?.length ?? 0 }))
    .toSorted((a, b) => b.score - a.score)
    .map((v) => v.pair);
  const decided = ([i, j]: readonly [number, number]): boolean =>
    closure.above(i, j) || closure.above(j, i);
  const open = ordered.filter((p) => !decided(p)).length;

  const prefer = (i: number, j: number): boolean => {
    const fi = ids[i]!;
    const fj = ids[j]!;
    const ci = problem.changed.has(fi);
    const cj = problem.changed.has(fj);
    const front = (opts.side ?? 'front') === 'front';
    if (ci !== cj) return ci === front;
    const ri = problem.prevRank.get(fi)!;
    const rj = problem.prevRank.get(fj)!;
    if (ri !== rj) {
      const mi = problem.moves.get(fi);
      const mj = problem.moves.get(fj);
      // Paper turned over together reverses its stacking.
      const flipped = !!mi && !!mj && det(mi) < 0 && isoEquals(mi, mj, SAME_MOVE);
      return ri > rj !== flipped;
    }
    return fi > fj;
  };

  const cap = opts.nodeCap ?? LAYER_NODE_CAP;
  let nodes = 0;
  const stack: { i: number; j: number; mark: number; second: boolean }[] = [];
  let cursor = 0;
  for (;;) {
    while (cursor < ordered.length && decided(ordered[cursor]!)) cursor++;
    if (cursor >= ordered.length) break;
    const [a, b] = ordered[cursor]!;
    const [i, j] = prefer(a, b) ? [a, b] : [b, a];
    closure.level++;
    stack.push({ i, j, mark: closure.mark(), second: false });
    nodes++;
    if (nodes > cap) {
      return { ok: false, reason: `no order within ${cap} nodes`, nodes, violations: [] };
    }
    if (assign(i, j)) continue;
    // Backtrack: undo the newest choice and try its other answer, popping exhausted ones.
    let resumed = false;
    while (stack.length) {
      const top = stack.at(-1)!;
      closure.undo(top.mark);
      if (top.second) {
        stack.pop();
        closure.level--;
        continue;
      }
      top.second = true;
      nodes++;
      if (assign(top.j, top.i)) {
        resumed = true;
        break;
      }
    }
    if (!resumed) {
      return { ok: false, reason: 'no order meets the rules', nodes, violations: [] };
    }
    cursor = 0;
  }

  // Output: a topological sort, bottom first, ties by previous rank then id.
  const w = closure.words;
  const placed = new Uint32Array(w);
  const done = new Uint8Array(n);
  const order: number[] = [];
  const before = (x: number, y: number): boolean => {
    const rx = problem.prevRank.get(ids[x]!)!;
    const ry = problem.prevRank.get(ids[y]!)!;
    return rx < ry || (rx === ry && ids[x]! < ids[y]!);
  };
  for (let step = 0; step < n; step++) {
    let best = -1;
    for (let x = 0; x < n; x++) {
      if (done[x]) continue;
      let free = true;
      for (let k = 0; k < w && free; k++) if (closure.rows[x * w + k]! & ~placed[k]!) free = false;
      if (free && (best < 0 || before(x, best))) best = x;
    }
    done[best] = 1;
    placed[best >>> 5]! |= 1 << (best & 31);
    order.push(ids[best]!);
  }
  return { ok: true, order, rank: new Map(order.map((id, k) => [id, k])), nodes, open };
}
