// The scene's text description: one or two sentences per step, generated from
// the step's operations and the engine's states, never written by hand. The canvas carries it as
// its accessible name, so a screen reader hears what the paper does while the instruction says
// what the folder should do. Plain TypeScript over engine data: no React, three or DOM.
import { isHandle } from '../engine/box.ts';
import { apply, det, isoEquals } from '../engine/geom/iso.ts';
import { reflectPoint, side } from '../engine/geom/line.ts';
import { area, containsPoint, overlaps } from '../engine/geom/poly.ts';
import { dist, sub } from '../engine/geom/vec.ts';
import { facetOf, planePoly, rankOf, xfOf } from '../engine/state.ts';
import type { FlatState, LayerSelect, Line, Model, Op, Phase, Vec2 } from '../engine/types.ts';
import { DESCRIBE } from '../design/pages.ts';

/** One part of a sentence: "[The front layer's] [lower-left] [edge] [folds] [in to the center line]". */
interface Clause {
  /** Whose part it is ("the front layer's"), or '' for the paper itself. */
  owner: string;
  /** Where the part is ("lower-left"), or '' for the whole paper. */
  region: string;
  /** What it is ("edge", "corner", "half", "flap", "point"); '' for a whole-paper sentence. */
  noun: string;
  /** The verb in the singular ("folds"). */
  verb: string;
  /** Where it goes ("in to the center line"), or ''. */
  rest: string;
  /** The same part folds back again in the same step ("then unfolds"). */
  thenUnfolds?: boolean;
}

/** Everything about one state that the sentences measure against. */
interface Frame {
  hull: Vec2[];
  center: Vec2;
  half: Vec2;
  tol: number;
}

// --- Geometry --------------------------------------------------------------------------------

/** Every vertex of every leaf, in plane space. */
function points(model: Model, s: FlatState, ids: readonly number[] = s.leaves): Vec2[] {
  const out: Vec2[] = [];
  for (const id of ids) out.push(...planePoly(model.facets, s, id));
  return out;
}

const turn = (o: Vec2, a: Vec2, b: Vec2): number =>
  (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);

/**
 * Points on one upright line can differ by rounding: the hull sorts them as one line, or its walk
 * round them would double back and lose a corner.
 */
const column = (p: Vec2): number => Math.round(p[0] / DESCRIBE.moveTol);

/** Convex hull, counter-clockwise, without collinear or repeated points. */
function hull(pts: Vec2[], tol: number): Vec2[] {
  const sorted = pts.toSorted((a, b) => column(a) - column(b) || a[1] - b[1]);
  const chain = (list: Vec2[]): Vec2[] => {
    const out: Vec2[] = [];
    for (const p of list) {
      while (out.length >= 2 && turn(out[out.length - 2]!, out[out.length - 1]!, p) <= tol * tol)
        out.pop();
      out.push(p);
    }
    out.pop();
    return out;
  };
  return [...chain(sorted), ...chain(sorted.toReversed())];
}

/**
 * The outline of `s`, measured from the center and extent of `ref` (the step's first state), so
 * a step's second fold names places as its first did, even though the outline has changed.
 */
function frameOf(model: Model, s: FlatState, ref: FlatState = s): Frame {
  const own = points(model, s);
  const pts = ref === s ? own : points(model, ref);
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const [x, y] of pts) {
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x);
    y1 = Math.max(y1, y);
  }
  const tol = DESCRIBE.pointTol * Math.max(x1 - x0, y1 - y0);
  return {
    hull: hull(own, tol),
    center: [(x0 + x1) / 2, (y0 + y1) / 2],
    half: [Math.max(tol, (x1 - x0) / 2), Math.max(tol, (y1 - y0) / 2)],
    tol,
  };
}

/** Leaves whose place changes between two states. */
const movingLeaves = (from: FlatState, to: FlatState): number[] =>
  from.leaves.filter((id) => !isoEquals(xfOf(from, id), xfOf(to, id), DESCRIBE.moveTol));

/** Area-weighted center of a set of leaves. */
function centerOf(model: Model, s: FlatState, ids: readonly number[]): Vec2 {
  let x = 0;
  let y = 0;
  let w = 0;
  for (const id of ids) {
    const poly = planePoly(model.facets, s, id);
    const a = Math.max(area(poly), 1e-12);
    for (const p of poly) {
      x += (p[0] * a) / poly.length;
      y += (p[1] * a) / poly.length;
    }
    w += a;
  }
  return w > 0 ? [x / w, y / w] : [0, 0];
}

