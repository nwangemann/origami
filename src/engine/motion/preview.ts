// The preview's geometry: for a step's first phase, the fold line
// clipped to the extent of the moving paper, and the arrow's path from the moving paper's
// centroid to where it lands. Everything is in world terms (meters; plane (x, y) at height h →
// (x·s, base + h·s, −y·s)), so the scene draws it without further maths. Pure.
import { TH } from '../constants.ts';
import {
  PREVIEW_ARROW_HEIGHT,
  PREVIEW_ARROW_SAMPLES,
  PREVIEW_ARROW_START_MS,
  PREVIEW_ARROW_END_MS,
  PREVIEW_DASH,
  PREVIEW_FADE_OUT_FRACTION,
  PREVIEW_GAP,
  PREVIEW_LINE_END_MS,
  PREVIEW_LINE_LIFT,
  PREVIEW_LINE_START_MS,
  PREVIEW_LOOP_CLEARANCE,
  PREVIEW_LOOP_END_MS,
  PREVIEW_LOOP_LENGTH,
  PREVIEW_LOOP_PACE,
  PREVIEW_LOOP_RISE_DEG,
  PREVIEW_LOOP_START_MS,
  PREVIEW_LOOP_TILT_DEG,
  PREVIEW_MOUNTAIN_DASH,
  PREVIEW_MOUNTAIN_DOT,
  PREVIEW_MOUNTAIN_GAP,
} from '../previewConstants.ts';
import { det } from '../geom/iso.ts';
import { planePoly, rankOf, stateBounds, xfOf } from '../state.ts';
import type { FlatState, HingeGroup, Line, Model, Vec2 } from '../types.ts';
import { reflectionAxis } from './classify.ts';
import { smootherstep } from './ease.ts';
import { levelsOf } from './levels.ts';

/** One fold line and its arrow, in world meters. */
export interface FoldPreviewShape {
  kind: 'valley' | 'mountain' | 'turnOver';
  /** A full arrowhead (valley, turn-over) or half of one (mountain). */
  head: 'full' | 'half';
  /** The line's two ends: x0, y0, z0, x1, y1, z1. */
  line: Float64Array;
  /** The line cut into drawn pieces: segment pairs (x, y, z each), in order from the first end. */
  dashes: Float64Array;
  /** The arrow's path, `PREVIEW_ARROW_SAMPLES` points of x, y, z, from its tail to its head. */
  arrow: Float64Array;
  /** Which faces of the paper show under the line and the arrow (to choose an ink that reads). */
  under: { front: boolean; back: boolean };
}

/** Points sampled along the line (each side of it) and the arrow for the faces under them. */
const UNDER_SAMPLES = 12;
/** The line's samples sit this far to each side of it, paper units. */
const UNDER_OFFSET = 0.01;

function insidePoly(poly: readonly Vec2[], x: number, y: number): boolean {
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i]!;
    const q = poly[(i + 1) % poly.length]!;
    if ((q[0] - p[0]) * (y - p[1]) - (q[1] - p[1]) * (x - p[0]) < 0) return false;
  }
  return true;
}

/** Marks the face of the topmost facet over each point (points off the paper are skipped). */
export function facesUnder(
  model: Model,
  state: FlatState,
  pts: readonly Vec2[],
): FoldPreviewShape['under'] {
  const polys = state.leaves.map((id) => [id, planePoly(model.facets, state, id)] as const);
  const under = { front: false, back: false };
  for (const [x, y] of pts) {
    let top = -1;
    let rank = -Infinity;
    for (const [id, poly] of polys) {
      const r = rankOf(state, id);
      if (r > rank && insidePoly(poly, x, y)) {
        rank = r;
        top = id;
      }
    }
    if (top < 0) continue;
    if (det(xfOf(state, top)) > 0) under.front = true;
    else under.back = true;
  }
  return under;
}

