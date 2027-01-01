// A step of a model as a line drawing for paper: the flat state before the step, seen from above,
// with the step's fold lines and arrows; and the paper a step leaves, with none. An SVG string in
// millimeters. Pure: no three, no DOM.
// One flap on one line is read from the phase's hinge; a harder fold takes the lines and arrows
// the scene shows before it (`stepCreaseLines`), with a sign where a layer opens and where a fold
// is pushed in between two layers.
import { apply, det, invert } from '../engine/geom/iso.ts';
import { reflectionAxis } from '../engine/motion/classify.ts';
import { stepCreaseLines } from '../engine/motion/creaseLines.ts';
import { CREASE_LINES_MIN_TRAVEL } from '../engine/previewConstants.ts';
import { facetOf, planePoly, rankOf, stateBounds, xfOf } from '../engine/state.ts';
import type {
  FlatState,
  HingeGroup,
  Line,
  Model,
  Phase,
  Transition,
  Vec2,
} from '../engine/types.ts';
import { PRINT } from './numbers.ts';

const { ink, mark, white } = PRINT;

const r = (x: number): string => (Math.abs(x) < 5e-4 ? 0 : x).toFixed(3);
const len = (a: Vec2, b: Vec2): number => Math.hypot(b[0] - a[0], b[1] - a[1]);
const lerp = (a: Vec2, b: Vec2, t: number): Vec2 => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
];

/** The paper's color with most of it taken out. */
export function paleOf(hex: string): string {
  const part = (i: number): string =>
    Math.round(255 - (255 - parseInt(hex.slice(i, i + 2), 16)) * PRINT.colorKept)
      .toString(16)
      .padStart(2, '0');
  return `#${part(1)}${part(3)}${part(5)}`;
}

/** Straight pieces of a facet's outline that no crease covers: the sheet's own edge. */
function sheetEdges(model: Model, id: number): [Vec2, Vec2][] {
  const poly = model.facets[id]!.poly;
  const out: [Vec2, Vec2][] = [];
  const mine = model.creases.filter((c) => c.facets.includes(id));
  poly.forEach((a, i) => {
    const b = poly[(i + 1) % poly.length]!;
    const mid = lerp(a, b, 0.5);
    const covered = mine.some((c) => {
      const cl = len(c.a, c.b);
      const off = (p: Vec2): number =>
        Math.abs((c.b[0] - c.a[0]) * (p[1] - c.a[1]) - (c.b[1] - c.a[1]) * (p[0] - c.a[0])) / cl;
      const t =
        ((mid[0] - c.a[0]) * (c.b[0] - c.a[0]) + (mid[1] - c.a[1]) * (c.b[1] - c.a[1])) / (cl * cl);
      return off(a) < 1e-6 && off(b) < 1e-6 && t > 0 && t < 1;
    });
    if (!covered && len(a, b) > 1e-6) out.push([a, b]);
  });
  return out;
}

/** One pass of the drawing at a scale and a center: what it draws, and how far its marks reach. */
interface Pass {
  parts: string[];
  /** The reach of the paper and the marks laid on it, mm: left, top, right, bottom. */
  reach: [number, number, number, number];
  marked: boolean;
}

/** Where things go in one pass: paper points to millimeters, and a note of every point drawn. */
export interface Pen {
  P: (p: Vec2) => Vec2;
  note: (p: Vec2) => void;
}

/**
 * An arrow along points in mm: its white, its line, its head (whole, or the half that means
 * "behind", longer so that it is seen, on the side `half` names).
 */
export function arrow(
  pen: Pen,
  path: Vec2[],
  half: boolean | 1 | -1 = false,
  both = false,
): string[] {
  for (const p of path) pen.note(p);
  const d = path.map((p, i) => `${i ? 'L' : 'M'}${r(p[0])} ${r(p[1])}`).join('');
  const head = (tip: Vec2, back: Vec2): string => {
    const a = Math.atan2(tip[1] - back[1], tip[0] - back[0]);
    const size = half ? PRINT.headBehind : PRINT.head;
    const w = (s: number): string =>
      `${r(tip[0] - size * Math.cos(a + s * PRINT.headOpen))} ${r(tip[1] - size * Math.sin(a + s * PRINT.headOpen))}`;
    return half
      ? `M${w(half === -1 ? -1 : 1)}L${r(tip[0])} ${r(tip[1])}`
      : `M${w(1)}L${r(tip[0])} ${r(tip[1])}L${w(-1)}`;
  };
  const n = path.length;
  const back = Math.min(4, n - 1);
  const all =
    d + head(path[n - 1]!, path[n - 1 - back]!) + (both ? head(path[0]!, path[back]!) : '');
  return [
    `<path d="${all}" stroke="${white}" stroke-width="${PRINT.halo}"/>`,
    `<path d="${all}" stroke="${mark}" stroke-width="${PRINT.arrow}"/>`,
  ];
}

/**
 * The way from `a0` to `b0` (mm) as a bowed line. Seen from above, an arc over the paper is
 * straight: it is bowed to the right of a tall one and above a wide one.
 */
export function bowed(a0: Vec2, b0: Vec2, bow: number): Vec2[] {
  let a = lerp(a0, b0, PRINT.arrowFrom);
  let b = lerp(a0, b0, PRINT.arrowTo);
  let L = len(a, b);
  if (L < 1e-6) return [a, b];
  // A way shorter than its own head is drawn longer, about its middle, so it has a shaft.
  if (L < PRINT.arrowMin) {
    const mid = lerp(a, b, 0.5);
    const k = PRINT.arrowMin / L / 2;
    [a, b] = [lerp(mid, a, 2 * k), lerp(mid, b, 2 * k)];
    L = PRINT.arrowMin;
  }
  let side: Vec2 = [-(b[1] - a[1]) / L, (b[0] - a[0]) / L];
  const tall = Math.abs(b[1] - a[1]) > Math.abs(b[0] - a[0]);
  if (tall ? side[0] < 0 : side[1] > 0) side = [-side[0], -side[1]];
  const mid = lerp(a, b, 0.5);
  const c: Vec2 = [mid[0] + side[0] * L * bow, mid[1] + side[1] * L * bow];
  const path: Vec2[] = [];
  const n = PRINT.arrowSamples;
  for (let i = 0; i <= n; i++) path.push(lerp(lerp(a, c, i / n), lerp(c, b, i / n), i / n));
  return path;
}

