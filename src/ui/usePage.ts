import { useLayoutEffect } from 'react';
import { endOf } from '../state/visit.ts';

const pageLeft = (): void => endOf('page');

/**
 * Called by each page that shows a scene. What the page held for itself starts afresh as it is
 * taken out of the document, before the page that comes sets its own.
 */
export function usePage(): void {
  useLayoutEffect(() => pageLeft, []);
}
