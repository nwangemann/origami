# Origami

An interactive origami teacher for the browser. A sheet of paper folds step by step in a quiet garden, with brief instructive text. Fold along with a real sheet.

**[Fold it in your browser](https://nwangemann.github.io/origami/)**

![The first page: a folded indigo paper crane on a granite slab in a garden of raked sand, with mossy rocks and a weeping cherry in bloom. Below it, a sheet with the site's mark, the title Origami and the buttons Begin and Watch the crane fold.](docs/images/garden.jpg)

There are 45 models, from a one-minute kite to a ten-minute crane: animals and birds, boats, houses, hats to wear, things to use and to play with, and decorations. Most take a square of paper. Ten, such as the paper boat and the paper dart, take a longer sheet, and each model says which size to have ready.

![Choosing a model on a computer: a list of 45 models, five favorites and then nine kinds, each with a small picture and a mark for its difficulty, beside a finished paper boat on the slab. A card below the boat gives its difficulty, time, steps and paper size, with a row of paper colors and the button Fold this.](docs/images/chooser-computer.jpg)

<p>
  <img src="docs/images/chooser-phone.jpg" width="250" alt="Choosing a model on a phone: the finished indigo crane on the slab, above a strip of small pictures of other models with the button All 45 and, below them, its difficulty, time and steps, a choice of printed paper and of paper color, and the button Fold this.">
  <img src="docs/images/crane-step.jpg" width="250" alt="Step 21 of 23 of the crane on a phone: the partly folded crane on the slab, above a card with the instruction and the buttons Previous, Replay, Help and Next.">
  <img src="docs/images/cup-finished.jpg" width="250" alt="The finished red and white paper cup standing open on the slab, above a card that names the photo corners as the next model, shows the cup's unfolded sheet with its creases and offers Save a picture, Fold again and Fold another.">
</p>

## Using it

**Begin** leads to the finished models. Pick one up, turn it over, choose the paper's color, and plain or printed paper where offered, and press **Fold this**.

- **On a computer,** every model stands in a list, a few favorites first. Rest on a name to look, click to keep it, or type to find one.
- **On a phone or tablet,** tap a picture in the strip, swipe quickly to the next model, or open **All** to see the favorites and then every other model by kind.

While you fold:

- **Move between steps** with Next and Previous, the arrow keys, Space, a slide clicker, or a swipe on the card. Home and End jump to the first and last step; Esc returns to the models.
- **Sweep through the folds** by dragging the line along the card's top edge.
- **Look around** by dragging or pinching the scene. "Reset view" brings the view back.
- **See where it is going** with "See it finished" on the card, which shows the finished model from any step and brings you back.
- **See a fold again** with Replay. A dashed line and an arrow show a fold before it happens; a harder fold, such as the crane's petal fold, shows every crease it uses.
- **Check your paper** in Help shows a flat drawing of how the paper should lie after the step, to hold beside your own.
- **Fold from paper** with "Print" beside a model's name: every step as a flat drawing with its fold lines and arrows, for A4 or Letter. For a class, a link on that page adds the crease pattern and lines for a name.
- **Get help on harder steps** with the Help button: watch slowly, step through one part at a time, see through the upper layers, or change the angle. With the card focused, R replays, S plays slowly and X turns on the X-ray.
- **Hear the garden** with the small round control in the corner: quiet air and water, and paper as each fold lands. It is off until you turn it on.
- **Keep a picture** of the finished model with "Save a picture" on the last card, or "Share a picture" where the browser can share files.

More to try:

- **Watch a model fold** by itself, without words: "Watch it fold", under "About" beside the model's name. "Pause" holds it after the fold in play.
- **See its crease pattern,** also under "About": the whole sheet with every fold line, and a FOLD file to download for other origami software.
- **See the photo corners hold a card** once they are finished, and take it out to see them empty.
- **Make a square** from a sheet of Letter or A4: follow "square of paper" on the first page, or "Make a square" in the first step's Help of a model folded from a square.

Your place in each model is remembered, and the models you have folded are marked; fold one again, and its last card says how many times you have finished it. A finished model names one to fold next; where it grows from the one in your hand, as the paper boat does from the paper hat, it opens at the step your paper has reached.

**On your home screen.** Add the site to a phone's home screen, or install it from a browser that offers to, and it opens in a window of its own.

**Without a connection.** Once you have opened the site it also opens offline, with every model you have opened or looked at before.

**Accessibility.** Everything works from the keyboard. Screen readers hear each step and a description of what moves. With reduced motion set on your device, the camera stops sweeping and folds run quicker.

**Privacy.** No accounts, cookies or analytics. Your progress and choices stay in your browser, which also keeps a copy of the site's files for use offline.

## Known limits

- It needs a current browser with WebGL 2. Without it, the steps can still be read, but nothing is drawn.
- Printed papers are faint while you fold, to keep the creases clear, and show fully on the finished model.
- The small pictures of a model always show its original color, whichever paper color you choose.
- On the printed page, a few steps, such as the crane's neck, tail and head, have small marks: read the sentence with the drawing.
- Most models finish flat. Where the last words suggest opening one or standing it up, the garden does not show it.
- The crane's body stays flat instead of puffing out, and its many layers look thick from the side.
- In a few complex folds, thin pale lines or small marks show at the paper's edges.
- As the finished crane opens into its sheet, its layers briefly pass through each other.

## Run it

Requires Node 24 or newer.

```sh
npm install
npm run dev
```

Then open `http://localhost:5184`.

## How it is made

Each model is a short script of folds. An engine written for this project works out the layers, checks that a real sheet could be folded that way, and computes the motion between steps. The garden is drawn in code. It is built with TypeScript, React, three.js and React Three Fiber, and [written with an AI coding agent](docs/ai-workflow.md).

- [Architecture](docs/architecture.md)
- [The fold engine](docs/engine.md)
- [Motion](docs/motion.md)
- [Writing a model](docs/authoring.md)
- [Models and their origins](docs/models.md)
- [Design](docs/design.md)
- [Development](docs/development.md)
- [Dependencies](docs/dependencies.md)

## Credits

The models are traditional designs and simple folds with no known designer; [Models and their origins](docs/models.md) says what is known of each one's history. Every instruction was written for this project. The typeface is Shippori Mincho (SIL Open Font License). Every bundled package is credited in the [third-party notices](THIRD_PARTY_NOTICES.md).

## License

[MIT](LICENSE)
