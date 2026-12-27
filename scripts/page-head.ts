// What a page's head tells a message or a search result that shows a link to it.
//  - Every page of its own (scripts/page-shell.ts writes one for each address) has its own title
//    and description: `headFor` puts them in the place of the garden's, which are in index.html
//    itself, as are the type and the icons.
//  - The picture and the page's address are read as whole addresses only, so they come from one
//    build setting, `SITE_URL`: the address the site is published at, folder included
//    (https://example.org/origami/). Without it neither is written, nor the sitemap: a page with
//    no picture is better than one that points at the wrong site.
// The words are in each model's `site.ts`, src/pageTitles.ts and scripts/page-words.ts; the pictures
// are made by `npm run shots -- --set=preview`.
import type { HtmlTagDescriptor, Plugin } from 'vite';
import { pageTitle, tabTitle } from '../src/pageTitles.ts';
import { ROUTES } from '../src/routes.ts';
import { PAGE_DESCRIPTIONS, SITE_MODEL, modelPage, previewFile } from './page-words.ts';

/** Every picture, as scripts/shots.mjs writes it. */
const PREVIEW = { type: 'image/jpeg', width: 1200, height: 630 };

const SITE_URL = /^https:\/\/[^/?#\s]+\/([^/?#\s]+\/)*$/;

const meta = (key: 'property' | 'name', name: string, content: string): HtmlTagDescriptor => ({
  tag: 'meta',
  attrs: { [key]: name, content },
  injectTo: 'head',
});

const escaped = (text: string): string =>
  text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');

/** The model whose page this is; undefined for the site's other pages. */
const modelAt = (address: string): string | undefined => {
  const before = ROUTES.fold.replace(':id', '');
  return address.startsWith(before) ? address.slice(before.length) : undefined;
};

/** The garden's page with the head of the page at `address` (`/fold/crane`). */
export async function headFor(html: string, address: string, root: string): Promise<string> {
  const id = modelAt(address);
  const words = id === undefined ? undefined : await modelPage(root, id);
  const title = pageTitle(address, () => words?.title);
  const description = words?.description ?? PAGE_DESCRIPTIONS[address];
  if (title === undefined || description === undefined) {
    throw new Error(
      `page-head: ${address} has no title or no description: ` +
        'give it both, in src/pageTitles.ts and scripts/page-words.ts',
    );
  }
  let out = html;
  /** Puts `text` between the two parts `place` finds, which must be there once. */
  const put = (place: RegExp, text: string): void => {
    if ([...out.matchAll(new RegExp(place, 'g'))].length !== 1)
      throw new Error(`page-head: the page has no one place for ${place.source}`);
    out = out.replace(place, (_, before: string, after: string) => before + escaped(text) + after);
  };
  const content = (name: string, text: string): void =>
    put(new RegExp(`(<meta\\s+(?:name|property)="${name}"\\s+content=")[^"]*(")`), text);
  // In a tab or a search result the title stands alone and ends with the site's name; a link's
  // preview says the name beside it (`og:site_name`).
  put(/(<title>)[^<]*(<\/title>)/, tabTitle(title));
  content('description', description);
  content('og:title', title);
  content('og:description', description);
  const site = process.env.SITE_URL;
  if (site) {
    content('og:url', site + address.slice(1));
    if (id !== undefined && words) {
      content('og:image', site + previewFile(id));
      content('og:image:alt', words.picture);
    }
  }
  return out;
}

/** The site's pages for a search engine; undefined for a build that is not told where it will be. */
export function sitemapOf(addresses: readonly string[]): string | undefined {
  const site = process.env.SITE_URL;
  if (!site) return undefined;
  const urls = addresses.map((a) => `  <url><loc>${escaped(site + a.slice(1))}</loc></url>\n`);
  return (
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
    `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('')}</urlset>\n`
  );
}

export function pageHead(): Plugin {
  let base = '/';
  let root = '';
  return {
    name: 'page-head',
    configResolved(config) {
      ({ base, root } = config);
    },
    async transformIndexHtml(): Promise<HtmlTagDescriptor[]> {
      const site = process.env.SITE_URL;
      if (!site) return [];
      if (!SITE_URL.test(site)) {
        throw new Error(
          `SITE_URL must be a whole https address ending in "/", as in https://example.org/origami/: got "${site}"`,
        );
      }
      if (new URL(site).pathname !== base) {
        throw new Error(
          `SITE_URL's folder (${new URL(site).pathname}) is not the build's base path (${base})`,
        );
      }
      return [
        meta('property', 'og:url', site),
        meta('property', 'og:image', site + previewFile(SITE_MODEL)),
        meta('property', 'og:image:type', PREVIEW.type),
        meta('property', 'og:image:width', String(PREVIEW.width)),
        meta('property', 'og:image:height', String(PREVIEW.height)),
        meta('property', 'og:image:alt', (await modelPage(root, SITE_MODEL)).picture),
        meta('name', 'twitter:card', 'summary_large_image'),
      ];
    },
  };
}
