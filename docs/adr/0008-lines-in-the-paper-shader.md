# 8. The paper's shader draws creases, raw edges and fibers

## Context

Lines drawn as ink segments over the paper make a model look like a diagram, vanish on dark paper, and need a height of their own, which shows as a second edge at a fold. Fibers in a texture that multiplies the color can only darken, so they too vanish on dark paper.

## Decision

The paper's shader draws all three as shades of the paper's own color (`src/scene/paper/paperMaterial.ts`, `paperLines.ts`).

- **Lines come from distances.** Each vertex carries its distance to every side of its facet, and what that side is: a raw edge, a crease with the step that folds it, or nothing. Distance to a straight line is linear, so each pixel finds the line exactly, whatever the grid.
- **Tone, not ink.** A line darkens pale paper and lightens dark paper. Fibers do the same, read from a mask in the washi texture.

One distance to the nearest line would not do: all three vertices of a corner triangle lie on some line, so the whole triangle would be drawn as a blot.

## Consequences

- No line stands off the paper, and nothing extra is posed or drawn.
- Each vertex carries static line attributes. A facet with more than four sides needs a second set, compiled in (`PAPER_MORE_SIDES`) only for models that have one; more than eight sides is an error.
- Widths are lengths on the paper, so a crease fades with distance.