function onSegment(p: Vec2, a: Vec2, b: Vec2, tol: number): boolean {
  const ab = sub(b, a);
  const l2 = ab[0] * ab[0] + ab[1] * ab[1];
  if (l2 === 0) return dist(p, a) < tol;
  const t = ((p[0] - a[0]) * ab[0] + (p[1] - a[1]) * ab[1]) / l2;
  if (t < -0.01 || t > 1.01) return false;
  return dist(p, [a[0] + ab[0] * t, a[1] + ab[1] * t]) < tol;
}

// --- Words -----------------------------------------------------------------------------------

/** The axis words of a point seen from the frame's center: [up/down, left/right]. */
function axes(f: Frame, p: Vec2, z: number = DESCRIBE.centerFrac): [number, number] {
  const dx = (p[0] - f.center[0]) / f.half[0];
  const dy = (p[1] - f.center[1]) / f.half[1];
  return [dy > z ? 1 : dy < -z ? -1 : 0, dx > z ? 1 : dx < -z ? -1 : 0];
}

/** "top", "left"…: the one side a flap lies toward (the larger of its two offsets). */
function side1(f: Frame, p: Vec2): string {
  const dx = (p[0] - f.center[0]) / f.half[0];
  const dy = (p[1] - f.center[1]) / f.half[1];
  if (Math.abs(dx) >= Math.abs(dy)) return dx > 0 ? 'right' : 'left';
  return dy > 0 ? 'top' : 'bottom';
}

/** "top-left", "bottom", "right"…: where a corner, point or half lies. */
function place(f: Frame, p: Vec2, z?: number): string {
  const [v, h] = axes(f, p, z);
  const vs = v > 0 ? 'top' : v < 0 ? 'bottom' : '';
  const hs = h > 0 ? 'right' : h < 0 ? 'left' : '';
  return vs && hs ? `${vs}-${hs}` : vs || hs || 'middle';
}

/**
 * Where a corner of the outline lies, as `place`, but the one highest or lowest corner is "top" or
 * "bottom" wherever the outline's middle is, unless it is also the farthest to a side.
 */
function cornerPlace(f: Frame, p: Vec2): string {
  const others = f.hull.filter((q) => dist(p, q) >= f.tol);
  const apart = (k: 0 | 1, sign: 1 | -1): boolean =>
    others.every((q) => sign * (p[k] - q[k]) > f.tol);
  const between =
    others.some((q) => q[0] < p[0] - f.tol) && others.some((q) => q[0] > p[0] + f.tol);
  if (between && apart(1, 1)) return 'top';
  if (between && apart(1, -1)) return 'bottom';
  return place(f, p);
}

/** "upper-left", "bottom"…: where an edge lies. */
function edgePlace(f: Frame, p: Vec2): string {
  const [v, h] = axes(f, p);
  const hs = h > 0 ? 'right' : h < 0 ? 'left' : '';
  if (v !== 0 && hs) return `${v > 0 ? 'upper' : 'lower'}-${hs}`;
  return v > 0 ? 'top' : v < 0 ? 'bottom' : hs || 'middle';
}

/** "up", "down and to the left"…: which way a move goes. */
function heading(v: Vec2): string {
  const l = Math.hypot(v[0], v[1]);
  if (l === 0) return '';
  const k = DESCRIBE.headingFrac * l;
  const vs = v[1] > k ? 'up' : v[1] < -k ? 'down' : '';
  const hs = v[0] > k ? 'to the right' : v[0] < -k ? 'to the left' : '';
  return vs && hs ? `${vs} and ${hs}` : vs || hs;
}

function opposite(where: string): string {
  const swap: Record<string, string> = {
    top: 'bottom',
    bottom: 'top',
    left: 'right',
    right: 'left',
    upper: 'lower',
    lower: 'upper',
  };
  return where
    .split('-')
    .map((w) => swap[w] ?? w)
    .join('-');
}

function ownerOf(layers: LayerSelect): string {
  if (layers === 'top') return "the front layer's";
  if (layers === 'bottom') return "the bottom layer's";
  if (layers === 'all') return '';
  if ('top' in layers)
    return layers.top === 1 ? "the front layer's" : `the front ${layers.top} layers'`;
  return '';
}

