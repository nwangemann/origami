# Architecture

A model is a script. The engine compiles it into flat states and the motions between them; the scene draws one sheet of paper at a playhead; the interface moves the playhead and says what to do.

| Folder          | Holds                                                                                            |
| --------------- | ------------------------------------------------------------------------------------------------ |
| `src/engine/`   | the fold engine: geometry, flat states, layer order, motion, validation ([engine](engine.md))    |
| `src/models/`   | model scripts and the catalog ([authoring](authoring.md))                                        |
| `src/scene/`    | the three.js scene: stage, paper, garden, camera ([motion](motion.md))                           |
| `src/ui/`       | the pages: DOM text and controls over the canvas                                                 |
| `src/state/`    | what the scene and the interface share: the playhead, the scene asked for, saved places, helpers |
| `src/design/`   | palette, type and the pages' numbers ([design](design.md))                                       |
| `src/stills/`   | soft pictures shown until the scene is drawn                                                     |
| `src/print/`    | the flat drawings and the pages made of them: steps to print, crease patterns, a square          |
| `src/sound/`    | the garden's sound, made with the Web Audio API and unaware of pages                             |
| `src/offline/`  | the service worker and its start, for the site without a connection                              |
| `src/pictures/` | small pictures of the finished models, for the menu and where no scene is drawn                  |
| `src/lab/`      | the development lab, left out of builds                                                          |

The engine imports nothing from React, three.js, the DOM or the other folders, so it also runs in Node. `src/state` imports nothing from `src/scene` or `src/ui`: a page writes what it covers or asks for, the scene writes what it has drawn, and neither calls into the other's components.

**The way to a drawn frame.** `compile` (`src/engine/compile.ts`) turns a script into a model. `src/engine/mesh/` builds its mesh as plain arrays. `npm run bake` solves the hard motions ahead of time, so the site holds no solver (ADR 10). The player (`src/state/player.ts`) keeps the playhead, and `src/scene/paper/PaperMesh.tsx` places the vertices for it in `useFrame`, without rendering React.

## Pages

`src/App.tsx` routes with wouter; the paths are in `src/routes.ts`.

| Address      | Page                   | Query                                                                                                 |
| ------------ | ---------------------- | ----------------------------------------------------------------------------------------------------- |
| `/`          | `ui/Landing.tsx`       |                                                                                                       |
| `/choose`    | `ui/Chooser.tsx`       | `?model=<id>`, the one shown                                                                          |
| `/fold/:id`  | `ui/Tutorial.tsx`      | `?step=n`, from 1                                                                                     |
| `/fold/:id`  | `ui/Watch.tsx`         | `?watch`: the model folds by itself                                                                   |
| `/fold/:id`  | `print/PrintPage.tsx`  | `?print`: the steps as a sheet to print; `?print=class`: with the crease pattern and lines for a name |
| `/fold/:id`  | `print/CreasePage.tsx` | `?creases`: the crease pattern                                                                        |
| `/square`    | `print/SquarePage.tsx` |                                                                                                       |
| `/credits`   | `ui/Credits.tsx`       |                                                                                                       |
| `/lab`       | `lab/Lab.tsx`          | development only                                                                                      |
| `/lab/sheet` | `lab/Sheet.tsx`        | development only: the contact sheets `npm run sheet` photographs                                      |
| `/lab/hand`  | `lab/Hand.tsx`         | development only                                                                                      |

`src/models/index.ts` says what is public: `published` lists the site's models, and `catalog` adds seven whole models that the site does not offer and ten exercises that the engine is checked on. The site's list begins with the favorites, a hand-written list of ids (`src/models/favorites.ts`); after them `menuIds` (`src/modelSites.ts`) sorts the published models by level, minutes, steps and name (`src/models/order.ts`). Each model's number of steps is in `src/models/steps.json`, which the bake writes, so the list has it before any model's script loads; each model's kind, its group in the list, is in its `site.ts` (`src/models/kinds.ts`). A build fails if it holds lab code or an unpublished model (`scripts/public-check.ts`).

