// `npm run layers`: whether the layer rules are right. `src/engine/layers.ts` builds the rules for
// the solver and for the validators alike, so a rule it gets wrong is wrong in both, and neither
// notices. This checks them against an answer worked out another way.
//
// Small sheets are cut into a grid by lines, each line folded or left flat, and every order of
// the pieces is tried. Whether an order can be folded is read off whole numbers: along each unit
// of each line, whatever joins paper there (a fold, a flat crease, a piece that runs across) is
// two heights, and no two of those may cross. No polygon, tolerance or rule of the engine is in
// that answer, and on strips and maps of equal squares it must count the foldings that are known.
// The checker must then give the same answer for every order, and the solver must find an order
// exactly where there is one.
//
// The geometry under the rules is tried beside them, on polygons and lines at random: a split
// keeps the area, and a reflection made twice brings every point back. So is the windmill guide,
// which decides by itself what it can play: it must take the windmill base, and leave two sheets
// near it, whose paper would pass through itself, to the solver. And the twin squash: it must
// take a square opened on a triple blintz, and refuse the same fold with one half left shut or
// with two of a half's layers changing places. And the tuck of several layers: it must take the
// points of a folded letter, and refuse a pocket too deep to bow into and one whose closed side the
// point would have to cross.
import { compile } from '../src/engine/compile.ts';
import { defineModel } from '../src/engine/dsl/index.ts';
import { apply, compose, det, invert, isIsometry, isoEquals } from '../src/engine/geom/iso.ts';
import { reflectAcross, rotateAbout } from '../src/engine/geom/iso.ts';
import { lineAt, lineThrough, side } from '../src/engine/geom/line.ts';
import { signedArea, splitConvex, type Poly } from '../src/engine/geom/poly.ts';
import { dist } from '../src/engine/geom/vec.ts';
import { buildLayerProblem, checkLayerOrder, solveLayers } from '../src/engine/layers.ts';
import { phaseView } from '../src/engine/motion/coarse.ts';
import { slideTuck } from '../src/engine/motion/slide.ts';
import { twinSquash } from '../src/engine/motion/twin.ts';
import { windmillCollapse } from '../src/engine/motion/windmill.ts';
import { rankOf, xfOf } from '../src/engine/state.ts';
import { openSquare, tripleBlintz } from '../src/models/_bases/blintz.ts';
import type { Crease, Facet, FlatState, ModelMeta, Vec2 } from '../src/engine/types.ts';

/** How the finished sheets lie: turned by an odd angle, so no edge falls on a round number. */
const TURN = 0.7;
/** Rounding, and no more, in lengths and areas of a sheet about 1 wide. */
const NEAR = 1e-6;
const SEED = 20;
/** Sheets of unequal pieces, at random: how many, and the longest side of a piece, in units. */
const UNEVEN = 40;
const LONGEST = 3;
const SPLITS = 2000;
const REFLECTIONS = 500;

/** Sheets of equal squares, every line folded: columns, rows and the number of ways to fold them. */
const KNOWN: readonly [number, number, number][] = [
  // Strips of stamps (OEIS A000136).
  [2, 1, 2],
  [3, 1, 6],
  [4, 1, 16],
  [5, 1, 50],
  [6, 1, 144],
  // Maps two squares high (OEIS A001415).
  [2, 2, 8],
  [3, 2, 60],
];

const faults: string[] = [];

/** A repeatable number from 0 to 1 at each call. */
let dice = SEED;
function random(): number {
  dice = (Math.imul(dice, 1664525) + 1013904223) >>> 0;
  return dice / 2 ** 32;
}
const upTo = (n: number): number => Math.floor(random() * n);

/** One direction of a sheet: its pieces' lengths in units, and which lines between them fold. */
interface Axis {
  lengths: readonly number[];
  folds: readonly boolean[];
}
/** Where a piece of an axis lies once folded: from `lo`, and turned over or not. */
interface Laid {
  lo: number;
  length: number;
  turned: boolean;
}

