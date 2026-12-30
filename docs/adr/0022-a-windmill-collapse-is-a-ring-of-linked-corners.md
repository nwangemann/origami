# 22. A windmill collapse is a ring of linked corners

## Context

The windmill base is where some of the oldest recorded models begin. All four edges of the flat sheet come to its middle at once, and its corners are pinched into four points. `collapse` writes the end state, but the solver finds no sound motion: it stretches the paper beyond the limit and passes layers through each other.

Four creases fold at each corner of the square in the middle. A vertex of four creases that folds flat has one way to move with rigid paper, and along it the tangents of the creases' half angles keep fixed ratios. Each side of the square belongs to two corners, so the four must agree.

## Decision

**One guide, `windmill.ts`, plays the collapse from the flat sheet** ([ADR 6](0006-motion-tracks.md)). It works out each corner's ratio from the directions of its creases and carries the ratios round the ring. One number then gives every crease its angle, and each facet hangs from the still paper by its creases. The paper keeps its lengths exactly.

**It recognizes the fold from the two states,** so a script needs no hint. It accepts a rectangle in the middle, points to either pair of sides, and paper that folds up or underneath. It checks that each corner has the same creases as its neighbors in the mirror, and that the path keeps every crease joined, keeps each corner's paper in its own quarter, stays on one side of the still paper and lands on the end state. A phase that fails any of these is left to the solver.

**Nothing passes through anything, by symmetry.** Two mirror planes stand on the rectangle's midlines throughout, and each corner's paper stays in its own quarter. The distance of any point from such a plane changes with the cosine of one side's angle, which only falls, so paper that is in its quarter at both ends of the path is there at every moment between.

**No slant closes sooner than on the square base.** Ideal paper would allow it, but when the paper folds up, the drawn layers between slant and diagonal then pass through the flap beside them. The guide refuses such a fold in both directions, so that one rule holds for all.

## Alternatives rejected

- **The rigid angles handed to the solver as `via` states:** the solver still stretches the paper between them, and every model would carry the path in its script.
- **A guide for any linked pattern of four-crease vertices:** the ratios would serve it, but only the symmetry of this one shows that no paper crosses.
- **The pinwheel in one collapse from the flat sheet:** its slants chase each other round the square, the ratios do not agree, and rigid paper cannot make it. It is folded from the base by turning two points.

## Consequences

- Models from the windmill base have a motion with strain near zero, and store no frames for it.
- Diagonals that lean from 45 degrees away from the edges the slants run to, and rectangles whose flaps reach past the middle, are not covered.
- A windmill pulled out of a sheet that is already folded, such as a cupboard fold, is not covered.
