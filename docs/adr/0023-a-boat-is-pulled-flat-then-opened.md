# 23. A paper boat is pulled flat, then opened round its sail

## Context

The last pull of the paper boat draws two loose points apart: the hull opens and the middle stands up as a sail. Done in one go, no motion of rigid facets makes it. Where each side of the hat meets its folded-up brim, four right angles meet at one point, and such a point folds along one straight line at a time.

One more crease changes that. In the hand, the paper also folds along the boat's bottom, between those two points. With that crease, the pull has one way to go, from the square to a boat that lies flat, and every facet stays rigid. Only the opening of the hull then has to bend.

## Decision

**The pull is a fold between two flat states, played by a guide** (`motion/pull.ts`, [ADR 6](0006-motion-tracks.md)). The turn of the panels about the bottom is the only parameter. The two faces are mirror images in the plane of the middle, so each tip's keel stays in that plane, and its place there has a formula. `collapse` writes the end state, and a script needs no hint.

**The hull opens as a mouth** (`mouth.ts`, [ADR 5](0005-shapes-a-model-opens-into.md)), which may now have paper standing between its walls. That paper is joined to the walls along the bottom edge alone. The edge does not move, so the paper between keeps its place while the walls bow away from it on both sides. The author asks for it in the same words as for any mouth.

**Nothing passes through anything, by construction.** Each face's paper stays on its own side of the middle's plane, in the pull and in the opening. The two tips lie side by side at the start and only turn outward.

## Alternatives rejected

- **One bent shape from the square to the open boat:** it would need a surface of its own, and the crease along the bottom is there in a real boat.
- **The solver for the pull:** it turns every crease evenly from its start to its end, but here the keels open and close again on the way. It stretched the paper by 1.6% and drove it through itself.
- **Opening the sail as well:** a hand spreads its foot a little. The flat sail is exact and reads the same.

## Consequences

- The boat's last two steps are exact, with strain near zero, and store no frames.
- The rules of layer order leave the flat boat's sail two places, because it is as tall as the hull is deep. The script gives the order.
- The boat rests on its folded bottom edge. The gap a real boat has under its sail stays closed.
