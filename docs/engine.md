# The fold engine

`src/engine/` turns a model script into real folded states of one sheet and the motions between them. It is pure TypeScript, with no React, three.js or DOM imports. [Motion](motion.md) describes how each motion looks and plays; [Writing a model](authoring.md) describes the script vocabulary.

## Coordinates

- **Paper space** is the unfolded sheet in `(u, v)`; the short side is 1. The corners are A (bottom left), B, C, D counter-clockwise, and the center is O.
- **Plane space** is the table seen from above, `x` right and `y` away from the viewer. Every flat state lives here.
- **World** is meters, Y up: plane `(x, y)` maps to `(x·s, h, −y·s)`, with `s` the short side (`SHEET_METERS`) and `h` the height above the slab.
- **Crease angles** are degrees in `[−180, 180]`, positive for a valley seen from the paper's front. Scripts say valley and mountain as the folder sees them, and the engine converts.

## Data model

The types are in `src/engine/types.ts`.

| Type        | What it is                                                                                                                       |
| ----------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `Facet`     | A convex polygon in paper space, with the facet it was split from.                                                               |
| `Crease`    | An edge between two facets, with the first step that folded it.                                                                  |
| `FlatState` | Per facet, its paper-to-plane transform and stacking rank; derived crease angles; for an opened shape, its angles and its bends. |
| `Phase`     | One operation, the states before and after it, and its `Transition` (motion class).                                              |
| `Step`      | Instruction text and one or more phases.                                                                                         |
| `Model`     | The sheet, the facet tree, the creases, the steps, and the state after each step.                                                |

A bend is a straight line inside a facet along which the paper curves without a crease.

## Geometry kernel (`src/engine/geom/`)

The sheet is convex and is only ever split by straight lines, so every facet is convex and the kernel stays small: vectors, directed lines, 2D isometries (`Iso2`), rigid transforms of space, convex splitting and clipping, a vertex registry that gives neighboring facets the same corners, and a box tree for finding nearby triangles. Predicates use the tolerances `EPS`, `SNAP` and `AREA_EPS` in `constants.ts`.

### Equal lengths and the last bit

The bake runs in Node and the page in any browser, and the two can round a sine differently in its last bit. A folded model is full of equal lengths, so a plain `<` could pick one here and another there, and the page would cut the paper differently from the bake. Therefore:

- a choice takes the first candidate within `SNAP`, never the outright largest or nearest;
- a limit counts as met when a length equals it but for the last bit;
- shared corners are found by distance, not by rounded coordinates;
- numbers are rounded to steps that are powers of two, so halves and quarters of the sheet never fall on a rounding border.

`npm run ties` compiles and meshes every model with sines, roots and arctangents nudged by one bit, and fails if anything differs.

## Flat states (`src/engine/state.ts`)

- The starting sheet is one facet centered on the plane's origin. A back-up start mirrors it left to right.
- **Crease angles are derived** from facing and order: 0 when both facets face the same way, +180 when the up-facing facet lies under the down-facing one, −180 otherwise.
- **Levels** give a piece of paper its height, `level · TH`, where `TH` is the thickness of the paper. Facets joined by open creases form one piece at one height. A piece lies one level above the highest piece under it, so pieces that do not overlap never pile up. Levels depend on the state alone, so heights agree where one phase ends and the next begins.

## Operations

A script's points and lines are references (`src/engine/dsl/`) that resolve against the state their step starts from. Each operation then builds a new state.

| Script call              | Implemented in    | Motion class                                                   |
| ------------------------ | ----------------- | -------------------------------------------------------------- |
| `m.fold`                 | `ops/fold.ts`     | `hinge`                                                        |
| `m.foldUnfold`           | `ops/basic.ts`    | `hinge`, two phases                                            |
| `m.unfold`               | `ops/basic.ts`    | `hinge`, one phase per fold undone                             |
| `m.turnOver`, `m.rotate` | `ops/global.ts`   | `global`                                                       |
| `m.pause`                | `ops/global.ts`   | `none`                                                         |
| `m.reverseFold`          | `ops/reverse.ts`  | `guided`                                                       |
| `m.tuck`                 | `ops/tuck.ts`     | `guided`                                                       |
| `m.collapse`             | `ops/collapse.ts` | `guided` or `solved`, then `global` phases if `place` moves it |
| `m.shape`                | `ops/shape.ts`    | `open`                                                         |

The class column is typical: the classifier decides from the states, not from the call.

**Fold.** The layers with paper beyond the line are found, and the script's `layers` option chooses among them, together with all paper joined to them on that side. Only the chosen layers are split, so a layer the line merely crosses stays whole. The moving part is reflected across the line and stacked in reverse order, on top for a valley and underneath for a mountain. Moving paper that would pass through a layer that stays gives a `blocked` warning.