const PLURAL: Record<string, string> = {
  corner: 'corners',
  edge: 'edges',
  flap: 'flaps',
  half: 'halves',
  point: 'points',
};

/** "folds" → "fold", "folds behind" → "fold behind". */
const pluralVerb = (verb: string): string => verb.replace(/^(\w+)s\b/, '$1');

const capital = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

function sentence(c: Clause, regions: string[] = [c.region], many = regions.length > 1): string {
  const noun = many ? (PLURAL[c.noun] ?? c.noun) : c.noun;
  const where = regions.join(' and ');
  let subject: string;
  if (!c.noun) subject = c.owner || 'the paper';
  else if (c.noun === 'half' && !c.owner) subject = `the ${where} ${noun} of the paper`;
  else subject = `${c.owner || 'the'} ${where} ${noun}`;
  const verb = many ? pluralVerb(c.verb) : c.verb;
  const then = c.thenUnfolds ? `, then ${many ? 'unfold' : 'unfolds'}` : '';
  return `${capital([subject, verb, c.rest].filter(Boolean).join(' '))}${then}.`;
}

// --- Clauses per operation -------------------------------------------------------------------

type FoldOp = Extract<Op, { kind: 'fold' | 'foldUnfold' | 'tuck' }>;

/** True when the outline turns by less than a square corner does at its corner `p`. */
function blunt(f: Frame, p: Vec2): boolean {
  const i = f.hull.findIndex((q) => dist(p, q) < f.tol);
  if (i < 0) return false;
  const a = sub(f.hull[(i + f.hull.length - 1) % f.hull.length]!, f.hull[i]!);
  const b = sub(f.hull[(i + 1) % f.hull.length]!, f.hull[i]!);
  const cos = (a[0] * b[0] + a[1] * b[1]) / (Math.hypot(a[0], a[1]) * Math.hypot(b[0], b[1]) || 1);
  return cos < Math.cos((DESCRIBE.bluntDeg * Math.PI) / 180);
}

/** Where the middle of the sheet lies in a state. */
function sheetCenter(model: Model, s: FlatState): Vec2 {
  const o = model.landmarks.get('O')!;
  const id = s.leaves.find((leaf) => containsPoint(facetOf(model.facets, leaf).poly, o))!;
  return apply(xfOf(s, id), o);
}