/** Sample points beside the line between lo and hi, and on the arrow's path (plane xy). */
export function underPoints(
  line: Line,
  lo: number,
  hi: number,
  arrow: Float64Array,
  s: number,
): Vec2[] {
  const pts: Vec2[] = [];
  const n: Vec2 = [-line.d[1], line.d[0]];
  for (let i = 0; i <= UNDER_SAMPLES; i++) {
    const t = lo + ((hi - lo) * i) / UNDER_SAMPLES;
    for (const side of [-1, 1]) {
      pts.push([
        line.p[0] + line.d[0] * t + n[0] * side * UNDER_OFFSET,
        line.p[1] + line.d[1] * t + n[1] * side * UNDER_OFFSET,
      ]);
    }
  }
  const step = Math.max(1, Math.floor(arrow.length / 3 / UNDER_SAMPLES));
  for (let i = 0; i < arrow.length / 3; i += step) {
    pts.push([arrow[i * 3]! / s, -arrow[i * 3 + 2]! / s]);
  }
  return pts;
}

/** True when step `j`'s first phase is a fold the preview can show (a hinge or a turn-over). */
export function hasPreview(model: Model, j: number): boolean {
  const tr = model.steps[j]?.phases[0]?.transition;
  if (!tr) return false;
  return (
    tr.kind === 'hinge' ||
    tr.kind === 'hinges' ||
    (tr.kind === 'global' && tr.motion === 'turnOver')
  );
}

/** The line cut into dashes (valley) or dash-dot (mountain) from `a` to `b` (world points). */
function cutLine(
  a: readonly [number, number, number],
  b: readonly [number, number, number],
  unit: number,
  pattern: readonly number[],
): Float64Array {
  const total = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const out: number[] = [];
  let at = 0;
  let k = 0;
  const point = (t: number): number[] => [
    a[0] + ((b[0] - a[0]) * t) / total,
    a[1] + ((b[1] - a[1]) * t) / total,
    a[2] + ((b[2] - a[2]) * t) / total,
  ];
  while (at < total) {
    const len = pattern[k % pattern.length]! * unit;
    if (k % 2 === 0) out.push(...point(at), ...point(Math.min(total, at + len)));
    at += len;
    k++;
  }
  return Float64Array.from(out);
}

/** Area-weighted centroid of convex polygons. */
function centroidOf(polys: readonly (readonly Vec2[])[]): Vec2 {
  let area = 0;
  let cx = 0;
  let cy = 0;
  for (const poly of polys) {
    const o = poly[0]!;
    for (let i = 1; i + 1 < poly.length; i++) {
      const p = poly[i]!;
      const q = poly[i + 1]!;
      const a = ((p[0] - o[0]) * (q[1] - o[1]) - (q[0] - o[0]) * (p[1] - o[1])) / 2;
      area += a;
      cx += (a * (o[0] + p[0] + q[0])) / 3;
      cy += (a * (o[1] + p[1] + q[1])) / 3;
    }
  }
  return area === 0 ? polys[0]![0]! : [cx / area, cy / area];
}

export interface Frame {
  s: number;
  base: number;
  /** Stack height at the line, paper units. */
  top: number;
}

const world = (f: Frame, x: number, y: number, h: number): [number, number, number] => [
  x * f.s,
  f.base + h * f.s,
  -y * f.s,
];

/** A quadratic arc over the paper from `a` to `b`, peaking `height` above the line's own height. */
export function arcArrow(f: Frame, a: Vec2, b: Vec2, height = PREVIEW_ARROW_HEIGHT): Float64Array {
  const out = new Float64Array(PREVIEW_ARROW_SAMPLES * 3);
  const h = f.top + PREVIEW_LINE_LIFT;
  for (let i = 0; i < PREVIEW_ARROW_SAMPLES; i++) {
    const t = i / (PREVIEW_ARROW_SAMPLES - 1);
    const u = 1 - t;
    // The control point is raised so the apex of the curve is `height` above h.
    const x = u * u * a[0] + 2 * u * t * ((a[0] + b[0]) / 2) + t * t * b[0];
    const y = u * u * a[1] + 2 * u * t * ((a[1] + b[1]) / 2) + t * t * b[1];
    const z = h + 4 * u * t * height;
    out.set(world(f, x, y, z), i * 3);
  }
  return out;
}

/**
 * A looped arrow across the axis: up from the side the paper lifts, once round the way the paper
 * rolls, and down on the other side. Its heading turns steadily, fastest half way, so the ends run
 * nearly straight into the loop. It lies in one plane that leans back along the axis: every step is
 * seen from in front (−y) and above, and the loop is then seen almost square on, as a circle.
 */
