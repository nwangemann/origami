# 20. A print that gives way to the creases

## Context

Origami paper is often printed with a small repeating pattern. Printed evenly, a pattern hides creases and the edges of flaps, and this site teaches folding: every paper must keep them easy to see ([design](../design.md)).

## Decision

- **The print fades to bare paper** beside creases, the next fold line, cut edges and the outline of a covering flap. The shader already knows these distances ([ADR 7](0007-baked-openness.md), [ADR 8](0008-lines-in-the-paper-shader.md)).
- **It is a quiet shade of the paper,** on the other side of the paper's tone from the creases, fainter while the paper folds and stronger once it is finished.
- **The bar:** on every step, creases and flap edges stand out at least 90% as much as on plain paper, measured against both the paper beside the line and a wider strip around it, and the fold line is no worse.
- **Only what passes is offered.** Waves and dots pass on some models, and the cicada takes dots alone. Each model's `site.ts` lists its prints and their strengths, and a model with none shows no choice. Plain paper is the default.

## Alternatives rejected

- **An even print, made weaker:** at a strength that passes, nothing is left to see.
- **Hemp leaf and tortoise shell:** their straight lines are taken for creases.
- **Linked circles and scattered blossom:** a folded panel shows only a piece, which looks like a mark or a bent crease.
- **Bare strips along creases to come:** they would show the whole crease pattern before it is folded.

## Consequences

- A new model or paper color has no print until its strengths have been measured.
- Still pictures show plain paper. The print comes up once the scene stands in their place.