function foldClause(model: Model, ph: Phase, op: FoldOp, ref: FlatState): Clause | null {
  const moving = movingLeaves(ph.from, ph.to);
  if (moving.length === 0) return null;
  const f = frameOf(model, ph.from, ref);
  const line: Line = op.line;
  const sign = op.side === 'left' ? 1 : -1;
  const onLine = f.hull.filter((p) => Math.abs(side(line, p)) < f.tol);
  const ahead = f.hull.filter((p) => sign * side(line, p) > f.tol);
  const throughCenter = Math.abs(side(line, f.center)) < f.tol;
  const owner = ownerOf(op.layers);
  const behind = op.mv === 'mountain';
  const verb = behind ? 'folds behind' : 'folds';
  const tuck = op.kind === 'tuck' ? ' and tucks into the pocket' : '';
  const base = { owner, verb, thenUnfolds: false };
  const mirror = (p: Vec2): Vec2 => reflectPoint(line, p);
  const isCorner = (p: Vec2): Vec2 | undefined => f.hull.find((q) => dist(p, q) < f.tol);
  const onEdge = (p: Vec2): [Vec2, Vec2] | null => {
    for (let i = 0; i < f.hull.length; i++) {
      const a = f.hull[i]!;
      const b = f.hull[(i + 1) % f.hull.length]!;
      if (onSegment(p, a, b, f.tol)) return [a, b];
    }
    return null;
  };
  // A center line the point was not already on.
  const onCenterLine = (p: Vec2, was: Vec2): boolean =>
    (Math.abs(p[0] - f.center[0]) < f.tol && Math.abs(was[0] - f.center[0]) >= f.tol) ||
    (Math.abs(p[1] - f.center[1]) < f.tol && Math.abs(was[1] - f.center[1]) >= f.tol);

  if ('through' in (typeof op.layers === 'object' ? op.layers : {})) {
    // A named flap: say where it is and which way it goes.
    const c0 = centerOf(model, ph.from, moving);
    const c1 = centerOf(model, ph.to, moving);
    // Named by the side of its own hinge it lies on: a wing above a level hinge is the top flap,
    // wherever the neck and tail put the middle of the outline. On a slanting hinge that side is
    // the wrong word (a right horn lies to the left of its own), so a flap that stays on one side
    // of the outline is named by that side.
    const foot = mirror(c0);
    const slanting = Math.min(Math.abs(c0[0] - foot[0]), Math.abs(c0[1] - foot[1])) > f.tol;
    const from0 = c0[0] - f.center[0];
    const stays = Math.min(Math.abs(from0), Math.abs(c1[0] - f.center[0])) > f.tol;
    const oneSide = slanting && stays && from0 > 0 === c1[0] > f.center[0];
    const hinge: Vec2 = [(c0[0] + foot[0]) / 2, (c0[1] + foot[1]) / 2];
    return {
      ...base,
      owner: '',
      region: oneSide ? (from0 > 0 ? 'right' : 'left') : side1({ ...f, center: hinge }, c0),
      noun: 'flap',
      verb: 'folds',
      rest: `${heading(sub(c1, c0))}${behind ? ' behind' : ''}${tuck}`,
    };
  }
  // The outline's corner may belong to a layer that stays (a strip folded up off a lower corner).
  const moves = points(model, ph.from, moving);
  const own = ahead.length === 1 && moves.some((p) => dist(p, ahead[0]!) < f.tol);
  // The sheet's own center, wherever the corners already folded in have left the outline's middle.
  const toCenter =
    own &&
    !owner &&
    [f.center, sheetCenter(model, ph.from)].some((p) => dist(mirror(ahead[0]!), p) < f.tol);
  if (own && (onLine.length !== 1 || toCenter)) {
    // A corner: the line cuts across it, or runs from corner to corner, or a corner folded before
    // it meets the line's end and it goes in to the same center.
    const v = ahead[0]!;
    const to = mirror(v);
    const at = isCorner(to);
    const edge = at ? null : onEdge(to);
    let rest: string;
    // A blunt corner of the outline is the end of an edge to the eye, not a corner to aim at.
    if (at && blunt(f, at)) rest = `to the ${edgePlace(f, at)} edge`;
    else if (at) rest = `to the ${cornerPlace(f, at)} corner`;
    else if (toCenter) rest = 'to the center';
    else if (edge)
      rest = `to the ${edgePlace(f, [(edge[0][0] + edge[1][0]) / 2, (edge[0][1] + edge[1][1]) / 2])} edge`;
    else if (onCenterLine(to, v)) rest = 'to the center line';
    else rest = heading(sub(to, v));
    if (throughCenter && !owner && oneLayer(model, ph.from, f))
      rest += ', folding the paper in half';
    return { ...base, region: place(f, v), noun: 'corner', rest: rest + tuck };
  }
  if (own && onLine.length === 1) {
    // An edge: the line starts at a corner and the edge from it swings over.
    const a = onLine[0]!;
    const v = ahead[0]!;
    const to = mirror(v);
    const vertical = Math.abs(a[0] - f.center[0]) < f.tol && Math.abs(to[0] - f.center[0]) < f.tol;
    const horizontal =
      Math.abs(a[1] - f.center[1]) < f.tol && Math.abs(to[1] - f.center[1]) < f.tol;
    const edge = onEdge(to);
    let rest: string;
    if (vertical || horizontal) rest = 'in to the center line';
    else if (edge) rest = `onto the ${edgePlace(f, to)} edge`;
    else rest = heading(sub(to, v));
    const mid: Vec2 = [(a[0] + v[0]) / 2, (a[1] + v[1]) / 2];
    return { ...base, region: edgePlace(f, mid), noun: 'edge', rest: rest + tuck };
  }
  const c0 = centerOf(model, ph.from, moving);
  const c1 = centerOf(model, ph.to, moving);
  if (throughCenter && ahead.length >= 2) {
    const where = place(f, c0);
    const rest = behind
      ? `behind the ${opposite(where)} half`
      : `over onto the ${opposite(where)} half`;
    return { ...base, verb: 'folds', region: where, noun: 'half', rest: rest + tuck };
  }
  return {
    ...base,
    region: side1(f, c0),
    noun: 'flap',
    verb: 'folds',
    rest: `${heading(sub(c1, c0))}${behind ? ' behind' : ''}${tuck}`,
  };
}