function loopArrow(f: Frame, c: Vec2, across: Vec2, extent: number): Float64Array {
  const n = PREVIEW_ARROW_SAMPLES;
  const rise = (PREVIEW_LOOP_RISE_DEG * Math.PI) / 180;
  const step = (PREVIEW_LOOP_LENGTH * extent) / (n - 1);
  // In the plane: `u` the way across, `v` up it. The heading is taken at the middle of each piece.
  const u = new Float64Array(n);
  const v = new Float64Array(n);
  for (let i = 1; i < n; i++) {
    const t = (i - 0.5) / (n - 1);
    const heading = rise - 2 * (Math.PI + rise) * smootherstep(t);
    u[i] = u[i - 1]! + step * Math.cos(heading);
    v[i] = v[i - 1]! + step * Math.sin(heading);
  }
  const low = Math.min(...v);
  const midU = u[n - 1]! / 2;
  const midV = (low + Math.max(...v)) / 2;
  const tilt = (PREVIEW_LOOP_TILT_DEG * Math.PI) / 180;
  const h = f.top + PREVIEW_LINE_LIFT + PREVIEW_LOOP_CLEARANCE;
  // Along the axis, away from the viewer.
  const away: Vec2 = across[0] >= 0 ? [-across[1], across[0]] : [across[1], -across[0]];
  const out = new Float64Array(n * 3);
  for (let i = 0; i < n; i++) {
    const s = u[i]! - midU;
    const back = (v[i]! - midV) * Math.cos(tilt);
    const x = c[0] + across[0] * s + away[0] * back;
    const y = c[1] + across[1] * s + away[1] * back;
    out.set(world(f, x, y, h + (v[i]! - low) * Math.sin(tilt)), i * 3);
  }
  return out;
}

/** Extent of `line`'s intersection with the points' spread along the line: [tMin, tMax]. */
function clip(line: Line, pts: readonly Vec2[]): [number, number] {
  let lo = Infinity;
  let hi = -Infinity;
  for (const p of pts) {
    const t = (p[0] - line.p[0]) * line.d[0] + (p[1] - line.p[1]) * line.d[1];
    lo = Math.min(lo, t);
    hi = Math.max(hi, t);
  }
  return [lo, hi];
}

export function lineShape(
  f: Frame,
  line: Line,
  pts: readonly Vec2[],
  kind: 'valley' | 'mountain' | 'turnOver',
): Pick<FoldPreviewShape, 'line' | 'dashes'> & { lo: number; hi: number } {
  const [lo, hi] = clip(line, pts);
  const h = f.top + PREVIEW_LINE_LIFT;
  const a = world(f, line.p[0] + line.d[0] * lo, line.p[1] + line.d[1] * lo, h);
  const b = world(f, line.p[0] + line.d[0] * hi, line.p[1] + line.d[1] * hi, h);
  const pattern =
    kind === 'mountain'
      ? [PREVIEW_MOUNTAIN_DASH, PREVIEW_MOUNTAIN_GAP, PREVIEW_MOUNTAIN_DOT, PREVIEW_MOUNTAIN_GAP]
      : [PREVIEW_DASH, PREVIEW_GAP];
  return { line: Float64Array.of(...a, ...b), dashes: cutLine(a, b, f.s, pattern), lo, hi };
}

/** The preview for one hinge group: the crease of the moving paper and an arc over it. */
function hingeShape(model: Model, j: number, g: HingeGroup, f: Frame): FoldPreviewShape {
  const from = model.steps[j]!.phases[0]!.from;
  const polys = g.moving.map((id) => planePoly(model.facets, from, id));
  const c0 = centroidOf(polys);
  const n: Vec2 = [-g.line.d[1], g.line.d[0]];
  const d = (c0[0] - g.line.p[0]) * n[0] + (c0[1] - g.line.p[1]) * n[1];
  const c1: Vec2 = [c0[0] - 2 * d * n[0], c0[1] - 2 * d * n[1]];
  const { lo, hi, ...drawn } = lineShape(f, g.line, polys.flat(), g.mv);
  const arrow = arcArrow(f, c0, c1);
  return {
    kind: g.mv,
    head: g.mv === 'valley' ? 'full' : 'half',
    ...drawn,
    arrow,
    under: facesUnder(model, from, underPoints(g.line, lo, hi, arrow, f.s)),
  };
}

