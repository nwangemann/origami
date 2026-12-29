# 14. Drawn tones part the paper's panels

## Context

A finished crane's neck, body and tail are parallel panels turned from the sun. Parallel faces take the same light from any sun, sky or environment, so no light can tell them apart, and the model reads as one flat shape. White paper has a second problem: turned from the sun it looks gray, though in this garden it would face sunlit sand.

## Decision

The paper's shader adds four mild effects (`PAPER_TONE` and `OPENNESS` in `src/scene/paper/numbers.ts`, `LIGHTS.bounce` in `src/scene/view.ts`):

- **Grain:** paper is slightly deeper or paler by how its grain lies to one fixed direction in the garden.
- **Dye:** the sheet is slightly paler in the middle and deeper at its corners.
- **Contact shade:** a soft shade beside a covering layer's outline, wider on dark paper.
- **Bounce:** pale paper takes a wide, soft light from low on the side away from the sun.

Grain and dye apply to the colored side only. Red paper takes neither: both lift it toward the accent color and gray it. Dark paper takes no bounce, or its shaded side would come too close to its own shadow on the stone.

## Alternatives rejected

- **A sheen along the grain:** the side in view has no sun to reflect.
- **A tone tied to the eye:** panels swap tones as the model turns.
- **One strong dye:** chalky, and it shows as a bloom on the open sheet. Several mild tones add up where panels meet.
- **A second light in the scene:** it would also light the slab, sand and rocks.

## Consequences

- Grain and dye are painted, not lit. They depend only on where the paper is and how it is turned, never on time or the camera, so they cannot flicker or jump.
- One grain direction serves every model. One whose main panels share a grain angle gains less.
- The bounce follows the sun's direction and not what stands nearby.
