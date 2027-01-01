// The arrows shown before a step that folds no new crease: a turn of the paper on the table, and
// the opening of the model into its finished shape. Each arrow starts where a point of the paper
// lies and runs the way the step takes it: round the turn's center for a turn, and up the arc it
// rises on, or toward its place in the finished shape, for an opening. A fold that waits for a turn
// shows its creases as well, on the paper as it lies before the turn. The scene sizes the arrows
// and drops one the view hides (`scene/paper/arrowFit.ts`). Pure.
import { SHEET_METERS, TH } from '../constants.ts';
import {
  CREASE_LINES_ARROW_RISE,
  CREASE_LINES_MIN_TRAVEL,
  MOVE_ARROWS_APART,
  MOVE_ARROWS_MAX,
  MOVE_ARROWS_MIN_TRAVEL,
  MOVE_ARROWS_PATH_STEPS,
  MOVE_ARROWS_PRESS_GAP,
  MOVE_ARROWS_PRESS_LENGTH,
  MOVE_ARROWS_PRESS_MIN,
  MOVE_ARROWS_REACH,
  MOVE_ARROWS_REACH_SHARE,
  MOVE_ARROWS_SIDES,
  MOVE_ARROWS_TURN_LENGTH,
  MOVE_ARROWS_TURN_MIN_LENGTH,
  MOVE_ARROWS_TURN_NEAR,
  MOVE_ARROWS_TURN_REACH,
  PREVIEW_ARROW_HEIGHT,
  PREVIEW_ARROW_SAMPLES,
  PREVIEW_LINE_LIFT,
  PREVIEW_LOOP_CLEARANCE,
} from '../previewConstants.ts';
import { apply, invert } from '../geom/iso.ts';
import { containsPoint } from '../geom/poly.ts';
import { planePoly, stateBounds } from '../state.ts';
import type { Iso2, Line, Model, Phase, Vec2 } from '../types.ts';
import { creasePhase, stepCreaseLines, type CreaseLine } from './creaseLines.ts';
import { prepareSpin } from './global.ts';
import { levelsOf } from './levels.ts';
import { facesUnder, underPoints, type Frame } from './preview.ts';
import { openMotion, type OpenMotion, type OpenTransition } from './shapes.ts';

type V3 = [number, number, number];

/** The first phase of step `j` when it is a turn on the table or opens flat paper; else null. */
function movePhase(model: Model, j: number): Phase | null {
  const phase = model.steps[j]?.phases[0];
  if (!phase) return null;
  const tr = phase.transition;
  // A shape that follows a shape starts from no flat paper to draw on.
  if (tr.kind === 'open') return phase.from.shape ? null : phase;
  return tr.kind === 'global' && tr.motion === 'rotate' ? phase : null;
}

function frameOf(model: Model, phase: Phase, sheetMeters: number, baseMeters: number): Frame {
  let maxLevel = 0;
  for (const l of levelsOf(model, phase.from).values()) maxLevel = Math.max(maxLevel, l);
  return { s: sheetMeters, base: baseMeters, top: maxLevel * TH };
}

/** An arrow that stands alone, along `path` (plane x and y, and the height over the stack's top). */
function arrowAlong(model: Model, phase: Phase, f: Frame, path: readonly V3[]): CreaseLine {
  const arrow = new Float64Array(path.length * 3);
  const h = f.top + PREVIEW_LINE_LIFT;
  path.forEach(([x, y, z], i) => arrow.set([x * f.s, f.base + (h + z) * f.s, -y * f.s], i * 3));
  const none = new Float64Array(0);
  const flat: Line = { p: [0, 0], d: [1, 0] };
  return {
    shape: {
      kind: 'valley',
      head: 'full',
      line: none,
      dashes: none,
      arrow,
      under: facesUnder(model, phase.from, underPoints(flat, 0, 0, arrow, f.s)),
    },
    line: false,
    arrow: true,
  };
}

