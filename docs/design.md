# Design

Stillness, space and natural material. The slab is where you fold, the garden says slow down, and the paper is always the clearest thing on screen.

## Principles

- **Creases stay readable.** Every paper color, pattern, texture and light is judged first by whether the creases, the edges of flaps and the fold line can be seen on it: on the flat sheet, part way through a fold and on the finished model, on a computer and on a phone. One that hides them is changed or left out.
- **The accent belongs to the fold.** `shu` marks the fold line, the current step and the focus ring, and nothing else.
- **Nothing bounces, flashes or nags.** Motion is slow, on one curve with no overshoot, and never repeats to get attention.
- **One typeface, one weight.** Order comes from size and tone.
- **No clichés.** No faux-brush fonts, no red and gold, no "ancient wisdom". A Japanese word appears only as the real name of a thing, with a translation.

## Palette

The values are in `src/design/tokens.ts`.

| Token                  | Use                                                      |
| ---------------------- | -------------------------------------------------------- |
| `washi`                | page ground, surfaces, the paper's white side            |
| `sumi`                 | text, the main button, crease ink                        |
| `stone`                | the part of the steps line already folded                |
| `stoneInk`             | secondary text                                           |
| `stoneLight`           | hairlines, the steps line ahead, a control's soft ground |
| `shu`                  | the accent                                               |
| `sakura`               | petals and blossom, never the interface                  |
| `skyTop`, `skyHorizon` | the sky; the horizon's color is also the fog's           |

A model's `meta.ts` names the color of each side of its paper. The two contrast strongly, usually a color against `washi`, because that makes a fold easier to read.

## Type

Shippori Mincho in weight 400, sent as one file from the site itself (ADR 11). The file holds Latin letters only, so text with macrons or Japanese characters needs another file first. Until it arrives, a system serif stands in, adjusted to the same widths so that nothing moves (`src/design/fallback.css`).

| Step (`type.scale`) | Use                                                     |
| ------------------- | ------------------------------------------------------- |
| `label`             | "Step 3 of 23" and other small lines                    |
| `text`              | controls, tips, notes, the site's name in wide capitals |
| `lead`              | a step's sentence                                       |
| `title`             | the finished model's sentence, a model's name           |

Sizes are in `rem` and follow the visitor's default font size, up to a cap (`type.growCap`) that leaves the paper room.

## The paper

The sheet is dyed, a little paler in the middle, with a grain that gives each folded panel its own tone, so that parallel faces stay apart even in shade (ADR 14). The tone changes only at folded edges, and stays faint while the paper lies flat. Red paper has neither, since both would pull it toward the accent.

A folded edge is closed by a strip a paper's thickness wide. Seen wide enough, it is shaded as the side wall it is, which draws the dark line under a flap. Where it is thinner than a pixel it is lit as the panel it bounds, since the screen would draw a side wall that thin as a row of dashes (`stripThin` in `src/scene/paper/numbers.ts`).

Some models can be folded in paper printed with waves or dots (ADR 20). The print is a shade of the paper, never a second color, and fades out beside creases, edges and the next fold line. A model is offered only the prints on which its creases still read (`prints` in its `site.ts`).

Every model can be folded in one of six papers in place of its own color: indigo, red, gold, green, pink or purple ([ADR 26](adr/0026-a-paper-color-of-the-visitors-choice.md)). Each stands against washi within the range of contrast the models' own colors span, which `validate:models` checks. The chooser shows them as a row of colors with the one in use ringed, and a model whose own color is none of the six shows it first in that row. The color and the print are chosen apart, and a print takes the shade of whichever paper it lies on. The paper opens in its own color, as its pictures show it, and crosses to the chosen one; the first page's crane stays indigo.

The fold line and its arrow are drawn in `shu`, or in `sumi` where `shu` would not stand out from the paper, with a `washi` halo if that is still too close (`src/scene/paper/previewInk.ts`). The arrow of a turn on the table and the arrows of an opening take the same ink, and rise off the paper or run beside it, so they cover no crease for longer than the moment before the step.

## The garden

A granite slab on raked sand, mossy rocks, a weeping cherry, a hedge and mist, all made in code (ADR 9). The one exception is the site's name in Japanese, pressed into the sand or, on an upright phone, inked on the sky, which comes from two small pictures of the typeface (ADR 19).

- **Light.** A low morning sun from the back left throws a shadow that shows how high a flap stands. Its color warms as the model takes shape; its direction never changes. The paper casts the only true shadow, and its edge stays clean. Sunlit sand lights pale paper from below, so white reads as white (ADR 14).
- **Stone.** The slab is a middle gray, so that dark and pale paper both stand out, with a fine grain and no strong pattern (ADR 9). On the landing it starts wet and dries as the crane folds.
- **Ground.** The rake is a soft ripple, never stripes, and the sand fades into mist so the eye stays on the paper.
- **Movement.** Petals drift behind the slab and never cross the paper while you fold. When the page is left alone the wind dies down.

A surface is judged at the closest view a visitor can reach. It holds up when its edges are sharp, its grain is the right size, no repeat shows, and nothing on it can be mistaken for a crease.

## The interface

