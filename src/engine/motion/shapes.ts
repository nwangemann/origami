// The shapes a model can open into at its end (`open` phases), in the order they are asked: a mouth
// (`mouth.ts`), pockets round a center (`pockets.ts`), a box pulled up from a strip (`box.ts`), a shape of a chain
// (`chain.ts`), and rigid flaps on hinges. One record holds
// what the engine needs of each: a new shape is a record here, beside the reading of what an author
// asks for (`ops/shape.ts`). Exact on ideal paper, checked by `open.ts`, played by `pose.ts`.
// Pure engine code.
import { MOUTH_FROM, MOUTH_MS, MOUTH_STAND_END, SNAP, SOLVED_MS } from '../constants.ts';
import { BOX_BODIES, boxParents, boxPivots, boxPose } from '../box.ts';
import { side } from '../geom/line.ts';
import { centroid, containsPoint } from '../geom/poly.ts';
import { normalize } from '../geom/vec.ts';
import { xfCompose, xfIdentity, xfRotation, type V3 } from '../geom/xf3.ts';
import { mouthGrid, mouthPose, mouthStrips, stripAt } from '../mouth.ts';
import { pocketBodies, pocketBody, pocketsPose, pocketTilt } from '../pockets.ts';
import { facetOf, planePoly, rankOf } from '../state.ts';
import type {
  Crease,
  Facet,
  FlatState,
  Line,
  Op,
  OpenGroup,
  Phase,
  ShapeBox,
  ShapeChain,
  ShapeMouth,
  ShapePockets,
  Transition,
} from '../types.ts';
import { chainPose, readChain } from './chain.ts';
import { CHAIN_MS } from './chainConstants.ts';
import { creaseSegment, inferMv } from './creases.ts';
import { smootherstep } from './ease.ts';

const DEG = Math.PI / 180;

export type OpenTransition = Extract<Transition, { kind: 'open' }>;
type ShapeOp = Extract<Op, { kind: 'shape' }>;
/** Writes the whole paper's turn at a share of it as body 0 of the transforms. */
type RootTurn = (share: number, out: Float64Array) => void;

/**
 * An `open` phase's rigid motion: each body's transform at the motion's progress e, on ideal paper
 * (every layer at height 0, plane space, z up). Body 0 is the root's part, then the groups. A
 * shape with a mouth (`mouth.ts`) has a body for every strip of each wall instead, one with pockets
 * (`pockets.ts`) a body for every sector and every half of a pocket, and body 0 is the whole paper's
 * turn alone.
 */
export interface OpenMotion {
  /** Leaf id → body index (with a mouth, the flat middle of the leaf's wall; see `bodyAt`). */
  body: Map<number, number>;
  bodies: number;
  /** Per body: the crease it hinges on (a group's first), or −1 for one with no hinge of its own. */
  hinge: Int32Array;
  /** Per body: the body it hinges on, 0 (the root's part) for all but a flap hinged on a flap. */
  parent: Int32Array;
  /** Leaves bend, so a leaf has several bodies and `bodyAt` is asked for every point. */
  bends: boolean;
  /** The motion eases its own parts, so it runs on plain time instead of eased progress. */
  ownClock: boolean;
  /** Two walls that close on each other (a mouth's), drawn without the slit between them. */
  walls: Pick<ShapeMouth, 'above' | 'walls' | 'crease' | 'standing'> | null;
  /** The body that holds plane point `p` of leaf `id` (on a bend, one of the two beside it). */
  bodyAt(id: number, p: ArrayLike<number>): number;
  /** How far the walls have opened at e, 0 to 1 (0 without walls). */
  opened(e: number): number;
  /**
   * The bodies keep the flat state's stack, and every layer is moved off its ideal place whole,
   * along the root's normal (a mouth, pockets); else each body has its own stack, about its hinge.
   */
  whole: boolean;
  /**
   * A shape of a chain: every facet is a body, and its layer is moved off it along its own normal,
   * from the height it has as the motion starts to the one it lands at (`chainStack`).
   */
  lands: boolean;
  /**
   * Per body, how high the axis it turns about lies, in layers, where the shape knows it: every
   * layer then keeps its height in the flat state from first to last. Null where the parts first
   * settle into stacks of their own.
   */
  pivots: Float64Array | null;
  /** How far a layer is moved for each unit of its height at e, when moved whole. */
  spread(e: number): number;
  /** Fills `out` (bodies × 12) with every body's transform at e. */
  at(e: number, out: Float64Array): void;
}

