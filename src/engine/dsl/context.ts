// The build context a model script runs against: the facet tree, the
// creases of the current topology, the vertex registry and the current flat state. Points and
// lines in the DSL are references that resolve against it when their step runs.
import { VertexRegistry } from '../geom/registry.ts';
import { createInitialState, sheetPoly, type SheetStart } from '../state.ts';
import type { Crease, EngineWarning, Facet, FlatState, Line, Vec2 } from '../types.ts';

/** Which of several stacked images of a paper point to use. */
export type LayerPick = 'top' | 'bottom';

/** A point that resolves to plane space in the current state. */
export interface PointRef {
  readonly kind: 'point';
  /** Shown in error messages. */
  readonly label: string;
  /** The paper-space point, when the reference names one (landmarks and `pt([u, v])`). */
  readonly paper?: Vec2;
  /** The landmark name, when the reference names one. */
  readonly landmark?: string;
  readonly resolve: (ctx: BuildContext) => Vec2;
}

/** A directed line that resolves to plane space in the current state. */
export interface LineRef {
  readonly kind: 'line';
  readonly label: string;
  readonly resolve: (ctx: BuildContext) => Line;
}

export type { EngineWarning } from '../types.ts';

/** What a step's fold changed, kept so a later `unfold(stepId)` can undo it. */
export interface FoldRecord {
  /** The state before the step's fold, before its split. */
  before: FlatState;
  /** The facets the fold moved (leaves right after it). */
  moving: number[];
}

export interface BuildContext {
  /** Every facet ever made, indexed by id (append only). */
  facets: Facet[];
  /** The creases of the current topology: each joins two current leaves. */
  creases: Crease[];
  nextCreaseId: number;
  registry: VertexRegistry;
  /** The sheet outline in paper space. */
  sheet: Vec2[];
  /** Named paper points: A, B, C, D (corners counter-clockwise from bottom left) and O (center). */
  landmarks: Map<string, Vec2>;
  state: FlatState;
  /** The step being built (0-based); creases folded now record it as `firstCreasedStep`. */
  step: number;
  /** The id of the step being built; folds record themselves in `history` under it. */
  stepId: string;
  /** Step id → what its folds moved, in the order they were made. */
  history: Map<string, FoldRecord[]>;
  /** A crease cut from another by a later split → the crease it was cut from (its id stays). */
  creaseOrigin: Map<number, number>;
  warnings: EngineWarning[];
}

/** The named landmarks of a sheet outline. */
export function landmarksOf(sheet: readonly Vec2[]): Map<string, Vec2> {
  const [a, b, c, d] = sheet;
  if (!a || !b || !c || !d) throw new Error('landmarksOf: the sheet needs four corners');
  return new Map<string, Vec2>([
    ['A', a],
    ['B', b],
    ['C', c],
    ['D', d],
    ['O', [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2]],
  ]);
}

/** A fresh context holding the starting sheet. */
export function createContext(start: SheetStart = {}): BuildContext {
  const registry = new VertexRegistry();
  const { facets, state } = createInitialState(start, registry);
  const sheet = sheetPoly(start.paper).map((p) => registry.snap(p));
  return {
    facets,
    creases: [],
    nextCreaseId: 0,
    registry,
    sheet,
    landmarks: landmarksOf(sheet),
    state,
    step: 0,
    stepId: '',
    history: new Map(),
    creaseOrigin: new Map(),
    warnings: [],
  };
}