/** Every corner of the paper as it lies before the phase, plane space. */
const cornersOf = (model: Model, phase: Phase): Vec2[] =>
  phase.from.leaves.flatMap((id) => planePoly(model.facets, phase.from, id));

// --- A turn on the table ----------------------------------------------------------------------

/** The way the sentence of a step points, as the viewer sees the table; null when it names none. */
function namedSide(text: string): Vec2 | null {
  let x = 0;
  let y = 0;
  for (const [word, way] of MOVE_ARROWS_SIDES) {
    if (!word.test(text)) continue;
    x += way[0];
    y += way[1];
  }
  return x === 0 && y === 0 ? null : [x, y];
}

/**
 * The way round of a far corner of the paper, a little above the paper and a little inside that
 * corner's own path. Of the corners about as far from the point the paper turns about as the
 * farthest, it is the one that ends most to the side the step's sentence names ("faces right",
 * "the left point"), and with none named the one that ends nearest the viewer. The arc is no
 * shorter than `MOVE_ARROWS_TURN_MIN_LENGTH`, so that a small turn has a shaft as well as a head,
 * and no longer than `MOVE_ARROWS_TURN_LENGTH`: a half turn is shown by its first part. Null for
 * a slide.
 */
function turnPath(model: Model, phase: Phase, move: Iso2, text: string): V3[] | null {
  const spin = prepareSpin(move);
  if (spin.angle === 0) return null;
  const corners = cornersOf(model, phase);
  const from = (p: Vec2): number => Math.hypot(p[0] - spin.cx, p[1] - spin.cy);
  const most = Math.max(...corners.map(from));
  if (most * Math.abs(spin.angle) < CREASE_LINES_MIN_TRAVEL) return null;
  const side = namedSide(text) ?? [0, -1];
  let far = corners[0]!;
  let best = -Infinity;
  for (const p of corners) {
    if (from(p) < most * MOVE_ARROWS_TURN_NEAR) continue;
    const q = apply(move, p);
    const score = ((q[0] - spin.cx) * side[0] + (q[1] - spin.cy) * side[1]) / from(p);
    if (score > best + 1e-6) {
      far = p;
      best = score;
    }
  }
  const reach = from(far) * MOVE_ARROWS_TURN_REACH;
  const length = Math.min(
    MOVE_ARROWS_TURN_LENGTH,
    Math.max(MOVE_ARROWS_TURN_MIN_LENGTH, reach * Math.abs(spin.angle)),
  );
  const sweep = (Math.sign(spin.angle) * length) / reach;
  const path: V3[] = [];
  for (let i = 0; i < PREVIEW_ARROW_SAMPLES; i++) {
    const a = (sweep * i) / (PREVIEW_ARROW_SAMPLES - 1);
    const qx = (far[0] - spin.cx) * MOVE_ARROWS_TURN_REACH;
    const qy = (far[1] - spin.cy) * MOVE_ARROWS_TURN_REACH;
    path.push([
      spin.cx + qx * Math.cos(a) - qy * Math.sin(a),
      spin.cy + qx * Math.sin(a) + qy * Math.cos(a),
      PREVIEW_LOOP_CLEARANCE,
    ]);
  }
  return path;
}

/** The creases of the fold that follows a turn, moved back onto the paper before the turn. */
function linesAfterTurn(
  model: Model,
  j: number,
  move: Iso2,
  sheetMeters: number,
  baseMeters: number,
): CreaseLine[] {
  const step = model.steps[j]!;
  if (step.phases.length < 2) return [];
  const rest = { ...step, phases: step.phases.slice(1) };
  const after = { ...model, steps: model.steps.with(j, rest) };
  if (!creasePhase(after, j)) return [];
  const back = invert(move);
  const moved = (xyz: Float64Array): Float64Array => {
    const out = new Float64Array(xyz.length);
    for (let i = 0; i < xyz.length; i += 3) {
      const [x, y] = apply(back, [xyz[i]! / sheetMeters, -xyz[i + 2]! / sheetMeters]);
      out.set([x * sheetMeters, xyz[i + 1]!, -y * sheetMeters], i);
    }
    return out;
  };
  const none = new Float64Array(0);
  return stepCreaseLines(after, j, sheetMeters, baseMeters)
    .filter((l) => l.line)
    .map(({ shape }) => ({
      shape: { ...shape, line: moved(shape.line), dashes: moved(shape.dashes), arrow: none },
      line: true,
      arrow: false,
    }));
}

