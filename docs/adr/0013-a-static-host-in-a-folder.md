# 13. The site runs from a folder on a static host

## Context

The site is built for GitHub Pages as a project site: it lives in a folder, not at a domain's root, on a host with no rewrite rules and no custom headers. Three things break there by default: routes such as `/fold/crane` are not files, addresses assume the root, and a cached baked file from an older release could play a wrong fold beside a newer script.

## Decision

The build relies on two host behaviors only: `/name` is answered with `name.html`, and an unknown address with `404.html`. `scripts/pages-server.mjs` imitates such a host for the browser tests.

- **`SITE_BASE` names the folder,** and every address follows from it. Unset, the site runs at the root.
- **Every address is a real page.** The build writes `index.html` again for each published model, the chooser and the credits, each with its own title, description and link preview (`scripts/page-head.ts`). `404.html` is the same page for addresses that name nothing.
- **A baked file's name holds its hash** in a build (`src/state/bakedUrls.ts`), so a page never plays another release's motions.
- **A release is a `v*` tag.** The deploy workflow runs the whole check first.
- **No policy that needs a header.** The service worker needs none either ([ADR 31](0031-the-site-without-a-connection.md)).

## Alternatives rejected

- **The hash in a query string:** a static host ignores the query and would send new motions to an old script.
- **`404.html` for every route:** link previews and crawlers stop at the 404 status.
- **One head for all pages:** link previews run no script, so every model would show the same title and picture.

## Consequences

- A tab left open across a release may ask for a file that is gone and that the browser has not kept. The page says so and offers "Try again".
- Text after `?` never reaches the choice of file, so a link to the chooser with one model in sight shows the chooser's own preview.
- Publishing a model adds its page, and a published model without words or a preview picture fails the build.
