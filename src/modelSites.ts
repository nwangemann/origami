// Every model's `site.ts` (src/models/site.ts), in the app from its start: a page has any model's
// name, words and facts without its script.
//
// Only the bundler knows `import.meta.glob`, so this is not for a module that Node runs. A script
// of the build reads the one file it wants (`modelPage` in scripts/page-words.ts).
import { published } from './models/index.ts';
import { byMenuOrder } from './models/order.ts';
import type { ModelSite } from './models/site.ts';
import steps from './models/steps.json';

const files = import.meta.glob<ModelSite>('./models/*/site.ts', { eager: true, import: 'default' });

/** By model id. */
const sites = new Map(
  Object.entries(files).map(([file, site]) => [
    file.slice('./models/'.length, -'/site.ts'.length),
    site,
  ]),
);

/** What the site says of a model; undefined for one that is not on it. */
export const siteOf = (id: string): ModelSite | undefined => sites.get(id);

/** A published model's number of steps, known before its script has loaded. */
export const stepsOf = (id: string): number => (steps as Record<string, number>)[id] ?? 0;

/**
 * The site's models in the order of its list: `published` says which they are, and what each
 * declares says where it stands (`byMenuOrder`).
 */
export const menuIds: readonly string[] = published
  .flatMap(({ id }) => {
    const site = sites.get(id);
    return site ? [{ id, ...site.meta, steps: stepsOf(id) }] : [];
  })
  .toSorted(byMenuOrder)
  .map(({ id }) => id);
