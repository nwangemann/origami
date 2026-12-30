# 12. The page as sent holds its first words

## Context

The site is a single-page app on a static host, so nothing is rendered on a server. Built the usual way, `index.html` is an empty box: words wait for the script, and each file is discovered only when the one before it has run. The repository also holds a lab and test models that must never reach the site.

## Decision

- **`index.html` can show the first words alone.** A build plugin (`scripts/page-shell.ts`) writes in the stylesheet, a font preload, and the opening words of each page, rendered from the app's own components (`src/ui/firstWords.tsx`). One inline script picks the words by address.
- **The page asks for its model; the app asks for its scene.** The same script preloads the model's code and baked files, except its openness file. three.js is left out: it is many times larger and would slow the entry script that everything waits for.
- **An empty `<svg>` lets Safari paint early.** WebKit holds back the first paint while a page has little text, no picture and a font on its way. The invisible 64-pixel picture satisfies that rule.
- **One list says what is public:** `published` in `src/models/index.ts`.
- **The build enforces all of this.** It fails when the first words would wait for three.js (`scripts/shell-check.ts`), a preload names a missing file, or anything unpublished is in the output (`scripts/public-check.ts`).

## Alternatives rejected

- **A linked stylesheet:** one more request before any word can be styled.
- **First words written by hand:** wrong as soon as the app's words change.

## Consequences

- A strict Content-Security-Policy must allow the inline style and script by hash. Every build prints the hashes, and they change with the build.
- Safari keeps a failed preload and answers later requests from it, so the script marks failures and "Try again" fetches those addresses afresh.
- The development server does none of this, so a fault in the built page shows only in a build.
