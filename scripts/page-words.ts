// What each page's head says of it, and the picture a link to it shows: a model's from its own
// `site.ts`, the other pages' from here (their titles are in src/pageTitles.ts). Read by the build (scripts/page-head.ts, scripts/public-check.ts) and by
// scripts/shots.mjs, which takes the pictures; none of it is in the app.
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { ModelSite, SiteHead } from '../src/models/site.ts';
import { ROUTES } from '../src/routes.ts';

/** The folder of the models' pictures, inside `public/`. */
export const PREVIEWS = 'previews';

/** The model whose picture is the site's own: every page that is no model's shows it too. */
export const SITE_MODEL = 'crane';

/** A model's picture, inside `public/`. */
export const previewFile = (id: string): string =>
  id === SITE_MODEL ? 'preview.jpg' : `${PREVIEWS}/${id}.jpg`;

/** A model's page, as its `site.ts` says it. */
export interface ModelPage extends SiteHead {
  title: string;
}

/**
 * Reads a published model's `site.ts` (src/models/site.ts) in Node. It is loaded as the build
 * needs it and not imported above: Vite would count it as part of its configuration, and restart
 * the development server at every edit of a word.
 */
export async function modelPage(root: string, id: string): Promise<ModelPage> {
  const file = `src/models/${id}/site.ts`;
  if (!existsSync(join(root, file)))
    throw new Error(`${id} is published without its ${file} (docs/authoring.md)`);
  const { default: site, head } = (await import(pathToFileURL(join(root, file)).href)) as {
    default?: ModelSite;
    head?: SiteHead;
  };
  if (!site?.pageTitle || !head?.description || !head.picture)
    throw new Error(`${file} gives no page title, or no head with a description and a picture`);
  return { title: site.pageTitle, ...head };
}

/** The other pages' descriptions, by address. The garden's is in index.html. */
export const PAGE_DESCRIPTIONS: Readonly<Record<string, string>> = {
  [ROUTES.choose]:
    'Traditional and simple models to fold along with, from a dog’s face to a crane. Turn each one in the hand, then choose the one to fold.',
  [ROUTES.credits]:
    'Who made what this site is built from: every package in it, with its license text.',
  [ROUTES.square]:
    'Make a square for origami from a sheet of Letter or A4 printer paper: one fold, one crease, and a strip cut or torn off.',
};