/**
 * The ways of two layers that go from `a` to `b` (mm), one in front and one behind: two arrows
 * bowed to the two sides that land a little apart, each with its own head, the half head outside.
 */
function pair(pen: Pen, a: Vec2, b: Vec2, bow: number): string[] {
  const L = len(a, b);
  if (L < 1e-6) return [];
  const n: Vec2 = [(-(b[1] - a[1]) / L) * PRINT.pairApart, ((b[0] - a[0]) / L) * PRINT.pairApart];
  // The side a positive bow takes, as `bowed` picks it.
  const tall = Math.abs(b[1] - a[1]) > Math.abs(b[0] - a[0]);
  const s = (tall ? n[0] < 0 : n[1] > 0) ? -1 : 1;
  return [
    ...arrow(pen, bowed(a, [b[0] + s * n[0], b[1] + s * n[1]], bow)),
    ...arrow(pen, bowed(a, [b[0] - s * n[0], b[1] - s * n[1]], -bow), s),
  ];
}

/** A fold line from `A` to `B` (mm): white under it, short of its ends, then the dashes. */
export function foldLine(pen: Pen, A: Vec2, B: Vec2, mountain: boolean): string[] {
  pen.note(A);
  pen.note(B);
  const L = len(A, B);
  if (L < 1e-6) return [];
  const [h0, h1] = [lerp(A, B, Math.min(0.5, 1.2 / L)), lerp(B, A, Math.min(0.5, 1.2 / L))];
  return [
    `<line x1="${r(h0[0])}" y1="${r(h0[1])}" x2="${r(h1[0])}" y2="${r(h1[1])}" stroke="${white}" stroke-width="${PRINT.halo}" stroke-linecap="butt"/>`,
    `<line x1="${r(A[0])}" y1="${r(A[1])}" x2="${r(B[0])}" y2="${r(B[1])}" stroke="${mark}" stroke-width="${PRINT.fold}" stroke-dasharray="${mountain ? PRINT.mountainDash : PRINT.valleyDash}"/>`,
  ];
}

/**
 * A broad arrow whose tip stands just short of `at` (mm) and points along `way`: filled where the
 * paper is pushed in, hollow where a layer opens.
 */
function broad(pen: Pen, at: Vec2, way: Vec2, filled: boolean): string[] {
  const L = Math.hypot(way[0], way[1]);
  if (L < 1e-9) return [];
  const u: Vec2 = [way[0] / L, way[1] / L];
  const { length, neck, shaft, head, gap } = PRINT.broad;
  const q = (back: number, side: number): Vec2 => [
    at[0] - u[0] * back - u[1] * side,
    at[1] - u[1] * back + u[0] * side,
  ];
  const points = [
    q(gap, 0),
    q(neck, -head),
    q(neck, -shaft),
    q(length, -shaft),
    q(length, shaft),
    q(neck, shaft),
    q(neck, head),
  ];
  for (const p of points) pen.note(p);
  const list = points.map((p) => `${r(p[0])},${r(p[1])}`).join(' ');
  return [
    `<polygon points="${list}" stroke="${white}" stroke-width="${PRINT.halo}"/>`,
    `<polygon points="${list}" fill="${filled ? mark : white}" stroke="${mark}" stroke-width="${PRINT.arrow}"/>`,
  ];
}

/** How far the named creases reach along a line, and back, before the phase; lo > hi for none. */
function spanOf(
  model: Model,
  ph: Phase,
  creases: readonly number[],
  along: (q: Vec2) => number,
): [number, number] {
  let lo = Infinity;
  let hi = -Infinity;
  for (const id of creases) {
    const c = model.creases.find((k) => k.id === id);
    if (!c) continue;
    const m = xfOf(ph.from, c.facets[0]);
    for (const q of [c.a, c.b]) {
      lo = Math.min(lo, along(apply(m, q)));
      hi = Math.max(hi, along(apply(m, q)));
    }
  }
  return [lo, hi];
}

/**
 * One flap on one line: the hinge, joined where its creases meet, and the flap's way over it. A
 * flap that stops part of the way round (`angle`, degrees) lands where that is seen from above.
 * With a `twin` behind that goes the same way, it has an arrow for each.
 */
