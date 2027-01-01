# 31. The site without a connection

## Context

Folding takes paper and time, often where there is no connection: a train, a classroom, a garden. A service worker can keep the site on the device, but a mistake in one can keep serving an old site, or pair one release's page with another's files. The host replaces the whole site at each release, takes minutes to spread it, and lets no header be set (ADR 13).

## Decision

One hand-written service worker, `src/offline/worker.ts`, with no library. A build writes it to `sw.js` with the list of its own files (`scripts/offline.ts`). Three rules keep an update safe:

- **Pages come from the network first,** past the browser's cache. The kept page is sent only when the network gives no answer. A visitor who is online always gets the site as it is now, even if the worker is broken or out of date.
- **Every other file it answers for from its cache has a hash of its content in its name.** A name that is not on its list, such as a newer release's, goes to the network as if there were no worker. The icons and the manifest keep their names from build to build ([ADR 34](0034-the-mark-is-the-crane-over-its-sheet.md)), so they are treated as a page is: network first, the kept copy only when no answer comes.
- **Each build keeps its own cache, and waits.** A new release's worker takes over only when every page the old one serves has closed. It never calls `skipWaiting` or `clients.claim`. It then takes over the files that are still the same and deletes the rest.

A worker is installed only whole. It compares its page's SHA-256 with the one it was built with, so a worker that arrives beside another release's page is refused, and the browser tries again at a later visit.

What is kept:

- the page, all code that belongs to no single model, and the font, so that every page can open;
- the icons and the manifest;
- a model's files, once it has been opened or looked at in the chooser;
- the menu's small pictures of one size, once any of them has been shown.

`src/offline/register.ts` starts the worker once the scene is in sight, so that a first visit is not slowed, and names to it the files the page has fetched. They are read again from the browser's cache where it still holds them. Nothing is asked of the visitor. A browser without service workers has the site as before.

## Alternatives rejected

- **Kept files first, pages included:** quicker by one request, but each release would show only at the visit after next, and a faulty worker could not be mended from the host.
- **Everything at once:** every model would open, for tens of megabytes nobody asked for.
- **A library such as Workbox:** a dependency for about 150 lines, whose rules would then be in its settings.
- **An "update now" prompt:** the next page is already the new release.

## Consequences

- A model never opened cannot be opened without a connection. The page says so and offers "Try again".
- Without a connection a visitor may see the release before the newest, whole.
- A page load asks the host whether the page has changed, where the browser's cache would have answered for ten minutes.
- To withdraw the worker, publish an `sw.js` that deletes the caches named `origami:` and unregisters itself. Removing the file is not enough: browsers keep a worker whose file is gone. Online it does no harm meanwhile, since pages come from the network.
- Caches belong to the host's address, which other sites may share. Each name starts with `origami:` and the site's folder, and only those are ever deleted.
- `scripts/probes/offline.mjs` proves these rules with two builds.
