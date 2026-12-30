// DSL operations: what a script writes, held unresolved until its step
// runs, then resolved against the current state into the engine's `Op`.
import { SNAP } from '../constants.ts';
import { side } from '../geom/line.ts';
import { applyFoldUnfold, applyRecordedFold, applyUnfold } from '../ops/basic.ts';
import { applyCollapse, applyPlaceTurn, placeNeedsTurn } from '../ops/collapse.ts';
import { applyPause, applyRotate, applyTurnOver } from '../ops/global.ts';
import { applyReverseFold } from '../ops/reverse.ts';
import { applyShape } from '../ops/shape.ts';
import { applyTuck } from '../ops/tuck.ts';
import type {
  CreaseSelect,
  Direction,
  FlatState,
  FoldSpec,
  LayerSelect,
  Line,
  LineSide,
  Mv,
  Op,
  PlaceSpec,
} from '../types.ts';
import type { BuildContext, LineRef, PointRef } from './context.ts';
import { paperOf } from './points.ts';

/** Sides as the folder sees them, from above. */
export type ScreenSide = 'left' | 'right' | 'above' | 'below';

export type LayerOption = 'all' | 'top' | 'bottom' | { through: PointRef[] } | { top: number };

export interface FoldOptions {
  /** The side that moves: the side holding a point, or a side as seen from above. */
  side: PointRef | ScreenSide;
  /** Default `valley`. */
  mv?: Mv;
  /** Default `all`. */
  layers?: LayerOption;
}

export interface FoldOp {
  kind: 'fold';
  line: LineRef;
  opts: FoldOptions;
}

export interface FoldUnfoldOp {
  kind: 'foldUnfold';
  line: LineRef;
  opts: FoldOptions;
}

export interface UnfoldOp {
  kind: 'unfold';
  stepId: string;
}

export interface TurnOverOp {
  kind: 'turnOver';
  axis: 'vertical' | 'horizontal';
}

export interface RotateOp {
  kind: 'rotate';
  deg: number;
}

export interface PauseOp {
  kind: 'pause';
}

/** Existing creases a collapse names: on the line, in the layers, between two points if given. */
export interface CreaseOption {
  line: LineRef;
  /** Default `all`: every layer the line runs through. */
  layers?: LayerOption;
  /** Only the part of the line between these two points. */
  between?: [PointRef, PointRef];
  /**
   * A name for the creases this selection finds, so the step's `solve` hints can drive them by
   * name instead of by crease id.
   */
  name?: string;
}

/** A crease line a collapse folds: valley or mountain as seen from above now. */
export interface CollapseCreaseOption extends CreaseOption {
  mv: Mv;
}

export interface CollapseOptions {
  creases: CollapseCreaseOption[];
  /** A paper point on the facet that stays still (a landmark or `pt([u, v])`). */
  root: PointRef;
  /** Existing folded creases whose sign flips. */
  flip?: CreaseOption[];
  /** Existing folded creases that open flat. */
  flatten?: CreaseOption[];
  /** A final rigid move: the point's image toward `to`, the top showing `face`. */
  place?: { point: PointRef; to: Direction; face?: 'front' | 'back' };
  /** Facet ids bottom to top (from `compile-model`): checked instead of searched. */
  order?: number[];
  /** Moved layers against still ones: which the layer search tries first. Default `front`. */
  side?: 'front' | 'back';
}

export interface CollapseOp {
  kind: 'collapse';
  opts: CollapseOptions;
}

export interface ReverseFoldOptions {
  /** Inside: the tip goes in between the flap's halves; outside: it wraps round them. */
  kind: 'inside' | 'outside';
  /** A point on the flap's tip (a landmark or `pt([u, v])`). */
  flap: PointRef;
}

export interface ReverseFoldOp {
  kind: 'reverseFold';
  line: LineRef;
  opts: ReverseFoldOptions;
}

export interface TuckOptions {
  /** A paper point on the pocket's covering layer: the fold goes in under it (valley) or over the pocket's bottom layer (mountain). */
  into: PointRef;
}

export interface TuckOp {
  kind: 'tuck';
  line: LineRef;
  opts: FoldOptions;
  pocket: TuckOptions;
}

