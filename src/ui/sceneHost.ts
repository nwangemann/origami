// The one element the scene is drawn in. React renders the canvas into it through a portal
// (`SceneRoot.tsx`), and each page's stage takes it in while the page is there (`SceneSlot.tsx`):
// a canvas that is moved within the document keeps its WebGL context. So the scene lies where the
// page puts it, over the page's own ground and under its words. Between pages it waits, out of
// sight, at the end of the body, still in the document: a canvas out of it is one that is gone
// (`watchContext` in `src/scene/Stage.tsx`).

let host: HTMLElement | null = null;
let shelf: HTMLElement | null = null;

/** The element, made on first use. */
export function sceneHost(): HTMLElement {
  if (!host) {
    host = document.createElement('div');
    host.className = 'scene-host';
    shelveScene();
  }
  return host;
}

/** Puts the element away until a page takes it. */
export function shelveScene(): void {
  if (!shelf) {
    shelf = document.createElement('div');
    shelf.hidden = true;
    document.body.append(shelf);
  }
  shelf.append(sceneHost());
}

let hold: HTMLElement | null = null;

/**
 * Keeps the element in sight between two pages of a passage, under the page that comes: that
 * page's ground is clear until its own stage has taken the element in (src/index.css).
 */
export function holdScene(): void {
  if (!hold) {
    hold = document.createElement('div');
    hold.className = 'scene-hold';
    document.body.prepend(hold);
  }
  hold.append(sceneHost());
}
