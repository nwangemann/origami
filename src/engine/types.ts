// Engine data model. The names are binding; fields may grow.

/** A 2D point or vector, in paper space (u, v) or plane space (x, y). */
export type Vec2 = readonly [number, number];

/**
 * A 2D isometry: x' = a·u + b·v + tx; y' = c·u + d·v + ty.
 * [[a, b], [c, d]] is orthogonal with det = ±1 (−1 means the facet is turned over).
 */
export interface Iso2 {
  a: number;
  b: number;
  c: number;
  d: number;
  tx: number;
  ty: number;
}

/** A directed line through `p` with unit direction `d`. "Left" is the side `d` turns toward counter-clockwise. */
export interface Line {
  p: Vec2;
  d: Vec2;
}

// --- Paper and facets ------------------------------------------------------------------------

/** A convex polygon of paper. Facet ids index the model's facet table: `facets[id].id === id`. */
export interface Facet {
  id: number;
  /** Paper space, counter-clockwise, at least 3 vertices, convex. */
  poly: Vec2[];
  /** The facet it was split from. */
  parent: number | null;
}

/** An edge between two facets, in paper space. */
export interface Crease {
  id: number;
  a: Vec2;
  b: Vec2;
  /** The two facets it joins (leaf facets of the current topology). */
  facets: [number, number];
  /** The first step that folded it; null = an internal split that was never folded (invisible). */
  firstCreasedStep: number | null;
}

/** One resting state of the paper. */
export interface FlatState {
  /** Facet ids that make up the paper now. */
  leaves: number[];
  /** Facet id → paper-to-plane transform. */
  xf: Map<number, Iso2>;
  /** Facet id → stacking rank (0 = bottom, larger = nearer the viewer). */
  rank: Map<number, number>;
  /** Crease id → degrees, derived. */
  angle: Map<number, number>;
  /** Only for non-flat `shape` states: crease id → degrees. */
  shape?: Map<number, number>;
  /** Only for `shape` states whose paper bends inside its facets: every bend. */
  bends?: Bend[];
  /** Only for `shape` states another shape may follow (`motion/chain.ts`). */
  chained?: true;
}

/**
 * A straight line inside a facet that the paper is bent along without being creased (a wall that
 * curves is flat strips between such lines).
 */
export interface Bend {
  facet: number;
  /** Paper space, on the facet's outline. */
  a: Vec2;
  b: Vec2;
  /** Signed degrees, as a crease's angle: positive is a valley seen from the paper's front. */
  angle: number;
}

// --- Operations -----------------------------------------------------------------------

/** Valley or mountain, as the folder sees it now (from above). */
export type Mv = 'valley' | 'mountain';

/** The moving side of a directed line, resolved from a landmark or a direction name. */
export type LineSide = 'left' | 'right';

/** Which layers on the moving side move. `through` holds paper points. */
export type LayerSelect = 'all' | 'top' | 'bottom' | { through: Vec2[] } | { top: number };

export interface FoldSpec {
  /** Plane-space line. */
  line: Line;
  side: LineSide;
  mv: Mv;
  layers: LayerSelect;
}

/** Existing creases a `collapse` names: those on the line (within `segment`, when given) in the chosen layers. */
export interface CreaseSelect {
  /** Plane-space line. */
  line: Line;
  layers: LayerSelect;
  /** Plane-space ends: only the part of the line between them. */
  segment?: [Vec2, Vec2];
}

/** A crease line a `collapse` folds, valley or mountain as seen from above now. */
export interface CollapseCrease extends CreaseSelect {
  mv: Mv;
}

/** Directions as the folder sees them from above. */
export type Direction = 'up' | 'down' | 'left' | 'right';

/** The final rigid move of a `collapse`. */
export interface PlaceSpec {
  /** A paper point whose image the move points `to`, seen from the model's center. */
  point: Vec2;
  to: Direction;
  /** Which side of the paper the top layer should show; the model turns over first if needed. */
  face?: 'front' | 'back';
}