/** One kind of shape. `P` is what a compiled phase carries of it. */
interface OpenShape<P = unknown> {
  /** What the phase of a `shape` operation carries when it opens this shape, or null. */
  find(
    facets: readonly Facet[],
    creases: readonly Crease[],
    op: ShapeOp,
    from: FlatState,
  ): Omit<OpenTransition, 'kind' | 'turn'> | null;
  /** This shape's part of a compiled phase, or null when the phase opens another. */
  of(tr: OpenTransition): P | null;
  /** The rigid motion of its bodies, how they are stacked and on which clock they run. */
  motion(part: P, tr: OpenTransition, phase: Phase, turnTo: RootTurn): OpenMotion;
  /** Lines (plane space) that cut its bent leaves into cells of about `edge`, when any bend. */
  grid?(part: P, facets: readonly Facet[], from: FlatState, edge: number): Line[];
  /** The phase's duration. */
  durationMs: number;
}

/** Two walls bow apart, bent along the rays of a fan at each bottom corner. */
const mouthShape: OpenShape<ShapeMouth> = {
  find: (_facets, _creases, op) => (op.mouth ? { groups: [], mouth: op.mouth } : null),
  of: (tr) => tr.mouth ?? null,
  motion(mouth, tr, phase, turnTo) {
    const above = new Set(mouth.above);
    const strips = mouthStrips(mouth);
    const local = new Float64Array(strips * 2 * 12);
    const bodies = 1 + strips * 2;
    // Paper that stands between the walls keeps its place in the whole paper: body 0.
    const standing = new Set(mouth.standing);
    const first = (id: number): number => 1 + (above.has(id) ? strips : 0);
    const opened = (e: number): number => {
      const u = tr.turn ? (e - MOUTH_FROM) / (1 - MOUTH_FROM) : e;
      return smootherstep(Math.min(1, Math.max(0, u)));
    };
    return {
      body: new Map(phase.from.leaves.map((id) => [id, standing.has(id) ? 0 : first(id)])),
      bodies,
      hinge: new Int32Array(bodies).fill(mouth.crease ?? -1),
      parent: new Int32Array(bodies),
      bends: true,
      ownClock: true,
      walls: mouth,
      bodyAt: (id, p) => (standing.has(id) ? 0 : first(id) + stripAt(mouth, p)),
      opened,
      whole: true,
      lands: false,
      pivots: null,
      spread: () => 1,
      at(e: number, out: Float64Array): void {
        turnTo(tr.turn ? smootherstep(Math.min(1, e / MOUTH_STAND_END)) : 0, out);
        mouthPose(mouth, mouth.lean * opened(e), local);
        for (let k = 0; k < strips * 2; k++) xfCompose(out, 0, local, k * 12, out, (1 + k) * 12);
      },
    };
  },
  grid: (mouth, facets, from, edge) => mouthGrid(facets, from, mouth, edge),
  durationMs: MOUTH_MS,
};

