// What each address is called: the browser tab's title, and the title a shared link or a search
// result shows. The app reads it as the address changes (src/App.tsx), the build as it writes a
// page for each address (scripts/page-head.ts), so the two cannot differ.
import { ROUTES } from './routes.ts';
import { SITE_NAME } from './siteName.ts';

const PAGES: Readonly<Record<string, string>> = {
  [ROUTES.choose]: 'Choose a model to fold',
  [ROUTES.credits]: 'Credits',
  [ROUTES.square]: 'Make a square',
};

/**
 * The page's own title, without the site's name; undefined for the garden and for an address that
 * names nothing. `address` is a path within the site, without its folder or its query; `modelTitle`
 * gives a model's `pageTitle` (its `site.ts`), which the app and the build read each in its own way.
 */
export const pageTitle = (
  address: string,
  modelTitle: (id: string) => string | undefined,
): string | undefined => {
  const path = address.toLowerCase().replace(/(.)\/$/, '$1');
  const id = /^\/fold\/([^/]+)$/.exec(path)?.[1];
  if (id !== undefined) return modelTitle(id);
  return Object.hasOwn(PAGES, path) ? PAGES[path] : undefined;
};

/** The browser tab's title of a page with this title of its own, or none. */
export const tabTitle = (own: string | undefined): string =>
  own === undefined ? SITE_NAME : `${own} · ${SITE_NAME}`;