// --- An opening -------------------------------------------------------------------------------

/** A point of the paper and the body of the opening that carries it. */
interface Carried {
  p: Vec2;
  body: number;
  /** The whole paper's turn carries it. */
  whole?: true;
  /** How far it goes, as seen from the body that carries its own. */
  travel: number;
}

/** Body `b`'s transform in `xf` applied to plane point `p`. */
const placed = (xf: Float64Array, b: number, p: Vec2): V3 => {
  const o = b * 12;
  return [
    xf[o]! * p[0] + xf[o + 1]! * p[1] + xf[o + 9]!,
    xf[o + 3]! * p[0] + xf[o + 4]! * p[1] + xf[o + 10]!,
    xf[o + 6]! * p[0] + xf[o + 7]! * p[1] + xf[o + 11]!,
  ];
};

const apart = (a: V3, b: V3): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** The middle of the points that score highest, with what they score; null when none scores. */
function farthest(points: readonly Vec2[], score: (p: Vec2) => number): [Vec2, number] | null {
  let best = 1e-6;
  let tied: Vec2[] = [];
  for (const p of points) {
    const s = score(p);
    if (s > best + 1e-6) {
      best = s;
      tied = [p];
    } else if (s > best - 1e-6 && !tied.some((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) < 1e-6))
      tied.push(p);
  }
  if (tied.length === 0) return null;
  const n = tied.length;
  return [[tied.reduce((s, p) => s + p[0], 0) / n, tied.reduce((s, p) => s + p[1], 0) / n], best];
}

/** A wall's corners and the middles of its edges. */
function rimPoints(model: Model, phase: Phase, leaves: readonly number[]): Vec2[] {
  const out: Vec2[] = [];
  for (const id of leaves) {
    const poly = planePoly(model.facets, phase.from, id);
    poly.forEach((a, i) => {
      const b = poly[(i + 1) % poly.length]!;
      out.push(a, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]);
    });
  }
  return out;
}

/**
 * The points an opening's arrows follow. Where the whole paper is stood up as it opens, the point
 * that the turn raises highest: of a mouth that is all the model shows, since its walls part by
 * little beside it. Of a mouth that is not stood up, the middle of each wall's rim, the edge
 * farthest from the bottom edge. Else, of every body that hinges on the root's part, the point that
 * goes farthest from where that part carries it. A flap carried by another flap opens with it and
 * has none.
 */