/** Walks an axis: each piece goes on from the last one's end, back where the line is folded. */
function lay({ lengths, folds }: Axis): Laid[] {
  let at = 0;
  let turned = false;
  return lengths.map((length, i) => {
    if (i > 0 && folds[i - 1]) turned = !turned;
    const lo = turned ? at - length : at;
    at = turned ? at - length : at + length;
    return { lo, length, turned };
  });
}

/** Paper joined at one unit of a line: its piece on the low side, and on the high side; or a fold. */
interface Join {
  low: readonly number[];
  high: readonly number[];
}

/** Whether two joins at one place can be told apart in height all along: neither goes through. */
function clear(p: Join, q: Join, rank: readonly number[]): boolean {
  const within = (x: number, pair: readonly number[]): boolean =>
    rank[x]! > Math.min(...pair.map((k) => rank[k]!)) &&
    rank[x]! < Math.max(...pair.map((k) => rank[k]!));
  for (const at of ['low', 'high'] as const) {
    const [a, b] = [p[at], q[at]];
    // Two folds on one side: one lies inside the other, or they lie apart.
    if (a.length === 2 && b.length === 2 && within(b[0]!, a) !== within(b[1]!, a)) return false;
    // Paper that runs across cannot leave from between a fold's two layers.
    if (a.length === 2 && b.length === 1 && within(b[0]!, a)) return false;
    if (b.length === 2 && a.length === 1 && within(a[0]!, b)) return false;
  }
  if (p.low.length !== 1 || q.low.length !== 1) return true;
  // Both run across: the one above stays above.
  const above = (i: number, j: number): number => Math.sign(rank[i]! - rank[j]!);
  return above(p.low[0]!, q.low[0]!) * above(p.high[0]!, q.high[0]!) >= 0;
}

/** A sheet cut into a grid: the engine's facets, creases and state, and the joins to judge by. */
function sheetOf(x: Axis, y: Axis) {
  const [columns, rows] = [lay(x), lay(y)];
  const n = columns.length;
  const unit = 1 / x.lengths.reduce((sum, l) => sum + l, 0);
  const starts = ({ lengths }: Axis): number[] =>
    lengths.map((_, i) => lengths.slice(0, i).reduce((sum, l) => sum + l, 0) * unit);
  const [left, foot] = [starts(x), starts(y)];
  const facets: Facet[] = [];
  const xf: FlatState['xf'] = new Map();
  const up: boolean[] = [];
  const turn = rotateAbout([0, 0], TURN);
  rows.forEach((row, j) =>
    columns.forEach((column, i) => {
      const id = facets.length;
      const [x0, y0] = [left[i]!, foot[j]!];
      const [x1, y1] = [x0 + column.length * unit, y0 + row.length * unit];
      facets.push({
        id,
        poly: [
          [x0, y0],
          [x1, y0],
          [x1, y1],
          [x0, y1],
        ],
        parent: null,
      });
      const [a, d] = [column.turned ? -1 : 1, row.turned ? -1 : 1];
      const tx = column.lo * unit - a * (column.turned ? x1 : x0);
      const ty = row.lo * unit - d * (row.turned ? y1 : y0);
      xf.set(id, compose(turn, { a, b: 0, c: 0, d, tx, ty }));
      up.push(column.turned === row.turned);
    }),
  );

  const creases: Crease[] = [];
  const folded: boolean[] = [];
  const crease = (f: number, g: number, a: Vec2, b: Vec2, folds: boolean): void => {
    creases.push({ id: creases.length, a, b, facets: [f, g], firstCreasedStep: 0 });
    folded.push(folds);
  };
  // What is joined along each unit of each line, by the line and the unit of it.
  const joins = new Map<string, Join[]>();
  const join = (key: string, a: Join): void => void joins.set(key, [...(joins.get(key) ?? []), a]);
  /** The joins along one direction: `along` are the pieces it passes, `across` the bands it is in. */
  const scan = (
    name: string,
    along: Laid[],
    across: Laid[],
    id: (i: number, j: number) => number,
  ) =>
    across.forEach((band, j) => {
      for (let u = band.lo; u < band.lo + band.length; u++) {
        along.forEach((piece, i) => {
          const f = id(i, j);
          for (let v = piece.lo + 1; v < piece.lo + piece.length; v++) {
            join(`${name} ${v} ${u}`, { low: [f], high: [f] });
          }
          const next = along[i + 1];
          if (!next) return;
          const g = id(i + 1, j);
          const at = piece.turned ? piece.lo : piece.lo + piece.length;
          if (next.turned === piece.turned) {
            const [low, high] = piece.turned ? [g, f] : [f, g];
            join(`${name} ${at} ${u}`, { low: [low], high: [high] });
          } else {
            const both = [f, g];
            join(`${name} ${at} ${u}`, {
              low: piece.turned ? [] : both,
              high: piece.turned ? both : [],
            });
          }
        });
      }
    });
  scan('x', columns, rows, (i, j) => j * n + i);
  scan('y', rows, columns, (j, i) => j * n + i);
  rows.forEach((_, j) =>
    columns.forEach((__, i) => {
      const f = j * n + i;
      const [, , far, top] = facets[f]!.poly;
      if (i + 1 < n) crease(f, f + 1, [far![0], foot[j]!], far!, x.folds[i]!);
      if (j + 1 < rows.length) crease(f, f + n, top!, far!, y.folds[j]!);
    }),
  );
  const state: FlatState = {
    leaves: facets.map((f) => f.id),
    xf,
    rank: new Map(facets.map((f) => [f.id, f.id])),
    angle: new Map(),
  };
  /** The angles the creases take in an order, as a word (one letter a crease). */
  const signs = (rank: readonly number[]): string =>
    creases
      .map(({ facets: [f, g] }, k) => {
        if (!folded[k]) return '0';
        const [above, below] = up[f] ? [g, f] : [f, g];
        return rank[above]! > rank[below]! ? '+' : '-';
      })
      .join('');
  const places = [...joins.values()].filter((list) => list.length > 1);
  const folds = (rank: readonly number[]): boolean =>
    places.every((list) => list.every((p, i) => list.every((q, k) => k <= i || clear(p, q, rank))));
  return { facets, creases, folded, state, signs, folds };
}

