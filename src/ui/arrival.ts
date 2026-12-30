// Whether this page was reached from another page of the site, or is the one the visit opened on.
// A page puts focus somewhere of its own only in the first case: a page that has just loaded
// leaves focus where the browser put it.
let moved = false;

/**
 * Starts listening, from the first page on. The router sends `pushState` for every new history
 * entry; Back and Forward send `popstate`. A replaced entry (the tutorial's `?step=`) is the same
 * page.
 */
export function watchArrivals(): void {
  for (const type of ['pushState', 'popstate']) {
    window.addEventListener(type, () => {
      moved = true;
    });
  }
}

/** True once the visitor has gone from one page or view of the site to another. */
export const arrivedFromThePage = (): boolean => moved;