Each model's `site.ts` also names the model to fold next (`next`), which its finished card shows with one line of why (`nextOf` in `src/ui/chooserWords.ts`). A `next` with a `step` says that the finished model, lying flat, is the next model after that step, and the way opens there. `npm run validate:models` holds every path to be true (`scripts/fold-paths.ts`): the next model is published, no path comes round to its start, and a `step` is granted only where the same creases lie folded in both states with the same side of the paper colored.

## Pages of flat drawings

`/fold/<id>?print` shows a model's steps as a sheet for paper (ADR 27): `src/print/PrintPage.tsx` compiles the model's script and draws each step with `src/print/flatDrawing.ts`, which turns the flat state before a step into an SVG in millimeters, with the step's fold lines and arrows. The page is a chunk of its own, asks for no scene and no baked file, and its sizes are in `src/print/numbers.ts`. The chooser links to it beside "About", with a link that loads the page afresh, so the visit of the scene ends there. `?print=class` adds a line for a name and the crease pattern on a sheet of its own.

- **The crease pattern** (`?creases`, linked from "About") is drawn by `src/print/creaseDrawing.ts`: the unfolded sheet, each crease a valley or a mountain as the last fold on it left it. "Download .fold" writes the model with `src/print/foldFile.ts`, which `npm run export:fold` also uses. `src/print/sheetPattern.ts` gives any model's sheet as plain lines, its creases and its edge; the finished card's keepsake (`src/ui/Keepsake.tsx`) draws from it.
- **`/square`** shows how to make a square from printer paper (`src/print/squareDrawing.ts`).
- **"Check your paper"** (`src/ui/PaperNow.tsx`), in a step's Help, opens the same kind of drawing in a dialog over the tutorial: the paper as the step leaves it, without marks, in the color chosen. Steps that end in an open shape have none.

## Watching a model

`/fold/<id>?watch` (`src/ui/Watch.tsx`) uses the tutorial's scene and player without its card. It plays each step, rests (`WATCH` in `src/design/pages.ts`) and goes on to the finish. "Pause" lets the fold in play end and holds the paper there until "Go on". It writes neither the saved place nor the count of finishes. With reduced motion each step is shown as a still.

## A picture of the finished model

"Save a picture" (`src/ui/SavePicture.tsx`) asks `src/scene/picture.ts` for a PNG. The canvas keeps no picture between frames, so the stage draws the scene once more and it is read in the same turn. In that turn `src/ui/pictureMargin.ts` lays it on a canvas of its own with a strip of washi under it, which holds the model's unfolded sheet with every crease (`sheetPattern`) and the model's name (`SAVED_MARGIN`). Where the browser can share files, the button opens the share sheet instead of downloading.

## The sample card

A model made to hold a card names the card's place in its `site.ts` (`card`); the photo corners are the only one. `src/state/card.ts` says how much of the card is there, from the playhead and the visitor's choice, `src/scene/paper/SampleCard.tsx` lays it between the pockets' layers, and `src/scene/paper/sampleCard.ts` draws its picture. The finished card's "Take the card out" and "Put a card in" (`src/ui/Tutorial.tsx`) change the choice, which ends with the page ([ADR 30](adr/0030-a-sample-card-in-the-photo-corners.md)).

## One canvas

The canvas lies beside the routes (`src/ui/SceneRoot.tsx`, ADR 16), so the WebGL context, the shaders and the garden are made once. A page asks for a view and a model through `SceneSlot` (`src/ui/SceneSlot.tsx`); each ask is a numbered visit in `src/state/scene.ts`. One component, `CameraDirector`, moves the camera, and each page supplies a view for it (ADR 16).

The chooser (`src/ui/Chooser.tsx`) has two menus and shows the one that suits the screen (ADR 25). `menuLayout.ts` decides which, and carries what the menu and the page tell each other: what an open sheet covers, and a swipe on the model. `ModelList.tsx` is the list beside the model, `ModelStrip.tsx` the strip and its sheet; both draw from `menu.ts`, the favorites and then the models by kind. `chooserLanding.ts` says which model the page opens on and what the menu marks.