**Unfold** returns the facets a named step moved to where they were, last fold first.

**Turning.** `turnOver` mirrors every facet across the outline's center line and reverses the stack. `rotate` turns the paper about its area-weighted center.

### Reverse folds

`reverseFold` reflects the tip of a flap across a line, and only the flap's own layers are cut.

1. The flap's layers are divided into a front and a back half at its **spine**, the folded edge that joins them. A flap with no spine beyond the line is an error.
2. A formula orders the reflected pieces: between the two halves for an inside fold, around them for an outside fold. Other paper lying between the flap's layers stays where it is.
3. If the formula breaks a layer rule, the layer solver looks for an order. If there is none, the fold is an error.

The line decides which kind is possible. An inside fold's tip must come out through the flap's open edge; an outside fold's must turn out past the spine.

### Tuck

A fold whose moving block goes into a pocket: just under the highest layer that holds the point `into` for a valley, just over the lowest for a mountain. It is never a `hinge`, because the pocket's cover has to lift to let the paper in. The moving block may be several layers thick, and so may the cover.

### Collapse

`collapse` folds several creases at once, and is the one operation that takes crease angles as input.

1. Each named line selects layers and splits their facets, and its creases get ±180. Folded creases can also change sign or open flat.
2. From the root facet, which stays still, every facet's place follows across the creases.
3. **Closure:** every crease's two facets must agree on where it lies, within `CLOSURE_GAP`. Otherwise the assignment cannot fold flat, and the error names the creases that stay open.
4. The layer solver orders the facets, or checks the order the script gives.
5. An optional `place` turns the whole model to face a given way.