/** Every order of `n` things, as the rank of each. */
function orders(n: number): number[][] {
  if (n === 0) return [[]];
  return orders(n - 1).flatMap((rank) =>
    Array.from({ length: n }, (_, at) => [...rank.map((r) => (r >= at ? r + 1 : r)), at]),
  );
}
const ordersOf = new Map<number, number[][]>();

const count = { sheets: 0, orders: 0, foldable: 0, solved: 0 };

/** Every order of one sheet by both answers, and the solver on every choice of its folds' angles. */
function trySheet(name: string, x: Axis, y: Axis): number {
  const sheet = sheetOf(x, y);
  const { facets, creases, folded, state } = sheet;
  const n = facets.length;
  if (!ordersOf.has(n)) ordersOf.set(n, orders(n));
  const problemOf = (signs: string) =>
    buildLayerProblem({
      facets,
      creases,
      state,
      angles: new Map(creases.map((c, k) => [c.id, { '+': 180, '-': -180 }[signs[k]!] ?? 0])),
    });
  const problems = new Map<string, ReturnType<typeof problemOf>>();
  let choices = [''];
  for (const folds of folded)
    choices = choices.flatMap((s) => (folds ? [`${s}+`, `${s}-`] : [`${s}0`]));
  for (const signs of choices) problems.set(signs, problemOf(signs));

  const can = new Set<string>();
  let ways = 0;
  for (const rank of ordersOf.get(n)!) {
    const signs = sheet.signs(rank);
    const want = sheet.folds(rank);
    if (want) {
      ways++;
      can.add(signs);
    }
    const broken = checkLayerOrder(problems.get(signs)!, (id) => rank[id]!);
    if (want !== (broken.length === 0)) {
      faults.push(
        `${name}: the order ${rank.join(' ')} ${want ? 'folds' : 'cannot be folded'}, and the ` +
          `rules say ${broken[0]?.message ?? 'it folds'}`,
      );
    }
  }
  for (const [signs, problem] of problems) {
    for (const front of ['front', 'back'] as const) {
      const found = solveLayers(problem, { side: front });
      count.solved++;
      if (found.ok !== can.has(signs)) {
        faults.push(
          `${name}: with the creases ${signs} the solver finds ${found.ok ? 'an order' : 'none'}, ` +
            `and there is ${can.has(signs) ? 'one' : 'none'}`,
        );
      } else if (found.ok) {
        const rank = facets.map((f) => found.rank.get(f.id)!);
        if (sheet.signs(rank) !== signs || !sheet.folds(rank))
          faults.push(`${name}: the solver's order ${rank.join(' ')} cannot be folded`);
      }
    }
  }
  count.sheets++;
  count.orders += ordersOf.get(n)!.length;
  count.foldable += ways;
  return ways;
}

