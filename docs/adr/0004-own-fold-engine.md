# 4. Our own fold engine

## Context

The tutorial needs folding a person can follow: one fold at a time, forward and back, with every state a real flat-foldable state of a real sheet. Origami Simulator folds every crease at once, and Rabbit Ear is under the GPL, which this project does not use.

## Decision

The engine is pure TypeScript in `src/engine/`, with no React, three.js or DOM.

- **Flat states** are convex facets with isometries and stacking ranks. An operation reflects a chosen set of facets across a line.
- **One topology per model.** All steps are compiled first, then every state is expressed on the final facets. One mesh serves every step, and motion is always between the same vertices.
- **Layer order** is a constraint search over the crease, taco and tortilla conditions.
- **The engine picks the motion** for each change of state ([ADR 6](0006-motion-tracks.md)).

## Consequences

Authors write folds, not animation, and the engine can check every state itself. It runs in the browser and in Node unchanged. All folding behavior is the project's to maintain, and a late crease cuts the mesh of every earlier step.