/** A crease line `shape` opens: where it is, and the angle it stays folded to (0 < angle < 180). */
export interface ShapeCreaseOption {
  line: LineRef;
  /** Default `all`: every layer the line runs through. */
  layers?: LayerOption;
  /** Only the part of the line between these two points. */
  between?: [PointRef, PointRef];
  /** Degrees the crease stays folded to, as an angle between its two facets: 180 is flat folded. */
  angle: number;
  /**
   * Folds a crease that lies open, valley or mountain as seen from above on the last flat state.
   * Naming it lets another shape follow this one. Without it the crease is one folded already.
   */
  mv?: Mv;
}

export interface ShapeOptions {
  creases: ShapeCreaseOption[];
  /** A paper point on the facet that stays on the slab (a landmark or `pt([u, v])`). */
  root: PointRef;
  /**
   * Stand the model up as it opens: the paper turns about `line` (on the slab) by `angle` degrees,
   * the side to the line's left rising; the root turns with it.
   */
  turn?: { line: LineRef; angle: number };
  /**
   * Open the mouth between the two walls that `line` (the bottom edge) joins: their middles lean
   * out by `lean` degrees each and the paper bends to its side creases. Name no `creases` with it.
   */
  mouth?: { line: LineRef; lean: number };
  /**
   * Open the pocket over every corner round the center `at`: the corners turn down (away from the
   * pockets) by `lean` degrees, 0 to 90, and the paper stands on them. Name no `creases` with it.
   */
  pockets?: { at: PointRef; lean: number };
  /**
   * Pull a flat strip up into a box: its two sides lie folded in on top, and the ends stand up on
   * the two creases `ends` across it. Name no `creases` with it.
   */
  box?: { ends: [LineRef, LineRef] };
}

export interface ShapeOp {
  kind: 'shape';
  opts: ShapeOptions;
}

export type DslOp =
  | FoldOp
  | FoldUnfoldOp
  | UnfoldOp
  | TurnOverOp
  | RotateOp
  | PauseOp
  | CollapseOp
  | ReverseFoldOp
  | TuckOp
  | ShapeOp;

/** Fold along a line. */
export function fold(line: LineRef, opts: FoldOptions): FoldOp {
  return { kind: 'fold', line, opts };
}

/** Fold along a line, then open it again, leaving the crease. */
export function foldUnfold(line: LineRef, opts: FoldOptions): FoldUnfoldOp {
  return { kind: 'foldUnfold', line, opts };
}

/** Undo the fold a named earlier step made. */
export function unfold(stepId: string): UnfoldOp {
  return { kind: 'unfold', stepId };
}

/** Turn the paper over about its vertical (default) or horizontal center line. */
export function turnOver(axis: 'vertical' | 'horizontal' = 'vertical'): TurnOverOp {
  return { kind: 'turnOver', axis };
}

/** Turn the paper counter-clockwise, seen from above, by `deg` degrees. */
export function rotate(deg: number): RotateOp {
  return { kind: 'rotate', deg };
}

/** Fold along several creases at once: bases, petal, squash and sink folds. */
export function collapse(opts: CollapseOptions): CollapseOp {
  return { kind: 'collapse', opts };
}

/** Reverse the tip of a flap along a line, inside or outside. */
export function reverseFold(line: LineRef, opts: ReverseFoldOptions): ReverseFoldOp {
  return { kind: 'reverseFold', line, opts };
}

/** Fold along a line into a pocket instead of over everything. */
export function tuck(line: LineRef, opts: FoldOptions, pocket: TuckOptions): TuckOp {
  return { kind: 'tuck', line, opts, pocket };
}

/** End the flat part: open named creases to an angle and let the solver find the paper's shape. */
export function shape(opts: ShapeOptions): ShapeOp {
  return { kind: 'shape', opts };
}

/** A step with no motion. */
export function pause(): PauseOp {
  return { kind: 'pause' };
}

