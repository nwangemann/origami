// The service worker: the site without a connection (docs/adr/0031-the-site-without-a-connection.md).
// Hand-written and self-contained: it imports nothing. A build writes it to `sw.js` with the four
// constants below in front of it (scripts/offline.ts); the development server has none.
//
// Three rules keep an update safe, and every change here must keep them:
//  1. A page is asked of the network first, past the browser's cache. The kept page is sent only
//     when the network gives no answer at all, so nobody online sees an old release.
//  2. Every other file it answers for from its cache has a hash of its content in its name. A name
//     it does not know, such as a newer release's, goes to the network as if there were no worker.
//     The icons and the manifest keep their names from build to build, so they are treated as the
//     page is: asked of the network, and the kept copy sent only when it gives no answer.
//  3. Each build has a cache of its own, and never takes over from another build's worker while a
//     page is open (no `skipWaiting`, no `clients.claim`). The kept page and its files are one build.

/** The start of every cache's name. The host's other sites share the store: theirs are left alone. */
declare const PREFIX: string;
/** This build's hash: of its page, its files' names and this code. */
declare const BUILD: string;
/** The page as this build made it: its address, and its SHA-256 in hex. */
declare const PAGE: { url: string; hash: string };
/**
 * The addresses of all this build's hashed files. `shell` are those any page may need to open,
 * `pictures` the menu's small ones, a list for each size. `named` are the few files without a hash
 * in their names: the icons and the manifest.
 */
declare const FILES: { shell: string[]; pictures: string[][]; rest: string[]; named: string[] };

declare const self: ServiceWorkerGlobalScope;

const CACHE = PREFIX + BUILD;
const known = new Set([...FILES.shell, ...FILES.pictures.flat(), ...FILES.rest]);
const named = new Set(FILES.named);

const kept = async (path: string): Promise<Response | undefined> =>
  (await caches.open(CACHE)).match(path, { ignoreVary: true });

/** A whole answer from this site: no error page, no part, no redirect to somewhere else. */
const isWhole = (answer: Response): boolean =>
  answer.status === 200 && answer.type === 'basic' && !answer.redirected;

/** The path of one of this build's hashed files, or null. */
function fileAt(address: string): string | null {
  const url = new URL(address);
  return url.origin === self.location.origin && !url.search && known.has(url.pathname)
    ? url.pathname
    : null;
}

/** Puts a hashed file in this build's cache: from an earlier build's, else as the browser has it. */
async function keep(path: string): Promise<void> {
  if (await kept(path)) return;
  let answer = await caches.match(path, { ignoreVary: true });
  answer ??= await fetch(path, { cache: 'force-cache' });
  if (!isWhole(answer)) throw new Error(`${path} did not come whole`);
  await (await caches.open(CACHE)).put(path, answer);
}

/** This build's page. While a release spreads over the host another build's may come: refused. */
async function keepPage(): Promise<void> {
  const answer = await fetch(PAGE.url, { cache: 'no-cache' });
  const hash = await crypto.subtle.digest('SHA-256', await answer.clone().arrayBuffer());
  const hex = Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, '0')).join('');
  if (!isWhole(answer) || hex !== PAGE.hash) throw new Error('the page is of another build');
  await (await caches.open(CACHE)).put(PAGE.url, answer);
}

/** A file whose name says nothing of its content: as the host has it now, or not at all. */
async function keepNamed(path: string): Promise<void> {
  const answer = await fetch(path, { cache: 'no-cache' });
  if (isWhole(answer)) await (await caches.open(CACHE)).put(path, answer);
}

// If the page or a file of the shell fails the browser drops this worker and tries again at a
// later visit. An icon that fails does not stop it: no page needs one to open.
self.addEventListener('install', (event) => {
  event.waitUntil(
    keepPage()
      .then(() => Promise.all(FILES.shell.map(keep)))
      .then(() => Promise.allSettled(FILES.named.map(keepNamed))),
  );
});

/** Takes what is still good from the caches of earlier builds, then deletes them. */
async function takeOver(): Promise<void> {
  const others = (await caches.keys()).filter((n) => n.startsWith(PREFIX) && n !== CACHE);
  // Asked after the names: a newer worker already on its way has a cache among them. It tidies up.
  if (self.registration.installing || self.registration.waiting) return;
  for (const name of others) {
    const paths = (await (await caches.open(name)).keys()).map(({ url }) => fileAt(url));
    for (const path of paths) if (path) await keep(path).catch(() => undefined);
    await caches.delete(name);
  }
}

self.addEventListener('activate', (event) => event.waitUntil(takeOver()));

/** The network's answer whatever it is; this build's page when there is none. */
async function page(request: Request): Promise<Response> {
  try {
    return await fetch(request, { cache: 'no-cache' });
  } catch (failure) {
    const own = await kept(PAGE.url).catch(() => undefined);
    if (own) return own;
    throw failure;
  }
}

/** An icon or the manifest: the network's answer whatever it is; the kept copy when there is none. */
async function fresh(request: Request, path: string): Promise<Response> {
  try {
    return await fetch(request);
  } catch (failure) {
    const own = await kept(path).catch(() => undefined);
    if (own) return own;
    throw failure;
  }
}

async function file(event: FetchEvent, path: string): Promise<Response> {
  // "Try again" asks past every cache (src/ui/notices.ts), this one too.
  const own =
    event.request.cache === 'reload' ? undefined : await kept(path).catch(() => undefined);
  if (own) return own;
  const answer = await fetch(event.request);
  if (isWhole(answer)) {
    const copy = answer.clone();
    // A full disk or an answer cut short keeps nothing, and the page has its answer all the same.
    event.waitUntil(
      caches
        .open(CACHE)
        .then((cache) => cache.put(path, copy))
        .catch(() => undefined),
    );
  }
  return answer;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || request.headers.has('range')) return;
  if (request.mode === 'navigate') {
    // A picture or a text file opened by its address is no page.
    if (!/\.(?!html$)[a-z\d]+$/i.test(new URL(request.url).pathname))
      event.respondWith(page(request));
    return;
  }
  const path = fileAt(request.url);
  if (path) return event.respondWith(file(event, path));
  const url = new URL(request.url);
  if (url.origin === self.location.origin && !url.search && named.has(url.pathname))
    event.respondWith(fresh(request, url.pathname));
});

/**
 * A file and those it is no use without. The menu asks for the pictures in sight alone, and one
 * that is missing leaves a hole. A model's openness is asked for once the model itself is in view,
 * never for its neighbors in the chooser: all its baked files are then kept, its finish included.
 */
function setOf(path: string): string[] {
  const pictures = FILES.pictures.find((size) => size.includes(path));
  if (pictures) return pictures;
  const model = /^(.*\/models\/[^/.]+\.)open\./.exec(path)?.[1];
  return model ? FILES.rest.filter((other) => other.startsWith(model)) : [path];
}

// A page names the files it has fetched, once its scene is in sight (src/offline/register.ts).
self.addEventListener('message', (event) => {
  const paths = (event.data as string[]).map(fileAt).filter((path) => path !== null);
  event.waitUntil(Promise.allSettled([...new Set(paths.flatMap(setOf))].map(keep)));
});
