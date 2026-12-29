# Changelog

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## 0.2.1 - 2026-12-29

- The harder folds show where they fold. Before a squash, a reverse fold, a collapse or a petal fold plays, the creases it uses are drawn on the paper, valleys dashed and mountains dash-dot, with an arrow from the point that moves farthest to where it lands. This covers 38 steps in 20 models, among them the crane's two petal folds, which showed nothing before.

## 0.2.0 - 2026-12-29

- Every model can be folded in a paper color of your choice: its own, or indigo, red, gold, green, pink or purple. The choice is kept on the device and holds for every model; the first page's crane stays indigo. A printed paper takes the color chosen.
- A finished model names the one to fold next: a model that grows from it, or the next of its kind. Where the finished model is itself a step of the next one (the kite in the sailboat, the paper hat in the paper boat, the house in the piano, the fortune teller in the lantern, the lantern in the yakko-san, the yakko-san in the shirt), the next model opens at that step, so the paper in the hand goes on.
- A model that opens into a shape at its last step (the crane, the paper boat, the cup and eight more) starts sooner on a phone: the page no longer works out, inside its first pose, how the opening paper rests on the stone.
- On a small upright phone a long finished card scrolls, and the finished model keeps its room above it.

## 0.1.0 - 2026-12-27

The first release.

- 38 models to fold step by step:
  - animals and birds: a dog's face, a cicada, a swan, a crane, a carp streamer, a rabbit's head, a whale, a fish, a pig, a crow, a pajarita and a duck;
  - boats and buildings: a sailboat, a rowboat, a paper boat, a tent, a house and a Japanese house;
  - to wear: a paper hat, a samurai helmet, a forage cap, a soldier's cap and a fox mask;
  - to use and to play with: a cup, a fortune teller, photo corners, a picture frame, a wallet, a kite, a paper dart and a pinwheel;
  - decorations, people and things: a framed cross, the ocho and mecho butterflies, a paper lantern, a piano, a yakko-san and a shirt.
- A first page on which a crane folds itself in a garden.
- A chooser where finished models can be picked up and turned. On a computer every model stands in a list beside the paper, five favorites first: rest on a name to look, click to keep it, or type to find one. On a phone a strip of pictures lies over the words, a quick swipe goes to the next model, and a sheet shows them all, the favorites and then the rest by kind.
- Marks on the models folded and those left part way; the chooser opens on the one to carry on with or the next to try.
- "About" beside a model's name in the chooser tells what the model is and where it comes from.
- Forward, back, replay, and a line to sweep through every fold.
- "See it finished" on a step's card shows the finished model, and "Back to the step" returns to the same place.
- Help on harder steps: tips, slow playback, one part at a time, X-ray and another angle.
- Printed papers for twelve models.
- Progress saved on the device, and links that open a model at a step.
- Keyboard control, screen reader descriptions and reduced motion.
- Layouts for computers, tablets and phones, upright or sideways.
- A plain message and a way on when something fails to load; without WebGL the steps can still be read.
- A fold engine in TypeScript that validates every state and motion, with export to the FOLD format.