Everything is built from the scales in `src/design/tokens.ts`: `space`, `shape`, `motion` and `type`.

- **Surfaces.** Whatever lies on the scene lies on nearly opaque washi over a blur.
- **Controls.** A round button holds a sign, a quiet one holds a word, and a view has a single filled main button. Each is at least 44 px high and wide.
- **Pressing.** A control answers in the frame the finger goes down (`src/ui/pressed.ts`). Hover shows only where there is a mouse.
- **Contrast.** All text reads at 4.5:1 or more against whatever is behind it.
- **Reduced motion.** Nothing changes size or place; fades stay.
- **Sound.** Off until asked for, and quiet enough to forget: air, far water, a drop in a buried jar now and then, and paper pressed down as a fold lands. Nothing in it has a beat, nothing calls for attention, and nothing is told by sound alone.
- **Forced colors.** Controls and surfaces keep a border, and state uses the system's colors.

## The pages

**Landing.** On a first visit the camera drifts down through the garden and a crane folds itself; any key but Tab, a tap or a scroll skips to the end. A returning visitor, or one who asks for reduced motion, finds the crane finished. One sheet of words says what the site is for and what paper to have ready, or leads back to a model left part way. Begin is its one filled button. An upright phone is composed like a hanging scroll: sky, blossom, crane, sand, then the words.

**Chooser.** One finished model lies on the stone and can be picked up and turned (ADR 17). The menu, the model's facts, its paper and "Fold this" stand around it, and the model keeps clear of them. With a mouse and room, the menu is a list beside the model: five hand-picked favorites with larger pictures, the crane first, then every other name under its kind, each with a small picture and a mark for its level. From 1200 pixels of width it has three columns and ends under its last name; a narrower window has two. Where the window with two columns is lower than 840 pixels, the kinds stand closer and the favorites' rows and the kinds' headings are a little lower, so every name shows without a scroll down to a height of 750 pixels; a lower window scrolls the list, and the names fade at the edge they go on past. On a touch screen or a small one it is a strip of pictures over the words, and "All" opens a sheet that covers the words but never the model (ADR 25). On a very low sideways screen a model with printed papers keeps to one row of choices: its papers, and a "Color" button that opens the colors over that row, so the name and the sentence keep their room. A folded model has a tick, and one left part way says its step. A model left part way offers "Carry on" and "Start over". A quiet "About" at the model's name opens a sheet with what the model is and where it comes from; it takes no room from the model or from the way in.

**Tutorial.** The scene fills the screen, and one card holds the step: its number, its sentence, a tip on harder steps, the steps line, and Previous, Replay, Help and Next. The card keeps room for the longest sentences, so the paper does not change size from step to step. It is centered at the bottom on a desktop, a bottom sheet on an upright phone and a left column on a sideways one; the camera frames the paper in what is left. Help opens the helpers that suit the step: "Watch slowly", "Step through", "X-ray" and "Other angle", and on every step that leaves the paper flat "Check your paper", a drawing to hold the paper in the hand against. Help stays as the visitor left it. "See it finished", at the end of the step number's line, shows the finished model in the step's place and brings the step back; it takes no room from the words, and is not offered on the last step or, on a small sideways phone, while Help is open. The note of a step taken up again stands above the row of controls in the sideways column, above both lines where a narrow column gives the main button its own.

**Printed page.** Every model offers "Print" beside "About" in the chooser. It opens its steps as flat drawings with no scene, three across on A4 and Letter, the colored side kept pale so a printer spends little ink, and the fold marks in the one accent ([ADR 27](adr/0027-a-printed-page-drawn-from-the-flat-states.md)). A filled broad arrow pushes a fold in, a hollow one opens a layer, and a circle turns the paper on the table. The sheets for a class add the crease pattern and lines for a name.

**Crease pattern and square.** Both are pages in the printed page's style. The crease pattern is reached from "About"; the way to make a square from Letter or A4 is reached from the first page's "square of paper" and from the first step's Help of a model folded from a square.

**Watching.** "Watch it fold", at the end of "About", plays the whole model with a rest between the steps. The page has no words but two small controls at its foot: "Pause", which lets the fold in play end and then holds the paper until "Go on", and "Stop", which reads "Done" at the finish.

**The finish.** The last step waits for the visitor to press Finish. The camera then eases to the finished view, the model rises slightly, the sun warms and a few petals pass beyond the paper, never in front of it. One petal lands and stays. The card names the model to fold next, with one line of why, and offers "Fold again" and "Fold another". A model folded before is counted in the card's first words ("Your second cup is finished."), never as a goal, and a quiet "Save a picture" stands under the words. A model made to hold a card is seen empty for a moment and then with a sample card in it, which "Take the card out" removes ([ADR 30](adr/0030-a-sample-card-in-the-photo-corners.md)). See [motion](motion.md), "The flourish".

**Credits.** The licenses, the typeface and the packages, as plain text on washi.

**Between pages.** Where both pages show the same model, the paper stays in sight and folds or opens on the way (ADR 18). Otherwise one page fades out and the next fades in.

**While the scene loads.** The page opens on a soft still of the view to come, and the scene fades in over it in the same place. Nothing spins; if the wait is long, one line says so.