/** A ring of sectors stands up on its corners as the loose pocket over each opens. */
const pocketsShape: OpenShape<ShapePockets> = {
  find: (_facets, _creases, op) => (op.pockets ? { groups: [], pockets: op.pockets } : null),
  of: (tr) => tr.pockets ?? null,
  motion(pockets, _tr, phase, turnTo) {
    const loose = new Set(pockets.loose);
    const count = pocketBodies(pockets);
    const local = new Float64Array(count * 12);
    const body = new Map(phase.from.leaves.map((id) => [id, 1 + pocketBody(pockets, loose, id)]));
    return {
      body,
      bodies: 1 + count,
      hinge: new Int32Array(1 + count).fill(-1),
      parent: new Int32Array(1 + count),
      bends: false,
      ownClock: false,
      walls: null,
      bodyAt: (id) => body.get(id)!,
      opened: () => 0,
      whole: true,
      lands: false,
      pivots: null,
      // Every sector leans from the upright by the same angle. Moved straight up by its height over
      // that angle's cosine, a layer lies its height off its sector, and still meets itself at
      // every crease between two of them.
      spread: (e) => 1 / pocketTilt(pockets, pockets.lean * e),
      at(e: number, out: Float64Array): void {
        turnTo(e, out);
        pocketsPose(pockets, pockets.lean * e, local);
        for (let k = 0; k < count; k++) xfCompose(out, 0, local, k * 12, out, (1 + k) * 12);
      },
    };
  },
  durationMs: MOUTH_MS,
};

/** The two ends of a flat strip rise as its folded-in sides part, and their corners fold shut. */
const boxShape: OpenShape<ShapeBox> = {
  find: (_facets, _creases, op) => (op.box ? { groups: [], box: op.box } : null),
  of: (tr) => tr.box ?? null,
  motion(box, _tr, _phase, turnTo) {
    const local = new Float64Array(BOX_BODIES * 12);
    const pose = boxPose(box);
    return {
      body: box.part,
      bodies: BOX_BODIES,
      hinge: new Int32Array(BOX_BODIES).fill(-1),
      parent: boxParents(),
      bends: false,
      ownClock: false,
      walls: null,
      bodyAt: (id) => box.part.get(id)!,
      opened: () => 0,
      whole: false,
      lands: false,
      pivots: boxPivots(),
      spread: () => 1,
      at(e: number, out: Float64Array): void {
        turnTo(e, out);
        pose(e, local);
        for (let k = 1; k < BOX_BODIES; k++) xfCompose(out, 0, local, k * 12, out, k * 12);
      },
    };
  },
  durationMs: MOUTH_MS,
};

/** A shape that may follow a shape: every facet turns on the one before it, out from the root. */
const chainShape: OpenShape<ShapeChain> = {
  find(facets, creases, op, from) {
    if (!op.chained) return null;
    const root = rootOf(facets, op, from);
    if (root === null) return null;
    return {
      groups: [],
      chain: readChain(facets, creases, from, op.angles, root),
    };
  },
  of: (tr) => tr.chain ?? null,
  motion(chain) {
    const bodies = 1 + chain.links.length;
    const body = new Map([[chain.root, 0]]);
    const hinge = new Int32Array(bodies).fill(-1);
    chain.links.forEach((l, k) => {
      body.set(l.leaf, k + 1);
      hinge[k + 1] = l.crease;
    });
    return {
      body,
      bodies,
      hinge,
      parent: new Int32Array(bodies),
      bends: false,
      ownClock: false,
      walls: null,
      bodyAt: (id) => body.get(id)!,
      opened: () => 0,
      whole: false,
      lands: true,
      pivots: null,
      spread: () => 1,
      at: chainPose(chain),
    };
  },
  durationMs: CHAIN_MS,
};

/** Rigid flaps turn about their hinges, or the paper turns up whole with none. */
const rigidShape: OpenShape<readonly OpenGroup[]> = {
  find(facets, creases, op, from) {
    if (op.angles.size === 0) return op.turn ? { groups: [] } : null;
    return rigidFlaps(facets, creases, op, from);
  },
  of: (tr) => tr.groups,
  motion(groups, _tr, phase, turnTo) {
    const bodies = 1 + groups.length;
    const body = new Map<number, number>(phase.from.leaves.map((id) => [id, 0]));
    const hinge = new Int32Array(bodies).fill(-1);
    const parent = new Int32Array(bodies);
    groups.forEach((g, gi) => {
      for (const id of g.moving) body.set(id, 1 + gi);
      hinge[1 + gi] = g.creases[0]!;
      if (g.parent !== undefined) parent[1 + gi] = 1 + g.parent;
    });
    const groupAxis = groups.map((g): V3 => [g.line.d[0], g.line.d[1], 0]);
    const groupSign = groups.map((g) => (g.mv === 'valley' ? 1 : -1));
    const scratch = new Float64Array(12);
    return {
      body,
      bodies,
      hinge,
      parent,
      bends: false,
      ownClock: false,
      walls: null,
      bodyAt: (id) => body.get(id)!,
      opened: () => 0,
      whole: false,
      lands: false,
      pivots: null,
      spread: () => 1,
      at(e: number, out: Float64Array): void {
        turnTo(e, out);
        // A group turns about its line, which runs with the flap on its left: valley up, mountain
        // down; then with the body it hinges on, which is the root's part or a group before it.
        groups.forEach((g, gi) => {
          xfRotation(g.line.p, groupAxis[gi]!, groupSign[gi]! * g.angle * DEG * e, scratch, 0);
          xfCompose(out, parent[1 + gi]! * 12, scratch, 0, out, (1 + gi) * 12);
        });
      },
    };
  },
  durationMs: SOLVED_MS,
};

