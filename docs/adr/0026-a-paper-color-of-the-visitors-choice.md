# 26. A paper color of the visitor's choice

## Context

Each model has a color chosen for it, and a visitor folds along with the paper they have at hand, which is often another color. A paper on the screen that matches the one in the hand is easier to follow. Every paper must still keep creases, flap edges and the fold line easy to see ([design](../design.md)).

## Decision

- **Six papers are offered beside each model's own:** indigo, red, gold, green, pink and purple, all tones of the `kami` list (`PAPER_COLOR` in `src/design/pages.ts`). The model's own color is the default.
- **The row shows only colors, with the one on the stone ringed.** A visitor cannot know what a model's own color is, so no word stands for it: a model whose color is none of the six shows that color first in the row, and it is the one ringed until another is chosen.
- **One choice holds for every model** and is kept on the device under its own key. The colored side takes it. A side that is washi stays washi, and a model with two colored sides keeps its second color.
- **The bar is the range the catalog already spans.** An offered paper stands against washi with a contrast no lower than the palest published model's color and no higher than the darkest's. `validate:models` fails on a paper outside it. The pale natural tone falls below the range and is not offered.
- **The color and the print are two choices,** and neither changes the other. A print is a shade of the paper it lies on, deep on a dark paper and pale on a light one, and it still gives way beside creases, edges and the fold line ([ADR 20](0020-a-print-that-gives-way-to-the-creases.md)). Its strength is the one measured on the model's own color.
- **The color comes up as a print does.** Still pictures show each model's own color. The paper opens in that color and crosses to the chosen one once the scene stands in the still's place; a change of color crosses from one to the other, and a color chosen during a crossing waits for it to end.
- **The first page keeps its indigo crane.** The name beside it and the pictures of it are made for that color. The paper crosses to and from the chosen color on the way between the first page and the others.

## Alternatives rejected

- **A choice kept per model:** more to remember and to show, for a visitor who usually has one pack of paper.
- **A chosen color that makes the paper plain, or a print that returns the paper to its own color:** a visitor trying colors would lose the print at every try, and two settings shown apart must behave apart.
- **A still picture per paper:** six times the pictures for the chooser, the menu and link previews.
- **Any color at all (a color picker):** nothing could hold a free choice to the bar for creases.

## Consequences

- A print's strength is measured on its model's own color alone. On another paper it keeps that strength, so how far creases stand out through a print there is held by the range of the papers offered, not by a measure of each pair.
- Pictures of a model (the menu, a page's first moment, a link's preview) show its own color, so a page that opens with a chosen color changes color a moment after its scene appears.
- A new paper is offered by adding it to `kami` and `PAPER_COLOR.offered`; the check decides whether it may stay.
- A published model with a color paler or darker than any before widens the range for the offered papers.
- The chooser's card has one more row. On a very low sideways screen a model with printed papers has two rows of choices, and its sentence scrolls above them.
