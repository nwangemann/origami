// What ends with a page, and who says so. The canvas and the modules outlive the pages, so whatever
// one page leaves in them the next one finds. A module that remembers something says here how long
// it holds and how it starts afresh; the scene's store (`scene.ts`) and the pages (`usePage`) say
// when. No page, view or frame resets another module's memory by hand.

/**
 * How long a thing holds. When one page takes over from another in a passage (`passage.ts`), the
 * scene is handed on: the page and the view are over, and the visit goes on.
 *
 * `page`: what a page says or a hand on it does, until that page is taken out of the document.
 * `view`: what a page's camera and paper ask of the stage, until another page's have the scene.
 * `visit`: what the stage and the garden remember from frame to frame, until the picture is given up.
 */
export type Life = 'page' | 'view' | 'visit';

const resets: Record<Life, Set<() => void>> = {
  page: new Set(),
  view: new Set(),
  visit: new Set(),
};

/**
 * `reset` runs each time a `life` is over; the answer takes it back. It may run when there is
 * nothing to reset, and twice in a row, and it leaves the module as it was when it was loaded.
 */
export function atEndOf(life: Life, reset: () => void): () => void {
  resets[life].add(reset);
  return () => {
    resets[life].delete(reset);
  };
}

/** An object that frames read, as `fresh` makes it, and made so again each time its `life` is over. */
export function heldFor<T extends object>(life: Life, fresh: () => T): T {
  const held = fresh();
  atEndOf(life, () => Object.assign(held, fresh()));
  return held;
}

/** These lives are over: everything held for them starts afresh. */
export function endOf(...lives: Life[]): void {
  for (const life of lives) for (const reset of resets[life]) reset();
}