/** Every shape, in the order they are asked. The flaps come last: any phase could be read as them. */
const OPEN_SHAPES: readonly OpenShape[] = [
  mouthShape,
  pocketsShape,
  boxShape,
  chainShape,
  rigidShape,
];

/** The transition of a `shape` operation, or null when no motion makes it. */
export function openShape(
  facets: readonly Facet[],
  creases: readonly Crease[],
  op: ShapeOp,
  from: FlatState,
): OpenTransition | null {
  for (const shape of OPEN_SHAPES) {
    const found = shape.find(facets, creases, op, from);
    if (found) return { kind: 'open', ...found, ...(op.turn ? { turn: op.turn } : {}) };
  }
  return null;
}

/** The shape a compiled phase opens. */
const shapeOf = (tr: OpenTransition): OpenShape => OPEN_SHAPES.find((s) => s.of(tr) !== null)!;

/** The duration of an `open` phase. */
export const openDurationMs = (tr: OpenTransition): number => shapeOf(tr).durationMs;

/** The lines an `open` phase's bent leaves are cut along (plane space), or null when none bend. */
export function gridOf(
  tr: OpenTransition,
  facets: readonly Facet[],
  from: FlatState,
  edge: number,
): Line[] | null {
  const shape = shapeOf(tr);
  return shape.grid?.(shape.of(tr), facets, from, edge) ?? null;
}

const motions = new WeakMap<Phase, OpenMotion | null>();

/** The rigid motion of an `open` phase (kept per phase), or null for any other phase. */
export function openMotion(phase: Phase): OpenMotion | null {
  if (motions.has(phase)) return motions.get(phase)!;
  const tr = phase.transition;
  const m = tr.kind === 'open' ? buildMotion(tr, phase) : null;
  motions.set(phase, m);
  return m;
}

function buildMotion(tr: OpenTransition, phase: Phase): OpenMotion {
  const turnAxis: V3 | null = tr.turn ? [tr.turn.line.d[0], tr.turn.line.d[1], 0] : null;
  // The root's part: the whole paper's turn about its line, the side to its left rising.
  const turnTo: RootTurn = (share, out) => {
    if (tr.turn && turnAxis)
      xfRotation(tr.turn.line.p, turnAxis, tr.turn.angle * DEG * share, out, 0);
    else xfIdentity(out, 0);
  };
  const shape = shapeOf(tr);
  return shape.motion(shape.of(tr), tr, phase, turnTo);
}

/** The facet that stays on the slab: the uppermost that holds the root point. */
const rootOf = (facets: readonly Facet[], op: ShapeOp, from: FlatState): number | null =>
  from.leaves
    .filter((id) => containsPoint(facetOf(facets, id).poly, op.root, SNAP))
    .toSorted((a, b) => rankOf(from, b) - rankOf(from, a) || a - b)[0] ?? null;

/**
 * The rigid flaps of a shape that names creases: cut the paper along the named creases only. The
 * parts must make a tree from the root's: every other part meets exactly one part nearer the
 * root, by named creases on one line, and turns about that line by how far its creases open, as
 * that part carries it (the crane's wings on its body; a flap hinged on a flap). Null when the
 * named creases do not cut the paper so: no motion makes such a shape, and the model does not
 * compile. The exact check (`checkOpenShape`) judges the result.
 */
