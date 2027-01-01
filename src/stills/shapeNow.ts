// Which of the stills' shapes the screen has, read in the page.
import { STILL_SHAPES } from './shapes.ts';

/** The shape of the screen as it is now. */
export const shapeNow = (): string =>
  STILL_SHAPES.find(([, query]) => matchMedia(query).matches)?.[0] ?? 'wide';

/** Tells `changed` when a window or a turned phone may have another shape. */
export function watchShapes(changed: () => void): () => void {
  const lists = STILL_SHAPES.map(([, query]) => matchMedia(query));
  for (const list of lists) list.addEventListener('change', changed);
  return () => {
    for (const list of lists) list.removeEventListener('change', changed);
  };
}