/** What a `collapse` did, for the printout and the lab: the FK tree, the closure gap and the solver. */
export interface CollapseTrace {
  /** The root facet (it keeps its place). */
  root: number;
  /** Breadth-first tree: each facet's parent and the crease between them, with its angle. */
  tree: { facet: number; parent: number; crease: number; angle: number }[];
  /** The largest distance between the two images of a crease end (closure). */
  closureGap: number;
  /** Creases set by the collapse: crease id → angle. */
  assigned: [number, number][];
  /** Facets whose transform changed. */
  changed: number;
  /** Layer search nodes (0 when propagation alone decided the order or `order` was given). */
  nodes: number;
}

/** A resolved operation, as recorded on a phase. Lines are in plane space, points in paper space. */
export type Op =
  | ({ kind: 'fold' } & FoldSpec)
  /** Two phases of one step: the fold, then its exact inverse (`part` says which). */
  | ({ kind: 'foldUnfold'; part: 'fold' | 'unfold' } & FoldSpec)
  | { kind: 'unfold'; stepId: string }
  | { kind: 'turnOver'; axis: 'vertical' | 'horizontal' }
  | { kind: 'rotate'; deg: number }
  | {
      kind: 'reverseFold';
      line: Line;
      reverse: 'inside' | 'outside';
      /** A paper point on the flap's tip. */
      flap: Vec2;
      /** Who ordered the flap's layers: the formula, or the layer solver. */
      rankedBy: 'formula' | 'solver';
    }
  | {
      kind: 'collapse';
      creases: CollapseCrease[];
      /** A paper point on the root facet. */
      root: Vec2;
      /** Existing creases whose sign flips, and those opened to 0 (crease ids). */
      flip?: number[];
      flatten?: number[];
      place?: PlaceSpec;
      /** A given layer order, facet ids bottom to top: checked, not searched. */
      order?: number[];
      trace: CollapseTrace;
    }
  /** The rigid move that ends a `collapse` (its `place`), as a phase of its own. */
  | ({ kind: 'place' } & PlaceSpec)
  /** A fold into a pocket; `into` is a paper point on the pocket's covering layer. */
  | ({ kind: 'tuck'; into: Vec2 } & FoldSpec)
  | {
      kind: 'shape';
      angles: Map<number, number>;
      root: Vec2;
      turn?: ShapeTurn;
      mouth?: ShapeMouth;
      pockets?: ShapePockets;
      box?: ShapeBox;
      /** A shape another may follow. */
      chained?: true;
    }
  | { kind: 'pause' };

/**
 * A shape's turn: as the shape opens, the whole paper turns about `line` (plane space, on
 * the slab) by `angle` degrees, the side to the line's left rising. The root turns rigidly with it.
 */
export interface ShapeTurn {
  line: Line;
  angle: number;
}

/**
 * One corner of a mouth: the walls are bent along `rays`, straight lines from `apex`, from the
 * wall's flat middle to the `side` crease that joins the two walls. Plane space, unit directions.
 */
export interface MouthFan {
  apex: Vec2;
  rays: Vec2[];
  side: Vec2;
  /** +1 when the side lies counter-clockwise of the rays, −1 when clockwise. */
  turn: 1 | -1;
}

/**
 * A mouth (`mouth.ts`): two walls joined along a bottom edge and two side creases bow apart. Each
 * wall's flat middle leans out about `base` by `lean` degrees, and a fan at each bottom corner
 * curls the rest back to the side creases. Everything folded onto a wall bends with it. The bottom
 * edge may have no length: the side creases then meet at one point, both fans' apex. Paper joined to
 * both walls along the bottom edge alone stands between them and keeps its place.
 */
