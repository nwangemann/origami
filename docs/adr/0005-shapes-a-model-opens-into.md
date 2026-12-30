# 5. A model opens into an exact shape

## Context

Several models end standing or open, not flat: the crane spreads its wings, the cup and the helmet open a mouth, the fortune teller opens four pockets. A solver gives such an end only as sampled points, which are neither exact nor exactly checkable. Some cannot open rigidly at all: the cup's folded corners lock its walls.

## Decision

A final `shape` is an `open` phase, played from rigid transforms every frame with no solve and no baked motion. There are four kinds (`src/engine/motion/shapes.ts`):

- **Rigid flaps.** Each flap turns about the line it was folded on, and the whole model may turn to stand. A flap may hinge on another flap, which carries it as it turns.
- **A mouth** (`src/engine/mouth.ts`). Two walls bend along straight rays from the ends of their bottom edge, so each is a set of flat strips and every length is kept. The bottom edge may have no length: the helmet's walls meet at a point, and each bends into a cone.
- **Pockets around a center** (`src/engine/pockets.ts`). A ring of rigid sectors with one degree of freedom, so one angle gives all the others in closed form.
- **A box** (`src/engine/box.ts`). A strip with its sides folded in on top is pulled up: the ends rise, the sides part and the corners fold shut, all from the angle of the ends in closed form. It starts with the ends lying out flat. Started from a packet with the ends folded in over the sides, an end and a side would both lean inward at one corner and cross.

The end state records crease angles, and in **`bends`** every line the paper is bent along without a crease. The FOLD export writes these as `origami:bends`.

One exact check (`src/engine/motion/open.ts`) covers all four: every piece moves as an isometry, the paper stays joined at creases and bends, each ends at its angle, and no layer crosses another. Any failure is an error.

## Alternatives rejected

- **Making the rays real creases:** they would show as fold lines and split every facet from the first step.
- **Storing the end as solved points:** inexact, and outside the exact check.

## Consequences

Nothing stretches or crosses as a model opens. Paper that must stretch or buckle, such as an inflated balloon, has no form here. A shape whose geometry does not fit its kind is a compile error, not an approximation.
