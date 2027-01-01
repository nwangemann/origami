// The lines and arrows shown before a fold that is not one flap on one line (a squash, a reverse
// fold, a collapse, a petal fold): every crease the fold folds that lies in sight on the paper at
// rest, valley or mountain as seen from above, and an arrow for the point that travels farthest.
// All of it is read from the two flat states the fold joins. Pure.
import { TH } from '../constants.ts';
import {
  CREASE_LINES_ARROW_RISE,
  CREASE_LINES_JOIN,
  CREASE_LINES_MAX_ARROWS,
  CREASE_LINES_MIN_LENGTH,
  CREASE_LINES_MIN_SEEN,
  CREASE_LINES_MIN_TRAVEL,
  CREASE_LINES_SAMPLES,
  PREVIEW_ARROW_HEIGHT,
} from '../previewConstants.ts';
import { apply, det } from '../geom/iso.ts';
import { facetOf, planePoly, rankOf, xfOf } from '../state.ts';
import type { FlatState, Line, Model, Mv, Phase, Vec2 } from '../types.ts';
import { levelsOf } from './levels.ts';
import {
  arcArrow,
  facesUnder,
  lineShape,
  underPoints,
  type FoldPreviewShape,
  type Frame,
} from './preview.ts';

/** A line or an arrow of a fold's guide: `line` is false for an arrow that stands alone. */
export interface CreaseLine {
  shape: FoldPreviewShape;
  line: boolean;
  arrow: boolean;
  /** The arrow lies beside the paper, not on it: the camera takes it in too. */
  beside?: boolean;
}

/** The phase whose creases are shown before step `j`: its first, when solved or guided and flat. */
export function creasePhase(model: Model, j: number): Phase | null {
  const phase = model.steps[j]?.phases[0];
  if (!phase) return null;
  const k = phase.transition.kind;
  if (k !== 'solved' && k !== 'guided') return null;
  if (phase.from.shape || phase.to.shape) return null;
  return phase;
}

/** The leaf of `state` that facet `id` is, or was cut from; null when the state has neither. */
function leafIn(model: Model, state: FlatState, id: number): number | null {
  let at: number | null = id;
  while (at !== null && !state.xf.has(at)) at = facetOf(model.facets, at).parent;
  return at;
}

/** A crease's angle in `state` (as `deriveAngle`), read through the leaves the state has. */
function angleIn(model: Model, state: FlatState, f: number, g: number): number {
  const lf = leafIn(model, state, f);
  const lg = leafIn(model, state, g);
  if (lf === null || lg === null || lf === lg) return 0;
  const uf = det(xfOf(state, lf)) > 0;
  const ug = det(xfOf(state, lg)) > 0;
  if (uf === ug) return 0;
  const [u, w] = uf ? [lf, lg] : [lg, lf];
  return rankOf(state, u) < rankOf(state, w) ? 180 : -180;
}

function insidePoly(poly: readonly Vec2[], x: number, y: number): boolean {
  let sign = 0;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i]!;
    const q = poly[(i + 1) % poly.length]!;
    const c = (q[0] - p[0]) * (y - p[1]) - (q[1] - p[1]) * (x - p[0]);
    if (Math.abs(c) < 1e-12) continue;
    if (sign === 0) sign = Math.sign(c);
    else if (Math.sign(c) !== sign) return false;
  }
  return true;
}

/** A piece of a line in sight: its span along the line, on the line's own key. */
interface Piece {
  line: Line;
  mv: Mv;
  lo: number;
  hi: number;
}

const SIDE = 0.004;

/** The canonical line through two plane points: a direction in the upper half plane. */
function lineThrough(a: Vec2, b: Vec2): Line {
  let dx = b[0] - a[0];
  let dy = b[1] - a[1];
  const len = Math.hypot(dx, dy);
  dx /= len;
  dy /= len;
  if (dy < -1e-9 || (Math.abs(dy) <= 1e-9 && dx < 0)) {
    dx = -dx;
    dy = -dy;
  }
  // The point of the line nearest the origin, so that pieces of one line share it.
  const t = a[0] * dx + a[1] * dy;
  return { p: [a[0] - dx * t, a[1] - dy * t], d: [dx, dy] };
}

