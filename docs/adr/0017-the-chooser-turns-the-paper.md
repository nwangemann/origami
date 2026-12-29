# 17. The chooser turns the paper, not the camera

- Amended by: [ADR 25](0025-two-menus-for-many-models.md), on the menu beside the paper

## Context

A model is chosen by looking at it finished, from every side. Orbiting the camera, as the tutorial does, swings the garden behind the model with every drag, and seen from below a flat model shows the underside of the stone, which does not exist. The next model must also take over without leaving the stone empty.

## Decision

In the chooser **the paper turns in the hand while the camera holds still** (`src/scene/ChooserScene.tsx`, numbers in `CHOOSER`, `src/design/pages.ts`).

- **Picked up,** the paper rises once to a height at which every turn clears the stone, the eye with it. No turn moves, aims or zooms the camera. Let go, the paper eases back to rest.
- **One fit per model.** The view fits 85% of the ball the paper turns in, so the paper keeps one size at rest and in the hand.
- **Held paper is lit as held.** Its shade was baked on the stone, so the shader lightens the underside as the paper lifts.
- **Changing models is one move.** The papers lie in a row, and the eye travels from one to the next once the next can be drawn.
- **Only the finished pose is loaded** for the first sight of a model ([ADR 15](0015-the-page-builds-the-mesh-and-fetches-the-finished-pose.md)). A model left part way also stands finished, with "Carry on" beside it.

## Alternatives rejected

- **An eye that follows the turned paper:** the corner that decides the fit changes all the time, so the picture pulses and shakes.
- **A close view that steps back on pickup:** a flat model shrinks to about half its size.
- **A dissolve between models:** two papers stand through each other.

## Consequences

- A model rests smaller than the closest view would show it.
- The longest tips can pass the edge of the picture in some turns. Fitting the whole ball would avoid that, with a smaller model.
- With reduced motion, a change of model is a fade.
