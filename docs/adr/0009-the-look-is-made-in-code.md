# 9. The garden, the light and the paper are made in code

## Context

The usual way to a rich scene is image files: an environment map, a normal map, photographs of stone and sand. Each adds to the first download and changes the picture when it arrives late. But a surface with visible grain needs detail near a pixel in size, and noise computed in a shader flickers there, or goes flat when faded out.

## Decision

- **No image files for light or materials.** A hemisphere light with a pale ground color stands in for an environment map.
- **Sand and granite are drawn in code into small repeating tiles with mipmaps,** so the browser's filtering keeps the grain still as the camera moves. The processor draws the sand in small steps; the graphics processor draws the granite once, in strips.
- **The granite is a middle gray** (`GRANITE` in `src/scene/garden/numbers.ts`). Lighter stone swallows pale paper in shade; darker stone swallows dark paper. Stronger crystals look busy as the camera moves.

## Alternatives rejected

- **An environment map:** it tinted the scene, and light from far away cannot part a model's parallel panels ([ADR 14](0014-tones-that-part-the-papers-panels.md)).
- **A paper normal map:** invisible at a natural strength, and pitted like plaster at a visible one.

## Consequences

- The look costs a little code and startup drawing in place of downloads. The tiles are lost with the WebGL context and drawn again.
- The slab may be plain for a few frames before its grain fades in.
- The one exception is the site's name in the garden ([ADR 19](0019-the-name-in-the-garden-is-two-pictures.md)).