/** True when no two leaves overlap: the leaves' areas add up to the outline's. */
function oneLayer(model: Model, s: FlatState, f: Frame): boolean {
  let sum = 0;
  for (const id of s.leaves) sum += area(planePoly(model.facets, s, id));
  return sum < area(f.hull) * (1 + DESCRIBE.pointTol);
}

/**
 * True when the moving leaves lie on still ones and under none (the top of a stack). On a single
 * layer of paper (a sheet with creases only) it is false: the whole paper takes part.
 */
function movesTopLayers(model: Model, s: FlatState, moving: readonly number[]): boolean {
  const set = new Set(moving);
  const still = s.leaves.filter((id) => !set.has(id));
  if (still.length === 0) return false;
  let resting = false;
  for (const m of moving) {
    const pm = planePoly(model.facets, s, m);
    for (const o of still) {
      if (!overlaps(pm, planePoly(model.facets, s, o))) continue;
      if (rankOf(s, o) > rankOf(s, m)) return false;
      resting = true;
    }
  }
  return resting;
}

/** "a diamond", "a long diamond", "a triangle"…: the outline of a flat state, seen from above. */
function shapeName(f: Frame): string {
  const h = f.hull;
  if (h.length === 3) return 'a triangle';
  if (h.length !== 4) return 'a flat shape';
  const sides = h.map((p, i) => dist(p, h[(i + 1) % 4]!));
  const close = (a: number, b: number): boolean => Math.abs(a - b) < f.tol * 2;
  const pointUp = h.some((p) => Math.abs(p[0] - f.center[0]) < f.tol);
  if (sides.every((s) => close(s, sides[0]!))) {
    const diag = dist(h[0]!, h[2]!) / dist(h[1]!, h[3]!);
    if (close(diag, 1)) return pointUp ? 'a diamond' : 'a square';
    return 'a long diamond';
  }
  if (close(sides[0]!, sides[1]!) || close(sides[1]!, sides[2]!)) return 'a kite shape';
  return 'a flat shape';
}

function collapseClause(model: Model, ph: Phase): string {
  const moving = movingLeaves(ph.from, ph.to);
  const before = frameOf(model, ph.from);
  const after = frameOf(model, ph.to);
  if (movesTopLayers(model, ph.from, moving)) {
    // The layers that moved, by their own outline: the paper under them keeps its own.
    const own = hull(points(model, ph.to, moving), after.tol);
    const shape = shapeName({ ...after, hull: own, center: centerOf(model, ph.to, moving) });
    return `The front layers collapse along their creases and lie flat as ${shape}.`;
  }
  const shape = shapeName(after);
  const smaller = area(after.hull) < DESCRIBE.smallerFrac * area(before.hull);
  return `The paper collapses along its creases into ${smaller ? `${shape.replace(/^an? /, 'a smaller ')}` : shape}.`;
}

function reverseClause(model: Model, ph: Phase, op: Extract<Op, { kind: 'reverseFold' }>): string {
  const f = frameOf(model, ph.from);
  const leaf = ph.from.leaves.find((id) => containsPoint(facetOf(model.facets, id).poly, op.flap));
  if (leaf === undefined) return `A point folds ${op.reverse}, between the layers.`;
  const t0 = apply(xfOf(ph.from, leaf), op.flap);
  const t1 = apply(xfOf(ph.to, leaf), op.flap);
  const way = heading(sub(t1, t0));
  const fold =
    op.reverse === 'inside'
      ? 'folding inside between the layers'
      : 'wrapping outside around the layers';
  // A point on the middle line is told from its twin by the side its own flap lies on.
  const own = centerOf(model, ph.from, [leaf]);
  const [v, h] = axes(f, t0, DESCRIBE.pointCenterFrac);
  const off = own[0] - f.center[0];
  const lean = Math.abs(off) > DESCRIBE.moveTol ? Math.sign(off) : 0;
  const hs = (h || lean) > 0 ? 'right' : (h || lean) < 0 ? 'left' : '';
  const vs = v > 0 ? 'top' : v < 0 ? 'bottom' : '';
  const where = vs && hs ? `${vs}-${hs}` : vs || hs || 'middle';
  return way ? `The ${where} point turns ${way}, ${fold}.` : `The ${where} point turns, ${fold}.`;
}