export interface ShapeMouth {
  /** The bottom edge, or the line through the point, plane space, directed with the walls on its left. */
  base: Line;
  /** The crease along the bottom edge; a mouth that closes at a point has none. */
  crease?: number;
  /** Walls that no crease joins along the bottom edge: the two facets that face each other there, lower then upper. */
  walls?: [number, number];
  lean: number;
  /** Leaves of the upper wall and all that lies on it; the rest go with the lower wall. */
  above: number[];
  /** Leaves that stand in the plane between the walls, on the bottom edge: a boat's sail. */
  standing?: number[];
  fans: [MouthFan, MouthFan];
}

/**
 * Pockets round a center (`pockets.ts`): a regular outline creased from its center to every corner
 * and edge middle stands up on its corners, and the loose pocket over each corner opens.
 */
export interface ShapePockets {
  /** The center, plane space. */
  at: Vec2;
  /** Degrees each corner turns out of the plane, away from the pockets. */
  lean: number;
  /** The side the pockets lie on: +1 on top of the stack, −1 underneath. */
  side: 1 | -1;
  /** The outline's corners, plane space, counter-clockwise. */
  tips: Vec2[];
  /** Leaf id → its sector: 2k from corner k to the middle of the edge after it, 2k + 1 from there on. */
  sector: Map<number, number>;
  /** The pockets' leaves; the rest ride on the body. */
  loose: number[];
}

/** A strip whose sides are folded in on top of it, pulled up into a box (`box.ts`). */
export interface ShapeBox {
  /** The middle of the floor, plane space. */
  at: Vec2;
  /** Unit, along the strip: from the floor's middle to the first end. */
  along: Vec2;
  /** Half the floor's length along the strip, half its width, and how high the walls are. */
  length: number;
  width: number;
  height: number;
  /** Leaf id → the body it moves with (`boxPose`). */
  part: Map<number, number>;
}

/**
 * One facet of a chained shape, joined to the one before it on the way out from the root. It turns
 * about `line` (plane space, its open side on the left) from `from` to `to` degrees away from its
 * place in the last flat state, the left side rising.
 */
export interface ChainLink {
  crease: number;
  leaf: number;
  /** The facet it turns on: the root, or a link's before it. */
  on: number;
  line: Line;
  from: number;
  to: number;
}

/** A shape that may follow a shape: every facet's turns over the last flat state, out from the root. */
export interface ShapeChain {
  root: number;
  links: ChainLink[];
}

// --- Transitions ------------------------------------------------------------------------

/**
 * A rigid flap of a `shape`: the moving facets, joined to the rest only by named creases on
 * `line`, turn about it by `angle` degrees, up toward the viewer when `mv` is valley (the flap
 * lies on top) and down when mountain; `line` is directed so the flap starts on its left.
 */
export interface OpenGroup {
  line: Line;
  mv: Mv;
  moving: number[];
  creases: number[];
  angle: number;
  /**
   * The group this flap hinges on, by its place in the phase's groups, where it is not the
   * root's part: the flap then turns about its line as that group carries it. A group comes
   * after the one it hinges on.
   */
  parent?: number;
}

/** One rigid hinge: the moving facets turn about `line` (plane space). */
export interface HingeGroup {
  line: Line;
  mv: Mv;
  moving: number[];
  creases: number[];
}

export type Transition =
  | { kind: 'none' }
  | { kind: 'global'; motion: 'turnOver' | 'rotate' | 'place'; move: Iso2 }
  | { kind: 'hinge'; group: HingeGroup }
  | { kind: 'hinges'; groups: HingeGroup[] }
  | {
      kind: 'open';
      groups: OpenGroup[];
      turn?: ShapeTurn;
      mouth?: ShapeMouth;
      pockets?: ShapePockets;
      box?: ShapeBox;
      chain?: ShapeChain;
    }
  /** An exact authored motion, by the name of its record (`motion/guides.ts`). */
  | { kind: 'guided'; guide: string }
  | { kind: 'solved' };

// --- Steps and models ------------------------------------------------------------------------

/** An authored camera. Angles in degrees. */
export interface CameraView {
  azimuth: number;
  elevation: number;
  distance?: number;
  target?: Vec2;
}