const even = (n: number): Axis => ({
  lengths: Array.from({ length: n }, () => 1),
  folds: Array.from({ length: n - 1 }, () => true),
});
const uneven = (n: number): Axis => ({
  lengths: Array.from({ length: n }, () => 1 + upTo(LONGEST)),
  folds: Array.from({ length: n - 1 }, () => random() < 0.7),
});

for (const [columns, rows, ways] of KNOWN) {
  const name = `${columns} by ${rows} squares`;
  const found = trySheet(name, even(columns), even(rows));
  if (found !== ways) faults.push(`${name}: ${found} ways to fold it, where ${ways} are known`);
}
for (let k = 0; k < UNEVEN; k++) {
  const [x, y] = k % 4 === 0 ? [uneven(2), uneven(2)] : [uneven(3 + (k % 3)), uneven(1)];
  const words = [x, y].map((a) => `${a.lengths.join('-')} (${a.folds.map(Number).join('')})`);
  trySheet(`pieces of ${words.join(' by ')}`, x, y);
}

/** A convex polygon, counter-clockwise: points at random angles on an ellipse. */
function polygon(): Vec2[] {
  const [w, h] = [0.1 + random(), 0.1 + random()];
  return Array.from({ length: 3 + upTo(6) }, () => random() * 2 * Math.PI)
    .toSorted((a, b) => a - b)
    .map((t): Vec2 => [w * Math.cos(t), h * Math.sin(t)]);
}

for (let k = 0; k < SPLITS; k++) {
  const poly = polygon();
  // Through the middle at random, through a corner, and along an edge.
  const [a, b] = [poly[0]!, poly[1]!];
  const line =
    k % 3 === 0
      ? lineAt([random() - 0.5, random() - 0.5], random() * 360)
      : k % 3 === 1
        ? lineAt(a, random() * 360)
        : lineThrough(a, b);
  const pieces: Poly[] = splitConvex(poly, line);
  const areas = pieces.map((p) => (p.length ? signedArea(p) : 0));
  if (Math.abs(areas[0]! + areas[1]! - signedArea(poly)) > NEAR || Math.min(...areas) < 0)
    faults.push(`split ${k}: an area of ${signedArea(poly)} is cut into ${areas.join(' and ')}`);
  if (pieces.some((p, s) => p.some((q) => side(line, q) * (s === 0 ? 1 : -1) < -NEAR)))
    faults.push(`split ${k}: a piece reaches over the line`);
}

for (let k = 0; k < REFLECTIONS; k++) {
  const line = lineAt([random() - 0.5, random() - 0.5], random() * 360);
  const over = reflectAcross(line);
  const p: Vec2 = [random() - 0.5, random() - 0.5];
  const image = apply(over, p);
  const good =
    det(over) < 0 &&
    isIsometry(over) &&
    isoEquals(over, invert(over)) &&
    dist(apply(over, image), p) < NEAR &&
    dist(apply(over, line.p), line.p) < NEAR &&
    Math.abs(side(line, p) + side(line, image)) < NEAR;
  if (!good)
    faults.push(`reflection ${k}: a point does not come back, or not from its mirror place`);
}

const META: ModelMeta = {
  title: 'Windmill',
  difficulty: 1,
  minutes: 1,
  paper: { shape: 'square', sizeCm: { min: 15, ideal: 15, max: 15 } },
  colorFront: '#000000',
  colorBack: '#ffffff',
  provenance: '',
};
/** The middle square's edges, as shares of the sheet's side. */
const [LOW, HIGH] = [1 / 4, 3 / 4];

