# 30. A sample card in the photo corners

## Context

The photo corners end as a flat blue and white pattern. Nothing in the folded paper shows that its corners are pockets: they lie flat, and lifting them would bend paper that a real fold keeps flat. What makes them pockets is a card held in them, and until now the scene drew nothing but the one sheet, the garden and its petals.

## Decision

- **A second object, at the finish alone.** A model made to hold a card names the card's place in its `site.ts` (`card`): its size, its height between the layers that hold it, and the line of the pockets' mouths. The card lies at that height, so the paper itself covers its corners. No step of the folding shows it, and the engine knows nothing of it.
- **Empty first, then filled.** The finished model rests bare for a moment, then the card fades in where it lies. "Take the card out" and "Put a card in", beside "Save a picture", change it at once. When the paper moves or the page is left the card fades out first.
- **A fade, not a slide.** A stiff card gets into four pockets only by bending, and a flat one moved into place would pass through the paper.
- **Drawn in code.** `src/scene/paper/sampleCard.ts` draws a sun, hills of rings like raked sand, blossoms and a paper crane on a canvas, in the palette, when a card is first seen. The accent is left out, since it belongs to the fold line. The card's soft shade on the paper, and the pockets' shade on the card, are part of the picture: the layers lie too close for the sun's shadow map.
- **The chooser shows the model empty,** since there the visitor chooses its paper. The list of models and link previews show it filled.

## Alternatives rejected

- **Words alone:** the finishing line already says what the pockets are for, and the picture still read as a pattern.
- **Pockets drawn standing open:** the crease of each end crosses the folded corners, so they cannot lift as flat flaps.
- **A photograph:** a file to fetch, with a license, and a look foreign to the garden.

## Consequences

- The card's place is measured from the finished model. A change to the photo corners' folds means measuring it again; no check notices.
- The card covers the middle of the paper, so a printed paper shows only at its pockets and rim until the card is taken out.
- Another model that holds something flat can use the same field. One that holds a thing standing up cannot.
