# 21. A squash fold is a rhombus of rigid paper

## Context

A squash fold lifts the front layer of a flap, opens the flap's end and presses it flat. `collapse` writes its end state, and the solver can find the motion, but it stretches the paper by nearly 0.4%, close to the limit of 0.5%. The fold is in many traditional models, so each new one would lean on that thin margin.

Four creases move, all through one point: the flap's foot, the end's folded edge and one crease across each layer. When the front layer lands turned by 180°, the four sectors between them are equal. Such a ring of rigid paper has one way to open, and its positions have a formula.

## Decision

**One guide, `squash.ts`, plays every squash of this kind** ([ADR 6](0006-motion-tracks.md)). The front layer's turn about the foot is the only parameter, the back layer stays on the paper, and the other creases follow from it. The paper keeps its lengths exactly.

**It recognizes the fold from the two states,** by the three parts that move and the creases that join them. A script needs no hint, and `collapse` stays the way to write a squash. The guide refuses a phase with other moving creases, unequal sectors, still paper in the way, or layers in an order that the motion cannot give them.

**Nothing passes through anything, by construction.** The plane through the foot and the end's fold is a mirror at every moment, with one layer of the flap on each side, and every moving part stays on its own side of the still paper.

## Alternatives rejected

- **Keeping the solver:** the result is sound but not exact, and each model has to bake and store its frames.
- **Rigid angles handed to the solver as `via` states,** as the crane's petal folds do: the solver still stretches the paper between them, and every model would carry the path in its script.
- **Lifting both layers of the flap upright first,** as a hand often does: the back layer would leave the paper only to come back to the same place.

## Consequences

- The house, the piano, the fox mask, the pig and the paper boat play their squash folds from the guide, with strain near zero, and store no frames for them.
- An asymmetric squash, or one with layers inside that fold on creases of their own, is still solved.
- Two squash folds are written as two operations.