A base folded from the flat sheet, a [windmill base](motion.md#windmill-collapse), a [squash fold](motion.md#squash-fold), a [twin squash](motion.md#twin-squash) and a [pull](motion.md#pull) have exact motions; any other collapse is solved.

### Shape

`shape` ends a model in a form that is not flat. It keeps the flat state's places and ranks and adds the angles its creases open to. There are four forms that end a model, each of which can also turn it to stand:

- **Flaps:** the named creases cut the paper into rigid flaps that make a tree from the root's part: each is joined along one line to the root's part or to the flap that carries it.
- **Mouth** (`src/engine/mouth.ts`): two walls joined along a bottom edge, or meeting at a point, bow apart. The walls curve, and the state lists each bend ([ADR 5](adr/0005-shapes-a-model-opens-into.md)). Paper joined to both walls along the bottom edge alone stands between them, like a boat's sail ([ADR 23](adr/0023-a-boat-is-pulled-flat-then-opened.md)).
- **Pockets** (`src/engine/pockets.ts`): the pockets over the corners of a creased outline open around its center ([ADR 5](adr/0005-shapes-a-model-opens-into.md)).
- **Box** (`src/engine/box.ts`): the ends of a flat strip rise as the sides folded in on top of it part, and each corner folds shut against its end ([ADR 5](adr/0005-shapes-a-model-opens-into.md)).

A shape that folds creases lying open is one of a **chain** ([ADR 33](adr/0033-a-shape-may-follow-a-shape.md)): another such shape may follow it, as a tray's walls go up one after the other. Each carries every angle set so far, over the places and ranks of the last flat state, and `motion/chain.ts` places the paper from the angles.

Any other shape does not compile, and no flat operation may follow one.

## Compiling a model (`src/engine/compile.ts`)

`compile(definition, meta)` runs the script's steps in order. An error names the model and the step.

**One topology.** Folds only ever split facets, so the facets after the last step are the finest cut of the sheet. Every earlier state is re-expressed on them, each facet taking the transform and rank of its ancestor at the time. One mesh then serves the whole model. A crease made later lies flat in earlier states and shows only from the step that folds it.

`node scripts/compile-model.ts <id>` prints every state, each phase's motion class and the validator's findings.

## Layer order (`src/engine/layers.ts`)

Where facets overlap, their order must meet six rules. The taco and tortilla rules are named after those of Jason Ku's Flat-Folder; the code is this project's own.

1. **Crease:** the angle of a folded crease fixes which of its two facets is above.
2. **Kept order:** two overlapping facets that did not move keep their order.
3. **Taco–tortilla:** a facet that crosses a fold's edge lies above both of the fold's layers or below both.
4. **Taco–taco:** two folds that share an edge on the same side nest or stack, never interleave.
5. **Tortilla–tortilla:** paper that runs flat across a line keeps the same order on both sides of it.
6. **Acyclic:** the relation extends to a total order.

One module builds these rules, checks a claimed order (`checkLayerOrder`) and searches for one (`solveLayers`). The search is depth first over the overlapping pairs: it applies the fixed pairs, propagates what they force, tries the most constrained pair next, and gives up after `LAYER_NODE_CAP` attempts.

The checker and the solver share the rules, so neither could notice a wrong one. `npm run layers` can: it tries every order of the pieces of small folded sheets against an answer worked out without the engine's rules.

## Motion classes (`src/engine/motion/`)

`classify.ts` compares a phase's two states:

| Class             | When                                                                                | Played by                                                                                                                          |
| ----------------- | ----------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `none`            | Nothing moves                                                                       | A short hold                                                                                                                       |
| `global`          | Every facet makes the same move                                                     | `global.ts`                                                                                                                        |
| `hinge`, `hinges` | The moving facets reflect across one line, or several, holding every changed crease | `hinge.ts`                                                                                                                         |
| `open`            | A shape                                                                             | `shapes.ts`                                                                                                                        |
| `guided`          | A guide applies                                                                     | An exact authored motion: `soft.ts`, `book.ts`, `tuck.ts`, `slide.ts`, `base.ts`, `squash.ts`, `twin.ts`, `windmill.ts`, `pull.ts` |
| `solved`          | Anything else                                                                       | Baked frames from the solver                                                                                                       |

`tracks.ts` asks the guides, listed in `guides.ts`, before it falls back to the solver. A step's `solve.track` hint can override that. [ADR 6](adr/0006-motion-tracks.md) gives the reasons, and [motion](motion.md) describes each guide.

`pose.ts` places every vertex for a model and a playhead value. `penetration.ts` and `strain.ts` measure whether paper passes through paper and how far it stretches.

### Solved motion

The solver (`pbd.ts`, driven by `solve.ts`) is position-based dynamics on a coarse mesh of paper without thickness. It holds edge lengths and flat facets while the creases turn toward each frame's angles. It works on the facets the paper has at that phase, not the model's final ones (`coarse.ts`), so later steps cannot change an earlier motion. Playback interpolates the frames, stacks the layers by level (`stacking.ts`) and meets the exact start and end poses.

A motion that stretches an edge by more than `SOLVED_RESIDUAL_MAX` is an error, and nothing stands in for it.

## Baking

`npm run bake` computes ahead of time what would be slow in a browser ([ADR 10](adr/0010-motion-is-baked-and-judged-as-drawn.md)). Files for published models go to `public/models/`, the rest to `src/lab/baked/`. Size budgets are in `scripts/bake-budgets.ts`.

| File                    | Holds                                                                                                    | Written for                  | Format                  |
| ----------------------- | -------------------------------------------------------------------------------------------------------- | ---------------------------- | ----------------------- |
| `<id>.baked.json`       | Guided and solved motions                                                                                | Models that have such phases | `motion/baked.ts`       |
| `<id>.open.baked.json`  | How open the paper is to light in each resting state; how far an opening shape rises to rest on the slab | Every model                  | `motion/openness.ts`    |
| `<id>.frame.baked.json` | The corners that decide the camera's fit                                                                 | Every model                  | `motion/framingSets.ts` |
| `<id>.end.baked.json`   | The finished paper                                                                                       | Whole models                 | `motion/finished.ts`    |
| `<id>.bloom.baked.json` | The finished model opening into its sheet                                                                | Published models             | `motion/bloom.ts`       |

- **Motions.** Solved frames are stored as 16-bit integers over their bounding box. A guided phase stores no frames, because the reader makes its exact poses again.
- **Hash** (`motion/hash.ts`). Each file carries a hash of the format and solver versions, every number in `constants.ts`, the numbers of the guides the model plays, and the compiled model. Text, views and meta are left out. Raise `SOLVER_VERSION` when a change to the solver's code changes its output. Constants that cannot affect a baked motion live in files of their own, such as `previewConstants.ts`.
- **Staleness.** `npm run build` runs `npm run bake:check` first and stops when the files were not made from the present source ([ADR 10](adr/0010-motion-is-baked-and-judged-as-drawn.md)). The production page therefore trusts them and contains no solver. The development server compares hashes and solves whatever a file does not cover.
- **Store of measures.** A stale model is posed again in full, and a measure whose poses came out the same, to the last bit, is answered from a store outside the repository (`scripts/bake-store.ts`, [ADR 24](adr/0024-a-stale-bake-measures-only-what-moved.md)). Each measure is a function of its arguments alone, in `scripts/measures/`. The store decides nothing about staleness.
- **Verdict.** The bake measures every moving phase on the drawn mesh and writes the readings to `scripts/verdict.json`. `npm run guard` holds them to limits: no paper passes through paper, and strain stays under `METRIC_STRAIN_MAX`, apart from the exceptions listed in `scripts/guard.golden.json`.

### Framing sets (`motion/framingSets.ts`)

The camera is fitted to the paper's corners at every resting state and through every step. Only the corners on their convex hull are kept, unrounded, because no camera can be stopped by any other.

### The finished paper (`motion/finished.ts`)

The drawn mesh at rest on the last step: positions, normals, drawing order, openness and the corners its view is fitted to. A page can show a finished model from it without loading any motion ([ADR 15](adr/0015-the-page-builds-the-mesh-and-fetches-the-finished-pose.md)).

### The bloom (`motion/bloomSolve.ts`, `motion/bloom.ts`)

The finished model opening into its flat sheet in one motion, used between two pages ([ADR 18](adr/0018-a-passage-between-two-pages.md)). It is not a fold: while it plays, the paper may stretch and pass through itself.

### Openness (`motion/openness.ts`)

Two values for each vertex and side: the share of short rays that escape the model, and the distance to the outline of any layer lying over it. The page shades the paper with them ([ADR 7](adr/0007-baked-openness.md)).

## The drawn mesh (`src/engine/mesh/`)

`buildMesh.ts` cuts every final facet into its own grid of near-equilateral triangles, with extra rows where a fold rolls or a wall bends. Facets share no vertices, so each can sit at its own height and creases stay crisp. `seams.ts` closes the gaps with strips of triangles, so a folded edge shows the paper's outer color and wraps the folds inside it. The result is plain typed arrays, which Node scripts pose and measure exactly as the page does. How it is lit and shaded is the scene's work ([architecture](architecture.md)).

## Validation (`src/engine/validate.ts`)

`validateModel` checks every state and phase. `npm run validate:models` fails on any error.

| Errors                   | What must hold                                                                                                                                                                                                        |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Leaves and area          | Every state holds the whole sheet, once.                                                                                                                                                                              |
| Isometry                 | No facet stretches.                                                                                                                                                                                                   |
| Closure                  | Facets stay joined along every crease.                                                                                                                                                                                |
| Layer rules              | The six rules above, on the ranks the operations produced; the solver must also find an order from the phase's start.                                                                                                 |
| Maekawa and Kawasaki     | At each interior vertex with a fold, mountains and valleys differ by two and alternate angles sum to 180°.                                                                                                            |
| Open shapes              | The motion starts where the paper was. Along it every facet or strip stays rigid and joined, and passes through nothing; it ends at its angles, folded the right way, with layers that meet in one order (`open.ts`). |
| Guided and solved phases | The motion exists and stretches no edge beyond the limit.                                                                                                                                                             |
| After a shape            | No flat operation follows; another shape or a pause may.                                                                                                                                                              |

**Warnings:** a blocked fold, a phase whose layers the rules would also allow in another order, a solve that dips below its floor, and an instruction over 22 words.

## Step complexity (`src/engine/complexity.ts`)

Each step gets a score from its kinds of motion, hidden moving layers, stack depth, turns, wording and number of phases. The score puts it in a band, calm, care or guide, which decides the helpers the page offers; a script's `helpers` override them. The weights are in `complexityConstants.ts`.

## Known limits

- A reverse fold or tuck that no guide covers has no sound motion, so its model fails the checks. Examples are a tuck of several layers into a deep pocket, an outside reverse fold of a flap that is not half of a model folded in two, and an inside reverse fold with other paper between the flap's halves where the tip swings ([motion](motion.md#inside-reverse-fold)).
- A squash fold with unequal sectors, or with layers inside that fold on creases of their own, has no exact motion and is solved.
- A windmill collapse has an exact motion only from the flat sheet, with its points laid two and two. One whose four slants chase each other round the middle is solved; fold the pinwheel from the base instead.
- The crane's body does not puff out as a hand-shaped one does, because `shape` opens it with rigid flaps.
- Each flat piece of paper is drawn at one height, so a thick stack shows its layers as steps along its edges.

## FOLD export (`scripts/export-fold.ts`)

`npm run export:fold [id …]` writes models as [FOLD](https://github.com/edemaine/fold) 1.2 files to `exports/`, which Git ignores ([ADR 3](adr/0003-fold-format.md)). The writing is in `src/print/foldFile.ts`; the crease pattern's page offers the same file to download.

- **Key frame:** the crease pattern in paper space. `edges_assignment` is `B` on the boundary, `V` or `M` by the crease's angle the last time it is folded (also within a step that unfolds it again), and `F` if it never is. `edges_foldAngle` is in degrees, positive for a valley.
- **`file_frames`:** one folded form per step, with plane-space vertices, fold angles, and `faceOrders` for overlapping faces. In `[f, g, 1]`, `f` lies above `g` along `g`'s normal.
- A **shape's** frame keeps the flat state it opens from, with the opened angles; the turn that stands the model up is not included. A **box's** is in space (`frame_attributes` is `3D`): every vertex as the box stands, and `faceOrders` for the faces that lie on each other there.
- **Custom fields:** `origami:model` and `origami:sheet` on the file; `origami:step`, `origami:text`, `origami:tip` and `origami:bends` on the frames. Each bend gives its `face`, its ends (`coords`) and its `foldAngle`.