/**
 * Whether the guide takes a windmill collapse whose diagonals rise by `degrees`. The slants run to
 * the side edges; with `turned`, those of the right corners run to the bottom and top edges.
 */
function windmillTaken(degrees: number, turned: boolean): boolean {
  const run = LOW / Math.tan((degrees * Math.PI) / 180);
  const definition = defineModel('windmill', (m) => {
    m.start({ side: 'back-up' });
    const crease = (a: Vec2, b: Vec2, mv: 'valley' | 'mountain') => {
      const [p, q] = [m.pt([...a]), m.pt([...b])];
      return { line: m.line(p, q), between: [p, q] as [typeof p, typeof q], mv };
    };
    const edge = (a: Vec2, b: Vec2, corner: 'A' | 'B' | 'D') =>
      m.foldUnfold(m.line(m.pt([...a]), m.pt([...b])), { side: m.pt(corner) });
    m.step('edges', 'Fold the edges to the middle, then unfold.', [
      edge([LOW, 0], [LOW, 1], 'A'),
      edge([HIGH, 0], [HIGH, 1], 'B'),
      edge([0, LOW], [1, LOW], 'A'),
      edge([0, HIGH], [1, HIGH], 'D'),
    ]);
    const corners = [LOW, HIGH].flatMap((x) =>
      [LOW, HIGH].flatMap((y) => {
        const [right, top] = [x === HIGH, y === HIGH];
        const at = (u: number, v: number): Vec2 => [right ? 1 - u : u, top ? 1 - v : v];
        const slant = turned && right ? at(LOW + run, 0) : at(0, LOW + run);
        return [crease(at(LOW - run, 0), [x, y], 'valley'), crease(slant, [x, y], 'mountain')];
      }),
    );
    m.step('windmill', 'Bring all four edges to the middle at once.', [
      m.collapse({
        creases: [
          crease([LOW, LOW], [HIGH, LOW], 'valley'),
          crease([HIGH, LOW], [HIGH, HIGH], 'valley'),
          crease([HIGH, HIGH], [LOW, HIGH], 'valley'),
          crease([LOW, HIGH], [LOW, LOW], 'valley'),
          ...corners,
        ],
        root: m.pt([0.45, 0.52]),
      }),
    ]);
  });
  const { transition } = compile(definition, META).steps[1]!.phases[0]!;
  return transition.kind === 'guided' && transition.guide === windmillCollapse.name;
}

const WINDMILLS: readonly [string, number, boolean, boolean][] = [
  ['the windmill base', 45, false, true],
  ['a windmill whose diagonals miss the corners', 46, false, false],
  ['a windmill whose left and right corners differ', 45, true, false],
];
for (const [name, degrees, turned, want] of WINDMILLS) {
  if (windmillTaken(degrees, turned) !== want)
    faults.push(`${name}: the windmill guide ${want ? 'refuses' : 'takes'} it`);
}

/** A square opened on a triple blintz, on the facets it has at that moment. */
const opened = (() => {
  const definition = defineModel('opened', (m) => {
    tripleBlintz(m);
    m.step('open', 'Open the slit in the top square and press flat.', openSquare(m, 'top'));
  });
  const model = compile(definition, META);
  return phaseView(model, model.steps.at(-1)!.phases[0]!);
})();
/** The facets of that fold that turn without being mirrored: the inner layer of each half. */
const moved = (id: number): boolean =>
  !isoEquals(xfOf(opened.phase.to, id), xfOf(opened.phase.from, id));
