# How Origami is built with an AI agent

Origami is written by an AI coding agent (Claude Code) under human direction.

- The design, its numbers and the model scripts are written down before the code that uses them, and each number lives in one place.
- The engine's own validators check every model on every commit: paper area, isometry, layer order, and the Maekawa and Kawasaki theorems.
- The agent looks at what it draws: contact sheets of the folds and screenshots at three window sizes.
- Decisions that shape the code are recorded as [ADRs](adr/).
- A pre-commit hook runs the full check, so a failing change does not land.
- Human judgment decides what tests cannot, such as whether a fold is easy to copy by hand.