/**
 * The previews of step `j`'s first phase, one per hinge group, or none when the phase is
 * not a hinge or a turn-over. `sheetMeters` and `baseMeters` are the paper mesh's layout numbers.
 */
export function stepPreview(
  model: Model,
  j: number,
  sheetMeters: number,
  baseMeters: number,
): FoldPreviewShape[] {
  if (!hasPreview(model, j)) return [];
  const phase = model.steps[j]!.phases[0]!;
  const tr = phase.transition;
  const levels = levelsOf(model, phase.from);
  let maxLevel = 0;
  for (const l of levels.values()) maxLevel = Math.max(maxLevel, l);
  const f: Frame = { s: sheetMeters, base: baseMeters, top: maxLevel * TH };
  if (tr.kind === 'hinge') return [hingeShape(model, j, tr.group, f)];
  if (tr.kind === 'hinges') return tr.groups.map((g) => hingeShape(model, j, g, f));
  if (tr.kind !== 'global') return [];
  // Turn-over: the axis across the whole sheet, a looped arrow across it.
  const axis = reflectionAxis(tr.move);
  if (!axis) return [];
  const all: Vec2[] = [];
  for (const id of phase.from.leaves) {
    all.push(...planePoly(model.facets, phase.from, id));
  }
  const [x0, y0, x1, y1] = stateBounds(model.facets, phase.from);
  const c: Vec2 = [(x0 + x1) / 2, (y0 + y1) / 2];
  // From the side the turn lifts (left of the axis) toward the other.
  const across: Vec2 = [axis.d[1], -axis.d[0]];
  const { lo, hi, ...drawn } = lineShape(f, axis, all, 'turnOver');
  const arrow = loopArrow(f, c, across, (x1 - x0 + y1 - y0) / 2);
  return [
    {
      kind: 'turnOver',
      head: 'full',
      ...drawn,
      arrow,
      under: facesUnder(model, phase.from, underPoints(axis, lo, hi, arrow, f.s)),
    },
  ];
}

/** What the preview shows at a moment: how much of the line is drawn, and the opacity. */
export interface PreviewLook {
  /** Milliseconds into the hold, which `arrowDrawn` reads. */
  hold: number;
  line: number;
  opacity: number;
}

/** The share of `a`..`b` (ms) that has passed at `ms`, 0..1. */
const passed = (ms: number, a: number, b: number): number =>
  Math.min(1, Math.max(0, (ms - a) / (b - a)));

/**
 * The preview at `holdMs` into the hold (0..800) and progress `f` through the fold: the
 * line draws over 0–350 ms, the arrow after it (`arrowDrawn`), both hold to 800, then fade over the
 * first 40% of the fold (`fadeOut`: a shorter share for the lines of a fold that turns paper over
 * early).
 */
export function previewLook(
  holdMs: number,
  f: number,
  out: PreviewLook,
  fadeOut = PREVIEW_FADE_OUT_FRACTION,
): PreviewLook {
  out.hold = holdMs;
  out.line = smootherstep(passed(holdMs, PREVIEW_LINE_START_MS, PREVIEW_LINE_END_MS));
  const fade = Math.min(1, Math.max(0, f / fadeOut));
  out.opacity = (1 - smootherstep(fade)) * Math.min(1, out.line * 3);
  return out;
}

/**
 * How much of an arrow's path is drawn at `holdMs` into the hold, 0..1. A turn-over's loop draws
 * over a longer span, slower at its ends and round the loop, so that its head never spins there.
 */
export function arrowDrawn(kind: FoldPreviewShape['kind'], holdMs: number): number {
  if (kind !== 'turnOver')
    return smootherstep(passed(holdMs, PREVIEW_ARROW_START_MS, PREVIEW_ARROW_END_MS));
  const t = passed(holdMs, PREVIEW_LOOP_START_MS, PREVIEW_LOOP_END_MS);
  return t - (PREVIEW_LOOP_PACE * Math.sin(4 * Math.PI * t)) / (4 * Math.PI);
}