function rigidFlaps(
  facets: readonly Facet[],
  creases: readonly Crease[],
  op: ShapeOp,
  from: FlatState,
): { groups: OpenGroup[] } | null {
  const named = op.angles;
  const part = new Map<number, number>(from.leaves.map((id) => [id, id]));
  const find = (id: number): number => {
    let r = id;
    while (part.get(r) !== r) r = part.get(r)!;
    part.set(id, r);
    return r;
  };
  for (const c of creases) {
    if (named.has(c.id)) continue;
    const a = find(c.facets[0]);
    const b = find(c.facets[1]);
    if (a !== b) part.set(a, b);
  }
  const rootLeaf = rootOf(facets, op, from);
  if (rootLeaf === null) return null;
  const root = find(rootLeaf);
  // The parts that named creases join, each pair once, in the order the creases come.
  const joins: { a: number; b: number; creases: Crease[] }[] = [];
  for (const c of creases) {
    if (!named.has(c.id)) continue;
    const a = find(c.facets[0]);
    const b = find(c.facets[1]);
    // Both sides in one part: the crease cannot open.
    if (a === b) return null;
    const join = joins.find((j) => (j.a === a && j.b === b) || (j.a === b && j.b === a));
    if (join) join.creases.push(c);
    else joins.push({ a, b, creases: [c] });
  }
  // The tree from the root's part: a flap is hinged on the part through which it was reached. A
  // join between two parts already reached closes a ring, which no set of rigid flaps opens.
  interface Flap {
    part: number;
    on: number;
    creases: Crease[];
    ids: number[];
  }
  const flaps: Flap[] = [];
  const reached = new Set([root]);
  const open = [...joins];
  for (;;) {
    const k = open.findIndex((j) => reached.has(j.a) !== reached.has(j.b));
    if (k < 0) break;
    const [j] = open.splice(k, 1);
    const [on, far] = reached.has(j!.a) ? [j!.a, j!.b] : [j!.b, j!.a];
    reached.add(far);
    flaps.push({ part: far, on, creases: j!.creases, ids: [] });
  }
  if (open.length > 0) return null;
  for (const id of from.leaves) flaps.find((f) => f.part === find(id))?.ids.push(id);
  const nested = flaps.some((f) => f.on !== root);
  const groups: OpenGroup[] = [];
  for (const f of flaps) {
    const [p, q] = creaseSegment(from, f.creases[0]!);
    const line0: Line = { p, d: normalize([q[0] - p[0], q[1] - p[1]]) };
    for (const c of f.creases) {
      const [a, b] = creaseSegment(from, c);
      if (Math.abs(side(line0, a)) > SNAP || Math.abs(side(line0, b)) > SNAP) return null;
    }
    const angles = f.creases.map(
      (c) => Math.abs(from.angle.get(c.id) ?? 0) - Math.abs(named.get(c.id) ?? 0),
    );
    if (angles.some((a) => Math.abs(a - angles[0]!) > SNAP)) return null;
    const c = centroid(planePoly(facets, from, f.ids[0]!));
    const line: Line = side(line0, c) >= 0 ? line0 : { p: line0.p, d: [-line0.d[0], -line0.d[1]] };
    // Where flaps hinge on flaps, each is judged against the part it hinges on alone: the flaps
    // it carries lie on its other side.
    const on = flaps.find((g) => g.part === f.on);
    const beside: FlatState = nested
      ? { ...from, leaves: from.leaves.filter((id) => find(id) === f.on || f.ids.includes(id)) }
      : from;
    groups.push({
      line,
      // A flap opens away from the paper it lies against: up from on top, down from underneath.
      mv: inferMv(facets, beside, beside, new Set(f.ids)),
      moving: f.ids,
      creases: f.creases.map((x) => x.id),
      angle: angles[0]!,
      ...(on ? { parent: flaps.indexOf(on) } : {}),
    });
  }
  if (groups.length === 0) return null;
  return { groups };
}
