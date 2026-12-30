# Writing a model

A model is a TypeScript script that lists folds. You write what a folder does; the engine works out the states, the layers and the motion between them ([the fold engine](engine.md)).

## The files of a model

| File                       | Holds                                                                                                                                                                                                                                                                                   |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/models/<id>/model.ts` | The script                                                                                                                                                                                                                                                                              |
| `src/models/<id>/meta.ts`  | Title, difficulty, minutes, paper, colors, the finished view's angles, provenance (`ModelMeta` in `src/engine/types.ts`)                                                                                                                                                                |
| `src/models/<id>/site.ts`  | What the site says about it: its kind (one of `src/models/kinds.ts`), page title, chooser line, finishing words, the model to fold next, petal, the card it holds if it is made to hold one, printed papers, its name inside a sentence where lowercase is wrong (`src/models/site.ts`) |
| `src/models/<id>/about.md` | What the chooser shows under "About": what the model is, then "Where it comes from", its history and sources                                                                                                                                                                            |

`src/models/index.ts` is the catalog. A model appears on the site once it is listed in `published`. Where it stands in the site's list follows from its level, minutes and steps, not from its place in `published`.

Only two kinds of design are accepted: a traditional one, or a simple fold long in common use with no named designer ([models](models.md), "Provenance").

## The script

```ts
import { defineModel } from '../../engine/dsl/index.ts';