function hingeMark(
  model: Model,
  ph: Phase,
  g: HingeGroup,
  pen: Pen,
  angle = 180,
  twin = false,
): string[] {
  const { p, d } = g.line;
  const along = (q: Vec2): number => (q[0] - p[0]) * d[0] + (q[1] - p[1]) * d[1];
  const [lo, hi] = spanOf(model, ph, g.creases, along);
  const out: string[] = [];
  // A flap that is unfolded or raised lies on an edge, not on a line to fold: it has its arrow alone.
  if (lo < hi && ph.op.kind !== 'unfold' && ph.op.kind !== 'shape') {
    out.push(
      ...foldLine(
        pen,
        pen.P([p[0] + d[0] * lo, p[1] + d[1] * lo]),
        pen.P([p[0] + d[0] * hi, p[1] + d[1] * hi]),
        g.mv === 'mountain',
      ),
    );
  }
  // The arrow: from the moving paper's far corner to where it lands.
  const n: Vec2 = [-d[1], d[0]];
  const off = (q: Vec2): number => (q[0] - p[0]) * n[0] + (q[1] - p[1]) * n[1];
  const verts = g.moving.flatMap((id) => planePoly(model.facets, ph.from, id));
  if (verts.length === 0) return out;
  const far = Math.max(...verts.map((q) => Math.abs(off(q))));
  const tips = verts.filter((q) => Math.abs(off(q)) > far - 1e-6);
  let tip: Vec2 = [
    tips.reduce((s, q) => s + q[0], 0) / tips.length,
    tips.reduce((s, q) => s + q[1], 0) / tips.length,
  ];
  // Where a point of the paper that stays lies on the middle of the edge that goes, the arrow
  // starts beside it, or it would seem to move that point.
  const stays = ph.from.leaves.some(
    (id) =>
      !g.moving.includes(id) &&
      planePoly(model.facets, ph.from, id).some((q) => len(q, tip) < PRINT.same),
  );
  if (stays) tip = lerp(tip, tips.toSorted((a, b) => len(b, tip) - len(a, tip))[0]!, 0.5);
  const gone = off(tip) * (1 - Math.cos((angle * Math.PI) / 180));
  const land: Vec2 = [tip[0] - gone * n[0], tip[1] - gone * n[1]];
  if (twin) out.push(...pair(pen, pen.P(tip), pen.P(land), PRINT.bow));
  else
    out.push(
      ...arrow(
        pen,
        bowed(pen.P(tip), pen.P(land), PRINT.bow),
        g.mv === 'mountain',
        ph.op.kind === 'foldUnfold',
      ),
    );
  return out;
}

/** The usual turn-over sign: a line with one loop, under the paper. Its place is the box's own. */
function turnMark(box: readonly [number, number]): string[] {
  const path: Vec2[] = [];
  const y = box[1] - PRINT.inset - 1.6;
  const n = PRINT.arrowSamples * 2;
  for (let i = 0; i <= n; i++) {
    // A prolate cycloid with one loop.
    const a = ((i / n) * 2 - 1) * Math.PI * PRINT.turnSweep;
    path.push([
      box[0] / 2 + PRINT.turnReach * a - PRINT.turnLoop * Math.sin(a),
      y - PRINT.turnHeight * (1 + Math.cos(a)),
    ]);
  }
  return arrow({ P: (p) => p, note: () => {} }, path);
}

/** The degrees a phase turns the paper in its plane, counterclockwise; 0 when it does not. */
const quarterOf = (ph: Phase): number => {
  const tr = ph.transition;
  if (tr.kind !== 'global' || det(tr.move) < 0) return 0;
  const deg = (Math.atan2(tr.move.b, tr.move.a) * -180) / Math.PI;
  return Math.abs(deg) < 1e-6 ? 0 : deg;
};

/**
 * The sign for a turn in the plane: most of a circle the way the paper goes, and how far. A turn
 * that comes `after` the step's fold says so in a word, or it would read as coming first.
 */
function rotateMark(deg: number, box: readonly [number, number], after: boolean): string[] {
  const { radius, sweep, textGap, text, even, after: word } = PRINT.rotate;
  const c: Vec2 = [box[0] / 2, box[1] - PRINT.inset - radius];
  const path: Vec2[] = [];
  const n = PRINT.arrowSamples;
  // From the left of the gap at the bottom round to its right, or the other way about.
  const way = deg > 0 ? -1 : 1;
  for (let i = 0; i <= n; i++) {
    const a = Math.PI / 2 + way * (Math.PI + sweep * (i / n - 0.5));
    path.push([c[0] + radius * Math.cos(a), c[1] + radius * Math.sin(a)]);
  }
  const out = arrow({ P: (p) => p, note: () => {} }, path);
  const whole = Math.round(Math.abs(deg));
  // A turn that is no even part of a circle is "a little": the sentence says how far.
  if (Math.abs(Math.abs(deg) - whole) < 1e-6 && whole % even === 0)
    out.push(
      `<text x="${r(c[0] + radius + textGap)}" y="${r(c[1] + text / 3)}" font-size="${text}" fill="${ink}">${whole}°</text>`,
    );
  if (after)
    out.push(
      `<text x="${r(c[0] - radius - textGap)}" y="${r(c[1] + text / 3)}" font-size="${text}" fill="${ink}" text-anchor="end">${word}</text>`,
    );
  return out;
}

/**
 * Where a model's two walls part: two hollow arrows at the rim, the edge farthest from the bottom
 * edge the walls are joined along, a quarter of the rim in from each end. Where the hands do it by
 * pressing the model's two ends together (`pressed`), each end has its sign to push as well.
 */
function partMarks(model: Model, s: FlatState, base: Line, pen: Pen, pressed: boolean): string[] {
  const { p, d } = base;
  const n: Vec2 = [-d[1], d[0]];
  const v = s.leaves.flatMap((id) => planePoly(model.facets, s, id));
  const up = (q: Vec2): number => (q[0] - p[0]) * n[0] + (q[1] - p[1]) * n[1];
  const along = (q: Vec2): number => (q[0] - p[0]) * d[0] + (q[1] - p[1]) * d[1];
  const top = Math.max(...v.map(up));
  const rim = v.filter((q) => up(q) > top - 1e-6).map(along);
  const [lo, hi] = [Math.min(...rim), Math.max(...rim)];
  const down = pen.P([p[0] - n[0], p[1] - n[1]]);
  const zero = pen.P(p);
  const way: Vec2 = [down[0] - zero[0], down[1] - zero[1]];
  const onRim = (t: number): Vec2 => {
    const a = lo + (hi - lo) * t;
    return pen.P([p[0] + d[0] * a + n[0] * top, p[1] + d[1] * a + n[1] * top]);
  };
  const [left, right] = [onRim(0), onRim(1)];
  const inward: Vec2 = [right[0] - left[0], right[1] - left[1]];
  return [
    ...PRINT.partAt.flatMap((t) => broad(pen, onRim(t), way, false)),
    ...(pressed
      ? [...broad(pen, left, inward, true), ...broad(pen, right, [-inward[0], -inward[1]], true)]
      : []),
  ];
}

