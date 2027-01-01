# Development

Requires Node 24 or newer and npm.

```sh
npm install
npm run dev    # http://localhost:5184, the lab at /lab
```

Each script in `scripts/` documents its options in the comment at its top.

## Commands

| Command                                         | What it does                                                                    |
| ----------------------------------------------- | ------------------------------------------------------------------------------- |
| `npm run build`, `npm run preview`              | production build in `dist/`, served on port 4197                                |
| `npm run check`                                 | every check below; the pre-commit hook runs it                                  |
| `npm run test:e2e`                              | the browser tests                                                               |
| `npm run format`                                | formats everything with Prettier                                                |
| `npm run bake`                                  | computes the motions and shading the page plays                                 |
| `npm run guard -- --update`                     | records an intended change to a model's states, tracks or durations             |
| `npm run notices`                               | rewrites the package list in `THIRD_PARTY_NOTICES.md` after a dependency change |
| `npm run export:fold`                           | writes each model as a FOLD file in `exports/`                                  |
| `npm run load:report`                           | measures load times, bytes and requests on three device profiles (below)        |
| `node scripts/compile-model.ts <id>`            | prints a model's states, motion classes and validator findings                  |
| `node scripts/solve-phase.ts <id> [step.phase]` | prints how the solver handles a phase                                           |
| `node scripts/verdict.ts <id> <step.phase>`     | measures strain and crossings in one phase                                      |
| `npm run motion:report -- [id] [step.phase]`    | tabulates speed, jerk, strain and penetration ([motion](motion.md))             |

## The check

`npm run check` runs these at the same time and reports every failure:

- `spelling`: American English in every tracked text file.
- `format:check` and `lint`: Prettier and oxlint.
- `build`: types, a current bake, and the build's own checks (below).
- `validate:models`: every model compiles and passes the engine's validators, every paper color stands against washi within the models' own range of contrast (`scripts/paper-colors.ts`), every path from one published model to the next is true (`scripts/fold-paths.ts`), every harder fold has its lines to show and every turn and opening its arrows (`scripts/crease-lines.ts`), and every step draws for the printed page with its fold marked (`scripts/print-drawings.ts`).
- `ties`: rounding differences between browsers cannot change the paper.
- `layers`: the layer rules agree with a brute-force answer on small sheets, and the guides for the windmill collapse, the twin squash and the tuck of several layers each take the fold they play and refuse two they cannot.
- `guard`: states, tracks, strain, crossings and triangle counts match `scripts/guard.golden.json`.
- `docs:check`: the dependency table is complete, and the README holds nothing that belongs in this file.

The build itself fails when:

- three.js would load before a page's first words;
- a published model lacks a picture, a still, a baked file or its page text;
- lab code or an unpublished model is in the output;
- the third-party notices do not match the bundled packages.

## The bake

The page solves nothing. It plays motions, shading and camera framing computed ahead by `npm run bake` and committed as `*.baked.json`, in `public/models/` for published models and `src/lab/baked/` for the rest. The bake also measures every fold as drawn and writes the readings to `scripts/verdict.json`, and writes each published model's number of steps to `src/models/steps.json`; a build fails when that file no longer fits the models.

Run it when `npm run bake:check` or the guard says the bake is stale: after an edit to a model script, or to engine code that poses, solves or measures paper, comments included. Commit the baked files and `verdict.json` with the change.

A changed model is baked alone. An engine change makes every model stale: each is compiled, solved and posed again, and only the poses that came out different are measured again. The rest is answered from a store of measures, and the bake names the phases it measured. To build before baking, use `npx vite build`.

| Option          | Does                                                                                                                           |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `--jobs=N`      | Sets the worker count. The default is the machine's cores less two, at most eight.                                             |
| `--all`         | Measures every model, changed or not, and fails if the store holds another result for the same poses. Run it before a release. |
| `--no-store`    | Measures every stale model without reading or filling the store.                                                               |
| `--clear-store` | Empties the store first.                                                                                                       |
| `--samples=N`   | Measures only, between N moments, and writes nothing.                                                                          |
| `--poses=FILE`  | Also writes a fingerprint of every measured pose, and whether the store answered for it.                                       |