function carriedPoints(model: Model, phase: Phase, tr: OpenTransition, m: OpenMotion): Carried[] {
  const { from } = phase;
  const end = new Float64Array(m.bodies * 12);
  m.at(1, end);
  const out: Carried[] = [];
  const leavesOf = (b: number): number[] => from.leaves.filter((id) => m.body.get(id) === b);
  const cornersIn = (leaves: readonly number[]): Vec2[] =>
    leaves.flatMap((id) => planePoly(model.facets, from, id));
  if (tr.turn) {
    const top = farthest(
      cornersIn(tr.mouth ? from.leaves : leavesOf(0)),
      (p) => placed(end, 0, p)[2],
    );
    if (top)
      out.push({
        p: top[0],
        body: 0,
        whole: true,
        travel: apart(placed(end, 0, top[0]), [top[0][0], top[0][1], 0]),
      });
  }
  if (tr.mouth) {
    if (tr.turn) return out;
    const { base, above, standing = [] } = tr.mouth;
    const up = (p: Vec2): number =>
      (p[0] - base.p[0]) * -base.d[1] + (p[1] - base.p[1]) * base.d[0];
    const upper = from.leaves.filter((id) => above.includes(id));
    const lower = from.leaves.filter((id) => !above.includes(id) && !standing.includes(id));
    for (const wall of [upper, lower]) {
      const far = farthest(rimPoints(model, phase, wall), up);
      if (!far) continue;
      const p = far[0];
      const leaf = wall.find((id) => containsPoint(planePoly(model.facets, from, id), p));
      if (leaf === undefined) continue;
      const body = m.bodyAt(leaf, p);
      out.push({ p, body, travel: apart(placed(end, body, p), [p[0], p[1], 0]) });
    }
    return out;
  }
  for (let b = 1; b < m.bodies; b++) {
    if (m.parent[b] !== 0) continue;
    const far = farthest(cornersIn(leavesOf(b)), (p) =>
      apart(placed(end, b, p), placed(end, 0, p)),
    );
    if (far) out.push({ p: far[0], body: b, travel: far[1] });
  }
  return out;
}

/**
 * The arrows that press a stood-up mouth's two ends together: the hands' part of such an opening,
 * which the one arrow of the paper standing up does not say. The ends are the paper's farthest
 * points each way along the mouth's bottom edge. Each arrow lies level beside the paper, outside
 * its end, and points at it. None where the opening does not bring the ends closer.
 */
function pressPaths(model: Model, phase: Phase, tr: OpenTransition, m: OpenMotion): V3[][] {
  if (!tr.turn || !tr.mouth) return [];
  const { from } = phase;
  const { base } = tr.mouth;
  const all = from.leaves.flatMap((id) =>
    planePoly(model.facets, from, id).map((p) => ({ id, p })),
  );
  const along = (p: Vec2): number =>
    (p[0] - base.p[0]) * base.d[0] + (p[1] - base.p[1]) * base.d[1];
  const ends = [-1, 1].map((way) =>
    all.reduce((a, b) => (way * along(b.p) > way * along(a.p) + 1e-9 ? b : a)),
  );
  const xf = new Float64Array(m.bodies * 12);
  const gap = (e: number): number => {
    m.at(e, xf);
    const [a, b] = ends.map(({ id, p }) => placed(xf, m.bodyAt(id, p), p));
    return apart(a!, b!);
  };
  if (gap(0) - gap(1) < MOVE_ARROWS_PRESS_MIN) return [];
  const n = PREVIEW_ARROW_SAMPLES;
  // As long as a share of the paper between them, so that a view that holds a long paper and
  // both arrows still shows each long enough to read.
  const length = MOVE_ARROWS_PRESS_LENGTH * (along(ends[1]!.p) - along(ends[0]!.p));
  return ends.map(({ p }, k) => {
    const way = k === 0 ? -1 : 1;
    const at = (out: number): V3 => [
      p[0] + way * base.d[0] * out,
      p[1] + way * base.d[1] * out,
      PREVIEW_LOOP_CLEARANCE,
    ];
    const tail = at(MOVE_ARROWS_PRESS_GAP + length);
    const head = at(MOVE_ARROWS_PRESS_GAP);
    return Array.from({ length: n }, (_, i): V3 => {
      const t = i / (n - 1);
      return [tail[0] + (head[0] - tail[0]) * t, tail[1] + (head[1] - tail[1]) * t, tail[2]];
    });
  });
}

/** An opening's arrows: those along the ways of the paper's points, and those beside the paper. */
interface OpenPaths {
  on: V3[][];
  beside: V3[][];
}

/** The length of a path. */
const lengthOf = (path: readonly V3[]): number =>
  path.slice(1).reduce((sum, p, i) => sum + apart(path[i]!, p), 0);

