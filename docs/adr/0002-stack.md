# 2. Platform and stack

## Context

The app is a 3D scene with a DOM interface over it, state shared between the two, a few routes, and a development lab for inspecting folds.

## Decision

- Vite, React 19, strict TypeScript, npm, Node 24.
- three.js through React Three Fiber. drei supplies the orbit controls, fat lines and the lab's many views.
- zustand for shared state, wouter for routes.
- No physics or post-processing library. The folding is the project's own ([ADR 4](0004-own-fold-engine.md)), and the garden is made in code ([ADR 9](0009-the-look-is-made-in-code.md)).

## Consequences

Few dependencies to keep current. A new runtime dependency needs a record of its own.