const r4 = (x: number): number => Math.round(x * 1e4) + 0;
const keyOf = (l: Line, mv: Mv): string =>
  `${mv}:${r4(l.d[0])}:${r4(l.d[1])}:${r4(l.p[0])}:${r4(l.p[1])}`;

/** The creases the phase folds that lie uncovered on the paper before it, as merged lines. */
function seenLines(model: Model, phase: Phase): Piece[] {
  const { from, to } = phase;
  const polys = from.leaves.map(
    (id) => [id, planePoly(model.facets, from, id), rankOf(from, id)] as const,
  );
  const topAt = (x: number, y: number): number => {
    let top = -1;
    let rank = -Infinity;
    for (const [id, poly, r] of polys) {
      if (r > rank && insidePoly(poly, x, y)) {
        rank = r;
        top = id;
      }
    }
    return top;
  };
  const byLine = new Map<string, Piece[]>();
  for (const c of model.creases) {
    const [f, g] = c.facets;
    const a0 = angleIn(model, from, f, g);
    const a1 = angleIn(model, to, f, g);
    // Only a crease that the fold folds: one that opens, or one that turns inside out, has no line.
    if (a0 !== 0 || a1 === 0) continue;
    const lf = leafIn(model, from, f);
    const lg = leafIn(model, from, g);
    if (lf === null || lg === null) continue;
    const m = xfOf(from, lf);
    const a = apply(m, c.a);
    const b = apply(m, c.b);
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len < 1e-9) continue;
    const line = lineThrough(a, b);
    const n: Vec2 = [-line.d[1], line.d[0]];
    let seen = 0;
    let first = -1;
    let last = -1;
    for (let i = 0; i < CREASE_LINES_SAMPLES; i++) {
      const t = (i + 0.5) / CREASE_LINES_SAMPLES;
      const x = a[0] + (b[0] - a[0]) * t;
      const y = a[1] + (b[1] - a[1]) * t;
      const t1 = topAt(x + n[0] * SIDE, y + n[1] * SIDE);
      const t2 = topAt(x - n[0] * SIDE, y - n[1] * SIDE);
      if ((t1 === lf || t1 === lg) && (t2 === lf || t2 === lg)) {
        seen++;
        if (first < 0) first = i;
        last = i;
      }
    }
    if (seen / CREASE_LINES_SAMPLES < CREASE_LINES_MIN_SEEN) continue;
    // Seen from above: a valley of the paper's front is a mountain where the back is up.
    const up = det(m) > 0;
    const mv: Mv = a1 > 0 === up ? 'valley' : 'mountain';
    const ta = a[0] * line.d[0] + a[1] * line.d[1];
    const tb = b[0] * line.d[0] + b[1] * line.d[1];
    const at = (i: number): number => ta + ((tb - ta) * i) / CREASE_LINES_SAMPLES;
    const lo = Math.min(at(first), at(last + 1));
    const hi = Math.max(at(first), at(last + 1));
    const key = keyOf(line, mv);
    const list = byLine.get(key) ?? [];
    list.push({ line, mv, lo, hi });
    byLine.set(key, list);
  }
  const out: Piece[] = [];
  for (const list of byLine.values()) {
    const inOrder = list.toSorted((p, q) => p.lo - q.lo);
    let cur = { ...inOrder[0]! };
    for (const p of inOrder.slice(1)) {
      if (p.lo <= cur.hi + CREASE_LINES_JOIN) cur.hi = Math.max(cur.hi, p.hi);
      else {
        out.push(cur);
        cur = { ...p };
      }
    }
    out.push(cur);
  }
  return out
    .filter((p) => p.hi - p.lo >= CREASE_LINES_MIN_LENGTH)
    .toSorted((p, q) => q.hi - q.lo - (p.hi - p.lo));
}

const near = (p: Vec2, q: Vec2): boolean => Math.hypot(p[0] - q[0], p[1] - q[1]) < 1e-4;