"About" beside a model's name (`AboutModel.tsx`) opens a dialog with the model's `about.md`. `scripts/about-models.ts` turns the published models' files into data, on the development server as in a build, and all of them are one chunk, asked for at the first press. A build fails on a file that is missing or not written as [authoring](authoring.md) says.

A control leaves a page through `useLeaveTo` (`src/ui/leaveTo.ts`). If the paper in sight is also the next page's, and that page's code has loaded, the visit is handed on in a passage and the paper never leaves the screen (`src/state/passage.ts`, ADR 18). Otherwise the pages cross through a short fade.

### What ends with a page

The canvas and the modules outlive the pages, so a module that remembers something registers how it starts afresh, with `heldFor` or `atEndOf` (`src/state/visit.ts`). Nothing resets another module by hand.

| Life    | Ends when                                           | For example                     |
| ------- | --------------------------------------------------- | ------------------------------- |
| `page`  | the page leaves the document                        | the hand on the chooser's model |
| `view`  | another page's view takes the scene, or none has it | the shadow map's extra reach    |
| `visit` | the picture is given up; a passage keeps it         | whether the scene has drawn     |

### Drawing on demand

The canvas draws only while something moves (`DrawOnDemand` in `src/scene/Stage.tsx`, numbers in `DRAW`). Per-frame code with more to show calls `keepDrawing()`; code outside the frame calls `requestRedraw()` (`src/state/redraw.ts`). **A new moving thing must call one of them, or it stands still.** The garden's wind asks for about 30 frames a second while it is in view, and dies down when nobody is at the page.

### Quality tiers

The scene draws its first frames hidden and measures them (`TierProbe`, numbers in `TIER_PROBE`). A device that cannot keep pace gets the low tier: fewer pixels, petals and blossoms and a smaller shadow map (`TIERS` in `src/scene/view.ts`), with the paper and its motion unchanged. A measured tier is kept on the device for a week (`keepDays`), and visits in that time skip the measuring; a tier settled because too few frames came is not kept. `?tier=low` or `?tier=high` forces one for the visit and is never kept.

### Sound

The garden's sound is off until a visitor asks for it ([ADR 29](adr/0029-the-gardens-sound-is-made-in-the-browser.md)). `src/sound` makes it with the Web Audio API and knows nothing of pages; its levels and lengths are in `src/sound/numbers.ts`. `src/state/sound.ts` holds the choice and the one audio context, which is made and filled at the first press that wants sound. It fades out and rests while the page is hidden or shows no garden. `SoundWay.tsx` is the control, which stands beside the pages as the scene does.

`src/state/settling.ts` tells when a fold lands. The player calls it once a frame with the playhead; it compares the playhead with the places where the model's folds end, and tells each once, a moment before the paper's time is over. A drag, a step back and a run through several steps are silent.

## Where state lives

One question decides: who reads it?

| What it is                                       | Where it lives                                           | Examples                              |
| ------------------------------------------------ | -------------------------------------------------------- | ------------------------------------- |
| Several components render by it                  | a zustand store in `src/state`                           | `usePlayer`, `useChooser`, `useStage` |
| Frames read it, or it changes with every pointer | a plain object of its module                             | `playhead()`, `hand`, `cameraInset`   |
| One component needs it                           | that component's `useState` or ref                       | whether Help is open                  |
| It is worked out from a model                    | a `WeakMap` keyed by the model                           | solved motions, openness              |
| A reload or a shared link opens on it            | the address                                              | `?step=`, `?model=`                   |
| The next visit needs it                          | `localStorage`, through the one module that owns the key | saved places                          |