export default defineModel('cup', (m) => {
  m.start({ paper: 'square', side: 'back-up', rotate: -45 });
  m.step(
    'fold-up',
    'Fold the bottom corner up to meet the top corner.',
    m.fold(m.line(m.pt('D'), m.pt('B')), { side: m.pt('A'), mv: 'valley' }),
  );
});
```

- **`m.start`** comes once, first. `paper` is `'square'` (the default) or `{ width, height }`, whose proportions must match `paper.aspect` in the meta. `side` is `'front-up'` (the default) or `'back-up'`. `rotate` is in degrees counter-clockwise.
- **`m.step(id, text, op, opts?)`** takes a unique id, the instruction, and one operation or a list played in order.

| Step option | Meaning                                                                                                                              |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `tip`       | A second, smaller line of help. After a hard fold it says how to see that the fold is right, as on the crane's steps 18 to 22        |
| `view`      | A camera for the step: `{ azimuth, elevation, distance?, target? }`, angles in degrees. Most steps need none.                        |
| `altView`   | The view behind "Other angle"; by default, from higher up                                                                            |
| `helpers`   | Turns helpers on or off against the step's [complexity](engine.md#step-complexity-srcenginecomplexityts) band, as in `{ tip: true }` |
| `overlap`   | 0 to 0.5: how far each later operation starts before the previous one ends                                                           |
| `solve`     | Steers a solved motion ([below](#steering-a-solved-motion))                                                                          |

Import files by full name, with `.ts`: Node runs the scripts too.

## Points and lines

Points and lines resolve against the state their step starts from, so `m.pt('A')` follows corner A wherever the folds have taken it.

| Point                             | Meaning                                                                                                                         |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `m.pt('A')`                       | A landmark: corners `A`, `B`, `C`, `D`, counter-clockwise from the bottom left of the unfolded sheet's front, or the center `O` |
| `m.pt([u, v])`                    | Any point of the unfolded sheet, whose short side is 1                                                                          |
| `m.mid(p, q)`, `m.along(p, q, t)` | Between two points                                                                                                              |
| `m.intersect(l1, l2)`             | Where two lines cross                                                                                                           |
| `m.plane(x, y)`                   | A fixed place on the table; prefer paper points, which follow the paper                                                         |

If a paper point lies in different places on different layers, add `{ layer: 'top' }` or `{ layer: 'bottom' }` to `m.pt`.

| Line                                       | Meaning                                                                           |
| ------------------------------------------ | --------------------------------------------------------------------------------- |
| `m.line(p, q)`                             | Through two points                                                                |
| `m.bisector(p, q)`                         | The crease that folds `p` onto `q`                                                |
| `m.angleBisector(l1, l2, near?)`           | The crease that folds one line onto the other; `near` picks between the two       |
| `m.perp(l, p)`                             | Through `p`, perpendicular to `l`                                                 |
| `m.pointOntoLine(p, l, through, near?)`    | The crease through `through` that folds `p` onto `l`                              |
| `m.lineAt(p, deg)`                         | Through `p`, at an angle counter-clockwise from rightward                         |
| `m.edge(name, { layer? })`                 | Along an edge of the outline, named by where it faces: `'top'`, `'upper-left'`, … |
| `m.centerLine('vertical' \| 'horizontal')` | Through the center of the outline's bounding box                                  |

**Construct creases exactly; never type rounded coordinates.** Creases that nearly meet leave slivers of paper, and the layer checks fail on them.

## Folds

`m.fold(line, { side, mv, layers })` folds along a line.

- `side` is the side that moves: a point on it, or `'left'`, `'right'`, `'above'` or `'below'` as the folder sees it.
- `mv` is `'valley'` (the default: the paper comes up and over) or `'mountain'` (it goes underneath), as the folder sees it now.
- `layers` picks what moves on that side: `'all'` (the default), `'top'`, `'bottom'`, `{ top: n }`, or `{ through: [points] }` for the layers that hold those paper points. Paper joined to a chosen layer on that side comes along.

| Call                       | Meaning                                                                     |
| -------------------------- | --------------------------------------------------------------------------- |
| `m.foldUnfold(line, opts)` | Folds and opens again, leaving a crease                                     |
| `m.unfold(stepId)`         | Undoes the folds of an earlier step                                         |
| `m.turnOver(axis?)`        | Turns the paper over about its vertical (default) or horizontal center line |
| `m.rotate(deg)`            | Turns the paper counter-clockwise                                           |
| `m.pause()`                | Moves nothing, for a reminder                                               |

If two flaps meet edge to edge, a slanting fold of one can push its thickness into the other. Fold it before its neighbor arrives, or start the crease a little clear of the neighbor.

### Reverse folds

`m.reverseFold(line, { kind, flap })` turns back the tip of a flap, for necks, heads and tails. `flap` is a point on the tip, and the line must cross the flap's folded edge.

```ts
m.reverseFold(m.lineAt(m.along(m.pt('C'), m.pt('O'), 1 / 3), 60), {
  kind: 'inside',
  flap: m.pt('C'),
});
```

An `'inside'` fold must bring the tip out through the flap's open edge; an `'outside'` fold must turn it out past the folded edge. An outside fold of a neck or head on a model folded in half opens the whole model on the way, so the instruction should say so.

### Tucks

`m.tuck(line, foldOptions, { into })` folds paper into a pocket. `into` is a paper point on the pocket's cover. Fold along the pocket's opening, and keep the paper inside it.

```ts
m.tuck(m.lineAt(m.pt('D'), 0), { side: 'above', layers: 'top' }, { into: m.pt('D') });
```

Two kinds of tuck, both folded as a valley, have a motion ([motion](motion.md#tuck)); any other fails validation:

- **One layer** into the pocket of a corner flap, folded along the pocket's opening, as above.
- **A flap of any number of layers** whose tip goes under a hem or a band. It bows and slides in straight across its line. Nothing may stick out past the pocket's closed side, and a pocket deeper than about a third of the flap's reach along that way asks for too deep a bow.

If the cover has several layers, put `into` on the lowest: the paper goes in just under the one it names. A point on an upper layer puts the flap between the cover's own layers, and the layer checks say that it lies between the layers of a fold. `src/models/letter/model.ts` has a hem of two layers.

### Collapse

`m.collapse` folds several creases at once, for bases and petal folds. Make the creases first with `foldUnfold`, as a folder would.

```ts
m.collapse({
  creases: [
    { line: m.line(m.mid(m.pt('A'), m.pt('B')), m.mid(m.pt('D'), m.pt('C'))), mv: 'valley' },
    { line: m.line(m.mid(m.pt('A'), m.pt('D')), m.mid(m.pt('B'), m.pt('C'))), mv: 'valley' },
    { line: m.line(m.pt('A'), m.pt('C')), mv: 'mountain' },
  ],
  root: m.pt('A'),
});
```

| Option            | Meaning                                                                                                                                                                    |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `creases`         | Lines to fold, each with `mv` and optional `layers`, `between: [p, q]` and `name`. They must be flat now.                                                                  |
| `root`            | A paper point on the facet that stays still                                                                                                                                |
| `flip`, `flatten` | Folded creases that change sign, or open flat                                                                                                                              |
| `place`           | A final move of the whole model: `{ point, to, face? }` turns it until `point` lies `'up'`, `'down'`, `'left'` or `'right'` of the center, with the `face` you name on top |
| `side`, `order`   | Steer the layer search: `side: 'back'` tries moved paper underneath first; `order` gives the whole stack, as facet ids from bottom to top. Rarely needed.                  |

A squash fold is a `collapse` too: fold one crease across each layer of the flap, `flatten` the flap's folded end (and its foot, if it was folded there), and put `root` on the paper that stays. `src/models/house/model.ts` has one.

So is a pull, which draws two loose points apart: fold the bottom line on both faces, `flatten` the creases between the points and the paper below the middle, and put `root` on the middle. `src/models/paper-boat/model.ts` has one.

The windmill base is a `collapse` of the flat sheet: the four sides of the middle square and the four diagonals outside it are valleys, and four slants, from the middles of two opposite edges to the square's corners, are mountains. Give each crease its ends with `between`, and put `root` on the middle square.

If the creases cannot fold flat together, the error names those that do not close.

## Opening a model

`m.shape` ends a model that does not end flat. Its `root` is a paper point on the facet the rest is placed from. An optional `turn: { line, angle }` stands the model up as it opens, raising the side to the line's left. Use one of four forms:

- **Flaps:** `creases: [{ line, angle }]` opens folded creases to an angle, where 180 is flat folded. The creases must cut the paper into rigid flaps, each joined along one line to the root's part, like the crane's wings, or to another flap that carries it. Flaps joined in a ring do not open.
- **A mouth:** `mouth: { line, lean }` parts two walls, like the cup's. `line` runs along the bottom edge that joins them, or through the point where their side creases meet, and each wall leans out by `lean` degrees. Paper may reach past the side creases on one wall only. Paper joined to both walls along `line` alone, and lying between them, stays standing in the middle, like the sail of `src/models/paper-boat/model.ts`.
- **Pockets:** `pockets: { at, lean }` opens the four pockets of a fortune teller around the center `at`. Crease the paper beforehand from the center to every corner and to the middle of every edge, and have all the pockets on one side.
- **A box:** `box: { ends: [line, line] }` pulls a flat strip up into an open box. Fold the sheet's two long sides in on top, by the height of the walls. `ends` are the creases across the strip that the ends stand up on. Crease beforehand the diagonal of each corner square and, where paper is left beyond the ends as handles, the line a wall's height beyond each end. `src/models/box/model.ts` has one.

A mouth, pockets or a box take `creases: []`. Any other shape does not compile.

```ts
m.shape({
  creases: [],
  root: m.pt([0.35, 0.4]),
  turn: { line: m.lineAt(m.plane(0, 0), 0), angle: 90 },
  mouth: { line: m.lineAt(m.plane(0, 0), 0), lean: 20 },
});
```

`src/models/cup/model.ts` is the shortest complete example: five folds, a turn-over and this opening.

### One shape after another

A shape whose creases carry `mv: 'valley'` or `'mountain'` folds creases that lie open, and another such shape may follow it: a tray's walls go up one after the other. `src/models/_bases/tray.ts` is the example.

- Make every crease while the paper is flat. A shape cuts nothing.
- Lines, points and valley or mountain are all given on the last flat state, seen from above, however the paper stands by then.
- `angle` is the angle the crease ends at, below 180: no crease folds shut in a shape. A crease already folded is named without `mv` and keeps its way; creases not named keep their angles.
- Such a shape takes no `turn`, `mouth`, `pockets` or `box`, and only a pause or another such shape may follow it.

## Steering a solved motion

Most authors never need this. Folds, shapes, the preliminary and waterbomb bases, the windmill base, squash folds, the opening squares of a triple blintz, pulls, and most reverse folds have exact motions. Other collapses are solved, with every crease moving together. When that stretches the paper or drives it through itself, the step's `solve` option steers it:

- `via: [{ t, angles }]` gives angles in degrees that creases pass through at progress `t`, between 0 and 1.
- `stages: [{ creases, start, end }]` limits a group of creases to part of the motion.
- `track: 'solved'` or `'guided'` overrides the engine's choice of motion.

Refer to creases by the `name` given in the collapse. Crease numbers, which `node scripts/compile-model.ts <id> --creases` prints, change whenever an earlier step does. A hint that would change nothing is an error that says why.

If the fold is rigid, with every facet staying flat, give the solver the rigid path itself as `via` states. `petalPath` in `src/models/_bases/steps.ts` does this for the crane's petal folds.

## Sharing steps

Steps that several models use are functions that take the builder, in `src/models/_bases/steps.ts`: `preliminaryBase`, `kiteLine`, `petal`, `petalPath` and `legSpinePoint`; the windmill base (`windmillBase`) and the turning of its points (`pointRound`) are in `windmill.ts` beside it, and the triple blintz (`tripleBlintz`) with the opening of its squares (`openSquare`) in `blintz.ts`. Also beside it are the house's roofs (`roof`) in `roof.ts`, a waterbomb base that points up or down (`waterbombBase`) in `waterbombSteps.ts`, the flat paper hat (`paperHat`) in `hat.ts`, and the crow's folded body (`crowBody`) in `crowBody.ts`. Import them statically, by a written-out path, because the bake finds a model's inputs by following its imports. Published models may not import the exercises beside that file.

## Instruction text

- Imperative, 22 words or fewer; aim for 14.
- Say what moves and where it goes, by landmarks a folder can see.
- Explain any jargon the first time a model uses it, and say "crease firmly" where it matters.
- Use the same names everywhere: the "front layer" is nearest the folder, a flap ends in a "point", and the paper is "turned over".

## Rules the checks enforce

- An outside reverse fold works only on a flap that is half of a model folded in two; any other has no motion and fails validation.
- `m.edge` accepts eight names (four sides, four diagonals) or degrees, matches within 22.5°, and with `layer: 'top'` finds a flap's edge inside the outline.
- `layers: 'top'` means the highest layer the line meets, with the paper joined to it.
- For a mouth that closes at a point, draw `line` square to the model's axis and give `turn` under 90°, so the model rests on more than two corners.
- An authored `altView` keeps the paper's left on the left.
- `via` takes `t` strictly between 0 and 1. `track: 'solved'` on a reverse fold or a tuck fails the checks.
- Never import `site.ts` from `model.ts`, `meta.ts` or the engine: every edit to its words would make the bake stale.
- `npm run guard -- --update` never raises a model's `triangles` or `over` ceiling; change those by hand.

## Checking a model

- `npm run dev`, then `/lab`: the model recompiles as you edit, and the Check tab lists the validator's findings.
- `node scripts/compile-model.ts <id>` (or a path to a script) prints every state, where each landmark lies, and the findings. `--stacks` adds the layers under each facet.
- `npm run validate:models` checks every model in the catalog. The checks are described under [Validation](engine.md#validation-srcenginevalidatets). A model that fails one is wrong; never loosen the check.

## Publishing a model

1. Fill in `meta.ts`, `site.ts` and `about.md`, and add the model to `published`. Write `'none'` for anything in `site.ts` that the model does without. Its `next` names the model to fold after it, with one line of why in 22 words or fewer; give it a `step` only where the finished model, lying flat, is that model after the step ([models](models.md#paths)), and point an earlier model's `next` at the new one where it fits a path.
2. Run `npm run bake`. It writes the model's [baked files](engine.md#baking) and stops on a motion that is not sound or a file over its budget.
3. Run `npm run guard -- --update` and read what it records: each fold should have the motion you expect.
4. Look at every step, at rest and part way, on wide, upright and sideways screens: `npm run shots -- <id> 0.5,1,1.5,2,end --sizes=1280x800,390x844,844x390`. Creases, flap edges and fold lines must stay easy to see.
5. Look at the finished view. If it hides what the model is, set `finish: { elevation, azimuth }` in the meta and bake again. The `petal` in `site.ts` should lie on level paper or on the stone.
6. Look at the model in the chooser, at `/choose?model=<id>`, and at the way from there to the flat sheet and back.
7. Make its pictures: `npm run shots -- --set=models`, then `--set=preview --only=<id>` and `--set=stills --only=<id>`.
8. Add the model to [models](models.md), the README and the changelog, and run `npm run check` and `npm run test:e2e`. Its printed page and crease pattern come by themselves; look at `/fold/<id>?print` and `/fold/<id>?creases`.

Commit the baked files and pictures with the script. The build fails if a published model lacks them.

Offer a printed paper (`prints` in `site.ts`) only if every step's creases read as clearly on it as on plain paper ([ADR 20](adr/0020-a-print-that-gives-way-to-the-creases.md)).

### The text on a model

`about.md` is read by visitors, in the chooser. It has the title, one to three paragraphs on what the model is, then `## Where it comes from` with the earliest record, its sources, and how the folds here differ from them.

- Write for someone about to fold it. Say nothing of the repository, of how the model was checked, or of `docs/`; the build refuses a link there, a web address or code marks.
- Paragraphs, `##` headings and `_titles or foreign words_` are all it can hold. A link to another model's file is shown as plain words.
- Keep it under about 250 words: on a phone held sideways it scrolls.
