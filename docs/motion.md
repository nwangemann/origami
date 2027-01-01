# Motion and playback

How the paper moves between the flat states the [engine](engine.md) computes, and how the camera follows it. The engine side is pure TypeScript in `src/engine/motion/`. Numbers are named here and set in `src/engine/constants.ts` unless another file is given; lengths are in sheet widths.

## Principles

- Every motion starts and ends at rest, eased by a smootherstep `e(t)`.
- No cuts and no teleports: a move over several steps plays the steps between, faster.
- Paper keeps its lengths and never passes through itself. A motion that breaks this fails the checks; nothing stands in for it.
- Before a fold the crease line draws, then the arrow, then the paper moves. Backward, the same path plays in reverse, without the preview.

## Classes of motion

A step has one or more phases. `classify.ts` compares each phase's two flat states and names the motion; `tracks.ts` then offers what no rigid motion describes to the guides, and leaves the rest to the solver ([ADR 6](adr/0006-motion-tracks.md)).

| Class             | What moves                                                                                          | How it is posed                                                  |
| ----------------- | --------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| `none`            | Nothing: a pause                                                                                    |                                                                  |
| `global`          | The whole sheet turns over, rotates or slides                                                       | Exactly, every frame (`global.ts`)                               |
| `hinge`, `hinges` | Facets turn about one line, or several independent lines                                            | Exactly, every frame (`hinge.ts`)                                |
| `open`            | A finished model takes its shape: flaps, a mouth, pockets or a box                                  | Exactly, every frame (`shapes.ts`, `open.ts`)                    |
| `guided`          | A reverse fold, a tuck, a squash fold, a pull, or a flat sheet collapsing into a base or a windmill | From an authored guide ([below](#the-guided-tracks))             |
| `solved`          | What is left: the crane's petal folds, a square or a roof that opens                                | From frames a solver made ahead of time ([below](#solved-folds)) |

## The pose at any moment

`poseAt(model, p, …)` in `pose.ts` writes the position of every drawn vertex, and of the points of drawn creases and edges, for a playhead value `p`: the step index plus progress. A whole `p` is exactly a flat state (or the finished shape), so nothing jumps between steps. What a phase needs is prepared once per model and mesh; a call reads typed arrays and allocates nothing. Within a step, finished phases are folded into the base state and each running phase moves every point in turn, so overlapping phases compose.

### Hinges

- **Angle.** `π · e(t)`: up for a valley, down for a mountain. The axis lies halfway between the innermost layer's start and end heights, so the stack stays on one side of it.
- **Roll.** The paper bends over a short curve beside the crease instead of turning as a stiff board. The curve lags the turn by `ROLL_LAG · sin θ`, so it is widest at a right angle and gone at both ends. Every layer keeps its own distance from the curve and its own arc length: layers slip along each other, as in a real stack, and none stretches. The mesh has `ROLL_ROWS` rows across the bend.
- **Levels.** A layer's distance from the curve goes from its start value to its end value with `cos θ`, so the stack keeps its order. Paper that stays still moves to its new level late in the fold (`LEVEL_BLEND_START`). Where a flap's upper layer folds and its lower one opens flat, as when a windmill's point is turned round, the sheet beside the crease comes up past the flap, so it waits until the flap lies down (`LEVEL_PASS_START` in `src/engine/hingeConstants.ts`).
- **Mountain folds** lift the model just enough that the flap turning underneath clears the slab.
- **Two ways about one line.** Flaps mirrored in one line need not turn alike: of two brims folded at once, one comes up in front and one behind. Where an operation names no sense, the classifier reads each flap's own from the layers it ends over or under, and makes one hinge for each sense.

### Turning over

The sheet makes a rigid half turn about the mirror line. It lifts first, turns inside a window of the phase (`TURN_SPIN_START` to `TURN_SPIN_END`) and is set down. The rise is the smallest that keeps the lower side clear of the slab by `LIFT_CLEARANCE`.

### Open shapes

A model can end in a shape that is not flat, or in several, one after another (`shape` in a [model script](authoring.md)). Each kind is one record in `shapes.ts`, whose bodies move rigidly, so no solve is needed; `open.ts` checks the exact motion. The paper rises so that its lowest point rests on the slab: the rise is a table of `OPEN_REST_SAMPLES` + 1 readings through the opening, each the lowest of the drawn mesh's vertices. Working the table out poses every vertex at every reading, the longest single piece of a model's first pose, so the bake writes it into the model's openness file and the page hands it to the phase (`setOpenRest` in `pose.ts`). A rig built on another mesh, or before the file is in, fills its own table; `npm run guard` holds the file's table to the computed one to within 1e-7 m, the room two platforms' last bits of a sine need.

**Rigid flaps.** Each flap turns about its hinge while the whole paper may turn about a line, as when the crane stands and spreads its wings ([ADR 5](adr/0005-shapes-a-model-opens-into.md)). First, over `OPEN_STACK_END` of the motion, each part's layers settle into a stack of their own; otherwise a flap's sheet, whose flat levels jump where it leaves the paper under it, would tear as it turned.

A flap may hinge on another flap instead of on the root's part: it turns about its own line in the frame of the flap that carries it, and its layers are measured from its own hinge's axis, which rides on its carrier's. The stairs open so: the back stands up, and the seven strips of their pleats, each carried by the one before, turn with it into risers and treads.

**A mouth** (`src/engine/mouth.ts`, [ADR 5](adr/0005-shapes-a-model-opens-into.md)). Two walls joined along a bottom edge and up both sides bow apart, as a paper cup opens. The cup's corners lock its facets, so the walls must bend. Each wall keeps a flat middle that leans out, and bends along a fan of `MOUTH_RAYS` rays from each bottom corner, by the angle that brings the side crease back to the plane between the walls. The two walls mirror each other, so they stay joined, and paper bent along straight lines does not stretch. Whatever is folded onto a wall bends with it. For the helmet and the paper hat the bottom edge has no length: both fans start at one point and each wall becomes a cone ([ADR 5](adr/0005-shapes-a-model-opens-into.md)). In the paper boat a sail stands between the walls. It is joined to them along the bottom edge alone, so it keeps its place as they part ([ADR 23](adr/0023-a-boat-is-pulled-flat-then-opened.md)).

**Pockets around a center** (`src/engine/pockets.ts`, [ADR 5](adr/0005-shapes-a-model-opens-into.md)). The fortune teller stands on its corners as the pocket over each opens. The square is a ring of equal sectors with one degree of freedom, the lean of the corners. The edges' middles turn by the angle that keeps every sector's width, and each half of a pocket is the mirror image of the sector under it, so it stays joined.

**A box** (`src/engine/box.ts`, [ADR 5](adr/0005-shapes-a-model-opens-into.md)). A strip lies flat with its two sides folded in on top. The floor stays, and eleven bodies in all move with one degree of freedom. With each end raised by an angle _b_, evenly from 0° to 90°, a wall stands at 2 atan(sin _b_), which is the one angle at which the gusset between them keeps its size. The gusset folds shut on the corner's diagonal, against the end, and the paper beyond the wall's height turns out level as a handle. Every layer keeps its height in the flat strip from first to last: a wall turns about an axis half a layer above the floor, and a gusset about one a layer and a half above its end, so it lands on top of the layer it shuts on.

**A chain** (`src/engine/motion/chain.ts`, [ADR 33](adr/0033-a-shape-may-follow-a-shape.md)). Shapes that follow one another all turn the facets of the last flat state, each facet about the crease that joins it to the one before it, out from the root. A crease goes evenly from its last angle to its next. Between two steps, and through a pause, the paper rests on the shape it has.

## The guided tracks

No rigid motion makes a reverse fold or a tuck while the rest of the model holds still: something has to bend. A **guide** writes that motion by hand, as rigid bodies and fans of straight lines along which the paper curls. The meshes are cut along those lines, so each pose is isometric and nothing has to be relaxed.

Each guide is one record of type `Guide` (`guide.ts`). `guides.ts` lists them, and the first that recognizes a phase, from its operation and two states alone, plays it. A model script needs no hint.

A guide poses paper without thickness. Playback then stacks the layers, carries the pose to the exact end states and rests the paper on the slab, as for a [solved fold](#solved-folds).

### Inside reverse fold

`soft.ts`. The tip is pushed in between the flap's two halves. With everything else rigid that cannot start: both halves of the tip hinge on one line and share the spine. So the still paper beside the line curls away as a cone, along `SOFT_FAN_RAYS` rays from the point where the spine meets the line. One half of the tip turns over the line, the other follows between the layers, and the opening at each moment is the root of the equation that keeps the halves joined at the spine.

- **A free flap** opens on its front side only.
- **A flap in a body**, such as the crane's neck, tail and head, shares the opening between front and back. The spine swings in the plane, so each side opens by less than a right angle. As a tip half stands upright its layers pass through one common height, and the shader orders these touching layers by their place in the stack (`PoseInfo.order`).
- **Layers beside the flap.** The stack's ranks order only paper that overlaps, so a layer lying next to the tip can be ranked between its halves. It is in the way only where the tip swings, from the spine to its reflection in the line, and the guide then refuses the fold. Clear of that, it curls with the side it is joined to. The guide also refuses a layer joined to both sides or to neither, and two such layers that would pass through each other as the sides part.

### Outside reverse fold

The tip wraps around the outside, which it can do only when the paper around the fold lies flat. The flap therefore opens, rests and closes again with the tip outside.

- **A flap that is the whole model** (`soft.ts`, at most `BOOK_PLAIN_SHEETS` sheets to a half, in `src/engine/bookConstants.ts`): the front half opens flat about the spine and closes over the tip.
- **In a body** (`book.ts`): the whole model, folded in half, opens about its folded edge like a book, as for the swan's neck and head. Every facet stays rigid. Paper beyond an earlier reverse fold is posed as the straight model's, mirrored in the plane of that fold's line. The layers change places only while the model lies flat.

### Base collapse

`base.ts`. A flat sheet folds into a preliminary or waterbomb base with every facet rigid. The six creases that fold meet at one point, with sectors A, B, B, A, B, B. Such a vertex folds on a path with two mirror planes and a closed form: the two A panels close like the covers of a book, the lone line between the B triangles rises in the middle, and each triangle follows its two creases.

### Squash fold

`squash.ts`. The front layer of a flap swings over the flap's foot to the other side, and the flap's end opens like a tent and lands flat across it. Four creases move, through one point: the foot, the end's folded edge and one crease across each layer. The back layer stays down, and the four equal sectors form a spherical rhombus with a closed form: the front layer's turn sets the pose, and the end's edge is the foot mirrored in the line halfway between the two layers' creases ([ADR 21](adr/0021-a-squash-fold-is-a-rhombus.md)).

The foot may be a fold that opens, as on the house, or a new crease. The flap may lie above or below the paper it squashes onto. A squash with unequal sectors or with more creases moving is not covered. Its duration is in `src/engine/squashConstants.ts`.

### Twin squash

`twin.ts`. A square pocket with a slit down its middle opens into a rectangle, as the small squares of a triple blintz do in the shirt, the yakko-san and the lantern. Each half of the pocket is a squash fold: its outer layer turns about the pocket's edge, and the layer under the pocket turns over the line between the pocket's two side corners. That layer belongs to both squashes, which are mirror images and turn it alike, so one number moves all five parts ([ADR 28](adr/0028-an-opening-square-is-two-squashes.md)).

The guide refuses halves that do not mirror each other, a crease that joins one half to the other, and a half that would cross the plane between them; `npm run layers` tries it on an opening square and on two it must refuse. Its duration and the number of moments it checks are in `src/engine/twinConstants.ts`.

### Windmill collapse

`windmill.ts`. The four edges of a flat sheet come to the middle together while its four corners are pinched into points, two to each side. The rectangle in the middle stays still, and four creases fold at each of its corners. Such a corner folds with every facet rigid, and the tangents of its creases' half angles keep fixed ratios. The rectangle's sides link the four corners in a ring; the ratios agree round it, so one number moves the whole sheet ([ADR 22](adr/0022-a-windmill-collapse-is-a-ring-of-linked-corners.md)).

The points may lie left and right or up and down, and the paper may fold up or underneath. The guide takes only corners that mirror each other, whose slants close no sooner than on the square base, and whose paper stays in its own quarter of the sheet at every moment; `npm run layers` tries it on the base and on two sheets it must refuse. A sheet that is already folded, or slants that chase each other round the rectangle, is not covered. Its duration and limits are in `src/engine/windmillConstants.ts`.

### Pull

`pull.ts`. Two loose points, each wrapped around one side of a flat model's middle, are drawn apart, as in the paper boat's last fold. The panel that hangs below the middle on each face turns up about the bottom line, and each point swings out with it. The front and the back mirror each other, so the folded edge of each point, its keel, stays in the plane of the middle. The panels' turn sets the pose: the keel keeps its angle to the crease beside it, which leaves it one place in that plane ([ADR 23](adr/0023-a-boat-is-pulled-flat-then-opened.md)).

The guide refuses a pull whose two sides do not move alike, or whose points overlap. Its duration is in `src/engine/pullConstants.ts`.

### Tuck

`tuck.ts`. A single layer folds over its line into a pocket made of a cover and a floor. Turned stiffly, it would go through the cover, so both bend.

- **The pocket opens as a cone** from its corner: a strip of the floor beside the closed side curls up, which makes the cover bulge.
- **The flap rolls**: cut into narrow strips, it curls into a loop that comes back down over the line and lies flat on the floor. As the loop shrinks, the tip slides in.
- **They keep clear** because the curled strip is always narrower than the length the loop still holds back; the cover comes down as the flap seats.

### Tuck of several layers

`slide.ts`. A flap of any number of layers folds over its line and its tip goes under a hem or a band, as the two points of the letter do ([ADR 32](adr/0032-a-tuck-of-several-layers-bows-and-slides.md)). The pocket hardly opens; the flap does the bending.

- **The flap bows.** It is cut into strips along its line, and turns over with each strip further round than the last, until its tip lies flat just short of the pocket's mouth. The bow is the shape a strip of card takes when its end is pushed toward a crease.
- **The tip slides in** straight across the line as the bow flattens, and at the end the line is the only crease. The cover rises by the thickness that comes in, and no more.
- **The layers follow one curve.** Each is moved off it whole, all in one direction, across the middle of the curve. No layer is bent to another length, and none crosses its neighbor, since no strip leans a right angle from that middle.

The guide refuses a flap with paper lying on it, a pocket so deep that the flap would bow past `SLIDE_BOW_MAX_DEG`, and a way in that crosses a closed side of the pocket or higher paper; `npm run layers` tries it on a letter's point and on two it must refuse. Its numbers are in `src/engine/slideConstants.ts`.

## Solved folds

Where nothing above applies, a position-based dynamics solver finds the motion on a coarse mesh of paper without thickness (`solve.ts`, `pbd.ts`, `pbdMesh.ts`). `npm run bake` runs it; the page only plays the result.

- **Mesh.** The facets the paper has at that phase, without creases that later steps make (`coarse.ts`), each fanned from an added center vertex. Paper that takes no part is pinned.
- **Constraints**, in order: edge lengths, crease angles, flatness of each facet. The crease angle is signed, so a crease can reach ±180° and pass through 0; `pbdMesh.ts` has its gradients (Bridson et al. 2003). Stiffness does not depend on the iteration count (Müller et al. 2007).
- **Targets.** Each changing crease follows `e` from its start angle to its end angle. A step's `solve` hints can give creases their own time windows (`stages`) or angles to pass through (`via`); the crane's petal folds write their rigid path this way ([authoring](authoring.md#steering-a-solved-motion)).
- **Frames.** `SOLVED_FRAMES` a phase, each started from the last with no velocity, so nothing overshoots, then smoothed along time and interpolated with a Catmull–Rom curve.

**Reaching the ends** (`solvedPoint` in `solvedPlayer.ts`). Blending toward the exact end poses would shorten the paper. Instead the stacked motion `S` is carried by its own small distance from each end:

`P(t) = S(τ) + wIn · (from − S₀) + wOut · (to − S₁) + rest(t)`

`S₀` and `S₁` are its first and last poses, `wIn` fades out at the start (`SOLVED_BLEND_IN_END`) and `wOut` fades in at the end (`SOLVED_BLEND_OUT_START`). The clock `τ` eases from and to rest in the same windows.

**Resting on the slab** (`solvedRestOf`). `rest(t)` keeps the lowest point on the slab, eased where the weight passes from one corner to another. It is a rigid shift, so it bends nothing.

What the baked file holds, and when it goes stale: [Baking](engine.md#baking).

## Stacking

Motions pose ideal paper; `stacking.ts` alone gives it thickness. A layer's height in a flat state is its level × `TH`, and five rules carry it between two states:

| Rule              | How a layer is placed                                                                                | Used by                                                                                        |
| ----------------- | ---------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| By its own normal | Offset along its drawn normal, turning about a height between its two levels                         | Solved folds, base and windmill collapses, squash folds, pulls, the inside fold of a free flap |
| About an axis     | Kept at its distance from one axis or curve                                                          | Hinges, turn-overs, rigid flaps, outside reverse folds                                         |
| Straight up       | Offset vertically by its level                                                                       | The inside fold of a flap in a body, the tucks (a bowed flap's layers lean with it)            |
| Whole             | The shape of the paper under it, moved off it whole                                                  | Mouths, pockets                                                                                |
| Where it lands    | Offset along its facet's normal, from its height at the start to its height in the stack it lands in | Shapes of a chain                                                                              |

A guide names its rule as a `StackRule`. An offset moves a whole facet, so it never stretches one, but it can part neighbors along a crease; the drawn mesh closes such gaps with [seams](engine.md#the-drawn-mesh-srcenginemesh).

By its own normal, a facet that keeps its facing rises early when its level grows and sinks late when it drops: it is above whatever it will cover before it gets there. `stackOffset` has the formula.

## Easing and durations

`timing.ts` gives each phase its duration.

| Phase                    | Duration                                                                                                  |
| ------------------------ | --------------------------------------------------------------------------------------------------------- |
| Hinge                    | Grows with the square root of the flap's reach from the crease, between `HINGE_MIN_MS` and `HINGE_MAX_MS` |
| Turn over, rotate, pause | `TURN_OVER_MS`; `ROTATE_BASE_MS` plus `ROTATE_MS_PER_DEG` a degree; `PAUSE_MS`                            |
| Guided, open             | Set in the guide's or the shape's record                                                                  |
| Solved                   | `SOLVED_MS`, or `PETAL_MS` for a collapse that moves only part of the paper                               |

Phases run one after another unless a step gives them an overlap, as for a mirrored pair. A fold and unfold in one step holds for `FOLD_UNFOLD_HOLD_MS` between the two.

## The playhead

Playback is one number `p` chasing a target (`playhead.ts`). `src/state/player.ts` holds it, advances it once a frame before the paper is posed, and tells the interface only what changed.

- **Speed** follows a critically damped spring toward one step per step duration, so a fold reversed halfway slows, stops and turns. Backward is a little faster (`BACKWARD_DURATION_FACTOR`), and a target several steps away is reached faster (`MULTI_STEP_MAX`).
- **Stopping** on a whole step is always smooth, because every step's motion is at rest there.
- **Scrubbing** sets `p` directly; on release it settles on the nearest step. The card names the fold the paper is in.
- **Pausing between phases** ("Step through") targets the moments inside a step where the paper is at rest (`phaseStops`).
- **Helpers** such as Replay and "Watch slowly" send the paper back to the step's start and forward again at their own speed (`HELPERS` in `src/design/pages.ts`).

**The preview** (`preview.ts`, drawn by `src/scene/paper/FoldPreview.tsx` and `Arrow.tsx`). Going forward from rest into a step that begins with a fold or a turn-over, the playhead waits while the fold line and then the arrow draw; both fade as the fold begins. A valley line is dashed with a full arrowhead, a mountain line dash-dot with half a head, and a turn-over has the traditional looped arrow. Fast, backward and multi-step moves skip the preview. The ink is the `shu` accent where it contrasts with the paper and `sumi` where it does not, with a light halo when neither is enough (`previewInk.ts`). The numbers are in `src/engine/previewConstants.ts`.

**The lines of a harder fold** (`creaseLines.ts`). A step that begins with a squash, a reverse fold, a collapse or a petal fold has no single flap on a single line, so it shows every crease it folds instead. The two flat states the fold joins say which creases those are: a crease that lies flat before and folded after. Each is drawn where it lies uncovered on the resting paper, dashed for a valley and dash-dot for a mountain as seen from above, and pieces on one line are joined. A crease that only opens, one that turns inside out, and one under other paper get no line. An arrow runs from the point that travels farthest to where it lands; points that go the same way share one arrow, and two that part get one each. These lines leave in the fold's first tenth, since the paper soon shows its other side, where valleys are mountains. `scripts/crease-lines.ts` holds every such step of a published model to having a line or an arrow, and the crane's petal fold to one valley and two mountains.

**The arrows of a turn and of an opening** (`moveArrows.ts`). A step that begins with a turn of the paper on the table, or that opens the model into its finished shape, folds no new crease, so it has no line: it shows arrows alone, and the playhead waits for them as it does for a fold line.

- **A turn on the table** has one arrow round the point the paper turns about, the way the paper goes. It starts by a corner far from that point, a little inside the corner's own path (`MOVE_ARROWS_TURN_REACH`) and a little above the paper. Of the corners about as far out as the farthest, it is the one that ends on the side the step's sentence names ("the left point", "faces right": `MOVE_ARROWS_SIDES`), and the one that ends nearest the viewer when the sentence names none. The arc is no shorter than `MOVE_ARROWS_TURN_MIN_LENGTH`, so a small turn still has a shaft as well as a head, and no longer than `MOVE_ARROWS_TURN_LENGTH`: a half turn is shown by its first part, and the sentence says how far. Where a fold follows the turn in the same step, as the crane's collapse into a square does, that fold's creases are drawn too, on the paper as it lies before the turn; they leave in the step's first tenth, before the paper has turned far from under them.
- **An opening** has an arrow for each part that moves, starting where a point of it lies. A flap that turns on a hinge gives the point that goes farthest from where the body carries it, so the crane's two wings part from one place. A flap carried by another flap has none: it opens as the first is raised. A model that is stood up as it opens gives the point that the standing raises highest, when it rises. A mouth that is not stood up gives the middle of each wall's rim, pockets give the corners that are pushed in, and a box gives its two middle edges and its two ends. Where a point turns about one line (a point the standing raises, and every point of a shape that keeps its place on the slab), the arrow is the first part of the arc it rises on. A flap of a paper that is stood up as it opens turns about two lines at once, so its arrow points from where its point lies toward where that point rests in the finished shape, bowed upward where it runs level. An arrow is no longer than `MOVE_ARROWS_REACH`, nor than a share of the folded paper's longer side (`MOVE_ARROWS_REACH_SHARE`): a long way is shown by its first part, so the arrow stays by the paper and is never larger than it. Arrows drawn from one place to one place are one arrow, a point that goes less than `MOVE_ARROWS_MIN_TRAVEL` has none, and at most `MOVE_ARROWS_MAX` are shown, those that go farthest. So the two walls of a cup, a hat or a rowboat, which part by little, share the one arc that stands the model up. Such a mouth opens as the hands press its two ends toward each other, and the arc alone does not say so. Where the opening brings the paper's two ends along the mouth's bottom edge closer by `MOVE_ARROWS_PRESS_MIN` or more, a short level arrow lies beside each end and points at it: `MOVE_ARROWS_PRESS_LENGTH` of the way between the ends long, so a long paper has longer arrows, and `MOVE_ARROWS_PRESS_GAP` clear of the paper. These two count toward `MOVE_ARROWS_MAX`. They lie where nothing of the step's motion reaches, so the step's view holds them with the paper (`arrowsBeside`, which `stepView.ts` hands to `framingFor`): on a narrow screen the paper is drawn a little smaller for that step, and both arrows are whole.
- **In the view** (`src/scene/paper/arrowFit.ts`, `MoveArrow.tsx`). The engine does not know the camera, so the scene measures each of these arrows on the screen every frame. Its shaft and head are sized in pixels (`PREVIEW.view`), not in paper units, so they weigh the same in every model, at every scale and camera distance. It is drawn only as far as it stays inside the picture, clear of the edge. An arrow whose length on the screen is under `minLengthPx`, or under the share `minSeen` of its true length because the view looks along it, says nothing of its direction and is not drawn; when none of a step's arrows reads, the one that is longest on the screen is drawn all the same, so no step loses its mark. Which arrows are drawn is settled before the first begins to draw, and none comes or goes after that.

`scripts/crease-lines.ts` holds every such step of a published model to having an arrow. With reduced motion none of these is shown, as no fold line is. The printed sheets have signs of their own for both: a circle for a turn, hollow arrows where a model opens (`src/print/flatDrawing.ts`).

**The resting order.** With `?rest=1` in the address, an option that is off by default, each fold is shown once and the paper then rests before it, its fold lines standing, until the visitor presses Done.

## The bloom

Between a finished model and its flat sheet, a passage plays one motion instead of the steps: every crease lets go and the paper sweeps open, or the reverse ([ADR 18](adr/0018-a-passage-between-two-pages.md), [engine](engine.md)).

## Camera

`framing.ts` and `src/scene/stepView.ts` decide, as pure functions, where the camera belongs; `src/scene/StepCamera.tsx` glides there and hears the visitor's hand; `src/scene/CameraDirector.tsx` alone moves the scene's camera ([ADR 16](adr/0016-one-canvas-and-one-camera.md)).

- **A step's frame** holds the paper's whole motion through that step, lifts included, with a margin of `CAMERA_MARGIN`. It is fitted to both directions of the picture, inside whatever the interface leaves free (`setCameraInset`). A step can author its own `view`. The corners to fit are [baked](engine.md#baking). The frame also holds the step's arrows that lie beside the paper (the two that press a stood-up mouth's ends).
- **The way back's corner** (`src/scene/cornerBox.ts`). The link to the garden is a box in a top corner of the picture. A step and the finished view are framed as if it were not there; where the paper at rest would reach it, the paper is framed under the box's row or beside its column, whichever leaves it larger. On a phone held upright the finished model always stays under the row. A flap in mid-swing may pass the box, and the link steps back while it does.
- **Settling.** Once a fold has rested, the camera closes in on the resting paper where that is clearly nearer (`settlesOnto`), but never by more than `REST_ZOOM_MAX`, so it does not pump in and out around one fold. A turn-over keeps the camera still.
- **The glide** takes `CAMERA_GLIDE_MS` in spherical coordinates and starts together with the preview.
- **Scrubbing.** The playhead leads the eye from one step's frame to the next, on a spring and with a little play, so a trembling finger does not shake the view.
- **Orbiting.** A drag or a pinch takes the camera until the next step, within limits of elevation and distance. "Reset view" appears once the view is well away from the step's own.
- **Other angle** fits the step from its `altView`, or from above and turned to the other side.
- **Coming close** (`src/scene/cameraClearance.ts`). The near plane shrinks with the free room around the eye, so a close view is never cut open, and a visitor's eye is kept out of the paper and above the stone.
- **The finished view** (`src/scene/finishView.ts`). A model that stands is seen from low down, a flat one from higher up; `finish` in a model's `meta.ts` overrides either angle.

## The flourish

The last step rests like any other until the visitor presses Finish. `src/state/finish.ts` then runs the flourish: the camera eases to the finished view, the model rises and settles as one rigid piece, the sun warms for a moment, and the finished card follows. The rise is limited by the room above the model (`src/scene/flourishLift.ts`). It plays on the first finish of a page visit; later ones go straight to the finished view.

**The drifting petals** (`src/scene/garden/petals.ts`) cross behind the model, on paths laid out from the camera at that moment and kept above the model's outline on screen.

**The petal that stays** (`src/state/petal.ts`, `src/scene/paper/petalRest.ts`) falls onto the model, or onto the stone beside it, at the place named in the model's `site.ts`. It is tipped to match the drawn paper under it, set just above it, and leaves when the paper moves.

The numbers are `FLOURISH`, `PETAL_BURST` and `PETAL_REST` in `src/design/pages.ts`.

## The landing

On the first page the crane folds itself through the same player, sped up and without previews (`LANDING.foldSpeed`, `LANDING.solvedSpeed`). `src/scene/LandingClock.tsx` runs the sequence. The camera's path is a pure function of the moment and the screen's shape (`src/scene/landingViews.ts`), so a rotated phone carries on along its new path. See [design](design.md#the-pages).

## The chooser

A finished model is picked up and turned in the hand while the camera keeps its direction ([ADR 17](adr/0017-the-chooser-turns-the-paper.md)). `src/state/chooser.ts` holds what the hand is doing; `src/scene/ChooserScene.tsx` reads it once a frame.

- **Turning.** A drag or an arrow key turns the paper about the picture's axes. Let go, it glides a little, waits, and eases back to rest.
- **Lifting.** Held, the paper stays at the one height at which every turn clears the stone.
- **Changing the model.** The papers lie in a row and the eye travels along it, once the next paper can be drawn. A new choice on the way only gives the eye a new destination.

The numbers are `CHOOSER` in `src/design/pages.ts`.

## The finished model from any step

"See it finished" on a step's card shows the finished model, and "Back to the step" returns. No fold is played: the paper and the camera change in one frame under a fading still of the picture before (`src/scene/cameraFade.ts`), the same with and without reduced motion.

- `src/state/glimpse.ts` holds what is asked for and what the scene draws. The camera's view (`swapGlimpse` in `StepCamera.tsx`) takes the still, before the paper is posed, and then changes the second to match the first.
- The player stands still meanwhile, in the middle of a fold too, so the address, the saved place and the light do not change.
- Any move, helper or Help ends it. Back on a step at rest, the camera is where the visitor left it.
- Next or Previous pressed while it shows frames the new step as from the step that was left, not from the finish: the view is the one a plain press gives.
- Left for the chooser, the page hands on the finished paper, as it is seen.
- A still that has not faded yet stays part of the next one, so a quick second press does not jump.

The fade's length is `glimpseFadeMs` in `src/design/pages.ts`.

## Reduced motion

- Steps with folds run shorter (`REDUCED_MOTION_DURATION_FACTOR`), with no preview and no wait.
- The camera cross-fades to each new view instead of gliding (`src/scene/cameraFade.ts`).
- The landing shows the finished crane at once, and no step replays by itself.
- In the flourish the model does not rise and no petals drift; the petal that stays is there from the start.
- In the chooser the paper neither glides nor returns by itself, and one model fades out before the next fades in.

## Motion metrics

The bake measures every phase on the mesh the page draws and writes the readings to `scripts/verdict.json`; `npm run guard` holds them to these limits ([ADR 10](adr/0010-motion-is-baked-and-judged-as-drawn.md)).

- **Max strain** (`strain.ts`): the largest relative change in a triangle edge's length at any 60 Hz frame. The limit is `METRIC_STRAIN_MAX`, 0.5%. The crane's two petal folds, at 0.61%, are the only exceptions.
- **Passing through** (`passThrough` in `penetration.ts`): facet pairs where a vertex crosses the other's triangle between two sampled moments. The limit is none.
- **Max penetration** (`penetrationOf`): how deep a facet lies on the wrong side of one it rests on at both ends of the phase. The limit is `METRIC_LAYER_MAX`, a hundredth of a layer.

`npm run motion:report` also prints, for tuning, the speed at each end of a phase (it should be about 0), the peak speed and jerk, and the frames a phase takes to settle. These numbers are in `src/engine/metricConstants.ts`.

## Adding a maneuver

A new way of moving paper is a **guide** when it joins two flat states, and an **open shape** when the model ends in it. A fold made of separate rigid turns about lines needs neither: it is already a hinge. The contract and its reasons are in [ADR 6](adr/0006-motion-tracks.md).

### A guide

One record of type `Guide`, at the end of its own file in `src/engine/motion/`. `base.ts` is the shortest example with rigid facets, `tuck.ts` one whose paper bends.

1. **Write the two states first**, in a model script. If no operation makes them, the maneuver also needs one (`src/engine/ops/`, `dsl/ops.ts`, `Op` in `types.ts`) and its spoken words (`src/ui/describe.ts`). The classifier must call the phase `solved`: only those are offered to guides.
2. **`find(model, phase)`** returns the rig, or null. It sees the facets the paper has at that moment, so later folds do not change what it finds. Refuse whatever the motion was not written for.
3. **`cuts(rig)`** gives the lines the paper bends along, per facet, in paper space. An empty map means every facet stays rigid.
4. **`frames`** and **`exact`** pose the coarse mesh without thickness, from one exact state to the other, at rest at both ends. Write one pose function and make both from it. Leave `exact` out only when a curve through the frames keeps the paper's lengths; `count` changes the number of frames.
5. **`stacking(rig, slots)`** returns a [stacking](#stacking) rule. Start with `BY_NORMAL`; choose straight up where layers that turn over lie among layers that stay, and an axis where a whole body turns about one. A new rule is a new kind of `StackRule`, never a branch in `pose.ts` or `solvedPlayer.ts`.
6. **`durationMs`**, and **`numbers`** for the guide's own constants, kept in a file beside `constants.ts`. They enter the baked key only of models that play the guide; a number in `constants.ts` makes every baked file stale.
7. **List it** in `GUIDES` (`guides.ts`). The first guide that applies plays the phase.

Playback, timing, baking and the checks all read the record. Give the guide a small exercise in `src/models/_bases/`, listed under `exercises` in `src/models/index.ts`.

### An open shape

One record of type `OpenShape` in `shapes.ts`, listed in `OPEN_SHAPES` before the rigid flaps, which would take any phase. Its geometry goes in a file beside `mouth.ts` and `pockets.ts`. The record says what the phase carries (`find`, `of`), how its bodies move (`motion`), where bent facets are cut (`grid`) and the duration. What the author asks for is not in the record, so a new kind of shape also edits:

- `types.ts`: its field on the `shape` operation and on the `open` transition;
- `dsl/ops.ts`: the option in a model script;
- `ops/shape.ts`: reading it on the paper, and the angles and `bends` the state ends with;
- `src/ui/describe.ts`: the sentence that says what happens;
- `scripts/compile-model.ts`: its line in the printout.

### Proving it

1. `npm run validate:models`: the model compiles, its states are sound and the motion keeps the paper's lengths.
2. `npm run bake`: makes the motion and measures every phase as drawn. `node scripts/verdict.ts <model> <step.phase>` reads one phase again.
3. `npm run sheet -- <model> <steps>`: look at the motion, close up wherever layers touch.
4. `npm run guard`: fails on a crossing, on strain over the limit, and on a phase of any other model that plays differently. `npm run guard -- --update` records an intended change.