- **A frame never renders.** It changes module objects in place, and writes a store only when a component shows the value.
- **A fact has one home.** Where a store mirrors a live object, one function writes the mirror (`publish` in `player.ts`).
- **The browser is asked in one place.** `src/state/reducedMotion.ts` is the only script module that asks for reduced motion, and it follows a change at once.

### Saved places

There are no accounts, cookies or telemetry. Eight `localStorage` keys hold the visitor's choices and progress, and blocked or malformed storage reads as empty. The browser's Cache Storage holds only copies of the site's own files ([Without a connection](#without-a-connection)).

| Key                      | Holds                                                  | Owner           |
| ------------------------ | ------------------------------------------------------ | --------------- |
| `origami:v1:progress`    | per model: `{ step, n?, updatedAt, finished? }`        | `progress.ts`   |
| `origami:v1:finishes`    | how often each model has been finished                 | `progress.ts`   |
| `origami:v1:seen`        | the opening has been seen                              | `landing.ts`    |
| `origami:v1:turned`      | a model has been turned, so the chooser drops its hint | `chooser.ts`    |
| `origami:v1:pattern`     | the printed paper chosen                               | `pattern.ts`    |
| `origami:v1:paper-color` | the paper color chosen for every model                 | `paperColor.ts` |
| `origami:v1:sound`       | the garden's sound has been asked for                  | `sound.ts`      |
| `origami:v1:tier`        | the measured quality tier and when: `{ tier, at }`     | `tier.ts`       |

A valid `?step=` wins over the saved step (`src/ui/stepParam.ts`). A visit that begins from an outside link does not overwrite the saved place until the visitor folds past it. A new shape of data takes a new key.

## How a page loads

### The page as it is sent

A build writes into `index.html` what the first words need: the styles, the design tokens, a preload for the font, and the words themselves, rendered from the app's own components (`scripts/page-shell.ts`, ADR 12). An inline script picks the words by the address and preloads that model's files, except its openness file (`scripts/preloads.ts`). The page also carries an empty `<svg>`, because Safari otherwise holds back the first paint of a page with so little text.

### What loads when

- **The entry** holds React, the landing, the state, the engine's compiler and the mesh builder. Three.js is not in it: `scripts/shell-check.ts` fails a build whose entry or tutorial would wait for three.js, or that holds the solver anywhere.
- **Lazy chunks** hold the other pages, each model's script, the stage, the paper, and one small scene for each page (`src/ui/scenes.ts`). A page asks for its scene as it mounts. `index.html` does not preload the scene, which would compete with the entry on a slow network.
- **Baked files** are fetched and checked in `src/state/loadBaked.ts`:

| `public/models/<id>` | Holds                                                                   | Read by       |
| -------------------- | ----------------------------------------------------------------------- | ------------- |
| `.baked.json`        | guided and solved motions                                               | `solved.ts`   |
| `.frame.baked.json`  | what the cameras fit                                                    | `framing.ts`  |
| `.open.baked.json`   | how open each place is to the sky, for shading; an opening shape's rise | `openness.ts` |
| `.end.baked.json`    | the finished paper (ADR 15)                                             | `finished.ts` |
| `.bloom.baked.json`  | the finished paper opening into its sheet (ADR 18)                      | `bloom.ts`    |

A visit that opens on a finished model shows it from its `.end` file and brings in the rest in idle time, or at once when the visitor asks for a move. The chooser does so for the model in sight only. The papers of the models beside it are asked for at the first sign that the visitor may go to one: a mouse over the menu, a press or the focus on the menu or on the paper.

### Stills

Until the scene fades in, the page shows a small, soft picture of the view the scene will open on, one for each screen shape (`src/stills/`). The landing has one for a first visit and one for a return; a tutorial has its unfolded sheet, shown only when it opens there; the chooser has each finished model, with one more shape than the other pages: a wide screen of about 16 to 9 has its own still, since its camera stands elsewhere than on a 16 to 10 screen and the garden behind the model would otherwise show twice during the fade. [Development](development.md) says how to make them; a build fails when one is missing.

### Build and hosting