The store is the folder `bake-store` inside the repository's git folder, so worktrees share it and git never sees it; `BAKE_STORE=<folder>` puts it elsewhere. It holds about 43 MB after one full bake, and the bake removes the results used longest ago once it passes 600 MB. Deleting it is always safe: the next bake measures everything. An edit to a measure under `scripts/measures/`, or to a file it imports, measures that product again for every model. If `--all` reports that the store disagrees, a measure reads something that is not among its arguments: find it before clearing the store.

A bake that stops with "the drawn mesh is a sheet of 1 m" wrote nothing: run it again. A script that builds a model's mesh at two sizes in one process uses each before building the next.

See [ADR 10](adr/0010-motion-is-baked-and-judged-as-drawn.md) and [ADR 24](adr/0024-a-stale-bake-measures-only-what-moved.md) for the reasons.

## Looking at folds

`/lab` exists only in development. It scrubs any model in the catalog, recompiles a script as you edit it, and shows facet ids, layers, crease angles, the hinge axis, the solver's mesh, strain, the crease pattern and the validator's findings. `/lab/hand` is a flat square sheet that folds by a corner under the pointer or a finger (`src/engine/handFold.ts`). `/lab/mark` shows the site's mark at every size a page may draw it, and its lockups with the name on `washi` and on `sumi`.

- `npm run sheet -- <id> <steps> [frames]`: a contact sheet of the steps (`1-6`), in `shots/<id>/`.
- `npm run shots -- <id> <playheads> [--sizes=1280x800,390x844]`: whole pages at given moments. `21` is at rest on step 21, `20.5` is mid-fold, `end` is the finished model.

Both draw in headless Chromium. They find the headless shell in Playwright's macOS cache; elsewhere, set `ORIGAMI_CHROMIUM` to its path.

`?tier=high` or `?tier=low` in a page's address forces the quality tier.

- `?paper=<name>` in the address sets the paper color for the visit without keeping it: `ai`, `beni`, `kin`, `matcha`, `momo` or `murasaki` (`src/state/paperColor.ts`). Pictures of a chosen color are taken with it.

## Generated pictures

These are committed. Regenerate them when what they show changes, and look at the result.

| Command                          | Writes                                                                                                                             | Run after a change to                                                       |
| -------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| `npm run shots -- --set=stills`  | `src/stills/`, shown while a scene loads                                                                                           | a page's opening view, the chooser's layout, the garden, the light, a model |
| `npm run shots -- --set=models`  | `src/pictures/`, in three sizes: the chooser's menu, and the chooser where the scene cannot be drawn                               | a finished model, the paper, the light                                      |
| `npm run shots -- --set=preview` | `public/preview.jpg` and `public/previews/`, for shared links                                                                      | the look of the garden or the paper, the mark or the lockup                 |
| `npm run shots -- --set=readme`  | `docs/images/`                                                                                                                     | anything those pictures show                                                |
| `npm run mark:bake` (macOS)      | `src/design/marks/`, the name in the sand                                                                                          | `MARK` or the font package                                                  |
| `npm run mark`                   | `public/mark.svg`, `favicon.svg`, the PNG icons, `manifest.webmanifest`, `src/design/mark.json` and `src/design/marks/lattice.svg` | the crane's folds, the palette, the site's name                             |

`--only=<text>` limits the stills or previews to matching files. `npm run shots -- --set=look` writes seven reference views to compare before and after a visual change.

## First-visit size

What a first visit to each page downloads, compressed with brotli, as `npm run load:report -- --profile=desktop --path=/,/choose,/fold/crane` counts it at 1280 by 800:

