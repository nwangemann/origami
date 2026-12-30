# 19. The name in the garden is two pictures

## Context

The first page shows the name 折り紙 (_origami_) as part of the garden, not as a title laid over it. The site's one font file has no Japanese ([ADR 11](0011-one-typeface-one-file.md)), and the garden otherwise uses no image files ([ADR 9](0009-the-look-is-made-in-code.md)).

## Decision

- **Two small PNGs,** drawn from Shippori Mincho's own glyphs by `npm run mark:bake`.
- **In the sand,** the ground's shader reads `kanji.png` as a distance to the outline. The strokes stay sharp at any size, and the rake's rings follow them. It uses the bold weight, because regular strokes are too narrow to rake round.
- **On an upright phone,** which shows no open sand, `kanji-ink.png` stands in ink in the sky.
- **Only where the view stands still.** The word lies in the opening view and beside the resting crane, never while the paper folds. In the low view it is stretched along the line of sight so that it reads upright.
- **A small heading carries the name as text,** for screen readers and search engines.

## Alternatives rejected

- **Latin letters in the sand:** they read as a logo on a beach.
- **A mark made of crease lines:** it competes with the fold line, the only line in the accent color.
- **A Japanese font file:** far larger than two pictures.

## Consequences

A screen loads only the picture it shows. The first page's still pictures contain the word, so a change to `MARK` (`src/design/pages.ts`) means making them again.
