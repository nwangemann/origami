// Which of its two menus the chooser has, and what the menu and the page tell each other.
import { useSyncExternalStore } from 'react';
import { CHOOSER } from '../design/pages.ts';

/** A list beside the model, or a strip over the words with a sheet of all the models. */
export type MenuLayout = 'list' | 'strip';

const roomForList = (): MediaQueryList => matchMedia(CHOOSER.listMedia);

function watchRoom(changed: () => void): () => void {
  const query = roomForList();
  query.addEventListener('change', changed);
  return () => query.removeEventListener('change', changed);
}

const layoutNow = (): MenuLayout => (roomForList().matches ? 'list' : 'strip');

/** The menu this screen has room and a pointer for. */
export const useMenuLayout = (): MenuLayout => useSyncExternalStore(watchRoom, layoutNow);

/** What the open sheet covers of the page, CSS px from its foot and from its left. */
export interface Cover {
  bottom: number;
  left: number;
}

const NO_COVER: Cover = { bottom: 0, left: 0 };

let cover = NO_COVER;
let coverChanged: (() => void) | null = null;

export const coverNow = (): Cover => cover;

/** The page asks to be told when the cover changes; one listener. */
export function watchCover(changed: (() => void) | null): void {
  coverChanged = changed;
}

/** The sheet says what it covers; null once it is closed. */
export function setCover(next: Cover | null): void {
  cover = next ?? NO_COVER;
  coverChanged?.();
}

let stepper: ((by: 1 | -1) => void) | null = null;

/** The strip says how a swipe on the model moves on; null once it is gone. */
export function setStepper(step: ((by: 1 | -1) => void) | null): void {
  stepper = step;
}

/** A swipe on the model: on to a neighbor, if the menu is the strip. */
export function stepBy(by: 1 | -1): boolean {
  stepper?.(by);
  return stepper !== null;
}