| Page          | Size   | Requests |
| ------------- | ------ | -------- |
| `/`           | 614 KB | 32       |
| `/choose`     | 827 KB | 84       |
| `/fold/crane` | 636 KB | 35       |

The chooser's figure includes a small picture of each of the 45 models. The strip that phones have asks for few of them until its sheet is opened. Not counted are the papers of the two neighboring models, 137 KB beside the crane, which are asked for when the visitor turns to the menu or the paper. The report runs without the service worker, which fetches a little more once the scene is in sight, for use offline. A second visit takes every file but the page from the browser's cache.

## Browser tests

```sh
npx playwright install chromium   # once
npm run test:e2e
```

They build the site for `/origami/`, serve it on port 4198 as GitHub Pages would, and cover opening, choosing, folding every model to its finish, saved places, paper colors, the way to the next model, the printed page, the crease pattern, checking a step, watching, links, reduced motion, missing WebGL and failed downloads. Run them after a change to a page, a route, the build or an error message.

## Probes

Slower checks in `scripts/probes/`, run by hand. Most take a build made with `npx vite build --outDir <folder>`.

| Probe               | What it answers                                                      |
| ------------------- | -------------------------------------------------------------------- |
| `hosting.mjs`       | Do routes, reloads, cached files and releases work on a static host? |
| `offline.mjs`       | Does the site open without a connection, and is a release safe then? |
| `failures.mjs`      | Does every failure end in words and a way on?                        |
| `walk.mjs`          | Does one canvas survive every way through the pages?                 |
| `requests.mjs`      | Is anything fetched twice or in vain?                                |
| `at-rest.mjs`       | Does resting paper look the same in two builds?                      |
| `frames.mjs`        | How far did each frame of a fold move between two checkouts?         |
| `card-layout.mjs`   | Does the instruction card fit every screen? `--models=` names whose. |
| `landing-views.mjs` | Is the paper whole and clear of the first page's sheet? (no build)   |
| `filmstrip.mjs`     | What does a visitor see while the first page loads?                  |

## Building for a host

The site is static. Two environment variables fit a build to its address:

- `SITE_BASE`: the folder it is served from, such as `/origami/`. Default `/`.
- `SITE_URL`: its full `https` address, ending in a slash. It adds the link preview tags and `sitemap.xml`.

To try such a build on a server that answers as GitHub Pages does:

```sh
SITE_BASE=/origami/ npx vite build --outDir <folder>/origami
node scripts/pages-server.mjs <folder> --base=/origami/
```

`npm run preview` answers unknown addresses with the page, which hides missing files. [ADR 13](adr/0013-a-static-host-in-a-folder.md) explains the hosting choices.

A build has a service worker, `sw.js` ([ADR 31](adr/0031-the-site-without-a-connection.md)). Once a build has been opened, its address keeps opening after its server has stopped; "Unregister" in the browser's developer tools ends that. It asks the network first for the icons and the manifest, whose names stay the same (`src/offline/named.ts`); a build stops when one of them is missing. The browser tests, `load:report` and every probe but `offline.mjs` run without it, so that they see each request. After a change to it, or to what a build emits, make two builds that differ in the entry script and the crane's motions, and run `offline.mjs` on them.

A page has one inline style and one inline script. A host with a Content-Security-Policy must allow them by hash: use `default-src 'self';` followed by the `style-src` and `script-src` that the build prints. The hashes change with the content, so take them from the build you serve.

## Continuous integration and release

- `.github/workflows/check.yml` runs the check and the browser tests on every pull request and push to `main`. The runner draws in software, so the browser tests run there in ten parts side by side (`--shard`).
- `.github/workflows/deploy.yml` runs the same checks, then builds and publishes to GitHub Pages. It starts on a `v*` tag or by hand.

In a fork, set the Pages source to "GitHub Actions" and allow `v*` tags in the `github-pages` environment. Commits follow [Conventional Commits](https://www.conventionalcommits.org/).
