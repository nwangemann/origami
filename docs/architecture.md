# Architecture

A model is a script. The engine compiles it into flat states and the motions between them; the scene draws one sheet of paper at a playhead; the interface moves the playhead and says what to do.

| Folder        | Holds                                                                                            |
| ------------- | ------------------------------------------------------------------------------------------------ |
| `src/engine/` | the fold engine: geometry, flat states, layer order, motion, validation ([engine](engine.md))    |
| `src/models/` | model scripts and the catalog ([authoring](authoring.md))                                        |
| `src/scene/`  | the three.js scene: stage, paper, garden, camera ([motion](motion.md))                           |
| `src/ui/`     | the pages: DOM text and controls over the canvas                                                 |
| `src/state/`  | what the scene and the interface share: the playhead, the scene asked for, saved places, helpers |
| `src/design/` | palette, type and the pages' numbers ([design](design.md))                                       |
| `src/stills/` | soft pictures shown until the scene is drawn                                                     |
| `src/lab/`    | the development lab, left out of builds                                                          |

The engine imports nothing from React, three.js, the DOM or the other folders, so it also runs in Node. `src/state` imports nothing from `src/scene` or `src/ui`: a page writes what it covers or asks for, the scene writes what it has drawn, and neither calls into the other's components.

**The way to a drawn frame.** `compile` (`src/engine/compile.ts`) turns a script into a model. `src/engine/mesh/` builds its mesh as plain arrays. `npm run bake` solves the hard motions ahead of time, so the site holds no solver (ADR 10). The player (`src/state/player.ts`) keeps the playhead, and `src/scene/paper/PaperMesh.tsx` places the vertices for it in `useFrame`, without rendering React.

## Pages

`src/App.tsx` routes with wouter; the paths are in `src/routes.ts`.

| Address     | Page              | Query                        |
| ----------- | ----------------- | ---------------------------- |
| `/`         | `ui/Landing.tsx`  |                              |
| `/choose`   | `ui/Chooser.tsx`  | `?model=<id>`, the one shown |
| `/fold/:id` | `ui/Tutorial.tsx` | `?step=n`, from 1            |
| `/credits`  | `ui/Credits.tsx`  |                              |
| `/lab`      | `lab/Lab.tsx`     | development only             |

`src/models/index.ts` says what is public: `published` lists the site's models, and `catalog` adds ten whole models that the site does not offer and six exercises that the engine is checked on. The site's list begins with the favorites, a hand-written list of ids (`src/models/favorites.ts`); after them `menuIds` (`src/modelSites.ts`) sorts the published models by level, minutes, steps and name (`src/models/order.ts`). Each model's number of steps is in `src/models/steps.json`, which the bake writes, so the list has it before any model's script loads; each model's kind, its group in the list, is in its `site.ts` (`src/models/kinds.ts`). A build fails if it holds lab code or an unpublished model (`scripts/public-check.ts`).

Each model's `site.ts` also names the model to fold next (`next`), which its finished card shows with one line of why (`nextOf` in `src/ui/chooserWords.ts`). A `next` with a `step` says that the finished model, lying flat, is the next model after that step, and the way opens there. `npm run validate:models` holds every path to be true (`scripts/fold-paths.ts`): the next model is published, no path comes round to its start, and a `step` is granted only where the same creases lie folded in both states with the same side of the paper colored.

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

There are no accounts, cookies or telemetry. Six `localStorage` keys hold everything, and blocked or malformed storage reads as empty.

| Key                      | Holds                                                  | Owner           |
| ------------------------ | ------------------------------------------------------ | --------------- |
| `origami:v1:progress`    | per model: `{ step, n?, updatedAt, finished? }`        | `progress.ts`   |
| `origami:v1:seen`        | the opening has been seen                              | `landing.ts`    |
| `origami:v1:turned`      | a model has been turned, so the chooser drops its hint | `chooser.ts`    |
| `origami:v1:pattern`     | the printed paper chosen                               | `pattern.ts`    |
| `origami:v1:paper-color` | the paper color chosen for every model                 | `paperColor.ts` |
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

A visit that opens on a finished model shows it from its `.end` file and brings in the rest in idle time, or at once when the visitor asks for a move.

### Stills

Until the scene fades in, the page shows a small, soft picture of the view the scene will open on, one for each screen shape (`src/stills/`). The landing has one for a first visit and one for a return; a tutorial has its unfolded sheet, shown only when it opens there; the chooser has each finished model. [Development](development.md) says how to make them; a build fails when one is missing.

### Build and hosting

The output is static and needs no server rules (ADR 13). `SITE_BASE` names the folder it is served from. Each page is also written as its own HTML file with its own title and link preview (`scripts/page-head.ts`), and `404.html` is a copy of `index.html`. A build puts a hash of the content in each baked file's name, so motions from one release never play with another release's script.

## When something fails

The page says one sentence and offers a way on. The sentences are in `src/ui/notices.ts`.

- **Before the app:** `index.html` covers a browser without scripts and an entry script that does not load.
- **Code and files:** a lazy chunk is asked for twice (`src/askTwice.ts`). A model that cannot be loaded gets a notice.
- **The scene:** an error boundary around the canvas catches missing code, missing WebGL 2 and drawing errors, including one thrown inside a frame (`FrameWatch`). The page's words and controls stay. A lost WebGL context hides the canvas until the browser restores it.
- **Slow networks:** after a delay a waiting line appears, and later an offer to try again (`src/ui/waitSign.ts`, `WAIT`).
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

A number that both the scene and the state or the interface read belongs in `src/design`, whose tokens reach the styles as custom properties (`src/design/cssVars.ts`).