/** The first `length` of a path as `PREVIEW_ARROW_SAMPLES` points evenly spaced along it. */
function firstPart(path: readonly V3[], length: number): V3[] {
  const n = PREVIEW_ARROW_SAMPLES;
  const out: V3[] = [];
  let k = 0;
  let before = 0;
  for (let i = 0; i < n; i++) {
    const at = (length * i) / (n - 1);
    while (k < path.length - 2 && before + apart(path[k]!, path[k + 1]!) < at) {
      before += apart(path[k]!, path[k + 1]!);
      k++;
    }
    const [a, b] = [path[k]!, path[k + 1]!];
    const t = Math.min(1, (at - before) / Math.max(1e-12, apart(a, b)));
    out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]);
  }
  return out;
}

/**
 * The paths of an opening's arrows, farthest first, each no longer than `MOVE_ARROWS_REACH` nor
 * than a share of the folded paper's longer side: a long way is shown by its first part, so the
 * arrow stays by the paper it starts on, which may be folded small.
 *
 * Where a point turns about one line, the arrow is the first part of the arc it takes: a point the
 * whole paper's turn raises, and every point of a shape that is not stood up, whose root keeps its
 * place (that shape rests on the slab all the way, as `pose.ts` has it). A flap of a paper that is
 * stood up as it opens turns about two lines at once, and the start of its path says little of
 * where it goes: its arrow points from where its point lies toward where that point comes to rest
 * in the finished shape, bowed upward where it runs level.
 */
function openPaths(model: Model, phase: Phase, tr: OpenTransition): OpenPaths {
  const m = openMotion(phase);
  if (!m) return { on: [], beside: [] };
  const { from } = phase;
  const all = from.leaves.flatMap((id) =>
    planePoly(model.facets, from, id).map((p) => ({ id, p })),
  );
  const xf = new Float64Array(m.bodies * 12);
  /** How far the paper is raised at `e` to rest on the slab. */
  const lowAt = (e: number): number => {
    m.at(e, xf);
    let low = Infinity;
    for (const { id, p } of all) low = Math.min(low, placed(xf, m.bodyAt(id, p), p)[2]);
    return low;
  };
  const steps = PREVIEW_ARROW_SAMPLES * MOVE_ARROWS_PATH_STEPS;
  /** The whole way of a carried point, resting on the slab or not. */
  const wayOf = (c: Carried, rests: boolean): V3[] =>
    Array.from({ length: steps + 1 }, (_, i): V3 => {
      const low = rests ? lowAt(i / steps) : (m.at(i / steps, xf), 0);
      const q = placed(xf, c.body, c.p);
      return [q[0], q[1], q[2] - low];
    });
  const [x0, y0, x1, y1] = stateBounds(model.facets, from);
  const reach = Math.min(MOVE_ARROWS_REACH, MOVE_ARROWS_REACH_SHARE * Math.max(x1 - x0, y1 - y0));
  const carried = carriedPoints(model, phase, tr, m)
    .filter((c) => c.travel >= CREASE_LINES_MIN_TRAVEL)
    .toSorted((a, b) => b.travel - a.travel);
  const lowEnd = lowAt(1);
  m.at(1, xf);
  const end = Float64Array.from(xf);
  const kept: V3[][] = [];
  const n = PREVIEW_ARROW_SAMPLES;
  for (const c of carried) {
    let path: V3[];
    if (c.whole || !tr.turn) {
      const way = wayOf(c, !c.whole);
      const length = lengthOf(way);
      // A point the turn does not raise slides along the slab, and would read as a fold.
      if (c.whole && way[steps]![2] < CREASE_LINES_MIN_TRAVEL) continue;
      if (length < MOVE_ARROWS_MIN_TRAVEL) continue;
      // A way along the slab is raised a little in its middle, to clear the paper it lies on.
      path = firstPart(way, Math.min(length, reach)).map(([x, y, z], i): V3 => [
        x,
        y,
        z + PREVIEW_LOOP_CLEARANCE * Math.sin((Math.PI * i) / (n - 1)),
      ]);
    } else {
      const a: V3 = [c.p[0], c.p[1], 0];
      const q = placed(end, c.body, c.p);
      const to: V3 = [q[0], q[1], q[2] - lowEnd];
      if (apart(a, to) < MOVE_ARROWS_MIN_TRAVEL) continue;
      const k = Math.min(1, reach / apart(a, to));
      const b: V3 = [
        a[0] + (to[0] - a[0]) * k,
        a[1] + (to[1] - a[1]) * k,
        a[2] + (to[2] - a[2]) * k,
      ];
      // An arrow that climbs is bowed by less, and one that climbs steeply runs straight: its
      // head must not point back down.
      const level = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const bow = Math.min(PREVIEW_ARROW_HEIGHT, CREASE_LINES_ARROW_RISE * level);
      const rise = Math.max(0, bow - Math.abs(b[2] - a[2]));
      path = Array.from({ length: n }, (_, i): V3 => {
        const t = i / (n - 1);
        return [
          a[0] + (b[0] - a[0]) * t,
          a[1] + (b[1] - a[1]) * t,
          a[2] + (b[2] - a[2]) * t + 4 * t * (1 - t) * rise,
        ];
      });
    }
    // Two arrows drawn from one place to one place are one arrow.
    const same = kept.some(
      (other) =>
        apart(path[0]!, other[0]!) <= MOVE_ARROWS_APART &&
        apart(path[n - 1]!, other[n - 1]!) <= MOVE_ARROWS_APART,
    );
    if (!same) kept.push(path);
    if (kept.length === MOVE_ARROWS_MAX) break;
  }
  const beside = pressPaths(model, phase, tr, m);
  // The pressing hands come first: with them, the paper standing up keeps one arrow.
  return { on: kept.slice(0, MOVE_ARROWS_MAX - beside.length), beside };
}