/** The side of `line` (relative to its direction) that a fold option names. */
export function resolveSide(ctx: BuildContext, line: Line, s: PointRef | ScreenSide): LineSide {
  if (typeof s === 'object') {
    const d = side(line, s.resolve(ctx));
    if (Math.abs(d) <= SNAP) throw new Error(`fold: ${s.label} lies on the fold line`);
    return d > 0 ? 'left' : 'right';
  }
  // The left of the direction faces perp(d) = (−dy, dx).
  const nx = -line.d[1];
  const ny = line.d[0];
  const horizontal = s === 'left' || s === 'right';
  const n = horizontal ? nx : ny;
  if (Math.abs(n) <= SNAP) {
    throw new Error(`fold: '${s}' is ambiguous for this line; name a landmark or the other axis`);
  }
  const wantPositive = s === 'right' || s === 'above';
  return n > 0 === wantPositive ? 'left' : 'right';
}

function resolveLayers(ctx: BuildContext, layers: LayerOption = 'all'): LayerSelect {
  if (typeof layers === 'object' && 'through' in layers) {
    return { through: layers.through.map((p) => paperOf(ctx, p)) };
  }
  return layers;
}

function resolveCrease(ctx: BuildContext, c: CreaseOption): CreaseSelect {
  const out: CreaseSelect = { line: c.line.resolve(ctx), layers: resolveLayers(ctx, c.layers) };
  if (c.between) out.segment = [c.between[0].resolve(ctx), c.between[1].resolve(ctx)];
  return out;
}

export function resolveFold(ctx: BuildContext, op: FoldOp | FoldUnfoldOp | TuckOp): FoldSpec {
  const line = op.line.resolve(ctx);
  return {
    line,
    side: resolveSide(ctx, line, op.opts.side),
    mv: op.opts.mv ?? 'valley',
    layers: resolveLayers(ctx, op.opts.layers),
  };
}

/** One motion of a step: what was done and the states either side of it. */
export interface RunPhase {
  op: Op;
  from: FlatState;
  to: FlatState;
  /** A collapse's named crease selections (`CreaseOption.name`) → the crease ids each found. */
  names?: Map<string, number[]>;
}

/**
 * Resolve and apply one operation to the context. Returns its phases in order (a `foldUnfold`
 * has two); `ctx.state` ends as the last phase's `to`. Set `ctx.stepId` first so a fold is
 * recorded for a later `unfold`.
 */
export function runOp(ctx: BuildContext, op: DslOp): RunPhase[] {
  const from = ctx.state;
  switch (op.kind) {
    case 'fold': {
      const spec = resolveFold(ctx, op);
      applyRecordedFold(ctx, spec);
      return [{ op: { kind: 'fold', ...spec }, from, to: ctx.state }];
    }
    case 'foldUnfold': {
      const spec = resolveFold(ctx, op);
      const { folded } = applyFoldUnfold(ctx, spec);
      return [
        { op: { kind: 'foldUnfold', part: 'fold', ...spec }, from, to: folded },
        { op: { kind: 'foldUnfold', part: 'unfold', ...spec }, from: folded, to: ctx.state },
      ];
    }
    case 'unfold': {
      // One phase per fold the step made, the last made first.
      const states = applyUnfold(ctx, op.stepId);
      return states.map((to, i) => ({
        op: { kind: 'unfold', stepId: op.stepId },
        from: i === 0 ? from : states[i - 1]!,
        to,
      }));
    }
    case 'turnOver':
      applyTurnOver(ctx, op.axis);
      return [{ op: { kind: 'turnOver', axis: op.axis }, from, to: ctx.state }];
    case 'rotate':
      applyRotate(ctx, op.deg);
      return [{ op: { kind: 'rotate', deg: op.deg }, from, to: ctx.state }];
    case 'pause':
      applyPause(ctx);
      return [{ op: { kind: 'pause' }, from, to: ctx.state }];
    case 'collapse':
      return runCollapse(ctx, op.opts);
    case 'reverseFold': {
      const line = op.line.resolve(ctx);
      const flap = paperOf(ctx, op.opts.flap);
      const result = applyReverseFold(ctx, { line, reverse: op.opts.kind, flap });
      return [
        {
          op: { kind: 'reverseFold', line, reverse: op.opts.kind, flap, rankedBy: result.rankedBy },
          from,
          to: ctx.state,
        },
      ];
    }
    case 'shape': {
      const root = paperOf(ctx, op.opts.root);
      const creases = op.opts.creases.map((c) => ({
        ...resolveCrease(ctx, c),
        angle: c.angle,
        ...(c.mv ? { mv: c.mv } : {}),
      }));
      const turn = op.opts.turn
        ? { line: op.opts.turn.line.resolve(ctx), angle: op.opts.turn.angle }
        : undefined;
      const m = op.opts.mouth;
      const open = m ? { mouth: { line: m.line.resolve(ctx), lean: m.lean } } : {};
      const p = op.opts.pockets;
      const cups = p ? { pockets: { at: p.at.resolve(ctx), lean: p.lean } } : {};
      const b = op.opts.box;
      const pulled = b ? { box: { ends: b.ends.map((l) => l.resolve(ctx)) as [Line, Line] } } : {};
      const stand = turn ? { turn } : {};
      const { angles, mouth, pockets, box } = applyShape(ctx, {
        creases,
        root,
        ...stand,
        ...open,
        ...cups,
        ...pulled,
      });
      return [
        {
          op: {
            kind: 'shape',
            angles,
            root,
            ...stand,
            ...(mouth ? { mouth } : {}),
            ...(pockets ? { pockets } : {}),
            ...(box ? { box } : {}),
            ...(ctx.state.chained ? { chained: true as const } : {}),
          },
          from,
          to: ctx.state,
        },
      ];
    }
    case 'tuck': {
      const spec = resolveFold(ctx, op);
      const into = paperOf(ctx, op.pocket.into);
      applyTuck(ctx, spec, into);
      return [{ op: { kind: 'tuck', into, ...spec }, from, to: ctx.state }];
    }
  }
}

