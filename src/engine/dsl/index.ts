// The model-script builder: `defineModel(id, (m) => { … })`. The builder `m`
// gathers the points, lines and operations of the DSL in one place and records the script's
// start and steps; `compile` runs them.
import type { ModelDefinition, ModelScript, ScriptStep, StepOptions } from '../compile.ts';
import type { SheetStart, StartSide } from '../state.ts';
import * as lines from './lines.ts';
import * as ops from './ops.ts';
import * as points from './points.ts';

export type { CreaseKey, ModelDefinition, SolveOptions, StepOptions } from '../compile.ts';
export type {
  CollapseOptions,
  CollapseCreaseOption,
  CreaseOption,
  FoldOptions,
  LayerOption,
  ReverseFoldOptions,
  TuckOptions,
  ShapeCreaseOption,
  ShapeOptions,
  ScreenSide,
  DslOp,
} from './ops.ts';
export type { PointRef, LineRef, LayerPick } from './context.ts';

/** How the sheet starts. */
export interface StartOptions {
  /** `'square'` (the default) or a rectangle's proportions; the short side becomes 1. */
  paper?: 'square' | { width: number; height: number };
  /** Which side faces up. Default `front-up` (the colored side). */
  side?: StartSide;
  /** Degrees counter-clockwise about the center, as seen from above. */
  rotate?: number;
}

/** The builder a model script writes against. */
export interface ModelBuilder {
  start(opts: StartOptions): void;
  /** One step: an id, its instruction and one or more operations, each played as a phase. */
  step(id: string, text: string, op: ops.DslOp | ops.DslOp[], opts?: StepOptions): void;
  // Points.
  pt: typeof points.pt;
  plane: typeof points.plane;
  mid: typeof points.mid;
  along: typeof points.along;
  intersect: typeof points.intersect;
  // Lines.
  line: typeof lines.line;
  bisector: typeof lines.bisector;
  angleBisector: typeof lines.angleBisector;
  perp: typeof lines.perp;
  pointOntoLine: typeof lines.pointOntoLine;
  lineAt: typeof lines.lineAt;
  edge: typeof lines.edge;
  centerLine: typeof lines.centerLine;
  // Operations.
  fold: typeof ops.fold;
  foldUnfold: typeof ops.foldUnfold;
  unfold: typeof ops.unfold;
  turnOver: typeof ops.turnOver;
  rotate: typeof ops.rotate;
  pause: typeof ops.pause;
  collapse: typeof ops.collapse;
  reverseFold: typeof ops.reverseFold;
  tuck: typeof ops.tuck;
  shape: typeof ops.shape;
}

function toSheetStart(opts: StartOptions): SheetStart {
  const out: SheetStart = {};
  if (opts.paper && opts.paper !== 'square') out.paper = opts.paper;
  if (opts.side) out.side = opts.side;
  if (opts.rotate) out.rotate = opts.rotate;
  return out;
}

/**
 * A model script. `body` runs each time the model is compiled, so it hot-reloads in the lab and
 * runs unchanged in Node scripts.
 */
export function defineModel(id: string, body: (m: ModelBuilder) => void): ModelDefinition {
  return {
    id,
    script: (): ModelScript => {
      let start: SheetStart = {};
      let started = false;
      const steps: ScriptStep[] = [];
      const m: ModelBuilder = {
        start(opts) {
          if (started || steps.length > 0) {
            throw new Error(`${id}: start() must come once, before the first step`);
          }
          started = true;
          start = toSheetStart(opts);
        },
        step(stepId, text, op, opts = {}) {
          steps.push({ id: stepId, text, ops: Array.isArray(op) ? op : [op], opts });
        },
        pt: points.pt,
        plane: points.plane,
        mid: points.mid,
        along: points.along,
        intersect: points.intersect,
        line: lines.line,
        bisector: lines.bisector,
        angleBisector: lines.angleBisector,
        perp: lines.perp,
        pointOntoLine: lines.pointOntoLine,
        lineAt: lines.lineAt,
        edge: lines.edge,
        centerLine: lines.centerLine,
        fold: ops.fold,
        foldUnfold: ops.foldUnfold,
        unfold: ops.unfold,
        turnOver: ops.turnOver,
        rotate: ops.rotate,
        pause: ops.pause,
        collapse: ops.collapse,
        reverseFold: ops.reverseFold,
        tuck: ops.tuck,
        shape: ops.shape,
      };
      body(m);
      return { start, steps };
    },
  };
}