/** The marks of the step that opens the model: walls parted, corners pushed in, or flaps raised. */
function openMarks(
  model: Model,
  ph: Phase,
  tr: Extract<Transition, { kind: 'open' }>,
  pressed: boolean,
  pen: Pen,
): string[] {
  if (tr.mouth) return partMarks(model, ph.from, tr.mouth.base, pen, pressed);
  if (tr.pockets) {
    const c = pen.P(tr.pockets.at);
    // Each corner is pushed in, and the pocket under it opens from the middle.
    return tr.pockets.tips.flatMap((t) => {
      const q = pen.P(t);
      const k = (PRINT.broad.length + PRINT.pocketFrom) / len(c, q);
      return [
        ...broad(pen, q, [c[0] - q[0], c[1] - q[1]], true),
        ...broad(pen, lerp(c, q, k), [q[0] - c[0], q[1] - c[1]], false),
      ];
    });
  }
  if (tr.box) {
    // The two edges that lie in the middle part, each toward its own side.
    const { at, along, width, height } = tr.box;
    return [1, -1].flatMap((x) => {
      const on = (t: number): Vec2 => pen.P([at[0] + along[1] * x * t, at[1] - along[0] * x * t]);
      const [from, to] = [on(width - height), on(width)];
      const k = (PRINT.broad.length + PRINT.pocketFrom) / len(from, to);
      return broad(pen, lerp(from, to, k), [to[0] - from[0], to[1] - from[1]], false);
    });
  }
  const top = tr.turn ? topMark(model, ph.from, tr.turn.line, pen) : [];
  // Two flaps on one line, one raised in front and one behind, part to its two sides.
  const front = tr.groups.find((g) => g.mv === 'valley');
  if (front && tr.groups.length === 2 && tr.groups.every((g) => sameLine(g.line, front.line)))
    return [...hingeMark(model, ph, front, pen, front.angle, true), ...top];
  // A flap carried by another opens as that one is raised: the hand lifts the first alone.
  const lifted = tr.groups.filter((g) => g.parent === undefined);
  return [...lifted.flatMap((g) => hingeMark(model, ph, g, pen, g.angle)), ...top];
}

/** Whether two lines are one. */
const sameLine = (l: Line, m: Line): boolean =>
  Math.abs(l.d[0] * m.d[1] - l.d[1] * m.d[0]) < PRINT.same &&
  Math.abs((m.p[0] - l.p[0]) * l.d[1] - (m.p[1] - l.p[1]) * l.d[0]) < PRINT.same;

/**
 * A model that is stood up on `line` as it opens: the word "top" at the end that rises, where the
 * drawing does not already have that end uppermost.
 */
function topMark(model: Model, s: FlatState, { p, d }: Line, pen: Pen): string[] {
  const v = s.leaves.flatMap((id) => planePoly(model.facets, s, id));
  const rises = v.some((q) => (q[1] - p[1]) * d[0] - (q[0] - p[0]) * d[1] > PRINT.same);
  const zero = pen.P(p);
  const to = pen.P([p[0] - d[1], p[1] + d[0]]);
  const way: Vec2 = [to[0] - zero[0], to[1] - zero[1]];
  // The side of the page it rises from: only the left and the right need the word.
  if (!rises || Math.abs(way[0]) < Math.abs(way[1])) return [];
  const [x0, y0, x1, y1] = stateBounds(model.facets, s);
  const left = way[0] < 0;
  const { word, text, gap, width } = PRINT.top;
  const end = pen.P([left ? x0 : x1, (y0 + y1) / 2]);
  const x = end[0] + (left ? -gap : gap);
  pen.note([x + (left ? -width : width), end[1]]);
  return [
    `<text x="${r(x)}" y="${r(end[1] + text / 3)}" font-size="${text}" fill="${ink}" text-anchor="${left ? 'end' : 'start'}">${word}</text>`,
  ];
}

/** Whether the step turns the paper over: the sign for it stands under the paper. */
const turns = (ph: Phase): boolean => {
  const tr = ph.transition;
  return tr.kind === 'global' && tr.motion === 'turnOver' && reflectionAxis(tr.move) !== null;
};

/**
 * The marks of phase `i` of a step, where it is a flap, a turn or an opening; none for a harder
 * fold. A turn in the plane that is not the step's first phase follows its fold, and its sign says
 * so. Two flaps folded one after the other on one line, one in front and one behind, are drawn at
 * the first of them.
 */
function marksOf(
  model: Model,
  step: Model['steps'][number],
  i: number,
  pen: Pen,
  box: readonly [number, number],
): string[] {
  const ph = step.phases[i]!;
  const tr = ph.transition;
  if (isTwin(step.phases[i - 1], ph)) return [];
  if (ph.op.kind === 'foldUnfold' && ph.op.part === 'unfold') return [];
  if (tr.kind === 'hinge')
    return hingeMark(model, ph, tr.group, pen, 180, isTwin(ph, step.phases[i + 1]));
  if (tr.kind === 'hinges') return tr.groups.flatMap((g) => hingeMark(model, ph, g, pen));
  if (turns(ph)) return turnMark(box);
  if (quarterOf(ph) !== 0) return rotateMark(quarterOf(ph), box, i > 0);
  if (tr.kind === 'open') return openMarks(model, ph, tr, PRINT.presses.test(step.text), pen);
  return [];
}