/** Where the points that travel farthest start and land (plane space), farthest first. */
function travels(model: Model, phase: Phase): [Vec2, Vec2][] {
  const { from, to } = phase;
  const found: { a: Vec2; b: Vec2; d: number }[] = [];
  let still = Infinity;
  for (const id of to.leaves) {
    const leaf = leafIn(model, from, id);
    if (leaf === null) return [];
    const m0 = xfOf(from, leaf);
    const m1 = xfOf(to, id);
    for (const v of facetOf(model.facets, id).poly) {
      const a = apply(m0, v);
      const b = apply(m1, v);
      const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
      still = Math.min(still, d);
      found.push({ a, b, d });
    }
  }
  // With no paper left where it lay, nothing says which point moved.
  if (still > 1e-6) return [];
  const ranked = found.toSorted((p, q) => q.d - p.d);
  const far = ranked[0]?.d ?? 0;
  if (far < CREASE_LINES_MIN_TRAVEL) return [];
  // Points that go the same way together share one arrow, from the middle of where they start.
  const groups: { way: Vec2; starts: Vec2[] }[] = [];
  for (const { a, b, d } of ranked) {
    if (d < far - 1e-6) break;
    const way: Vec2 = [b[0] - a[0], b[1] - a[1]];
    const group = groups.find((g) => near(g.way, way));
    if (!group) groups.push({ way, starts: [a] });
    else if (!group.starts.some((p) => near(p, a))) group.starts.push(a);
  }
  return groups.slice(0, CREASE_LINES_MAX_ARROWS).map(({ way, starts }): [Vec2, Vec2] => {
    const x = starts.reduce((s, p) => s + p[0], 0) / starts.length;
    const y = starts.reduce((s, p) => s + p[1], 0) / starts.length;
    return [
      [x, y],
      [x + way[0], y + way[1]],
    ];
  });
}

/** How high an arrow between two plane points rises. */
const riseOf = ([a, b]: [Vec2, Vec2]): number =>
  Math.min(PREVIEW_ARROW_HEIGHT, CREASE_LINES_ARROW_RISE * Math.hypot(b[0] - a[0], b[1] - a[1]));

/**
 * The lines and arrows of step `j`'s fold on the paper at rest before it, longest line first; none
 * when its first phase is a hinge or a turn-over (`stepPreview` shows those) or opens a shape.
 */
export function stepCreaseLines(
  model: Model,
  j: number,
  sheetMeters: number,
  baseMeters: number,
): CreaseLine[] {
  const phase = creasePhase(model, j);
  if (!phase) return [];
  let maxLevel = 0;
  for (const l of levelsOf(model, phase.from).values()) maxLevel = Math.max(maxLevel, l);
  const f: Frame = { s: sheetMeters, base: baseMeters, top: maxLevel * TH };
  const lines = seenLines(model, phase);
  const arrows = travels(model, phase);
  const out: CreaseLine[] = [];
  const none = new Float64Array(0);
  const count = Math.max(lines.length, arrows.length);
  for (let i = 0; i < count; i++) {
    const piece = lines[i];
    const travel = arrows[i];
    const arrow = travel ? arcArrow(f, travel[0], travel[1], riseOf(travel)) : none;
    if (piece) {
      const ends: Vec2[] = [
        [
          piece.line.p[0] + piece.line.d[0] * piece.lo,
          piece.line.p[1] + piece.line.d[1] * piece.lo,
        ],
        [
          piece.line.p[0] + piece.line.d[0] * piece.hi,
          piece.line.p[1] + piece.line.d[1] * piece.hi,
        ],
      ];
      const { lo, hi, ...drawn } = lineShape(f, piece.line, ends, piece.mv);
      out.push({
        shape: {
          kind: piece.mv,
          head: 'full',
          ...drawn,
          arrow,
          under: facesUnder(model, phase.from, underPoints(piece.line, lo, hi, arrow, f.s)),
        },
        line: true,
        arrow: travel !== undefined,
      });
    } else if (travel) {
      const [a, b] = travel;
      const line = lineThrough(a, b);
      out.push({
        shape: {
          kind: 'valley',
          head: 'full',
          line: none,
          dashes: none,
          arrow,
          under: facesUnder(model, phase.from, underPoints(line, 0, 0, arrow, f.s)),
        },
        line: false,
        arrow: true,
      });
    }
  }
  return out;
}

/** True when step `j` has a line or an arrow of this kind to show before it. */
export const hasCreaseLines = (model: Model, j: number): boolean =>
  stepCreaseLines(model, j, 1, 0).length > 0;
