# 27. A printed page drawn from the flat states

## Context

The site asks a visitor to fold along with a real sheet, and a sheet of paper beside the hands serves some of them better than a screen: at a table without a device, or in a class. A printout of the scene would spend ink on a garden and show a fold in perspective, where a folding diagram shows it flat from above.

Every step already rests on a flat state: which facets lie where, in which order, and which creases are folded. A fold of one flap has its hinge, and a harder fold has the lines and the arrow that the scene shows before it ([motion](../motion.md), "The lines of a harder fold").

## Decision

- **Each model has a sheet to print, drawn from its flat states.** For every step the paper is drawn as it lies before the fold, from above: its layers from the lowest up, its edges, the creases made earlier as thin lines, the colored side in a pale tint of the model's color. `src/print/flatDrawing.ts` makes each drawing as an SVG in millimeters; it reads the compiled model alone.
- **The marks are the scene's own, laid flat.** One flap on one line takes its hinge as the fold line and an arrow from its far corner to where that lands. A harder fold takes `stepCreaseLines`. A turn of the paper has the usual looped arrow under the paper, and a model whose last step parts its two walls has two hollow arrows at its rim. An arc over the paper is a straight line from above, so every arrow is bowed in the plane.
- **The drawing follows a diagram's conventions:** a valley line dashed, a mountain line dash-dot, an arrow with half a head for paper that goes behind and a head at each end for a fold that is unfolded again. The sheet says so in a line of its own.
- **The sheet is the model's page with `?print` in its address** (`/fold/crane?print`, `src/print/PrintPage.tsx`). It needs no file of its own on a static host, asks for the model's script and one picture, and never asks for the scene or a baked motion. On a screen it shows the same sheet with a button that prints it.
- **Three signs stand for what a line and an arrow leave out:** a filled broad arrow where a fold is pushed in between two layers or the middle of an edge is pushed in, a hollow one where a layer opens (a squash or petal fold, or a model's walls at its last step), and a circle with its degrees for a turn of the paper on the table, with the word "then" before it where the turn follows the step's fold. An outside reverse fold, and two flaps that go the same way in front and behind, have two arrows that land side by side, the one behind with half a head; the legend says so.
- **The drawing shows what the hands do, where the scene shows less.** The scene gives a harder fold one or two arrows and holds one side of the paper still. When a flat sheet is collapsed, every corner that goes nearly as far as the farthest has its own arrow, or every edge whose middle goes as far, and an edge's middle that comes in less far has the sign to push. Two outer points that meet across the fold's one line each go half the way, and two that are drawn apart with no line in sight part to both sides. A squash made of two loose layers one after the other has the lines of both.
- **The last step's signs follow its sentence.** Where the words press a model's two ends together (the cup, the paper hat, the helmet), each end has the sign to push beside the signs that open it. A model stood up from the page on its side has the word "top" at the end that rises.
- **The chooser offers it for every model.** A reader given drawings without these signs, and without their sentences, followed every plain fold and only part of each squash, petal and reverse fold. The signs are for those folds, and the sentence stands under every drawing.
- **The crease pattern is a page of the same kind** (`?creases`, `src/print/CreasePage.tsx`), and the sheets for a class (`?print=class`) are the steps with that pattern after them and lines for a name. Each crease is a valley or a mountain as the last fold on it left it.
- **Its lengths are paper's.** Three drawings of 58 mm stand across A4 and across Letter inside margins of 12 mm, the sizes are in `src/print/numbers.ts`, and a step is never cut by a page's end. Folded paper is drawn larger than to scale, up to a set size, so a small folded form stays readable; marks that reach past a drawing's box press the paper smaller.
- **The finished model is the site's own picture of it,** since a model that opens into a shape has no flat drawing of its end.
- **`validate:models` holds every step to draw with a line, an arrow or a sign** (`scripts/print-drawings.ts`).

## Alternatives rejected

- **Printing the scene's pictures of each step:** much ink, a perspective view, and a canvas that a print stylesheet cannot lay out.
- **A file per model made by the build (a PDF):** a new build step and a new dependency, and a file that can fall behind the model's script.
- **An address of its own (`/print/crane`):** a second page per model for the static host, with a head, a title and first words to keep.

## Consequences

- A change to a model's script changes its printed sheet with no further step: nothing is baked for it.
- The check proves that each step has a mark, not that the mark tells the whole fold. A few are weak: the crane's steps 19 to 21 are a short line, and no sign shows a finger slipped under a layer before a turn (the fortune teller's step 10). The sentence carries the rest.
- An arrow shows where a point goes, not how the layers pass each other.
- The sheet shows the model's own color, whichever paper color the visitor chose, and no printed paper.
- The page mounts SVG made by its own code from numbers; no word of a model's or a visitor's is in it.