/** Whether `next` folds behind, on the same line, what `ph` folds in front. */
const isTwin = (ph: Phase | undefined, next: Phase | undefined): boolean =>
  ph?.transition.kind === 'hinge' &&
  next?.transition.kind === 'hinge' &&
  ph.op.kind === 'fold' &&
  next.op.kind === 'fold' &&
  ph.transition.group.mv === 'valley' &&
  next.transition.group.mv === 'mountain' &&
  sameLine(ph.transition.group.line, next.transition.group.line);

/** A crease's ends in the plane before the phase. */
function creaseEnds(model: Model, ph: Phase, id: number): [Vec2, Vec2] {
  const c = model.creases.find((k) => k.id === id)!;
  const m = xfOf(ph.from, c.facets[0]);
  return [apply(m, c.a), apply(m, c.b)];
}

/**
 * A reverse fold: its line across the whole flap, though a layer above hides some of it, and the
 * way of its tip. Inside, a filled arrow pushes the flap's folded edge in between the layers;
 * outside, the layers part and go round, one in front and one behind.
 */
function reverseMarks(model: Model, ph: Phase, ways: [Vec2, Vec2][], pen: Pen): string[] {
  if (ph.op.kind !== 'reverseFold') return [];
  const { line, reverse } = ph.op;
  const { p, d } = line;
  const along = (q: Vec2): number => (q[0] - p[0]) * d[0] + (q[1] - p[1]) * d[1];
  const off = (q: Vec2): number => (q[0] - p[0]) * -d[1] + (q[1] - p[1]) * d[0];
  const before = (id: number): number => ph.from.angle.get(id) ?? 0;
  const after = (id: number): number => ph.to.angle.get(id) ?? 0;
  const ids = model.creases.map((c) => c.id);
  const folded = ids.filter(
    (id) =>
      before(id) === 0 &&
      after(id) !== 0 &&
      creaseEnds(model, ph, id).every((q) => Math.abs(off(q)) < 1e-6),
  );
  const [lo, hi] = spanOf(model, ph, folded, along);
  const inside = reverse === 'inside';
  const out: string[] = [];
  if (lo < hi)
    out.push(
      ...foldLine(
        pen,
        pen.P([p[0] + d[0] * lo, p[1] + d[1] * lo]),
        pen.P([p[0] + d[0] * hi, p[1] + d[1] * hi]),
        inside,
      ),
    );
  for (const [a, b] of ways) {
    if (inside) out.push(...arrow(pen, bowed(pen.P(a), pen.P(b), PRINT.bowHard)));
    else out.push(...pair(pen, pen.P(a), pen.P(b), PRINT.bowHard));
  }
  // The flap's folded edge is the crease that turns inside out: the longest one, pushed from its
  // outside toward the two layers it joins, which both lie on one side of it.
  const edge = model.creases
    .filter((c) => before(c.id) * after(c.id) < 0)
    .map((c) => ({ c, ends: creaseEnds(model, ph, c.id) }))
    .toSorted((e, f) => len(...f.ends) - len(...e.ends))[0];
  if (!edge) return out;
  const [a, b] = [pen.P(edge.ends[0]), pen.P(edge.ends[1])];
  const mid = lerp(a, b, 0.5);
  const n: Vec2 = [-(b[1] - a[1]), b[0] - a[0]];
  const lies = planePoly(model.facets, ph.from, edge.c.facets[0])
    .map(pen.P)
    .reduce((t, q) => t + (q[0] - mid[0]) * n[0] + (q[1] - mid[1]) * n[1], 0);
  const way: Vec2 = lies < 0 ? [-n[0], -n[1]] : n;
  if (inside) {
    out.push(...broad(pen, mid, way, true));
    return out;
  }
  // Outside, the layers part along the open edge across from the folded one, where the flap's
  // paper ends on a line from the folded edge's middle.
  const N = Math.hypot(...way);
  const [u, t]: [Vec2, Vec2] = [
    [way[0] / N, way[1] / N],
    [-way[1] / N, way[0] / N],
  ];
  const across = (z: Vec2): number => (z[0] - mid[0]) * t[0] + (z[1] - mid[1]) * t[1];
  let deep = 0;
  for (const f of ph.from.leaves) {
    const poly = planePoly(model.facets, ph.from, f).map(pen.P);
    poly.forEach((q, i) => {
      const e = poly[(i + 1) % poly.length]!;
      const s0 = across(q);
      const s1 = across(e);
      if (s0 * s1 > 0 || Math.abs(s0 - s1) < 1e-9) return;
      const z = lerp(q, e, s0 / (s0 - s1));
      deep = Math.max(deep, (z[0] - mid[0]) * u[0] + (z[1] - mid[1]) * u[1]);
    });
  }
  const open: Vec2 = [mid[0] + u[0] * deep, mid[1] + u[1] * deep];
  out.push(...broad(pen, open, [-u[0], -u[1]], false));
  return out;
}

/** Whether a fold opens a layer that lay folded: a squash or a petal fold does, a collapse of open paper does not. */
const opensLayer = (model: Model, ph: Phase): boolean =>
  model.creases.some(
    (c) => (ph.from.angle.get(c.id) ?? 0) !== 0 && (ph.to.angle.get(c.id) ?? 0) === 0,
  );

/** A point of the scene's arrays on the paper: there (x, y) lies at (x, height, -y). */
const at = (a: Float64Array, i: number): Vec2 => [a[i]!, -a[i + 2]!];

/** The leaf of `state` that facet `id` is, or was cut from. */
function leafIn(model: Model, state: FlatState, id: number): number | null {
  let leaf: number | null = id;
  while (leaf !== null && !state.xf.has(leaf)) leaf = facetOf(model.facets, leaf).parent;
  return leaf;
}

const near = (p: Vec2, q: Vec2): boolean => len(p, q) < 1e-4;