/**
 * The arrows of step `j` on the paper at rest before it, when its first phase turns the paper on
 * the table or opens the model; with a turn, the lines of the fold that follows it. None for any
 * other step.
 */
export function stepMoveArrows(
  model: Model,
  j: number,
  sheetMeters: number,
  baseMeters: number,
): CreaseLine[] {
  const phase = movePhase(model, j);
  if (!phase) return [];
  const f = frameOf(model, phase, sheetMeters, baseMeters);
  const tr = phase.transition;
  if (tr.kind === 'open') {
    const { on, beside } = openPaths(model, phase, tr);
    return [
      ...on.map((path) => arrowAlong(model, phase, f, path)),
      ...beside.map((path) => ({ ...arrowAlong(model, phase, f, path), beside: true })),
    ];
  }
  if (tr.kind !== 'global') return [];
  const path = turnPath(model, phase, tr.move, model.steps[j]!.text);
  return [
    ...linesAfterTurn(model, j, tr.move, sheetMeters, baseMeters),
    ...(path ? [arrowAlong(model, phase, f, path)] : []),
  ];
}

const besides = new WeakMap<Model, Map<number, Float64Array>>();

/**
 * The points (meters, xyz triples, as `framing.ts` has the paper's) of the arrows of step `j`
 * that lie beside the paper: the camera takes them in with the paper, since nothing else of the
 * step reaches where they are. Empty for a step with none.
 */
export function arrowsBeside(model: Model, j: number): Float64Array {
  let of = besides.get(model);
  if (!of) besides.set(model, (of = new Map()));
  let points = of.get(j);
  if (!points) {
    points = Float64Array.from(
      stepMoveArrows(model, j, SHEET_METERS, 0).flatMap((l) =>
        l.beside ? [...l.shape.arrow] : [],
      ),
    );
    of.set(j, points);
  }
  return points;
}

/** True when step `j` begins with a turn on the table or an opening. */
export const movesWhole = (model: Model, j: number): boolean => movePhase(model, j) !== null;

/** True when step `j` has such an arrow or line to show before it. */
export const hasMoveArrows = (model: Model, j: number): boolean =>
  stepMoveArrows(model, j, 1, 0).length > 0;
