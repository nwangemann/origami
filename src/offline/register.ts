// Starts the service worker (worker.ts) once the page has nothing better to do, and names to it the
// files the page has fetched. Only a build has one. Nothing is asked of the visitor, and
// where the browser has no workers, or refuses, the site is as it is without one.
import { WAIT } from '../design/pages.ts';
import { idle } from '../state/idle.ts';
import type { Milestone } from '../state/milestones.ts';

const SHOWN = `o:${'stage-shown' satisfies Milestone}`;

/** Resolves when the scene is in sight, or after `WAIT.offlineMs` on a page that has none. */
const settled = (): Promise<void> =>
  new Promise((done) => {
    const marks = new PerformanceObserver((list) => {
      if (list.getEntriesByName(SHOWN).length) finish();
    });
    const timer = setTimeout(finish, WAIT.offlineMs);
    function finish() {
      clearTimeout(timer);
      marks.disconnect();
      done();
    }
    marks.observe({ type: 'mark', buffered: true });
  });

export async function keepForOffline(): Promise<void> {
  if (!('serviceWorker' in navigator)) return;
  await settled();
  await idle();
  // An add-on or a test that blocks workers may answer with nothing instead of a refusal.
  let registration: ServiceWorkerRegistration | undefined;
  try {
    registration = await navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`);
  } catch {
    return;
  }
  if (registration) nameFiles(registration);
}

/** Names the files this page has fetched, and each one it fetches from now on. */
function nameFiles(registration: ServiceWorkerRegistration): void {
  /** Every address this page has fetched. */
  const fetched = new Set<string>();
  // To the newest worker: after a release that is the one which waits for the open pages to close,
  // and it must have this page's files by then.
  const name = (addresses: string[]) => {
    const newest = registration.installing ?? registration.waiting ?? registration.active;
    // oxlint-disable-next-line unicorn/require-post-message-target-origin -- a worker takes none
    newest?.postMessage(addresses);
  };
  registration.addEventListener('updatefound', () => name([...fetched]));
  new PerformanceObserver((list) => {
    const addresses = list.getEntries().map((entry) => entry.name);
    for (const address of addresses) fetched.add(address);
    name(addresses);
  }).observe({ type: 'resource', buffered: true });
}
