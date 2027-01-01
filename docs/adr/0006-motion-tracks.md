# 6. Motion tracks: one contract, one stacking module

## Context

No single method moves paper well. A hinge is exact but covers only simple folds. A position-based solver handles more, but its flat coarse triangles cannot bend, and thickness in the solve makes stacked layers cross or stretch. Reverse folds and tucks need motions of their own. If each brings its own way of being chosen, stacked, cut and judged, those ways drift apart.

## Decision

**Every phase with motion is played by exactly one track** (`src/engine/motion/tracks.ts`), of one of three families:

- **Rigid:** turn-over, rotation, hinge, and the rigid shapes a model opens into ([ADR 5](0005-shapes-a-model-opens-into.md)).
- **Guided:** the reverse folds, the tuck, a mouth that opens, the collapse into a preliminary or waterbomb base, the squash fold ([ADR 21](0021-a-squash-fold-is-a-rhombus.md)), the windmill collapse ([ADR 22](0022-a-windmill-collapse-is-a-ring-of-linked-corners.md)), and the pull ([ADR 23](0023-a-boat-is-pulled-flat-then-opened.md)). An authored motion of rigid bodies and bends along straight lines, exact at any moment.
- **Solved:** the position-based solver, as the last resort. In the catalog the crane's petal folds use it, and so do the squares that open on the triple blintz (shirt, yakko-san, paper lantern, pair of boots) and the Japanese house's roof.

**The engine chooses,** in that order: the first track that applies plays the phase. A script may name a track to override the order; naming a guide that does not apply is a compile error.

**A guide between two flat states is one record** (`guide.ts`), listed in `GUIDES` (`guides.ts`): when it applies, where the mesh must be cut, its poses, its stacking rule and its duration.

**Stacking has one module** (`stacking.ts`). Tracks pose ideal paper without thickness, and playback adds the layers by the rule the track names: along each facet's normal, about an axis, straight up, or whole.

**Nothing stands in for a motion.** An unsound motion is an error in the validator and the bake, and code for a motion no model plays is removed.

## Alternatives rejected

- **One solver for everything:** it cannot bend paper, and layers with thickness cross in it.
- **A mesh per step:** cuts would not accumulate, but steps could no longer interpolate between the same vertices.

## Consequences

A new guide is one file and one list entry; playback, the verdict and the bake do not change ([Adding a maneuver](../motion.md#adding-a-maneuver)). The verdict judges the same poses and stacking the page draws ([ADR 10](0010-motion-is-baked-and-judged-as-drawn.md)). The drawn mesh carries every track's cuts for the whole model, so it grows with the number of bending motions.
