# 28. An opening square is two squash folds that share a layer

## Context

The triple blintz ends with four small squares on top, each slit down its middle. The shirt, the yakko-san, the lantern and the boots open them: the slit parts, the square's inner point goes out to its corner, and the square is pressed flat as a rectangle. These ten folds were solved, each steered by a path of angles written in the model's script, and played with the paper stretched by about 0.26% against a limit of 0.5%. They were most of the catalog's solved folds.

Each half of the square moves as a squash fold does ([ADR 21](0021-a-squash-fold-is-a-rhombus.md)). Its outer layer turns about the square's edge, which opens, and four creases through the square's side corner move as a rhombus of 45° sectors. The layer under the square turns over the line between the two side corners, and it is the back layer's end of both halves.

## Decision

**One guide, `twin.ts`, plays the fold as two squashes at once** ([ADR 6](0006-motion-tracks.md)). It builds each half's rig with the squash guide's own code and poses both by one turn. The shared layer turns by one angle about one line in each rig, so the two agree on it at every moment, and the paper keeps its lengths exactly.

**It recognizes the fold from the two states,** by five moving parts: two that turn and three that are mirrored, one of them joined to both halves. A script needs no hint. The guide refuses halves that are not mirror images of each other, a crease that joins one half to the other, and whatever the squash guide refuses of either half.

**The halves keep apart by a mirror.** The plane square to the shared layer's line, through its middle, is a mirror of the whole motion. The guide checks at even moments that each half stays on its own side of it; they meet only at the point of the slit that lies in the plane.

## Alternatives rejected

- **Keeping the solver and the scripted path:** sound, but not exact, and every model that opens a square carried the path and stored its frames.
- **A general guide for any number of linked squashes:** no fold in the catalog asks for it, and the mirror that keeps two halves apart says nothing of three.
- **Writing the fold as two squash operations:** the shared layer would have to turn twice, which no paper does.

## Consequences

- The shirt, the yakko-san, the lantern and the boots play their opening squares from the guide, with strain near zero, and their scripts no longer carry a path.
- `squash.ts` exports its rig and its pose for several rigs; the squash guide itself plays as before.
- The catalog's solved folds are the crane's two petal folds and the Japanese house's roof.