The output is static and needs no server rules (ADR 13). `SITE_BASE` names the folder it is served from. Each page is also written as its own HTML file with its own title and link preview (`scripts/page-head.ts`), and `404.html` is a copy of `index.html`. A build puts a hash of the content in each baked file's name, so motions from one release never play with another release's script.

### The mark and installing

`scripts/mark.ts` draws the site's mark from the crane's crease pattern and its last flat state, and writes it to `public/` with the icons made from it and `manifest.webmanifest`, and its shape to `src/design/mark.json` for the pages that draw it (`src/ui/Mark.tsx`) ([ADR 34](adr/0034-the-mark-is-the-crane-over-its-sheet.md)). `index.html` names the manifest and the icons, so every page has them. The manifest's addresses are relative to its own, so they hold in whichever folder the site is served from. An installed site opens at the first page in a window of its own.

### Without a connection

A build also writes `sw.js`, a service worker (`src/offline/worker.ts`, `scripts/offline.ts`, [ADR 31](adr/0031-the-site-without-a-connection.md)). It asks the network for every page and sends the one it has kept only when no answer comes; files with a hash in their name come from its cache. The icons and the manifest, whose names stay the same, are asked of the network like a page, and the kept copy is sent when no answer comes. It keeps what every page needs to open, and each model's files once the model has been opened or looked at in the chooser. `src/offline/register.ts` starts it after the scene is in sight. The development server has none.

## When something fails

The page says one sentence and offers a way on. The sentences are in `src/ui/notices.ts`.

- **Before the app:** `index.html` covers a browser without scripts and an entry script that does not load.
- **Code and files:** a lazy chunk is asked for twice (`src/askTwice.ts`). A model that cannot be loaded gets a notice.
- **The scene:** an error boundary around the canvas catches missing code, missing WebGL 2 and drawing errors, including one thrown inside a frame (`FrameWatch`). The page's words and controls stay. A lost WebGL context hides the canvas until the browser restores it.
- **Slow networks:** after a delay a waiting line appears, and later an offer to try again (`src/ui/waitSign.ts`, `WAIT`).
- **Focus** stays where it is when a notice appears. On a model's page the notice comes before the other controls, so "Try again" is the first Tab stop.
- **"Try again"** reloads the page, after fetching afresh every file whose preload failed, because Safari keeps answering from a failed preload.

## Accessibility

- Every control is a native HTML element with a name; the chooser's picture is the exception, a focusable `application` whose model the arrow keys turn.
- The tutorial's stage is an image whose label is generated from the engine's data for each step (`src/ui/describe.ts`). A polite live region reads out each new step once the visitor settles on it.
- The letter shortcuts work only while focus is in the instruction card. A control that is briefly unavailable is `aria-disabled` where it must keep focus, and focus moves on when the control that held it goes.
- Reduced motion replaces camera glides and passages with fades, and stills the garden.

## Where numbers live

A number that sizes, times or places anything is never in a component or an algorithm.

| File                                                        | Numbers                                          |
| ----------------------------------------------------------- | ------------------------------------------------ |
| `src/design/tokens.ts`                                      | palette, type, spacing, shapes, interface motion |
| `src/design/pages.ts`                                       | the pages, passages, the finish, printed papers  |
| `src/engine/constants.ts` and the constants files beside it | the engine and its motion                        |
| `src/engine/mesh/constants.ts`                              | the drawn mesh                                   |
| `src/scene/view.ts`                                         | light, tiers, drawing on demand, camera          |
| `src/scene/garden/numbers.ts`, `src/scene/paper/numbers.ts` | the garden, the paper's look and the fold line   |
| `src/lab/numbers.ts`                                        | the lab                                          |
| `src/print/numbers.ts`                                      | the flat drawings, in millimeters                |
| `src/sound/numbers.ts`                                      | the sound's levels and lengths                   |

A number that both the scene and the state or the interface read belongs in `src/design`, whose tokens reach the styles as custom properties (`src/design/cssVars.ts`).
