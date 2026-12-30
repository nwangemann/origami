# 33. A shape may follow a shape

## Context

A shape could only end a model, once. The walls of a tray or a box go up one after another: several motions of standing paper, each starting where the last one stopped. All the creases they need are made while the paper is flat.

## Decision

**The last flat state stays the sheet's record, and shapes are chained over it.** A shape state keeps the flat state's places and ranks and carries one angle for every crease. The paper's place in space follows from the angles, facet by facet out from the root (`src/engine/motion/chain.ts`). So the next shape starts from exactly the angles the last one ended with. A model script marks such a shape by folding creases that lie open (`mv`); a shape without them is as before.

**The order of layers on a standing wall is read from the motion.** A layer lies on the side it came from (`chainStack`), and gets a height off its own facet, a layer apart. A wall's stack grows outward: its inner face stays in its plane.

**The checks came with it.** The exact check of a shape now also requires that it starts where the paper was, that every crease is folded the right way and not only by the right amount, and that touching layers are taken from the pose the shape starts in and keep one order. The drawn verdict measures the pairs of facets that touch at either end of the motion.

## Alternatives rejected

- **A state in space:** a transform in three dimensions for every facet and an order for every plane. It would allow new creases on standing paper and a way back to flat, and would need a second form of the layer rules, the levels and the references in scripts. Nothing here needs either.
- **An order of layers written by the author:** the motion already decides it, and a written one could disagree.

## Consequences

- A shape in a chain cannot turn the whole paper, open a mouth or open pockets, and no flat fold may follow one.
- No crease can be made once the paper stands, and none folds shut.
- Facets joined in a ring, as round the corner of a closed box, do not move together: each crease goes evenly, and the check refuses what does not stay joined.