/** Step helpers. */
export interface HelperFlags {
  watchSlowly: boolean;
  tip: boolean;
  xray: boolean;
  altAngle: boolean;
  stepThrough: boolean;
  loop: boolean;
}

export interface Phase {
  /** What was done. */
  op: Op;
  from: FlatState;
  to: FlatState;
  transition: Transition;
  /** 0–0.5: how far this phase starts before the previous one ends (default 0). */
  overlap?: number;
  /** Guided and solved phases: the step's hints. Default: all creases together on e(t). */
  solve?: SolveHints;
}

/**
 * A crease group's window inside a solved phase: its creases go
 * from their `from` angle to their `to` angle on e(u), u = (t − start) / (end − start) clamped.
 * Changed creases no stage names use the whole phase.
 */
export interface CreaseStage {
  creases: readonly number[];
  start: number;
  end: number;
}

/**
 * An authored intermediate angle set: at progress `t` (0..1, the crease's
 * eased progress along its stage) the named creases reach these angles in degrees. Between
 * knots a target moves linearly in that progress.
 */
export interface ViaState {
  t: number;
  angles: Readonly<Record<number, number>>;
}

export interface SolveHints {
  stages?: readonly CreaseStage[];
  via?: readonly ViaState[];
  /**
   * Overrides the engine's choice of track (`motion/tracks.ts`), which is a guide wherever one
   * applies and the solver otherwise. `solved`: the solver, even where a guide applies.
   * `guided`: a guide. Naming a track that cannot play the step is a compile error.
   */
  track?: 'guided' | 'solved';
}

export interface Step {
  /** Stable slug: "kite-front", "petal-front", … */
  id: string;
  /** The instruction. */
  text: string;
  /** Optional second line, shown smaller. */
  tip?: string;
  /** One or more motions played in order. */
  phases: Phase[];
  view?: CameraView;
  /** The guide band's "Other angle"; default: the high view, turned from `view`. */
  altView?: CameraView;
  helpers?: Partial<HelperFlags>;
}

/** Paper size and shape for a model. */
export interface PaperSpec {
  shape: 'square' | 'rectangle' | 'any';
  aspect?: number;
  sizeCm: { min: number; ideal: number; max: number };
  weight?: 'thin' | 'any';
  note?: string;
}

/** Angles of the view of a finished model, degrees; what is left out is chosen from its shape. */
export interface FinishAngles {
  azimuth?: number;
  elevation?: number;
}

export interface ModelMeta {
  title: string;
  titleJa?: string;
  /** ○ simple, ◐ some care, ● patient. */
  difficulty: 1 | 2 | 3;
  /** A beginner's time. */
  minutes: number;
  paper: PaperSpec;
  colorFront: string;
  colorBack: string;
  /** The back's color in a word, for the scene's spoken description; white when it is not given. */
  backName?: string;
  /** The finished view's own angles, where the ones chosen from the finished shape hide what it is. */
  finish?: FinishAngles;
  /** The landing model (crane only). */
  featured?: boolean;
  provenance: string;
}

/** A problem the engine noticed while building a model that does not stop the build. */
export interface EngineWarning {
  /** Index into the model's steps (0-based). */
  step: number;
  kind: 'blocked';
  message: string;
}

/** The compiled result of a model script. */
export interface Model {
  id: string;
  title: string;
  meta: ModelMeta;
  /** The unfolded sheet's outline in paper space, counter-clockwise from corner A. */
  sheet: Vec2[];
  /** Named paper points (A, B, C, D, O). */
  landmarks: Map<string, Vec2>;
  /** Every facet ever made (the tree), indexed by id. */
  facets: Facet[];
  /** The final topology. */
  finalLeaves: number[];
  /** On the final topology. */
  creases: Crease[];
  steps: Step[];
  /**
   * states[0] = the flat sheet; states[k] = after step k (1-based), all on the final leaves.
   * Each phase's `from` and `to` are these same objects where they coincide.
   */
  states: FlatState[];
  /** What the operations noticed while building (blocked folds). */
  warnings: EngineWarning[];
}