const inner = opened.phase.from.leaves.filter(
  (id) =>
    moved(id) && det(compose(xfOf(opened.phase.to, id), invert(xfOf(opened.phase.from, id)))) > 0,
);
/** The fold with its last state changed: some facets left where they were, or two ranks swapped. */
function twinTaken(keep: readonly number[], swap: readonly number[]): boolean {
  const { from, to } = opened.phase;
  const xf = new Map(to.xf);
  for (const id of keep) xf.set(id, xfOf(from, id));
  const rank = new Map(to.rank);
  if (swap.length === 2) {
    rank.set(swap[0]!, rankOf(to, swap[1]!));
    rank.set(swap[1]!, rankOf(to, swap[0]!));
  }
  const phase = { ...opened.phase, to: { ...to, xf, rank } };
  return twinSquash.find(opened.model, phase) !== null;
}
/** One half: an inner layer and the moving facet joined to it that is not the shared layer. */
const halfOf = (id: number): number[] => [
  id,
  ...opened.model.creases
    .filter((c) => c.facets.includes(id) && (opened.phase.from.angle.get(c.id) ?? 0) === 0)
    .map((c) => (c.facets[0] === id ? c.facets[1] : c.facets[0]))
    .filter(moved),
];
const TWINS: readonly [string, boolean, boolean][] = [
  ['a square opened on a triple blintz', twinTaken([], []), true],
  ['a square with one half left shut', twinTaken(halfOf(inner[0]!), []), false],
  ['a square whose half changes its layers', twinTaken([], halfOf(inner[0]!)), false],
];
if (inner.length !== 2 || halfOf(inner[0]!).length !== 2)
  faults.push('the opened square has not two halves of two layers');
for (const [name, taken, want] of TWINS) {
  if (taken !== want) faults.push(`${name}: the twin squash ${want ? 'refuses' : 'takes'} it`);
}

/** A letter's first point tucked under its hem: with a hem this deep, and its band's ends folded in or not. */
function slideTaken(hem: number, ends: boolean): boolean {
  const length = 4 / 3;
  const definition = defineModel('tucked', (m) => {
    const point = () => m.pt([1 / 2, length - hem]);
    m.start({ paper: { width: 1, height: length }, side: 'front-up' });
    m.step('half', 'Half.', m.fold(m.centerLine('horizontal'), { side: 'below' }));
    m.step('hem', 'Hem.', m.fold(m.lineAt(point(), 0), { side: 'above' }));
    m.step('over', 'Over.', m.turnOver());
    m.step('right', 'Right.', m.fold(m.lineAt(point(), -45), { side: 'above' }));
    m.step('left', 'Left.', m.fold(m.lineAt(point(), 45), { side: 'above' }));
    const foot = () => m.pt([1 / 2, length - hem - 1 / 2]);
    m.step('band', 'Band.', m.fold(m.lineAt(foot(), 0), { side: 'below' }));
    m.step('again', 'Over.', m.turnOver());
    if (ends) {
      m.step('ends', 'Ends.', [
        m.fold(m.lineAt(point(), -45), { side: 'above' }),
        m.fold(m.lineAt(point(), 45), { side: 'above' }),
      ]);
    }
    const into = m.pt([1 / 2, hem / 3]);
    m.step('tuck', 'Tuck.', m.tuck(m.lineAt(foot(), 45), { side: 'below' }, { into }));
  });
  const model = compile(definition, META);
  const view = phaseView(model, model.steps.at(-1)!.phases[0]!);
  return slideTuck.find(view.model, view.phase) !== null;
}
const SLIDES: readonly [string, boolean, boolean][] = [
  ['a point under a narrow hem', slideTaken(1 / 14, true), true],
  ['a point under a deep hem', slideTaken(1 / 9, true), false],
  ['a point whose end sticks out past the pocket', slideTaken(1 / 14, false), false],
];
for (const [name, taken, want] of SLIDES) {
  if (taken !== want) faults.push(`${name}: the sliding tuck ${want ? 'refuses' : 'takes'} it`);
}

const SHOWN = 10;
for (const fault of faults.slice(0, SHOWN)) console.error(`layers: ${fault}`);
if (faults.length > SHOWN) console.error(`layers: and ${faults.length - SHOWN} more`);
console.log(
  `layers: ${count.orders} orders of ${count.sheets} sheets (${count.foldable} fold), ` +
    `${count.solved} searches, ${SPLITS} splits, ${REFLECTIONS} reflections and ${WINDMILLS.length} windmills, ${TWINS.length} twins, ${SLIDES.length} tucks, ${faults.length} faults`,
);
if (faults.length > 0) process.exitCode = 1;