/**
 * What the scene's one or two arrows leave unsaid when a flat sheet is collapsed: an arrow for
 * every other corner or edge that goes as far as theirs, and a filled sign where the middle of an
 * edge is pushed straight in. Plane space in, marks out.
 */
function sheetMarks(model: Model, ph: Phase, ways: [Vec2, Vec2][], pen: Pen): string[] {
  const { from, to } = ph;
  const [x0, y0, x1, y1] = stateBounds(model.facets, from);
  const [w, h] = [x1 - x0, y1 - y0];
  // Its rim, where the sheet lies square to the page or on a corner.
  const square = from.leaves
    .flatMap((id) => planePoly(model.facets, from, id))
    .some((q) => near(q, [x0, y0]));
  const c: Vec2 = [(x0 + x1) / 2, (y0 + y1) / 2];
  const out = (q: Vec2): number =>
    square
      ? Math.max(Math.abs(q[0] - c[0]) / w, Math.abs(q[1] - c[1]) / h) * 2
      : (Math.abs(q[0] - c[0]) / w + Math.abs(q[1] - c[1]) / h) * 2;
  const onRim = (q: Vec2): boolean => Math.abs(out(q) - 1) < 1e-6;
  const isCorner = (q: Vec2): boolean =>
    onRim(q) &&
    (square
      ? Math.abs(Math.abs(q[0] - c[0]) / w - Math.abs(q[1] - c[1]) / h) < 1e-6
      : Math.abs(q[0] - c[0]) < 1e-6 || Math.abs(q[1] - c[1]) < 1e-6);
  const moves: { a: Vec2; way: Vec2; d: number }[] = [];
  for (const id of to.leaves) {
    const leaf = leafIn(model, from, id);
    if (leaf === null) return [];
    for (const v of facetOf(model.facets, id).poly) {
      const a = apply(xfOf(from, leaf), v);
      const b = apply(xfOf(to, id), v);
      if (onRim(a) && !moves.some((m) => near(m.a, a)))
        moves.push({ a, way: [b[0] - a[0], b[1] - a[1]], d: len(a, b) });
    }
  }
  const far = Math.max(...ways.map(([a, b]) => len(a, b)));
  const corners = ways.every(([a]) => isCorner(a));
  const isMiddle = (q: Vec2): boolean =>
    !isCorner(q) &&
    (square
      ? Math.abs(q[0] - c[0]) < 1e-6 || Math.abs(q[1] - c[1]) < 1e-6
      : Math.abs(Math.abs(q[0] - c[0]) / w - Math.abs(q[1] - c[1]) / h) < 1e-6);
  const marks: string[] = [];
  for (const m of moves) {
    if (ways.some(([q]) => near(q, m.a))) continue;
    const end: Vec2 = [m.a[0] + m.way[0], m.a[1] + m.way[1]];
    // A corner that goes nearly as far as the farthest, or the middle of an edge that goes as far.
    const goes = corners
      ? isCorner(m.a) && m.d >= far * PRINT.goesAsFar
      : isMiddle(m.a) && m.d > far - 1e-6;
    if (goes) marks.push(...arrow(pen, bowed(pen.P(m.a), pen.P(end), PRINT.bowHard)));
    else if (!corners && isMiddle(m.a)) {
      // The middle of an edge that comes in less far is pushed in.
      const inward: Vec2 = [c[0] - m.a[0], c[1] - m.a[1]];
      const came = (m.way[0] * inward[0] + m.way[1] * inward[1]) / Math.hypot(...inward);
      if (came < CREASE_LINES_MIN_TRAVEL) continue;
      const [q, e] = [pen.P(m.a), pen.P(c)];
      marks.push(...broad(pen, q, [e[0] - q[0], e[1] - q[1]], true));
    }
  }
  return marks;
}