/**
 * A collapse is one phase, then its `place` as up to two more: a turn-over when the top shows the
 * wrong face, and a rotation when the point does not already lie in the named direction.
 */
function runCollapse(ctx: BuildContext, o: CollapseOptions): RunPhase[] {
  const from = ctx.state;
  const creases = o.creases.map((c) => ({ ...resolveCrease(ctx, c), mv: c.mv }));
  const flipSel = (o.flip ?? []).map((c) => resolveCrease(ctx, c));
  const flattenSel = (o.flatten ?? []).map((c) => resolveCrease(ctx, c));
  const root = paperOf(ctx, o.root);
  const place: PlaceSpec | undefined = o.place && {
    point: paperOf(ctx, o.place.point),
    to: o.place.to,
    ...(o.place.face ? { face: o.place.face } : {}),
  };
  const result = applyCollapse(ctx, {
    creases,
    root,
    flip: flipSel,
    flatten: flattenSel,
    ...(o.order ? { order: o.order } : {}),
    ...(o.side ? { side: o.side } : {}),
  });
  const op: Op = { kind: 'collapse', creases, root, trace: result.trace };
  if (result.flip.length) op.flip = result.flip;
  if (result.flatten.length) op.flatten = result.flatten;
  if (place) op.place = place;
  if (o.order) op.order = o.order;
  const names = new Map<string, number[]>();
  const lists = [
    [o.creases, result.selected.creases],
    [o.flip ?? [], result.selected.flip],
    [o.flatten ?? [], result.selected.flatten],
  ] as const;
  for (const [opts, ids] of lists) {
    opts.forEach((c, k) => {
      if (c.name === undefined) return;
      names.set(c.name, [...(names.get(c.name) ?? []), ...ids[k]!]);
    });
  }
  const phase: RunPhase = { op, from, to: ctx.state };
  if (names.size) phase.names = names;
  const phases: RunPhase[] = [phase];
  if (!place) return phases;
  if (placeNeedsTurn(ctx, place)) {
    const before = ctx.state;
    applyTurnOver(ctx, 'vertical');
    if (placeNeedsTurn(ctx, place)) {
      throw new Error(`place: neither side of the model shows the ${place.face} on top`);
    }
    phases.push({ op: { kind: 'turnOver', axis: 'vertical' }, from: before, to: ctx.state });
  }
  const before = ctx.state;
  if (applyPlaceTurn(ctx, place)) {
    phases.push({ op: { kind: 'place', ...place }, from: before, to: ctx.state });
  }
  return phases;
}