/** A strip pulled up into a box, whose ends may go on beyond the walls as handles. */
function boxClause(ph: Phase): string {
  const box = ph.transition.kind === 'open' ? ph.transition.box : undefined;
  const handles = box && [...box.part.values()].some(isHandle);
  return (
    'The two sides part and stand up as the long walls, the ends rise with them, and the corners ' +
    `fold flat against the ends: the strip is an open box${handles ? ' with a handle at each end' : ''}.`
  );
}

/** The clauses of one step, in order, before merging. */
function clauses(model: Model, phases: readonly Phase[]): (Clause | string)[] {
  const out: (Clause | string)[] = [];
  const ref = phases[0]?.from;
  if (!ref) return out;
  for (const ph of phases) {
    const op = ph.op;
    switch (op.kind) {
      case 'fold':
      case 'tuck': {
        const c = foldClause(model, ph, op, ref);
        if (c) out.push(c);
        break;
      }
      case 'foldUnfold': {
        if (op.part === 'fold') {
          const c = foldClause(model, ph, op, ref);
          if (c) out.push(c);
        } else {
          const last = out.at(-1);
          if (last && typeof last !== 'string') last.thenUnfolds = true;
        }
        break;
      }
      case 'unfold': {
        const moving = movingLeaves(ph.from, ph.to);
        if (moving.length === 0) break;
        // Named by the way it opens: a flap that opens out to the left is the left flap.
        const c0 = centerOf(model, ph.from, moving);
        const c1 = centerOf(model, ph.to, moving);
        out.push({
          owner: '',
          region: side1({ ...frameOf(model, ph.from, ref), center: c0 }, c1),
          noun: 'flap',
          verb: 'unfolds',
          rest: '',
        });
        break;
      }
      case 'turnOver':
        out.push(
          `The paper turns over, ${op.axis === 'vertical' ? 'from side to side' : 'from top to bottom'}.`,
        );
        break;
      case 'rotate':
        out.push(
          `The paper turns ${Math.abs(op.deg)}° ${op.deg < 0 ? 'clockwise' : 'counterclockwise'} on the slab.`,
        );
        break;
      case 'collapse':
        out.push(collapseClause(model, ph));
        break;
      case 'place':
        out.push('The paper turns into place on the slab.');
        break;
      case 'reverseFold':
        out.push(reverseClause(model, ph, op));
        break;
      case 'shape':
        out.push(
          op.pockets
            ? 'The corners turn down, the pockets open, and the paper stands up on its corners.'
            : op.box
              ? boxClause(ph)
              : 'The paper opens out from flat into its finished shape.',
        );
        break;
      case 'pause':
        break;
    }
  }
  return out;
}

/** Joins mirrored clauses ("the left and right flaps unfold") and renders the rest in order. */
function render(parts: (Clause | string)[]): string {
  const out: string[] = [];
  for (let i = 0; i < parts.length; i++) {
    const a = parts[i]!;
    if (typeof a === 'string') {
      out.push(a);
      continue;
    }
    const b = parts[i + 1];
    if (b && typeof b !== 'string' && a.owner === b.owner && a.noun === b.noun) {
      const same = a.verb === b.verb && a.thenUnfolds === b.thenUnfolds;
      if (same && a.rest === b.rest && a.region !== b.region) {
        out.push(sentence(a, [a.region, b.region]));
        i++;
        continue;
      }
      if (same && a.region === b.region && b.rest === `${a.rest} behind`) {
        out.push(
          sentence({ ...a, rest: `${a.rest}, one in front and one behind` }, [a.region], true),
        );
        i++;
        continue;
      }
    }
    out.push(sentence(a));
  }
  return out.join(' ');
}

/**
 * What the paper does in step k (1-based), as plain sentences; for k = 0 the bare sheet. A step
 * past the end, or `finished`, is the finished model, called by `name`: its name inside a sentence.
 */
export function describeStep(model: Model, name: string, k: number, finished = false): string {
  const n = model.steps.length;
  if (finished || k > n) return `The finished ${name}, at rest on the slab.`;
  if (k <= 0) {
    const s0 = model.states[0];
    const up = s0 && s0.leaves[0] !== undefined && det(xfOf(s0, s0.leaves[0])) > 0;
    return `A flat sheet of paper lies on the slab, ${up ? 'colored' : (model.meta.backName ?? 'white')} side up.`;
  }
  const step = model.steps[k - 1];
  if (!step) return '';
  return render(clauses(model, step.phases));
}