/** The lines and arrows of a harder fold, as the scene has them, laid flat, and the sign of its kind. */
function creaseMarks(model: Model, j: number, pen: Pen): string[] {
  const step = model.steps[j]!;
  const first = step.phases[0]!;
  // A fold that waits for a turn of the paper is drawn on the paper as it lies before the turn.
  if (quarterOf(first) !== 0 && step.phases.length > 1) {
    const back = invert((first.transition as Extract<Transition, { kind: 'global' }>).move);
    const rest = { ...step, phases: step.phases.slice(1) };
    return creaseMarks({ ...model, steps: model.steps.with(j, rest) }, j, {
      ...pen,
      P: (p) => pen.P(apply(back, p)),
    });
  }
  const out: string[] = [];
  const guides = stepCreaseLines(model, j, 1, 0);
  const ways = guides
    .map((g) => g.shape.arrow)
    .filter((way) => way.length >= 6)
    .map((way): [Vec2, Vec2] => [at(way, 0), at(way, way.length - 3)]);
  if (first.op.kind === 'reverseFold') return reverseMarks(model, first, ways, pen);
  for (const { shape, line: drawn } of guides) {
    const { line, kind } = shape;
    if (drawn && line.length >= 6)
      out.push(...foldLine(pen, pen.P(at(line, 0)), pen.P(at(line, 3)), kind === 'mountain'));
  }
  // Two loose layers folded one after the other, each its half of one squash: both halves' lines.
  const second = step.phases[1];
  if (first.op.kind === 'collapse' && second?.op.kind === 'collapse') {
    const rest = { ...step, phases: step.phases.slice(1) };
    for (const { shape, line: drawn } of stepCreaseLines(
      { ...model, steps: model.steps.with(j, rest) },
      j,
      1,
      0,
    ))
      if (drawn && shape.line.length >= 6)
        out.push(
          ...foldLine(
            pen,
            pen.P(at(shape.line, 0)),
            pen.P(at(shape.line, 3)),
            shape.kind === 'mountain',
          ),
        );
  }
  const from = ways[0]?.[0];
  if (!from || !opensLayer(model, first)) {
    for (const [a, b] of ways) out.push(...arrow(pen, bowed(pen.P(a), pen.P(b), PRINT.bowHard)));
    const unfolded = model.creases.every((c) => (first.from.angle.get(c.id) ?? 0) === 0);
    if (unfolded && ways.length > 0) out.push(...sheetMarks(model, first, ways, pen));
    return out;
  }
  const [x0, y0, x1, y1] = stateBounds(model.facets, first.from);
  const heart = pen.P([(x0 + x1) / 2, (y0 + y1) / 2]);
  const start = pen.P(from);
  const to = ways[0]![1];
  const bare = guides.every((g) => !g.line);
  // The engine holds one side of the paper still; the hands do not. Where every crease of the
  // fold lies on one line and an outer point crosses it to meet its twin, the two come together,
  // each half the way, and the layers part between them.
  const lines = first.op.kind === 'collapse' ? first.op.creases.map((c) => c.line) : [];
  const mid = lerp(from, to, 0.5);
  const onBox = (q: Vec2): boolean =>
    Math.min(Math.abs(q[0] - x0), Math.abs(q[0] - x1), Math.abs(q[1] - y0), Math.abs(q[1] - y1)) <
    1e-6;
  const across =
    lines.length > 0 &&
    onBox(from) &&
    onBox(to) &&
    lines.every(({ p, d }) => {
      const off = (mid[0] - p[0]) * -d[1] + (mid[1] - p[1]) * d[0];
      const dot = (to[0] - from[0]) * d[0] + (to[1] - from[1]) * d[1];
      return Math.abs(off) < 1e-6 && Math.abs(dot) < 1e-6;
    });
  if (across) {
    const meet = pen.P(mid);
    // With no line in sight the fold's own line is drawn, from where the points meet to its far end.
    if (bare) {
      const { p, d } = lines[0]!;
      const far = first.from.leaves
        .flatMap((id) => planePoly(model.facets, first.from, id))
        .filter((q) => Math.abs((q[0] - p[0]) * -d[1] + (q[1] - p[1]) * d[0]) < 1e-6)
        .toSorted((q, t) => len(t, mid) - len(q, mid))[0];
      if (far && len(far, mid) > 1e-6) out.push(...foldLine(pen, meet, pen.P(far), true));
    }
    // Each stops short of the sign that stands where they meet.
    const other = pen.P(to);
    out.push(...arrow(pen, bowed(start, lerp(start, meet, PRINT.meetAt), PRINT.bowHard)));
    out.push(...arrow(pen, bowed(other, lerp(other, meet, PRINT.meetAt), -PRINT.bowHard)));
    out.push(...broad(pen, meet, [heart[0] - meet[0], heart[1] - meet[1]], false));
    return out;
  }
  // Two points that lie together and are drawn apart, with no line to fold on: each goes half the way.
  if (bare && ways.length > 1) {
    const half: Vec2 = [(to[0] - from[0]) / 2, (to[1] - from[1]) / 2];
    for (const side of [1, -1]) {
      const end = pen.P([from[0] + side * half[0], from[1] + side * half[1]]);
      out.push(...arrow(pen, bowed(start, end, side * PRINT.bowHard)));
    }
    out.push(...broad(pen, start, [heart[0] - start[0], heart[1] - start[1]], false));
    return out;
  }
  // A layer that opens is drawn from the point it is held at: a point that only follows has no
  // arrow. The sign points the way that point goes, or between its two ways.
  let sum: Vec2 = [0, 0];
  for (const [a, b] of ways) {
    if (len(a, from) > 1e-6) continue;
    const end = pen.P(b);
    out.push(...arrow(pen, bowed(start, end, PRINT.bowHard)));
    sum = [sum[0] + end[0] - start[0], sum[1] + end[1] - start[1]];
  }
  // A point pushed from inside the paper out to its rim has no room behind it: the sign stands
  // beside its way, on the layer that opens and short of the fold line, and points across it.
  if (!onBox(from) && onBox(to) && Math.hypot(...sum) > 1e-9) {
    const beside: Vec2 = [start[0] + sum[0] * PRINT.openAt, start[1] + sum[1] * PRINT.openAt];
    out.push(...broad(pen, beside, [-sum[1] * PRINT.bowHard, sum[0] * PRINT.bowHard], false));
    return out;
  }
  out.push(...broad(pen, start, sum, false));
  return out;
}

/** The fills of the paper's two sides. */
interface Sides {
  front: string;
  back: string;
}

/** The paper of a state: each layer from the lowest up, its edges, and the creases made before step `before`. */
function paper(
  model: Model,
  state: FlatState,
  before: number,
  { front, back }: Sides,
  pen: Pen,
): string[] {
  const out: string[] = [];
  const pts = (poly: readonly Vec2[]): string =>
    poly
      .map((p) => {
        const q = pen.P(p);
        pen.note(q);
        return `${r(q[0])},${r(q[1])}`;
      })
      .join(' ');
  const seg = (a: Vec2, b: Vec2, attrs: string): string => {
    const [p, q] = [pen.P(a), pen.P(b)];
    return `<line x1="${r(p[0])}" y1="${r(p[1])}" x2="${r(q[0])}" y2="${r(q[1])}" ${attrs}/>`;
  };
  const edge = `stroke="${ink}" stroke-width="${PRINT.edge}"`;
  const made = `stroke="${ink}" stroke-width="${PRINT.crease}" stroke-linecap="butt"`;
  const order = state.leaves.toSorted((a, b) => rankOf(state, a) - rankOf(state, b));
  for (const id of order) {
    const m = xfOf(state, id);
    const fill = det(m) > 0 ? front : back;
    out.push(
      `<polygon points="${pts(planePoly(model.facets, state, id))}" fill="${fill}" stroke="${fill}" stroke-width="0.12"/>`,
    );
    for (const [a, b] of sheetEdges(model, id)) out.push(seg(apply(m, a), apply(m, b), edge));
    for (const c of model.creases) {
      if (!c.facets.includes(id)) continue;
      const a = apply(m, c.a);
      const b = apply(m, c.b);
      if (Math.abs(state.angle.get(c.id) ?? 0) > 1) out.push(seg(a, b, edge));
      else if (c.firstCreasedStep !== null && c.firstCreasedStep < before)
        out.push(seg(a, b, made));
    }
  }
  return out;
}

/** A drawing and whether it carries a mark of its fold. */
export interface Drawing {
  svg: string;
  marked: boolean;
}

/**
 * Draws `state` with the creases made before step `before`, and the marks `marks` gives a pen.
 * The paper is drawn as large as the box lets it, up to `PRINT.sheetSide` a sheet's side; marks
 * that reach past the box press it smaller, down to `PRINT.minShrink` of that.
 */
function draw(
  model: Model,
  state: FlatState,
  before: number,
  room: number,
  marks: (pen: Pen) => string[],
  sides: Sides = { front: paleOf(model.meta.colorFront), back: white },
): Drawing {
  const box = PRINT.box;
  const [x0, y0, x1, y1] = stateBounds(model.facets, state);
  const fitW = box[0] - 2 * PRINT.inset;
  const fitH = box[1] - 2 * PRINT.inset - room;
  const pass = (scale: number, cx: number, cy: number): Pass => {
    const reach: Pass['reach'] = [Infinity, Infinity, -Infinity, -Infinity];
    const pen: Pen = {
      P: (p) => [(p[0] - cx) * scale + box[0] / 2, -(p[1] - cy) * scale + PRINT.inset + fitH / 2],
      note: (p) => {
        reach[0] = Math.min(reach[0], p[0]);
        reach[1] = Math.min(reach[1], p[1]);
        reach[2] = Math.max(reach[2], p[0]);
        reach[3] = Math.max(reach[3], p[1]);
      },
    };
    const sheet = paper(model, state, before, sides, pen);
    const laid = marks(pen);
    // The white under every mark lies below all their ink, so no mark's white cuts another's line.
    const under = laid.filter((m) => m.includes(`stroke="${white}"`));
    const over = laid.filter((m) => !m.includes(`stroke="${white}"`));
    return { parts: [...sheet, ...under, ...over], reach, marked: laid.length > 0 };
  };
  const alone = Math.min(
    Math.max(PRINT.sheetSide, PRINT.smallest / Math.max(x1 - x0, y1 - y0, 1e-9)),
    fitW / Math.max(x1 - x0, 1e-9),
    fitH / Math.max(y1 - y0, 1e-9),
  );
  let cx = (x0 + x1) / 2;
  let cy = (y0 + y1) / 2;
  let scale = alone;
  let out = pass(scale, cx, cy);
  // Marks that reach past the box: fit the paper and the marks together. A mark's own sizes do
  // not shrink with the paper, so one fit can fall short: it is tried a few times.
  for (let tries = 0; tries < PRINT.fitTries; tries++) {
    const [l, t, rr, b] = out.reach;
    const eps = 0.05;
    const inside =
      l >= PRINT.inset - eps &&
      t >= PRINT.inset - eps &&
      rr <= box[0] - PRINT.inset + eps &&
      b <= PRINT.inset + fitH + eps;
    if (inside) break;
    const next = Math.max(
      alone * PRINT.minShrink,
      Math.min(scale, (scale * fitW) / (rr - l), (scale * fitH) / (b - t)),
    );
    cx += ((l + rr) / 2 - box[0] / 2) / scale;
    cy -= ((t + b) / 2 - (PRINT.inset + fitH / 2)) / scale;
    scale = next;
    out = pass(scale, cx, cy);
  }
  return {
    svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${box[0]}mm" height="${box[1]}mm" viewBox="0 0 ${box[0]} ${box[1]}" stroke-linecap="round" stroke-linejoin="round" fill="none" overflow="visible" aria-hidden="true">${out.parts.join('')}</svg>`,
    marked: out.marked,
  };
}

/** Step `j` (0-based) of `model`: the paper before it, with its fold lines and arrows. */
export function drawStep(model: Model, j: number): Drawing {
  const step = model.steps[j]!;
  const first = step.phases[0]!;
  const room = step.phases.some((ph) => turns(ph) || quarterOf(ph) !== 0) ? PRINT.turnRoom : 0;
  return draw(model, first.from, j, room, (pen) => [
    ...step.phases.flatMap((_, i) => marksOf(model, step, i, pen, PRINT.box)),
    ...creaseMarks(model, j, pen),
  ]);
}

/** Whether step `j` (0-based) leaves the paper flat: one that opens it into a shape does not. */
export const endsFlat = (model: Model, j: number): boolean => {
  const end = model.steps[j]?.phases.at(-1)?.to;
  return end !== undefined && !end.shape;
};

/** The paper as step `j` (0-based) leaves it, in the two colors given; null where that is not flat. */
export function drawAfter(model: Model, j: number, sides: Sides): Drawing | null {
  const end = model.steps[j]?.phases.at(-1)?.to;
  if (!end || !endsFlat(model, j)) return null;
  const pale: Sides = { front: paleOf(sides.front), back: paleOf(sides.back) };
  return draw(model, end, j + 1, 0, () => [], pale);
}

/**
 * The model as its last step leaves it, where that is flat; null where the last step opens it into
 * a shape, which no flat drawing shows.
 */
export function drawEnd(model: Model): Drawing | null {
  const end = model.steps.at(-1)?.phases.at(-1)?.to;
  if (!end || end.shape) return null;
  return draw(model, end, model.steps.length, 0, () => []);
}
